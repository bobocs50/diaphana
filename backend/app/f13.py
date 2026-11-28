"""F13 Espresso client: one request in words, one SVG back (D-010). Vendor shapes: docs/F13_ESPRESSO_API.md."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import os
import re
import tempfile
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Awaitable, Callable

import httpx

from . import config

BASE_URL = "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1"
MODEL = "espresso"
TIMEOUT_S = 300.0
MAX_REQUEST_CHARS = 8000
MAX_429_WAITS = 5
MAX_5XX_RETRIES = 2
LANGUAGES = frozenset(
    "en fr de es it pt-PT pt-BR nl ca eu gl cy ga mt sv da nb fi is pl cs sk hu sl hr ro et lv lt "
    "bg sr sr-Latn bs mk sq el tr uk ru be zh-Hans zh-Hant ja ko id ms fil vi th hi bn ar fa ur he".split()
)
FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures"
_KNEE = re.compile(r"knee|\bacl\b|ligament|menisc", re.IGNORECASE)
_FENCE = re.compile(r"^```[a-zA-Z]*\s*|\s*```$")

Rephrase = Callable[[str, str], Awaitable[str]]


@dataclass
class F13Result:
    svg: str
    photo_png: bytes | None
    latency_s: float
    cached: bool
    mock: bool
    request: str


class F13Error(Exception):
    def __init__(self, message: str, status: int = 0, code: str = ""):
        super().__init__(message)
        self.status = status
        self.code = code


class RateLimiter:
    """At most `limit` request starts in any `window` seconds, shared by every caller.

    A sliding window rather than a refilling bucket: a bucket with burst 2 at 2/s lets
    three requests start inside one second, which the vendor answers with a 429.
    """

    def __init__(self, limit: int = 2, window: float = 1.0, *, clock=time.monotonic, sleep=asyncio.sleep):
        self.limit, self.window = limit, window
        self.clock, self.sleep = clock, sleep
        self._starts: list[float] = []
        # Reservation is synchronous, so a thread lock suffices and survives event-loop changes
        self._lock = threading.Lock()

    def reserve(self) -> float:
        with self._lock:
            now = self.clock()
            start = now
            if len(self._starts) >= self.limit:
                start = max(now, self._starts[-self.limit] + self.window)
            self._starts.append(start)
            del self._starts[: -self.limit]
            return start - now

    async def acquire(self) -> None:
        delay = self.reserve()
        if delay > 0:
            await self.sleep(delay)


# One per process: the vendor counts per key and per email, not per client object
GLOBAL_LIMITER = RateLimiter(2, 1.0)
_LOG_LOCK = threading.Lock()


def request_sha(request: str, labels: bool, language: str, photo: bool) -> str:
    canon = json.dumps({"request": request, "labels": labels, "language": language, "photo": photo},
                       sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()


def _atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name, suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def _clean_svg(content: object) -> str | None:
    if not isinstance(content, str):
        return None
    text = _FENCE.sub("", content.strip()).strip()
    i = text.find("<svg")
    return text[i:] if i >= 0 else None


def _vendor_error(response: httpx.Response) -> tuple[str, str]:
    try:
        err = response.json().get("error") or {}
        return str(err.get("code") or ""), str(err.get("message") or "")
    except (ValueError, AttributeError):
        return "", ""


def _retry_after(response: httpx.Response) -> float:
    try:
        return max(0.0, float(response.headers.get("Retry-After", "")))
    except ValueError:
        return 1.0


class F13Client:
    def __init__(self, api_key: str | None = None, *, cache_dir=None, log_path=None, rephrase: Rephrase | None = None,
                 transport: httpx.AsyncBaseTransport | None = None, limiter: RateLimiter | None = None,
                 sleep=asyncio.sleep, mock_delay: float = 0.3, base_url: str = BASE_URL):
        s = config.settings
        self.api_key = s.espresso_api_key if api_key is None else api_key
        self.cache_dir = Path(cache_dir) if cache_dir is not None else s.cache_dir
        self.log_path = Path(log_path) if log_path is not None else s.f13_log_path
        self.rephrase = rephrase
        self.limiter = limiter or GLOBAL_LIMITER
        self.sleep = sleep
        self.mock_delay = mock_delay
        self._http: httpx.AsyncClient | None = None
        if self.api_key:
            # Plain client on purpose: retries are ours, so 429s and rephrasing stay visible (vendor: turn retries off)
            self._http = httpx.AsyncClient(base_url=base_url, timeout=TIMEOUT_S, transport=transport,
                                           headers={"Authorization": f"Bearer {self.api_key}"})

    @property
    def mock(self) -> bool:
        return not self.api_key

    async def aclose(self) -> None:
        if self._http is not None:
            await self._http.aclose()

    def _log(self, **fields) -> None:
        line = {"ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds"), "request": "",
                "labels": False, "language": "en", "photo": False, "status": 0, "code": "", "latency_ms": 0,
                "cached": False, "mock": False, "attempt": 0, "svg_bytes": 0, "has_photo": False,
                "request_sha": "", "error": ""}
        line.update(fields)
        data = json.dumps(line, ensure_ascii=False) + "\n"
        with _LOG_LOCK:
            self.log_path.parent.mkdir(parents=True, exist_ok=True)
            with open(self.log_path, "a", encoding="utf-8") as fh:
                fh.write(data)

    def _cache_paths(self, sha: str) -> tuple[Path, Path, Path]:
        return self.cache_dir / f"{sha}.svg", self.cache_dir / f"{sha}.png", self.cache_dir / f"{sha}.json"

    def _read_cache(self, sha: str) -> tuple[str, bytes | None, str] | None:
        svg_p, png_p, meta_p = self._cache_paths(sha)
        if not svg_p.exists():
            return None
        try:
            drawn = json.loads(meta_p.read_text(encoding="utf-8")).get("request", "") if meta_p.exists() else ""
            return svg_p.read_text(encoding="utf-8"), png_p.read_bytes() if png_p.exists() else None, drawn
        except (OSError, ValueError):
            return None

    def _write_cache(self, sha: str, svg: str, png: bytes | None, drawn: str) -> None:
        svg_p, png_p, meta_p = self._cache_paths(sha)
        if png is not None:
            _atomic_write(png_p, png)
        _atomic_write(meta_p, json.dumps({"request": drawn}, ensure_ascii=False).encode("utf-8"))
        # The SVG goes last: its presence is what marks the entry complete
        _atomic_write(svg_p, svg.encode("utf-8"))

    async def draw(self, request: str, *, labels: bool = False, language: str = "en", photo: bool = False) -> F13Result:
        request = (request or "").strip()
        if not request:
            raise F13Error("Empty picture request", 400, "invalid_request")
        if len(request) > MAX_REQUEST_CHARS:
            raise F13Error(f"Picture request is over {MAX_REQUEST_CHARS} characters", 413, "request_too_large")
        language = language if language in LANGUAGES else "en"
        sha = request_sha(request, labels, language, photo)
        base = {"labels": labels, "language": language, "photo": photo, "request_sha": sha}

        if self.mock:
            return await self._draw_mock(request, base)

        hit = self._read_cache(sha)
        if hit is not None:
            svg, png, drawn = hit
            self._log(request=drawn or request, cached=True, svg_bytes=len(svg), has_photo=png is not None, **base)
            return F13Result(svg, png, 0.0, True, False, drawn or request)

        current, rephrased, attempt, waits, retries = request, False, 0, 0, 0
        t_start = time.monotonic()
        while True:
            attempt += 1
            await self.limiter.acquire()
            t0 = time.monotonic()
            body = {"model": MODEL, "messages": [{"role": "user", "content": current}],
                    "labels": labels, "language": language, "photo": photo}
            log = dict(base, request=current, attempt=attempt)
            try:
                resp = await self._http.post("/chat/completions", json=body)
            except httpx.HTTPError as exc:
                ms = round((time.monotonic() - t0) * 1000)
                self._log(latency_ms=ms, error=f"network: {type(exc).__name__}", **log)
                if retries < MAX_5XX_RETRIES:
                    retries += 1
                    continue
                raise F13Error(f"Could not reach F13 Espresso ({type(exc).__name__})", 0, "network_error") from exc
            ms = round((time.monotonic() - t0) * 1000)
            status = resp.status_code
            code, message = _vendor_error(resp) if status >= 400 else ("", "")

            if status == 200:
                svg, png, err = self._parse(resp)
                if svg is not None:
                    self._log(status=200, latency_ms=ms, svg_bytes=len(svg), has_photo=png is not None, **log)
                    try:
                        self._write_cache(sha, svg, png, current)
                    except OSError:
                        pass  # a full disk costs the next demo its speed, not this picture
                    return F13Result(svg, png, time.monotonic() - t_start, False, False, current)
                # A 200 without an SVG is as useless as a failed generation, so it gets the same retries
                status, code, message = 502, "invalid_response", err

            self._log(status=status, code=code, latency_ms=ms, error=message[:300], **log)

            if status == 429:
                if waits >= MAX_429_WAITS:
                    raise F13Error(f"F13 Espresso kept rate-limiting after {waits} waits", 429, code or "rate_limit_exceeded")
                waits += 1
                await self.sleep(_retry_after(resp))
                continue
            if status in (502, 504):
                if retries < MAX_5XX_RETRIES:
                    retries += 1
                    continue
                raise F13Error(f"F13 Espresso could not make the picture ({status} {code}): {message}".strip(),
                               status, code)
            if status == 401:
                raise F13Error("F13 Espresso key is missing, wrong or expired (keys last 48 hours): "
                               "get a new one and put it in ESPRESSO_API_KEY", 401, code or "invalid_api_key")
            if status == 422:
                if self.rephrase is not None and not rephrased:
                    rephrased = True
                    try:
                        new = (await self.rephrase(current, message or "unsupported_request")).strip()
                    except Exception as exc:
                        raise F13Error(f"F13 Espresso cannot draw this request and rephrasing failed: {exc}",
                                       422, code or "unsupported_request") from exc
                    if new and len(new) <= MAX_REQUEST_CHARS and new != current:
                        current = new
                        continue
                raise F13Error(f"F13 Espresso cannot draw this request{' even rephrased' if rephrased else ''}: "
                               f"{message or 'name a thing, a diagram, a chart with its data, or a map'}",
                               422, code or "unsupported_request")
            raise F13Error(f"F13 Espresso refused the request ({status} {code}): {message}".strip(), status, code)

    @staticmethod
    def _parse(resp: httpx.Response) -> tuple[str | None, bytes | None, str]:
        try:
            data = resp.json()
            content = data["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError):
            return None, None, "response has no choices[0].message.content"
        svg = _clean_svg(content)
        if svg is None:
            return None, None, "response content is not an SVG"
        png = None
        # The photo is best effort per the vendor, so its absence or a bad payload is not an error
        b64 = ((data.get("generated_image") or {}).get("image") or {}).get("b64_json")
        if isinstance(b64, str) and b64:
            try:
                png = base64.b64decode(b64, validate=True)
            except ValueError:
                png = None
        return svg, png, ""

    async def _draw_mock(self, request: str, base: dict) -> F13Result:
        fixture = FIXTURES / ("knee.svg" if _KNEE.search(request) else "heart_cut.svg")
        if self.mock_delay > 0:
            # Lets the UI's loading state show, as it would with the real vendor
            await self.sleep(self.mock_delay)
        svg = fixture.read_text(encoding="utf-8")
        self._log(request=request, mock=True, svg_bytes=len(svg), error="", **base)
        return F13Result(svg, None, self.mock_delay, False, True, request)

"""In-memory job queue: one asyncio task per picture, F13 draws, svg2mesh inflates (D-010).

The drawer, builder and planner are injected so the API, the demo CLI and the tests share
this one runner while swapping the real vendor clients for fakes.
"""
from __future__ import annotations

import asyncio
import copy
import json
import logging
import math
import os
import re
import time
import uuid
from collections import OrderedDict
from pathlib import Path
from typing import Any, Awaitable, Callable, Protocol

log = logging.getLogger(__name__)

# Both ids end up in file paths, so they are re-checked here even when the HTTP layer did it.
PICTURE_ID_RE = re.compile(r"^[a-z0-9_-]{1,64}$")
JOB_ID_RE = re.compile(r"^[0-9a-f]{12}$")
SVG_ID_RE = re.compile(r"^([0-9a-f]{12})/([a-z0-9_-]{1,64})$")

THICKNESS_MIN, THICKNESS_MAX = 0.2, 3.0
DEFAULT_THICKNESS = 1.0


class Drawer(Protocol):
    async def draw(self, request: str, *, labels: bool = False, language: str = "en",
                   photo: bool = False) -> Any: ...


class Builder(Protocol):
    def build(self, svg: str, thickness: float = 1.0) -> tuple[bytes, list[dict]]: ...


Planner = Callable[[str, str], Awaitable[Any]]


class BuildError(Exception):
    """A 3D build failed; the message is safe to show to a client."""


def _as_dict(obj: Any) -> dict:
    if isinstance(obj, dict):
        return obj
    if hasattr(obj, "model_dump"):
        return obj.model_dump()
    if hasattr(obj, "__dict__"):
        return dict(vars(obj))
    raise ValueError("plan must be an object")


def _short(exc: BaseException, limit: int = 160) -> str:
    # Messages reach the browser: one line, bounded, never a traceback.
    text = " ".join(str(exc).split()) or type(exc).__name__
    return text[:limit]


def _draw_error_message(exc: BaseException) -> str:
    code, status = getattr(exc, "code", None), getattr(exc, "status", None)
    if code is not None or status is not None:
        bits = ", ".join(b for b in (str(code) if code else "", f"HTTP {status}" if status else "") if b)
        return f"Drawing failed ({bits}): {_short(exc)}"
    return f"Drawing failed: unexpected {type(exc).__name__}"


def _write_atomic(path: Path, data: bytes) -> None:
    # Readers poll /out while we write; a half-written GLB would break the viewer.
    tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex[:8]}.tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def check_thickness(thickness: float) -> float:
    t = float(thickness)
    if not math.isfinite(t) or not THICKNESS_MIN <= t <= THICKNESS_MAX:
        raise ValueError(f"thickness must be between {THICKNESS_MIN} and {THICKNESS_MAX}")
    return t


def normalise_plan(plan: Any) -> dict:
    p = copy.deepcopy(_as_dict(plan))
    pictures = p.get("pictures")
    if not isinstance(pictures, list) or not pictures:
        raise ValueError("plan has no pictures")
    out, seen = [], set()
    for raw in pictures:
        pic = _as_dict(raw)
        pid = pic.get("id")
        if not isinstance(pid, str) or not PICTURE_ID_RE.fullmatch(pid):
            raise ValueError("picture id must match ^[a-z0-9_-]{1,64}$")
        if pid in seen:
            raise ValueError(f"duplicate picture id {pid!r}")
        seen.add(pid)
        request = pic.get("request")
        if not isinstance(request, str) or not request.strip():
            raise ValueError(f"picture {pid!r} has no request")
        out.append({
            "id": pid,
            "kind": str(pic.get("kind", "diagram")),
            "request": request,
            "labels": bool(pic.get("labels", True)),
            "language": str(pic.get("language", "en")),
            "photo": bool(pic.get("photo", False)),
            "make_3d": bool(pic.get("make_3d", False)),
            "structures": list(pic.get("structures") or []),
            "purpose": str(pic.get("purpose", "")),
        })
    p["pictures"] = out
    p.setdefault("topic", "")
    p.setdefault("mock", False)
    return p


class JobStore:
    def __init__(self, drawer: Drawer, builder: Builder, out_dir: str | os.PathLike, *,
                 planner: Planner | None = None, url_prefix: str = "/out", max_jobs: int = 200,
                 max_draws: int = 8, max_builds: int = 2, thickness: float = DEFAULT_THICKNESS):
        self.drawer, self.builder, self.planner = drawer, builder, planner
        self.out_dir = Path(out_dir).resolve()
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.url_prefix = url_prefix.rstrip("/")
        self.max_jobs = max_jobs
        self.thickness = check_thickness(thickness)
        self._jobs: OrderedDict[str, dict] = OrderedDict()
        self._tasks: dict[str, list[asyncio.Task]] = {}
        # The F13 client rate-limits itself; these caps only stop one huge burst from
        # holding hundreds of sockets or pinning every CPU core with mesh builds.
        self._draw_sem = asyncio.Semaphore(max_draws)
        self._build_sem = asyncio.Semaphore(max_builds)

    # -- planning ---------------------------------------------------------------------
    async def plan(self, text: str, language: str = "en") -> Any:
        if self.planner is None:
            raise RuntimeError("no planner configured")
        return await self.planner(text, language)

    # -- jobs -------------------------------------------------------------------------
    def create_job(self, plan: Any) -> str:
        """Must be called from inside the running event loop."""
        p = normalise_plan(plan)
        job_id = uuid.uuid4().hex[:12]
        job_dir = self.out_dir / job_id
        job_dir.mkdir(parents=True, exist_ok=False)
        _write_atomic(job_dir / "plan.json", json.dumps(p, indent=2, ensure_ascii=False).encode())
        job = {"job_id": job_id, "status": "running",
               "pictures": [self._initial_status(job_id, pic) for pic in p["pictures"]]}
        self._jobs[job_id] = job
        self._evict()
        self._tasks[job_id] = [
            asyncio.create_task(self._run_picture(job, i, pic), name=f"pic-{job_id}-{pic['id']}")
            for i, pic in enumerate(p["pictures"])
        ]
        return job_id

    async def run_job(self, plan: Any) -> dict:
        """Create a job and wait for it: the demo CLI path."""
        job_id = self.create_job(plan)
        await asyncio.gather(*self._tasks.get(job_id, []), return_exceptions=True)
        return self.get(job_id)

    async def wait(self, job_id: str) -> None:
        await asyncio.gather(*self._tasks.get(job_id, []), return_exceptions=True)

    def get(self, job_id: str) -> dict | None:
        job = self._jobs.get(job_id)
        return copy.deepcopy(job) if job is not None else None

    async def aclose(self) -> None:
        tasks = [t for ts in self._tasks.values() for t in ts if not t.done()]
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    def _evict(self) -> None:
        while len(self._jobs) > self.max_jobs:
            # Finished jobs go first; a running one is only dropped when all kept jobs run.
            victim = next((jid for jid, j in self._jobs.items() if j["status"] != "running"),
                          next(iter(self._jobs)))
            self._jobs.pop(victim)
            for t in self._tasks.pop(victim, []):
                t.cancel()

    def _initial_status(self, job_id: str, pic: dict) -> dict:
        return {
            "id": pic["id"], "kind": pic["kind"], "request": pic["request"],
            "purpose": pic["purpose"], "make_3d": pic["make_3d"], "status": "queued",
            "svg_id": f"{job_id}/{pic['id']}", "svg_url": None, "photo_url": None,
            "glb_url": None, "manifest": None, "error": None, "mock": False, "cached": False,
            "started_at": 0.0, "timings": {"draw_s": None, "build_s": None, "total_s": None},
        }

    def _url(self, job_id: str, name: str) -> str:
        return f"{self.url_prefix}/{job_id}/{name}"

    async def _run_picture(self, job: dict, index: int, pic: dict) -> None:
        job_id, pid = job["job_id"], pic["id"]
        st = job["pictures"][index]
        job_dir = self.out_dir / job_id
        try:
            async with self._draw_sem:
                st["status"] = "drawing"
                st["started_at"] = time.time()
                t0 = time.perf_counter()
                try:
                    result = await self.drawer.draw(pic["request"], labels=pic["labels"],
                                                    language=pic["language"], photo=pic["photo"])
                except asyncio.CancelledError:
                    raise
                except Exception as exc:  # noqa: BLE001 - every vendor failure ends the picture
                    log.warning("draw failed for %s/%s: %s", job_id, pid, type(exc).__name__)
                    st["timings"]["draw_s"] = round(time.perf_counter() - t0, 3)
                    st["timings"]["total_s"] = st["timings"]["draw_s"]
                    st["error"] = _draw_error_message(exc)
                    st["status"] = "error"
                    return
                st["timings"]["draw_s"] = round(time.perf_counter() - t0, 3)

            st["mock"] = bool(getattr(result, "mock", False))
            st["cached"] = bool(getattr(result, "cached", False))
            drawn = getattr(result, "request", None)
            if isinstance(drawn, str) and drawn:
                st["request"] = drawn
            svg = result.svg
            _write_atomic(job_dir / f"{pid}.svg", svg.encode("utf-8"))
            st["svg_url"] = self._url(job_id, f"{pid}.svg")
            photo = getattr(result, "photo_png", None)
            if photo:
                _write_atomic(job_dir / f"{pid}.png", photo)
                st["photo_url"] = self._url(job_id, f"{pid}.png")

            if pic["make_3d"]:
                st["status"] = "building_3d"
                t1 = time.perf_counter()
                try:
                    glb, manifest = await self._build(svg, self.thickness)
                    _write_atomic(job_dir / f"{pid}.glb", glb)
                    _write_atomic(job_dir / f"{pid}.manifest.json",
                                  json.dumps(manifest, indent=2).encode())
                    st["glb_url"] = self._url(job_id, f"{pid}.glb")
                    st["manifest"] = manifest
                except asyncio.CancelledError:
                    raise
                except Exception as exc:  # noqa: BLE001 - a bad mesh must not lose the drawing
                    log.warning("3D build failed for %s/%s: %s", job_id, pid, _short(exc))
                    st["error"] = f"3D build failed: {_short(exc)}"
                st["timings"]["build_s"] = round(time.perf_counter() - t1, 3)
            st["timings"]["total_s"] = round(time.perf_counter() - t0, 3)
            st["status"] = "done"
        except asyncio.CancelledError:
            st["status"], st["error"] = "error", "cancelled"
            raise
        except Exception as exc:  # noqa: BLE001 - e.g. disk full; still a readable end state
            log.exception("picture %s/%s failed", job_id, pid)
            st["status"], st["error"] = "error", f"Picture failed: {type(exc).__name__}"
        finally:
            if all(p["status"] in ("done", "error") for p in job["pictures"]):
                job["status"] = "done"

    async def _build(self, svg: str, thickness: float) -> tuple[bytes, list[dict]]:
        async with self._build_sem:
            # CPU-bound for seconds: off the loop so polling stays responsive.
            glb, manifest = await asyncio.to_thread(self.builder.build, svg, thickness)
        return bytes(glb), list(manifest)

    # -- rebuild ----------------------------------------------------------------------
    def _svg_path(self, svg_id: Any) -> tuple[str, str, Path]:
        if not isinstance(svg_id, str) or not SVG_ID_RE.fullmatch(svg_id):
            raise ValueError("svg_id must look like <12 hex chars>/<picture id>")
        job_id, pid = svg_id.split("/")
        path = (self.out_dir / job_id / f"{pid}.svg").resolve()
        # Regex already forbids '..' and '/', this guards against symlinks planted in out/.
        if not path.is_relative_to(self.out_dir) or path.parent.parent != self.out_dir:
            raise ValueError("svg_id resolves outside the output directory")
        return job_id, pid, path

    async def rebuild_model(self, svg_id: str, thickness: float) -> tuple[str, list[dict]]:
        """Re-inflate a stored SVG at a new thickness; reads disk so it survives restarts."""
        t = check_thickness(thickness)
        job_id, pid, path = self._svg_path(svg_id)
        if not path.is_file():
            raise LookupError(f"unknown svg_id {svg_id}")
        svg = await asyncio.to_thread(path.read_text, encoding="utf-8")
        try:
            glb, manifest = await self._build(svg, t)
        except Exception as exc:  # noqa: BLE001
            raise BuildError(f"3D build failed: {_short(exc)}") from exc
        # The thickness in the name changes the URL, so the browser never shows a stale GLB.
        stem = f"{pid}.t{int(round(t * 100))}"
        _write_atomic(path.parent / f"{stem}.glb", glb)
        _write_atomic(path.parent / f"{stem}.manifest.json", json.dumps(manifest, indent=2).encode())
        return self._url(job_id, f"{stem}.glb"), manifest

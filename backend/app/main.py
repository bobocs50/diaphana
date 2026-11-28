"""HTTP API for the pictures-to-3D pipeline (D-014). Shapes: docs/CONTRACTS.md.

Run: cd backend && .venv/bin/python -m uvicorn app.main:app --port 8000
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.staticfiles import StaticFiles

from .jobs import JOB_ID_RE, THICKNESS_MAX, THICKNESS_MIN, BuildError, JobStore, real_checkers

log = logging.getLogger(__name__)

MAX_BODY_BYTES = 64 * 1024

# -- request models: strict, closed, bounded -------------------------------------------
_STRICT = ConfigDict(extra="forbid", strict=True)
Lang = Annotated[str, StringConstraints(min_length=1, max_length=12, pattern=r"^[A-Za-z0-9_-]+$")]
Structure = Annotated[str, StringConstraints(max_length=80)]
PictureId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9_-]{1,64}$")]
# Marks a create_app argument left to the lifespan to wire from the real modules.
AUTO: Any = object()


class PlanRequest(BaseModel):
    model_config = _STRICT
    text: Annotated[str, StringConstraints(min_length=1, max_length=500)]
    language: Lang = "en"


class PictureIn(BaseModel):
    model_config = _STRICT
    id: PictureId
    kind: Literal["diagram", "drawing", "chart", "map"]
    request: Annotated[str, StringConstraints(min_length=1, max_length=400)]
    labels: bool = True
    language: Lang = "en"
    photo: bool = False
    make_3d: bool = False
    structures: Annotated[list[Structure], Field(max_length=30)] = []
    purpose: Annotated[str, StringConstraints(max_length=500)] = ""
    view: Literal["front", "side"] = "front"
    side_of: PictureId | None = None  # (D-016)


class PlanIn(BaseModel):
    model_config = _STRICT
    topic: Annotated[str, StringConstraints(max_length=500)] = ""
    mock: bool = False
    pictures: Annotated[list[PictureIn], Field(min_length=1, max_length=4)]


class JobRequest(BaseModel):
    model_config = _STRICT
    plan: PlanIn


class ModelRequest(BaseModel):
    model_config = _STRICT
    svg_id: Annotated[str, StringConstraints(max_length=80)]
    thickness: Annotated[float, Field(ge=THICKNESS_MIN, le=THICKNESS_MAX)] = 1.0
    use_layout: bool = True  # false rebuilds with the plain stacking rules, to compare (D-016)


# -- ASGI pieces -----------------------------------------------------------------------
class BodyLimit:
    """Rejects bodies over the limit whether or not Content-Length tells the truth."""

    def __init__(self, app, limit: int = MAX_BODY_BYTES):
        self.app, self.limit = app, limit

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        for k, v in scope.get("headers", []):
            if k == b"content-length":
                try:
                    too_big = int(v) > self.limit
                except ValueError:
                    too_big = True
                if too_big:
                    return await _too_large(scope, receive, send)
        chunks, size, more = [], 0, True
        while more:
            msg = await receive()
            if msg["type"] == "http.disconnect":
                return
            chunk = msg.get("body", b"")
            size += len(chunk)
            if size > self.limit:
                return await _too_large(scope, receive, send)
            chunks.append(chunk)
            more = msg.get("more_body", False)
        body, replayed = b"".join(chunks), False

        async def replay():
            nonlocal replayed
            if not replayed:
                replayed = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        return await self.app(scope, replay, send)


async def _too_large(scope, receive, send):
    await JSONResponse({"detail": "request body too large"}, status_code=413)(scope, receive, send)


_OUT_TYPES = {".svg": b"image/svg+xml", ".glb": b"model/gltf-binary", ".json": b"application/json",
              ".png": b"image/png"}
# Model-made SVGs are untrusted: opened directly they must not run script or load anything.
_OUT_HEADERS = [
    (b"content-security-policy", b"default-src 'none'; style-src 'unsafe-inline'; sandbox"),
    (b"x-content-type-options", b"nosniff"),
]


class SafeOutFiles:
    def __init__(self, directory: Path):
        self.files = StaticFiles(directory=directory, html=False)

    async def __call__(self, scope, receive, send):
        ctype = _OUT_TYPES.get(Path(scope.get("path", "")).suffix.lower())

        async def send_wrapped(msg):
            if msg["type"] == "http.response.start":
                drop = {b"content-security-policy", b"x-content-type-options"}
                if ctype:
                    drop.add(b"content-type")
                headers = [(k, v) for k, v in msg.get("headers", []) if k.lower() not in drop]
                headers += _OUT_HEADERS
                if ctype and msg.get("status") in (200, 206, 304):
                    headers.append((b"content-type", ctype))
                msg = {**msg, "headers": headers}
            await send(msg)

        try:
            await self.files(scope, receive, send_wrapped)
        except StarletteHTTPException as exc:
            # Answered here, not by the app's handler, so a 404 under /out gets the headers too.
            resp = JSONResponse({"detail": "not found" if exc.status_code == 404 else exc.detail},
                                status_code=exc.status_code)
            await resp(scope, receive, send_wrapped)


def _origins(value: Any) -> list[str]:
    if isinstance(value, str):
        value = value.split(",")
    origins = [o.strip() for o in (value or []) if o and o.strip()]
    # A wildcard would let any site drive paid F13 calls from a visitor's browser.
    return [o for o in origins if o != "*"]


# -- app factory -----------------------------------------------------------------------
def create_app(*, drawer=None, builder=None, planner=None, out_dir=None, cors_origins=None,
               mock_f13: bool | None = None, mock_planner: bool | None = None,
               mock_layout: bool | None = None, planner_error: type[Exception] | None = None,
               judge=AUTO, layouter=AUTO, side_measurer=AUTO, merge=AUTO, rephrase=AUTO) -> FastAPI:
    """Everything left None is wired from app.config / app.f13 / app.planner / svg2mesh.
    The D-016 seams default to AUTO (the real module if it imports); None switches one off."""
    settings = None
    if out_dir is None or cors_origins is None or mock_f13 is None or mock_planner is None:
        from .config import settings  # noqa: PLC0415 - tests inject and skip the real config
    out_path = Path(out_dir if out_dir is not None else settings.out_dir).resolve()
    out_path.mkdir(parents=True, exist_ok=True)
    origins = _origins(cors_origins if cors_origins is not None else settings.cors_origins)
    flags = {
        "mock_f13": bool(mock_f13 if mock_f13 is not None else settings.mock_f13),
        "mock_planner": bool(mock_planner if mock_planner is not None else settings.mock_planner),
    }
    # The check and the layout are Gemini calls too: no key, no layout (D-016).
    flags["mock_layout"] = bool(mock_layout if mock_layout is not None else flags["mock_planner"])
    seams = {"judge": judge, "layouter": layouter, "side_measurer": side_measurer,
             "merge": merge, "rephrase": rephrase}
    if planner_error is None:
        try:
            from .planner import PlannerError as planner_error  # noqa: PLC0415
        except ImportError:
            planner_error = RuntimeError
    try:
        from .config import ConfigError  # noqa: PLC0415
    except ImportError:
        ConfigError = planner_error

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        own_drawer = drawer is None
        d, b, plan_fn = drawer, builder, planner
        if plan_fn is None:
            from . import planner as planner_mod  # noqa: PLC0415
            plan_fn = planner_mod.make_plan
        if d is None:
            from . import planner as planner_mod  # noqa: PLC0415
            from .f13 import F13Client  # noqa: PLC0415
            d = F13Client(settings.espresso_api_key, cache_dir=settings.cache_dir,
                          log_path=settings.f13_log_path, rephrase=planner_mod.rephrase)
        if b is None:
            from .svg2mesh.builder import InflationBuilder  # noqa: PLC0415
            b = InflationBuilder()
        wired = {k: v for k, v in seams.items() if v is not AUTO}
        if len(wired) < len(seams):
            real = real_checkers()
            wired.update({k: real.get(k) for k in seams if k not in wired})
        store = JobStore(d, b, out_path, planner=plan_fn, **wired)
        app.state.store = store
        try:
            yield
        finally:
            await store.aclose()
            if own_drawer:
                await d.aclose()
            close = getattr(b, "close", None)
            if callable(close):
                close()

    app = FastAPI(title="Body Explained pipeline", lifespan=lifespan, docs_url=None,
                  redoc_url=None, openapi_url=None)

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception):
        log.exception("unhandled error on %s", request.url.path)
        return JSONResponse({"detail": "internal error"}, status_code=500)

    @app.get("/api/health")
    async def health():
        return {"ok": True, **flags}

    @app.post("/api/plan")
    async def plan(body: PlanRequest, request: Request):
        try:
            result = await request.app.state.store.plan(body.text, body.language)
        except (planner_error, ConfigError) as exc:
            raise HTTPException(502, f"planner failed: {_one_line(exc)}") from exc
        except ValueError as exc:
            raise HTTPException(422, _one_line(exc)) from exc
        except Exception as exc:  # noqa: BLE001 - network/vendor errors are upstream failures
            log.warning("planner error: %s", type(exc).__name__)
            raise HTTPException(502, "planner failed: upstream error") from exc
        return result.model_dump() if hasattr(result, "model_dump") else result

    @app.post("/api/jobs")
    async def create_job(body: JobRequest, request: Request):
        try:
            job_id = request.app.state.store.create_job(body.plan.model_dump())
        except ValueError as exc:
            raise HTTPException(422, _one_line(exc)) from exc
        return {"job_id": job_id}

    @app.get("/api/jobs/{job_id}")
    async def get_job(job_id: str, request: Request):
        job = request.app.state.store.get(job_id) if JOB_ID_RE.fullmatch(job_id) else None
        if job is None:
            raise HTTPException(404, "unknown job")
        return job

    @app.post("/api/model")
    async def model(body: ModelRequest, request: Request):
        try:
            glb_url, manifest = await request.app.state.store.rebuild_model(
                body.svg_id, body.thickness, use_layout=body.use_layout)
        except ValueError as exc:
            raise HTTPException(422, _one_line(exc)) from exc
        except LookupError as exc:
            raise HTTPException(404, "unknown svg_id") from exc
        except BuildError as exc:
            raise HTTPException(500, _one_line(exc)) from exc
        return {"glb_url": glb_url, "manifest": manifest}

    app.mount("/out", SafeOutFiles(out_path), name="out")
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
                       allow_headers=["Content-Type"], allow_credentials=False)
    app.add_middleware(BodyLimit)
    return app


def _one_line(exc: BaseException, limit: int = 200) -> str:
    return (" ".join(str(exc).split()) or type(exc).__name__)[:limit]


_app: FastAPI | None = None


def __getattr__(name: str):
    # Built on first access so tests can import create_app without the real config.
    global _app
    if name == "app":
        if _app is None:
            _app = create_app()
        return _app
    raise AttributeError(name)

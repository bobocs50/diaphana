"""JobStore with fake drawer/builder: offline, no paid calls."""
import asyncio
import json
import time
from dataclasses import dataclass

import pytest

from app.jobs import JobStore, normalise_plan

SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L10 0L10 10Z"/></svg>'


@dataclass
class FakeResult:
    svg: str
    photo_png: bytes | None = None
    latency_s: float = 0.01
    cached: bool = False
    mock: bool = True
    request: str = ""


class FakeDrawer:
    def __init__(self, delay=0.0, fail=None, photo=False, rephrased=None):
        self.delay, self.fail, self.photo, self.rephrased = delay, fail, photo, rephrased
        self.calls = []

    async def draw(self, request, *, labels=False, language="en", photo=False):
        self.calls.append((request, labels, language, photo))
        await asyncio.sleep(self.delay)
        if self.fail:
            raise self.fail
        return FakeResult(svg=SVG, photo_png=b"\x89PNG" if self.photo else None,
                          request=self.rephrased or request, cached=True)


class FakeBuilder:
    def __init__(self, fail=False):
        self.fail, self.calls = fail, []

    def build(self, svg, thickness=1.0):
        self.calls.append(thickness)
        if self.fail:
            raise RuntimeError("no closed shapes\n  in svg")
        return b"glTF-fake", [{"id": "femur", "name": "femur", "label": "Femur", "color": "#d3d1c7",
                               "kind": "region", "centroid": [0, 0, 0], "bbox": [[0, 0, 0], [1, 1, 1]]}]


class F13ErrorLike(Exception):
    def __init__(self):
        super().__init__("The picture took too long.")
        self.status, self.code = 504, "timeout"


def pic(pid="p1", make_3d=True, kind="diagram", **kw):
    return {"id": pid, "kind": kind, "request": f"draw {pid}", "labels": True, "language": "en",
            "photo": False, "make_3d": make_3d, "structures": ["femur"], "purpose": "", **kw}


def plan(*pictures):
    return {"topic": "knee", "mock": True, "pictures": list(pictures) or [pic()]}


def run(coro):
    return asyncio.run(coro)


def test_lifecycle_done_with_files(tmp_path):
    async def go():
        store = JobStore(FakeDrawer(photo=True, rephrased="a simpler knee"), FakeBuilder(), tmp_path)
        return await store.run_job(plan())
    job = run(go())
    assert job["status"] == "done" and len(job["job_id"]) == 12
    p = job["pictures"][0]
    jid = job["job_id"]
    assert p["status"] == "done" and p["error"] is None
    assert p["svg_id"] == f"{jid}/p1"
    assert p["svg_url"] == f"/out/{jid}/p1.svg"
    assert p["photo_url"] == f"/out/{jid}/p1.png"
    assert p["glb_url"] == f"/out/{jid}/p1.glb"
    assert p["manifest"][0]["name"] == "femur"
    assert p["mock"] is True and p["cached"] is True
    assert p["request"] == "a simpler knee"
    assert p["started_at"] > 0
    assert all(p["timings"][k] is not None for k in ("draw_s", "build_s", "total_s"))
    d = tmp_path / jid
    for name in ("plan.json", "p1.svg", "p1.png", "p1.glb", "p1.manifest.json"):
        assert (d / name).is_file(), name
    assert json.loads((d / "plan.json").read_text())["topic"] == "knee"


def test_builder_failure_keeps_svg(tmp_path):
    async def go():
        return await JobStore(FakeDrawer(), FakeBuilder(fail=True), tmp_path).run_job(plan())
    p = run(go())["pictures"][0]
    assert p["status"] == "done" and p["glb_url"] is None and p["svg_url"]
    assert p["error"].startswith("3D build failed: no closed shapes in svg")
    assert "\n" not in p["error"]


def test_drawer_failure_is_error(tmp_path):
    async def go():
        return await JobStore(FakeDrawer(fail=F13ErrorLike()), FakeBuilder(), tmp_path).run_job(plan())
    job = run(go())
    p = job["pictures"][0]
    assert job["status"] == "done" and p["status"] == "error"
    assert "timeout" in p["error"] and "504" in p["error"] and "Traceback" not in p["error"]
    assert p["svg_url"] is None


def test_unexpected_drawer_exception_message_is_generic(tmp_path):
    async def go():
        drawer = FakeDrawer(fail=KeyError("secret-ish internals"))
        return await JobStore(drawer, FakeBuilder(), tmp_path).run_job(plan())
    p = run(go())["pictures"][0]
    assert p["status"] == "error" and "secret-ish" not in p["error"]


def test_chart_never_calls_builder(tmp_path):
    builder = FakeBuilder()

    async def go():
        return await JobStore(FakeDrawer(), builder, tmp_path).run_job(plan(pic(kind="chart", make_3d=False)))
    p = run(go())["pictures"][0]
    assert p["status"] == "done" and p["glb_url"] is None and p["timings"]["build_s"] is None
    assert builder.calls == []


def test_pictures_run_concurrently(tmp_path):
    async def go():
        store = JobStore(FakeDrawer(delay=0.4), FakeBuilder(), tmp_path)
        t0 = time.perf_counter()
        job = await store.run_job(plan(pic("p1", make_3d=False), pic("p2", make_3d=False)))
        return job, time.perf_counter() - t0
    job, elapsed = run(go())
    assert [p["status"] for p in job["pictures"]] == ["done", "done"]
    assert elapsed < 0.7, elapsed


def test_status_running_while_drawing(tmp_path):
    async def go():
        store = JobStore(FakeDrawer(delay=0.3), FakeBuilder(), tmp_path)
        jid = store.create_job(plan())
        await asyncio.sleep(0.05)
        mid = store.get(jid)
        await store.wait(jid)
        return mid, store.get(jid)
    mid, end = run(go())
    assert mid["status"] == "running" and mid["pictures"][0]["status"] == "drawing"
    assert mid["pictures"][0]["started_at"] > 0
    assert end["status"] == "done"


@pytest.mark.parametrize("bad", ["../x", "A1", "p/1", "", "x" * 65, "p 1"])
def test_bad_picture_ids_rejected(bad):
    with pytest.raises(ValueError):
        normalise_plan(plan(pic(bad)))


def test_duplicate_ids_rejected():
    with pytest.raises(ValueError):
        normalise_plan(plan(pic("p1"), pic("p1")))


def test_job_cap_drops_oldest(tmp_path):
    async def go():
        store = JobStore(FakeDrawer(), FakeBuilder(), tmp_path, max_jobs=3)
        ids = [(await store.run_job(plan()))["job_id"] for _ in range(5)]
        return store, ids
    store, ids = run(go())
    assert store.get(ids[0]) is None and store.get(ids[1]) is None
    assert all(store.get(i) for i in ids[2:])


def test_rebuild_from_disk_after_restart(tmp_path):
    async def go():
        job = await JobStore(FakeDrawer(), FakeBuilder(), tmp_path).run_job(plan())
        fresh_builder = FakeBuilder()
        fresh = JobStore(FakeDrawer(), fresh_builder, tmp_path)  # no in-memory job
        url, manifest = await fresh.rebuild_model(f"{job['job_id']}/p1", 2.0)
        return job, url, manifest, fresh_builder
    job, url, manifest, b = run(go())
    jid = job["job_id"]
    assert url == f"/out/{jid}/p1.t200.glb" and url != job["pictures"][0]["glb_url"]
    assert (tmp_path / jid / "p1.t200.glb").is_file()
    assert (tmp_path / jid / "p1.t200.manifest.json").is_file()
    assert manifest[0]["name"] == "femur" and b.calls == [2.0]


def test_rebuild_rejects_symlink_escape(tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "p1.svg").write_text(SVG)
    out = tmp_path / "out"
    out.mkdir()
    (out / "aaaaaaaaaaaa").symlink_to(outside, target_is_directory=True)

    async def go():
        await JobStore(FakeDrawer(), FakeBuilder(), out).rebuild_model("aaaaaaaaaaaa/p1", 1.0)
    with pytest.raises(ValueError):
        run(go())


def test_rebuild_unknown_and_bad_thickness(tmp_path):
    store_args = (FakeDrawer(), FakeBuilder(), tmp_path)
    with pytest.raises(LookupError):
        run(JobStore(*store_args).rebuild_model("0123456789ab/p1", 1.0))
    for t in (0.1, 3.5, float("nan")):
        with pytest.raises(ValueError):
            run(JobStore(*store_args).rebuild_model("0123456789ab/p1", t))

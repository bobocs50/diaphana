"""HTTP API with injected fakes: offline, no paid calls."""
import time

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from tests.test_jobs import SVG, VERDICT, Checks, FakeBuilder, FakeDrawer, LayoutBuilder, layout_of

ORIGIN = "http://localhost:5173"


class FakePlannerError(Exception):
    pass


def sample_plan(text, language="en"):
    return {"topic": text, "mock": True, "pictures": [
        {"id": "p1", "kind": "diagram", "request": "the knee, labelled", "labels": True,
         "language": language, "photo": False, "make_3d": True,
         "structures": ["anterior cruciate ligament"], "purpose": "show the ACL"},
        {"id": "p2", "kind": "chart", "request": "healing timeline chart", "labels": True,
         "language": language, "photo": False, "make_3d": False, "structures": [], "purpose": ""},
    ]}


async def fake_planner(text, language="en"):
    if text == "boom":
        raise FakePlannerError("Gemini returned no plan")
    return sample_plan(text, language)


@pytest.fixture
def make_client(tmp_path):
    clients = []

    def _make(drawer=None, builder=None, **seams):
        # The D-016 seams are off unless a test passes fakes: the real ones must never run here.
        seams = {"judge": None, "layouter": None, "side_measurer": None, "merge": None,
                 "rephrase": None, **seams}
        app = create_app(drawer=drawer or FakeDrawer(), builder=builder or FakeBuilder(),
                         planner=fake_planner, out_dir=tmp_path / "out", cors_origins=[ORIGIN],
                         mock_f13=True, mock_planner=True, planner_error=FakePlannerError, **seams)
        c = TestClient(app)
        c.__enter__()
        clients.append(c)
        return c
    yield _make
    for c in clients:
        c.__exit__(None, None, None)


@pytest.fixture
def client(make_client):
    return make_client()


def wait_done(client, job_id, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] == "done":
            return job
        time.sleep(0.02)
    raise AssertionError("job did not finish")


def test_health(client):
    assert client.get("/api/health").json() == {"ok": True, "mock_f13": True, "mock_planner": True,
                                                "mock_layout": True}


def test_plan_ok(client):
    r = client.post("/api/plan", json={"text": "explain a torn ACL", "language": "en"})
    assert r.status_code == 200 and r.json()["pictures"][0]["id"] == "p1"


@pytest.mark.parametrize("body", [
    {"text": ""}, {"text": "x" * 501}, {"text": "hi", "extra": 1}, {"text": "hi", "language": "x" * 13},
    {}, {"text": 5},
])
def test_plan_validation(client, body):
    assert client.post("/api/plan", json=body).status_code == 422


def test_planner_error_is_502(client):
    r = client.post("/api/plan", json={"text": "boom"})
    assert r.status_code == 502 and "Gemini returned no plan" in r.json()["detail"]


def test_job_lifecycle(client, tmp_path):
    r = client.post("/api/jobs", json={"plan": sample_plan("knee")})
    assert r.status_code == 200
    job_id = r.json()["job_id"]
    assert len(job_id) == 12 and int(job_id, 16) >= 0
    job = wait_done(client, job_id)
    p1, p2 = job["pictures"]
    assert p1["status"] == p2["status"] == "done"
    assert p1["glb_url"] == f"/out/{job_id}/p1.glb" and p1["manifest"]
    assert p2["glb_url"] is None and p2["svg_url"] == f"/out/{job_id}/p2.svg"
    for url in (p1["svg_url"], p1["glb_url"], f"/out/{job_id}/p1.manifest.json", f"/out/{job_id}/plan.json"):
        assert client.get(url).status_code == 200, url
    assert (tmp_path / "out" / job_id / "p1.glb").is_file()


def test_failing_builder_and_drawer_via_api(make_client):
    c = make_client(builder=FakeBuilder(fail=True))
    p = wait_done(c, c.post("/api/jobs", json={"plan": sample_plan("k")}).json()["job_id"])["pictures"][0]
    assert p["status"] == "done" and p["glb_url"] is None and p["error"].startswith("3D build failed")
    c2 = make_client(drawer=FakeDrawer(fail=RuntimeError("x")))
    p = wait_done(c2, c2.post("/api/jobs", json={"plan": sample_plan("k")}).json()["job_id"])["pictures"][0]
    assert p["status"] == "error"


@pytest.mark.parametrize("mutate", [
    lambda p: p["pictures"].extend([dict(p["pictures"][1], id=f"x{i}") for i in range(3)]),  # 5 pictures
    lambda p: p["pictures"][0].update(request="x" * 401),
    lambda p: p["pictures"][0].update(structures=["s"] * 31),
    lambda p: p["pictures"][0].update(structures=["s" * 81]),
    lambda p: p["pictures"][0].update(id="../etc"),
    lambda p: p["pictures"][0].update(kind="video"),
    lambda p: p["pictures"][0].update(evil=True),
    lambda p: p.update(evil=True),
    lambda p: p.update(pictures=[]),
    lambda p: p["pictures"][1].update(id="p1"),
    lambda p: p["pictures"][1].update(view="back"),
    lambda p: p["pictures"][1].update(side_of="../p1"),
    lambda p: p["pictures"][1].update(side_of=1),
])
def test_job_validation(client, mutate):
    plan = sample_plan("k")
    mutate(plan)
    assert client.post("/api/jobs", json={"plan": plan}).status_code == 422


def test_unknown_job_404(client):
    assert client.get("/api/jobs/0123456789ab").status_code == 404
    assert client.get("/api/jobs/nothex").status_code == 404


def test_model_rebuild(client):
    job_id = client.post("/api/jobs", json={"plan": sample_plan("k")}).json()["job_id"]
    job = wait_done(client, job_id)
    r = client.post("/api/model", json={"svg_id": f"{job_id}/p1", "thickness": 2.0})
    assert r.status_code == 200
    body = r.json()
    assert body["glb_url"] == f"/out/{job_id}/p1.t200.glb" != job["pictures"][0]["glb_url"]
    assert body["manifest"][0]["name"] == "femur"
    assert client.get(body["glb_url"]).status_code == 200


def test_model_unknown_404(client):
    assert client.post("/api/model", json={"svg_id": "0123456789ab/p1", "thickness": 1}).status_code == 404


@pytest.mark.parametrize("svg_id", [
    "../x", "aaaaaaaaaaaa/../../etc", "/etc/passwd", "aaaaaaaaaaa/p1", "aaaaaaaaaaaaa/p1",
    "AAAAAAAAAAAA/p1", "aaaaaaaaaaaa/p1/../../x", "aaaaaaaaaaaa/..", "aaaaaaaaaaaa\\p1", "",
    "aaaaaaaaaaaa/p1.svg", "aaaaaaaaaaaa/%2e%2e",
])
def test_model_rejects_bad_ids(client, svg_id):
    assert client.post("/api/model", json={"svg_id": svg_id, "thickness": 1.0}).status_code in (400, 422)


@pytest.mark.parametrize("t", [0.1, 3.01, -1, "2"])
def test_model_rejects_thickness(client, t):
    assert client.post("/api/model", json={"svg_id": "0123456789ab/p1", "thickness": t}).status_code == 422


def test_out_headers(client):
    job_id = client.post("/api/jobs", json={"plan": sample_plan("k")}).json()["job_id"]
    wait_done(client, job_id)
    r = client.get(f"/out/{job_id}/p1.svg")
    assert r.status_code == 200 and r.text == SVG
    assert r.headers["content-type"] == "image/svg+xml"
    assert r.headers["content-security-policy"] == "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    assert r.headers["x-content-type-options"] == "nosniff"
    for url in (f"/out/{job_id}/p1.glb", f"/out/{job_id}/nope.svg"):
        h = client.get(url).headers
        assert h["x-content-type-options"] == "nosniff" and "sandbox" in h["content-security-policy"]
    assert client.get(f"/out/{job_id}/p1.glb").headers["content-type"] == "model/gltf-binary"


def test_out_no_traversal(client):
    assert client.get("/out/../app/main.py").status_code == 404
    assert client.get("/out/%2e%2e/%2e%2e/backend/app/main.py").status_code == 404


def test_cors(client):
    ok = client.get("/api/health", headers={"Origin": ORIGIN})
    assert ok.headers.get("access-control-allow-origin") == ORIGIN
    bad = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers
    pre = client.options("/api/jobs", headers={"Origin": ORIGIN, "Access-Control-Request-Method": "DELETE"})
    assert pre.status_code == 400


def test_oversized_body(client):
    big = {"text": "x" * (70 * 1024)}
    assert client.post("/api/plan", json=big).status_code == 413
    # Lying Content-Length: the streamed body is counted too.
    def chunks():
        for _ in range(80):
            yield b"x" * 1024
    r = client.post("/api/plan", content=chunks(), headers={"Content-Type": "application/json"})
    assert r.status_code == 413


# -- checked pictures and estimated depth (D-016) ---------------------------------------
def side_plan():
    plan = sample_plan("knee")
    plan["pictures"][1] = {"id": "p2", "kind": "diagram", "request": "lateral view of the knee, labelled",
                           "labels": True, "language": "en", "photo": False, "make_3d": False,
                           "structures": [], "purpose": "Side view", "view": "side", "side_of": "p1"}
    return plan


def test_job_carries_check_layout_and_check_s(make_client):
    checks = Checks()
    c = make_client(builder=LayoutBuilder(), **checks.kwargs())
    job_id = c.post("/api/jobs", json={"plan": side_plan()}).json()["job_id"]
    p1, p2 = wait_done(c, job_id)["pictures"]
    assert p1["check"] == VERDICT and p1["layout"] == layout_of() and p1["timings"]["check_s"] is not None
    assert c.get(f"/out/{job_id}/p1.layout.json").json() == layout_of()
    assert p2["glb_url"] is None and p2["check"] == VERDICT
    assert checks.laid[0]["side_parts"]


def test_unknown_side_of_is_dropped_not_rejected(client):
    plan = side_plan()
    plan["pictures"][1]["side_of"] = "p9"
    r = client.post("/api/jobs", json={"plan": plan})
    assert r.status_code == 200
    assert wait_done(client, r.json()["job_id"])["pictures"][1]["status"] == "done"


def test_model_use_layout_true_and_false(make_client):
    builder = LayoutBuilder()
    c = make_client(builder=builder, **Checks().kwargs())
    job_id = c.post("/api/jobs", json={"plan": sample_plan("k")}).json()["job_id"]
    wait_done(c, job_id)
    builder.layouts.clear()
    on = c.post("/api/model", json={"svg_id": f"{job_id}/p1", "thickness": 1.5, "use_layout": True}).json()
    off = c.post("/api/model", json={"svg_id": f"{job_id}/p1", "thickness": 1.5, "use_layout": False}).json()
    default = c.post("/api/model", json={"svg_id": f"{job_id}/p1", "thickness": 1.5}).json()
    assert on["glb_url"] == f"/out/{job_id}/p1.t150.glb" == default["glb_url"]
    assert off["glb_url"] == f"/out/{job_id}/p1.t150.flat.glb"
    assert builder.layouts == [layout_of(), None, layout_of()]
    assert c.get(off["glb_url"]).status_code == 200
    assert c.post("/api/model", json={"svg_id": f"{job_id}/p1", "use_layout": "yes"}).status_code == 422


def test_health_mock_layout_follows_planner(tmp_path):
    app = create_app(drawer=FakeDrawer(), builder=FakeBuilder(), planner=fake_planner,
                     out_dir=tmp_path / "o", cors_origins=[ORIGIN], mock_f13=False, mock_planner=False,
                     planner_error=FakePlannerError, judge=None, layouter=None, side_measurer=None,
                     merge=None, rephrase=None)
    with TestClient(app) as c:
        assert c.get("/api/health").json()["mock_layout"] is False

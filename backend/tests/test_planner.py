"""Planner tests: Gemini is a fake object, so nothing leaves the machine."""
import json

import pytest

from app import config, planner
from app.planner import Plan, PlannerError, make_plan, rephrase

pytestmark = pytest.mark.asyncio


@pytest.fixture(autouse=True)
def no_real_keys(monkeypatch):
    # A developer's .env must never turn a test into a paid call
    monkeypatch.setattr(config, "settings", config.Settings())


class FakeResponse:
    def __init__(self, text, block=None):
        self.text = text
        self.prompt_feedback = type("FB", (), {"block_reason": block})() if block else None


class FakeGemini:
    """Stands in for genai.Client: answers client.aio.models.generate_content from a list."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.calls = []
        self.aio = self
        self.models = self

    async def generate_content(self, *, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        a = self.answers.pop(0)
        if isinstance(a, Exception):
            raise a
        return a if isinstance(a, FakeResponse) else FakeResponse(a)


def pic(kind="diagram", request="the human knee joint, labelled", make_3d=True, **kw):
    return {"kind": kind, "request": request, "labels": True, "photo": False, "make_3d": make_3d,
            "structures": ["femur", "tibia"], "purpose": "shows the joint", **kw}


def answer(*pictures, topic="Knee"):
    return json.dumps({"topic": topic, "pictures": list(pictures)})


async def test_valid_json_becomes_plan_with_normalised_ids():
    fake = FakeGemini(answer(pic(), pic("chart", "flowchart of knee healing", make_3d=False)))
    plan = await make_plan("  How does an ACL tear heal?  ", "de", client=fake, model="m")
    assert isinstance(plan, Plan) and not plan.mock and plan.topic == "Knee"
    assert [p.id for p in plan.pictures] == ["p1", "p2"]
    assert all(p.language == "de" for p in plan.pictures)
    assert plan.pictures[0].structures == ["femur", "tibia"]
    call = fake.calls[0]
    assert call["model"] == "m" and call["contents"] == "How does an ACL tear heal?"
    assert call["config"].response_mime_type == "application/json"
    assert call["config"].response_schema is planner._DraftPlan
    assert '"de"' in call["config"].system_instruction


async def test_chart_and_map_never_get_3d():
    fake = FakeGemini(answer(pic("chart", "timeline of healing: week 1 swelling", make_3d=True),
                             pic("map", "map of Germany", make_3d=True), pic("drawing", "a knee brace")))
    plan = await make_plan("q", client=fake, model="m")
    assert [p.make_3d for p in plan.pictures] == [False, False, True]


async def test_more_than_four_pictures_truncated():
    fake = FakeGemini(answer(*[pic(request=f"diagram {i}") for i in range(7)]))
    plan = await make_plan("q", client=fake, model="m")
    assert [p.id for p in plan.pictures] == ["p1", "p2", "p3", "p4"]
    assert plan.pictures[3].request == "diagram 3"


async def test_overlong_request_trimmed_at_a_word():
    long = "cross-section of the human knee joint " * 20
    fake = FakeGemini(answer(pic(request=long), pic(request="   ")))
    plan = await make_plan("q", client=fake, model="m")
    r = plan.pictures[0].request
    assert len(r) <= 400 and long.startswith(r) and not r.endswith(" ")
    assert len(plan.pictures) == 1  # the blank request is dropped, not sent to F13


async def test_invalid_json_retried_once_then_succeeds():
    fake = FakeGemini("not json", answer(pic()))
    plan = await make_plan("q", client=fake, model="m")
    assert len(fake.calls) == 2 and plan.pictures[0].id == "p1"


async def test_invalid_json_twice_raises():
    fake = FakeGemini("not json", json.dumps({"topic": "x", "pictures": [{"kind": "poem"}]}))
    with pytest.raises(PlannerError):
        await make_plan("q", client=fake, model="m")
    assert len(fake.calls) == 2


async def test_empty_or_blocked_answer_raises():
    with pytest.raises(PlannerError, match="blocked"):
        await make_plan("q", client=FakeGemini(FakeResponse(None, block="SAFETY")), model="m")
    with pytest.raises(PlannerError, match="empty"):
        await make_plan("q", client=FakeGemini(FakeResponse("")), model="m")


async def test_api_error_becomes_planner_error():
    from google.genai import errors
    fake = FakeGemini(errors.APIError(503, {"error": {"message": "overloaded", "status": "UNAVAILABLE"}}))
    with pytest.raises(PlannerError, match="503"):
        await make_plan("q", client=fake, model="m")


async def test_input_length_validation():
    for bad in ["", "   ", "x" * 501]:
        with pytest.raises(ValueError):
            await make_plan(bad)
    assert (await make_plan("x" * 500)).mock


async def test_mock_plan_is_labelled_sample():
    plan = await make_plan("What is the ACL?", "fr")
    assert plan.mock is True
    p = plan.pictures[0]
    assert p.model_dump() == {"id": "p1", "kind": "diagram", "request": "What is the ACL?, labelled", "labels": True,
                              "language": "fr", "photo": False, "make_3d": True, "structures": [],
                              "purpose": "Sample plan made without Gemini"}
    long = await make_plan("knee " * 99)
    assert len(long.pictures[0].request) <= 400


async def test_mock_rephrase():
    assert await rephrase("hello there", "unsupported_request") == "hello there, labelled diagram"
    assert len(await rephrase("knee " * 100, "x")) <= 400


async def test_rephrase_with_gemini_returns_plain_line():
    fake = FakeGemini('"cross-section of the human knee joint, labelled"\nextra')
    out = await rephrase("how does it feel", "can't be drawn", client=fake, model="m")
    assert out == "cross-section of the human knee joint, labelled"
    assert "can't be drawn" in fake.calls[0]["contents"]


async def test_missing_model_names_the_variable(monkeypatch):
    monkeypatch.setattr(config, "settings", config.Settings(gemini_api_key="k"))
    with pytest.raises(PlannerError, match="GEMINI_MODEL"):
        await make_plan("q")


async def test_settings_key_fallback_and_cors():
    s = config.load_settings({"F13_API_KEY": "secret-key-xyz", "ESPRESSO_API_KEY": "", "CORS_ORIGINS": "http://a, http://b"})
    assert s.espresso_api_key == "secret-key-xyz" and not s.mock_f13 and s.mock_planner
    assert s.cors_origins == ("http://a", "http://b")
    assert "secret-key-xyz" not in repr(s)
    d = config.load_settings({})
    assert d.mock_f13 and d.cors_origins == ("http://localhost:5173", "http://127.0.0.1:5173")
    assert d.cache_dir == config.REPO_ROOT / ".cache" / "f13"

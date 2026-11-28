"""Judge tests: Gemini is a fake object and the names are toys, so nothing leaves the machine (D-016)."""
import asyncio
import json

import pytest

from app import config, judge
from app.judge import judge_picture, prepass

pytestmark = pytest.mark.asyncio


@pytest.fixture(autouse=True)
def no_real_keys(monkeypatch):
    # A developer's .env must never turn a test into a paid call
    monkeypatch.setattr(config, "settings", config.Settings())


class FakeResponse:
    def __init__(self, text):
        self.text = text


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
        if isinstance(a, BaseException):
            raise a
        return FakeResponse(a)


def answer(present=(), missing=(), usable=True, minor=False, note=""):
    return json.dumps({"usable": usable, "present": list(present), "missing": list(missing),
                       "missing_is_minor": minor, "note": note})


SVG = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Toy widget</title>'
       '<path d="M0 0L5 5"/><text>Blue Gear</text><text>Red <tspan>spring</tspan></text></svg>')
PARTS = [{"name": "blue_gear", "label": "Blue Gear"}, {"name": "rs", "label": "RS"}]


def contents_of(fake):
    return fake.calls[0]["contents"]


async def test_prepass_ignores_case_spaces_hyphens_and_plural_s():
    parts = [{"name": "x1", "label": "Blue  Gear"}, {"name": "red_spring", "label": ""}, {"label": "Wheel"}]
    matched, rest = prepass(["blue-gear", "RED SPRING", "wheels", "Bolt", "glass"], parts, ["Glass"])
    assert matched == ["blue-gear", "RED SPRING", "wheels", "glass"]
    assert rest == ["Bolt"]


async def test_all_matched_locally_never_calls_gemini():
    fake = FakeGemini()
    v = await judge_picture(request="a toy widget, labelled", kind="diagram", structures=["blue gear", "red springs"],
                            parts=PARTS, svg=SVG, client=fake, model="m")
    assert v == {"ok": True, "usable": True, "present": ["blue gear", "red springs"], "missing": [], "note": "",
                 "mock": False}
    assert fake.calls == []


async def test_unmatched_sent_to_gemini_once_and_only_them():
    fake = FakeGemini(answer(present=["red lever"], missing=["green knob"], note="The green knob is not shown."))
    v = await judge_picture(request="a toy widget, labelled", kind="diagram",
                            structures=["blue gear", "red lever", "green knob"], parts=PARTS, svg=SVG,
                            client=fake, model="m")
    assert len(fake.calls) == 1
    c = contents_of(fake)
    assert 'Structures to check: ["red lever", "green knob"]' in c
    assert 'already found by name: ["blue gear"]' in c
    assert '"RS"' in c and "Red spring" in c and "Toy widget" in c
    assert "M0 0" not in c  # path data is never sent
    cfg = fake.calls[0]["config"]
    assert cfg.response_schema is judge._Answer and cfg.temperature <= 0.2
    assert v["present"] == ["blue gear", "red lever"] and v["missing"] == ["green knob"]
    assert v["ok"] is False and v["usable"] is True and v["note"] == "The green knob is not shown."


async def test_omitted_counts_missing_and_invented_dropped():
    fake = FakeGemini(answer(present=["RED LEVER", "purple cog", "blue gear"], missing=[]))
    v = await judge_picture(request="r", kind="drawing", structures=["blue gear", "red lever", "green knob", "bolt"],
                            parts=PARTS, svg=SVG, client=fake, model="m")
    assert v["present"] == ["blue gear", "red lever"]
    assert v["missing"] == ["green knob", "bolt"]
    assert set(v["present"]) | set(v["missing"]) == {"blue gear", "red lever", "green knob", "bolt"}
    assert v["ok"] is False and v["note"] == "Missing: green knob, bolt."


async def test_minor_missing_is_ok_with_empty_note():
    fake = FakeGemini(answer(missing=["bolt"], minor=True, note="A bolt is missing."))
    v = await judge_picture(request="r", kind="diagram", structures=["blue gear", "bolt"], parts=PARTS, svg=SVG,
                            client=fake, model="m")
    assert v["ok"] is True and v["missing"] == ["bolt"] and v["note"] == ""


async def test_not_usable_from_gemini():
    fake = FakeGemini(answer(usable=False, minor=True))
    v = await judge_picture(request="r", kind="diagram", structures=["bolt"], parts=[], svg=SVG,
                            client=fake, model="m")
    assert v["usable"] is False and v["ok"] is False and v["missing"] == ["bolt"]
    assert v["note"]


async def test_note_trimmed_to_one_line_and_160_chars():
    fake = FakeGemini(answer(missing=["bolt"], note="line one\nline two " + "word " * 80))
    v = await judge_picture(request="r", kind="diagram", structures=["bolt"], parts=[], svg=SVG,
                            client=fake, model="m")
    assert "\n" not in v["note"] and len(v["note"]) <= 160 and v["note"].startswith("line one line two")
    assert not v["note"].endswith(" ")


@pytest.mark.parametrize("kind", ["chart", "map"])
async def test_chart_and_map_local_only(kind):
    fake = FakeGemini()
    v = await judge_picture(request="r", kind=kind, structures=["bolt"], parts=[], svg=SVG, client=fake, model="m")
    assert v == {"ok": True, "usable": True, "present": [], "missing": [], "note": "", "mock": False}
    assert fake.calls == []


async def test_chart_without_text_not_usable_but_map_fine():
    bare = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>'
    assert (await judge_picture(request="r", kind="chart", structures=[], parts=[], svg=bare,
                                client=FakeGemini(), model="m"))["usable"] is False
    assert (await judge_picture(request="r", kind="map", structures=[], parts=[], svg=bare,
                                client=FakeGemini(), model="m"))["usable"] is True


async def test_empty_structures_local_only():
    fake = FakeGemini()
    v = await judge_picture(request="r", kind="diagram", structures=[], parts=PARTS, svg=SVG, client=fake, model="m")
    assert v["ok"] and v["usable"] and v["present"] == [] and fake.calls == []


@pytest.mark.parametrize("svg", ["", "<svg><path", "<html><p>error</p></html>",
                                 '<svg xmlns="http://www.w3.org/2000/svg"><text>only words</text></svg>',
                                 '<!DOCTYPE svg [<!ENTITY a "aaaa">]><svg><path d="M0 0"/><text>&a;</text></svg>'])
async def test_broken_or_empty_svg_not_usable_and_no_gemini(svg):
    fake = FakeGemini()
    v = await judge_picture(request="r", kind="diagram", structures=["bolt"], parts=[], svg=svg, client=fake, model="m")
    assert v["usable"] is False and v["ok"] is False and v["missing"] == ["bolt"] and v["note"]
    assert fake.calls == []


@pytest.mark.parametrize("err", [RuntimeError("boom"), asyncio.TimeoutError(), None])
async def test_vendor_or_parse_problem_returns_none(err, caplog):
    fake = FakeGemini(err if err is not None else "not json")
    v = await judge_picture(request="r", kind="diagram", structures=["bolt"], parts=[], svg=SVG, client=fake, model="m")
    assert v is None
    assert len(caplog.records) == 1 and "\n" not in caplog.text.strip() and "Traceback" not in caplog.text


async def test_api_error_logged_with_code_only(caplog):
    from google.genai import errors
    fake = FakeGemini(errors.APIError(503, {"error": {"message": "secret detail", "status": "UNAVAILABLE"}}))
    assert await judge_picture(request="r", kind="diagram", structures=["bolt"], parts=[], svg=SVG,
                               client=fake, model="m") is None
    assert "503" in caplog.text and "secret detail" not in caplog.text


async def test_mock_mode_local_verdict_without_network(monkeypatch):
    def no_network():
        raise AssertionError("mock mode must not build a Gemini client")
    monkeypatch.setattr("app.planner._gemini", no_network)
    v = await judge_picture(request="r", kind="diagram", structures=["Blue gears", "bolt"], parts=PARTS, svg=SVG)
    assert v["mock"] is True and v["present"] == ["Blue gears"] and v["missing"] == ["bolt"] and not v["ok"]
    v = await judge_picture(request="r", kind="diagram", structures=["blue gear"], parts=PARTS, svg=SVG)
    assert v == {"ok": True, "usable": True, "present": ["blue gear"], "missing": [], "note": "", "mock": True}
    v = await judge_picture(request="r", kind="chart", structures=[], parts=[], svg=SVG)
    assert v["mock"] is True and v["ok"]


async def test_missing_model_with_key_returns_none(monkeypatch):
    monkeypatch.setattr(config, "settings", config.Settings(gemini_api_key="k"))
    assert await judge_picture(request="r", kind="diagram", structures=["bolt"], parts=[], svg=SVG) is None

"""Layout tests (D-016): Gemini is a fake object, so nothing leaves the machine.

Part names and numbers here are placeholders, not anatomy: what is tested is the checking.
"""
import json
import logging
import math

import pytest

from app import config, layout
from app.layout import make_layout, merge_layouts

@pytest.fixture(autouse=True)
def no_real_keys(monkeypatch):
    # A developer's .env must never turn a test into a paid call
    monkeypatch.setattr(config, "settings", config.Settings())


class FakeResponse:
    def __init__(self, text):
        self.text = text
        self.prompt_feedback = None


class FakeGemini:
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
        return FakeResponse(a)


def part(name, kind="region", label=None, bbox=(-0.5, -0.5, 0.5, 0.5)):
    return {"name": name, "label": label or name.replace("_", " ").title(), "color": "#cccccc", "kind": kind,
            "bbox": list(bbox), "area": 0.5}


PARTS = [part("part_a"), part("part_b"), part("part_c"), part("strand_d", kind="tube")]
SVG = ('<svg><title>Toy &amp; title</title><desc>Seen from <b>above</b>.</desc>'
       '<path d="M0 0L1 1L2 2Z"/></svg>')


def entry(name, z=0.0, depth=1.0, form="solid", attached_to=()):
    return {"name": name, "z": z, "depth": depth, "form": form, "attached_to": list(attached_to)}


def answer(*entries, side="none"):
    return json.dumps({"view": "from above", "front_to_back": [e["name"] for e in entries],
                       "parts": list(entries), "side_anterior": side})


async def run(fake, parts=PARTS, **kw):
    return await make_layout(parts, topic="toy", request="a toy, labelled", svg=SVG, client=fake, model="m", **kw)


@pytest.mark.asyncio
async def test_valid_answer_becomes_layout():
    fake = FakeGemini(answer(entry("part_a", 0.5, 1.2, "sheet", ["part_b"]), entry("part_b", -0.5, 0.8),
                             entry("part_c", 0.0, 1.0, "cord"), entry("strand_d", 0.1, 0.3, "cord", ["part_a"])))
    out = await run(fake)
    assert out == {"source": "gemini", "estimated": True, "side_anterior": None, "parts": [
        {"name": "part_a", "z": 0.5, "depth": 1.2, "form": "sheet", "attached_to": ["part_b"], "source": "gemini"},
        {"name": "part_b", "z": -0.5, "depth": 0.8, "form": "solid", "attached_to": [], "source": "gemini"},
        {"name": "part_c", "z": 0.0, "depth": 1.0, "form": "cord", "attached_to": [], "source": "gemini"},
        {"name": "strand_d", "z": 0.1, "depth": 0.3, "form": "cord", "attached_to": ["part_a"], "source": "gemini"},
    ]}
    cfg = fake.calls[0]["config"]
    assert cfg.response_mime_type == "application/json" and cfg.response_schema is layout._DraftLayout
    assert cfg.temperature <= 0.2


@pytest.mark.asyncio
async def test_message_carries_words_not_path_data():
    fake = FakeGemini(answer(*[entry(p["name"]) for p in PARTS]))
    await run(fake)
    msg = fake.calls[0]["contents"]
    assert "Toy & title" in msg and "Seen from above ." in msg
    assert "M0 0" not in msg and "<path" not in msg
    assert "a toy, labelled" in msg and all(p["name"] in msg for p in PARTS)


@pytest.mark.asyncio
async def test_names_normalised_to_given_names():
    fake = FakeGemini(answer(entry("Part A"), entry("PART-B"), entry("part_c "), entry("Strand D")))
    out = await run(fake)
    assert [p["name"] for p in out["parts"]] == ["part_a", "part_b", "part_c", "strand_d"]


@pytest.mark.asyncio
async def test_label_resolves_to_name():
    parts = [part("p1", label="Front Plate"), part("p2", label="Back Plate")]
    out = await run(FakeGemini(answer(entry("Front plate", 0.4), entry("back plate", -0.4))), parts=parts)
    assert [(p["name"], p["z"]) for p in out["parts"]] == [("p1", 0.4), ("p2", -0.4)]


@pytest.mark.asyncio
async def test_unknown_names_dropped():
    out = await run(FakeGemini(answer(entry("part_a"), entry("part_b"), entry("invented_part"), entry(""))))
    assert [p["name"] for p in out["parts"]] == ["part_a", "part_b"]


@pytest.mark.asyncio
async def test_values_clamped_and_non_finite_dropped():
    out = await run(FakeGemini(answer(entry("part_a", 7, 9), entry("part_b", -3, 0.01),
                                      {**entry("part_c"), "z": "nan"}, {**entry("strand_d"), "depth": None})))
    by = {p["name"]: p for p in out["parts"]}
    assert (by["part_a"]["z"], by["part_a"]["depth"]) == (1.0, 2.5)
    assert (by["part_b"]["z"], by["part_b"]["depth"]) == (-1.0, 0.2)
    assert set(by) == {"part_a", "part_b"}
    assert all(math.isfinite(p["z"]) and math.isfinite(p["depth"]) for p in out["parts"])


@pytest.mark.asyncio
async def test_infinity_from_json_dropped():
    raw = '{"view": "", "front_to_back": [], "side_anterior": "none", "parts": [' \
          '{"name": "part_a", "z": Infinity, "depth": 1, "form": "solid", "attached_to": []},' \
          '{"name": "part_b", "z": 0, "depth": 1, "form": "solid", "attached_to": []},' \
          '{"name": "part_c", "z": 0, "depth": 1, "form": "solid", "attached_to": []}]}'
    out = await run(FakeGemini(raw))
    assert [p["name"] for p in out["parts"]] == ["part_b", "part_c"]


@pytest.mark.asyncio
async def test_duplicate_names_keep_first():
    out = await run(FakeGemini(answer(entry("part_a", 0.3), entry("Part A", -0.9), entry("part_b"), entry("part_c"))))
    assert [(p["name"], p["z"]) for p in out["parts"] if p["name"] == "part_a"] == [("part_a", 0.3)]


@pytest.mark.asyncio
async def test_bad_form_becomes_solid():
    out = await run(FakeGemini(answer(entry("part_a", form="blob"), entry("part_b", form=" SHEET "),
                                      {**entry("part_c"), "form": 3})))
    assert [p["form"] for p in out["parts"]] == ["solid", "sheet", "solid"]


@pytest.mark.asyncio
async def test_attached_to_filtered():
    out = await run(FakeGemini(answer(entry("part_a", attached_to=["part_a", "Part B", "nowhere", "part_b", 5]),
                                      {**entry("part_b"), "attached_to": "part_a"}, entry("part_c"))))
    by = {p["name"]: p for p in out["parts"]}
    assert by["part_a"]["attached_to"] == ["part_b"]
    assert by["part_b"]["attached_to"] == []


@pytest.mark.asyncio
async def test_too_few_parts_retried_once_then_none(caplog):
    fake = FakeGemini(answer(entry("part_a")), answer(entry("strand_d")))
    with caplog.at_level(logging.WARNING, logger="app.layout"):
        assert await run(fake) is None
    assert len(fake.calls) == 2
    assert len(caplog.records) == 1 and "too few" in caplog.records[0].getMessage()


@pytest.mark.asyncio
async def test_too_few_then_enough_succeeds():
    fake = FakeGemini("not json", answer(entry("part_a"), entry("part_b")))
    out = await run(fake)
    assert len(fake.calls) == 2 and [p["name"] for p in out["parts"]] == ["part_a", "part_b"]


@pytest.mark.asyncio
async def test_vendor_exception_returns_none_without_raising(caplog):
    from google.genai import errors
    for exc in (errors.APIError(503, {"error": {"message": "overloaded", "status": "UNAVAILABLE"}}),
                RuntimeError("socket closed")):
        fake = FakeGemini(exc)
        caplog.clear()
        with caplog.at_level(logging.WARNING, logger="app.layout"):
            assert await run(fake) is None
        assert len(fake.calls) == 1
        rec = caplog.records[0]
        assert rec.exc_info is None and "\n" not in rec.getMessage()


@pytest.mark.asyncio
async def test_timeout_returns_none(monkeypatch):
    import asyncio

    class Slow(FakeGemini):
        async def generate_content(self, **kw):
            await asyncio.sleep(5)

    monkeypatch.setattr(layout, "TIMEOUT_S", 0.01)
    assert await run(Slow()) is None


@pytest.mark.asyncio
async def test_mock_mode_returns_none_without_network(monkeypatch):
    def boom():
        raise AssertionError("no client may be built in mock mode")
    monkeypatch.setattr(layout.planner, "_gemini", boom)
    assert await make_layout(PARTS, topic="t", request="r", svg=SVG) is None


@pytest.mark.asyncio
async def test_empty_parts_never_call():
    fake = FakeGemini()
    assert await run(fake, parts=[]) is None and fake.calls == []


@pytest.mark.asyncio
async def test_side_anterior_only_with_side_parts():
    full = [entry(p["name"]) for p in PARTS]
    assert (await run(FakeGemini(answer(*full, side="left"))))["side_anterior"] is None
    fake = FakeGemini(answer(*full, side="Right"))
    out = await run(fake, side_parts=[part("side_x")])
    assert out["side_anterior"] == "right"
    assert "side_x" in fake.calls[0]["contents"]
    assert (await run(FakeGemini(answer(*full, side="up")), side_parts=[part("side_x")]))["side_anterior"] is None


@pytest.mark.asyncio
async def test_side_parts_names_never_in_layout():
    out = await run(FakeGemini(answer(entry("part_a"), entry("part_b"), entry("side_x"))), side_parts=[part("side_x")])
    assert "side_x" not in [p["name"] for p in out["parts"]]


def base_layout():
    return {"source": "gemini", "estimated": True, "side_anterior": "left", "parts": [
        {"name": "part_a", "z": 0.5, "depth": 1.0, "form": "sheet", "attached_to": ["part_b"], "source": "gemini"},
        {"name": "part_b", "z": -0.5, "depth": 1.0, "form": "cord", "attached_to": [], "source": "gemini"}]}


def measured_layout(*entries):
    return {"source": "side_view", "estimated": True, "side_anterior": None,
            "parts": [{"name": n, "z": z, "depth": d, "source": "side_view"} for n, z, d in entries]}


def test_merge_overrides_measured_parts_only():
    base = base_layout()
    out = merge_layouts(base, measured_layout(("part_a", -0.2, 2.0)))
    assert out["source"] == "gemini+side_view" and out["estimated"] is True and out["side_anterior"] == "left"
    a, b = out["parts"]
    assert a == {"name": "part_a", "z": -0.2, "depth": 2.0, "form": "sheet", "attached_to": ["part_b"],
                 "source": "side_view"}
    assert b == base_layout()["parts"][1]
    assert base == base_layout()  # never edited in place


def test_merge_adds_parts_only_measured():
    out = merge_layouts(base_layout(), measured_layout(("part_z", 0.1, 0.5)))
    assert out["parts"][-1] == {"name": "part_z", "z": 0.1, "depth": 0.5, "form": "solid", "attached_to": [],
                                "source": "side_view"}


def test_merge_none_handling():
    assert merge_layouts(None, None) is None
    assert merge_layouts(base_layout(), None) == base_layout()
    out = merge_layouts(None, measured_layout(("part_a", 0.3, 1.1)))
    assert out["source"] == "side_view" and out["estimated"] is True and out["side_anterior"] is None
    assert out["parts"] == [{"name": "part_a", "z": 0.3, "depth": 1.1, "form": "solid", "attached_to": [],
                             "source": "side_view"}]


def test_merge_clamps_and_skips_bad_measurements():
    out = merge_layouts(base_layout(), measured_layout(("part_a", 4.0, 0.0), ("part_b", float("nan"), 1.0)))
    assert (out["parts"][0]["z"], out["parts"][0]["depth"]) == (1.0, 0.2)
    assert out["parts"][1]["source"] == "gemini"
    assert merge_layouts(base_layout(), measured_layout()) == base_layout()

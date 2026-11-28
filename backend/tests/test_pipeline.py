import io
from pathlib import Path

import pytest
import trimesh

from app.svg2mesh.builder import GeminiBuilder, InflationBuilder

FIX = Path(__file__).parent / "fixtures"


def _build(name):
    glb, manifest = InflationBuilder().build((FIX / name).read_text())
    scene = trimesh.load(io.BytesIO(glb), file_type="glb")
    return glb, manifest, scene


@pytest.mark.parametrize("name", ["knee.svg", "heart_cut.svg"])
def test_fixture_round_trips(name):
    glb, manifest, scene = _build(name)
    assert glb[:4] == b"glTF"
    names = [m["name"] for m in manifest]
    assert len(set(names)) == len(names)
    assert set(names) <= set(scene.graph.nodes)
    for m in manifest:
        assert m["kind"] in {"region", "tube"}
        assert len(m["centroid"]) == 3 and len(m["bbox"]) == 2
        assert m["color"].startswith("#") and len(m["color"]) == 7


def test_knee_names():
    _, manifest, _ = _build("knee.svg")
    names = {m["name"] for m in manifest}
    assert {"femur", "tibia", "acl"} <= names
    acl = next(m for m in manifest if m["name"] == "acl")
    femur = next(m for m in manifest if m["name"] == "femur")
    assert acl["label"] == "ACL"
    assert acl["bbox"][1][2] > femur["bbox"][1][2] * 0.6  # lifted onto the bones


def test_no_usable_region_raises():
    svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text x="1" y="1">x</text></svg>'
    with pytest.raises(ValueError):
        InflationBuilder().build(svg)


def test_gemini_builder_is_a_stub():
    with pytest.raises(NotImplementedError):
        GeminiBuilder().build("<svg/>")

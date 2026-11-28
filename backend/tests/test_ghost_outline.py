"""A part drawn only as a closed outline becomes a see-through solid, not a wire ring."""
import json
import struct
from pathlib import Path

from app.svg2mesh.builder import InflationBuilder

KNEE = Path(__file__).resolve().parents[2] / "samples" / "knee-labelled.svg"


def _gltf(glb: bytes) -> dict:
    return json.loads(glb[20:20 + struct.unpack_from("<I", glb, 12)[0]])


def test_outline_only_part_is_a_see_through_solid():
    glb, manifest = InflationBuilder().build(KNEE.read_text(encoding="utf-8"))
    by_id = {m["id"]: m for m in manifest}
    patella = by_id["patella"]
    assert patella["kind"] == "region" and patella.get("ghost") is True
    lo, hi = patella["bbox"]
    assert hi[2] - lo[2] > 0.02  # it has depth: a body, not a flat ring
    materials = {m["name"]: m for m in _gltf(glb)["materials"]}
    assert materials["patella"].get("alphaMode") == "BLEND"
    assert materials["patella"]["pbrMetallicRoughness"]["baseColorFactor"][3] < 1.0


def test_filled_parts_stay_solid():
    glb, manifest = InflationBuilder().build(KNEE.read_text(encoding="utf-8"))
    by_id = {m["id"]: m for m in manifest}
    assert "ghost" not in by_id["femur"]
    materials = {m["name"]: m for m in _gltf(glb)["materials"]}
    assert "alphaMode" not in materials["femur"]
    assert materials["femur"]["pbrMetallicRoughness"]["baseColorFactor"][3] == 1.0


def test_ghost_part_has_no_outline_ring():
    glb, _ = InflationBuilder().build(KNEE.read_text(encoding="utf-8"))
    g = _gltf(glb)
    mesh = next(m for m in g["meshes"] if m["name"] == "patella")
    # The solid has one colour. A black outline tube in the same mesh would add a second colour,
    # which the exporter stores as per-vertex colours.
    assert "COLOR_0" not in mesh["primitives"][0]["attributes"]

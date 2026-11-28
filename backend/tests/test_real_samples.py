"""Real F13 Espresso output: the shapes the demo actually feeds the pipeline."""
import io
import json
import struct
import time
from pathlib import Path

import pytest
import trimesh

from app.svg2mesh.builder import InflationBuilder

FIX = Path(__file__).parent / "fixtures"
SAMPLES = {
    "f13_heart_drawing.svg": {"aorta", "left_ventricle", "right_atrium"},
    "f13_heart_diagram.svg": {"aorta", "left_ventricle", "right_atrium", "aortic_valve", "heart_muscle"},
    "f13_knee_drawing.svg": {"femur", "tibia", "patella"},
    "f13_knee_diagram.svg": {"femur", "tibia", "anterior_cruciate_ligament", "patella"},
}
BANNED = ("flow", "legend", "arrow", "oxygenated", "deoxygenated", "label")


def _node_names(glb: bytes) -> list[str]:
    n = struct.unpack("<I", glb[12:16])[0]
    gltf = json.loads(glb[20:20 + n])
    return [nd["name"] for nd in gltf["nodes"]]


@pytest.fixture(scope="module", params=sorted(SAMPLES))
def built(request):
    t = time.perf_counter()
    glb, manifest = InflationBuilder().build((FIX / request.param).read_text())
    return request.param, glb, manifest, time.perf_counter() - t


def test_builds_fast_and_small(built):
    _, glb, _, seconds = built
    assert seconds < 10.0
    assert len(glb) < 8_000_000


def test_nodes_match_manifest(built):
    _, glb, manifest, _ = built
    names = [m["name"] for m in manifest]
    assert _node_names(glb) == names
    assert len(set(names)) == len(names)
    scene = trimesh.load(io.BytesIO(glb), file_type="glb")
    assert set(names) <= set(scene.graph.nodes)


def test_expected_parts_and_no_annotation(built):
    name, _, manifest, _ = built
    names = {m["name"] for m in manifest}
    assert SAMPLES[name] <= names
    assert not any(b in n for n in names for b in BANNED)


def test_single_region_parts_are_watertight(built):
    _, glb, manifest, _ = built
    scene = trimesh.load(io.BytesIO(glb), file_type="glb", process=False)
    checked = 0
    for m in manifest:
        if m["kind"] != "region":
            continue
        mesh = scene.geometry[m["name"]].copy()
        mesh.merge_vertices()
        parts = mesh.split(only_watertight=False)
        if len(parts) == 1:
            assert mesh.is_watertight, m["name"]
            checked += 1
    assert checked > 0

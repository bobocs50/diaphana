from pathlib import Path

import pytest

from app.svg2mesh.parse import parse_svg

FIX = Path(__file__).parent / "fixtures"


def test_knee_regions_leaders_labels():
    p = parse_svg((FIX / "knee.svg").read_text())
    assert len(p.regions) == 5  # white background rect skipped
    assert len(p.leaders) == 2
    assert sorted(lb.text for lb in p.labels) == ["ACL", "Femur", "Tibia"]


def test_heart_cut_holes_and_tubes():
    p = parse_svg((FIX / "heart_cut.svg").read_text())
    wall = max(p.regions, key=lambda r: r.geom.area)
    assert len(wall.geom.interiors) == 4
    assert len(p.tubes) == 3


def test_viewbox_origin_is_kept():
    p = parse_svg((FIX / "f13_heart_diagram.svg").read_text())
    assert p.viewbox == (-317, -338, 640, 602)
    minx, miny, maxx, maxy = p.regions[0].geom.bounds
    assert minx > -317 and maxx < 323 and miny > -338


def test_drawing_halos_are_not_doubled():
    p = parse_svg((FIX / "f13_heart_drawing.svg").read_text())
    assert len(p.leaders) == 12
    assert not p.tubes


def test_diagram_semantics():
    p = parse_svg((FIX / "f13_heart_diagram.svg").read_text())
    keys = {r.part_key for r in p.regions}
    assert "flow" not in keys and None not in keys
    assert {"aortic-valve", "pulmonary-valve", "heart-muscle"} <= keys
    assert {s.part_key for s in p.tubes} == {"tendons"}


def test_odd_input():
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50">'
           '<path d="M0 0 L10 10 L10 0 L0 10 Z" fill="#f00"/>'   # bow tie
           '<path d="M0 0 L0 0 Z" fill="#0f0"/><text>no xy</text>'
           '<polygon points="20,20 40,20 40,40 20,40" fill="#00f"/></svg>')
    p = parse_svg(svg)
    assert p.viewbox == (0.0, 0.0, 100.0, 50.0)
    assert len(p.regions) == 2
    with pytest.raises(ValueError):
        parse_svg("<svg")

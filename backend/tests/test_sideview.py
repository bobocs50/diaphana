import math
import time
from pathlib import Path

import pytest

from app.svg2mesh.sideview import analyse, measure_side_view

FIX = Path(__file__).parent / "fixtures"
FILL = "#d9d9d9"


def svg(shapes, size=(400, 400), origin=(0, 0)):
    """Toy F13-style diagram: one data-part group per shape, named by a comment as F13 does."""
    body = []
    for name, (x, y, w, h), *style in shapes:
        paint = f'fill="{FILL}" stroke="#000000" stroke-width="1"' if not style else style[0]
        body.append(f'<g data-part="{name}"><!--{name}--><rect x="{x}" y="{y}" width="{w}" '
                    f'height="{h}" {paint}/></g>')
    ox, oy = origin
    w, h = size
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{ox} {oy} {w} {h}" width="{w}" height="{h}">'
            f'<rect x="{ox}" y="{oy}" width="{w}" height="{h}" fill="#ffffff" data-role="background"/>'
            + "".join(body) + "</svg>")


# Front view: three blocks stacked top to bottom, widths 100 / 60 / 80 px.
FRONT = svg([("block-a", (150, 40, 100, 80)),
             ("block-b", (170, 160, 60, 100)),
             ("block-c", (160, 300, 80, 60))])
DEPTHS = {"block-a": 0.5, "block-b": 1.5, "block-c": 1.0}
FRONT_W = {"block-a": 100, "block-b": 60, "block-c": 80}
FRONT_Y = {"block-a": (40, 80), "block-b": (160, 100), "block-c": (300, 60)}
SIDE_X = {"block-a": 60, "block-b": 200, "block-c": 300}   # left edge of each block in the side view


def side(scale=1.0, dy=0.0, cx=200.0, cy=200.0, order=None, size=(400, 400), extra=()):
    """The same blocks seen from the side, drawn `scale` times larger about the centre, shifted dy."""
    shapes = []
    for n in order or DEPTHS:
        y, h = FRONT_Y[n]
        w = DEPTHS[n] * FRONT_W[n]
        x = SIDE_X[n]
        shapes.append((n, (cx + (x - cx) * scale, cy + (y - cy) * scale + dy, w * scale, h * scale)))
    return svg(shapes + list(extra), size=size)


def by_name(layout):
    return {p["name"]: p for p in layout["parts"]}


def test_layout_shape_matches_contract():
    out = measure_side_view(FRONT, side(), "right")
    assert out["source"] == "side_view" and out["estimated"] is True and out["side_anterior"] == "right"
    assert set(by_name(out)) == {"block_a", "block_b", "block_c"}
    for p in out["parts"]:
        assert set(p) == {"name", "z", "depth", "form", "attached_to", "source"}
        assert p["form"] == "solid" and p["attached_to"] == [] and p["source"] == "side_view"
        assert -1 <= p["z"] <= 1 and 0.2 <= p["depth"] <= 2.5


def test_depth_is_side_extent_over_front_width():
    parts = by_name(measure_side_view(FRONT, side(), "right"))
    for n, d in DEPTHS.items():
        # +1 px of stroke on each side of both boxes is the only error source
        assert parts[n.replace("-", "_")]["depth"] == pytest.approx(d, rel=0.04)


def test_z_sign_follows_anterior():
    right = by_name(measure_side_view(FRONT, side(), "right"))
    left = by_name(measure_side_view(FRONT, side(), "left"))
    # block-a is drawn leftmost, block-c rightmost in the side view
    assert right["block_a"]["z"] < 0 < right["block_c"]["z"]
    assert left["block_a"]["z"] > 0 > left["block_c"]["z"]
    for n in right:
        assert left[n]["z"] == pytest.approx(-right[n]["z"])
    # the side drawing spans block-a's left edge to block-c's right edge: those touch -1 / +1
    assert right["block_a"]["z"] > -1 and right["block_a"]["z"] < -0.5
    assert right["block_c"]["z"] > 0.5


@pytest.mark.parametrize("scale,dy", [(1.3, 25.0), (0.7, -30.0), (1.0, 40.0)])
def test_registration_recovers_scale_and_offset(scale, dy):
    layout, reg = analyse(FRONT, side(scale=scale, dy=dy), "right")
    assert reg.mode == "free"
    assert reg.scale == pytest.approx(scale, rel=0.02)
    assert reg.rms < 0.01
    parts = by_name(layout)
    for n, d in DEPTHS.items():
        assert parts[n.replace("-", "_")]["depth"] == pytest.approx(d, rel=0.05)


def test_registration_survives_a_different_canvas():
    # Same drawing at 1.5x on a 1.5x canvas: normalised units make it the same picture.
    big = side(scale=1.5, cx=0, cy=0, size=(600, 600))
    layout, reg = analyse(FRONT, big, "right")
    assert reg.scale == pytest.approx(1.0, rel=0.02)
    assert by_name(layout)["block_b"]["depth"] == pytest.approx(1.5, rel=0.05)


def test_part_drawn_elsewhere_is_dropped_not_measured():
    front = svg([("block-a", (150, 40, 100, 80)), ("block-b", (170, 160, 60, 100)),
                 ("block-c", (160, 300, 80, 60)), ("block-d", (100, 140, 40, 40))])
    s = side(extra=[("block-d", (330, 300, 40, 40))])   # same name, 160 px lower: disagrees
    layout, reg = analyse(front, s, "right")
    assert reg.dropped == ["block_d"]
    assert "block_d" not in by_name(layout)


def test_outline_only_part_is_measured_from_its_stroke():
    y, h = FRONT_Y["block-b"]
    s = side(order=["block-a", "block-c"],
             extra=[("block-b", (200, y, 90, h), 'fill="none" stroke="#000000" stroke-width="2"')])
    parts = by_name(measure_side_view(FRONT, s, "right"))
    assert parts["block_b"]["depth"] == pytest.approx(1.5, rel=0.05)


def test_fewer_than_two_shared_parts_is_none():
    front = svg([("block-a", (150, 40, 100, 80)), ("block-b", (170, 160, 60, 100))])
    s = svg([("block-a", (60, 40, 50, 80)), ("block-z", (200, 160, 90, 100))])
    assert measure_side_view(front, s, "right") is None


def test_disagreeing_views_are_none():
    # The side stacks the same names in the opposite vertical order.
    s = svg([("block-a", (60, 300, 50, 60)), ("block-b", (200, 40, 90, 80)), ("block-c", (300, 150, 80, 120))])
    assert measure_side_view(FRONT, s, "right") is None


def test_unnamed_shapes_never_pair():
    plain = lambda rects: ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">'
                           + "".join(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{FILL}"/>'
                                     for x, y, w, h in rects) + "</svg>")
    f = plain([(150, 40, 100, 80), (170, 160, 60, 100), (160, 300, 80, 60)])
    s = plain([(60, 40, 50, 80), (200, 160, 90, 100), (300, 300, 80, 60)])
    assert measure_side_view(f, s, "right") is None


@pytest.mark.parametrize("front,side_svg,anterior", [
    ("", "", "right"),
    ("not an svg", FRONT, "right"),
    (FRONT, "<svg", "left"),
    ("<svg xmlns='http://www.w3.org/2000/svg'/>", FRONT, "left"),
    (FRONT, side(), "up"),
    (FRONT, side(), None),
    (None, side(), "right"),
])
def test_garbage_is_none(front, side_svg, anterior):
    assert measure_side_view(front, side_svg, anterior) is None


@pytest.fixture(scope="module")
def knee():
    return (FIX / "f13_knee_front_view.svg").read_text(), (FIX / "f13_knee_side_view.svg").read_text()


@pytest.mark.parametrize("anterior", ["left", "right"])
def test_real_f13_knee_pair_gives_finite_measurements(knee, anterior):
    t = time.perf_counter()
    layout, reg = analyse(*knee, anterior)
    elapsed = time.perf_counter() - t
    assert reg is not None and layout is not None
    print(f"\nanterior={anterior} mode={reg.mode} scale={reg.scale:.3f} offset={reg.offset:+.3f} "
          f"rms={reg.rms:.3f} used={reg.used} dropped={reg.dropped} ({elapsed:.3f}s)")
    for p in layout["parts"]:
        print(f"  {p['name']:22s} z={p['z']:+.3f} depth={p['depth']:.3f}")
    shared = {"femur", "tibia", "patella", "articular_cartilage"}   # names both SVGs carry
    names = {p["name"] for p in layout["parts"]}
    assert len(names) >= 2 and names <= shared
    for p in layout["parts"]:
        assert math.isfinite(p["z"]) and -1 <= p["z"] <= 1
        assert math.isfinite(p["depth"]) and 0.2 <= p["depth"] <= 2.5
    assert measure_side_view(*knee, anterior) == layout


def test_real_pair_flips_with_anterior_and_is_fast(knee):
    t = time.perf_counter()
    right = by_name(measure_side_view(*knee, "right"))
    assert time.perf_counter() - t < 0.3
    left = by_name(measure_side_view(*knee, "left"))
    for n in right:
        assert left[n]["z"] == pytest.approx(-right[n]["z"])
        assert left[n]["depth"] == right[n]["depth"]

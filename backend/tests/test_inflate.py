import numpy as np
import trimesh
from shapely.geometry import Point, box

from app.svg2mesh.inflate import inflate_polygon


def _mesh(geom):
    blobs = inflate_polygon(geom, target_tris=3000)
    assert len(blobs) == 1
    b = blobs[0]
    return b, trimesh.Trimesh(b.vertices, b.faces, process=False)


def test_disk_becomes_hemisphere():
    b, m = _mesh(Point(0, 0).buffer(1.0, 256))
    assert abs(b.vertices[:, 2].max() - 1.0) <= 0.03
    front = b.vertices[b.vertices[:, 2] > 0]
    r = np.hypot(front[:, 0], front[:, 1])
    sel = np.abs(r - 0.5) < 0.05
    assert np.allclose(front[sel, 2], np.sqrt(1 - r[sel] ** 2), atol=0.03)
    assert m.is_watertight and m.volume > 0


def test_rectangle_is_round_in_cross_section():
    b, m = _mesh(box(-2, -0.5, 2, 0.5))
    assert abs(b.vertices[:, 2].max() - 0.5) <= 0.025
    mid = b.vertices[(np.abs(b.vertices[:, 0]) < 0.1) & (b.vertices[:, 2] > 0)]
    circle = np.sqrt(np.maximum(0.25 - mid[:, 1] ** 2, 0))
    assert np.max(np.abs(mid[:, 2] - circle)) < 0.05
    assert m.is_watertight and m.volume > 0


def test_annulus_is_flat_on_both_rings():
    ring = Point(0, 0).buffer(1.0, 128).difference(Point(0, 0).buffer(0.5, 64))
    b, m = _mesh(ring)
    r = np.hypot(b.vertices[:, 0], b.vertices[:, 1])
    on_rings = (np.abs(r - 1.0) < 1e-6) | (np.abs(r - 0.5) < 1e-6)
    assert on_rings.sum() > 100
    assert np.abs(b.vertices[on_rings, 2]).max() < 1e-9
    assert m.is_watertight and m.volume > 0


def test_thin_strip_still_rises():
    b, _ = _mesh(box(0, 0, 3, 0.02))
    assert b.vertices[:, 2].max() > 0.008


def test_normals_point_outward():
    b, m = _mesh(Point(0, 0).buffer(1.0, 128))
    assert np.median((m.vertex_normals * b.normals).sum(1)) > 0.99

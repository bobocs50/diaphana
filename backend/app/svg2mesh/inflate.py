"""Inflate a flat 2D region into a closed, rounded 3D blob.

Method, and where each idea comes from:
- The height is Baran & Lehtinen's inflation (Notes on Inflating Curves, MIT tech report, 2009):
  solve Δu = -4 with u = 0 on every boundary loop (holes included), then z = √u. Ink-and-Ray
  (Sýkora et al., ACM TOG 2014) uses the same Poisson inflation with a per-region scale, and
  Dvorožňák et al. (Expressive 2018) use c = 4 for a hemispherical profile on circles.
- Why √u: on a disk of radius R the solution is u = R² - r², so √u = √(R² - r²) is exactly a
  hemisphere of height R. The root also makes the surface vertical at the rim, so the front and
  the back meet without a crease; u alone is a paraboloid with a finite rim slope.
- Discretisation follows Monster Mash (Dvorožňák et al., SIGGRAPH Asia 2020): cotangent Laplacian
  on a constrained Delaunay triangulation, vertex mass = 1/3 of the incident triangle areas.
- The back is a copy of the front, as in Teddy (Igarashi et al., SIGGRAPH 1999) and Monster Mash;
  flattening it to 0.85 is our own choice, not from a paper.
- Normals are analytic, n ∝ (-s∇u, 2√u), which turns in-plane at the rim (Baran & Lehtinen's
  argument), so shading has no faceted band where front meets back.
- Stacking later parts on earlier ones by document order mirrors the depth-order constraints of
  Ink-and-Ray and Monster Mash, but our fixed lift (0.6 × the highest earlier surface under the
  footprint, done in builder.py) is the product brief's rule, not any paper's solver.

Deviation from the plain formula: √u is only round for a disk. On a strip of half-width a it gives
u = 2(a² - y²), an ellipse √2 times taller than wide. Each piece is therefore scaled so its peak
equals its inscribed radius (shapely.maximum_inscribed_circle): z = k · r_in · √(u / max u).
A disk is unchanged (peak R) and a strip becomes a true half-circle of height a.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import scipy.sparse as sp
import shapely
import triangle as tr
from scipy.sparse.linalg import spsolve
from shapely import make_valid
from shapely.geometry import Polygon

BACK_RATIO = 0.85


@dataclass
class Flat:
    """A triangulated region: 2D vertices, CCW faces, which vertices sit on the outline."""
    xy: np.ndarray        # (n, 2)
    faces: np.ndarray     # (m, 3) int, counter-clockwise seen from +z
    boundary: np.ndarray  # (n,) bool


@dataclass
class Blob:
    vertices: np.ndarray  # (k, 3)
    faces: np.ndarray     # (f, 3) outward winding
    flat: Flat
    front: np.ndarray     # (n,) absolute front height per flat vertex
    face_xy: np.ndarray   # (f, 2) centroid of each face in the plane, for colouring
    normals: np.ndarray   # (k, 3) analytic, unit


def _polygons(geom) -> list[Polygon]:
    if geom is None or geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    out = []
    for g in getattr(geom, "geoms", []):
        out.extend(_polygons(g))
    return out


def _prepare(poly: Polygon, tol: float) -> list[Polygon]:
    """Simplify and repair so triangle never sees duplicate points or self-touching rings."""
    p = poly.simplify(tol, preserve_topology=True) if tol > 0 else poly
    if not p.is_valid:
        p = make_valid(p)
    return [q for q in _polygons(p) if q.area > 0 and len(q.exterior.coords) >= 4]


def triangulate(poly: Polygon, max_area: float, min_angle: float = 28.0) -> Flat | None:
    snap = max(np.sqrt(max_area) * 1e-3, 1e-9)
    index: dict[tuple[int, int], int] = {}
    pts: list[tuple[float, float]] = []
    segs: list[tuple[int, int]] = []

    def vid(x, y):
        key = (round(x / snap), round(y / snap))
        if key not in index:
            index[key] = len(pts)
            pts.append((x, y))
        return index[key]

    def add_ring(coords):
        ids = [vid(x, y) for x, y in np.asarray(coords)[:-1]]
        dedup = [i for k, i in enumerate(ids) if i != ids[k - 1]]
        if len(dedup) < 3:
            return False
        for k in range(len(dedup)):
            a, b = dedup[k], dedup[(k + 1) % len(dedup)]
            if a != b:
                segs.append((min(a, b), max(a, b)))
        return True

    if not add_ring(poly.exterior.coords):
        return None
    holes = []
    for ring in poly.interiors:
        hp = Polygon(ring)
        if hp.area <= max_area * 0.05:
            continue
        if add_ring(ring.coords):
            holes.append(hp.representative_point().coords[0])
    segs = sorted(set(segs))
    data = {"vertices": np.asarray(pts, float), "segments": np.asarray(segs, int)}
    if holes:
        data["holes"] = np.asarray(holes, float)
    try:
        res = tr.triangulate(data, f"pq{min_angle:g}a{max_area:.10f}Q")
    except Exception:
        try:
            res = tr.triangulate(data, "pQ")
        except Exception:
            return None
    if "triangles" not in res or len(res["triangles"]) == 0:
        return None
    xy = res["vertices"]
    faces = res["triangles"].astype(np.int64)
    marks = res.get("vertex_markers")
    if marks is not None:
        boundary = marks.ravel() != 0
    else:
        boundary = np.zeros(len(xy), bool)
    # Edges used by one triangle are the outline whatever the markers say.
    e = np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), axis=1)
    uniq, counts = np.unique(e, axis=0, return_counts=True)
    boundary[uniq[counts == 1].ravel()] = True
    used = np.zeros(len(xy), bool)
    used[faces.ravel()] = True
    if not used.all():
        remap = np.cumsum(used) - 1
        xy, boundary, faces = xy[used], boundary[used], remap[faces]
    a = xy[faces]
    signed = (a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1])
    faces = faces[signed != 0]
    signed = signed[signed != 0]
    flip = signed < 0
    faces[flip] = faces[flip][:, [0, 2, 1]]
    if len(faces) == 0:
        return None
    return Flat(xy, faces, boundary)


def poisson(flat: Flat, rhs: float = 4.0) -> np.ndarray:
    """Solve Δu = -rhs with u = 0 on the outline (cotangent Laplacian, lumped mass)."""
    V, F = flat.xy, flat.faces
    n = len(V)
    p0, p1, p2 = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]

    def cot(a, b, c):  # angle at a in triangle abc
        u, v = b - a, c - a
        cross = np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0])
        return (u * v).sum(1) / np.maximum(cross, 1e-20)

    c0, c1, c2 = cot(p0, p1, p2), cot(p1, p2, p0), cot(p2, p0, p1)
    I = np.concatenate([F[:, 1], F[:, 2], F[:, 0]])
    J = np.concatenate([F[:, 2], F[:, 0], F[:, 1]])
    W = 0.5 * np.concatenate([c0, c1, c2])
    K = sp.coo_matrix((np.concatenate([-W, -W]), (np.concatenate([I, J]), np.concatenate([J, I]))), shape=(n, n)).tocsr()
    K = K - sp.diags(np.asarray(K.sum(axis=1)).ravel())
    area = 0.5 * np.abs((p1 - p0)[:, 0] * (p2 - p0)[:, 1] - (p1 - p0)[:, 1] * (p2 - p0)[:, 0])
    mass = np.bincount(F.ravel(), weights=np.repeat(area / 3.0, 3), minlength=n)
    inner = ~flat.boundary
    u = np.zeros(n)
    if inner.sum() == 0:
        return u
    Kii = K[inner][:, inner].tocsc()
    try:
        u[inner] = spsolve(Kii, rhs * mass[inner])
    except Exception:
        return u
    u[~np.isfinite(u)] = 0.0
    return u


def inscribed_radius(poly: Polygon) -> float:
    try:
        return float(shapely.maximum_inscribed_circle(poly, max(poly.length, 1e-9) * 1e-4).length)
    except Exception:
        return float(np.sqrt(max(poly.area, 0.0) / np.pi))


def max_triangle_area(poly: Polygon, target_tris: int, cap_tris: int = 6000) -> float:
    """Area bound from both the budget and the region's width, so thin parts still get interior
    vertices (with only rim vertices u is 0 everywhere and the part renders flat)."""
    by_count = poly.area / max(target_tris, 20) * 1.6
    r = inscribed_radius(poly)
    by_width = 0.45 * (r / 1.5) ** 2
    floor = poly.area / cap_tris
    return max(min(by_count, by_width), floor, 1e-12)


@dataclass
class Profile:
    u: np.ndarray       # Poisson solution
    scale: float        # z = scale * sqrt(u)
    peak: float         # max height before any cap


def profile(flat: Flat, poly: Polygon, thickness: float = 1.0) -> Profile:
    u = np.maximum(poisson(flat), 0.0)
    umax = float(u.max()) if len(u) else 0.0
    if umax <= 0:
        return Profile(u, 0.0, 0.0)
    try:
        radius = float(shapely.distance(poly.boundary, shapely.points(flat.xy)).max())
        # Mesh vertices rarely land on the exact centre; the inscribed circle does.
        radius = max(radius, inscribed_radius(poly))
    except Exception:
        radius = float(np.sqrt(umax))
    scale = thickness * radius / np.sqrt(umax)
    return Profile(u, scale, scale * np.sqrt(umax))


def heights(flat: Flat, poly: Polygon, thickness: float = 1.0) -> np.ndarray:
    pr = profile(flat, poly, thickness)
    return pr.scale * np.sqrt(pr.u)


def _vertex_gradients(flat: Flat, u: np.ndarray) -> np.ndarray:
    V, F = flat.xy, flat.faces
    p0, p1, p2 = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    e1, e2 = p1 - p0, p2 - p0
    det = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
    du1, du2 = u[F[:, 1]] - u[F[:, 0]], u[F[:, 2]] - u[F[:, 0]]
    safe = np.where(np.abs(det) < 1e-30, 1e-30, det)
    gx = (du1 * e2[:, 1] - du2 * e1[:, 1]) / safe
    gy = (du2 * e1[:, 0] - du1 * e2[:, 0]) / safe
    w = 0.5 * np.abs(det)
    g = np.zeros((len(V), 2))
    wsum = np.zeros(len(V))
    for k in range(3):
        np.add.at(g, F[:, k], np.column_stack([gx, gy]) * w[:, None])
        np.add.at(wsum, F[:, k], w)
    return g / np.maximum(wsum, 1e-30)[:, None]


def solid(flat: Flat, pr: Profile, base: float = 0.0, back_ratio: float = BACK_RATIO) -> Blob:
    """Front sheet at base + s√u, back at base - back_ratio·s√u, sharing the outline vertices."""
    n = len(flat.xy)
    u = pr.u
    h = pr.scale * np.sqrt(u)
    inner = np.flatnonzero(~flat.boundary)
    back_id = np.arange(n)
    back_id[inner] = n + np.arange(len(inner))
    front_z = np.where(flat.boundary, base, base + h)
    vertices = np.vstack([np.column_stack([flat.xy, front_z]),
                          np.column_stack([flat.xy[inner], base - back_ratio * h[inner]])])
    faces = np.vstack([flat.faces, back_id[flat.faces][:, [0, 2, 1]]])
    fxy = flat.xy[flat.faces].mean(axis=1)

    g = _vertex_gradients(flat, u)
    root = 2.0 * np.sqrt(u)
    nf = np.column_stack([-pr.scale * g, root])
    nb = np.column_stack([-back_ratio * pr.scale * g[inner], -root[inner]])
    gl = np.linalg.norm(g[flat.boundary], axis=1, keepdims=True)
    nf[flat.boundary] = np.column_stack([-g[flat.boundary] / np.maximum(gl, 1e-30), np.zeros(int(flat.boundary.sum()))])
    normals = np.vstack([nf, nb])
    ln = np.linalg.norm(normals, axis=1, keepdims=True)
    bad = ln[:, 0] < 1e-12
    normals = normals / np.maximum(ln, 1e-30)
    normals[bad] = [0.0, 0.0, 1.0]
    return Blob(vertices, faces, flat, front_z, np.vstack([fxy, fxy]), normals)


def inflate_polygon(poly: Polygon, thickness: float = 1.0, target_tris: int = 2000,
                    base: float = 0.0, simplify_tol: float = 0.0) -> list[Blob]:
    """Inflate every piece of `poly`; pieces that cannot be meshed are skipped."""
    blobs = []
    for piece in _polygons(poly):
        for q in _prepare(piece, simplify_tol):
            flat = triangulate(q, max_triangle_area(q, target_tris))
            if flat is None:
                continue
            blobs.append(solid(flat, profile(flat, q, thickness), base))
    return blobs

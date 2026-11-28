"""SVG -> (GLB bytes, [Part]) behind the ModelBuilder seam (D-014)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

import numpy as np
import shapely
import trimesh
from matplotlib.tri import LinearTriInterpolator, Triangulation
from shapely import affinity
from shapely.geometry import Polygon
from shapely.ops import unary_union

from . import export, inflate, labels, parse, tubes

LIFT = 0.6              # product brief: base = 0.6 × highest earlier front under the footprint
FRONT_BUDGET = 50000    # front triangles over the whole picture; keeps build < 3 s and GLB small
MIN_TRIS, MAX_TRIS = 80, 4000
# Tuning constant, not from a paper: a big organ's natural peak (its inscribed radius) would dwarf
# the valves and vessels drawn on it, so a part's peak is capped (Ink-and-Ray's per-region scale).
PEAK_CAP = 0.16
MIN_TUBE_R = 0.004      # thinner tubes cannot be seen or clicked at the default camera distance
RASTER = 384
# A part the picture draws only as a closed outline (F13 does this for a structure in front of
# others, such as the kneecap) is a solid thing, not a wire. It is inflated like a filled part and
# made see-through, so it reads as a body while the parts behind it stay visible.
GHOST_FILL = "#e6e6e6"
GHOST_OPACITY = 0.6
GHOST_MIN_AREA = 0.002  # share of the picture; smaller closed outlines stay line art


class ModelBuilder(Protocol):
    def build(self, svg: str, thickness: float = 1.0) -> tuple[bytes, list[dict]]: ...


class GeminiBuilder:
    def build(self, svg: str, thickness: float = 1.0) -> tuple[bytes, list[dict]]:
        # TODO: later experiment: ask Gemini for a mesh / depth per part instead of inflating.
        raise NotImplementedError("GeminiBuilder is a later experiment; use InflationBuilder")


@dataclass
class _Piece:
    part: labels.PartSpec
    poly: Polygon
    members: list[tuple[int, Polygon, str]]   # (doc index, normalized geom, fill)
    depth: int
    flat: inflate.Flat | None = None
    prof: inflate.Profile | None = None


class _HeightField:
    """Highest front surface so far, rasterised, for the layering lift."""

    def __init__(self, n: int = RASTER, extent: float = 1.05):
        self.n, self.ext = n, extent
        self.z = np.zeros((n, n))
        self.ax = np.linspace(-extent, extent, n)

    def _ij(self, xy):
        k = np.clip(np.round((xy + self.ext) / (2 * self.ext) * (self.n - 1)).astype(int), 0, self.n - 1)
        return k[:, 1], k[:, 0]

    def sample(self, xy: np.ndarray) -> float:
        i, j = self._ij(xy)
        return float(self.z[i, j].max()) if len(xy) else 0.0

    def add(self, flat: inflate.Flat, front: np.ndarray) -> None:
        lo, hi = flat.xy.min(axis=0), flat.xy.max(axis=0)
        cols = np.flatnonzero((self.ax >= lo[0]) & (self.ax <= hi[0]))
        rows = np.flatnonzero((self.ax >= lo[1]) & (self.ax <= hi[1]))
        if len(cols) == 0 or len(rows) == 0:
            i, j = self._ij(flat.xy)
            np.maximum.at(self.z, (i, j), front)
            return
        try:
            interp = LinearTriInterpolator(Triangulation(flat.xy[:, 0], flat.xy[:, 1], flat.faces), front)
            X, Y = np.meshgrid(self.ax[cols], self.ax[rows])
            Z = interp(X, Y)
            vals = np.ma.filled(Z, -np.inf)
            sub = self.z[np.ix_(rows, cols)]
            self.z[np.ix_(rows, cols)] = np.maximum(sub, vals)
        except Exception:
            pass
        i, j = self._ij(flat.xy)
        np.maximum.at(self.z, (i, j), front)


class InflationBuilder:
    def build(self, svg: str, thickness: float = 1.0) -> tuple[bytes, list[dict]]:
        parsed = parse.parse_svg(svg)
        parts = labels.group_parts(parsed)
        labels.assign_labels(parsed, parts)
        labels.name_parts(parsed, parts)

        minx, miny, w, h = parsed.viewbox
        ghosts = self._ghost_outlines(parts, w * h)
        s = 2.0 / max(w, h)
        cx, cy = minx + w / 2, miny + h / 2

        def norm_geom(g):
            return affinity.affine_transform(g, [s, 0, 0, -s, -cx * s, cy * s])

        def norm_pts(p):
            return np.column_stack([(p[:, 0] - cx) * s, -(p[:, 1] - cy) * s])

        pieces = self._pieces(parts, norm_geom)
        total = sum(p.poly.area for p in pieces) or 1.0
        for pc in pieces:
            target = int(np.clip(FRONT_BUDGET * pc.poly.area / total, MIN_TRIS, MAX_TRIS))
            try:
                pc.flat = inflate.triangulate(pc.poly, inflate.max_triangle_area(pc.poly, target))
                if pc.flat is not None:
                    pc.prof = inflate.profile(pc.flat, pc.poly, thickness)
            except Exception:
                pc.flat = None
        pieces = [p for p in pieces if p.flat is not None and p.prof is not None]

        peak: dict[int, float] = {}
        for pc in pieces:
            peak[id(pc.part)] = max(peak.get(id(pc.part), 0.0), pc.prof.peak)
        cap = PEAK_CAP * thickness

        visible: dict[int, dict[str, float]] = {}
        field = _HeightField()
        geo: dict[int, list] = {id(p): [] for p in parts}
        surface_parts = []
        for pc in sorted(pieces, key=lambda q: (q.depth, q.part.order)):
            pk = peak[id(pc.part)]
            if pk > cap > 0:
                pc.prof.scale *= cap / pk
            base = LIFT * field.sample(pc.flat.xy)
            blob = inflate.solid(pc.flat, pc.prof, base)
            field.add(pc.flat, blob.front)
            fc = self._face_colors(blob.face_xy, pc.members)
            geo[id(pc.part)].append((blob.vertices, blob.faces, blob.normals, fc))
            self._tally(visible.setdefault(id(pc.part), {}), pc.flat, fc[: len(pc.flat.faces)])
            surface_parts.append((blob.vertices, blob.faces))

        surface = None
        if surface_parts:
            vs, fs, off = [], [], 0
            for v, f in surface_parts:
                vs.append(v)
                fs.append(f + off)
                off += len(v)
            surface = trimesh.Trimesh(np.vstack(vs), np.vstack(fs), process=False)

        for p in parts:
            # A ghost part is drawn as its see-through solid; its outline would only add a dark ring
            outlines = [] if id(p) in ghosts else p.outlines
            strokes = [(st, False) for st in p.tubes] + [(st, True) for st in outlines]
            for st, outline in strokes:
                r = max(st.radius * s, MIN_TUBE_R * (1.5 if outline else 1.0))
                pts = tubes.resample(norm_pts(st.points), max(r * 1.5, 0.004), st.closed)
                if len(pts) < 2:
                    continue
                center = tubes.drape(pts, r, surface, st.closed)
                tm = tubes.tube(center, r, st.closed and len(pts) > 2)
                if tm is None:
                    continue
                fc = np.tile(export.hex_to_rgb(st.color), (len(tm.faces), 1))
                geo[id(p)].append((tm.vertices, tm.faces, tm.normals, fc))

        out: list[export.PartMesh] = []
        for p in parts:
            items = geo[id(p)]
            if not items:
                continue
            vs, fs, ns, cs, off = [], [], [], [], 0
            for v, f, n, c in items:
                vs.append(v)
                fs.append(f + off)
                ns.append(n)
                cs.append(c)
                off += len(v)
            out.append(export.PartMesh(p.name, p.label or p.name, "region" if p.regions else "tube",
                                       np.vstack(vs), np.vstack(fs), np.vstack(ns), np.vstack(cs),
                                       self._dominant(p, visible.get(id(p))),
                                       GHOST_OPACITY if id(p) in ghosts else 1.0))
        if not out:
            raise ValueError("SVG has no region or stroke that can be turned into 3D")
        return export.build_glb(out), export.manifest(out)

    @staticmethod
    def _ghost_outlines(parts, picture_area: float) -> set[int]:
        """Give outline-only parts a filled region made from their closed outline; return their ids."""
        ghosts: set[int] = set()
        for p in parts:
            if p.regions or p.tubes:
                continue
            for st in p.outlines:
                if not st.closed or len(st.points) < 3:
                    continue
                try:
                    poly = Polygon(st.points)
                    if not poly.is_valid:
                        poly = poly.buffer(0)
                except Exception:
                    continue
                if poly.is_empty or poly.area < GHOST_MIN_AREA * picture_area:
                    continue
                p.regions.append(parse.Region(st.index, poly, GHOST_FILL, p.key, p.label))
                ghosts.add(id(p))
        return ghosts

    @staticmethod
    def _pieces(parts, norm_geom) -> list[_Piece]:
        pieces = []
        for p in parts:
            if not p.regions:
                continue
            members = []
            for r in p.regions:
                try:
                    members.append((r.index, norm_geom(r.geom), r.fill))
                except Exception:
                    continue
            if not members:
                continue
            # Same-part shapes repainted on top of each other (outline, then inset lumen) are one
            # solid, not a stack of storeys; their fills survive as face colours.
            try:
                union = unary_union([m[1] for m in members])
            except Exception:
                union = shapely.make_valid(shapely.GeometryCollection([m[1] for m in members]))
            for poly in inflate._polygons(union):
                for q in inflate._prepare(poly, 0.0008):
                    mine = [m for m in members if m[1].intersects(q)]
                    if not mine:
                        continue
                    pieces.append(_Piece(p, q, mine, max(m[0] for m in mine)))
        return pieces

    @staticmethod
    def _face_colors(face_xy: np.ndarray, members) -> np.ndarray:
        cols = np.tile(export.hex_to_rgb(members[0][2]), (len(face_xy), 1))
        if len(members) == 1:
            return cols
        for _, g, fill in sorted(members, key=lambda m: m[0]):
            try:
                inside = shapely.contains_xy(g, face_xy[:, 0], face_xy[:, 1])
            except Exception:
                continue
            cols[inside] = export.hex_to_rgb(fill)
        return cols

    @staticmethod
    def _tally(acc: dict[str, float], flat: inflate.Flat, colors: np.ndarray) -> None:
        a = flat.xy[flat.faces]
        area = 0.5 * np.abs((a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1])
                            - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1]))
        for c in np.unique(colors, axis=0):
            hexc = "#{:02x}{:02x}{:02x}".format(*(int(round(v * 255)) for v in c))
            acc[hexc] = acc.get(hexc, 0.0) + float(area[(colors == c).all(axis=1)].sum())

    @staticmethod
    def _dominant(p: labels.PartSpec, visible: dict[str, float] | None) -> str:
        # The colour a viewer sees most of: an inset lumen painted over a wall wins over the wall.
        if visible:
            return max(visible, key=visible.get)
        if p.regions:
            area: dict[str, float] = {}
            for r in p.regions:
                area[r.fill] = area.get(r.fill, 0.0) + r.geom.area
            return max(area, key=area.get)
        strokes = p.tubes or p.outlines
        return strokes[-1].color if strokes else "#cccccc"

"""SVG -> filled regions, stroke candidates (tubes / leader lines) and labels, in viewBox units.

Geometry, transforms and inherited paint come from svgelements. Semantics that svgelements
drops (HTML comments naming a part, data-part / data-role / data-label) come from a
comment-preserving ElementTree pass over the same text. The two passes are joined by a
private index attribute injected into every drawable element before svgelements sees it,
so the join cannot drift when either parser skips or splits an element.
"""
from __future__ import annotations

import io
import math
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field

from defusedxml.ElementTree import DefusedXMLParser
import numpy as np
import svgelements as se
from shapely import make_valid
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import unary_union

IDX_ATTR = "data-s2m-idx"
DRAWABLE = {"path", "polygon", "polyline", "line", "rect", "circle", "ellipse", "text"}
# Part keys F13 uses for annotation rather than anatomy; matched as whole words of the key.
ANNOTATION_WORDS = {"flow", "arrow", "arrows", "legend", "label", "labels", "annotation", "annotations", "key"}
SKIP_ROLES = {"background", "legend", "title", "label-halo", "halo"}


@dataclass
class Region:
    index: int                 # document order of the source element; larger = further front
    geom: Polygon | MultiPolygon
    fill: str                  # "#rrggbb"
    part_key: str | None = None    # identity from the SVG (data-part / component comment)
    part_label: str | None = None  # display label from the SVG (comment text)


@dataclass
class Stroke:
    index: int
    points: np.ndarray         # (n, 2)
    width: float
    color: str
    closed: bool
    part_key: str | None = None
    part_label: str | None = None
    role: str | None = None

    @property
    def radius(self) -> float:
        return self.width / 2.0


@dataclass
class Label:
    index: int
    text: str
    anchor_xy: tuple[float, float]
    bbox: tuple[float, float, float, float]  # minx, miny, maxx, maxy (estimated: no font metrics)
    part_key: str | None = None   # from data-label: maps without geometry
    group: int | None = None      # id of the data-label group, so split fragments stay one label

    def as_dict(self) -> dict:
        return {"text": self.text, "anchor_xy": self.anchor_xy}


@dataclass
class Parsed:
    viewbox: tuple[float, float, float, float]  # minx, miny, width, height
    regions: list[Region] = field(default_factory=list)
    leaders: list[Stroke] = field(default_factory=list)
    tubes: list[Stroke] = field(default_factory=list)
    outlines: list[Stroke] = field(default_factory=list)  # closed line art; kept for parts with no fill
    labels: list[Label] = field(default_factory=list)
    semantic: bool = False
    part_labels: dict[str, str] = field(default_factory=dict)

    @property
    def diag(self) -> float:
        return math.hypot(self.viewbox[2], self.viewbox[3])

    @property
    def area(self) -> float:
        return self.viewbox[2] * self.viewbox[3]


@dataclass
class _Meta:
    tag: str
    part_key: str | None
    part_label: str | None
    role: str | None
    label_key: str | None
    label_group: int | None
    text: str
    closed_tag: bool


def _local(tag) -> str:
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def _floats(s: str | None) -> list[float]:
    return [float(v) for v in re.findall(r"[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?", s or "")]


def _annotate(svg_text: str):
    """Inject the join index and collect semantics; returns (new text, metas, root attrs)."""
    # F13 output is untrusted: the defused parser refuses entity and external declarations
    parser = DefusedXMLParser(target=ET.TreeBuilder(insert_comments=True))
    parser.feed(svg_text)
    root = parser.close()
    metas: dict[int, _Meta] = {}
    counter = [0]
    group_ids = [0]

    def walk(el, part_key, from_data, role, label_key, label_group):
        a = el.attrib
        if a.get("data-part", "").strip():
            part_key, from_data = a["data-part"].strip(), True
        role = a.get("data-role", role)
        if "data-label" in a:
            group_ids[0] += 1
            label_key, label_group = a["data-label"].strip(), group_ids[0]
        comment = None
        for child in el:
            if not isinstance(child.tag, str):  # a comment names the element right after it
                comment = (child.text or "").strip() or None
                continue
            tag = _local(child.tag)
            if tag in DRAWABLE:
                key = part_key if from_data else (comment or part_key)
                i = counter[0]
                counter[0] += 1
                child.set(IDX_ATTR, str(i))
                txt = " ".join(" ".join(child.itertext()).split()) if tag == "text" else ""
                metas[i] = _Meta(tag, key, comment, child.attrib.get("data-role", role),
                                 label_key, label_group, txt, tag in {"polygon", "rect", "circle", "ellipse"})
            elif tag in {"g", "a", "switch", "svg", "defs", "symbol"}:
                walk(child, part_key, from_data, role, label_key, label_group)
            comment = None

    walk(root, None, False, root.attrib.get("data-role"), None, None)
    return root, metas


def _hex(color) -> str | None:
    if color is None:
        return None
    try:
        if color.value is None:
            return None
        if color.alpha == 0:
            return None
        return "#{:02x}{:02x}{:02x}".format(color.red, color.green, color.blue)
    except Exception:
        return None


def _lum(hexcol: str) -> float:
    r, g, b = (int(hexcol[i:i + 2], 16) for i in (1, 3, 5))
    return min(r, g, b)


def _flatten(path: se.Path, step: float) -> list[tuple[np.ndarray, bool]]:
    """Sample each subpath to a polyline with segments no longer than `step`."""
    out = []
    for sub in path.as_subpaths():
        pts: list[tuple[float, float]] = []
        closed = False
        for seg in sub:
            if isinstance(seg, se.Move):
                if seg.end is not None:
                    pts.append((seg.end.x, seg.end.y))
                continue
            if isinstance(seg, se.Close):
                closed = True
                if seg.end is not None:
                    pts.append((seg.end.x, seg.end.y))
                continue
            if seg.start is None or seg.end is None:
                continue
            if isinstance(seg, se.Line):
                n = 1
            else:
                if isinstance(seg, se.CubicBezier):
                    ctrl = [seg.start, seg.control1, seg.control2, seg.end]
                    est = sum(abs(ctrl[k + 1] - ctrl[k]) for k in range(3))
                elif isinstance(seg, se.QuadraticBezier):
                    est = abs(seg.control - seg.start) + abs(seg.end - seg.control)
                else:
                    try:
                        est = seg.length(error=1e-3, min_depth=2)
                    except Exception:
                        est = abs(seg.end - seg.start) * 2
                n = max(1, min(2000, int(math.ceil(est / step))))
            if n == 1:
                pts.append((seg.end.x, seg.end.y))
            else:
                for t in np.linspace(0, 1, n + 1)[1:]:
                    p = seg.point(float(t))
                    pts.append((p.x, p.y))
        if len(pts) >= 2:
            arr = np.asarray(pts, dtype=float)
            if not closed and np.hypot(*(arr[0] - arr[-1])) < 1e-9 and len(arr) > 3:
                closed = True
            out.append((arr, closed))
    return out


def _polys(geom) -> list[Polygon]:
    if geom is None or geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    if hasattr(geom, "geoms"):
        res = []
        for g in geom.geoms:
            res.extend(_polys(g))
        return res
    return []


def _ring_poly(pts: np.ndarray) -> Polygon | None:
    if len(pts) < 3:
        return None
    try:
        p = Polygon(pts)
        if not p.is_valid:
            p = unary_union(_polys(make_valid(p)))
            if p.is_empty:
                return None
        return p
    except Exception:
        return None


def _fill_geometry(subpaths, rule: str):
    """Combine subpath rings honouring fill-rule; nested rings with opposite winding are holes."""
    rings = []
    for pts, _closed in subpaths:
        p = _ring_poly(pts)
        if p is None or p.area <= 0:
            continue
        x, y = pts[:, 0], pts[:, 1]
        signed = 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))
        rings.append((p, 1 if signed >= 0 else -1))
    if not rings:
        return None
    rings.sort(key=lambda r: -r[0].area)
    if rule == "evenodd":
        acc = rings[0][0]
        for p, _ in rings[1:]:
            acc = acc.symmetric_difference(p)
        return acc
    acc, acc_sign = rings[0][0], rings[0][1]
    for p, sign in rings[1:]:
        inside = acc.buffer(1e-9).contains(p.representative_point())
        if inside and sign != acc_sign:
            acc = acc.difference(p)
        else:
            acc = acc.union(p)
    return acc


def _clean(geom, min_area: float):
    try:
        geom = make_valid(geom)
    except Exception:
        return None
    parts = [p for p in _polys(geom) if p.area >= min_area]
    if not parts:
        return None
    return parts[0] if len(parts) == 1 else MultiPolygon(parts)


def _is_straight(pts: np.ndarray, tol: float) -> bool:
    a, b = pts[0], pts[-1]
    d = b - a
    L = float(np.hypot(*d))
    if L < 1e-9:
        return False
    n = np.array([-d[1], d[0]]) / L
    return float(np.max(np.abs((pts - a) @ n))) <= tol


def _bbox_dist(p, bb) -> float:
    dx = max(bb[0] - p[0], 0.0, p[0] - bb[2])
    dy = max(bb[1] - p[1], 0.0, p[1] - bb[3])
    return math.hypot(dx, dy)


def parse_svg(svg_text: str) -> Parsed:
    try:
        root, metas = _annotate(svg_text)
        if _local(root.tag) != "svg":
            raise ValueError("root element is not <svg>")
        ET.register_namespace("", "http://www.w3.org/2000/svg")
        ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")
        a = root.attrib
        vb = _floats(a.get("viewBox"))
        if len(vb) == 4 and vb[2] > 0 and vb[3] > 0:
            viewbox = tuple(vb)
        else:
            w = (_floats(a.get("width")) or [0])[0]
            h = (_floats(a.get("height")) or [0])[0]
            viewbox = (0.0, 0.0, w, h) if w > 0 and h > 0 else None
        # Viewport = viewBox size so svgelements never rescales; we only undo its origin shift.
        if viewbox is not None:
            root.set("width", repr(viewbox[2]))
            root.set("height", repr(viewbox[3]))
            root.set("viewBox", " ".join(repr(v) for v in viewbox))
        text = ET.tostring(root, encoding="unicode")
    except ET.ParseError as exc:
        raise ValueError(f"SVG is not well-formed XML: {exc}") from exc

    doc = se.SVG.parse(io.StringIO(text), reify=True)
    elements = list(doc.elements())
    if viewbox is None:
        boxes = [e.bbox() for e in elements if isinstance(e, se.Shape) and e.bbox() is not None]
        if not boxes:
            raise ValueError("SVG has no viewBox, size or geometry")
        b = np.array(boxes, dtype=float)
        viewbox = (b[:, 0].min(), b[:, 1].min(), b[:, 2].max() - b[:, 0].min(), b[:, 3].max() - b[:, 1].min())
        ox, oy = 0.0, 0.0
    else:
        ox, oy = viewbox[0], viewbox[1]
    out = Parsed(viewbox=viewbox)
    out.semantic = any(m.part_key for m in metas.values())
    for m in metas.values():
        if m.part_key and m.part_label and m.part_key not in out.part_labels:
            out.part_labels[m.part_key] = m.part_label

    diag = out.diag
    step = 0.005 * diag
    min_area = 0.0005 * out.area
    shift = se.Matrix(f"translate({ox},{oy})")

    seen_text: set[int] = set()
    strokes: list[Stroke] = []
    for e in elements:
        idx_s = e.values.get(IDX_ATTR) if hasattr(e, "values") else None
        if idx_s is None:
            continue
        idx = int(idx_s)
        meta = metas.get(idx)
        if meta is None:
            continue
        try:
            if isinstance(e, se.Text):
                if idx in seen_text:
                    continue  # svgelements splits <tspan>s into extra Text objects
                seen_text.add(idx)
                if meta.role in {"legend", "title"} or not meta.text:
                    continue
                m = se.Matrix(e.transform) * shift
                p = se.Point(e.x or 0.0, e.y or 0.0) * m
                scale = math.sqrt(abs(m.a * m.d - m.b * m.c)) or 1.0
                fs = float(e.font_size or 16.0) * scale
                width = 0.55 * fs * len(meta.text)
                anchor = getattr(e, "anchor", "start") or "start"
                x0 = p.x - (width / 2 if anchor == "middle" else width if anchor == "end" else 0)
                out.labels.append(Label(idx, meta.text, (float(p.x), float(p.y)),
                                        (x0, p.y - 0.8 * fs, x0 + width, p.y + 0.2 * fs),
                                        meta.label_key, meta.label_group))
                continue
            if not isinstance(e, se.Shape):
                continue
            if meta.role in SKIP_ROLES:
                continue
            path = se.Path(e) * shift
            path.reify()  # Path * Matrix is lazy; segments must hold viewBox coordinates
            if len(path) == 0:
                continue
            # svgelements reports an inherited fill on <line>, which has no inside to fill.
            fill = None if meta.tag == "line" else _hex(e.fill)
            stroke = _hex(e.stroke)
            subs = _flatten(path, step)
            if not subs:
                continue
            if fill is not None and meta.role != "leader":
                rule = (e.values.get("fill-rule") or "nonzero").strip()
                geom = _fill_geometry(subs, rule)
                # A named part keeps small pieces (valves are tiny next to the heart).
                floor = min_area * (0.1 if meta.part_key else 1.0)
                geom = _clean(geom, floor) if geom is not None else None
                if geom is not None:
                    out.regions.append(Region(idx, geom, fill, meta.part_key, meta.part_label))
                continue
            if stroke is None:
                continue
            sw = float(e.stroke_width or 1.0)
            for pts, closed in subs:
                closed = closed or meta.closed_tag
                strokes.append(Stroke(idx, pts, sw, stroke, closed, meta.part_key, meta.part_label, meta.role))
        except Exception:
            continue  # one unmeshable element must not cost the whole picture

    out.regions = _drop_backgrounds(out.regions, out)
    _classify_strokes(strokes, out)
    return out


def _is_annotation_key(key: str | None) -> bool:
    if not key:
        return False
    return bool(set(re.split(r"[^a-z0-9]+", key.lower())) & ANNOTATION_WORDS)


def _drop_backgrounds(regions: list[Region], out: Parsed) -> list[Region]:
    kept = []
    for r in regions:
        if _is_annotation_key(r.part_key):
            continue
        if r.part_key is None:
            frac = r.geom.area / out.area
            if frac > 0.85:
                continue
            if _lum(r.fill) >= 0xF5 and frac > 0.30:
                continue
        kept.append(r)
    return kept


def _classify_strokes(strokes: list[Stroke], out: Parsed) -> None:
    diag = out.diag
    near_text = 0.03 * diag
    boundaries = None
    for s in strokes:
        if _is_annotation_key(s.part_key) or s.role in SKIP_ROLES:
            continue
        thin = s.width <= 0.006 * diag
        straight = _is_straight(s.points, max(0.002 * diag, s.width))
        is_leader = s.role == "leader"
        if not is_leader and s.part_key is None and thin and straight and not s.closed:
            ends = (s.points[0], s.points[-1])
            d = [min((_bbox_dist(p, lb.bbox) for lb in out.labels), default=math.inf) for p in ends]
            is_leader = min(d) <= near_text
        if is_leader:
            if len(s.points) >= 2 and not _duplicate(s, out.leaders, 0.004 * diag):
                out.leaders.append(s)
            continue
        if out.semantic and s.part_key is None:
            continue
        if s.closed:
            out.outlines.append(s)
            continue
        if boundaries is None:
            boundaries = [(r.geom.boundary, r.geom.bounds) for r in out.regions]
        if _traces_boundary(s, boundaries, max(0.004 * diag, s.width)):
            out.outlines.append(s)
            continue
        out.tubes.append(s)
    out.tubes = _merge_stacked(out.tubes, diag)


def _duplicate(s: Stroke, others: list[Stroke], tol: float) -> bool:
    for o in others:
        a = np.hypot(*(s.points[0] - o.points[0])) + np.hypot(*(s.points[-1] - o.points[-1]))
        b = np.hypot(*(s.points[0] - o.points[-1])) + np.hypot(*(s.points[-1] - o.points[0]))
        if min(a, b) <= 2 * tol:
            return True
    return False


def _traces_boundary(s: Stroke, boundaries, tol: float) -> bool:
    """An open stroke lying along a filled region's edge is line art for that edge, not a tube."""
    line = LineString(s.points)
    pts = [Point(p) for p in s.points[:: max(1, len(s.points) // 40)]]
    minx, miny, maxx, maxy = line.bounds
    for bnd, (bx0, by0, bx1, by1) in boundaries:
        if maxx < bx0 - tol or minx > bx1 + tol or maxy < by0 - tol or miny > by1 + tol:
            continue
        near = sum(1 for p in pts if bnd.distance(p) <= tol)
        if near >= 0.9 * len(pts):
            return True
    return False


def _merge_stacked(tubes: list[Stroke], diag: float) -> list[Stroke]:
    """F13 draws a ligament as a wide black stroke under a narrower coloured copy: one tube, outer
    width, top colour."""
    kept: list[Stroke] = []
    for s in tubes:
        for k in kept:
            if k.part_key == s.part_key and len(k.points) == len(s.points) and \
                    np.max(np.hypot(*(k.points - s.points).T)) <= 0.002 * diag:
                k.width = max(k.width, s.width)
                k.color = s.color
                k.index = s.index
                break
        else:
            kept.append(s)
    return kept

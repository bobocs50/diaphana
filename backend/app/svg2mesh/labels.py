"""Label -> part assignment and part naming. Every name comes from the SVG, never from us."""
from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass, field

from shapely.geometry import LineString, Point

from .parse import Label, Parsed, Region, Stroke


@dataclass
class PartSpec:
    key: str | None                       # identity the SVG gave (data-part / component comment)
    regions: list[Region] = field(default_factory=list)
    tubes: list[Stroke] = field(default_factory=list)
    outlines: list[Stroke] = field(default_factory=list)
    label: str | None = None
    label_has_leader: bool = False
    name: str = ""

    @property
    def order(self) -> int:
        idx = [r.index for r in self.regions] + [s.index for s in self.tubes] + [s.index for s in self.outlines]
        return min(idx) if idx else 0

    @property
    def front_order(self) -> int:
        idx = [r.index for r in self.regions] + [s.index for s in self.tubes]
        return max(idx) if idx else self.order

    def footprint(self):
        geoms = [r.geom for r in self.regions]
        geoms += [LineString(s.points).buffer(max(s.radius, 1e-9)) for s in self.tubes + self.outlines]
        return geoms


def slug(text: str | None) -> str:
    if not text:
        return ""
    t = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"_+", "_", re.sub(r"[^a-z0-9]+", "_", t)).strip("_")


def group_parts(parsed: Parsed) -> list[PartSpec]:
    """One part per distinct SVG name; unnamed regions and tubes each stand alone."""
    by_key: dict[str, PartSpec] = {}
    parts: list[PartSpec] = []

    def get(key: str | None) -> PartSpec:
        k = slug(key)
        if k:
            if k not in by_key:
                by_key[k] = PartSpec(key)
                parts.append(by_key[k])
            return by_key[k]
        p = PartSpec(None)
        parts.append(p)
        return p

    for r in parsed.regions:
        get(r.part_key).regions.append(r)
    for s in parsed.tubes:
        get(s.part_key).tubes.append(s)
    for s in parsed.outlines:
        # Closed line art only matters for a named part that has nothing else to show (a part the
        # picture draws as an outline, e.g. one "taken away"); unnamed line art is dropped.
        if slug(s.part_key):
            get(s.part_key).outlines.append(s)
    parts = [p for p in parts if p.regions or p.tubes or p.outlines]
    for p in parts:
        if p.regions or p.tubes:
            p.outlines = []
    parts.sort(key=lambda p: p.order)
    return parts


def _merge_fragments(labels: list[Label]) -> list[Label]:
    """F13 wraps long labels over several <text>s inside one data-label group."""
    out: list[Label] = []
    groups: dict[int, Label] = {}
    for lb in labels:
        if lb.group is None:
            out.append(lb)
            continue
        if lb.group in groups:
            g = groups[lb.group]
            g.text = f"{g.text} {lb.text}"
            g.bbox = (min(g.bbox[0], lb.bbox[0]), min(g.bbox[1], lb.bbox[1]),
                      max(g.bbox[2], lb.bbox[2]), max(g.bbox[3], lb.bbox[3]))
        else:
            g = Label(lb.index, lb.text, lb.anchor_xy, lb.bbox, lb.part_key, lb.group)
            groups[lb.group] = g
            out.append(g)
    return out


def _bbox_dist(p, bb) -> float:
    dx = max(bb[0] - p[0], 0.0, p[0] - bb[2])
    dy = max(bb[1] - p[1], 0.0, p[1] - bb[3])
    return math.hypot(dx, dy)


def _dist(part: PartSpec, pt: Point) -> float:
    return min((g.distance(pt) for g in part.footprint()), default=math.inf)


def _topmost_at(parts: list[PartSpec], pt: Point, tol: float) -> PartSpec | None:
    best, best_key = None, None
    for p in parts:
        d = _dist(p, pt)
        if d <= tol:
            # Containment beats nearness; among containing parts the frontmost was painted last.
            key = (d > 1e-9, d if d > 1e-9 else 0.0, -p.front_order)
            if best_key is None or key < best_key:
                best, best_key = p, key
    return best


def assign_labels(parsed: Parsed, parts: list[PartSpec]) -> None:
    diag = parsed.diag
    by_key = {slug(p.key): p for p in parts if p.key}
    leaders = list(parsed.leaders)
    pending: list[Label] = []
    for lb in _merge_fragments(parsed.labels):
        target = None
        if lb.part_key and slug(lb.part_key) in by_key:
            target = by_key[slug(lb.part_key)]
        elif slug(lb.text) in by_key:
            target = by_key[slug(lb.text)]
        if target is not None:
            if target.label is None or not target.label_has_leader:
                target.label = lb.text if not target.key else (target.label or lb.text)
                target.label_has_leader = True
            continue
        if lb.part_key:
            continue  # names a part the picture never drew: nothing to attach it to
        leader, far_end = None, None
        best = 0.03 * diag
        for s in leaders:
            for a, b in ((s.points[0], s.points[-1]), (s.points[-1], s.points[0])):
                d = _bbox_dist(a, lb.bbox)
                if d <= best:
                    best, leader, far_end = d, s, b
        if leader is not None:
            p = _topmost_at([q for q in parts if not q.key], Point(far_end), 0.03 * diag)
            if p is not None:
                if p.label is not None and p.label_has_leader:
                    continue
                p.label, p.label_has_leader = lb.text, True
                continue
        pending.append(lb)

    # Leaderless labels claim free parts only, nearest first (a leader label always wins).
    free_parts = [p for p in parts if not p.key and p.regions]
    radius, slack = 0.15 * diag, 0.05 * diag
    scored = []
    for lb in pending:
        pt = Point(lb.anchor_xy)
        ds = [(_dist(p, pt), p) for p in free_parts]
        dmin = min((d for d, _ in ds), default=math.inf)
        scored.append((dmin, lb, pt, ds))
    for dmin, lb, pt, ds in sorted(scored, key=lambda t: t[0]):
        cands = [(d, p) for d, p in ds if p.label is None and d <= radius]
        if not cands:
            continue
        inside = [p for d, p in cands if d <= 1e-9]
        if inside:
            choice = max(inside, key=lambda p: p.front_order)
        else:
            m = min(d for d, _ in cands)
            # Without a leader, a label beside a stack of shapes usually names the front one.
            choice = max((p for d, p in cands if d <= m + slack), key=lambda p: p.front_order)
        choice.label = lb.text


def name_parts(parsed: Parsed, parts: list[PartSpec]) -> None:
    used: set[str] = set()
    n = 0
    for p in parts:
        if p.key:
            display = parsed.part_labels.get(p.key) or p.label or p.key.replace("-", " ").replace("_", " ")
            p.label = display
            base = slug(p.key)
        else:
            base = slug(p.label)
        if not base:
            n += 1
            base = f"part_{n}"
            while base in used:
                n += 1
                base = f"part_{n}"
        name, k = base, 2
        while name in used:
            name = f"{base}_{k}"
            k += 1
        used.add(name)
        p.name = name
        if p.label is None:
            p.label = name

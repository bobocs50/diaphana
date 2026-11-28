"""Gemini's estimate of how the named parts of a flat picture sit front to back (D-016).

Gemini never produces geometry: it says which part is in front, how thick each is and what is
attached to what, and the mesh builder places the parts. A missing layout only means the builder
falls back to its plain stacking rules, so every failure here ends in None, never an exception.
"""
from __future__ import annotations

import asyncio
import html
import json
import logging
import math
import re
from typing import Any

from pydantic import BaseModel

from . import config, planner
from .svg2mesh.labels import slug

log = logging.getLogger(__name__)

Z_MIN, Z_MAX = -1.0, 1.0
DEPTH_MIN, DEPTH_MAX = 0.2, 2.5
FORMS = {"solid", "sheet", "cord"}
TIMEOUT_S = 45.0
MAX_TEXT = 2000  # an F13 <desc> is a paragraph; anything longer is not a description
# Measured on gemini-3.8-flash: LOW answers in ~7 s against ~20-28 s by default, with the same
# ordering; MINIMAL is refused with a 400 by that model, so LOW is the floor (D-016)
THINKING_LEVEL: str | None = "LOW"
SEED = 13


class _DraftPart(BaseModel):
    name: str
    z: float
    depth: float
    form: str
    attached_to: list[str]


class _DraftLayout(BaseModel):
    # Field order is the order Gemini writes in: view, then the ordering, then the numbers, so the
    # numbers are written after the model has committed to who is in front of whom
    view: str
    front_to_back: list[str]
    parts: list[_DraftPart]
    side_anterior: str


SYSTEM_INSTRUCTION = """\
You estimate the 3D arrangement of the named parts of a flat labelled picture, so that a simple \
teaching model can be built from it. You never draw or describe geometry. For each part you give \
four things; they are an estimate for a teaching model, not a measurement.

Work in this order.

1. view: decide from which direction this picture shows its subject. Use the request, the title and \
the description: they often name the view (front/anterior, back/posterior, side/lateral/medial, from \
above, cross-section or cut). Use the parts shown and their positions as further evidence. If \
nothing tells you, assume the subject is seen from its front. Write one short phrase.

2. front_to_back: list every part name, ordered from the part nearest to the viewer of THIS picture \
to the part farthest away, as the real subject is arranged in space when seen from that direction. \
"Near the viewer" is about this picture's viewing direction, which is not always the subject's own \
front. Parts that sit at the same depth are listed next to each other.

3. parts: for every part, in any order:
- z: the position of the part's centre from the back of the model (-1) to the front, towards the \
viewer (+1). It must agree with front_to_back: a part listed nearer the viewer gets a larger z. \
Spread the values over the whole range: the nearest part close to +1, the farthest close to -1, the \
rest in between in proportion to how far apart they really are. Do not cluster everything near 0 \
unless the parts really lie in one plane. Identical paired structures at the same depth (a left and \
a right one, or an inner and an outer one) get exactly the same z; give two parts different z only \
when one really lies in front of the other. In a cross-section or cut, the parts cut by the plane sit around the \
middle and parts seen through the cut sit behind them.
- depth: how thick the real part is front to back, relative to how wide it appears in the picture, \
from 0.2 to 2.5. 1.0 means about as deep as it looks wide; a thin layer or membrane is far below 1; \
a part much deeper than it looks wide is above 1.
- form: "solid" for a bulky part (a bone, an organ, a muscle belly), "sheet" for a thin layer (a \
cartilage layer, a membrane, a capsule, a valve leaflet), "cord" for a long thin strand (a \
ligament, a tendon, a vessel, a nerve).
- attached_to: names of other parts in the list that this part is physically attached to or joined \
with. Empty if none. Never the part itself.

4. side_anterior: only when a second, side-view picture of the same subject is given: in that side \
view, is the front (anterior side) of the subject towards the "left" or the "right" of the image? \
Otherwise "none".

Rules:
- Answer only for the names in the given list, each name exactly once, spelled exactly as given.
- Base the answer on the real structure of the subject. When unsure, give your best estimate.

A toy example, not about the body: a wristwatch lying face up, seen from above, with parts glass, \
hands, dial, case, strap. view: "from above". front_to_back: glass, hands, dial, case, strap. \
glass z 0.9 depth 0.2 sheet attached_to [case]; hands z 0.6 depth 0.2 cord attached_to [dial]; dial \
z 0.3 depth 0.2 sheet attached_to [case]; case z -0.2 depth 0.8 solid attached_to [glass, dial, strap]; \
strap z -0.8 depth 0.3 sheet attached_to [case]. side_anterior: "none".
"""


def _svg_text(svg: str) -> tuple[str, str]:
    # Only the words: path data can be 130 KB and says nothing Gemini can use (D-016)
    def first(tag: str) -> str:
        m = re.search(rf"<{tag}\b[^>]*>(.*?)</{tag}>", svg or "", re.S | re.I)
        if not m:
            return ""
        text = html.unescape(re.sub(r"<[^>]+>", " ", m.group(1)))
        return " ".join(text.split())[:MAX_TEXT]
    return first("title"), first("desc")


def _num(v: Any) -> str:
    return f"{float(v):.2f}" if isinstance(v, (int, float)) and math.isfinite(v) else "?"


def _part_lines(parts: list[dict]) -> list[str]:
    lines = []
    for p in parts:
        b = list(p.get("bbox") or [])
        box = (f"x {_num(b[0])}..{_num(b[2])}, y {_num(b[1])}..{_num(b[3])}" if len(b) == 4 else "box unknown")
        label = p.get("label") or ""
        lines.append(f"- {p['name']}" + (f" (label \"{label}\")" if label and label != p["name"] else "")
                     + f", {p.get('kind') or 'region'}, {box}, area {_num(p.get('area'))}")
    return lines


def build_message(parts: list[dict], *, topic: str, request: str, svg: str,
                  side_parts: list[dict] | None = None) -> str:
    title, desc = _svg_text(svg)
    out = [f"Question asked by the user: {topic or '(none)'}",
           f"Picture request sent to the image model: {request or '(none)'}"]
    if title:
        out.append(f"Picture title: {title}")
    if desc:
        out.append(f"Picture description: {desc}")
    out += ["",
            "Parts of the picture. Coordinates: drawing centred at 0, x to the right of the image, y up, "
            "the larger side of the drawing spans 2.0. kind \"tube\" means drawn as a line or strand.",
            *_part_lines(parts)]
    if side_parts:
        out += ["", "A second picture shows the same subject from the side. Its parts, same coordinates:",
                *_part_lines(side_parts)]
    else:
        out += ["", "There is no side-view picture: answer side_anterior \"none\"."]
    return "\n".join(out)


def _finite(v: Any) -> float | None:
    if isinstance(v, bool):
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _clamp(v: float, lo: float, hi: float) -> float:
    return min(hi, max(lo, v))


def _resolver(parts: list[dict]):
    exact = {p["name"]: p["name"] for p in parts if p.get("name")}
    by_slug: dict[str, str] = {}
    for p in parts:
        name = p.get("name")
        if not name:
            continue
        # Gemini sometimes answers with the label or changes case and spaces; never with a guess
        for key in (slug(name), slug(p.get("label"))):
            if key:
                by_slug.setdefault(key, name)

    def resolve(raw: Any) -> str | None:
        if not isinstance(raw, str):
            return None
        return exact.get(raw) or by_slug.get(slug(raw))
    return resolve


def validate(raw: Any, parts: list[dict], *, has_side: bool) -> dict | None:
    """Keep only what can be checked against the given parts; None if too little is left."""
    if not isinstance(raw, dict) or not isinstance(raw.get("parts"), list):
        return None
    resolve = _resolver(parts)
    got: dict[str, dict] = {}
    for e in raw["parts"]:
        if not isinstance(e, dict):
            continue
        name = resolve(e.get("name"))
        if name is None or name in got:
            continue
        z, depth = _finite(e.get("z")), _finite(e.get("depth"))
        if z is None or depth is None:
            continue
        form = e.get("form").strip().lower() if isinstance(e.get("form"), str) else ""
        attached: list[str] = []
        targets = e.get("attached_to") if isinstance(e.get("attached_to"), list) else []
        for a in targets:
            t = resolve(a)
            if t and t != name and t not in attached:
                attached.append(t)
        got[name] = {"name": name, "z": round(_clamp(z, Z_MIN, Z_MAX), 3),
                     "depth": round(_clamp(depth, DEPTH_MIN, DEPTH_MAX), 3),
                     "form": form if form in FORMS else "solid", "attached_to": attached, "source": "gemini"}
    # Regions carry the model; a layout that misses most of them would mislead more than help
    regions = [p["name"] for p in parts if p.get("kind") == "region"] or [p["name"] for p in parts]
    if 2 * sum(1 for n in regions if n in got) < len(regions):
        return None
    side = raw.get("side_anterior")
    side = side.strip().lower() if isinstance(side, str) else None
    return {"source": "gemini", "estimated": True,
            "side_anterior": side if has_side and side in ("left", "right") else None,
            # The builder's order, so two layouts of one picture diff cleanly
            "parts": [got[p["name"]] for p in parts if p["name"] in got]}


def _config(thinking_level: str | None):
    from google.genai import types
    kw: dict[str, Any] = {}
    if thinking_level:
        kw["thinking_config"] = types.ThinkingConfig(thinking_level=thinking_level)
    return types.GenerateContentConfig(system_instruction=SYSTEM_INSTRUCTION, response_mime_type="application/json",
                                       response_schema=_DraftLayout, temperature=0.0,
                                       # A fixed seed so the same picture gets the same layout twice
                                       seed=SEED, **kw)


async def make_layout(parts: list[dict], *, topic: str, request: str, svg: str,
                      side_parts: list[dict] | None = None, client=None, model=None,
                      thinking_level: str | None = THINKING_LEVEL) -> dict | None:
    parts = [p for p in parts or [] if isinstance(p, dict) and isinstance(p.get("name"), str) and p["name"]]
    if not parts:
        return None
    if client is None:
        if config.settings.mock_planner:
            return None  # no key, no layout: the plain rules apply (D-016)
        try:
            client, model = planner._gemini()
        except planner.PlannerError as exc:
            log.warning("layout skipped: %s", exc)
            return None
    message = build_message(parts, topic=topic, request=request, svg=svg, side_parts=side_parts)
    try:
        cfg = _config(thinking_level)
    except Exception as exc:  # an SDK without the thinking field must not cost us the layout
        log.warning("layout thinking config rejected (%s), sending without it", type(exc).__name__)
        cfg = _config(None)
    reason = ""
    for _ in range(2):  # one retry: a second sample usually covers what the first one dropped
        try:
            raw = await asyncio.wait_for(planner._generate(client, model or "", message, cfg), TIMEOUT_S)
        except asyncio.TimeoutError:
            log.warning("layout skipped: Gemini took longer than %.0f s", TIMEOUT_S)
            return None
        except planner.PlannerError as exc:
            log.warning("layout skipped: %s", exc)
            return None
        except Exception as exc:  # whatever the vendor does, the picture still gets its plain model
            log.warning("layout skipped: Gemini request failed (%s)", type(exc).__name__)
            return None
        try:
            out = validate(json.loads(raw), parts, has_side=bool(side_parts))
        except ValueError:
            out, reason = None, "invalid JSON"
        else:
            reason = reason if out else "too few of the parts"
        if out:
            return out
    log.warning("layout skipped: Gemini answered twice with %s", reason)
    return None


def merge_layouts(base: dict | None, measured: dict | None) -> dict | None:
    """Where the side view measured a part, its z and depth replace Gemini's estimate (D-016)."""
    measured_parts = []
    for e in (measured or {}).get("parts") or []:
        if not isinstance(e, dict) or not isinstance(e.get("name"), str) or not e["name"]:
            continue
        z, depth = _finite(e.get("z")), _finite(e.get("depth"))
        if z is not None and depth is not None:
            measured_parts.append((e["name"], _clamp(z, Z_MIN, Z_MAX), _clamp(depth, DEPTH_MIN, DEPTH_MAX)))
    if base is None and not measured_parts:
        return None
    if not measured_parts:
        return _copy(base)
    out = _copy(base) if base is not None else {"source": "side_view", "estimated": True,
                                                  "side_anterior": (measured or {}).get("side_anterior"), "parts": []}
    if base is not None:
        out["source"] = "gemini+side_view"
    out["estimated"] = True
    index = {p["name"]: p for p in out["parts"]}
    for name, z, depth in measured_parts:
        if name in index:
            index[name].update(z=z, depth=depth, source="side_view")
        else:
            entry = {"name": name, "z": z, "depth": depth, "form": "solid", "attached_to": [], "source": "side_view"}
            out["parts"].append(entry)
            index[name] = entry
    return out


def _copy(layout: dict) -> dict:
    # Callers keep their own layout dicts; merging must never edit them in place
    return {**layout, "parts": [{**p, "attached_to": list(p.get("attached_to") or [])}
                                for p in layout.get("parts") or []]}

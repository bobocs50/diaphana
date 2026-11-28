"""Gemini checks a drawn picture against its plan: which planned structures it shows (D-016)."""
from __future__ import annotations

import asyncio
import json
import logging
import re
import xml.etree.ElementTree as ET

import defusedxml.ElementTree as DET
from pydantic import BaseModel

from . import config

log = logging.getLogger(__name__)

TIMEOUT_S = 30.0
MAX_NOTE = 160
MAX_LABELS = 200
MAX_TEXT_CHARS = 6000
LOCAL_ONLY_KINDS = {"chart", "map"}
DRAWABLE = {"path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "image", "use"}
# gemini-3.8-flash rejects MINIMAL with a 400 and accepts LOW (live check 2026-11-28); a rejected level fails every check
THINKING_LEVEL = "LOW"


class _Answer(BaseModel):
    """What Gemini fills in; the partition and the final ok are ours to enforce."""
    usable: bool
    present: list[str]
    missing: list[str]
    missing_is_minor: bool
    note: str


SYSTEM_INSTRUCTION = """\
You check a picture drawn by an image model against what was asked for. You cannot see the \
picture; you get the request, the names of its labelled parts, and the text written in it.

Decide:
- usable: false only if the picture is not a picture of the requested subject at all: a different \
subject, empty, or an error or placeholder message. Missing labels alone do not make it unusable.
- For each name in "Structures to check", whether the picture shows it. Count it as shown when a \
part or text names the same structure in other words: an abbreviation, a broader or narrower \
term, singular or plural, or a left or right variant. Count it as missing when nothing in the \
picture names it. Put every name to check in exactly one of present or missing, copied exactly.
- missing_is_minor: true if the missing structures are not important for what the request asks \
to explain.
- note: one short plain sentence for the person who asked, saying what is missing or wrong. \
Empty if nothing is missing and the picture is usable.
"""


def _slug(text: str) -> str:
    # Case, spacing, hyphens and a plural "s" are spelling, not meaning, so they never need Gemini
    words = re.sub(r"[^0-9a-z]+", " ", (text or "").casefold()).split()
    return " ".join(w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w for w in words)


def _local(tag) -> str:
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def _read_svg(svg: str) -> tuple[ET.Element | None, list[str]]:
    """The parsed root (None if it does not parse) and the picture's words: texts, titles, descs."""
    # Entity declarations have no place in a drawing and are how XML bombs work
    if not svg or "<!ENTITY" in svg:
        return None, []
    try:
        root = DET.fromstring(svg)
    except (ET.ParseError, ValueError):
        return None, []
    texts = []
    for el in root.iter():
        if _local(el.tag) in {"text", "title", "desc"}:
            t = " ".join("".join(el.itertext()).split())
            if t:
                texts.append(t)
    return root, texts


def _sanity(root: ET.Element | None, texts: list[str], kind: str) -> bool:
    if root is None or _local(root.tag) != "svg":
        return False
    if not any(_local(el.tag) in DRAWABLE for el in root.iter()):
        return False
    # A chart without any words cannot carry its data
    return bool(texts) if kind == "chart" else True


def prepass(structures: list[str], parts: list[dict], texts: list[str]) -> tuple[list[str], list[str]]:
    """Split the planned structures into (matched locally, left for Gemini), keeping planned order."""
    known = set()
    for p in parts:
        for key in ("label", "name"):
            if isinstance(p.get(key), str):
                known.add(_slug(p[key]))
    known.update(_slug(t) for t in texts)
    known.discard("")
    matched, rest = [], []
    for s in structures:
        (matched if _slug(s) in known else rest).append(s)
    return matched, rest


def _one_line(text: str, limit: int = MAX_NOTE) -> str:
    text = " ".join((text or "").split())
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0]
    return (cut or text[:limit]).rstrip(" ,;:")


def _verdict(*, ok: bool, usable: bool, present: list[str], missing: list[str], note: str, mock: bool) -> dict:
    return {"ok": ok, "usable": usable, "present": present, "missing": missing,
            "note": "" if ok else _one_line(note), "mock": mock}


def _planned(structures: list[str]) -> list[str]:
    seen, out = set(), []
    for s in structures or []:
        if isinstance(s, str) and s.strip() and s not in seen:
            seen.add(s)
            out.append(s)
    return out


def _prompt(request: str, kind: str, confirmed: list[str], to_check: list[str], labels: list[str],
            texts: list[str]) -> str:
    words = _one_line(" | ".join(texts), MAX_TEXT_CHARS)
    return "\n".join([
        f"Request: {request}",
        f"Kind of picture: {kind}",
        f"Structures to check: {json.dumps(to_check)}",
        f"Structures already found by name: {json.dumps(confirmed)}",
        f"Labelled parts in the picture: {json.dumps(labels[:MAX_LABELS])}",
        f"Text in the picture: {words or '(none)'}",
    ])


def _apply(answer: _Answer, planned: list[str], matched: list[str], to_check: list[str]) -> dict:
    by_key = {s.strip().casefold(): s for s in to_check}
    # Only names we asked about count; anything Gemini omits stays missing, anything it invents is dropped
    said = {by_key[k] for k in (p.strip().casefold() for p in answer.present if isinstance(p, str)) if k in by_key}
    shown = set(matched) | said
    present = [s for s in planned if s in shown]
    missing = [s for s in planned if s not in shown]
    ok = answer.usable and (not missing or answer.missing_is_minor)
    note = _one_line(answer.note)
    if not ok and not note:
        note = ("The picture does not show the requested subject." if not answer.usable
                else _one_line("Missing: " + ", ".join(missing) + "."))
    return _verdict(ok=ok, usable=answer.usable, present=present, missing=missing, note=note, mock=False)


async def _ask(client, model: str, contents: str) -> _Answer:
    from google.genai import types
    cfg = types.GenerateContentConfig(
        system_instruction=SYSTEM_INSTRUCTION,
        response_mime_type="application/json",
        response_schema=_Answer,
        temperature=0.1,
        thinking_config=types.ThinkingConfig(thinking_level=THINKING_LEVEL) if THINKING_LEVEL else None,
    )
    resp = await asyncio.wait_for(client.aio.models.generate_content(model=model, contents=contents, config=cfg),
                                  TIMEOUT_S)
    return _Answer.model_validate(json.loads(resp.text or ""))


def _why(exc: BaseException) -> str:
    code = getattr(exc, "code", None)
    # Only the type and status code: messages from the SDK can echo request details
    return f"{type(exc).__name__} {code}" if isinstance(code, int) else type(exc).__name__


async def judge_picture(*, request: str, kind: str, structures: list[str], parts: list[dict], svg: str,
                        client=None, model=None) -> dict | None:
    """A Verdict, or None when no check could run; never raises for vendor or parse problems (D-016)."""
    try:
        planned = _planned(structures)
        parts = [p for p in (parts or []) if isinstance(p, dict)]
        root, texts = _read_svg(svg)
        drawn = _sanity(root, texts, kind)
        mock = client is None and config.settings.mock_planner
        if not drawn:
            return _verdict(ok=False, usable=False, present=[], missing=planned if kind not in LOCAL_ONLY_KINDS else [],
                            note="The picture came back empty or broken.", mock=mock)
        if kind in LOCAL_ONLY_KINDS or not planned:
            return _verdict(ok=True, usable=True, present=[], missing=[], note="", mock=mock)
        matched, rest = prepass(planned, parts, texts)
        if not rest:
            return _verdict(ok=True, usable=True, present=matched, missing=[], note="", mock=mock)
        if mock:
            # Without Gemini we only know what matched by spelling; the rest is unchecked, so shown as missing
            return _verdict(ok=False, usable=True, present=matched, missing=rest,
                            note="Not found by name (checked without Gemini): " + ", ".join(rest) + ".", mock=True)
        if client is None:
            from .planner import _gemini
            client, model = _gemini()
        labels = [p.get("label") or p.get("name") for p in parts if p.get("label") or p.get("name")]
        answer = await _ask(client, model or "", _prompt(request, kind, matched, rest, labels, texts))
        return _apply(answer, planned, matched, rest)
    except Exception as exc:  # vendor, network, parse and config errors all mean "no verdict shown", never a failed job
        log.warning("judge: no verdict (%s)", _why(exc))
    return None

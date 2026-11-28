"""Demo CLI for the pictures-to-3D pipeline (D-014), using the same runner as the API.

  backend/.venv/bin/python scripts/demo.py "explain a torn ACL"
  backend/.venv/bin/python scripts/demo.py --only-f13 "the human heart, labelled"
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))


def _args(argv: list[str] | None) -> argparse.Namespace:
    ap = argparse.ArgumentParser(description="Plan, draw and inflate pictures for a question.")
    ap.add_argument("text", help="the question, or with --only-f13 the drawing request")
    ap.add_argument("--only-f13", action="store_true", help="skip the planner and 3D, draw once")
    ap.add_argument("--labels", action="store_true", help="--only-f13: ask for labels")
    ap.add_argument("--photo", action="store_true", help="--only-f13: also ask for a photo")
    ap.add_argument("--language", default="en")
    ap.add_argument("--thickness", type=float, default=1.0)
    ap.add_argument("--out", default="out", help="output directory (default ./out)")
    return ap.parse_args(argv)


def _plan_dict(plan) -> dict:
    return plan.model_dump() if hasattr(plan, "model_dump") else dict(plan)


async def _run(a: argparse.Namespace) -> int:
    from app import planner as planner_mod
    from app.config import settings
    from app.f13 import F13Client
    from app.jobs import JobStore, check_thickness

    thickness = check_thickness(a.thickness)
    if settings.mock_f13:
        print("SAMPLE DATA: no ESPRESSO_API_KEY, fixture SVG used")

    builder = None
    if not a.only_f13:
        from app.svg2mesh.builder import InflationBuilder
        builder = InflationBuilder()

    drawer = F13Client(settings.espresso_api_key, cache_dir=settings.cache_dir,
                       log_path=settings.f13_log_path, rephrase=planner_mod.rephrase)
    try:
        store = JobStore(drawer, builder, a.out, planner=planner_mod.make_plan, url_prefix="",
                         thickness=thickness)
        if a.only_f13:
            plan = {"topic": a.text, "mock": False, "pictures": [{
                "id": "p1", "kind": "diagram", "request": a.text[:400], "labels": a.labels,
                "language": a.language, "photo": a.photo, "make_3d": False,
                "structures": [], "purpose": "demo --only-f13"}]}
        else:
            if settings.mock_planner:
                print("SAMPLE DATA: no GEMINI_API_KEY, sample plan used")
            plan = _plan_dict(await store.plan(a.text, a.language))
            print(json.dumps(plan, indent=2, ensure_ascii=False))
        job = await store.run_job(plan)
    finally:
        await drawer.aclose()

    run_dir = store.out_dir / job["job_id"]
    print(f"run {job['job_id']} -> {run_dir}")
    failed = 0
    for p in job["pictures"]:
        t = p["timings"]
        files = [str(run_dir / u.rsplit("/", 1)[1])
                 for u in (p["svg_url"], p["photo_url"], p["glb_url"]) if u]
        if p["glb_url"]:
            files.append(str(run_dir / f"{p['id']}.manifest.json"))
        parts = len(p["manifest"]) if p["manifest"] is not None else "-"
        flags = ",".join(f for f in ("mock", "cached") if p[f]) or "live"
        secs = {k: "-" if t[k] is None else f"{t[k]:.2f}s" for k in t}
        print(f"  {p['id']} [{p['status']}] draw {secs['draw_s']} build {secs['build_s']} "
              f"total {secs['total_s']} ({flags}) parts {parts}")
        for f in files:
            print(f"      {f}")
        if p["error"]:
            print(f"      error: {p['error']}")
        failed += p["status"] == "error"
    if failed:
        print(f"error: {failed} of {len(job['pictures'])} picture(s) failed", file=sys.stderr)
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    a = _args(argv)
    try:
        return asyncio.run(_run(a))
    except KeyboardInterrupt:
        return 130
    except Exception as exc:  # noqa: BLE001 - one readable line, never a traceback
        print(f"error: {type(exc).__name__}: {' '.join(str(exc).split())[:200]}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

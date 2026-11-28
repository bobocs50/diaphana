"""Cut a light whole-body model out of the human-atlas data: skin, skeleton and the main organs, one named mesh each.

Usage (reads a local clone of github.com/ashemag/human-atlas; no paid call):
    uv run --no-project --with numpy --with fast-simplification --with trimesh --with shapely --with scipy \
        --with matplotlib --with svgelements --with triangle --with rtree \
        python tools/body_atlas_pack.py <human-atlas>/public/models frontend/public/anatomy

Writes body.glb, body.manifest.json and regions.json. regions.json says where each detailed pack (the knee)
sits inside the body, so a viewer can fly from the whole person to the joint and swap in the detail.

Source: BodyParts3D 4.0, (c) The Database Center for Life Science, CC BY 4.0, as simplified by human-atlas (MIT).
Adult male reference anatomy only: the current human-atlas release has no female body.
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

import fast_simplification
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.svg2mesh import export  # noqa: E402

# system -> (triangle budget, colour, opacity). The skin is see-through so the skeleton and organs show.
SYSTEMS = {
    # system: (triangle budget, colour, opacity). Colours are human-atlas's own per-system colours.
    # The skin is see-through and off by default in the viewer; muscles are the outer layer, as on human-atlas.
    "integumentary": (22_000, "#ba9b7d", 0.18),
    "muscular": (95_000, "#a85b50", 1.0),
    "skeletal": (105_000, "#e2d9ba", 1.0),
    "arterial": (26_000, "#c05245", 1.0),
    "venous": (20_000, "#527c9f", 1.0),
    "nervous": (12_000, "#d8b565", 1.0),
    "cardiac": (10_000, "#b96760", 1.0),
    "respiratory": (14_000, "#b98991", 1.0),
    "digestive": (16_000, "#b8916b", 1.0),
    "urinary": (3_000, "#b47961", 1.0),
}
SKIP = ("hair", "eyebrow", "lip")  # skin details that only add noise at body scale
MIN_TRIS = 60


def normals(v, f):
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    vn = np.zeros_like(v)
    for k in range(3):
        np.add.at(vn, f[:, k], fn)
    return vn / np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)


def main(models: Path, out: Path) -> None:
    atlas = json.loads((models / "atlas.json").read_text())
    chunks = [(models / c["url"].split("/")[-1]).read_bytes() for c in atlas["chunks"]]
    chosen = [p for p in atlas["parts"] if p["system"] in SYSTEMS and not any(s in p["name"].lower() for s in SKIP)]
    total = {s: sum(p["indexCount"] // 3 for p in chosen if p["system"] == s) for s in SYSTEMS}
    parts, extra = [], {}
    for p in chosen:
        b = chunks[p["chunk"]]
        v = np.frombuffer(b, "<f4", p["vertexCount"] * 3, p["positions"]).astype(np.float64).reshape(-1, 3)
        f = np.frombuffer(b, "<u4", p["indexCount"], p["indices"]).astype(np.int64).reshape(-1, 3)
        budget, colour, opacity = SYSTEMS[p["system"]]
        target = max(MIN_TRIS, int(budget * len(f) / max(total[p["system"]], 1)))
        if len(f) > target:
            v32, f32 = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), 1 - target / len(f))
            v, f = v32.astype(np.float64), f32.astype(np.int64)
        if len(f) == 0:
            continue
        key = p["name"].lower().replace(" ", "_")
        if key in extra:
            key = f"{key}_{p['id'].lower()}"
        parts.append(export.PartMesh(key, p["name"], "region", v, f, normals(v, f),
                                     np.tile(export.hex_to_rgb(colour), (len(f), 1)), colour, opacity))
        extra[key] = {"group": p["system"], "source": "BodyParts3D", "sourceId": p["id"]}
    out.mkdir(parents=True, exist_ok=True)
    glb = export.build_glb(parts)
    manifest = export.manifest(parts)
    for m in manifest:
        m.update(extra[m["id"]])
    (out / "body.glb").write_bytes(glb)
    (out / "body.manifest.json").write_text(json.dumps(manifest, indent=1))

    # Where the detailed knee goes. The SPL atlas is a LEFT knee: its fibula (lateral) sits at +x, and in
    # this body the patient's left is +x too; the right knee is the same pack mirrored across the midline.
    # Placement: a uniform scale and a shift fitted on four landmarks both models have: the kneecap's
    # centre, the top of the tibia, the head of the fibula and the bottom of the femur.
    kglb = (out / "knee.glb").read_bytes()
    kjs = json.loads(kglb[20:20 + struct.unpack_from("<I", kglb, 12)[0]])
    kbin = kglb[20 + struct.unpack_from("<I", kglb, 12)[0] + 8:]

    def knee_points(name):
        mesh = next(m for m in kjs["meshes"] if m["name"] == name)
        acc = kjs["accessors"][mesh["primitives"][0]["attributes"]["POSITION"]]
        view = kjs["bufferViews"][acc["bufferView"]]
        return np.frombuffer(kbin, "<f4", acc["count"] * 3, view.get("byteOffset", 0)).astype(np.float64).reshape(-1, 3)

    def body_points(name):
        p = next(q for q in atlas["parts"] if q["name"].lower() == name)
        return np.frombuffer(chunks[p["chunk"]], "<f4", p["vertexCount"] * 3, p["positions"]).astype(np.float64).reshape(-1, 3)

    def landmarks(get, prefix):
        pat, tib, fib, fem = (get(prefix + n) for n in ("patella", "tibia", "fibula", "femur"))
        top = lambda v: v[v[:, 1] > v[:, 1].max() - 0.06 * np.ptp(v[:, 1])].mean(0)
        bottom = lambda v: v[v[:, 1] < v[:, 1].min() + 0.06 * np.ptp(v[:, 1])].mean(0)
        return np.array([pat.mean(0), top(tib), top(fib), bottom(fem)])

    pack_lm = landmarks(knee_points, "")
    regions = {}
    for side, sign in (("left", 1.0), ("right", -1.0)):
        body_lm = landmarks(body_points, f"{side} ")
        p = pack_lm * np.array([sign, 1, 1])
        # Size: the median of size ratios both models agree on (whole kneecap; width and depth of the
        # femoral condyles and of the tibial plateau). They fall between 0.083 and 0.094 for this pair.
        # Heights are left out: the body model's kneecap sits unusually low.
        def band(v, top, frac):
            edge = v[:, 1].max() if top else v[:, 1].min()
            return v[np.abs(v[:, 1] - edge) < frac * np.ptp(v[:, 1])]
        ratios = list(np.ptp(body_points(f"{side} patella"), 0) / np.ptp(knee_points("patella"), 0))
        for n, top in (("femur", False), ("tibia", True)):
            kb, bb = band(knee_points(n), top, 0.3), band(body_points(f"{side} {n}"), top, 0.05)
            ratios += [np.ptp(bb[:, 0]) / np.ptp(kb[:, 0]), np.ptp(bb[:, 2]) / np.ptp(kb[:, 2])]
        s = float(np.median(ratios))
        # Position: fitted on the joint itself (top of tibia, head of fibula, bottom of femur), not the kneecap.
        shift = (body_lm[1:] - s * p[1:]).mean(0)
        err = float(np.linalg.norm(s * p + shift - body_lm, axis=1).max())
        focus = body_lm[:3].mean(0)
        regions[f"{side}-knee"] = {
            "pack": "knee", "scale": [s * sign, s, s], "position": shift.round(5).tolist(),
            "focus": focus.round(5).tolist(), "radius": 0.11, "fitErrorMetres": round(err, 4),
            "bodyParts": [f"{side}_femur", f"{side}_tibia", f"{side}_fibula", f"{side}_patella"],
        }
    (out / "regions.json").write_text(json.dumps(regions, indent=1))
    tris = sum(len(p.faces) for p in parts)
    print(f"body.glb: {len(parts)} meshes, {tris} triangles, {len(glb) / 1e6:.1f} MB; knee fit error: " + ", ".join(f"{k} {v['fitErrorMetres'] * 100:.1f} cm" for k, v in regions.items()))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))

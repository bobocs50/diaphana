"""Turn the SPL Knee Atlas (Open Anatomy, MRI-based) into one GLB with a named mesh per structure.

Usage (needs the atlas unpacked; nothing here calls a paid service):
    curl -LO https://openanatomy.org/atlases/nac/knee-2016-09.zip && unzip knee-2016-09.zip
    uv run --with numpy --with fast-simplification --with trimesh \
        python tools/knee_atlas_pack.py knee-2016-09/Data frontend/public/anatomy

Writes knee.glb and knee.manifest.json in the same shape as the pictures-to-3D pipeline's output, so the
same viewer opens it: http://localhost:5173/?glb=/anatomy/knee.glb&manifest=/anatomy/knee.manifest.json

Source: SPL Knee Atlas, Surgical Planning Laboratory, Brigham and Women's Hospital (Harvard), distributed
under the 3D Slicer License (research use, not for clinical use). Credit kept in ATTRIBUTION.md next to
the output. Names follow the atlas, which uses the words of a knee MRI report.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import fast_simplification
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.svg2mesh import export  # noqa: E402  (same GLB writer as the pipeline)

TRIANGLE_BUDGET = 160_000   # whole knee; keeps the GLB a few MB and the viewer smooth on a laptop
MIN_TRIS = 400

# Group by what a knee MRI report talks about. Opacity < 1: shown see-through so bones,
# cartilage, menisci and ligaments stay visible inside the muscles around them.
GROUPS = [
    ("bone", r"^(femur|tibia|fibula|patella)$", 1.0),
    ("cartilage", r"cartilage", 1.0),
    ("meniscus", r"meniscus", 1.0),
    ("ligament", r"ligament|iliotibial_tract", 1.0),
    ("tendon", r"tendon", 1.0),
    ("muscle", r"muscle", 0.28),
    ("vessel", r"artery|vein", 0.55),
    ("nerve", r"nerve", 0.8),
    ("fat", r"fat", 0.22),
]
# Atlas colours are kept, except where two neighbours would look alike in a demo.
OVERRIDE = {"bone": "#e9e4d8", "ligament": "#f2b233", "meniscus": "#5fb3c9", "cartilage": "#cfe3f5", "tendon": "#e8c27a"}


def read_vtk(path: Path):
    """Legacy binary VTK polydata: big-endian float points, POLYGONS and/or TRIANGLE_STRIPS."""
    data = path.read_bytes()
    pos, points, tris = 0, None, []

    def line():
        nonlocal pos
        end = data.index(b"\n", pos)
        text = data[pos:end].decode("ascii", "replace").strip()
        pos = end + 1
        return text

    while pos < len(data):
        head = line()
        if head.startswith("POINTS"):
            n = int(head.split()[1])
            points = np.frombuffer(data, ">f4", n * 3, pos).astype(np.float64).reshape(n, 3)
            pos += n * 12
        elif head.startswith(("POLYGONS", "TRIANGLE_STRIPS")):
            _, cells, size = head.split()
            arr = np.frombuffer(data, ">i4", int(size), pos)
            pos += int(size) * 4
            i, strip = 0, head.startswith("TRIANGLE_STRIPS")
            while i < len(arr):
                k = arr[i]; ids = arr[i + 1:i + 1 + k]; i += 1 + k
                if strip:
                    for j in range(k - 2):
                        a, b, c = (ids[j], ids[j + 1], ids[j + 2]) if j % 2 == 0 else (ids[j + 1], ids[j], ids[j + 2])
                        if a != b and b != c and a != c:
                            tris.append((a, b, c))
                else:
                    for j in range(1, k - 1):
                        tris.append((ids[0], ids[j], ids[j + 1]))
        elif head.startswith(("POINT_DATA", "CELL_DATA")):
            break  # normals and scalars follow; normals are recomputed after slimming
    if points is None or not tris:
        raise ValueError(f"{path.name}: no surface found")
    return points, np.asarray(tris, dtype=np.int64)


def normals(v: np.ndarray, f: np.ndarray) -> np.ndarray:
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    vn = np.zeros_like(v)
    for k in range(3):
        np.add.at(vn, f[:, k], fn)
    return vn / np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)


def main(src: Path, out: Path) -> None:
    colors = {}
    for row in (src / "knee.ctbl").read_text().splitlines():
        p = row.split()
        if len(p) >= 5 and p[0].isdigit():
            colors[p[1]] = "#%02x%02x%02x" % tuple(int(x) for x in p[2:5])
    files = sorted(src.glob("Model_*.vtk"), key=lambda f: int(f.name.split("_")[1]))
    raw = []
    for f in files:
        key = re.sub(r"^Model_\d+_", "", f.stem)
        v, t = read_vtk(f)
        raw.append((key, v, t))
    total = sum(len(t) for _, _, t in raw)
    # Slicer RAS millimetres -> glTF metres-ish, Y up, front of the knee towards the viewer (+Z).
    allv = np.vstack([v for _, v, _ in raw])
    centre = (allv.min(0) + allv.max(0)) / 2
    scale = 1.3 / (allv[:, 2].max() - allv[:, 2].min())  # the knee's height becomes 1.3 units
    parts, extra = [], {}
    for key, v, t in raw:
        target = max(MIN_TRIS, int(TRIANGLE_BUDGET * len(t) / total))
        if len(t) > target:
            v32, t32 = fast_simplification.simplify(v.astype(np.float32), t.astype(np.int32), 1 - target / len(t))
            v, t = v32.astype(np.float64), t32.astype(np.int64)
        c = (v - centre) * scale
        v = np.column_stack([-c[:, 0], c[:, 2], c[:, 1]])  # (-R, S, A): a proper rotation, no mirroring
        group, opacity = next(((g, o) for g, rx, o in GROUPS if re.search(rx, key)), ("other", 1.0))
        hexcol = OVERRIDE.get(group, colors.get(key, "#cccccc"))
        name = key.replace("_", " ")
        label = name[0].upper() + name[1:]
        parts.append(export.PartMesh(key, label, "region", v, t, normals(v, t),
                                     np.tile(export.hex_to_rgb(hexcol), (len(t), 1)), hexcol, opacity))
        extra[key] = {"group": group, "source": "SPL Knee Atlas"}
    order = {g: i for i, (g, _, _) in enumerate(GROUPS)}
    parts.sort(key=lambda p: order.get(extra[p.name]["group"], 99))
    out.mkdir(parents=True, exist_ok=True)
    glb = export.build_glb(parts)
    manifest = export.manifest(parts)
    for m in manifest:
        m.update(extra[m["id"]])
    (out / "knee.glb").write_bytes(glb)
    (out / "knee.manifest.json").write_text(json.dumps(manifest, indent=1))
    tris = sum(len(p.faces) for p in parts)
    print(f"knee.glb: {len(parts)} structures, {tris} triangles (from {total}), {len(glb) / 1e6:.1f} MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))

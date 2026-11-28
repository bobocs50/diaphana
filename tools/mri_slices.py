"""Cut a public MRI volume into the few PNG slices that POST /api/mri takes, with a sample report (D-022).

Usage (free: reads local files, no network; needs numpy and pillow, e.g. backend/.venv/bin/python):
    python tools/mri_slices.py spider <dir with N_t2.mha> <radiological_gradings.csv> <patient> <out dir>
    python tools/mri_slices.py pck <volume.pck> <out dir>

spider: SPIDER lumbar spine set, CC BY 4.0, https://zenodo.org/records/10159290 (docs/PLATFORM_CONSTRAINTS.md).
        Writes slice-1..5.png and case.json. The report in case.json is SAMPLE text written from the dataset's
        grades per disc level, not by a radiologist, and says so.
pck:    one KneeMRI volume (a pickled numpy array). Writes slices only; nothing from it is committed (Q-015).
"""
from __future__ import annotations

import csv
import io
import json
import pickle
import sys
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

TYPES = {"MET_UCHAR": "u1", "MET_USHORT": "<u2", "MET_SHORT": "<i2", "MET_INT": "<i4", "MET_FLOAT": "<f4", "MET_DOUBLE": "<f8"}
# SPIDER counts discs upward from the sacrum; with five lumbar vertebrae disc 1 is L5-S1.
LEVELS = {1: "L5-S1", 2: "L4-L5", 3: "L3-L4", 4: "L2-L3", 5: "L1-L2"}
GRADES = (("Disc herniation", "disc herniation"), ("Disc bulging", "disc bulging"), ("Disc narrowing", "disc narrowing"), ("Spondylolisthesis", "spondylolisthesis"))


def read_mha(path: Path):
    raw = path.read_bytes()
    mark = b"ElementDataFile = LOCAL\n"
    cut = raw.index(mark) + len(mark)
    head = dict(line.split(" = ", 1) for line in raw[:cut].decode().strip().split("\n"))
    data = zlib.decompress(raw[cut:]) if head.get("CompressedData") == "True" else raw[cut:]
    dims = [int(v) for v in head["DimSize"].split()]
    return np.frombuffer(data, dtype=TYPES[head["ElementType"]]).reshape(dims[::-1]), [float(v) for v in head["ElementSpacing"].split()]


def png(plane: np.ndarray, lo: float, hi: float, aspect: float, height: int = 640) -> bytes:
    grey = (np.clip((plane.astype(float) - lo) / max(hi - lo, 1e-9), 0, 1) * 255).astype("u1")
    out = io.BytesIO()
    Image.fromarray(grey).resize((max(1, round(height * aspect)), height)).save(out, "PNG", optimize=True)
    return out.getvalue()


def write_slices(planes, aspect, out: Path) -> list[str]:
    out.mkdir(parents=True, exist_ok=True)
    stack = np.stack(planes)
    lo, hi = np.percentile(stack, 1), np.percentile(stack, 99.5)
    names = []
    for i, plane in enumerate(planes, 1):
        (out / f"slice-{i}.png").write_bytes(png(plane, lo, hi, aspect))
        names.append(f"slice-{i}.png")
    return names


def spider(images: Path, gradings: Path, patient: str, out: Path) -> None:
    vol, (sx, sy, sz) = read_mha(images / f"{patient}_t2.mha")  # z, y, x; x runs left to right
    mid = vol.shape[2] // 2
    # stored feet first: flipped so the head is at the top, as a radiologist reads it
    planes = [vol[::-1, :, x] for x in range(mid - 2, mid + 3)]
    names = write_slices(planes, (vol.shape[1] * sy) / (vol.shape[0] * sz), out)
    lines = []
    for row in csv.DictReader(gradings.open()):
        level = LEVELS.get(int(row["IVD label"]))
        if row["Patient"] != patient or not level:
            continue
        seen = [text for column, text in GRADES if row[column] == "1"]
        lines.append(f"{level}: {', '.join(seen)}." if seen else f"{level}: no herniation, bulging or narrowing graded.")
    report = "MRI lumbar spine, sagittal T2. " + " ".join(lines)
    (out / "case.json").write_text(json.dumps({
        "id": f"spider-{patient}", "title": f"Lumbar spine, SPIDER patient {patient}", "images": names,
        "report": report, "sample": True,
        "reportNote": "Sample report written from the dataset's grades per disc level, not by a radiologist. Not medical advice (R3).",
        "credit": "SPIDER lumbar spine MRI dataset, van der Graaf et al., CC BY 4.0, https://zenodo.org/records/10159290. Slices cut and rescaled by tools/mri_slices.py.",
    }, indent=1) + "\n")
    print(report)


class ArraysOnly(pickle.Unpickler):
    """A pickle can run code when loaded: allow numpy arrays (and the byte decoding old numpy pickles use) and nothing else."""
    ALLOWED = {("numpy.core.multiarray", "_reconstruct"), ("numpy._core.multiarray", "_reconstruct"), ("numpy", "ndarray"), ("numpy", "dtype"), ("_codecs", "encode")}

    def find_class(self, module, name):
        if (module, name) not in self.ALLOWED:
            raise pickle.UnpicklingError(f"refused: {module}.{name}")
        return super().find_class(module, name)


def pck(path: Path, out: Path) -> None:
    vol = ArraysOnly(path.open("rb"), encoding="latin1").load()  # slices, rows, columns
    mid = vol.shape[0] // 2
    print(vol.shape, write_slices([vol[i] for i in range(mid - 2, mid + 3)], vol.shape[2] / vol.shape[1], out))


if __name__ == "__main__":
    if len(sys.argv) == 6 and sys.argv[1] == "spider":
        spider(Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4], Path(sys.argv[5]))
    elif len(sys.argv) == 4 and sys.argv[1] == "pck":
        pck(Path(sys.argv[2]), Path(sys.argv[3]))
    else:
        raise SystemExit(__doc__)

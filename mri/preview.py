"""Five middle sagittal slices of an uploaded scan as PNG data URLs, so the page can show what was sent (D-027).

Usage: mri/.venv/bin/python mri/preview.py <volume .mha | .nii | .nii.gz | .npy | .pck>
Prints one JSON object: {"images": ["data:image/png;base64,..."], "slices": n}. Free: no network, no model.
"""
import base64, io, json, pickle, sys
from pathlib import Path

import numpy as np
from PIL import Image


class ArraysOnly(pickle.Unpickler):
    """A pickle can run code when loaded: allow numpy arrays (and the byte decoding old numpy pickles use) and nothing else."""
    ALLOWED = {("numpy.core.multiarray", "_reconstruct"), ("numpy._core.multiarray", "_reconstruct"), ("numpy", "ndarray"), ("numpy", "dtype"), ("_codecs", "encode")}

    def find_class(self, module, name):
        if (module, name) not in self.ALLOWED:
            raise pickle.UnpicklingError(f"refused: {module}.{name}")
        return super().find_class(module, name)


def planes(path: Path):
    """(list of 2D arrays head-up, width/height of one pixel)."""
    name = path.name.lower()
    if name.endswith((".mha", ".nii", ".nii.gz")):
        import SimpleITK as sitk
        img = sitk.DICOMOrient(sitk.ReadImage(str(path)), "LPS")  # x left, y back, z up: every hospital's axes made the same
        vol = sitk.GetArrayFromImage(img)  # z, y, x
        sx, sy, sz = img.GetSpacing()
        mid = vol.shape[2] // 2
        return [vol[::-1, :, x] for x in range(max(0, mid - 2), min(vol.shape[2], mid + 3))], sy / sz
    vol = np.load(path, allow_pickle=False) if name.endswith(".npy") else ArraysOnly(path.open("rb"), encoding="latin1").load()
    if getattr(vol, "ndim", 0) != 3:
        raise ValueError("not a 3D volume")
    mid = vol.shape[0] // 2
    return [vol[i] for i in range(max(0, mid - 2), min(vol.shape[0], mid + 3))], 1.0


def main() -> None:
    ps, aspect = planes(Path(sys.argv[1]))
    stack = np.stack(ps).astype(float)
    lo, hi = np.percentile(stack, 1), np.percentile(stack, 99.5)
    out = []
    for p in ps:
        grey = (np.clip((p.astype(float) - lo) / max(hi - lo, 1e-9), 0, 1) * 255).astype("u1")
        h = 480
        w = max(1, round(h * (p.shape[1] * aspect) / p.shape[0]))
        buf = io.BytesIO()
        Image.fromarray(grey).resize((w, h)).save(buf, "PNG", optimize=True)
        out.append("data:image/png;base64," + base64.b64encode(buf.getvalue()).decode())
    print(json.dumps({"images": out, "slices": len(out)}))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # the route turns this into its own error
        print(json.dumps({"error": {"code": "bad_volume", "message": str(e)[:200]}}))
        sys.exit(2)

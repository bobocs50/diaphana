"""TotalSpineSeg (LGPL-3.0) as the reader's segmenter: image in, SPIDER-labelled mask out.

It runs in a child process for two reasons: TotalSpineSeg and nnU-Net print progress to stdout, which must stay
clean for read.py's single JSON object, and their worker pools re-import the main module, which must stay cheap.
The Python API is used instead of the CLI because only the API lets nnU-Net run on the Apple GPU (mps).
"""
import collections, importlib.util, json, os, shutil, subprocess, sys, tempfile, time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WEIGHTS = os.path.join(HERE, "weights")
DATASETS = ("Dataset101_TotalSpineSeg_step1", "Dataset102_TotalSpineSeg_step2")
RELEASE = "r20260730"

# TotalSpineSeg output labels (release r20260730, from its own label table) -> SPIDER labels:
# vertebrae T9..T12 = 29..32, L1..L5 = 41..45; discs T9-T10 80, T10-T11 81, T11-T12 82, T12-L1 91,
# L1-L2 92 .. L4-L5 95, L5-S 100; cord 1 and canal 2 both go to SPIDER's single canal label 100, as in the
# experiment that measured this mapping (results: same top level as the expert mask in 18 of 22 scans).
# A transitional L6 (46/96) has no SPIDER number and is left out.
TSS_TO_SPIDER = {45: 1, 44: 2, 43: 3, 42: 4, 41: 5, 32: 6, 31: 7, 30: 8, 29: 9,
                 100: 201, 95: 202, 94: 203, 93: 204, 92: 205, 91: 206, 82: 207, 81: 208, 80: 209, 1: 100, 2: 100}


def to_spider(mask):
    out = np.zeros_like(mask, dtype=np.uint16)
    for a, b in TSS_TO_SPIDER.items():
        out[mask == a] = b
    return out


def checkpoint(ds):
    return os.path.join(WEIGHTS, "nnUNet", "results", ds, "nnUNetTrainerDAExtGPU__nnUNetPlans__3d_fullres",
                        "fold_0", "checkpoint_final.pth")


def missing():
    """What stops the segmenter from running here, or None."""
    for pkg in ("torch", "totalspineseg", "nnunetv2"):
        if importlib.util.find_spec(pkg) is None:
            return f"package {pkg} is not installed"
    for ds in DATASETS:
        if not os.path.exists(checkpoint(ds)):
            return f"checkpoint {ds} is not in {WEIGHTS}"
    return None


def segment(image_path, mask_out, device="auto"):
    """Write a TotalSpineSeg mask (TotalSpineSeg labels, image grid) for image_path to mask_out.
    Returns {"device", "seconds"}; raises RuntimeError with the child's last lines on failure."""
    import SimpleITK as sitk
    work = tempfile.mkdtemp(prefix="spineseg-")
    try:
        os.makedirs(os.path.join(work, "in"))
        # TotalSpineSeg reads NIfTI only
        sitk.WriteImage(sitk.ReadImage(str(image_path)), os.path.join(work, "in", "scan.nii.gz"))
        # torch 2.8 (the version shared with the knee reader) has no avg_pool3d on mps; this runs that one op on the CPU
        env = dict(os.environ, PYTORCH_ENABLE_MPS_FALLBACK="1")
        p = subprocess.Popen([sys.executable, os.path.abspath(__file__), os.path.join(work, "in"),
                              os.path.join(work, "out"), WEIGHTS, device], env=env,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
        tail = collections.deque(maxlen=3)
        for line in p.stdout:
            sys.stderr.write(line)
            if line.strip():
                tail.append(line.strip()[-200:])
        p.wait()
        result = os.path.join(work, "out", "step2_output", "scan.nii.gz")
        if p.returncode != 0 or not os.path.exists(result):
            raise RuntimeError(f"TotalSpineSeg exited with {p.returncode}: " + " | ".join(tail))
        shutil.copyfile(result, mask_out)
        with open(os.path.join(work, "out", "run.json")) as fh:
            return json.load(fh)
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _child(src, dst, data, device):
    import torch
    from pathlib import Path
    from totalspineseg.inference import inference
    if device == "auto":
        device = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
    print(f"TotalSpineSeg on {device}", file=sys.stderr, flush=True)
    t = time.time()
    # init_inference is skipped on purpose: it downloads both 1 GB release zips whenever a folder looks missing
    inference(input_path=Path(src), output_path=Path(dst), data_path=Path(data), default_release=RELEASE,
              output_iso=False, loc_path=None, suffix=[""], loc_suffix="", step1_only=False,
              keep_only=["step2_output"], max_workers=2, max_workers_nnunet=1, device=torch.device(device), quiet=False)
    with open(os.path.join(dst, "run.json"), "w") as fh:
        json.dump({"device": device, "seconds": round(time.time() - t, 1)}, fh)


if __name__ == "__main__":   # spawn-based worker pools re-import this file
    _child(*sys.argv[1:5])

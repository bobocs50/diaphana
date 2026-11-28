"""Lumbar spine MRI reader: a sagittal T2 volume in, one JSON object on stdout, logs on stderr.

usage: mri/.venv/bin/python mri/spine/read.py <image .mha|.nii.gz> [--mask <mask>] [--mask-kind spider|totalspineseg]
                                               [--device auto|mps|cpu] [--save-mask <path>]

Without --mask, TotalSpineSeg draws the mask first (1 to 3 minutes on the Apple GPU; needs setup.sh --segmenter).
Output shape and the meaning of every field: README.md. Failure: {"error": {"code", "message"}} and exit 1.
"""
import time

T0 = time.time()   # "seconds" in the output counts the imports too: that is what a caller waits for

import argparse, json, math, os, shutil, sys, tempfile, warnings

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

READER = "spine-geometry-v1"
# SPIDER disc numbers 1 (L5-S1) .. 6 (T12-L1). Higher discs are still measured, because the patient-relative
# features were trained on every disc in the mask, but they are not listed: the region is the lumbar spine.
LISTED = range(1, 7)
TARGETS = {"herniation": "herniation", "hern_or_bulge": "bulging_or_herniation",
           "narrowing": "narrowing", "pfirrmann_ge4": "pfirrmann_ge4"}
# output key, feature, decimals; mm values carry the unit in the key, the rest are ratios
MEASUREMENTS = [
    ("protrusion_mm", "prot_line_max", 1),
    ("protrusion_left_mm", "prot_left", 1),
    ("protrusion_right_mm", "prot_right", 1),
    ("protrusion_offset_mm", "prot_off_mm", 1),
    ("canal_depth_mm", "canal_depth_disc_min", 1),
    ("canal_ratio", "canal_ratio_min", 2),
    ("canal_area_ratio", "canal_area_ratio", 2),
    ("disc_height_mm", "h_mean", 1),
    ("disc_height_vs_neighbours", "h_rel_nb", 2),
    ("disc_back_to_front_height", "h_post_ant", 2),
    ("disc_depth_vs_vertebra", "ap_ratio", 2),
    ("disc_signal_vs_csf", "int_disc_med_csf", 2),
    ("nucleus_signal_vs_csf", "int_nuc_csf", 2),
]
# Wording rules: not medical advice and never against the doctor (R3); the reader cannot rule a herniation out,
# so nothing here may read as "no herniation" (patient-level AUC 0.69 to 0.75 in the experiment).
CAVEATS = [
    "Research sample, not medical advice. The doctor's reading of the scan comes first.",
    "The herniation score ranks the levels of this scan against each other. It is not a probability.",
    "The reader cannot tell whether a herniation is present at all. A low score never means there is none.",
    "flag marks only the strongest scores. A level without a flag can still be herniated.",
    "Trained and tested on one public dataset (SPIDER). Other scanners and protocols are untested.",
    "The left or right side of a protrusion comes from the image header and was never checked against a label.",
    "Only the part of each disc within 12 mm of the canal centre is measured, so a far-lateral herniation is missed.",
]
CAVEAT_TSS = "The outlines of the discs and the canal were drawn by TotalSpineSeg, not by an expert."


class ReadError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


class Args(argparse.ArgumentParser):
    def error(self, message):
        raise ReadError("usage", message)


def _num(v, nd):
    return round(float(v), nd) if v is not None and math.isfinite(float(v)) else None


def _side(off):
    # 3 mm either side of the canal centre counts as central, the experiment's band; + offsets are the patient's left
    if off is None or not math.isfinite(off):
        return None
    return "central" if abs(off) <= 3 else ("left" if off > 0 else "right")


def read(image, mask=None, mask_kind="spider", device="auto", save_mask=None):
    import numpy as np
    import spinefeat as sf, spinemodel, spineseg
    if not os.path.isfile(image):
        raise ReadError("image_not_found", f"no file at {image}")
    if mask is not None and not os.path.isfile(mask):
        raise ReadError("mask_not_found", f"no file at {mask}")
    try:
        model = spinemodel.load()
    except (OSError, ValueError, KeyError) as e:
        raise ReadError("model_missing", f"cannot load {spinemodel.MODEL_PATH}: {e}")
    try:
        img, sp = sf.load(image)
    except RuntimeError as e:
        raise ReadError("bad_image", f"cannot read {image} as an image volume: {str(e).strip().splitlines()[-1]}")
    if img.ndim != 3 or min(img.shape) < 2:
        raise ReadError("bad_image", f"{image} is not a 3D volume (shape {img.shape})")

    segmenter, scratch = None, None
    if mask is None:
        why = spineseg.missing()
        if why:
            raise ReadError("segmenter_unavailable", f"no --mask given and TotalSpineSeg cannot run: {why}. "
                            "Run mri/spine/setup.sh --segmenter, or pass --mask.")
        print("no --mask given: TotalSpineSeg draws one (1 to 3 minutes on the Apple GPU, longer on CPU)", file=sys.stderr)
        if not save_mask:
            scratch = tempfile.mkdtemp(prefix="spine-read-")
        mask = save_mask or os.path.join(scratch, "mask.nii.gz")
        try:
            run = spineseg.segment(image, mask, device)
        except (RuntimeError, OSError) as e:
            if scratch:
                shutil.rmtree(scratch, ignore_errors=True)
            raise ReadError("segmenter_failed", str(e))
        segmenter = {"name": "TotalSpineSeg", "weights": spineseg.RELEASE, **run}
        print(f"TotalSpineSeg finished on {run['device']} in {run['seconds']} s", file=sys.stderr)
        mask_kind = "totalspineseg"
    try:
        m, msp = sf.load(mask, is_mask=True)
    except RuntimeError as e:
        raise ReadError("bad_mask", f"cannot read {mask} as a label volume: {str(e).strip().splitlines()[-1]}")
    finally:
        if scratch:
            shutil.rmtree(scratch, ignore_errors=True)
    if m.shape != img.shape or not np.allclose(msp, sp, rtol=1e-3):
        raise ReadError("mask_mismatch", f"mask grid {m.shape} @ {np.round(msp, 3).tolist()} mm does not match "
                        f"the image grid {img.shape} @ {np.round(sp, 3).tolist()} mm")
    if mask_kind == "totalspineseg":
        m = spineseg.to_spider(m)

    feats = sf.model_inputs(sf.add_relative(sf.extract(img, m, sp)))
    listed = [f for f in feats if f["ivd"] in LISTED]
    if not listed:
        raise ReadError("no_discs", "the mask has no lumbar disc labels (SPIDER 201 to 206, or TotalSpineSeg 91 to 100); "
                        "check --mask-kind")
    for f in listed:
        f["_scores"] = {t: spinemodel.score(model["targets"][t], f) for t in TARGETS}
    order = sorted(listed, key=lambda f: -f["_scores"]["herniation"])
    rank = {f["ivd"]: i + 1 for i, f in enumerate(order)}
    cut = model["targets"]["herniation"]["threshold_patient"]

    levels = []
    for f in sorted(listed, key=lambda f: -f["ivd"]):           # top of the spine first
        s = f["_scores"]
        meas = {k: _num(f.get(src), nd) for k, src, nd in MEASUREMENTS}
        meas["protrusion_side"] = _side(f.get("prot_off_mm"))
        levels.append({"level": f["level"], "rank": rank[f["ivd"]], "herniation": round(s["herniation"], 3),
                       "flag": bool(s["herniation"] >= cut),
                       **{TARGETS[t]: round(s[t], 3) for t in TARGETS if t != "herniation"},
                       "measurements": meas})
    caveats = list(CAVEATS)
    if mask_kind == "totalspineseg":
        caveats.insert(1, CAVEAT_TSS)
    if len(listed) < 5:
        caveats.append(f"Only {len(listed)} lumbar discs were found in the mask; the others are not scored.")
    out = {"region": "lumbar-spine", "reader": READER,
           "mask_source": "totalspineseg" if mask_kind == "totalspineseg" else "expert",
           "seconds": round(time.time() - T0, 1), "levels": levels, "caveats": caveats}
    if segmenter:
        out["segmenter"] = segmenter
    top = order[0]
    print(f"{top['level']} ranked first (herniation score {top['_scores']['herniation']:.3f}, "
          f"flag {'on' if top['_scores']['herniation'] >= cut else 'off'}) in {out['seconds']} s", file=sys.stderr)
    return out


def main(argv=None):
    # Libraries print to stdout; point fd 1 at stderr so the one JSON object is the only thing on the real stdout
    out = os.fdopen(os.dup(1), "w")
    os.dup2(2, 1)
    sys.stdout = sys.stderr
    # NaN is the expected value of a measurement that cannot be taken (no canal, no vertebra above)
    warnings.filterwarnings("ignore", category=RuntimeWarning)
    try:
        ap = Args(prog="read.py", description="Per-level lumbar disc reading of a sagittal T2 MRI.")
        ap.add_argument("image")
        ap.add_argument("--mask", help="label volume on the image grid; without it TotalSpineSeg draws one")
        ap.add_argument("--mask-kind", choices=["spider", "totalspineseg"], default="spider",
                        help="label numbering of --mask (default spider: discs 201.., canal 100)")
        ap.add_argument("--device", choices=["auto", "mps", "cuda", "cpu"], default="auto", help="segmenter device")
        ap.add_argument("--save-mask", help="keep the TotalSpineSeg mask here (.nii.gz) to reuse with --mask")
        a = ap.parse_args(argv)
        result, code = read(a.image, a.mask, a.mask_kind, a.device, a.save_mask), 0
    except ReadError as e:
        result, code = {"error": {"code": e.code, "message": str(e)}}, 1
    except Exception as e:  # the caller parses stdout, so even a bug must come out as the error shape
        result, code = {"error": {"code": "internal", "message": f"{type(e).__name__}: {e}"}}, 1
    out.write(json.dumps(result, indent=1) + "\n")
    out.flush()
    return code


if __name__ == "__main__":
    sys.exit(main())

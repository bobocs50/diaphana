"""Knee MRI reader: one sagittal knee volume in, one JSON object on stdout. Logs go to stderr.

    mri/.venv/bin/python mri/knee/read.py VOLUME [--side left|right] [--device auto|cpu|mps]

VOLUME is a .npy array or a KneeMRI .pck of shape (slices, rows, cols), or a folder holding one sagittal DICOM series.
The scores come from 8 members ("soups2") of Volkopat/rsna-knee-2026-c9cu: CC BY-NC 4.0, research use only, not for
clinical use. Only the ACL score was checked against labels. README.md has the numbers and what the reader cannot say.
On failure stdout holds {"error": {"code", "message"}} and the exit status is non-zero.
"""
import argparse
import contextlib
import json
import math
import os
import pickle
import pickletools
import re
import sys
import tempfile
import time
import zipfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
WEIGHTS = Path(os.environ.get("KNEE_WEIGHTS_DIR", HERE / "weights"))
DATA = Path(os.environ.get("MRI_DATA_DIR", HERE.parent / "data")) / "kneemri"
READER = "rsna-knee-c9cu-soups2-x8"
N_MEMBERS = 8

# Chosen on the first 160 KneeMRI knees, then checked unchanged on 757 others (README.md): "likely" lets about 1 healthy
# knee in 100 through and caught 38 of 44 ruptures; "possible" lets about 1 in 14 through and caught 5 more.
CUTOFFS = {"possible": 0.5, "likely": 0.7}

# KneeMRI ships no DICOM geometry: acquisition values as quoted by PMC8617867 section 2.1 (a secondary source).
PIXEL_MM, SLICE_GAP_MM, THICKNESS_MM = 0.56, 3.6, 3.0

# The model's own column names (fast_infer2.TARGETS) -> output keys. Only "acl" was checked against labels.
KEYS = {"ACL": "acl", "MCL": "mcl", "Medial Meniscus": "medial_meniscus", "Lateral Meniscus": "lateral_meniscus",
        "Medial OA": "medial_oa", "Lateral OA": "lateral_oa", "PF OA": "pf_oa", "Effusion": "effusion",
        "Synovitis": "synovitis", "Baker's": "bakers", "Contusion": "contusion", "Fracture": "fracture"}

CAVEATS = [
    "Research model, not for clinical use: a pre-read for a doctor to confirm, not a diagnosis.",
    "Only the ACL score was checked against labels (160 KneeMRI knees). It ranks knees and is not a probability. "
    "The other scores are unvalidated.",
    "Partial ACL tears are the weak spot: in our test 52 of 138 partial tears scored below the 'possible' cut-off.",
    "Read from one sagittal series; the model was built for up to six series of a knee exam.",
    "Tested only on KneeMRI scans from one hospital (Rijeka, one 1.5 T scanner).",
]


class ReadError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code, self.message = code, message


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ---------------------------------------------------------------- input

class ArraysOnly(pickle.Unpickler):
    """A pickle can run code when loaded: allow numpy arrays (and the byte decoding old numpy pickles use) and nothing else."""
    ALLOWED = {("numpy.core.multiarray", "_reconstruct"), ("numpy._core.multiarray", "_reconstruct"),
               ("numpy", "ndarray"), ("numpy", "dtype"), ("_codecs", "encode")}

    def find_class(self, module, name):
        if (module, name) not in self.ALLOWED:
            raise pickle.UnpicklingError(f"refused: {module}.{name}")
        return super().find_class(module, name)


def load_array(path):
    """(slices, rows, cols) array from .npy (no pickles) or .pck (arrays-only unpickler)."""
    path = Path(path)
    try:
        if path.suffix.lower() == ".npy":
            v = np.load(path, allow_pickle=False)
        else:
            with open(path, "rb") as f:
                v = ArraysOnly(f, encoding="latin1").load()
    except pickle.UnpicklingError as e:
        raise ReadError("unsafe_pickle", f"{path.name}: the pickle holds more than a numpy array ({e}); not loaded")
    except Exception as e:
        raise ReadError("bad_volume", f"{path.name}: could not be read as an array ({type(e).__name__}: {e})")
    return check_volume(v, path.name)


def check_volume(v, name="volume"):
    if not isinstance(v, np.ndarray) or v.dtype.kind not in "uif" or v.ndim != 3:
        shape = getattr(v, "shape", None)
        raise ReadError("bad_volume", f"{name}: expected a 3-D numeric array (slices, rows, cols), got "
                                      f"{type(v).__name__} {getattr(v, 'dtype', '')} {shape}")
    n, rows, cols = v.shape
    # the model stacks each slice with its two neighbours and reads a 130 mm field of view: tiny inputs cannot be meant
    if n < 3 or rows < 32 or cols < 32 or max(rows, cols) > 2048 or n > 1024:
        raise ReadError("bad_volume", f"{name}: shape {v.shape} is not a knee volume (slices, rows, cols)")
    if v.dtype.kind == "f" and not np.isfinite(v).all():
        raise ReadError("bad_volume", f"{name}: holds NaN or infinite values")
    return v


def to_uint16(v):
    """uint16 pixels for DICOM, and whether they had to be rescaled (the model z-scores each series, so a linear map is harmless)."""
    if v.dtype.kind in "ui" and v.min() >= 0 and v.max() <= 65535:
        return v.astype(np.uint16), False
    lo, hi = float(v.min()), float(v.max())
    scale = 4095.0 / (hi - lo) if hi > lo else 0.0
    return np.round((v.astype(np.float64) - lo) * scale).astype(np.uint16), True


def demo_case(name):
    """The cases.json row setup.sh wrote for a KneeMRI demo file, or None."""
    try:
        cases = json.loads((DATA / "cases.json").read_text())
    except (OSError, ValueError):
        return None
    return next((c for c in cases if c.get("file") == name), None)


def array_side(path, side):
    """'R' or 'L' for write_study: the slice order rule KneeMRI's kneeLR flag gives, or --side."""
    if side:
        return ("R" if side == "right" else "L"), "--side"
    c = demo_case(Path(path).name)
    if c is not None and c.get("kneeLR") in (0, 1):
        return side_from_knee_lr(c["kneeLR"]), "KneeMRI kneeLR"
    raise ReadError("side_unknown", "pass --side left or right: the reader mirrors left knees, and an array carries no side")


def side_from_knee_lr(knee_lr):
    """KneeMRI kneeLR -> 'R' / 'L' with slice index running toward the patient's left (see write_study)."""
    return "R" if int(knee_lr) == 1 else "L"


# ---------------------------------------------------------------- DICOM layout the model reads

def write_study(vol, study_uid, side, data_dir, pixel_mm=PIXEL_MM, gap_mm=SLICE_GAP_MM):
    """vol (slices, rows, cols) -> data_dir/test_series/<study>/<series>/NNNN.dcm plus test.csv and test_series.csv.

    The RSNA 2026 competition layout, with the series in the Sag-11 slot (sagittal, fluid-sensitive, fat-suppressed:
    KneeMRI is sagittal PD fat-suppressed); the model masks the five absent slots. Geometry is assumed, not known:
    columns run anterior to posterior and rows superior to inferior (KneeMRI shows the patella on the left and the femur
    on top), slice i sits at x0 + i * gap (toward the patient's left), and the knee centre is put at x = -100 mm for 'R'
    and +100 mm for 'L' so that the Laterality tag and the table-position rule of decode_v2.study_side_v2 agree.
    On 4 KneeMRI volumes kneeLR=1 had the lateral side at low slice indices, which this makes a right knee. The opposite
    absolute convention gives the model the same medial-to-lateral stack, so only that relative rule is relied on.
    """
    import pydicom  # noqa: F401  (imported here so that loading this module stays light)
    from pydicom.dataset import Dataset, FileMetaDataset
    from pydicom.uid import ExplicitVRLittleEndian, MRImageStorage, generate_uid

    vol, _ = to_uint16(np.asarray(vol))
    n, rows, cols = vol.shape
    series_uid, frame_uid = generate_uid(), generate_uid()
    sdir = Path(data_dir) / "test_series" / study_uid / series_uid
    sdir.mkdir(parents=True, exist_ok=True)
    cx = -100.0 if side == "R" else 100.0
    x0 = cx - (n - 1) / 2.0 * gap_mm
    y0, z0 = -pixel_mm * cols / 2.0, pixel_mm * rows / 2.0
    for i in range(n):
        meta = FileMetaDataset()
        meta.MediaStorageSOPClassUID = MRImageStorage
        meta.MediaStorageSOPInstanceUID = generate_uid()
        meta.TransferSyntaxUID = ExplicitVRLittleEndian
        ds = Dataset()
        ds.file_meta = meta
        ds.SOPClassUID = MRImageStorage
        ds.SOPInstanceUID = meta.MediaStorageSOPInstanceUID
        ds.StudyInstanceUID, ds.SeriesInstanceUID, ds.FrameOfReferenceUID = study_uid, series_uid, frame_uid
        ds.Modality = "MR"
        ds.PatientID = "SAMPLE"
        ds.SeriesDescription = "SAG PD FS (converted array)"
        ds.Laterality = side
        ds.SeriesNumber, ds.InstanceNumber = 1, i + 1
        ds.ImagePositionPatient = [f"{x0 + i * gap_mm:.4f}", f"{y0:.4f}", f"{z0:.4f}"]
        ds.ImageOrientationPatient = ["0", "1", "0", "0", "0", "-1"]
        ds.PixelSpacing = [f"{pixel_mm:.4f}", f"{pixel_mm:.4f}"]
        ds.SliceThickness = f"{THICKNESS_MM:.2f}"
        ds.SpacingBetweenSlices = f"{gap_mm:.2f}"
        ds.SamplesPerPixel = 1
        ds.PhotometricInterpretation = "MONOCHROME2"
        ds.Rows, ds.Columns = rows, cols
        ds.BitsAllocated, ds.BitsStored, ds.HighBit, ds.PixelRepresentation = 16, 12, 11, 0
        ds.PixelData = np.ascontiguousarray(vol[i], dtype="<u2").tobytes()
        ds.save_as(sdir / f"{i + 1:04d}.dcm", enforce_file_format=True)
    write_csvs(data_dir, study_uid, series_uid)
    return sdir


def write_csvs(data_dir, study_uid, series_uid):
    (Path(data_dir) / "test.csv").write_text(f"StudyInstanceUID\n{study_uid}\n")
    (Path(data_dir) / "test_series.csv").write_text(
        "StudyInstanceUID,SeriesInstanceUID,Anatomical_Plane,Fluid_Sensitive,Fat_Suppression\n"
        f"{study_uid},{series_uid},Sagittal,1,1\n")


def stage_dicom_folder(folder, data_dir):
    """A folder of DICOM files -> the same layout, by symlink. Returns (study_uid, series info).

    Only one sagittal series is read: the model is given it as Sag-11, the slot KneeMRI-like scans fill."""
    import pydicom
    from pydicom.errors import InvalidDicomError
    series = {}
    for f in sorted(Path(folder).rglob("*")):
        if not f.is_file() or f.name.startswith(".") or f.name.upper() == "DICOMDIR":
            continue
        try:
            h = pydicom.dcmread(f, stop_before_pixels=True)
        except (InvalidDicomError, OSError, ValueError):
            continue
        uid = str(h.get("SeriesInstanceUID", ""))
        # reports, presentation states and localisers without geometry cannot be placed in the stack
        if not uid or not hasattr(h, "ImageOrientationPatient") or not hasattr(h, "ImagePositionPatient"):
            continue
        s = series.setdefault(uid, {"files": [], "desc": str(h.get("SeriesDescription", "")), "iop": h.ImageOrientationPatient,
                                    "study": str(h.get("StudyInstanceUID", "")), "spacing": h.get("PixelSpacing")})
        s["files"].append(f)
    if not series:
        raise ReadError("no_dicom", f"{folder}: no DICOM image with orientation and position headers found")
    sag = {}
    for uid, s in series.items():
        o = np.asarray(s["iop"], float)
        normal = np.cross(o[:3], o[3:])
        if int(np.argmax(np.abs(normal))) == 0:   # slice normal along patient x (left-right): a sagittal series
            sag[uid] = s
    if not sag:
        raise ReadError("not_sagittal", f"{folder}: none of its {len(series)} series is sagittal")
    if len(sag) > 1:
        names = "; ".join(f"{s['desc'] or uid} ({len(s['files'])} files)" for uid, s in sag.items())
        raise ReadError("several_series", f"{folder}: holds {len(sag)} sagittal series ({names}); pass a folder with one")
    uid, s = next(iter(sag.items()))
    if len(s["files"]) < 3:
        raise ReadError("bad_volume", f"{folder}: the sagittal series has {len(s['files'])} images; at least 3 are needed")
    safe = lambda u: u if re.fullmatch(r"[0-9.]{1,64}", u) else None
    from pydicom.uid import generate_uid
    study, series_uid = safe(s["study"]) or generate_uid(), safe(uid) or generate_uid()
    sdir = Path(data_dir) / "test_series" / study / series_uid
    sdir.mkdir(parents=True, exist_ok=True)
    for i, f in enumerate(s["files"]):
        os.symlink(f.resolve(), sdir / f"{i + 1:05d}.dcm")   # the model's code globs *.dcm only
    write_csvs(data_dir, study, series_uid)
    info = {"series": s["desc"], "images": len(s["files"]), "ignored_series": len(series) - 1,
            "pixel_mm": [float(x) for x in s["spacing"]] if s["spacing"] else None}
    return study, info


# ---------------------------------------------------------------- model

ALLOWED_GLOBALS = {("torch._utils", "_rebuild_tensor_v2"), ("torch", "FloatStorage"), ("collections", "OrderedDict")}


def manifest():
    rows = {}
    for line in (HERE / "weights.sha256").read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            digest, path = line.split(None, 1)
            rows[path.strip()] = digest
    return rows


def local(path):
    return WEIGHTS / (path[len("weights/"):] if path.startswith("weights/") else path)


def check_installed():
    """Code files sha256-checked before they are imported (they are executed); weights present (setup.sh checked them)."""
    import hashlib
    man = manifest()
    missing = [p for p in man if not local(p).is_file()]
    if missing:
        raise ReadError("not_installed", f"model files missing ({len(missing)}, e.g. {missing[0]}): run sh mri/knee/setup.sh")
    for p, digest in man.items():
        if p.endswith(".py") and hashlib.sha256(local(p).read_bytes()).hexdigest() != digest:
            raise ReadError("not_installed", f"{p} does not match its pinned sha256: run sh mri/knee/setup.sh")
    return sorted(local(p) for p in man if p.endswith(".pt"))


def check_checkpoint(path):
    """Refuse a checkpoint whose pickle references anything beyond tensors and an OrderedDict, before torch.load sees it.

    The released members reference exactly ALLOWED_GLOBALS (read with pickletools on 2026-11-28). weights_only=True
    is the second fence."""
    with zipfile.ZipFile(path) as z:
        pk = [n for n in z.namelist() if n.endswith("/data.pkl")]
        if len(pk) != 1:
            raise ReadError("bad_weights", f"{path.name}: not a single-pickle torch checkpoint")
        data = z.read(pk[0])
    for op, arg, _ in pickletools.genops(data):
        if op.name == "GLOBAL":
            mod, name = arg.split(" ", 1)
            if (mod, name) not in ALLOWED_GLOBALS:
                raise ReadError("bad_weights", f"{path.name}: references {mod}.{name}; not loaded")
        elif op.name in ("STACK_GLOBAL", "INST", "OBJ", "NEWOBJ", "NEWOBJ_EX", "EXT1", "EXT2", "EXT4"):
            # protocol-2 torch checkpoints never need these; STACK_GLOBAL names cannot be read reliably without running it
            raise ReadError("bad_weights", f"{path.name}: uses pickle opcode {op.name}; not loaded")


def import_model_code():
    # decode settings of the scored Kaggle kernel; fast_infer2 reads them at import time
    os.environ.update({"FAST_V2DECODE": "1", "FAST_RAWPIX": "1", "FAST_CROPU8": "1", "FAST_DCMMIN": "1", "FAST_LEAN": "1"})
    code = str(WEIGHTS / "code")
    if code not in sys.path:
        sys.path.insert(0, code)
    import decode_v2 as D2
    import fast_infer2 as FI
    from model import KneeNet
    return D2, FI, KneeNet


def pick_device(want):
    import torch
    if want == "auto":
        if torch.backends.mps.is_available():
            return "mps"
        return "cuda" if torch.cuda.is_available() else "cpu"
    if want == "mps" and not torch.backends.mps.is_available():
        raise ReadError("bad_device", "MPS is not available on this machine")
    return want


def score_study(data_dir, study, side_override, device):
    """Mean of the 8 members' sigmoid outputs (12 scores) for the staged study, as fast_ensemble_main renders it.

    Members are loaded one at a time with weights_only=True and built as fast_infer2.load_model builds them."""
    import pandas as pd
    import torch
    paths = check_installed()
    if len(paths) != N_MEMBERS:
        raise ReadError("not_installed", f"expected {N_MEMBERS} checkpoints, found {len(paths)}")
    D2, FI, KneeNet = import_model_code()
    test_dir = str(Path(data_dir) / "test_series")
    ser = pd.read_csv(Path(data_dir) / "test_series.csv")
    ser["slot"] = (ser["Anatomical_Plane"].astype(str).str[:3] + "-" + ser["Fluid_Sensitive"].astype(int).astype(str)
                   + ser["Fat_Suppression"].astype(int).astype(str))
    grp = ser[ser["StudyInstanceUID"].astype(str) == str(study)]
    side = side_override or D2.study_side_v2(test_dir, study, grp)
    probs, cfg0, x, mt, m = [], None, None, None, None
    t0 = time.perf_counter()
    for i, p in enumerate(paths):
        check_checkpoint(p)
        ck = torch.load(p, map_location="cpu", weights_only=True)
        if ck.get("xcf") or ck.get("windows"):
            raise ReadError("bad_weights", f"{p.name}: unexpected checkpoint type")
        cfg = tuple(ck.get(k) for k in ("size", "k", "preproc", "cache_px", "backbone", "n_targets", "n_slots",
                                        "slice_pos", "target_query", "pool", "spatial"))
        if cfg0 is None:
            cfg0 = cfg
            size, k, preproc, cache_px = int(cfg[0]), int(cfg[1]), cfg[2], int(cfg[3])
            u8 = np.zeros((len(FI.SLOTS), k, 3, size, size), np.uint8)
            mask = np.zeros(len(FI.SLOTS), np.float32)
            for si, files in FI._slot_paths(test_dir, study, grp).items():
                r = FI.render_slot(files, cache_px, size, k, preproc, side_override=side)
                if r is not None:
                    u8[si], mask[si] = r[0], 1.0
            if not mask.any():
                raise ReadError("unreadable_pixels", "the series could not be decoded (compressed DICOM may need pylibjpeg)")
            x = torch.from_numpy(u8).unsqueeze(0).to(device).float() / 255.0
            mt = torch.from_numpy(mask).unsqueeze(0).to(device)
        elif cfg != cfg0:
            raise ReadError("bad_weights", f"{p.name}: architecture or render settings differ from the first member's")
        if m is None:   # building the network takes longer than a forward pass; the 8 members share one architecture
            m = KneeNet(ck["backbone"], ck["n_targets"], ck["n_slots"], pretrained=False, img_size=ck.get("size", 256),
                        k=ck.get("k", 6), slice_pos=ck.get("slice_pos", False), target_query=ck.get("target_query", False),
                        pool=ck.get("pool", "attn"), spatial=ck.get("spatial", False), in_chans=3).eval().to(device)
        m.load_state_dict(ck.pop("state_dict"), strict=True)
        with torch.no_grad():
            probs.append(torch.sigmoid(m(x, mt)[0].float()).cpu().numpy()[0, :12])
        del ck
        log(f"member {i + 1}/{len(paths)} done, {time.perf_counter() - t0:.1f} s")
    mean = np.mean(probs, axis=0)
    return dict(zip(FI.TARGETS, (float(v) for v in mean))), side


# ---------------------------------------------------------------- output

def band(score, cutoffs=CUTOFFS):
    if not isinstance(score, (int, float)) or not math.isfinite(score) or not 0.0 <= score <= 1.0:
        raise ValueError(f"score out of range: {score!r}")
    return "likely" if score >= cutoffs["likely"] else "possible" if score >= cutoffs["possible"] else "none"


def result(scores, seconds, device, input_info, extra_caveats=()):
    acl = round(scores["ACL"], 3)
    return {
        "region": "knee", "reader": READER, "seconds": round(seconds, 1), "device": device,
        "acl": {"score": acl, "band": band(acl), "cutoffs": dict(CUTOFFS)},
        "unvalidated": {KEYS[t]: round(v, 3) for t, v in scores.items() if t != "ACL"},
        "caveats": CAVEATS + list(extra_caveats),
        "input": input_info,
    }


def error(code, message):
    return {"error": {"code": code, "message": str(message)[:500]}}


class Args(argparse.ArgumentParser):
    def error(self, message):
        raise ReadError("usage", message)

    def print_help(self, file=None):
        super().print_help(file or sys.stderr)   # stdout carries the JSON answer only


def read(argv):
    t0 = time.perf_counter()
    ap = Args(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("volume", help=".npy, KneeMRI .pck, or a folder with one sagittal DICOM series")
    ap.add_argument("--side", choices=["left", "right"], help="which knee; needed for arrays that are not demo cases")
    ap.add_argument("--device", default="auto", choices=["auto", "cpu", "mps", "cuda"])
    a = ap.parse_args(argv)
    src = Path(a.volume)
    if not src.exists():
        raise ReadError("not_found", f"{src}: no such file or folder")
    caveats, info = [], {}
    with tempfile.TemporaryDirectory(prefix="knee-read-") as td:
        if src.is_dir():
            study, info = stage_dicom_folder(src, td)
            side = {"left": "L", "right": "R"}.get(a.side)
            info.update(kind="dicom", side_source="--side" if side else "DICOM headers")
            caveats.append("The series is assumed fat-suppressed and fluid-sensitive (the model's Sag-11 slot); this was not checked.")
            if info["ignored_series"]:
                caveats.append(f"{info['ignored_series']} other series in the folder were not read.")
        elif src.suffix.lower() in (".npy", ".pck"):
            vol = load_array(src)
            side, info["side_source"] = array_side(src, a.side)
            _, rescaled = to_uint16(vol)
            from pydicom.uid import generate_uid
            study = generate_uid()
            write_study(vol, study, side, td)
            info.update(kind=src.suffix.lower()[1:], slices=int(vol.shape[0]), pixel_mm=PIXEL_MM, slice_gap_mm=SLICE_GAP_MM,
                        pixel_mm_source="assumed (KneeMRI)")
            caveats.append(f"Pixel spacing assumed {PIXEL_MM} mm and slice gap {SLICE_GAP_MM} mm, as in KneeMRI; not read from the file.")
            caveats.append("Slices are assumed ordered as in KneeMRI; if the side or the order is wrong, medial and lateral scores may swap.")
            if rescaled:
                caveats.append("Intensities were rescaled to 12 bits before reading.")
        else:
            raise ReadError("unsupported_input", f"{src.name}: expected .npy, .pck or a DICOM folder")
        dev = pick_device(a.device)
        log(f"reading {src.name} on {dev}")
        scores, side_used = score_study(td, study, side, dev)
    info["side"] = {"R": "right", "L": "left"}.get(side_used)
    if info.get("side_source") == "KneeMRI kneeLR":
        # the dataset does not say which kneeLR value is the left knee: the flag only orders the slices, no side is claimed
        info["side"], info["knee_lr"] = None, 1 if side_used == "R" else 0
    elif side_used not in ("R", "L"):
        caveats.append("The side could not be told, so the knee was not mirrored; medial and lateral scores may be swapped.")
    return result(scores, time.perf_counter() - t0, dev, info, caveats)


def main(argv=None):
    # The answer goes to the real stdout at the end; anything the model code prints, even from C, lands on stderr.
    out_fd = os.dup(1)
    os.dup2(2, 1)
    try:
        with contextlib.redirect_stdout(sys.stderr):
            out, status = read(sys.argv[1:] if argv is None else argv), 0
    except ReadError as e:
        out, status = error(e.code, e.message), (2 if e.code == "usage" else 1)
    except Exception as e:  # the caller needs the error shape whatever went wrong
        out, status = error("internal", f"{type(e).__name__}: {e}"), 1
    sys.stdout.flush()
    os.dup2(out_fd, 1)
    os.close(out_fd)
    sys.stdout.write(json.dumps(out) + "\n")
    sys.stdout.flush()
    return status


if __name__ == "__main__":
    sys.exit(main())

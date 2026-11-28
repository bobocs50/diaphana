"""Free, fast checks of the knee reader: no network, no model weights (one optional test uses them when installed).

    mri/.venv/bin/python -m pytest -q mri/knee/test_read.py      or      mri/.venv/bin/python mri/knee/test_read.py
"""
import io
import json
import os
import pickle
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import read as R  # noqa: E402

SENTINEL = "knee_read_test_pwned"


class Evil:
    """Unpickling this would run code: the reader must refuse before that happens."""
    def __reduce__(self):
        return (os.mkdir, (os.path.join(tempfile.gettempdir(), SENTINEL),))


def run_cli(*args, env=None):
    p = subprocess.run([sys.executable, str(HERE / "read.py"), *map(str, args)], capture_output=True, text=True, timeout=600,
                       env={**os.environ, **(env or {})})
    return p.returncode, p.stdout, p.stderr


def small_volume(n=6, rows=40, cols=48, seed=0):
    return np.random.default_rng(seed).integers(0, 4096, (n, rows, cols)).astype(np.uint16)


class Loading(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.dir = Path(self.td.name)

    def tearDown(self):
        self.td.cleanup()

    def test_pck_with_a_numpy_array_loads(self):
        v = small_volume()
        p = self.dir / "ok.pck"
        p.write_bytes(pickle.dumps(v, protocol=2))   # KneeMRI files are protocol-2 numpy pickles
        np.testing.assert_array_equal(R.load_array(p), v)

    def test_malicious_pickle_is_refused_without_running(self):
        target = Path(tempfile.gettempdir()) / SENTINEL
        if target.exists():
            target.rmdir()
        p = self.dir / "evil.pck"
        p.write_bytes(pickle.dumps(Evil(), protocol=2))
        with self.assertRaises(R.ReadError) as cm:
            R.load_array(p)
        self.assertEqual(cm.exception.code, "unsafe_pickle")
        self.assertFalse(target.exists())

    def test_npy_with_objects_is_refused(self):
        p = self.dir / "obj.npy"
        np.save(p, np.array([{"a": 1}], dtype=object), allow_pickle=True)
        with self.assertRaises(R.ReadError) as cm:
            R.load_array(p)
        self.assertEqual(cm.exception.code, "bad_volume")

    def test_npy_volume_loads(self):
        v = small_volume()
        p = self.dir / "v.npy"
        np.save(p, v)
        np.testing.assert_array_equal(R.load_array(p), v)

    def test_wrong_shapes_are_refused(self):
        for bad in (np.zeros((40, 48)), np.zeros((2, 40, 48)), np.zeros((6, 8, 8)), np.array([[["x"]]])):
            with self.assertRaises(R.ReadError):
                R.check_volume(bad)

    def test_float_volume_is_rescaled_to_12_bits(self):
        u, rescaled = R.to_uint16(np.linspace(-1, 1, 6 * 40 * 48).reshape(6, 40, 48))
        self.assertTrue(rescaled)
        self.assertEqual((u.dtype, int(u.min()), int(u.max())), (np.uint16, 0, 4095))

    def test_array_without_side_needs_one(self):
        with self.assertRaises(R.ReadError) as cm:
            R.array_side(self.dir / "not-a-demo-case.npy", None)
        self.assertEqual(cm.exception.code, "side_unknown")
        self.assertEqual(R.array_side("x.npy", "left"), ("L", "--side"))
        self.assertEqual(R.array_side("x.npy", "right"), ("R", "--side"))


class DicomLayout(unittest.TestCase):
    """The layout the RSNA 2026 code reads: test.csv, test_series.csv, test_series/<study>/<series>/*.dcm."""

    def test_write_study(self):
        import pydicom
        v = small_volume()
        with tempfile.TemporaryDirectory() as td:
            sdir = R.write_study(v, "1.2.3", "R", td)
            self.assertEqual(sdir.parent, Path(td) / "test_series" / "1.2.3")
            self.assertEqual(Path(td, "test.csv").read_text().split(), ["StudyInstanceUID", "1.2.3"])
            rows = Path(td, "test_series.csv").read_text().splitlines()
            self.assertEqual(rows[0], "StudyInstanceUID,SeriesInstanceUID,Anatomical_Plane,Fluid_Sensitive,Fat_Suppression")
            self.assertEqual(rows[1], f"1.2.3,{sdir.name},Sagittal,1,1")   # the Sag-11 slot
            files = sorted(sdir.glob("*.dcm"))
            self.assertEqual(len(files), v.shape[0])
            xs = []
            for i, f in enumerate(files):
                ds = pydicom.dcmread(f)
                self.assertEqual([float(x) for x in ds.ImageOrientationPatient], [0, 1, 0, 0, 0, -1])
                self.assertEqual([float(x) for x in ds.PixelSpacing], [R.PIXEL_MM, R.PIXEL_MM])
                self.assertEqual(ds.Laterality, "R")
                self.assertEqual(ds.SeriesInstanceUID, sdir.name)
                np.testing.assert_array_equal(ds.pixel_array, v[i])
                xs.append(float(ds.ImagePositionPatient[0]))
            np.testing.assert_allclose(np.diff(xs), R.SLICE_GAP_MM)   # index runs toward the patient's left
            self.assertLess(np.mean(xs), 0)                            # a right knee sits at negative x

    def test_left_knee_sits_at_positive_x(self):
        import pydicom
        with tempfile.TemporaryDirectory() as td:
            sdir = R.write_study(small_volume(), "1.2.4", "L", td)
            ds = [pydicom.dcmread(f) for f in sorted(sdir.glob("*.dcm"))]
            self.assertEqual({d.Laterality for d in ds}, {"L"})
            self.assertGreater(np.mean([float(d.ImagePositionPatient[0]) for d in ds]), 0)

    def test_dicom_folder_is_staged_by_symlink(self):
        with tempfile.TemporaryDirectory() as src, tempfile.TemporaryDirectory() as td:
            sdir = R.write_study(small_volume(), "1.2.5", "R", src)
            for i, f in enumerate(sorted(sdir.glob("*.dcm"))):
                f.rename(f.with_name(f"IM{i}"))                       # scanners rarely write a .dcm suffix
            study, info = R.stage_dicom_folder(Path(src) / "test_series", td)
            self.assertEqual(study, "1.2.5")
            self.assertEqual(info["images"], 6)
            staged = list((Path(td) / "test_series" / study).glob("*/*.dcm"))
            self.assertEqual(len(staged), 6)
            self.assertTrue(all(p.is_symlink() for p in staged))
            self.assertTrue(Path(td, "test_series.csv").read_text().endswith(",Sagittal,1,1\n"))

    def test_two_sagittal_series_are_refused(self):
        with tempfile.TemporaryDirectory() as src, tempfile.TemporaryDirectory() as td:
            R.write_study(small_volume(), "1.2.6", "R", src)
            R.write_study(small_volume(seed=1), "1.2.6", "R", src)
            with self.assertRaises(R.ReadError) as cm:
                R.stage_dicom_folder(src, td)
            self.assertEqual(cm.exception.code, "several_series")


class Bands(unittest.TestCase):
    def test_cutoffs(self):
        self.assertEqual(R.CUTOFFS, {"possible": 0.5, "likely": 0.7})
        cases = {0.0: "none", 0.297: "none", 0.499: "none", 0.5: "possible", 0.56: "possible", 0.699: "possible",
                 0.7: "likely", 0.935: "likely", 1.0: "likely"}
        for s, b in cases.items():
            self.assertEqual(R.band(s), b, s)

    def test_bad_scores_raise(self):
        for s in (float("nan"), -0.1, 1.1, None, "0.5"):
            with self.assertRaises(ValueError):
                R.band(s)

    def test_result_shape(self):
        scores = {t: 0.1 for t in R.KEYS}
        scores["ACL"] = 0.69996   # rounds to 0.7: the band follows the number shown
        out = R.result(scores, 8.14, "mps", {"kind": "pck"})
        self.assertEqual(out["acl"], {"score": 0.7, "band": "likely", "cutoffs": {"possible": 0.5, "likely": 0.7}})
        self.assertEqual(set(out["unvalidated"]), set(R.KEYS.values()) - {"acl"})
        self.assertEqual(len(out["unvalidated"]), 11)
        self.assertEqual((out["region"], out["reader"], out["seconds"], out["device"]), ("knee", R.READER, 8.1, "mps"))
        self.assertTrue(all(isinstance(c, str) and len(c) < 240 for c in out["caveats"]))


class ErrorShape(unittest.TestCase):
    def assert_error(self, code, *args):
        status, out, _ = run_cli(*args)
        self.assertNotEqual(status, 0)
        lines = out.strip().splitlines()
        self.assertEqual(len(lines), 1, out)                    # one JSON object and nothing else on stdout
        doc = json.loads(lines[0])
        self.assertEqual(set(doc), {"error"})
        self.assertEqual(set(doc["error"]), {"code", "message"})
        self.assertEqual(doc["error"]["code"], code)
        return doc

    def test_missing_file(self):
        self.assert_error("not_found", "/nonexistent/knee.pck")

    def test_bad_arguments(self):
        self.assert_error("usage", "x.npy", "--side", "middle")

    def test_malicious_pickle(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "evil.pck"
            p.write_bytes(pickle.dumps(Evil(), protocol=2))
            self.assert_error("unsafe_pickle", p)

    def test_unsupported_input(self):
        with tempfile.NamedTemporaryFile(suffix=".png") as f:
            self.assert_error("unsupported_input", f.name)


def demo_rupture():
    try:
        cases = json.loads((R.DATA / "cases.json").read_text())
    except (OSError, ValueError):
        return None
    c = next((c for c in cases if c.get("label") == 2 and (R.DATA / c["file"]).is_file()), None)
    return R.DATA / c["file"] if c else None


def weights_installed():
    try:
        return all(R.local(p).is_file() for p in R.manifest())
    except OSError:
        return False


@unittest.skipUnless(weights_installed() and demo_rupture(), "needs sh mri/knee/setup.sh (weights and KneeMRI demo volumes)")
class RealModel(unittest.TestCase):
    def test_ruptured_demo_knee_is_likely(self):
        status, out, err = run_cli(demo_rupture())
        self.assertEqual(status, 0, err[-2000:])
        doc = json.loads(out)
        self.assertEqual(doc["acl"]["band"], "likely", doc)
        self.assertEqual(len(doc["unvalidated"]), 11)


if __name__ == "__main__":
    unittest.main(verbosity=2)

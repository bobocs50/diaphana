"""Free and fast: no network, no segmenter. mri/.venv/bin/python -m pytest mri/spine/test_read.py -q

The synthetic spine is boxes, not anatomy: six discs between vertebral bodies with the canal behind them, and one
disc (L2-L3, a level the model's level prior does not favour) bulging 6 mm into the canal. The reader must put
that level first from the geometry alone.
"""
import json, os, subprocess, sys

import numpy as np
import pytest
import SimpleITK as sitk

HERE = os.path.dirname(os.path.abspath(__file__))
READ = os.path.join(HERE, "read.py")
DATA = os.path.join(HERE, "..", "data", "spider")
TOP_TO_BOTTOM = ["T12-L1", "L1-L2", "L2-L3", "L3-L4", "L4-L5", "L5-S1"]
LEVEL_KEYS = {"level", "rank", "herniation", "flag", "bulging_or_herniation", "narrowing", "pfirrmann_ge4", "measurements"}
MEASUREMENT_KEYS = {"protrusion_mm", "protrusion_left_mm", "protrusion_right_mm", "protrusion_offset_mm", "protrusion_side",
                    "canal_depth_mm", "canal_ratio", "canal_area_ratio", "disc_height_mm", "disc_height_vs_neighbours",
                    "disc_back_to_front_height", "disc_depth_vs_vertebra", "disc_signal_vs_csf", "nucleus_signal_vs_csf"}
PROTRUDING = "L2-L3"


def synthetic(tmp_path, bulge_disc=204, bulge_mm=6):
    # arrays are (z, y, x) = (inferior->superior, anterior->posterior, right->left) at 1 x 1 x 3 mm, LPS identity
    Z, Y, X = 200, 110, 15
    mask = np.zeros((Z, Y, X), np.uint16)
    xs = np.arange(X)
    central = np.abs(xs - 7) * 3 <= 9
    mask[:, 68:85, central] = 100                                # canal, behind the bodies
    z = 10
    for n in range(1, 7):                                        # disc 200+n below vertebra n, upward from L5-S1
        mask[z:z + 9, 31:65, :] = 200 + n
        if n + 200 == bulge_disc:
            mask[z + 1:z + 8, 65:65 + bulge_mm, np.abs(xs - 7) * 3 <= 6] = 200 + n
        z += 9
        mask[z:min(z + 24, Z), 30:65, :] = n
        z += 24
    img = np.full(mask.shape, 50, np.int16)
    img[mask == 100] = 1000
    img[(mask >= 1) & (mask <= 9)] = 400
    img[mask > 200] = 600
    paths = []
    for name, arr in (("img.mha", img), ("mask.mha", mask)):
        im = sitk.GetImageFromArray(arr)
        im.SetSpacing((3.0, 1.0, 1.0))
        p = str(tmp_path / name)
        sitk.WriteImage(im, p)
        paths.append(p)
    return paths


def run(*args):
    p = subprocess.run([sys.executable, READ, *args], capture_output=True, text=True, timeout=60)
    return p.returncode, json.loads(p.stdout), p.stderr


def test_protruding_disc_ranks_first(tmp_path):
    img, mask = synthetic(tmp_path)
    code, out, err = run(img, "--mask", mask)
    assert code == 0, err
    assert set(out) == {"region", "reader", "mask_source", "seconds", "levels", "caveats"}
    assert out["region"] == "lumbar-spine" and out["reader"] == "spine-geometry-v1" and out["mask_source"] == "expert"
    assert isinstance(out["seconds"], float) and all(isinstance(c, str) and c for c in out["caveats"])
    levels = out["levels"]
    assert [l["level"] for l in levels] == TOP_TO_BOTTOM
    for l in levels:
        assert set(l) == LEVEL_KEYS
        assert set(l["measurements"]) == MEASUREMENT_KEYS
        assert isinstance(l["flag"], bool)
    assert sorted(l["rank"] for l in levels) == list(range(1, 7))
    by_rank = sorted(levels, key=lambda l: l["rank"])
    assert [l["herniation"] for l in by_rank] == sorted((l["herniation"] for l in levels), reverse=True)
    top = by_rank[0]
    assert top["level"] == PROTRUDING
    assert 5 <= top["measurements"]["protrusion_mm"] <= 7
    assert top["measurements"]["canal_ratio"] < 1
    assert all(abs(l["measurements"]["protrusion_mm"]) < 1.5 for l in levels if l["level"] != PROTRUDING)
    assert all(8 <= l["measurements"]["disc_height_mm"] <= 10 for l in levels)


def test_missing_file_gives_error_shape(tmp_path):
    code, out, _ = run(str(tmp_path / "nope.mha"), "--mask", str(tmp_path / "nope_mask.mha"))
    assert code != 0
    assert set(out) == {"error"} and out["error"]["code"] == "image_not_found" and out["error"]["message"]


def test_bad_arguments_and_mismatched_mask_give_error_shape(tmp_path):
    img, mask = synthetic(tmp_path)
    code, out, _ = run(img, "--mask", mask, "--mask-kind", "neither")
    assert code != 0 and out["error"]["code"] == "usage"
    other = sitk.GetImageFromArray(np.zeros((20, 20, 5), np.uint16))
    sitk.WriteImage(other, str(tmp_path / "small.mha"))
    code, out, _ = run(img, "--mask", str(tmp_path / "small.mha"))
    assert code != 0 and out["error"]["code"] == "mask_mismatch"


def test_no_mask_and_no_segmenter_gives_error(tmp_path, monkeypatch):
    sys.path.insert(0, HERE)
    import read, spineseg
    monkeypatch.setattr(spineseg, "WEIGHTS", str(tmp_path / "no-weights"))
    img, _ = synthetic(tmp_path)
    with pytest.raises(read.ReadError) as e:
        read.read(img)
    assert e.value.code == "segmenter_unavailable" and "setup.sh --segmenter" in str(e.value)


@pytest.mark.skipif(not (os.path.exists(os.path.join(DATA, "4_t2.mha")) and os.path.exists(os.path.join(DATA, "masks", "4_t2.mha"))),
                    reason="SPIDER patient 4 not fetched (mri/spine/setup.sh)")
def test_spider_patient_4_top_level_is_the_graded_herniation():
    # SPIDER's radiological_gradings.csv grades one herniation for patient 4, at IVD 3 = L3-L4
    code, out, err = run(os.path.join(DATA, "4_t2.mha"), "--mask", os.path.join(DATA, "masks", "4_t2.mha"))
    assert code == 0, err
    assert min(out["levels"], key=lambda l: l["rank"])["level"] == "L3-L4"

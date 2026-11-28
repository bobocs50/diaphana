"""Retrain model/spine_model.json. NEEDS THE FULL SPIDER DATASET, not the three demo scans setup.sh fetches.

usage: mri/.venv/bin/python mri/spine/train.py --images <dir> --masks <dir> --gradings radiological_gradings.csv
                                                [--features feats.csv] [--split model/split.json] [--out model/spine_model.json]

  --images    folder with <N>_t2.mha for every patient in split.json "cohort" (210 T2 series, about 1.1 GB; members
              images/<N>_t2.mha of images.zip at https://zenodo.org/records/10159290)
  --masks     folder with the matching <N>_t2.mha of masks.zip
  --gradings  radiological_gradings.csv from the same record
  --features  feature cache: read when it exists, written after extraction otherwise (extraction takes minutes)
Extra packages: requirements-train.txt (scikit-learn, pandas).

Same choices as the experiment: patient-level split in split.json (50 held-out patients never touched), variants
picked per target on 5-fold development CV, thresholds = Youden J on out-of-fold development scores.
"""
import argparse, csv, json, os, sys
from multiprocessing import Pool

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import spinefeat as sf

# The gradings CSV numbers these two patients' discs 0..6 while their masks run 201..207: the mapping is ambiguous
AMBIGUOUS = {107, 152}
GEO = ["prot_line_max", "prot_line_mid", "prot_up_max", "prot_low_max", "prot_area_max", "prot_area_sum",
       "prot_left", "prot_right", "prot_asym_abs", "canal_depth_disc_mid", "canal_depth_disc_min", "canal_ratio_mid",
       "canal_ratio_min", "canal_area_disc", "canal_area_ratio", "h_mid", "h_ant", "h_post", "h_post_ant", "h_mean",
       "ap_len", "up_ap", "up_height", "ap_ratio", "h_rel_body", "volume", "width", "angle_deg", "h_rel_nb",
       "vol_rel_nb", "h_max_nb_rel", "prot_line_max_pm", "prot_area_max_pm", "canal_ratio_min_pm"]
LEVEL = ["ivd", "is_l45", "is_l5s1"]
HAND = ["int_disc_med_csf", "int_disc_p90_csf", "int_nuc_csf", "int_disc_cv", "int_disc_marrow", "int_bright_frac",
        "int_nuc_csf_pm"]
# Picked on development CV: geometry alone is best for herniation, geometry + intensity for the rest. A frozen
# ImageNet CNN embedding moved CV AUC by 0.01 or less and would have tied the reader to torch weights.
CHOICE = {"herniation": ("A_geometry_LR", GEO + LEVEL), "hern_or_bulge": ("C_geo+intensity_LR", GEO + HAND + LEVEL),
          "narrowing": ("C_geo+intensity_LR", GEO + HAND + LEVEL), "pfirrmann_ge4": ("C_geo+intensity_LR", GEO + HAND + LEVEL)}


def _one(job):
    p, images, masks = job
    img, sp = sf.load(os.path.join(images, f"{p}_t2.mha"))
    m, _ = sf.load(os.path.join(masks, f"{p}_t2.mha"), is_mask=True)
    feats = sf.add_relative(sf.extract(img, m, sp))
    for f in feats:
        f["patient"] = p
    return feats


def extract_table(patients, images, masks, out_csv):
    with Pool(max(1, min(6, os.cpu_count() or 1))) as pool:
        rows = [f for r in pool.map(_one, [(p, images, masks) for p in patients]) for f in r]
    keys = list(dict.fromkeys(k for f in rows for k in f))
    with open(out_csv, "w", newline="") as fh:
        w = csv.DictWriter(fh, keys)
        w.writeheader()
        w.writerows(rows)
    return out_csv


def make_model():
    from sklearn.compose import ColumnTransformer
    from sklearn.impute import SimpleImputer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import StandardScaler
    return lambda cols: Pipeline([
        ("pre", ColumnTransformer([("plain", Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())]), cols)])),
        ("clf", LogisticRegression(C=0.1, class_weight="balanced", max_iter=5000))])


def youden(y, s):
    from sklearn.metrics import roc_curve
    fpr, tpr, thr = roc_curve(y, s)
    return float(thr[np.argmax(tpr - fpr)])


def patient_youden(d, s, y):
    """Threshold on each patient's highest disc score: any graded level vs none. This is the reader's flag."""
    g = d.assign(s=s).groupby("patient").agg(m=("s", "max"), pos=(y, "max"))
    return youden(g.pos.values, g.m.values)


def top1(d, s, y="herniation"):
    """Patients with exactly one herniated disc: is it the highest-scoring one?"""
    d = d.assign(s=s)
    one = d.groupby("patient")[y].transform("sum") == 1
    hits = [int(g.sort_values("s", ascending=False)[y].iloc[0] == 1) for _, g in d[one].groupby("patient")]
    return f"{sum(hits)}/{len(hits)}"


def main():
    import pandas as pd
    from sklearn.metrics import roc_auc_score
    ap = argparse.ArgumentParser()
    ap.add_argument("--images"); ap.add_argument("--masks"); ap.add_argument("--gradings", required=True)
    ap.add_argument("--features", default=os.path.join(HERE, "..", "data", "spider", "train_feats.csv"))
    ap.add_argument("--split", default=os.path.join(HERE, "model", "split.json"))
    ap.add_argument("--out", default=os.path.join(HERE, "model", "spine_model.json"))
    a = ap.parse_args()
    split = json.load(open(a.split))
    if not os.path.exists(a.features):
        if not (a.images and a.masks):
            sys.exit(f"{a.features} does not exist: pass --images and --masks to extract features")
        print("extracting features from", len(split["cohort"]), "patients", file=sys.stderr)
        extract_table(split["cohort"], a.images, a.masks, a.features)
    f = pd.read_csv(a.features)
    g = pd.read_csv(a.gradings).rename(columns={"Patient": "patient", "IVD label": "ivd"})
    df = f.merge(g, on=["patient", "ivd"], how="inner")
    df = df[~df.patient.isin(AMBIGUOUS)].reset_index(drop=True)
    df["herniation"] = df["Disc herniation"].astype(int)
    df["hern_or_bulge"] = ((df["Disc herniation"] + df["Disc bulging"]) > 0).astype(int)
    df["narrowing"] = df["Disc narrowing"].astype(int)
    df["pfirrmann_ge4"] = (df["Pfirrman grade"] >= 4).astype(int)
    df["is_l45"] = (df.ivd == 2).astype(int); df["is_l5s1"] = (df.ivd == 1).astype(int)
    df["prot_asym_abs"] = df["prot_asym"].abs()
    held_p = set(split["heldout"])
    fmap = {int(k): v for k, v in split["cv_folds"].items()}
    dev = df[~df.patient.isin(held_p)].copy(); dev["fold"] = dev.patient.map(fmap)
    held = df[df.patient.isin(held_p)].copy()
    folds = dev["fold"].values
    model = make_model()
    out = {"reader": "spine-geometry-v1",
           "about": "Class-balanced logistic regression per target (C=0.1), median imputation then standardisation, "
                    "fitted with scikit-learn on the SPIDER development patients. Score = 1/(1+exp(-(sum(coef*(x-mean)/sd)"
                    "+intercept))), x missing -> impute_median. Scores rank discs; they are not calibrated probabilities.",
           "data": "SPIDER (CC BY 4.0) https://zenodo.org/records/10159290",
           "label_convention": "SPIDER: discs 200+n below vertebra n, 201=L5-S1, canal 100",
           "thresholds": "threshold_disc = Youden J on development out-of-fold disc scores; threshold_patient = Youden J "
                         "on each development patient's highest disc score (the conservative flag)",
           "targets": {}}
    for y, (variant, cols) in CHOICE.items():
        s = np.zeros(len(dev))
        for k in sorted(set(folds)):
            m = model(cols).fit(dev[cols][folds != k], dev[y][folds != k])
            s[folds == k] = m.predict_proba(dev[cols][folds == k])[:, 1]
        m = model(cols).fit(dev[cols], dev[y])
        pipe = m.named_steps["pre"].named_transformers_["plain"]
        imp, sc, clf = pipe.named_steps["imp"], pipe.named_steps["sc"], m.named_steps["clf"]
        if len(imp.statistics_) != len(cols):
            sys.exit(f"{y}: a feature column is empty in the development set; the JSON export would misalign")
        out["targets"][y] = {"variant": variant, "columns": cols, "impute_median": imp.statistics_.tolist(),
                             "scale_mean": sc.mean_.tolist(), "scale_sd": sc.scale_.tolist(), "coef": clf.coef_[0].tolist(),
                             "intercept": float(clf.intercept_[0]), "threshold_disc": youden(dev[y], s),
                             "threshold_patient": patient_youden(dev, s, y)}
        sh = m.predict_proba(held[cols])[:, 1]
        line = f"{y:14s} {variant:20s} dev CV AUC {roc_auc_score(dev[y], s):.3f}  held-out AUC {roc_auc_score(held[y], sh):.3f}"
        if y == "herniation":
            line += f"  top-1 (one-level patients) CV {top1(dev, s)} held-out {top1(held, sh)}"
        print(line, file=sys.stderr)
    out["trained_on_patients"] = sorted(int(p) for p in dev.patient.unique())
    out["heldout_patients_not_used"] = split["heldout"]
    json.dump(out, open(a.out, "w"), indent=1)
    print("wrote", a.out, "from", len(out["trained_on_patients"]), "development patients", file=sys.stderr)


if __name__ == "__main__":
    main()

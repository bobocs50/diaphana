"""Scores discs with model/spine_model.json.

The experiment saved scikit-learn pipelines with joblib. Loading a pickle runs code and ties the reader to one
scikit-learn version, so the four fitted logistic regressions were re-saved as their numbers (imputation medians,
scaling, coefficients, thresholds). Scoring them here reproduced scikit-learn's predict_proba to within 5e-16 on
all 1,454 discs of the experiment's feature table.
"""
import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(HERE, "model", "spine_model.json")


def load(path=MODEL_PATH):
    with open(path) as f:
        m = json.load(f)
    for name, t in m["targets"].items():
        n = len(t["columns"])
        if not all(len(t[k]) == n for k in ("impute_median", "scale_mean", "scale_sd", "coef")):
            raise ValueError(f"model target {name} is inconsistent")
    return m


def score(target, row):
    """row: feature name -> value (absent or non-finite counts as missing, as the training imputer did)."""
    z = target["intercept"]
    for c, med, mu, sd, w in zip(target["columns"], target["impute_median"], target["scale_mean"],
                                 target["scale_sd"], target["coef"]):
        v = row.get(c)
        v = float(v) if v is not None and math.isfinite(float(v)) else med
        z += w * (v - mu) / sd
    # split by sign so an extreme measurement cannot overflow exp()
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-z))
    e = math.exp(z)
    return e / (1.0 + e)

"""Per-disc geometry (from the mask) and intensity features from a sagittal lumbar T2 + a SPIDER-style mask.

Copied from the experiment that trained model/spine_model.json; the arithmetic is unchanged because the model's
coefficients only mean something for features computed exactly this way. Only the aligned-crop output was
removed: it fed a CNN variant the saved model does not use.

Mask convention (SPIDER): vertebrae 1..N counted upward (1 = lowest labelled, L5 in a normal spine; the sacrum is
not labelled), discs 200+n sit directly BELOW vertebra n (201 = L5-S1), 100 = spinal canal.
Frame per disc: u = disc long axis pointing posterior, h = perpendicular pointing down (toward the lower vertebra).
x index runs right -> left after DICOMOrient('LPS'); so positive lateral offsets are the patient's left.
"""
import numpy as np
import SimpleITK as sitk
from scipy import ndimage as ndi

LEVELS = {1: "L5-S1", 2: "L4-L5", 3: "L3-L4", 4: "L2-L3", 5: "L1-L2", 6: "T12-L1", 7: "T11-T12", 8: "T10-T11", 9: "T9-T10"}
# Protrusion is only looked for this far either side of the canal centre, so a far-lateral herniation is not seen
CANAL_WINDOW_MM = 12


def load(path, is_mask=False):
    img = sitk.DICOMOrient(sitk.ReadImage(str(path)), "LPS")
    arr = sitk.GetArrayFromImage(img)[::-1]          # (z, y, x) with row 0 = most superior
    sx, sy, sz = img.GetSpacing()
    if not is_mask:
        # most SPIDER T2 series carry a -1000 offset (background = -1000), others start at 0: put background at 0
        arr = arr.astype(np.float32) - float(arr.min())
    return np.ascontiguousarray(arr), (sz, sy, sx)    # spacing in (row, col, slice) order


def _canal_front_back(Uc, Hc, hbins):
    """Front (min u) and back (max u) of the canal per 1 mm height bin; NaN where the canal is absent."""
    idx = np.floor(Hc).astype(int)
    front = np.full(len(hbins), np.nan); back = np.full(len(hbins), np.nan)
    if len(idx):
        o = hbins[0]
        k = idx - o
        ok = (k >= 0) & (k < len(hbins))
        k, u = k[ok], Uc[ok]
        if len(k):
            f = np.full(len(hbins), np.inf); b = np.full(len(hbins), -np.inf)
            np.minimum.at(f, k, u); np.maximum.at(b, k, u)
            front = np.where(np.isfinite(f), f, np.nan); back = np.where(np.isfinite(b), b, np.nan)
    return front, back


def _body_mask(Uv, Hv, front, hbins, fallback_u):
    """Vertebral body = vertebra pixels anterior to the canal front at their height (drops the posterior elements)."""
    k = np.clip(np.floor(Hv).astype(int) - hbins[0], 0, len(hbins) - 1)
    f = front[k]
    f = np.where(np.isnan(f), fallback_u, f)
    return Uv < f


def extract(img, mask, sp):
    """img, mask: (rows, cols, slices) head-up arrays; sp = (row mm, col mm, slice mm).
    Returns a list of per-disc feature dicts, lowest disc first."""
    sz, sy, sx = sp
    labs = set(int(v) for v in np.unique(mask))
    discs = sorted(l - 200 for l in labs if 200 < l < 300)
    out = []
    canal_all = mask == 100
    # CSF reference: median canal signal (upper percentiles hit the 4096 clip in many SPIDER series)
    csf_ref = float(np.percentile(img[canal_all], 50)) if canal_all.any() else float(np.percentile(img, 99))
    for n in discs:
        D = mask == 200 + n
        r, c, x = np.nonzero(D)
        if len(r) < 20:
            continue
        # canal centre slice near this disc
        rlo, rhi = r.min() - int(15 / sz), r.max() + int(15 / sz)
        cr, cc, cx = np.nonzero(canal_all[max(rlo, 0):rhi + 1])
        xc = float(np.mean(cx)) if len(cx) else float(np.mean(x))
        central = np.abs(x - xc) * sx <= 6
        if central.sum() < 10:
            central = np.ones_like(x, bool)
        S = r[central] * sz; A = c[central] * sy
        s0, a0 = S.mean(), A.mean()
        cov = np.cov(np.stack([S - s0, A - a0]))
        w, V = np.linalg.eigh(cov)
        us, ua = V[:, 1]
        if ua < 0: us, ua = -us, -ua
        vs, va = ua, -us
        f = {"ivd": n, "level": LEVELS.get(n, f"IVD{n}"), "xc_slice": xc}
        per = []
        xs = np.arange(max(x.min(), 0), x.max() + 1)
        rows_lo = max(int((s0 - 45) / sz), 0); rows_hi = min(int((s0 + 45) / sz) + 1, mask.shape[0])
        sub = mask[rows_lo:rows_hi]
        gr, gc = np.mgrid[rows_lo:rows_hi, 0:mask.shape[1]]
        GS = gr * sz - s0; GA = gc * sy - a0
        GU = GS * us + GA * ua; GH = GS * vs + GA * va
        hb = np.arange(-45, 46)
        for xi in xs:
            m = sub[:, :, xi]
            d = m == 200 + n
            if d.sum() < 5: continue
            Ud, Hd = GU[d], GH[d]
            cn = m == 100
            front, back = _canal_front_back(GU[cn], GH[cn], hb)
            rec = {"x": xi, "off": (xi - xc) * sx, "disc_post": Ud.max(), "disc_ant": Ud.min(),
                   "disc_area": d.sum() * sz * sy, "has_canal": bool(np.isfinite(front).sum() > 5)}
            band = (hb >= np.floor(Hd.min())) & (hb <= np.ceil(Hd.max()))
            dep = back - front
            rec["canal_depth_disc_min"] = np.nanmin(dep[band]) if np.isfinite(dep[band]).any() else np.nan
            rec["canal_depth_disc_mid"] = dep[45] if np.isfinite(dep[45]) else np.nan
            rec["canal_front_disc"] = np.nanmax(front[band]) if np.isfinite(front[band]).any() else np.nan
            for name, lab, sel in (("up", n, lambda H: H >= Hd.min() - 6), ("low", n - 1, lambda H: H <= Hd.max() + 6)):
                v = m == lab if lab >= 1 else np.zeros_like(d)
                rec[name + "_corner"] = None
                rec[name + "_mid_h"] = np.nan
                if v.sum() < 5 or not rec["has_canal"]:
                    continue
                Uv, Hv = GU[v], GH[v]
                body = _body_mask(Uv, Hv, front, hb, Ud.max() + 3)
                Uv, Hv = Uv[body], Hv[body]
                if len(Uv) < 5: continue
                rec[name + "_mid_h"] = float(np.median(Hv))
                bandv = sel(Hv)
                if bandv.sum() < 3: continue
                Ub, Hb = Uv[bandv], Hv[bandv]
                i = np.argmax(Ub + 1e-3 * (Hb if name == "up" else -Hb))
                rec[name + "_corner"] = (float(Ub[i]), float(Hb[i]))
                # depth of the body along u at the endplate band, for disc/endplate AP ratio
                rec[name + "_ap"] = float(Ub.max() - Ub.min())
                rec[name + "_height"] = float(Hv.max() - Hv.min())
            cu, cl = rec["up_corner"], rec["low_corner"]
            rec["p_up"] = rec["disc_post"] - cu[0] if cu else np.nan
            rec["p_low"] = rec["disc_post"] - cl[0] if cl else np.nan
            if cu and cl:
                # protrusion = disc reaching behind the line joining the posterior corners of the bodies above and below
                wu, wh = cl[0] - cu[0], cl[1] - cu[1]
                L = np.hypot(wu, wh)
                dist = (wh * (Ud - cu[0]) - wu * (Hd - cu[1])) / L
                rec["p_line"] = float(dist.max())
                rec["p_line_area"] = float((dist > 0.5).sum() * sz * sy)
            elif cu:
                rec["p_line"] = rec["p_up"]; rec["p_line_area"] = float(((Ud - cu[0]) > 0.5).sum() * sz * sy)
            else:
                rec["p_line"] = np.nan; rec["p_line_area"] = np.nan
            for name in ("up", "low"):
                hm = rec[name + "_mid_h"]
                if np.isfinite(hm):
                    k = int(np.floor(hm)) + 45
                    rec["canal_depth_" + name] = dep[k] if 0 <= k < len(dep) and np.isfinite(dep[k]) else np.nan
                else:
                    rec["canal_depth_" + name] = np.nan
            L_ap = Ud.max() - Ud.min()
            q = L_ap / 4
            ant = Ud < Ud.min() + q; post = Ud > Ud.max() - q; mid = np.abs(Ud - (Ud.max() + Ud.min()) / 2) < q / 2
            rec["h_ant"] = Hd[ant].max() - Hd[ant].min() if ant.sum() > 2 else np.nan
            rec["h_post"] = Hd[post].max() - Hd[post].min() if post.sum() > 2 else np.nan
            rec["h_mid"] = Hd[mid].max() - Hd[mid].min() if mid.sum() > 2 else np.nan
            rec["ap_len"] = L_ap
            per.append(rec)
        if not per:
            continue
        keys = {k for p in per for k in p if k not in ("up_corner", "low_corner")}
        keys |= {"up_ap", "up_height", "low_ap", "low_height"}
        P = {k: np.array([p.get(k, np.nan) if p.get(k) is not None else np.nan for p in per], float) for k in keys}
        off = P["off"]
        cen = np.abs(off) <= 4.5                  # roughly the central sagittal slice(s)
        if not cen.any(): cen = np.abs(off) == np.abs(off).min()
        canal_sl = np.abs(off) <= CANAL_WINDOW_MM
        def mx(k, sel):
            v = P[k][sel]; return float(np.nanmax(v)) if np.isfinite(v).any() else np.nan
        def md(k, sel):
            v = P[k][sel]; return float(np.nanmean(v)) if np.isfinite(v).any() else np.nan
        f["prot_line_max"] = mx("p_line", canal_sl)
        f["prot_line_mid"] = md("p_line", cen)
        f["prot_up_max"] = mx("p_up", canal_sl)
        f["prot_low_max"] = mx("p_low", canal_sl)
        f["prot_area_max"] = mx("p_line_area", canal_sl)
        f["prot_area_sum"] = float(np.nansum(P["p_line_area"][canal_sl]) * sx)
        v = P["p_line"].copy(); v[~canal_sl] = np.nan
        if np.isfinite(v).any():
            i = int(np.nanargmax(v)); f["prot_off_mm"] = float(off[i])
        else:
            f["prot_off_mm"] = np.nan
        left = canal_sl & (off > 2); right = canal_sl & (off < -2)
        f["prot_left"] = mx("p_line", left); f["prot_right"] = mx("p_line", right)
        f["prot_asym"] = (f["prot_left"] - f["prot_right"]) if np.isfinite(f["prot_left"]) and np.isfinite(f["prot_right"]) else 0.0
        f["canal_depth_disc_mid"] = md("canal_depth_disc_mid", cen)
        f["canal_depth_disc_min"] = md("canal_depth_disc_min", cen)
        cu_ = md("canal_depth_up", cen); cl_ = md("canal_depth_low", cen)
        ref = np.nanmean([cu_, cl_]) if np.isfinite([cu_, cl_]).any() else np.nan
        f["canal_depth_ref"] = ref
        f["canal_ratio_mid"] = f["canal_depth_disc_mid"] / ref if ref and np.isfinite(ref) else np.nan
        f["canal_ratio_min"] = f["canal_depth_disc_min"] / ref if ref and np.isfinite(ref) else np.nan
        # canal "axial area" proxy: sum of AP depth over sagittal slices
        def area(k):
            v = P[k][canal_sl]; return float(np.nansum(v) * sx) if np.isfinite(v).any() else np.nan
        a_d = area("canal_depth_disc_mid"); a_u = area("canal_depth_up"); a_l = area("canal_depth_low")
        refa = np.nanmean([a_u, a_l]) if np.isfinite([a_u, a_l]).any() else np.nan
        f["canal_area_disc"] = a_d; f["canal_area_ratio"] = a_d / refa if refa and np.isfinite(refa) and refa > 0 else np.nan
        f["h_mid"] = md("h_mid", cen); f["h_ant"] = md("h_ant", cen); f["h_post"] = md("h_post", cen)
        f["h_post_ant"] = f["h_post"] / f["h_ant"] if f["h_ant"] else np.nan
        f["h_mean"] = float(np.nanmean(P["disc_area"][cen] / P["ap_len"][cen]))
        f["ap_len"] = md("ap_len", cen)
        f["up_ap"] = md("up_ap", cen); f["up_height"] = md("up_height", cen)
        f["ap_ratio"] = f["ap_len"] / f["up_ap"] if f["up_ap"] else np.nan
        f["h_rel_body"] = f["h_mean"] / f["up_height"] if f["up_height"] else np.nan
        f["volume"] = float(len(r) * sz * sy * sx)
        f["width"] = float((x.max() - x.min() + 1) * sx)
        f["angle_deg"] = float(np.degrees(np.arctan2(us, ua)))
        sel_slices = [xi for xi in range(D.shape[2]) if abs(xi - xc) * sx <= 4.5] or [int(round(xc))]
        dvals = []; nuc = []
        er = ndi.binary_erosion
        for xi in sel_slices:
            d2 = er(D[:, :, xi], iterations=1)
            if d2.sum() < 3: d2 = D[:, :, xi]
            dvals.append(img[:, :, xi][d2])
            rr, ccx = np.nonzero(d2)
            if len(rr):
                Uu = (rr * sz - s0) * us + (ccx * sy - a0) * ua
                cmid = np.abs(Uu - np.median(Uu)) < 0.2 * (Uu.max() - Uu.min() + 1e-6)
                nuc.append(img[:, :, xi][d2][cmid])
        dv = np.concatenate(dvals).astype(float) if dvals else np.array([np.nan])
        nv = np.concatenate(nuc).astype(float) if nuc else dv
        # local CSF reference so signal ratios survive scanner-to-scanner gain differences
        cl = canal_all[max(rlo, 0):rhi + 1][:, :, sel_slices]
        cvals = img[max(rlo, 0):rhi + 1][:, :, sel_slices][cl].astype(float)
        csf_loc = float(np.percentile(cvals, 50)) if len(cvals) > 10 else csf_ref
        up = mask[:, :, sel_slices] == n
        mv = img[:, :, sel_slices][up].astype(float)
        marrow = float(np.median(mv)) if len(mv) > 10 else np.nan
        f["int_disc_med_csf"] = float(np.median(dv) / csf_loc)
        f["int_disc_p90_csf"] = float(np.percentile(dv, 90) / csf_loc)
        f["int_nuc_csf"] = float(np.mean(nv) / csf_loc)
        f["int_disc_cv"] = float(np.std(dv) / (np.mean(dv) + 1e-6))
        f["int_disc_marrow"] = float(np.median(dv) / marrow) if marrow else np.nan
        f["int_bright_frac"] = float((dv > 0.5 * csf_loc).mean())
        f["csf_loc"] = csf_loc; f["csf_ref"] = csf_ref
        out.append(f)
    return out


def add_relative(feats):
    """Within-patient context: each disc versus the patient's other discs (neighbour height, median protrusion)."""
    by = {f["ivd"]: f for f in feats}
    for f in feats:
        nb = [by[k] for k in (f["ivd"] - 1, f["ivd"] + 1) if k in by]
        hn = [g["h_mean"] for g in nb if np.isfinite(g["h_mean"])]
        vn = [g["volume"] for g in nb]
        f["h_rel_nb"] = f["h_mean"] / np.mean(hn) if hn else np.nan
        f["vol_rel_nb"] = f["volume"] / np.mean(vn) if vn else np.nan
        f["h_max_nb_rel"] = f["h_mean"] / max(hn) if hn else np.nan
    for k in ("prot_line_max", "prot_area_max", "canal_ratio_min", "int_nuc_csf"):
        vals = np.array([g[k] for g in feats], float)
        med = np.nanmedian(vals) if np.isfinite(vals).any() else np.nan
        for g in feats:
            g[k + "_pm"] = g[k] - med
    return feats


def model_inputs(feats):
    """The few derived columns the training table added on top of extract + add_relative."""
    for f in feats:
        f["is_l45"] = int(f["ivd"] == 2)
        f["is_l5s1"] = int(f["ivd"] == 1)
        f["prot_asym_abs"] = abs(f["prot_asym"])
    return feats

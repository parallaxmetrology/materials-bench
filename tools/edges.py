"""How crisp are a sheet's edges? The width of its strong edges, in pixels, whatever the sheet depicts.

  python3 tools/edges.py <image or look dir> [...] [--json out.json]

Each image is read as character.py reads it: 600 px on its long side, in CIELAB lightness, with a 4% border trimmed.
Strong edges are the top 3% of gradient magnitude (Sobel on a 0.7 px Gaussian), thinned to local maxima across the
edge. At up to 3,000 of them (evenly sampled) the lightness is read along the gradient direction, 10 px each way;
the edge's width is the distance between where that profile crosses 10% and 90% of the way from its dark side to its
light side. Reported: the median width, and the share of edges narrower than 2 px ("crisp"). A brushed edge on dry
paper is narrow; a wash bled into wet paper is wide.

A directory stands for every *.look.png in it (a corpus's book); its sheets are pooled and also listed one by one.
"""
import argparse, glob, json, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skimage.color import rgb2lab

LONG = 600


def lightness(path):
    im = Image.open(path).convert("RGB")
    s = LONG / max(im.size)
    im = im.resize((max(8, round(im.width * s)), max(8, round(im.height * s))), Image.LANCZOS)
    L = rgb2lab(np.asarray(im) / 255.0)[..., 0]
    m = max(4, int(0.04 * min(L.shape)))
    return L[m:-m, m:-m]


def widths(L, n=3000, seed=0):
    g = ndi.gaussian_filter(L, 0.7)
    gx, gy = ndi.sobel(g, 1), ndi.sobel(g, 0)
    mag = np.hypot(gx, gy)
    thr = np.percentile(mag, 97)
    # thin: keep a pixel only if it is the largest along its gradient direction (one pixel each way)
    H, W = L.shape
    yy, xx = np.nonzero(mag > thr)
    keep = (yy > 11) & (yy < H - 12) & (xx > 11) & (xx < W - 12)
    yy, xx = yy[keep], xx[keep]
    ux, uy = gx[yy, xx] / (mag[yy, xx] + 1e-9), gy[yy, xx] / (mag[yy, xx] + 1e-9)
    ahead = ndi.map_coordinates(mag, [yy + uy, xx + ux], order=1)
    behind = ndi.map_coordinates(mag, [yy - uy, xx - ux], order=1)
    peak = (mag[yy, xx] >= ahead) & (mag[yy, xx] >= behind)
    yy, xx, ux, uy = yy[peak], xx[peak], ux[peak], uy[peak]
    if len(yy) > n:
        idx = np.random.default_rng(seed).choice(len(yy), n, replace=False)
        yy, xx, ux, uy = yy[idx], xx[idx], ux[idx], uy[idx]
    t = np.arange(-10, 10.01, 0.25)
    prof = ndi.map_coordinates(L, [yy[:, None] + uy[:, None] * t, xx[:, None] + ux[:, None] * t], order=1)  # dark -> light
    out = []
    for p in prof:
        lo, hi = p.min(), p.max()
        if hi - lo < 5:  # too faint to call an edge
            continue
        q = (p - lo) / (hi - lo)
        c = len(t) // 2
        # walk out from the centre to the 10% and 90% crossings
        a = c
        while a > 0 and q[a] > 0.1: a -= 1
        b = c
        while b < len(t) - 1 and q[b] < 0.9: b += 1
        out.append(t[b] - t[a])
    return np.array(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("paths", nargs="+")
    ap.add_argument("--json", default="")
    a = ap.parse_args()
    res = {}
    for p in a.paths:
        files = sorted(glob.glob(os.path.join(p, "*.look.png"))) if os.path.isdir(p) else [p]
        allw, each = [], {}
        for f in files:
            w = widths(lightness(f))
            allw.append(w)
            each[os.path.basename(f)] = {"median_px": round(float(np.median(w)), 2), "crisp_share": round(float((w < 2).mean()), 3), "edges": int(len(w))}
        w = np.concatenate(allw)
        res[p] = {"median_px": round(float(np.median(w)), 2), "crisp_share": round(float((w < 2).mean()), 3), "edges": int(len(w))}
        if len(files) > 1:
            meds = [v["median_px"] for v in each.values()]
            res[p]["sheet_medians"] = {"min": min(meds), "median": round(float(np.median(meds)), 2), "max": max(meds)}
            res[p]["sheets"] = each
        print(f"{p:60s} median width {res[p]['median_px']:5.2f} px   crisp (<2 px) {100 * res[p]['crisp_share']:5.1f}%" + (f"   sheets {res[p]['sheet_medians']['min']}-{res[p]['sheet_medians']['max']}" if len(files) > 1 else ""))
    if a.json:
        json.dump(res, open(a.json, "w"), indent=1)


if __name__ == "__main__":
    main()

"""Character: how far a sheet's marks are from a corpus's marks, whatever the sheet depicts.

  python3 tools/character.py <corpus look dir> <image> [<image> ...] [--crop x0,y0,x1,y1] [--loo]

Colour error and structure compare a sheet with the picture it was drawn from: they measure fidelity. This
compares the *marks* with the marks on the teaching corpus's own sheets, using statistics that do not depend on
what is drawn. Each image is read at 600 px on its long side, in CIELAB. Descriptors (all subject-free):

  band_1 .. band_8   share of lightness detail at each scale (difference-of-Gaussians energy at 1, 2, 4, 8 px,
                     normalised to sum 1): the width of the marks
  coherence_q50/q90  how line-like the texture is (structure-tensor coherence at 1.5 px, median and 90th pct)
  hatch              how parallel neighbouring marks are: orientation agreement within 12 px windows, weighted
                     by edge energy (1 = all marks in a window run the same way, as in hatching)
  edge_kurtosis      sharpness of the marks: kurtosis of gradient magnitude (crisp edges and flat fills: high)
  chroma_fine        broken colour: chroma detail below 3 px over chroma detail below 12 px
  value_spread       lightness range in use (5th to 95th percentile, over 100)

The distance of an image from the corpus is the mean absolute z-score of its descriptors against the corpus
sheets' spread (each descriptor scaled by the corpus's own standard deviation). --loo also prints each corpus
sheet's distance from the other sheets: what a genuine sheet scores, for comparison.
"""
import argparse, glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.stats import kurtosis
from skimage.color import rgb2lab

LONG = 600
NAMES = ["band_1", "band_2", "band_4", "band_8", "coherence_q50", "coherence_q90", "hatch", "edge_kurtosis", "chroma_fine", "value_spread"]


def load(path, crop=None):
    im = Image.open(path).convert("RGB")
    if crop:
        im = im.crop(crop)
    s = LONG / max(im.size)
    im = im.resize((max(8, round(im.width * s)), max(8, round(im.height * s))), Image.LANCZOS)
    return rgb2lab(np.asarray(im) / 255.0)


def describe(lab):
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    # trim a border: frames, mounts and sheet edges are not marks
    m = max(4, int(0.04 * min(L.shape)))
    L, a, b = L[m:-m, m:-m], a[m:-m, m:-m], b[m:-m, m:-m]
    g = [ndi.gaussian_filter(L, s) for s in (0.5, 1, 2, 4, 8)]
    bands = np.array([np.mean((g[k] - g[k + 1]) ** 2) for k in range(4)])
    bands = bands / bands.sum()
    gx, gy = ndi.sobel(ndi.gaussian_filter(L, 1), 1), ndi.sobel(ndi.gaussian_filter(L, 1), 0)
    jxx, jyy, jxy = (ndi.gaussian_filter(v, 1.5) for v in (gx * gx, gy * gy, gx * gy))
    en = np.sqrt((jxx - jyy) ** 2 + 4 * jxy ** 2)
    coh = en / (jxx + jyy + 1e-9)
    w = jxx + jyy
    strong = w > np.percentile(w, 50)
    # hatching: the doubled-angle orientation vectors, averaged over 12 px windows, weighted by edge energy
    th = 0.5 * np.arctan2(2 * jxy, jxx - jyy)
    c, s_ = np.cos(2 * th) * en, np.sin(2 * th) * en
    C, S, E = (ndi.uniform_filter(v, 12) for v in (c, s_, en))
    agree = np.hypot(C, S) / (E + 1e-9)
    hatch = float(np.sum(agree * E) / np.sum(E))
    gm = np.hypot(gx, gy)
    chroma = np.hypot(a, b)
    fine = np.mean((chroma - ndi.gaussian_filter(chroma, 3)) ** 2)
    coarse = np.mean((chroma - ndi.gaussian_filter(chroma, 12)) ** 2) + 1e-9
    return np.array([*bands, np.median(coh[strong]), np.percentile(coh[strong], 90), hatch,
                     float(kurtosis(gm.ravel())), fine / coarse, (np.percentile(L, 95) - np.percentile(L, 5)) / 100])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("corpus")
    ap.add_argument("images", nargs="*")
    ap.add_argument("--crop", default="")
    ap.add_argument("--loo", action="store_true")
    ap.add_argument("--json", default="")
    a = ap.parse_args()
    crop = tuple(int(v) for v in a.crop.split(",")) if a.crop else None
    files = sorted(glob.glob(os.path.join(a.corpus, "*.look.png")))
    X = np.array([describe(load(f)) for f in files])
    mu, sd = X.mean(0), X.std(0) + 1e-9
    dist = lambda v: float(np.mean(np.abs((v - mu) / sd)))
    out = {"corpus": a.corpus, "sheets": len(files), "mean": dict(zip(NAMES, mu.round(4).tolist())), "sd": dict(zip(NAMES, sd.round(4).tolist())), "images": {}}
    if a.loo:
        loo = []
        for k in range(len(files)):
            R = np.delete(X, k, 0)
            loo.append(float(np.mean(np.abs((X[k] - R.mean(0)) / (R.std(0) + 1e-9)))))
        out["leave_one_out"] = {"median": round(float(np.median(loo)), 3), "max": round(float(np.max(loo)), 3), "each": [round(v, 3) for v in loo]}
        print(f"corpus sheets, each against the others: median {np.median(loo):.2f}, max {np.max(loo):.2f}")
    for f in a.images:
        v = describe(load(f, crop))
        z = (v - mu) / sd
        out["images"][os.path.basename(f)] = {"distance": round(dist(v), 3), "z": dict(zip(NAMES, z.round(2).tolist()))}
        worst = sorted(zip(NAMES, z), key=lambda t: -abs(t[1]))[:3]
        print(f"{os.path.basename(f):42s} distance {dist(v):.2f}   furthest: " + ", ".join(f"{n} {t:+.1f}" for n, t in worst))
    if a.json:
        json.dump(out, open(a.json, "w"), indent=1)


if __name__ == "__main__":
    main()

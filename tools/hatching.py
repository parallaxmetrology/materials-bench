"""Measure how a corpus hatches, and write a hatching mark with those proportions into a copy of a hand.

  python3 tools/hatching.py measure <book dir>                       -> prints the statistics (and --json)
  python3 tools/hatching.py add <book dir> <hand.json> <out.json> "<name>"

Read at the hand's size (700 px long side, as books are), in lightness. A window is hatched where the marks in it
run parallel: the structure tensor's orientation agrees across a 16 px window (agreement > 0.6) and there is edge
energy (top third of the sheet). In each such window:
  angle    the marks' direction (the tensor's, at 1.5 px), folded to (-90, 90] degrees
  spacing  the distance between neighbouring lines: the first peak of the autocorrelation of lightness sampled
           across the marks (a 48 px profile through the window's centre)
  length   how far the parallel marks run: along their direction from the centre, until the window-level direction
           turns by more than 20 degrees, the marks stop agreeing (< 0.5), or the energy falls below a third
  width    a line's width: the autocorrelation's half-width at half its height
The corpus's hatching is the median of each over all hatched windows of all sheets (and the share of the sheet
that is hatched). `add` writes a hatching mark (mode "fixed", lines from the patch width) with those proportions
into a copy of the hand; its origin says it was measured from the corpus, not learned on a sheet.
"""
import argparse, glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skimage.color import rgb2lab


def windows(L):
    gx, gy = ndi.sobel(ndi.gaussian_filter(L, 1), 1), ndi.sobel(ndi.gaussian_filter(L, 1), 0)
    jxx, jyy, jxy = (ndi.gaussian_filter(v, 1.5) for v in (gx * gx, gy * gy, gx * gy))
    en = np.sqrt((jxx - jyy) ** 2 + 4 * jxy ** 2)
    th = 0.5 * np.arctan2(2 * jxy, jxx - jyy)            # direction of the gradient; marks run across it
    c, s = np.cos(2 * th) * en, np.sin(2 * th) * en
    C, S, E = (ndi.uniform_filter(v, 16) for v in (c, s, en))
    agree = np.hypot(C, S) / (E + 1e-9)
    mean_dir = 0.5 * np.arctan2(S, C)
    return en, th, agree, mean_dir, E


def measure_sheet(L):
    H, W = L.shape
    en, th, agree, mdir, E = windows(L)
    thr = np.percentile(E, 67)
    out = []
    for y in range(24, H - 24, 12):
        for x in range(24, W - 24, 12):
            if agree[y, x] < 0.6 or E[y, x] < thr:
                continue
            g = mdir[y, x]                                # gradient direction; marks run at g + 90
            ax, ay = -np.sin(g), np.cos(g)                # along the marks
            nx, ny = np.cos(g), np.sin(g)                 # across them
            t = np.arange(-24, 25)
            prof = ndi.map_coordinates(L, [y + t * ny, x + t * nx], order=1)
            prof = prof - prof.mean()
            if prof.std() < 1:
                continue
            ac = np.correlate(prof, prof, "full")[len(prof) - 1:]
            ac = ac / ac[0]
            peaks = [k for k in range(2, len(ac) - 1) if ac[k] > ac[k - 1] and ac[k] >= ac[k + 1] and ac[k] > 0.1]
            if not peaks:
                continue
            spacing = peaks[0]
            half = next((k for k in range(1, len(ac)) if ac[k] < 0.5), spacing)
            # length: walk along the marks both ways while the direction holds
            run = 0
            for sgn in (1, -1):
                for k in range(1, 120):
                    px, py = x + sgn * k * ax, y + sgn * k * ay
                    if not (0 <= px < W - 1 and 0 <= py < H - 1):
                        break
                    i, j = int(py), int(px)
                    # the run holds while the window-level direction stays within 20 degrees and the marks stay
                    # parallel (per-pixel directions are too noisy to follow on a pastel's grain)
                    d = np.angle(np.exp(2j * (mdir[i, j] - g))) / 2
                    if abs(d) > np.radians(20) or agree[i, j] < 0.5 or E[i, j] < E[y, x] / 3:
                        break
                    run += 1
            ang = np.degrees(g + np.pi / 2)
            ang = (ang + 90) % 180 - 90
            out.append((ang, spacing, run, 2 * half))
    return np.array(out) if out else np.zeros((0, 4)), (agree > 0.6) & (E > thr)


def measure(book):
    files = sorted(glob.glob(os.path.join(book, "*.look.png")))
    allw, share = [], []
    for f in files:
        L = rgb2lab(np.asarray(Image.open(f).convert("RGB")) / 255.0)[..., 0]
        w, mask = measure_sheet(L)
        if len(w):
            allw.append(w)
        share.append(float(mask.mean()))
    A = np.concatenate(allw)
    # the angle's mode (hatching has a dominant slant): histogram in 10-degree bins
    h, edges = np.histogram(A[:, 0], bins=18, range=(-90, 90))
    mode = float((edges[h.argmax()] + edges[h.argmax() + 1]) / 2)
    return {
        "sheets": len(files), "windows": int(len(A)),
        "hatched_share_median": round(float(np.median(share)), 3),
        "angle_mode_deg": mode, "angle_hist": h.tolist(),
        "spacing_px": round(float(np.median(A[:, 1])), 2), "spacing_iqr": [round(float(v), 1) for v in np.percentile(A[:, 1], [25, 75])],
        "length_px": round(float(np.median(A[:, 2])), 1), "length_iqr": [round(float(v), 1) for v in np.percentile(A[:, 2], [25, 75])],
        "line_width_px": round(float(np.median(A[:, 3])), 2),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["measure", "add"])
    ap.add_argument("book")
    ap.add_argument("hand", nargs="?")
    ap.add_argument("out", nargs="?")
    ap.add_argument("name", nargs="?")
    ap.add_argument("--json", default="")
    a = ap.parse_args()
    st = measure(a.book)
    print(json.dumps(st, indent=1))
    if a.json:
        json.dump(st, open(a.json, "w"), indent=1)
    if a.cmd == "add":
        hand = json.load(open(a.hand))
        nid = max(m["id"] for m in hand["vocabulary"]) + 1
        lines = 5
        mark = {
            "id": nid, "name": "measured hatching", "mode": "fixed", "kind": hand["vocabulary"][-1].get("kind", "stick"),
            "len": max(12.0, st["length_px"]), "w": max(1.2, st["line_width_px"]), "bend": 0.2, "curl": 0, "taper": 0.5,
            "soft": 0.5, "press": 0.6, "jit": 0.05, "angle": float(np.radians(st["angle_mode_deg"])), "flat": 0, "dry": 0,
            "dot": 1, "gap": 2.5, "lines": lines, "spacing": max(1.5, st["spacing_px"]), "nib": 0.65, "zper": 5, "zamp": 1.15,
            "fam": 0.5, "uses": 0,
            "origin": {"source": "corpus statistics", "place": f"measured from {st['windows']} hatched windows on {st['sheets']} sheets of {os.path.basename(a.book.rstrip('/'))}"},
        }
        hand = dict(hand)
        hand["name"] = a.name
        hand["vocabulary"] = hand["vocabulary"] + [mark]
        hand["about"] = hand.get("about", "") + f" Plus one hatching mark measured from {os.path.basename(a.book.rstrip('/'))} (tools/hatching.py): not learned on a sheet."
        hand["hatching_measured"] = st
        os.makedirs(os.path.dirname(a.out), exist_ok=True)
        json.dump(hand, open(a.out, "w"), indent=1)
        idx = os.path.join(os.path.dirname(a.out), "index.json")
        index = json.load(open(idx)) if os.path.exists(idx) else []
        entry = {"file": os.path.basename(a.out), "name": a.name, "artist": hand.get("artist", ""), "medium": hand.get("medium"), "marks": len(hand["vocabulary"]), "sources": len(hand.get("sources", [])), "made": hand.get("made"), "taughtIn": "plus measured hatching"}
        index = [e for e in index if e["file"] != entry["file"]] + [entry]
        json.dump(index, open(idx, "w"), indent=1)
        print(f"added '{mark['name']}' (len {mark['len']:.0f}, w {mark['w']:.1f}, spacing {mark['spacing']:.1f}, angle {st['angle_mode_deg']:.0f} deg, {lines} lines) -> {a.out}")


if __name__ == "__main__":
    main()

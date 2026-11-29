"""Edge widths of the strokes on a tools/edge_swatch.mjs sheet, read straight across each stroke.

  python3 tools/swatch_edges.py <sheet.png> [...]

The swatch's upper half has six horizontal strokes on dry paper (washes 20, 12, 7; brush marks 4, 2.5, 1.5 px
half-width). In every 4th column between 20% and 80% of the width, the lightness profile across each stroke is read
(at 4x, linear), the stroke's core is its darkest point, and each side's edge width is the distance between the
10% and 90% crossings from the core's lightness to the paper's (median of the band 2.5 widths out). Reported per
stroke: the median width of its two edges and the share under 2 px. A general edge measure (tools/edges.py) is
dominated here by the paper's own relief, so it cannot see the strokes.
"""
import sys
import numpy as np
from PIL import Image
from skimage.color import rgb2lab

ROWS = [(20, 'wash'), (12, 'wash'), (7, 'wash'), (4, 'brush'), (2.5, 'brush'), (1.5, 'brush')]


def read(path):
    im = Image.open(path).convert('RGB')
    L = rgb2lab(np.asarray(im) / 255.0)[..., 0]
    H, W = L.shape
    out = []
    for i, (size, kind) in enumerate(ROWS):
        y0 = H * (0.07 + 0.065 * i)
        half = int(size * 1.6 + 8)
        ws = []
        for x in range(int(W * 0.2), int(W * 0.8), 4):
            u = (x - W * 0.08) / (W * 0.84)
            yc = y0 + 6 * np.sin(u * np.pi)
            lo, hi = max(0, int(yc - half - 10)), int(yc + half + 10)
            col = L[lo:hi, x]
            t = np.arange(len(col))
            tf = np.arange(0, len(col) - 1, 0.25)
            p = np.interp(tf, t, col)
            c = int(np.argmin(p[len(p) // 4: 3 * len(p) // 4])) + len(p) // 4
            paper = np.median(np.r_[p[:20], p[-20:]])
            core = p[c]
            if paper - core < 4:
                continue
            q = (p - core) / (paper - core)
            for d in (-1, 1):  # up the column, then down
                a = c
                while 0 < a < len(q) - 1 and q[a] < 0.1: a += d
                b = a
                while 0 < b < len(q) - 1 and q[b] < 0.9: b += d
                ws.append(abs(b - a) * 0.25)
        ws = np.array(ws)
        out.append({'size': size, 'kind': kind, 'median_px': round(float(np.median(ws)), 2), 'crisp_share': round(float((ws < 2).mean()), 3), 'n': len(ws)})
    return out


if __name__ == '__main__':
    for f in sys.argv[1:]:
        r = read(f)
        print(f.split('/')[-1].ljust(22), '  '.join(f"{x['kind'][0]}{x['size']}: {x['median_px']:4.2f}px {100 * x['crisp_share']:3.0f}%" for x in r))

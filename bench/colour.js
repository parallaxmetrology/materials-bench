// Colour for learned marks (step 1 of three; the hand itself still sees only value).
//
//   colourer(pic, opts)   a function from a hand stroke's points to a colour: what the picture holds under
//                         the stroke. The hand put the stroke there to darken, so the colour is taken from
//                         the darker part of what lies along it (the darkest 40% of the samples), optionally
//                         snapped to a palette of the picture's own colours.
//   palette(pic, k)       k colours of the picture (k-means in CIELAB on a sample of its pixels)
//   layIn(pic, fit, opts) a first pass of broad strokes of local colour, as a painter lays in masses before
//                         drawing: the picture blurred, read cell by cell, each cell a broad stroke laid along
//                         the local structure, lightest first; cells as light as the picture's own paper or
//                         highlights are left alone.

import { clamp, lab, rgbToHex } from './core.js';

// CIELAB (D65) -> sRGB bytes
export function labToRgb([L, a, b]) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = t => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  const lin = [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, -0.9692660 * X + 1.8760108 * Y + 0.0415560 * Z, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z];
  return lin.map(v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055)).map(v => clamp(v, 0, 255));
}

// the picture in Lab, once
function labOf(pic) {
  if (pic.lab) return pic.lab;
  const N = pic.W * pic.H, out = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const c = lab(pic.px[i * 4], pic.px[i * 4 + 1], pic.px[i * 4 + 2]);
    out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2];
  }
  return (pic.lab = out);
}

const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

export function palette(pic, k = 8, seed = 5) {
  const L = labOf(pic), N = pic.W * pic.H;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pts = [];
  for (let n = 0; n < 6000; n++) { const i = Math.floor(rnd() * N); pts.push([L[i * 3], L[i * 3 + 1], L[i * 3 + 2]]); }
  // k-means++ seeding, then Lloyd
  const C = [pts[Math.floor(rnd() * pts.length)]];
  while (C.length < k) {
    const w = pts.map(p => Math.min(...C.map(c => d2(p, c))));
    let r = rnd() * w.reduce((a, b) => a + b, 0), j = 0;
    while (r > w[j] && j < w.length - 1) r -= w[j++];
    C.push(pts[j]);
  }
  for (let it = 0; it < 12; it++) {
    const sum = C.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bj = 0, bd = Infinity;
      C.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; bj = j; } });
      sum[bj][0] += p[0]; sum[bj][1] += p[1]; sum[bj][2] += p[2]; sum[bj][3]++;
    }
    sum.forEach((t, j) => { if (t[3]) C[j] = [t[0] / t[3], t[1] / t[3], t[2] / t[3]]; });
  }
  return C;
}

export function colourer(pic, { colours = 0 } = {}) {
  const L = labOf(pic), W = pic.W, H = pic.H;
  const pal = colours ? palette(pic, colours) : null;
  return P => {
    const n = P.length / 2, got = [];
    for (let i = 0; i < n; i++) {
      for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = Math.round(P[2 * i]) + ox, y = Math.round(P[2 * i + 1]) + oy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const j = (y * W + x) * 3;
        got.push([L[j], L[j + 1], L[j + 2]]);
      }
    }
    if (!got.length) return '#202020';
    got.sort((a, b) => a[0] - b[0]);
    const take = got.slice(0, Math.max(1, Math.ceil(got.length * 0.4)));
    let c = [0, 1, 2].map(k => take.reduce((s, v) => s + v[k], 0) / take.length);
    if (pal) c = pal.reduce((best, p) => (d2(p, c) < d2(best, c) ? p : best), pal[0]);
    return rgbToHex(labToRgb(c));
  };
}

// a box blur of the picture's Lab, radius r (three passes are close to a Gaussian)
function blurLab(pic, r) {
  const W = pic.W, H = pic.H;
  let a = Float32Array.from(labOf(pic)), b = new Float32Array(a.length);
  for (let pass = 0; pass < 3; pass++) {
    for (const horiz of [true, false]) {
      const len = horiz ? W : H, lines = horiz ? H : W;
      for (let l = 0; l < lines; l++) {
        for (let ch = 0; ch < 3; ch++) {
          let acc = 0, cnt = 0;
          const at = t => ((horiz ? l * W + t : t * W + l) * 3 + ch);
          for (let t = -r; t <= r; t++) if (t >= 0 && t < len) { acc += a[at(t)]; cnt++; }
          for (let t = 0; t < len; t++) {
            b[at(t)] = acc / cnt;
            const add = t + r + 1, drop = t - r;
            if (add < len) { acc += a[at(add)]; cnt++; }
            if (drop >= 0) { acc -= a[at(drop)]; cnt--; }
          }
        }
      }
      [a, b] = [b, a];
    }
  }
  return a;
}

// Lay-in strokes in bench (document) coordinates.
export function layIn(pic, fit, { cell = 30, strength = 0.6, colours = 0, speed = 1.2 } = {}) {
  const W = pic.W, H = pic.H, B = blurLab(pic, Math.max(2, Math.round(cell / 3)));
  const pal = colours ? palette(pic, colours) : null;
  // the picture's own "paper": its lightest tones (98th percentile of L*) with their colour
  const Ls = []; for (let i = 0; i < W * H; i += 7) Ls.push(i);
  Ls.sort((p, q) => B[p * 3] - B[q * 3]);
  const pi = Ls[Math.floor(Ls.length * 0.98)], paperC = [B[pi * 3], B[pi * 3 + 1], B[pi * 3 + 2]];
  let s = 9; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cells = [];
  for (let y = cell / 2; y < H; y += cell * 0.75) {
    for (let x = cell / 2; x < W; x += cell * 0.75) {
      const cx = clamp(x + (rnd() - 0.5) * cell * 0.4, 1, W - 2), cy = clamp(y + (rnd() - 0.5) * cell * 0.4, 1, H - 2);
      const i = Math.round(cy) * W + Math.round(cx);
      let c = [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]];
      if (Math.sqrt(d2(c, paperC)) < 7) continue;                    // leave the paper and the highlights
      // structure tensor of blurred L* round the cell: the stroke runs along the iso-lines
      let jxx = 0, jyy = 0, jxy = 0;
      const R = Math.round(cell / 2);
      for (let yy = -R; yy <= R; yy += 2) for (let xx = -R; xx <= R; xx += 2) {
        const X = clamp(Math.round(cx + xx), 1, W - 2), Y = clamp(Math.round(cy + yy), 1, H - 2), k = Y * W + X;
        const gx = B[(k + 1) * 3] - B[(k - 1) * 3], gy = B[(k + W) * 3] - B[(k - W) * 3];
        jxx += gx * gx; jyy += gy * gy; jxy += gx * gy;
      }
      const theta = 0.5 * Math.atan2(2 * jxy, jxx - jyy) + Math.PI / 2;   // along the edge, not across it
      const coh = Math.sqrt((jxx - jyy) ** 2 + 4 * jxy * jxy) / (jxx + jyy + 1e-6);
      const ang = coh > 0.25 ? theta : -0.35 + (rnd() - 0.5) * 0.5;     // flat areas: an easy diagonal
      if (pal) c = pal.reduce((best, p) => (d2(p, c) < d2(best, c) ? p : best), pal[0]);
      cells.push({ cx, cy, ang, c });
    }
  }
  cells.sort((p, q) => q.c[0] - p.c[0]);                              // lightest first
  return cells.map(({ cx, cy, ang, c }) => {
    const half = cell * 0.8 * fit.s, dx = Math.cos(ang) * half, dy = Math.sin(ang) * half;
    const X = fit.ox + cx * fit.s, Y = fit.oy + cy * fit.s, n = 8, points = [];
    for (let k = 0; k <= n; k++) {
      const u = k / n, bend = Math.sin(u * Math.PI) * half * 0.12;
      points.push({ x: X - dx + 2 * dx * u - Math.sin(ang) * bend, y: Y - dy + 2 * dy * u + Math.cos(ang) * bend,
        p: clamp(strength * (0.75 + 0.25 * Math.sin(u * Math.PI)), 0.03, 1), t: (u * 2 * half) / speed });
    }
    return { points, color: rgbToHex(labToRgb(c)), size: cell * 0.42 * fit.s, src: { layer: 'lay-in' } };
  });
}

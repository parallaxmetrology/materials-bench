// Three ways to mix two colours, kept side by side so they can be compared:
//   light     a screen's blend in sRGB (what canvas does): blue + yellow -> grey
//   spectral  spectral.js (Ronald van Wijnen, MIT): Kubelka-Munk on reflectance curves
//             upsampled from sRGB, i.e. an *estimated* pigment for any colour
//   measured  measured tubes (Revigo spectra, CC0, via Alice's claude-paint, MIT; JS port in
//             paint-mixing-measured): real two-constant K and S per pigment, so only those tubes
//
// spectral.js and measured-mix.js are loaded as classic scripts (globals `spectral`, `MeasuredMix`).

import { clamp, hexToRgb, rgbToHex, fromLin } from './core.js';

export const MIXERS = {
  light: 'Light (sRGB blend)',
  spectral: 'Spectral (estimated pigment)',
  measured: 'Measured tubes',
};

// ------------------------------------------------------------------ light
export const mixLight = (a, b, t) => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t);

// ------------------------------------------------------------------ spectral (cached)
const colorCache = new Map(), mixCache = new Map();
const q5 = c => (c[0] >> 3) << 10 | (c[1] >> 3) << 5 | (c[2] >> 3);
function specColor(c) {
  const k = q5(c);
  let v = colorCache.get(k);
  if (!v) {
    const S = globalThis.spectral;
    v = new S.Color(rgbToHex([(c[0] >> 3) * 8 + 4, (c[1] >> 3) * 8 + 4, (c[2] >> 3) * 8 + 4]));
    colorCache.set(k, v);
  }
  return v;
}
// The mix is looked up for colours rounded to 5 bits a channel (a cache), but only its *change* is applied
// to the true colour: returning the rounded result itself drifts a pixel's hue a little with every dab.
const centre = c => [(c[0] >> 3) * 8 + 4, (c[1] >> 3) * 8 + 4, (c[2] >> 3) * 8 + 4];
export function mixSpectral(a, b, t) {
  if (t <= 0) return a; if (t >= 1) return b;
  const tq = Math.round(t * 32);
  if (!tq) return a;
  const key = (q5(a) * 32768 + q5(b)) * 33 + tq;          // one key per (a, b, t): no two pairs share one
  let out = mixCache.get(key);
  if (!out) {
    const S = globalThis.spectral;
    const m = S.mix([specColor(a), 1 - tq / 32], [specColor(b), tq / 32]);
    const ac = centre(a);
    const f = m.lRGB.map(fromLin);                        // unrounded, so faint dabs still add up
    out = [f[0] - ac[0], f[1] - ac[1], f[2] - ac[2]];
    if (mixCache.size > 400000) mixCache.clear();
    mixCache.set(key, out);
  }
  return [a[0] + out[0], a[1] + out[1], a[2] + out[2]];
}

export function mixer(id) {
  return id === 'spectral' ? mixSpectral : mixLight;
}

// ------------------------------------------------------------------ measured tubes
// CIE 1931 2-degree observer, Wyman-Sloan-Shirley multi-lobe fit (public formula), 400-700 nm in 10 nm.
const WL = Array.from({ length: 31 }, (_, i) => 400 + 10 * i);
const g = (x, mu, s1, s2) => { const t = (x - mu) / (x < mu ? s1 : s2); return Math.exp(-0.5 * t * t); };
const xbar = l => 1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
const ybar = l => 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
const zbar = l => 1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8);
// D65 relative power at 400..700 nm / 10 nm (CIE table)
const D65 = [82.75, 91.49, 93.43, 86.68, 104.86, 117.01, 117.81, 114.86, 115.92, 108.81, 109.35, 107.80, 104.79, 107.69,
  104.41, 104.05, 100.00, 96.33, 95.79, 88.69, 90.01, 89.60, 87.70, 83.29, 83.70, 80.03, 80.21, 82.28, 78.28, 69.72, 71.61];
const Yn = WL.reduce((s, l, i) => s + D65[i] * ybar(l), 0);
const W = WL.map((l, i) => [xbar(l), ybar(l), zbar(l)].map(v => v * D65[i] / Yn));
const XYZ2RGB = [[3.2404542, -1.5371385, -0.4985314], [-0.9692660, 1.8760108, 0.0415560], [0.0556434, -0.2040259, 1.0572252]];
// one 3 x 31 matrix: reflectance -> linear sRGB
const M = XYZ2RGB.map(row => WL.map((_, i) => row[0] * W[i][0] + row[1] * W[i][1] + row[2] * W[i][2]));

export function spectrumToRgb(R) {
  return M.map(row => {
    let s = 0;
    for (let i = 0; i < 31; i++) s += row[i] * R[i];
    return clamp(fromLin(s), 0, 255);
  });
}

// Tubes as {name, K, S} with their masstone (thick paint) as hex.
export function tubes() {
  const MM = globalThis.MeasuredMix;
  if (!MM) return [];
  return MM.pigments.map(name => {
    const R = MM.reflectance([[name, 1]], { over: 'thick' });
    const { K, S } = MM.ks([[name, 1]]);
    return { name, label: name.replace(/([a-z])([A-Z])/g, '$1 $2'), K, S, hex: rgbToHex(spectrumToRgb(R)) };
  });
}

// A recipe of [name, parts] as a colour, as paint that hides (thick) or a film over white.
export function measuredHex(recipe, opts = { over: 'thick' }) {
  return rgbToHex(spectrumToRgb(globalThis.MeasuredMix.reflectance(recipe, opts)));
}

// Gradient strips a -> b under each mixer (for the mixing panel).
export function strip(aHex, bHex, n, how, tubeA, tubeB) {
  const a = hexToRgb(aHex), b = hexToRgb(bHex);
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    if (how === 'light') return rgbToHex(mixLight(a, b, t));
    if (how === 'spectral') return rgbToHex(mixSpectral(a, b, t));
    if (how === 'measured' && tubeA && tubeB) return measuredHex([[tubeA, 1 - t], [tubeB, t]].filter(([, p]) => p > 0));
    return '#000000';
  });
}

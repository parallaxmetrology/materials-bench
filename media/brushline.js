// Stamped brush line. Written for this bench; the model is the one libmypaint (ISC) and p5.brush
// (MIT) are built on: a stroke is a row of dabs, each sized and weighted by pressure, laid
// progressively, with a tip shape. Added here:
//   - bristle tips: N hairs, each carrying its own load that runs dry along the stroke
//   - wet pickup: the brush takes up some of the colour under it as it goes
//   - the mixer is a choice: light (sRGB), spectral (spectral.js) or measured tubes (Revigo K, S)
// In measured mode the sheet keeps pigment amounts, not colours, and shows them through
// Kubelka-Munk over a white ground, so the colour comes from the paint, not from a blend rule.

import { hexToRgb, clamp, lab } from '../bench/core.js';
import { mixer, spectrumToRgb, tubes } from '../bench/mixing.js';

let TUBES = null;
// The measured tube nearest a colour by masstone (Lab distance).
function nearestTube(hex) {
  TUBES ??= tubes();
  const t = lab(...hexToRgb(hex));
  let best = null, bd = Infinity;
  for (const tb of TUBES) { const c = lab(...hexToRgb(tb.hex)); const d = (c[0] - t[0]) ** 2 + (c[1] - t[1]) ** 2 + (c[2] - t[2]) ** 2; if (d < bd) { bd = d; best = tb; } }
  return best;
}
import { Sheet2D, Walker, smoothstep } from './sheet2d.js';

const MAX_SLOTS = 6;

export const brushline = {
  id: 'brushline', name: 'Brush line', defaultSize: 14,
  calibrationVariants: [{ opacity: 1 }, { opacity: 1, tip: 'round' }],
  lineMedium: true,   // calibration reads the core of the marks, not the patch
  family: 'paint', usesColor: true, defaultColor: '#2a4fa0', usesTube: true,
  blurb: 'A row of pressure-weighted dabs (the libmypaint / p5.brush model), with round, flat and bristle tips, wet pickup, and a choice of how colours mix.',
  sources: [
    { name: 'Dab model: libmypaint', url: 'https://github.com/mypaint/libmypaint', licence: 'ISC (model only)' },
    { name: 'Dab model: p5.brush', url: 'https://github.com/acamposuribe/p5.brush', licence: 'MIT (model only)' },
    { name: 'spectral.js', url: 'https://github.com/rvanwijnen/spectral.js', licence: 'MIT' },
    { name: 'Measured tubes (Revigo, via claude-paint)', url: 'https://github.com/aliceisjustplaying/claude-paint', licence: 'MIT code, CC0 spectra' },
  ],
  controls: [
    { key: 'tip', label: 'tip', type: 'select', value: 'bristle', options: ['round', 'flat', 'bristle'] },
    { key: 'mixer', label: 'mixing', type: 'select', value: 'spectral', options: ['light', 'spectral', 'measured'] },
    { key: 'tube', label: 'tube (measured)', type: 'tube', value: 'UltramarineBlue' },
    { key: 'opacity', label: 'load', type: 'range', min: 0.05, max: 1, step: 0.01, value: 0.7 },
    { key: 'hardness', label: 'hardness', type: 'range', min: 0, max: 1, step: 0.01, value: 0.55 },
    { key: 'pickup', label: 'wet pickup', type: 'range', min: 0, max: 1, step: 0.01, value: 0.35 },
    { key: 'dryout', label: 'runs dry', type: 'range', min: 0, max: 1, step: 0.01, value: 0.4 },
  ],
  async create(host, { w, h }) { return new BrushLine(host, w, h); },
};

const GROUND = [250, 248, 243];

class BrushLine extends Sheet2D {
  constructor(host, w, h) {
    super(host, w, h);
    this.rgb = new Float32Array(w * h * 3);          // float: faint dabs add up instead of rounding away
    for (let k = 0; k < w * h; k++) { this.rgb[k * 3] = GROUND[0]; this.rgb[k * 3 + 1] = GROUND[1]; this.rgb[k * 3 + 2] = GROUND[2]; }
    this.conc = null;               // measured mode: amounts per slot
    this.slots = [];                // tube names held in slots
    this.mode = 'spectral';
    this.markAll();
  }
  clear() {
    for (let k = 0; k < this.w * this.h; k++) { this.rgb[k * 3] = GROUND[0]; this.rgb[k * 3 + 1] = GROUND[1]; this.rgb[k * 3 + 2] = GROUND[2]; }
    if (this.conc) this.conc.fill(0);
    this.slots = [];
    this.markAll();
  }

  // ---------------- measured: tubes in slots, amounts per pixel
  ensureMeasured() {
    if (this.conc) return true;
    const MM = globalThis.MeasuredMix; if (!MM) return false;
    this.conc = new Float32Array(this.w * this.h * MAX_SLOTS);
    const sub = globalThis.MEASURED.reference_substrate;
    this.rgWhite = sub.map(v => MM.inside(v));
    this.groundR = spectrumToRgb(sub.map(v => MM.saunderson(MM.inside(v), false)));
    this.tubeKS = new Map();
    return true;
  }
  slotFor(name) {
    let i = this.slots.indexOf(name);
    if (i >= 0) return i;
    if (this.slots.length < MAX_SLOTS) { this.slots.push(name); i = this.slots.length - 1; }
    else i = MAX_SLOTS - 1, this.slots[i] = name;       // full: the newest tube takes the last slot
    if (!this.tubeKS.has(name)) this.tubeKS.set(name, globalThis.MeasuredMix.ks([[name, 1]]));
    return i;
  }

  begin(pt, s) {
    const prm = s.params || {};
    this.tip = prm.tip || 'bristle';
    this.mode = prm.mixer || 'spectral';
    if (this.mode === 'measured' && !this.ensureMeasured()) this.mode = 'spectral';
    this.mix = mixer(this.mode);
    this.opacity = prm.opacity ?? 0.7; this.hard = prm.hardness ?? 0.55;
    this.pickup = prm.pickup ?? 0.35; this.dryout = prm.dryout ?? 0.4;
    this.size = s.size;
    const base = hexToRgb(s.color);
    const n = this.tip === 'bristle' ? clamp(Math.round(this.size * 0.9), 6, 40) : 1;
    // each hair: an offset across the brush, its own load and a slightly different colour
    // centre hairs are longer: they touch first, at light pressure; outer hairs need more
    this.hairs = Array.from({ length: n }, (_, i) => {
      const off = n === 1 ? 0 : (i / (n - 1)) * 2 - 1 + (Math.random() - 0.5) * 0.18;
      const lift = (Math.random() - 0.5) * 22;                     // a hair a little lighter or darker, same hue
      return {
        off,
        touch: n === 1 ? 0 : clamp(Math.abs(off) * 0.55 + (Math.random() - 0.5) * 0.25, 0, 0.8),
        load: 0.6 + 0.8 * Math.random(),
        dryRate: 0.6 + 0.9 * Math.random(),
        wob: [Math.random() * 6.28, 0.04 + Math.random() * 0.08, 0.05 + Math.random() * 0.1],   // phase, freq, amp
        col: base.map(c => clamp(c + lift, 0, 255)),
        vec: null,
      };
    });
    if (this.mode === 'measured') {
      // the chosen tube, unless the stroke asks for a colour that isn't it: then the nearest tube
      TUBES ??= tubes();
      const chosen = TUBES.find(t => t.name === prm.tube);
      const tube = chosen && chosen.hex.toLowerCase() === s.color.toLowerCase() ? chosen : nearestTube(s.color);
      this.tubeUsed = tube.name;
      const slot = this.slotFor(tube.name);
      for (const hr of this.hairs) { hr.vec = new Float32Array(MAX_SLOTS); hr.vec[slot] = 1; }
    }
    this.walker = new Walker(d => this.dab(d), () => Math.max(0.5, this.size * (this.tip === 'bristle' ? 0.12 : 0.18)));
    this.walker.begin(pt);
  }
  move(pt) { this.walker.move(pt); }
  async end() { this.flush(); }

  dab({ x, y, p, dx, dy, dist }) {
    const R = this.size * (0.3 + 0.7 * Math.pow(p, 0.7));
    const nx = -dy, ny = dx;                                     // across the stroke
    const reach = this.size * (2 + 40 * (1 - this.dryout));
    const dry = Math.exp(-dist / reach);
    if (this.tip === 'bristle') {
      const hr = R * 0.16 + 0.6;
      for (const hair of this.hairs) {
        if (p < hair.touch) continue;                              // this hair isn't down yet
        const hdry = Math.exp(-dist * hair.dryRate / reach);
        // a hair running dry skips: it leaves broken marks before it stops
        if (hdry < 0.5 && Math.random() > hdry * 1.6) continue;
        const load = hair.load * (0.25 + 0.75 * hdry) * (0.85 + 0.3 * Math.random());
        const o = hair.off + hair.wob[2] * Math.sin(dist * hair.wob[1] + hair.wob[0]);
        const hx = x + nx * o * R, hy = y + ny * o * R;
        this.stamp(hx, hy, hr, hr, 0, this.opacity * 0.7 * load * (0.4 + 0.6 * (p - hair.touch) / (1 - hair.touch + 1e-6)), hair, hdry);
      }
    } else if (this.tip === 'flat') {
      const ang = Math.atan2(dy, dx);
      this.stamp(x, y, R * 0.35, R, ang, this.opacity * 0.5 * (0.4 + 0.6 * dry) * (0.5 + 0.5 * p), this.hairs[0], dry);
    } else {
      this.stamp(x, y, R, R, 0, this.opacity * 0.45 * (0.4 + 0.6 * dry) * (0.5 + 0.5 * p), this.hairs[0], dry);
    }
  }

  // An elliptical dab: a along the stroke, b across it, rotated by ang.
  stamp(cx, cy, a, b, ang, alpha, hair, dry) {
    if (alpha <= 0.002) return;
    const w = this.w, h = this.h, rgb = this.rgb;
    const ext = Math.max(a, b) + 1;
    const x0 = Math.max(0, Math.floor(cx - ext)), x1 = Math.min(w - 1, Math.ceil(cx + ext));
    const y0 = Math.max(0, Math.floor(cy - ext)), y1 = Math.min(h - 1, Math.ceil(cy + ext));
    const ca = Math.cos(ang), sa = Math.sin(ang), edge = 1 - this.hard * 0.9;
    // wet pickup: the hair takes up some of what lies under its centre
    const kc = clamp(Math.round(cy), 0, h - 1) * w + clamp(Math.round(cx), 0, w - 1);
    if (this.mode === 'measured') {
      const C = this.conc, S = MAX_SLOTS;
      let amt = 0; for (let i = 0; i < S; i++) amt += C[kc * S + i];
      if (amt > 0.02 && this.pickup > 0) {
        const t = this.pickup * 0.25 * Math.min(1, amt);
        for (let i = 0; i < S; i++) hair.vec[i] = hair.vec[i] * (1 - t) + (C[kc * S + i] / amt) * t;
      }
    } else if (this.pickup > 0) {
      const under = [rgb[kc * 3], rgb[kc * 3 + 1], rgb[kc * 3 + 2]];
      const t = this.pickup * 0.2;
      const lum = under[0] + under[1] + under[2];
      if (lum < 735) hair.col = this.mix(hair.col, under, t);       // don't pick up bare ground
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ux = x - cx, uy = y - cy;
      const u = (ux * ca + uy * sa) / a, v = (-ux * sa + uy * ca) / b;
      const d = Math.sqrt(u * u + v * v);
      if (d >= 1) continue;
      const f = d < 1 - edge ? 1 : 1 - smoothstep(1 - edge, 1, d);
      const al = alpha * f;
      const k = y * w + x;
      if (this.mode === 'measured') {
        const S = MAX_SLOTS, C = this.conc;
        for (let i = 0; i < S; i++) C[k * S + i] += hair.vec[i] * al * 0.5;
      } else {
        const j = k * 3;
        const out = this.mix([rgb[j], rgb[j + 1], rgb[j + 2]], hair.col, al);
        rgb[j] = out[0]; rgb[j + 1] = out[1]; rgb[j + 2] = out[2];
      }
    }
    this.mark(x0, y0, x1, y1);
  }

  shade(x0, y0, x1, y1) {
    const w = this.w, px = this.px, rgb = this.rgb;
    if (!this.conc) {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const k = y * w + x, i = k * 4, j = k * 3;
        px[i] = rgb[j]; px[i + 1] = rgb[j + 1]; px[i + 2] = rgb[j + 2]; px[i + 3] = 255;
      }
      return;
    }
    // measured: pixels with paint show the film; bare pixels show the colour buffer
    const MM = globalThis.MeasuredMix, S = MAX_SLOTS, C = this.conc, N = 31;
    const KS = this.slots.map(n => this.tubeKS.get(n));
    const Rb = new Float64Array(N), K = new Float64Array(N), Sc = new Float64Array(N);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * w + x, i = k * 4, j = k * 3;
      let amt = 0; for (let s = 0; s < KS.length; s++) amt += C[k * S + s];
      if (amt < 0.004) { px[i] = rgb[j]; px[i + 1] = rgb[j + 1]; px[i + 2] = rgb[j + 2]; px[i + 3] = 255; continue; }
      K.fill(0); Sc.fill(0);
      for (let s = 0; s < KS.length; s++) {
        const c = C[k * S + s] / amt; if (!c) continue;
        const ks = KS[s];
        for (let b = 0; b < N; b++) { K[b] += c * ks.K[b]; Sc[b] += c * ks.S[b]; }
      }
      const th = Math.min(amt, 3) * 0.6;                          // film thickness, 100 um units
      for (let b = 0; b < N; b++) Rb[b] = MM.saunderson(MM.film(K[b], Sc[b], this.rgWhite[b], th), false);
      const c = spectrumToRgb(Rb);
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
    }
  }
}

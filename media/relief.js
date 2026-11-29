// Relief: strokes raise a height map, and the surface is lit as a material. Written for this bench.
// Inspired by relief-brush tools (Vooolume by krftoools is a commercial product: inspiration only,
// nothing taken). Every pixel keeps a height, a colour and a material; shading is on the CPU.
//
// Materials:
//   clay      matte, soft dome, fingered surface
//   ceramic   glossy glaze that pools darker in hollows
//   foam      matte, porous
//   gold / bronze / chrome   metals: the light reflects in their own colour, an environment
//             gradient stands in for a room

import { hexToRgb, clamp } from '../bench/core.js';
import { Sheet2D, Walker, smoothstep } from './sheet2d.js';

const MATS = {
  clay:    { id: 1, rough: 0.9, spec: 0.05, metal: 0, height: 1.0, tint: null,              note: 'matte clay' },
  ceramic: { id: 2, rough: 0.12, spec: 0.85, metal: 0, height: 0.8, tint: null,             note: 'glossy glaze' },
  foam:    { id: 3, rough: 1.0, spec: 0.0, metal: 0, height: 1.3, tint: null,               note: 'porous foam' },
  gold:    { id: 4, rough: 0.25, spec: 1.0, metal: 1, height: 0.8, tint: [255, 196, 92],    note: 'polished gold' },
  bronze:  { id: 5, rough: 0.4, spec: 0.9, metal: 1, height: 0.9, tint: [186, 120, 74],     note: 'bronze' },
  chrome:  { id: 6, rough: 0.08, spec: 1.0, metal: 1, height: 0.7, tint: [225, 228, 235],   note: 'chrome' },
};
const BY_ID = Object.fromEntries(Object.entries(MATS).map(([k, v]) => [v.id, { ...v, key: k }]));

export const relief = {
  id: 'relief', name: 'Relief', defaultSize: 10, family: 'craft', usesColor: true, defaultColor: '#c8683c',
  blurb: 'Strokes raise a height map lit as a material: clay, glaze, foam, gold, bronze, chrome.',
  sources: [{ name: 'Inspired by Vooolume (krftoools)', url: 'https://krftoools.com', licence: 'commercial product: idea only' }],
  controls: [
    { key: 'material', label: 'material', type: 'select', value: 'clay', options: Object.keys(MATS) },
    { key: 'build', label: 'build-up', type: 'range', min: 0.1, max: 1, step: 0.01, value: 0.5 },
    { key: 'press', label: 'press flat', type: 'range', min: 0, max: 1, step: 0.01, value: 0.2 },
    { key: 'light', label: 'light angle', type: 'range', min: 0, max: 360, step: 1, value: 135 },
  ],
  async create(host, { w, h }) { return new Relief(host, w, h); },
};

const GROUND = [232, 228, 220];

class Relief extends Sheet2D {
  constructor(host, w, h) {
    super(host, w, h);
    this.H = new Float32Array(w * h);
    this.M = new Uint8Array(w * h);
    this.C = new Uint8ClampedArray(w * h * 3);
    this.light = 135;
    this.noise = new Float32Array(w * h).map((_, k) => { const s = Math.sin(k * 12.9898) * 43758.5453; return s - Math.floor(s); });
    this.markAll();
  }
  clear() { this.H.fill(0); this.M.fill(0); this.markAll(); }

  begin(pt, s) {
    const prm = s.params || {};
    this.mat = MATS[prm.material || 'clay'];
    this.build = prm.build ?? 0.5; this.press = prm.press ?? 0.2;
    if ((prm.light ?? 135) !== this.light) { this.light = prm.light ?? 135; this.markAll(); }
    this.size = s.size;
    this.rgb = this.mat.tint || hexToRgb(s.color);
    this.base = this.H.slice(); this.prev = null;
    this.walker = new Walker(d => this.dab(d), () => Math.max(0.6, this.size * 0.12));
    this.walker.begin(pt);
  }
  move(pt) { this.walker.move(pt); }
  async end() { this.flush(); }

  dab({ x, y, p }) {
    // a stroke is an envelope over the surface it started on, swept segment by segment (a tube,
    // not a row of discs, so there are no creases between dabs): each pixel is raised to at
    // least the tube's profile above that base, and a new stroke rides over the old ones
    const R = this.size * (0.4 + 0.6 * Math.pow(p, 0.6));
    const hgt = this.mat.height * (0.3 + 1.2 * this.build) * R * 0.5 * (0.5 + 0.5 * p);
    const cur = { x, y, R, hgt };
    const a = this.prev || cur;
    this.prev = cur;
    const w = this.w, H = this.H, B = this.base;
    const shoulder = 1 - 0.75 * this.press;                       // press flat: squarer shoulders, a plateau
    const ext = Math.max(a.R, R) + 1;
    const x0 = Math.max(0, Math.floor(Math.min(a.x, x) - ext)), x1 = Math.min(w - 1, Math.ceil(Math.max(a.x, x) + ext));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, y) - ext)), y1 = Math.min(this.h - 1, Math.ceil(Math.max(a.y, y) + ext));
    const sx = x - a.x, sy = y - a.y, sl = sx * sx + sy * sy;
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const t = sl > 0 ? clamp(((xx - a.x) * sx + (yy - a.y) * sy) / sl, 0, 1) : 0;
      const r = a.R + (R - a.R) * t, hh = a.hgt + (hgt - a.hgt) * t;
      const d = Math.hypot(xx - (a.x + sx * t), yy - (a.y + sy * t)) / r;
      if (d >= 1) continue;
      const k = yy * w + xx;
      let prof = Math.pow(Math.sqrt(1 - d * d), shoulder);
      if (this.mat === MATS.foam) prof *= 0.85 + 0.3 * this.noise[k];
      const v = B[k] + hh * prof;
      if (v <= H[k]) continue;
      H[k] = v;
      if (prof > 0.12) {
        const j = k * 3;
        this.M[k] = this.mat.id;
        this.C[j] = this.rgb[0]; this.C[j + 1] = this.rgb[1]; this.C[j + 2] = this.rgb[2];
      }
    }
    this.mark(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
  }

  shade(x0, y0, x1, y1) {
    const w = this.w, h = this.h, H = this.H, px = this.px;
    const la = this.light * Math.PI / 180;
    const L = [Math.cos(la) * 0.62, -Math.sin(la) * 0.62, 0.78];       // screen y is down
    const V = [0, 0, 1];
    const Hh = [L[0] + V[0], L[1] + V[1], L[2] + V[2]], hl = Math.hypot(...Hh);
    Hh[0] /= hl; Hh[1] /= hl; Hh[2] /= hl;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * w + x, i = k * 4;
      const hxm = H[y * w + Math.max(0, x - 1)], hxp = H[y * w + Math.min(w - 1, x + 1)];
      const hym = H[Math.max(0, y - 1) * w + x], hyp = H[Math.min(h - 1, y + 1) * w + x];
      let nx = (hxm - hxp) * 0.5, ny = (hym - hyp) * 0.5, nz = 1;
      const m = BY_ID[this.M[k]];
      if (m && m.key === 'clay') { nx += (this.noise[k] - 0.5) * 0.08; ny += (this.noise[(k * 7) % this.noise.length] - 0.5) * 0.08; }
      if (m && m.key === 'foam') { const pore = this.noise[k] < 0.12 ? -0.6 : 0; nx += pore * 0.3; ny += pore * 0.3; }
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const ndl = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      // cast shadow, cheaply: is the surface toward the light higher than the ray?
      // cast shadow: how far the surface toward the light rises above the ray (soft, not a hard test)
      let shadow = 1;
      for (let st = 2; st <= 20; st += 2) {
        const sx2 = Math.round(x + L[0] / 0.62 * st), sy2 = Math.round(y + L[1] / 0.62 * st);
        if (sx2 < 0 || sy2 < 0 || sx2 >= w || sy2 >= h) break;
        const over = H[sy2 * w + sx2] - H[k] - st * 0.55;
        if (over > 0) shadow = Math.min(shadow, 1 - 0.38 * smoothstep(0, 3, over));
      }
      let r, g, b;
      if (!m) {                                                  // bare board
        const lit = (0.78 + 0.22 * ndl) * shadow;
        r = GROUND[0] * lit; g = GROUND[1] * lit; b = GROUND[2] * lit;
      } else {
        const j = k * 3, base = [this.C[j], this.C[j + 1], this.C[j + 2]];
        const ndh = Math.max(0, nx * Hh[0] + ny * Hh[1] + nz * Hh[2]);
        const shin = 2 / (m.rough * m.rough + 0.01);
        const spec = m.spec * Math.pow(ndh, shin) * (shin + 2) / 30;
        if (m.metal) {
          // a room above: bright ceiling, darker floor, reflected by the normal
          const env = 0.35 + 0.65 * smoothstep(-0.6, 0.9, -ny * 0.8 + nz * 0.3);
          const f = (0.25 + 0.75 * ndl) * shadow;
          r = base[0] * (env * 0.75 * f + 0.1) + base[0] * spec * 1.4;
          g = base[1] * (env * 0.75 * f + 0.1) + base[1] * spec * 1.4;
          b = base[2] * (env * 0.75 * f + 0.1) + base[2] * spec * 1.4;
        } else {
          let lit = (0.32 + 0.68 * ndl) * shadow;
          if (m.key === 'ceramic') {                             // glaze pools darker where it is thin on a ridge? no: in hollows
            const local = (hxm + hxp + hym + hyp) / 4;
            lit *= 1 - clamp((local - H[k]) * 0.8, 0, 0.35);
          }
          r = base[0] * lit + 255 * spec * shadow; g = base[1] * lit + 255 * spec * shadow; b = base[2] * lit + 255 * spec * shadow;
        }
      }
      px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
    }
  }
}

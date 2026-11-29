// Ballpoint pen. Written for this bench from how a ballpoint behaves, after the description
// in Ploma (Evelyn Eastmond et al.; the repository carries no licence, so no code is taken):
//   - the ink comes and goes along the line as the ball turns (a periodic, uneven flow)
//   - light pressure only touches the paper's peaks and skips
//   - the pen leaves a gob where it lands or rests
//   - ink is transparent dye: crossings darken, heavy layers bronze

import { hexToRgb, clamp } from '../bench/core.js';
import { paper } from '../bench/papers.js';
import { Sheet2D, Walker, smoothstep } from './sheet2d.js';

export const ballpoint = {
  id: 'ballpoint', name: 'Ballpoint', defaultSize: 6,
  calibrationVariants: [{ flow: 1 }],
  lineMedium: true,   // calibration reads the core of the marks, not the patch
  family: 'draw', usesColor: true, defaultColor: '#1c2a78',
  blurb: 'A ballpoint on bristol: uneven flow as the ball turns, skips at a light touch, a gob where it lands, bronzing where ink piles up.',
  sources: [{ name: 'Behaviour described in Ploma', url: 'https://github.com/evhan55/ploma', licence: 'no licence: idea only, no code' }],
  controls: [
    { key: 'paper', label: 'paper', type: 'select', value: 'bristol', options: ['bristol', 'drawing', 'laid'] },
    { key: 'flow', label: 'ink flow', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
    { key: 'skip', label: 'skipping', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
    { key: 'gob', label: 'gobs', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
  ],
  async create(host, { w, h }) { return new Ballpoint(host, w, h); },
};

class Ballpoint extends Sheet2D {
  constructor(host, w, h) {
    super(host, w, h);
    this.A = new Float32Array(w * h);        // ink laid (optical density units)
    this.setPaper('bristol');
    this.seed = 1;
  }
  setPaper(id) {
    if (this.paperId === id) return;
    this.paperId = id; this.P = paper(id, this.w, this.h); this.ground = hexToRgb(this.P.ground); this.markAll();
  }
  clear() { this.A.fill(0); this.markAll(); }

  begin(pt, s) {
    const prm = s.params || {};
    this.setPaper(prm.paper || 'bristol');
    this.flow = prm.flow ?? 0.5; this.skip = prm.skip ?? 0.5; this.gobAmt = prm.gob ?? 0.5;
    this.width = clamp(s.size / 8, 0.45, 2.2);       // a pen is a pen: size moves it only a little
    // ink absorbance per channel, from the colour asked for over white
    this.abs = hexToRgb(s.color).map(c => -Math.log(clamp(c / 255, 0.02, 1)));
    this.phase = Math.random() * 6.283; this.seed++;
    this.walker = new Walker(d => this.dab(d), () => 0.35);
    this.walker.onDwell = (pt, dt) => this.blob(pt.x, pt.y, dt * 0.004 * this.gobAmt);
    this.walker.begin(pt);
    this.blob(pt.x, pt.y, 0.35 * this.gobAmt * (0.4 + pt.p));       // landing gob
  }
  move(pt) { this.walker.move(pt); }
  async end() { this.flush(); }

  // smooth 1-D value noise along the line
  noise(s) {
    const i = Math.floor(s), f = s - i, u = f * f * (3 - 2 * f);
    const h = n => { const v = Math.sin((n + this.seed * 131.7) * 12.9898) * 43758.5453; return v - Math.floor(v); };
    return h(i) + (h(i + 1) - h(i)) * u;
  }

  ballFlow(s) {
    // the ball turns once every ~2.4 px of line; its film of ink is uneven round the ball,
    // and the flow drifts slowly as ink feeds from the tube
    const turn = this.noise(s / 2.4) * 0.5 + this.noise(s / 0.9) * 0.2;
    const drift = this.noise(s / 37 + 50);
    return 0.45 + 0.55 * turn + 0.35 * drift;
  }

  dab({ x, y, p, dist }) {
    const w = this.w, H = this.P.height, A = this.A;
    const pr = clamp(p, 0.02, 1);
    const r = this.width * (0.7 + 0.5 * pr);
    const dens = (0.06 + 0.11 * this.flow) * Math.pow(pr, 0.6) * this.ballFlow(dist);
    // light pressure only reaches the paper's peaks
    const tau = 1 - (0.15 + 0.95 * pr) + 0.3 * this.skip;
    // and at a light touch the ball skips outright, in irregular runs
    if (this.noise(dist / 3.5 + 200) < this.skip * Math.max(0, 0.5 - pr) * 1.6) return;
    const x0 = Math.max(0, Math.floor(x - r - 1)), x1 = Math.min(w - 1, Math.ceil(x + r + 1));
    const y0 = Math.max(0, Math.floor(y - r - 1)), y1 = Math.min(this.h - 1, Math.ceil(y + r + 1));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const d = Math.hypot(xx - x, yy - y);
      const f = 1 - smoothstep(r - 0.6, r + 0.6, d);
      if (f <= 0) continue;
      const k = yy * w + xx;
      const gate = smoothstep(tau - 0.1, tau + 0.1, H[k] + 0.25 * A[k]);
      A[k] += dens * f * (0.08 + 0.92 * gate);
    }
    this.mark(x0, y0, x1, y1);
  }

  blob(x, y, amt) {
    if (amt <= 0.002) return;
    const w = this.w, A = this.A, r = this.width * 1.6 + Math.min(1.5, amt * 2);
    const x0 = Math.max(0, Math.floor(x - r - 1)), x1 = Math.min(w - 1, Math.ceil(x + r + 1));
    const y0 = Math.max(0, Math.floor(y - r - 1)), y1 = Math.min(this.h - 1, Math.ceil(y + r + 1));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const d = Math.hypot(xx - x, yy - y);
      const f = 1 - smoothstep(r * 0.5, r, d);
      if (f > 0) A[yy * w + xx] += amt * f;
    }
    this.mark(x0, y0, x1, y1);
  }

  shade(x0, y0, x1, y1) {
    const w = this.w, H = this.P.height, px = this.px, A = this.A, gr = this.ground;
    const ab = this.abs || [2.6, 2.2, 1.1];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * w + x, i = k * 4, a = A[k];
      const relief = 1 + 0.05 * (H[k] - H[Math.max(0, k - 1)] + H[k] - H[Math.max(0, k - w)]);
      let r = gr[0] * Math.exp(-a * ab[0]), g = gr[1] * Math.exp(-a * ab[1]), b = gr[2] * Math.exp(-a * ab[2]);
      const bronze = smoothstep(1.4, 3.2, a) * 0.35;        // piled dye turns metallic red-bronze
      r += (122 - r) * bronze; g += (78 - g) * bronze; b += (58 - b) * bronze;
      px[i] = r * relief; px[i + 1] = g * relief; px[i + 2] = b * relief; px[i + 3] = 255;
    }
  }
}

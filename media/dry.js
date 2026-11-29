// Dry media: pencil, charcoal, pastel. Written for this bench.
//
// The paper is a fixed height field. A stroke only catches the paper above a threshold that
// pressure lowers; material already laid partly fills the valleys, so layers fill them slowly
// (the "grain gate" idea also used by p5.brush and PigmentLab, both MIT; no code taken).
//   pencil    graphite on fine drawing paper: grey, builds a sheen when burnished
//   charcoal  vine/compressed charcoal on laid paper: near-black, matte, breaks on the laid lines
//   pastel    soft pastel on a toned honeycomb sheet: opaque colour that covers the ground
//   pastelstick  soft pastel drawn as a stick: the tip is longer along the stroke than across it, on a toned
//             sheet with an even fine tooth; the stick's texture can drag into streaks, and the tooth can be
//             softened (both off by default: they did not help). Made
//             because the round-dab pastel's marks measured far less line-like and far grainier than
//             Degas's own (tools/character.py); the round-dab pastel is kept as it was, for comparison.

import { hexToRgb, clamp } from '../bench/core.js';
import { paper } from '../bench/papers.js';
import { Sheet2D, Walker, smoothstep } from './sheet2d.js';

const KINDS = {
  pencil: {
    name: 'Pencil', size: 3, paper: 'drawing', color: '#3d3f46', usesColor: false,
    reach: [0.25, 0.78], soft: 0.12, rate: 0.13, fill: 0.20, dark: 1.45, cap: 3.5, tip: 0.85, sheen: 0.22,
    blurb: 'Graphite on fine drawing paper. Light pressure catches only the tooth; layers fill it; heavy graphite shines.',
  },
  charcoal: {
    name: 'Charcoal', size: 9, paper: 'laid', color: '#1d1b1b', usesColor: false,
    reach: [0.12, 0.62], soft: 0.10, rate: 0.22, fill: 0.10, dark: 2.2, cap: 3.0, tip: 0.55, sheen: 0,
    blurb: 'Charcoal on laid paper: near-black and matte; the laid lines and chain lines break the stroke.',
  },
  pastel: {
    name: 'Soft pastel', size: 11, paper: 'honeycomb', color: '#e9775a', usesColor: true,
    reach: [0.2, 0.7], soft: 0.09, rate: 0.28, fill: 0.16, dark: 2.6, cap: 2.5, tip: 0.6, sheen: 0,
    blurb: 'Soft pastel on toned honeycomb paper: opaque colour sitting on the tooth, the ground showing in the pits.',
  },
  pastelstick: {
    name: 'Soft pastel (stick)', size: 11, paper: 'toned', color: '#e9775a', usesColor: true,
    reach: [0.2, 0.7], soft: 0.09, rate: 0.28, fill: 0.16, dark: 2.6, cap: 2.5, tip: 0.6, sheen: 0,
    // defaults from a sweep (tools/medium_trial.mjs + tools/character.py, Degas's hand on two held-out Degas,
    // three seeds each): the toned wove paper and a tip 1.6x longer along the stroke brought the marks into the
    // range of Degas's own pastel sheets; streaks and a softer tooth did not help, so they start off
    stick: { streak: 0, aspect: 1.6, tooth: 1, period: 2.2 },
    blurb: 'Soft pastel drawn as a stick: a tip longer along the stroke, on an evenly toothed toned sheet; streaks and tooth adjustable.',
  },
};

function make(kind) {
  const K = KINDS[kind];
  return {
    id: kind, name: K.name, family: 'draw', defaultSize: K.size,
    calibrationVariants: K.usesColor ? [{ grade: 0.85 }] : [], blurb: K.blurb, usesColor: K.usesColor, defaultColor: K.color,
    sources: [
      { name: 'Grain gate idea: p5.brush', url: 'https://github.com/acamposuribe/p5.brush', licence: 'MIT (idea only)' },
      { name: 'Grain gate idea: PigmentLab', url: 'https://github.com/wieslawsoltes/PigmentLab', licence: 'MIT (idea only)' },
    ],
    controls: [
      { key: 'paper', label: 'paper', type: 'select', value: K.paper, options: ['drawing', 'laid', 'honeycomb', 'toned', 'bristol', 'canvas'] },
      { key: 'grade', label: kind === 'pencil' ? 'softness (H..8B)' : 'softness', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
      { key: 'blend', label: 'smudge', type: 'range', min: 0, max: 1, step: 0.01, value: 0 },
      ...(K.stick ? [
        { key: 'streak', label: 'streaks', type: 'range', min: 0, max: 1, step: 0.01, value: K.stick.streak },
        { key: 'aspect', label: 'tip length', type: 'range', min: 1, max: 3, step: 0.05, value: K.stick.aspect },
        { key: 'tooth', label: 'paper tooth', type: 'range', min: 0, max: 1, step: 0.01, value: K.stick.tooth },
      ] : []),
    ],
    async create(host, { w, h }) { return new Dry(host, w, h, K); },
  };
}

class Dry extends Sheet2D {
  constructor(host, w, h, K) {
    super(host, w, h);
    this.K = K;
    this.m = new Float32Array(w * h);           // material on the sheet
    this.col = new Float32Array(w * h * 3);     // pastel: its colour (linear-ish 0..255)
    this.setPaper(K.paper);
  }
  setPaper(id) {
    if (this.paperId === id) return;
    this.paperId = id;
    this.P = paper(id, this.w, this.h);
    this.ground = hexToRgb(this.P.ground);
    this.markAll();
  }
  clear() { this.m.fill(0); this.col.fill(0); this.markAll(); }

  begin(pt, s) {
    const prm = s.params || {};
    this.setPaper(prm.paper || this.K.paper);
    this.grade = prm.grade ?? 0.5;
    this.blend = prm.blend ?? 0;
    const st = this.K.stick;
    this.streak = st ? prm.streak ?? st.streak : 0;
    this.aspect = st ? prm.aspect ?? st.aspect : 1;
    this.tooth = st ? prm.tooth ?? st.tooth : 1;
    this.phase = Math.random() * 1000;            // each stroke's stick has its own streaks
    this.size = s.size;
    this.rgb = hexToRgb(this.K.usesColor ? s.color : this.K.color);
    this.walker = new Walker(d => this.dab(d), () => Math.max(0.6, this.size * 0.22));
    this.walker.begin(pt);
  }
  move(pt) { this.walker.move(pt); }
  async end() { this.flush(); }

  // the stick's texture across its width: value noise, constant along the stroke, so it drags into streaks
  streakAt(u) {
    const s = u / (this.K.stick?.period || 2.2) + this.phase, i = Math.floor(s), f = s - i, t = f * f * (3 - 2 * f);
    const h = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
    return h(i) + (h(i + 1) - h(i)) * t;
  }

  dab({ x, y, p, dx = 1, dy = 0 }) {
    const K = this.K, w = this.w, H = this.P.height, m = this.m;
    const g = this.grade;
    const r = Math.max(0.8, this.size * (0.35 + 0.65 * Math.pow(p, 0.6)) * (0.8 + 0.4 * g));
    // pressure (and a softer grade) lowers the threshold: reach = how far down the tooth we get
    // a sharp point gets into the tooth that a broad stick rides over: fine lines stay lines
    const sharp = clamp((2.2 - r) / 1.4, 0, 1) * 0.3;
    const reach = K.reach[0] + (K.reach[1] - K.reach[0]) * clamp(p * (0.75 + 0.5 * g), 0, 1.2) + sharp;
    const tau = 1 - reach;
    const rate = K.rate * (0.5 + g) * (0.3 + 0.7 * p);
    const asp = this.aspect, R = r * asp;                     // a stick's tip runs longer along the stroke
    const x0 = Math.max(0, Math.floor(x - R)), x1 = Math.min(w - 1, Math.ceil(x + R));
    const y0 = Math.max(0, Math.floor(y - R)), y1 = Math.min(this.h - 1, Math.ceil(y + R));
    const inner = K.tip;
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        const ax = xx - x, ay = yy - y;
        const along = ax * dx + ay * dy, across = -ax * dy + ay * dx;
        const d = Math.sqrt((along / asp) ** 2 + across ** 2) / r;   // 1 at the tip's edge
        if (d > 1) continue;
        const k = yy * w + xx;
        const f = d < inner ? 1 : 1 - smoothstep(inner, 1, d);
        const surf = H[k] + K.fill * m[k];                     // laid material lifts the effective surface
        // toward the edge of the tip only the higher tooth is touched, so edges break up
        const te = tau + (1 - f) * 0.3;
        // the paper's tooth: 1 gates fully by the grain, 0 lays as if the paper were smooth
        const c = 1 - this.tooth * (1 - smoothstep(te - K.soft, te + K.soft, surf));
        let dm = f * c * rate;
        if (this.streak) dm *= 1 - this.streak + this.streak * 1.6 * this.streakAt(across);
        if (!dm) continue;
        dm *= 1 - m[k] / K.cap;                                // saturates
        if (this.blend > 0) {                                  // smudge: drag a little from the neighbourhood
          const nb = (m[k - 1] || 0) + (m[k + 1] || 0) + (m[k - w] || 0) + (m[k + w] || 0);
          m[k] += (nb / 4 - m[k]) * this.blend * 0.25 * f;
          dm += this.blend * 0.04 * f * nb / 4;
        }
        if (K.usesColor) {                                     // the newest colour sits on top
          const share = dm / Math.max(m[k] + dm, 1e-6);
          const j = k * 3;
          if (m[k] <= 0) { this.col[j] = this.rgb[0]; this.col[j + 1] = this.rgb[1]; this.col[j + 2] = this.rgb[2]; }
          else for (let i = 0; i < 3; i++) this.col[j + i] += (this.rgb[i] - this.col[j + i]) * share;
        }
        m[k] = Math.max(0, m[k] + dm);
      }
    }
    this.mark(x0, y0, x1, y1);
  }

  shade(x0, y0, x1, y1) {
    const K = this.K, w = this.w, H = this.P.height, px = this.px, m = this.m, gr = this.ground;
    const ink = hexToRgb(K.color);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = y * w + x, i = k * 4;
        // faint paper relief, lit from the upper left
        const hx = H[k] - H[Math.max(0, k - 1)], hy = H[k] - H[Math.max(0, k - w)];
        const relief = 1 + 0.09 * (hx + hy);
        const a = 1 - Math.exp(-m[k] * K.dark);
        let r, g, b;
        if (K.usesColor) {
          const j = k * 3;
          r = gr[0] + (this.col[j] - gr[0]) * a; g = gr[1] + (this.col[j + 1] - gr[1]) * a; b = gr[2] + (this.col[j + 2] - gr[2]) * a;
        } else {
          r = gr[0] + (ink[0] - gr[0]) * a; g = gr[1] + (ink[1] - gr[1]) * a; b = gr[2] + (ink[2] - gr[2]) * a;
          if (K.sheen) {                                       // burnished graphite: lighter, cooler
            const s = K.sheen * smoothstep(1.2, K.cap, m[k]) * (0.6 + 0.4 * H[k]);
            r += (150 - r) * s; g += (155 - g) * s; b += (168 - b) * s;
          }
        }
        px[i] = r * relief; px[i + 1] = g * relief; px[i + 2] = b * relief; px[i + 3] = 255;
      }
    }
  }
}

export const pencil = make('pencil');
export const charcoal = make('charcoal');
export const pastel = make('pastel');
export const pastelstick = make('pastelstick');

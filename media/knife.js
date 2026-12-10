// Palette knife: a rigid blade sweeping a paint-height field, not Fluid Paint bristles.
// Paint volume and RGB pigment travel between the sheet and finite lanes on the blade.
// This is a controllable mark-making model, not a calibrated physical paint simulation.
import { clamp, hexToRgb } from '../bench/core.js';
import { Sheet2D } from './sheet2d.js';

export const knife = {
  id: 'knife', name: 'Palette knife', family: 'paint', defaultSize: 22,
  usesColor: true, defaultColor: '#c0392b', calibrationVersion: 'blade-2',
  blurb: 'A loaded blade lays flat paint with sharp edges and raised ridges. Turn the blade for narrow cuts; scrape to lift and carry wet paint. Each stroke reloads the blade.',
  sources: [],
  controls: [
    { key: 'mode', label: 'action', type: 'select', value: 'paint', options: ['paint', 'scrape'] },
    { key: 'angle', label: 'blade angle', type: 'range', min: 0, max: 180, step: 1, value: 90 },
    { key: 'orientation', label: 'blade direction', type: 'select', value: 'fixed', options: ['fixed', 'follow stroke'] },
    { key: 'contact', label: 'blade contact', type: 'select', value: 'face', options: ['face', 'rounded face', 'edge', 'tip'] },
    { key: 'overlap', label: 'paint overlap', type: 'select', value: 'layered', options: ['layered', 'wet blend'] },
    { key: 'load', label: 'paint load', type: 'range', min: 0, max: 1, step: 0.01, value: 0.8 },
    { key: 'pickup', label: 'pick up wet paint', type: 'range', min: 0, max: 1, step: 0.01, value: 0.55 },
  ],
  async create(host, { w, h }) { return new Knife(host, w, h); },
};

export class Knife extends Sheet2D {
  constructor(host, w, h) {
    super(host, w, h);
    this.H = new Float32Array(w * h);
    this.C = new Float32Array(w * h * 3);
    this.cover = new Float32Array(w * h);
    this.active = false;
    this.markAll();
  }
  clear() {
    this.H.fill(0); this.C.fill(0); this.cover.fill(0);
    this.active = false; this.lanes = []; this.markAll();
  }
  begin(pt, s) {
    const prm = s.params || {};
    this.size = clamp(s.size ?? 22, 0.35, 110);
    this.contact = prm.contact || 'face';
    const angle = (prm.angle ?? 90) * Math.PI / 180;
    this.angle = angle; this.follow = prm.orientation === 'follow stroke';
    this.ux = Math.cos(angle); this.uy = Math.sin(angle);
    this.scrape = prm.mode === 'scrape';
    this.wetStrength = prm.overlap === 'wet blend' && this.contact === 'rounded face' && !this.scrape ? clamp((this.size - 3) / 3, 0, 1) : 0;
    this.wetBlend = this.wetStrength > 0;
    this.ridgePhase = this.wetBlend ? (prm.ridgePhase ?? 0) : 0;
    this.ridgeSide = this.wetBlend && prm.ridgeSide === -1 ? -1 : 1;
    this.distance = 0;
    this.pickup = clamp(prm.pickup ?? 0.55, 0, 1);
    const rgb = hexToRgb(s.color || '#c0392b');
    // Each lane keeps its own colour: picked-up paint leaves local streaks rather
    // than tinting the entire blade instantly. Size is half the blade's length.
    const n = Math.max(2, Math.ceil(this.size * 2));
    const amount = this.scrape ? 0 : clamp(prm.load ?? 0.8, 0, 1) * this.size * 32 * (1 - 0.78 * this.wetStrength);
    this.lanes = Array.from({ length: n }, () => ({ volume: amount, rgb: rgb.slice() }));
    this.underH = this.H.slice(); this.underC = this.C.slice();
    this.cover.fill(0);
    this.last = { ...pt }; this.carry = 0; this.active = true; this.started = !this.follow;
    if (this.started) this.stamp(pt);
  }
  move(pt) {
    if (!this.active) return;
    const a = this.last, dx = pt.x - a.x, dy = pt.y - a.y, len = Math.hypot(dx, dy);
    // Fixed distance sampling, independent of pointer-event rate and elapsed time.
    // A stationary blade does not spray additional paint.
    if (len > 0) {
      if (this.follow) {
        const angle = Math.atan2(dy, dx) + this.angle;
        this.targetAngle = angle;
        if (this.contact !== 'rounded face' || !this.started) {
          this.ux = Math.cos(angle); this.uy = Math.sin(angle);
        }
        if (!this.started) { this.stamp(a); this.started = true; }
      }
      let d = 0.75 - this.carry;
      for (; d <= len; d += 0.75) {
        const t = d / len;
        this.distance += 0.75;
        if (this.follow && this.contact === 'rounded face') {
          // Rotate over travelled distance instead of snapping at path vertices.
          // The fixed stamp spacing keeps collinear event subdivision invariant.
          const current = Math.atan2(this.uy, this.ux);
          const delta = Math.atan2(Math.sin(this.targetAngle - current), Math.cos(this.targetAngle - current));
          const angle = current + delta * (1 - Math.exp(-0.75 / Math.max(1.5, this.size * 0.45)));
          this.ux = Math.cos(angle); this.uy = Math.sin(angle);
        }
        this.stamp({ x: a.x + dx * t, y: a.y + dy * t, p: a.p + (pt.p - a.p) * t });
      }
      this.carry = len - (d - 0.75);
    }
    this.last = { ...pt };
  }
  end() {
    if (this.active) { this.stamp(this.last); this.lift(); }
    this.active = false; this.flush();
  }
  lift() {
    // Lifting the metal leaves a short transverse bead from paint still on its
    // edge. No extra pigment is created; an empty blade leaves no end bead.
    const { x, y } = this.last, p = clamp(this.last.p ?? 0.5, 0, 1);
    if (p <= 0) return;
    const half = this.size * (0.72 + 0.28 * Math.sqrt(p));
    const x0 = Math.max(0, Math.floor(x - half - 2)), x1 = Math.min(this.w - 1, Math.ceil(x + half + 2));
    const y0 = Math.max(0, Math.floor(y - half - 2)), y1 = Math.min(this.h - 1, Math.ceil(y + half + 2));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const u = (xx + 0.5 - x) * this.ux + (yy + 0.5 - y) * this.uy;
      const v = -(xx + 0.5 - x) * this.uy + (yy + 0.5 - y) * this.ux;
      const shape = this.contact === 'rounded face'
        ? this.contactCoverage(u, v, half, Math.max(0.65, this.size * (0.025 + 0.22 * p))) * 0.48
        : this.contact === 'face'
        ? clamp(half - Math.abs(u), 0, 1) * clamp(1.5 - Math.abs(v), 0, 1)
        : this.contactCoverage(u, v, half, this.contact === 'edge' ? 0.28 : Math.max(0.35, half * 0.45)) * 0.25;
      if (!shape) continue;
      const lane = this.lanes[clamp(Math.floor((u / this.size + 1) * 0.5 * this.lanes.length), 0, this.lanes.length - 1)];
      const laid = Math.min(lane.volume, shape * 0.45 * p * (1 - 0.65 * this.wetStrength) * clamp(lane.volume / (this.size * 5), 0, 1));
      if (laid <= 0) continue;
      const k = yy * this.w + xx, j = k * 3, old = this.H[k];
      for (let c = 0; c < 3; c++) this.C[j + c] = (this.C[j + c] * old + lane.rgb[c] * laid) / (old + laid);
      this.H[k] += laid; lane.volume -= laid;
    }
    this.mark(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
  }
  stamp({ x, y, p }) {
    p = clamp(p ?? 0.5, 0, 1);
    if (p <= 0) return;
    const size = this.size, ux = this.ux, uy = this.uy;
    // Pressure flattens the blade onto a wider contact face; its long edge stays straight.
    const half = size * (0.72 + 0.28 * Math.sqrt(p));
    const depth = this.contact === 'edge' ? 0.28 + 0.12 * p
      : this.contact === 'tip' ? Math.max(0.35, half * 0.45) : Math.max(0.65, size * (0.025 + 0.22 * p));
    const drag = this.wetBlend ? 0.5 + 0.5 * Math.sin(this.distance / Math.max(5, size * 0.8) + this.ridgePhase) : 0;
    const ex = Math.abs(ux) * half + Math.abs(uy) * depth + 2;
    const ey = Math.abs(uy) * half + Math.abs(ux) * depth + 2;
    const x0 = Math.max(0, Math.floor(x - ex)), x1 = Math.min(this.w - 1, Math.ceil(x + ex));
    const y0 = Math.max(0, Math.floor(y - ey)), y1 = Math.min(this.h - 1, Math.ceil(y + ey));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
      const u = dx * ux + dy * uy, v = -dx * uy + dy * ux;
      // Slightly bevel the blade corners, with a one-pixel antialiased perimeter.
      const bevel = Math.max(0, Math.abs(u) - half * 0.91) * 0.38;
      const coverage = this.contact === 'face'
        ? clamp(Math.min(half - Math.abs(u), depth - Math.abs(v) - bevel) + 0.5, 0, 1)
        : this.contactCoverage(u, v, half, depth);
      const k = yy * this.w + xx, gain = coverage - this.cover[k];
      if (gain <= 0) continue;
      this.cover[k] = coverage;
      const lane = this.lanes[clamp(Math.floor((u / size + 1) * 0.5 * this.lanes.length), 0, this.lanes.length - 1)];
      const j = k * 3, old = this.H[k];
      // Scraping lifts most of the encountered layer. Painting picks up a smaller
      // part of wet underpaint, which can be carried onto previously bare canvas.
      // The rigid face levels previous ridges instead of stacking another tube
      // on every crossing. Lifted volume is carried, not silently discarded.
      const beneath = this.underH[k];
      // A wet blade exchanges pigment and skims the existing paint surface.
      // Its top layer joins the film beneath instead of adding a thick slab.
      // Only height is levelled inside this physical contact, never image colour.
      const nearby = this.wetBlend ? (this.underH[yy * this.w + Math.max(0, xx - 1)]
        + this.underH[yy * this.w + Math.min(this.w - 1, xx + 1)]
        + this.underH[Math.max(0, yy - 1) * this.w + xx]
        + this.underH[Math.min(this.h - 1, yy + 1) * this.w + xx]) * 0.25 : beneath;
      const join = this.wetBlend ? Math.max(1.5, beneath * 0.65 + nearby * 0.35) + 0.035 * p : 0;
      const dryCut = this.scrape ? beneath * 0.99 * p
        : Math.max(beneath * this.pickup * 0.48 * p, beneath - (1.15 + 0.7 * (1 - p)));
      const wetCut = this.wetBlend ? Math.max(beneath * this.pickup * 0.7 * p, beneath - join) : dryCut;
      const cut = dryCut + (wetCut - dryCut) * this.wetStrength;
      const lifted = Math.min(old, Math.max(0, cut) * gain);
      if (lifted > 0) {
        const total = lane.volume + lifted;
        for (let c = 0; c < 3; c++) {
          lane.rgb[c] = (lane.rgb[c] * lane.volume + this.underC[j + c] * lifted) / total;
          this.C[j + c] = old > lifted ? clamp((this.C[j + c] * old - this.underC[j + c] * lifted) / (old - lifted), 0, 255) : 0;
        }
        lane.volume = total; this.H[k] -= lifted;
      }
      const edge = Math.exp(-(((Math.abs(u) / half - 0.9) / 0.065) ** 2));
      // Broader shoulders vary thickness across the rounded blade. Keep this
      // independent of v: a ridge at every swept stamp would create tread lines.
      const rim = this.contact === 'rounded face'
        ? Math.exp(-(((Math.abs(u) / half - 0.84) / 0.12) ** 2)) : edge;
      const ridge = 1 + 0.4 * rim;
      const tooth = 0.99 + 0.01 * Math.sin((xx + (this.originX || 0)) * 1.73 + (yy + (this.originY || 0)) * 2.31);
      // A progressively empty blade breaks over the canvas tooth instead of
      // drawing endless parallel bristle tracks. Scrape deposits at blade edges.
      const fullness = clamp(lane.volume / (size * 5), 0, 1);
      const dryTarget = this.scrape ? edge * 0.55 * p : (0.45 + 1.05 * p) * ridge * tooth * fullness;
      // Vary one shoulder along the drag, leaving open ridges rather than a
      // closed raised border around every mark. All deposits come off the blade.
      const wetTarget = Math.max(0, wetCut + join - beneath + 0.22 * rim * p * drag * (u * this.ridgeSide > 0 ? 1 : 0.18)) * tooth * fullness;
      const target = dryTarget + (wetTarget - dryTarget) * this.wetStrength;
      const laid = Math.min(lane.volume, target * gain);
      if (laid > 0) {
        const remain = this.H[k], total = remain + laid;
        for (let c = 0; c < 3; c++) this.C[j + c] = (this.C[j + c] * remain + lane.rgb[c] * laid) / total;
        this.H[k] = total; lane.volume -= laid;
      }
    }
    this.mark(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
  }
  contactCoverage(u, v, half, depth) {
    if (this.contact === 'rounded face') {
      // Elliptical contact from a rounded metal blade. Keep a crisp antialiased
      // edge: soften the geometry, never blur pigment or the finished picture.
      const r = Math.hypot(u / half, v / depth);
      const gradient = r > 1e-8 ? Math.hypot(u / (half * half), v / (depth * depth)) / r : 1 / depth;
      return clamp((1 - r) / gradient + 0.5, 0, 1);
    }
    // A narrow straight edge or a pointed blade corner, with pixel-area smoothing.
    const distance = this.contact === 'tip'
      ? (1 - Math.abs(u) / half - Math.abs(v) / depth) / Math.hypot(1 / half, 1 / depth)
      : Math.min(half - Math.abs(u), depth - Math.abs(v));
    return clamp(distance + 0.5, 0, 1);
  }
  shade(x0, y0, x1, y1) {
    const w = this.w, h = this.h, H = this.H;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * w + x, i = k * 4, j = k * 3;
      const nx = (H[y * w + Math.max(0, x - 1)] - H[y * w + Math.min(w - 1, x + 1)]) * 0.42;
      const ny = (H[Math.max(0, y - 1) * w + x] - H[Math.min(h - 1, y + 1) * w + x]) * 0.42;
      const norm = Math.hypot(nx, ny, 1), light = (-0.35 * nx - 0.45 * ny + 0.82) / norm;
      const lit = clamp(0.72 + 0.34 * light, 0.45, 1.12);
      const gloss = Math.pow(Math.max(0, (-0.18 * nx - 0.24 * ny + 0.954) / norm), 24) * 18;
      const opacity = 1 - Math.exp(-H[k] * 3.2);
      for (let c = 0; c < 3; c++) this.px[i + c] = 255 * (1 - opacity) + (this.C[j + c] * lit + gloss) * opacity;
      this.px[i + 3] = 255;
    }
  }
}

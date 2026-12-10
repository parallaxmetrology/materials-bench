// Teaching through the medium: the colour hand, drawing and studying in a bench medium (headless).
//
// MediumDrawing is the colour hand (colour-hand.mjs) with a bench medium in the loop, for teaching:
//   - the sheet the hand works on is the medium's: every stroke it keeps is laid in the medium, and it looks at
//     the medium's real sheet at the start (its paper) and every `sync` strokes after, as the bench does;
//   - a new mark is judged by what lands: when the hand studies a place, each vocabulary's trial strokes
//     (its own, and with the proposed mark) are laid in the medium over the place, and what they answered is
//     measured on the medium's sheet (colour error against the picture, over the place and a margin round it,
//     so spill counts), then the medium is put back. A mark is kept only if, in the medium, it answers the
//     place better than the hand's own marks by more than the hand's price.
// What stays the hand's own: proposing marks, placing and tracing strokes, choosing inks (its internal model).
//
// In Node the bench media need a stand-in for the page (a canvas they never show): headlessMedium() makes one.

import { ColourDrawing } from './colour-hand.mjs';
import { toBench } from './learned.js';
import { PAPER } from '../learned/engine/media.mjs';

export function shimDOM() {
  if (globalThis.document) return;
  const ctx = { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData() {}, drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) };
  globalThis.document = { createElement: () => ({ style: {}, getContext: () => ctx, remove() {} }) };
  globalThis.requestAnimationFrame = () => 0;
  globalThis.cancelAnimationFrame = () => {};
}

// A bench medium at the hand's size, with no page: lay strokes synchronously, render, read pixels.
export async function headlessMedium(mediumDef, W, H, params) {
  shimDOM();
  const inst = await mediumDef.create({ appendChild() {} }, { w: W, h: H });
  const lay = (s) => {
    const p = s.points;
    inst.begin(p[0], { color: s.color, size: s.size, params });
    for (let k = 1; k < p.length; k++) inst.move(p[k]);
    // Knife.end is synchronous and deposits the final contact and lift bead.
    // Other media retain their existing teaching behaviour.
    if (mediumDef.id === 'knife') inst.end();
    inst.dirty = null;                     // nothing to show: rendering is on demand
  };
  const render = (x0 = 0, y0 = 0, x1 = W - 1, y1 = H - 1) => { inst.shade(x0, y0, x1, y1); return inst.px; };
  // the state a stroke changes, for putting the medium back after a trial
  const keys = Object.keys(inst).filter(k => ArrayBuffer.isView(inst[k]) && inst[k].length >= W * H && k !== 'px');
  const save = () => keys.map(k => inst[k].slice());
  const restore = (saved) => keys.forEach((k, i) => inst[k].set(saved[i]));
  return { inst, lay, render, save, restore, W, H };
}

// RGBA from a medium of one size to the hand's size (bilinear), for a medium laid at a different scale
function resample(src, sw, sh, dw, dh) {
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    const fx = Math.min(sw - 1.001, ((x + 0.5) * sw) / dw - 0.5), fy = Math.min(sh - 1.001, ((y + 0.5) * sh) / dh - 0.5);
    const x0 = Math.max(0, Math.floor(fx)), y0 = Math.max(0, Math.floor(fy)), tx = Math.max(0, fx - x0), ty = Math.max(0, fy - y0);
    for (let c = 0; c < 4; c++) {
      const a = src[(y0 * sw + x0) * 4 + c], b = src[(y0 * sw + x0 + 1) * 4 + c], d = src[((y0 + 1) * sw + x0) * 4 + c], e = src[((y0 + 1) * sw + x0 + 1) * 4 + c];
      out[(y * dw + x) * 4 + c] = (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
    }
  }
  return out;
}

export class MediumDrawing extends ColourDrawing {
  // opts.medium: from headlessMedium(); opts.sync: strokes between looks at the medium's sheet
  constructor(thing, hand, opts = {}) {
    super(thing, hand, opts);
    this.med = opts.medium;
    this.sync = opts.sync ?? 100;
    this.mediumEdgeWeight = opts.mediumEdgeWeight ?? 0;
    // the medium may be laid at another scale than the hand works at (the bench page draws a picture at
    // about 0.86 of the hand's size): strokes are scaled into it, and its sheet scaled back to look at
    this.fit = { s: (opts.medium.W / this.W), ox: 0, oy: 0 };
    this.sinceSync = 0;
    this.layOpts = { hand: 'teaching', color: '#000000', size: 1, pressure: 1, speed: 1.2 };
    this.look();                           // start from the medium's own paper
  }

  look() {
    const px = this.med.render();
    this.setSheet(this.med.W === this.W ? px : resample(px, this.med.W, this.med.H, this.W, this.H));
    this.sinceSync = 0;
  }

  layInMedium(m, pts, press, hex) {
    for (const s of toBench([m.id, hex, pts, press], m, this.fit, this.layOpts)) this.med.lay(s);
  }

  attempt(vocab, C, cellErr, R, owner, cells, habitWeight, main, extra) {
    const r = super.attempt(vocab, C, cellErr, R, owner, cells, habitWeight, main, extra);
    if (r && r.ok) {
      if (this.capture) this.capture.push({ m: r.m, pts: r.pts, press: r.press, hex: this.lastHex });
      else if (main) {
        this.layInMedium(r.m, r.pts, r.press, this.lastHex);
        if (++this.sinceSync >= this.sync) this.look();
      }
    }
    return r;
  }

  // colour error of the medium's sheet against the picture over a window (in the hand's units)
  mediumError(x0, y0, x1, y1) {
    const px = this.med.render(x0, y0, x1, y1), W = this.W, t = this.thing, wc = this.wc;
    const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const f = v => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
    const channels = this.mediumEdgeWeight ? new Float32Array(W * this.H * 3) : null;
    let e = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, j = i * 4;
      const r = lin(px[j]), g = lin(px[j + 1]), b = lin(px[j + 2]);
      const fx = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), fy = f(0.2126 * r + 0.7152 * g + 0.0722 * b), fz = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
      const v = PAPER * Math.max(0, 116 * fy - 16) / 100, a = 5 * (fx - fy), bb = 2 * (fy - fz);
      if (channels) { channels[i*3]=v; channels[i*3+1]=a; channels[i*3+2]=bb; }
      e += (v - t.T[i]) ** 2 + wc * ((a - t.TA[i]) ** 2 + (bb - t.TB[i]) ** 2);
    }
    // Match local colour transitions as well as area colour, so a small eye or
    // mouth edge can justify a candidate. Pilot scoring stays unchanged at zero.
    if (channels) for (let y=y0; y<=y1; y++) for(let x=x0; x<=x1; x++) {
      const i=y*W+x;
      for (const j of [x<x1 ? i+1 : -1, y<y1 ? i+W : -1]) if(j>=0) {
        const dv=channels[j*3]-channels[i*3]-(t.T[j]-t.T[i]);
        const da=channels[j*3+1]-channels[i*3+1]-(t.TA[j]-t.TA[i]);
        const db=channels[j*3+2]-channels[i*3+2]-(t.TB[j]-t.TB[i]);
        e+=this.mediumEdgeWeight*(dv*dv+wc*(da*da+db*db));
      }
    }
    return e;
  }

  // a study's trial, judged in the medium: lay the strokes the trial placed, measure, put the medium back
  trial(vocab, region, seed, extra) {
    this.capture = [];
    const res = super.trial(vocab, region, seed, extra);
    const strokes = this.capture; this.capture = null;
    const W = this.W, H = this.H, margin = 24;
    const x0 = Math.max(0, region.x0 - margin), y0 = Math.max(0, region.y0 - margin);
    const x1 = Math.min(W - 1, region.x0 + region.size + margin), y1 = Math.min(H - 1, region.y0 + region.size + margin);
    const saved = this.med.save();
    const before = this.mediumError(x0, y0, x1, y1);
    for (const s of strokes) this.layInMedium(s.m, s.pts, s.press, s.hex);
    const after = this.mediumError(x0, y0, x1, y1);
    this.med.restore(saved);
    this.med.render(x0, y0, x1, y1);
    // into the engine's units, so the hand's price means the same: scale by the place's error in each
    const rx0 = Math.max(0, region.x0), ry0 = Math.max(0, region.y0);
    const placeMedium = this.mediumError(rx0, ry0, Math.min(W - 1, region.x0 + region.size - 1), Math.min(H - 1, region.y0 + region.size - 1));
    let placeEngine = 0; for (const c of region.cells) placeEngine += this.cellErr[c] || 0;
    const k = placeMedium > 1e-9 ? placeEngine / placeMedium : 1;
    this.trials = (this.trials || 0) + 1;
    return { answered: (before - after) * k, C: res.C, engineAnswered: res.answered, strokes: strokes.length };
  }
}

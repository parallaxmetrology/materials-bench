// Ink wash, exact: a copy of media/inkwash.js (left untouched) driving media/inkwash-engine-exact.js, the same
// engine (Jonathan Whitaker's inkwash, MIT) with three changes, each switchable (all false = the upstream engine):
//   floatInk / floatWet: pigment and water stored as 32-bit floats (some GPUs truncate half floats toward zero on
//     write, which drains ink while it is wet; README "Ink wash: exact");
//   aspectFix: the pen measures its travel in sheet-height units both ways (upstream, a horizontal stroke on a wide
//     sheet reads as slower, so it pools instead of laying its line; README "Dark ink").
// The fields below choose them for the next sheet. Calibration here runs at the hands' stroke speed (calSpeed).
// One control added: 'stroke size is' (sizeAs), width or radius; radius, the default, maps size as media/inkwash.js does.
// Two tools, as in the original: the pen lays ink lines; the water brush wets the paper and its
// motion carries the ink, which bleeds and settles as the paper dries.

import { createInkwash } from './inkwash-engine-exact.js';
import { hexToRgb, clamp, sleep, ticker } from '../bench/core.js';
import { TEST_INKS } from '../bench/calibrate.js';

export const inkwashExact = {
  id: 'inkwash-exact', name: 'Ink wash, exact', floatInk: true, floatWet: true, aspectFix: true, defaultSize: 4, needsTime: true,
  // calibrated at the hands' stroke speed when calSpeed is set (px/ms; null: calibrate.js's own 250 ms strokes):
  // the pen pools a little ink when it moves slowly and lays full, saturating lines when fast (README "Dark ink"),
  // so at the hands' speed it needs far less strength than 1
  calSpeed: 1.2,
  // extra test inks for calibration when calTints is on: pale tints, which the colour hand lays most
  calTints: false,
  get calInks() { return this.calTints ? [...TEST_INKS, '#8a9cbb', '#bcc6d8', '#d9dfea', '#d9a690', '#ecd2c6', '#b7c8b0', '#e3dccb'] : null; },
  calibrationVariants: [{ strength: 0.5 }, { strength: 0.25 }, { strength: 0.12 }],
  lineMedium: true,   // calibration reads the core of the marks, not the patch
  family: 'paint', usesColor: true, defaultColor: '#151515',
  blurb: 'Ink wash with its ink and water kept in 32-bit floats and the pen reading its speed the same way in every direction; calibrated at the speed the hands draw.',
  sources: [{ name: 'inkwash (Jonathan Whitaker), with 32-bit pigment and water storage and an aspect-correct pen speed added here', url: 'https://github.com/johnowhitaker/inkwash', licence: 'MIT' }],
  controls: [
    { key: 'tool', label: 'tool', type: 'select', value: 'pen', options: ['pen', 'water brush'] },
    { key: 'bink', label: 'ink in the brush', type: 'range', min: 0, max: 1, step: 0.01, value: 0 },
    { key: 'flow', label: 'flow', type: 'range', min: 0, max: 1, step: 0.01, value: 0.6 },
    { key: 'bleed', label: 'bleed', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
    { key: 'dry', label: 'drying', type: 'range', min: 0, max: 1, step: 0.01, value: 0.45 },
    { key: 'chroma', label: 'colour separation', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
    { key: 'strength', label: 'ink strength', type: 'range', min: 0.05, max: 4, step: 0.01, value: 1 },
    { key: 'white', label: 'white ink', type: 'select', value: 'no', options: ['no', 'yes'] },
    // the stroke's size as the mark's width (its splat's half-darkness width), or as the splat's radius, as in
    // media/inkwash.js, which lays a mark about 1.7 times its size wide before the ink saturates
    { key: 'sizeAs', label: 'stroke size is', type: 'select', value: 'radius', options: ['width', 'radius'] },
  ],
  async create(host, { w, h }) { return new Inkwash(host, w, h); },
};

class Inkwash {
  constructor(host, w, h) {
    this.w = w; this.h = h;
    this.el = document.createElement('canvas');
    this.el.width = w; this.el.height = h;
    this.el.style.width = w + 'px'; this.el.style.height = h + 'px'; this.el.style.display = 'block';
    host.appendChild(this.el);
    this.E = createInkwash(this.el, { floatInk: inkwashExact.floatInk, floatWet: inkwashExact.floatWet, aspectFix: inkwashExact.aspectFix });
    this.eng = this.E;
    this.alive = true;
    let last = performance.now();
    const loop = now => {
      if (!this.alive) return;
      const dt = Math.min((now - last) / 1000, 1 / 30) || 1 / 60;
      last = now;
      this.E.updateBrush(dt); this.E.step(dt); this.E.render();
      next(loop);   // one step per 1/60 s on any screen (see ticker in bench/core.js)
    };
    const next = ticker();
    next(loop);
  }
  uv(pt) { return [pt.x / this.w, 1 - pt.y / this.h]; }
  begin(pt, s) {
    const prm = s.params || {}, E = this.E, P = E.P;
    const mode = prm.tool === 'water brush' ? 'brush' : 'pen';
    E.setMode(mode);
    E.setWhite(prm.white === 'yes');
    P.FLOW = prm.flow ?? 0.6; P.BLEED = prm.bleed ?? 0.5; P.DRY = prm.dry ?? 0.45; P.COLOR = prm.chroma ?? 0.5; P.BINK = prm.bink ?? 0;
    // the engine's radii are fractions of the sheet height times a SIZE factor (1/3x..3x)
    // splats are exp(-d^2 / r^2): full width at half height 2 sqrt(ln 2) r = 1.665 r
    const ref = (mode === 'pen' ? 0.0041 : 0.05) * this.h * (prm.sizeAs === 'width' ? 1.665 : 1);
    P.SIZE = clamp(0.5 + Math.log(Math.max(s.size, 0.5) / ref) / Math.log(3) / 2, 0, 1);
    const abs = hexToRgb(s.color).map(c => -Math.log(clamp(c / 255, 0.03, 1)));
    // strength follows the colour: absorbance against a near-black ink (~6% reflectance), so a pale ink lays pale
    // (scaling every colour to its own maximum, as before, laid a pale ink as dark as black)
    const BLACK = -Math.log(0.06);
    E.setInk(abs.map(a => Math.min(4, (a / BLACK) * (prm.strength ?? 1))));
    const [x, y] = this.uv(pt);
    Object.assign(E.ptr, { tx: x, ty: y, bx: x, by: y, speed: 0, simP: 0.35, down: true });
    E.setForce(pt.p);
    this.target = [x, y];
  }
  move(pt) {
    const [x, y] = this.uv(pt);
    this.E.ptr.tx = x; this.E.ptr.ty = y; this.target = [x, y];
    this.E.setForce(pt.p);
  }
  async end() {
    // the brush eases toward the pointer; let it nearly arrive before lifting, but not rest
    // there (a resting pen pools ink, which would put a blob on the end of every stroke)
    const p = this.E.ptr;
    for (let i = 0; i < 12 && Math.hypot(p.bx - this.target[0], p.by - this.target[1]) > 0.008; i++) await sleep(16);
    p.down = false;
  }
  async settle(maxMs = 10000) {
    const t0 = performance.now();
    while (performance.now() - t0 < maxMs) {
      await sleep(250);
      if (this.E.wetMax() < 0.01) return { ms: Math.round(performance.now() - t0), atRest: true };
    }
    return { ms: maxMs, atRest: false };
  }
  snapshot() {
    this.E.render();
    const c = document.createElement('canvas');
    c.width = this.w; c.height = this.h;
    c.getContext('2d').drawImage(this.el, 0, 0);
    return c;
  }
  dry() { this.E.fix(); }
  clear() { this.E.clearAll(); }
  destroy() {
    this.alive = false;
    this.E.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.el.remove();
  }
}

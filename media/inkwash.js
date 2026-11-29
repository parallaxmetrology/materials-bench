// Ink wash: Jonathan Whitaker's inkwash engine (MIT), sliced out unchanged into inkwash-engine.js.
// Two tools, as in the original: the pen lays ink lines; the water brush wets the paper and its
// motion carries the ink, which bleeds and settles as the paper dries.

import { createInkwash } from './inkwash-engine.js';
import { hexToRgb, clamp, sleep, ticker } from '../bench/core.js';

export const inkwash = {
  id: 'inkwash', name: 'Ink wash', defaultSize: 4, needsTime: true,
  calibrationVariants: [{ strength: 2 }, { strength: 3.5 }],
  lineMedium: true,   // calibration reads the core of the marks, not the patch
  family: 'paint', usesColor: true, defaultColor: '#151515',
  blurb: 'Pen and ink with living water (inkwash): the pen lays ink; the water brush moves it, and it bleeds and settles as the paper dries.',
  sources: [{ name: 'inkwash (Jonathan Whitaker)', url: 'https://github.com/johnowhitaker/inkwash', licence: 'MIT' }],
  controls: [
    { key: 'tool', label: 'tool', type: 'select', value: 'pen', options: ['pen', 'water brush'] },
    { key: 'bink', label: 'ink in the brush', type: 'range', min: 0, max: 1, step: 0.01, value: 0 },
    { key: 'flow', label: 'flow', type: 'range', min: 0, max: 1, step: 0.01, value: 0.6 },
    { key: 'bleed', label: 'bleed', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
    { key: 'dry', label: 'drying', type: 'range', min: 0, max: 1, step: 0.01, value: 0.45 },
    { key: 'chroma', label: 'colour separation', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
    { key: 'strength', label: 'ink strength', type: 'range', min: 0.5, max: 4, step: 0.05, value: 1 },
    { key: 'white', label: 'white ink', type: 'select', value: 'no', options: ['no', 'yes'] },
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
    this.E = createInkwash(this.el);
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
    const ref = (mode === 'pen' ? 0.0041 : 0.05) * this.h;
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

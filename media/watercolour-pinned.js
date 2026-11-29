// Watercolour, pinned edges: a copy of media/watercolour.js (2026-11-27) driving vendor/watercolour-pinned/engine.js,
// the Watercolor Playground engine (MIT) with three changes, each a control here that at 0 is the engine as upstream:
// 'pinned front' (water spreads only within the wet area; dry paper stays dry unless a brush wets it), 'puddle
// mixing' (pigment evens out within standing water, so a stroke dries flat instead of dome-shaped) and 'hard rim'
// (measured to change nothing; off); and pigment and water kept at 32-bit float (floatInk, floatWet below), since some
// GPUs truncate half floats (seen on Apple M-series) and a wet wash then loses pigment and dries faster than set. The original adapter and engine are untouched. Otherwise as media/watercolour.js:
// water and pigment flow on paper: bleeds into damp paper, tide lines where it dries, granulation in the grain, glazes.
// The engine draws its own sheet; here its input is switched off and it is driven by script.

import { WatercolorEngine, BRUSH_PRESETS, PAPERS, buildBrush, pigmentFromHex } from '../vendor/watercolour-pinned/engine.js';
import { sleep, ticker } from '../bench/core.js';

export const watercolourPinned = {
  id: 'watercolour-pinned', name: 'Watercolour, pinned edges', defaultSize: 16, needsTime: true,
  // calibration tries these too: a wash at the default load lays only a tint of its pigment
  calibrationVariants: [{ load: 1, water: 0.4 }, { load: 1, water: 0.25 }], family: 'paint', usesColor: true, defaultColor: '#2d55a8',
  // for whole drawings (applied over the calibration's swatch setting): as 'Watercolour' (quick drying, khadi paper, a
  // strong tide line, little bleed) with the front pinned and puddle mixing on, and less pigment (0.45, not 0.6),
  // since with pigment kept at 32-bit float a wash no longer loses a quarter of it while wet. Measured end to end
  // against the Homer corpus in README, "Pinned edges", "Exact pigment" and "Water".
  drawingParams: { load: 0.45, water: 0.25, dry: 1, paper: 'khadi', edge: 0.9, bleed: 0.2, pin: 1, pinExact: 1, pool: 1, rim: 0 },
  blurb: 'Watercolour with a pinned wet front: a wash on dry paper keeps a hard edge, wet-into-wet still bleeds (Watercolor Playground, changed here).',
  sources: [
    { name: 'Watercolor Playground (Maksim Surguy), with a pinned wet front and puddle mixing added here', url: 'https://github.com/msurguy/watercolor-playground', licence: 'MIT' },
    { name: 'its fluid solver: WebGL-Fluid-Simulation (Pavel Dobryakov)', url: 'https://github.com/PavelDoGreat/WebGL-Fluid-Simulation', licence: 'MIT' },
  ],
  controls: [
    { key: 'brush', label: 'brush', type: 'select', value: 'auto', options: ['auto', ...BRUSH_PRESETS.map(b => b.id)] },
    { key: 'tool', label: 'tool', type: 'select', value: 'brush', options: ['brush', 'water', 'lift', 'pen'] },
    { key: 'paper', label: 'paper', type: 'select', value: 'cold', options: PAPERS.map(p => p.id) },
    { key: 'water', label: 'water', type: 'range', min: 0, max: 1, step: 0.01, value: 0.6 },
    { key: 'load', label: 'pigment', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
    { key: 'flow', label: 'flow', type: 'range', min: 0, max: 1, step: 0.01, value: 0.45 },
    { key: 'bleed', label: 'bleed', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
    { key: 'dry', label: 'drying', type: 'range', min: 0, max: 1, step: 0.01, value: 0.4 },
    { key: 'edge', label: 'tide line', type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 },
    { key: 'granulation', label: 'granulation', type: 'range', min: 0, max: 1, step: 0.01, value: 0.45 },
    // the change in this copy of the engine: 1 = water spreads only within the wet area, so a wash on dry paper
    // keeps its edge; 0 = it spreads into dry paper too (the engine as upstream, as in 'Watercolour')
    { key: 'pin', label: 'pinned front', type: 'range', min: 0, max: 1, step: 0.01, value: 1 },
    // 1 = each brush dab's footprint (pigment and water) has a hard boundary instead of a soft fringe; 0 = upstream
    // 1 = the pinned front conserves water (neighbours sampled one texel away); 0 = as first pinned, which loses water
    // at the rim; no effect when the front is not pinned
    { key: 'pinExact', label: 'pinned front keeps water', type: 'range', min: 0, max: 1, step: 0.01, value: 1 },
    { key: 'rim', label: 'hard rim', type: 'range', min: 0, max: 1, step: 0.01, value: 0 },
    // 1 = pigment mixes quickly within standing water, so a stroke dries even instead of dome-shaped; 0 = upstream
    { key: 'pool', label: 'puddle mixing', type: 'range', min: 0, max: 1, step: 0.01, value: 1 },
    // wet-on-dry: let the sheet dry (the engine's own Dry step, 1.2 s) after every N strokes, so later washes land
    // on dry paper with hard edges instead of bleeding into the last ones; 0 = never (the engine as it is)
    { key: 'dryEvery', label: 'dry every N strokes', type: 'range', min: 0, max: 100, step: 1, value: 0 },
    // a learned hand's brush marks (not its washes) with their own water: a brushed edge laid drier than a wash keeps
    // a hard edge; -1 = the same water as everything else (the engine as it is)
    { key: 'brushWater', label: 'water in brush marks', type: 'range', min: -1, max: 1, step: 0.01, value: -1 },
  ],
  // pigment at 32-bit float where the GPU allows (engine copy, constructor option floatInk); read when a sheet is made
  floatInk: true,
  // the wet field at 32-bit float too (engine copy, constructor option floatWet); read when a sheet is made
  floatWet: true,
  async create(host, { w, h }) { return new Watercolour(host, w, h); },
};

const BRUSHES = new Map();
const brushFor = id => {
  if (!BRUSHES.has(id)) BRUSHES.set(id, buildBrush(BRUSH_PRESETS.find(b => b.id === id) || BRUSH_PRESETS[0]));
  return BRUSHES.get(id);
};

class Watercolour {
  constructor(host, w, h) {
    this.w = w; this.h = h;
    this.el = document.createElement('canvas');
    this.el.style.width = w + 'px'; this.el.style.height = h + 'px'; this.el.style.display = 'block';
    host.appendChild(this.el);
    // float pigment (see the engine copy's constructor); watercolourPinned.floatInk = false gives the half-float sheet
    this.eng = new WatercolorEngine(this.el, null, {}, [w, h], { floatInk: watercolourPinned.floatInk, floatWet: watercolourPinned.floatWet });
    this.eng.interactive = false;
    // the engine steps once per screen frame; step it at 60 Hz on any screen instead (see ticker in bench/core.js)
    const eng = this.eng, next = ticker();
    eng.schedule = function () {
      if (this.raf) return;
      this.lastFrame = performance.now();
      this.raf = next(now => { this.raf = 0; if (!eng.gone) eng.frame(now); });
    };
    // show the sheet edge to edge (one texel per CSS pixel, or scaled with the stage on a narrow screen), so
    // bench coordinates map straight on
    this.refit();
    this.paperId = 'cold';
    this.sinceDry = 0;
  }
  // the engine sizes its canvas from where the canvas is drawn; when the stage is scaled for a narrow screen,
  // zoom so the sheet fills it again
  refit() {
    const r = this.el.getBoundingClientRect();
    if (r.width > 0) this.eng.zoomTo(r.width / this.w);
  }
  uv(pt) { return [pt.x / this.w, 1 - pt.y / this.h]; }
  begin(pt, s) {
    const prm = s.params || {};
    const e = this.eng;
    if (prm.paper && prm.paper !== this.paperId) { e.setPaper(PAPERS.find(p => p.id === prm.paper)); this.paperId = prm.paper; }
    // auto: the brush a painter would reach for at this width (bench size is a half-width in px)
    const auto = s.size < 2.5 ? 'rigger' : s.size < 6 ? 'detail' : s.size < 22 ? 'round' : 'mop';
    const brushId = !prm.brush || prm.brush === 'auto' ? auto : prm.brush;
    e.setBrush(brushFor(brushId));
    e.tool = prm.tool || 'brush';
    e.setPigment(pigmentFromHex(s.color));
    // the engine's size is a 0..1 slider; map the bench's px size onto it roughly
    const size = Math.min(1, Math.max(0, Math.log(Math.max(s.size, 1) / 3) / Math.log(60 / 3)));
    const water = s.kind === 'brush' && prm.brushWater >= 0 ? prm.brushWater : (prm.water ?? 0.6);
    e.params = { ...e.params, size, water, load: prm.load ?? 0.5, flow: prm.flow ?? 0.45,
      bleed: prm.bleed ?? 0.5, dry: prm.dry ?? 0.4, edge: prm.edge ?? 0.5, granulation: prm.granulation ?? 0.45, pin: prm.pin ?? 1, pinExact: prm.pinExact ?? 1, rim: prm.rim ?? 0, pool: prm.pool ?? 1 };
    this.dryEvery = prm.dryEvery || 0;
    const [x, y] = this.uv(pt);
    this.t0 = performance.now() - pt.t;
    // never wider than the stroke asked for (radius in sheet heights; the engine shrinks the footprint to fit)
    this.started = e.scriptBegin(e.tool, x, y, pt.p, 'Stroke', Math.max(1, s.size * 1.15) / this.h);
    this.queue = this.started ? null : [[x, y, pt.p]];
  }
  move(pt) {
    if (!this.started) return;
    const [x, y] = this.uv(pt);
    this.eng.scriptMove(x, y, pt.p, this.t0 + pt.t);
  }
  async end() {
    if (!this.started) return;
    this.eng.scriptEnd();
    for (let i = 0; i < 120 && this.eng.scripting; i++) await sleep(16);
    // wet-on-dry: every N strokes, dry the sheet and wait for the engine to finish drying it
    if (this.dryEvery > 0 && ++this.sinceDry >= this.dryEvery) {
      this.sinceDry = 0;
      this.eng.fix();
      for (let i = 0; i < 200 && this.eng.fixTimer > 0; i++) await sleep(16);
    }
  }
  // At rest when the engine has no wet area left to simulate.
  async settle(maxMs = 8000) {
    const t0 = performance.now();
    while (performance.now() - t0 < maxMs) {
      if (!this.eng.scripting && !this.eng.active && !this.eng.stroke) return { ms: Math.round(performance.now() - t0), atRest: true };
      await sleep(100);
    }
    return { ms: maxMs, atRest: false };
  }
  snapshot() {
    const c = document.createElement('canvas');
    c.width = this.w; c.height = this.h;
    const v = this.eng.view, ch = this.el.height;
    c.getContext('2d').drawImage(this.el, v.x, ch - v.y - v.h, v.w, v.h, 0, 0, this.w, this.h);
    return c;
  }
  dry() { this.eng.fix(); }
  clear() { this.eng.clear(); }
  destroy() {
    this.eng.gone = true;
    this.eng.destroy();
    this.el.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    this.el.remove();
  }
}

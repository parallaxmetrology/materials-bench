// Oil and acrylic: an adapter round David Li's Fluid Paint (MIT), whose files are
// copied unchanged into vendor/fluidpaint (loaded as classic scripts: WrappedGL, Rectangle,
// Utilities, Simulator, Brush). A brush of up to 100 bristles bends against the canvas; the
// bristles splat paint and velocity into a fluid that smears into what is already there; the
// paint's height is lit as a surface.
//
// What this adapter adds, beyond driving it by script:
//   - pressure: Fluid Paint has none; here pressure lowers the brush (more bristles touch)
//   - acrylic and knife are settings of the same engine (rougher and matte; a broad, dense,
//     heavily loaded brush). The knife still reads as a brush: it is not a scraping model.
//   - colour: Fluid Paint mixes in an RYB cube; the colour asked for is found in that cube by
//     inverting it numerically, so blue + yellow mix green as in the original. 'rgb' uses its
//     subtractive RGB model instead.

import { hexToRgb, clamp, ticker } from '../bench/core.js';

const VARIANTS = {
  oil:     { name: 'Oil',          bristles: 0.75, scale: 1.0, load: 0.8,  fluidity: 0.8,  rough: 0.075, spec: 0.5,  diffuse: 0.15, normal: 7,
             blurb: 'Fluid Paint: bristles bend and drag wet paint into the paint already there; lit as a glossy surface.' },
  acrylic: { name: 'Acrylic',      bristles: 0.6,  scale: 1.0, load: 0.75, fluidity: 0.65, rough: 0.55,  spec: 0.08, diffuse: 0.25, normal: 9,
             blurb: 'The same engine set matte and stiffer: less flow, a dry, flat sheen.' },
  knife:   { name: 'Palette knife', bristles: 1.0, scale: 1.7, load: 1.0,  fluidity: 0.62,  rough: 0.1,   spec: 0.7,  diffuse: 0.2,  normal: 5,
             blurb: 'The same engine with a broad, dense, heavily loaded brush: a loaded smear. Still reads as a brush, not a blade: a real knife needs its own model.' },
};

const MIN_B = 10, MAX_B = 100, BRUSH_HEIGHT = 2.0, Z_THRESHOLD = 0.13333;
const SPLAT_VELOCITY_SCALE = 0.14, SPLAT_RADIUS = 0.05;
const THIN = [0.002, 0.08], THICK = [0.002, 0.025];
const SHADERS = ['splat.vert', 'splat.frag', 'fullscreen.vert', 'advect.frag', 'divergence.frag', 'jacobi.frag', 'subtract.frag',
  'resize.frag', 'project.frag', 'distanceconstraint.frag', 'planeconstraint.frag', 'bendingconstraint.frag', 'setbristles.frag',
  'updatevelocity.frag', 'brush.vert', 'brush.frag', 'painting.vert', 'painting.frag', 'output.frag'];
let shaderPromise = null;
function loadShaders() {
  shaderPromise ??= Promise.all(SHADERS.map(f => fetch(new URL(`../vendor/fluidpaint/shaders/${f}`, import.meta.url)).then(r => r.text())))
    .then(txt => Object.fromEntries(SHADERS.map((f, i) => [`shaders/${f}`, txt[i]])));
  return shaderPromise;
}

// Fluid Paint's RYB cube (painting.frag), and its numerical inverse for a target sRGB colour.
const CUBE = [[1, 1, 1], [1, 0, 0], [0.163, 0.373, 0.6], [1, 1, 0], [1, 0.5, 0], [0, 0.66, 0.2], [0.5, 0, 0.5], [0.2, 0.094, 0]];
function cube([x, y, z]) {
  const [v000, v100, v010, v001, v101, v011, v110, v111] = CUBE;
  return [0, 1, 2].map(i =>
    v000[i] * (1 - x) * (1 - y) * (1 - z) + v100[i] * x * (1 - y) * (1 - z) + v010[i] * (1 - x) * y * (1 - z) + v001[i] * (1 - x) * (1 - y) * z +
    v101[i] * x * (1 - y) * z + v011[i] * (1 - x) * y * z + v110[i] * x * y * (1 - z) + v111[i] * x * y * z);
}
const rybCache = new Map();
function rybFor(hex) {
  if (rybCache.has(hex)) return rybCache.get(hex);
  const t = hexToRgb(hex).map(v => v / 255);
  const err = p => { const c = cube(p); return (c[0] - t[0]) ** 2 + (c[1] - t[1]) ** 2 + (c[2] - t[2]) ** 2; };
  let best = [0, 0, 0], be = Infinity;
  for (let a = 0; a <= 16; a++) for (let b = 0; b <= 16; b++) for (let c = 0; c <= 16; c++) {
    const p = [a / 16, b / 16, c / 16], e = err(p); if (e < be) { be = e; best = p; }
  }
  for (let step = 1 / 32; step > 1e-4; step /= 2) for (let it = 0; it < 4; it++) for (let i = 0; i < 3; i++) for (const d of [-step, step]) {
    const p = best.slice(); p[i] = clamp(p[i] + d, 0, 1); const e = err(p); if (e < be) { be = e; best = p; }
  }
  rybCache.set(hex, best);
  return best;
}

function make(id) {
  const V = VARIANTS[id];
  return {
    id, name: V.name, family: 'paint', defaultSize: id === 'knife' ? 22 : 18, needsTime: true,
    calibrationVariants: id === 'knife' ? [] : [{ load: 1 }, { load: 1, model: 'rgb' }], usesColor: true, defaultColor: id === 'knife' ? '#c0392b' : '#2a5db0', blurb: V.blurb,
    sources: [{ name: 'Fluid Paint (David Li)', url: 'https://github.com/dli/paint', licence: 'MIT' }],
    controls: [
      { key: 'bristles', label: 'bristles', type: 'range', min: 0, max: 1, step: 0.01, value: V.bristles },
      { key: 'load', label: 'load', type: 'range', min: 0, max: 1, step: 0.01, value: V.load },
      { key: 'fluidity', label: 'wetness', type: 'range', min: 0.6, max: 0.9, step: 0.01, value: V.fluidity },
      { key: 'model', label: 'colour model', type: 'select', value: 'ryb', options: ['ryb', 'rgb'] },
    ],
    async create(host, { w, h }) { const o = new Oil(host, w, h, V); await o.init(); return o; },
  };
}

class Oil {
  constructor(host, w, h, V) {
    this.w = w; this.h = h; this.V = V;
    this.el = document.createElement('canvas');
    this.el.width = w; this.el.height = h;
    this.el.style.width = w + 'px'; this.el.style.height = h + 'px'; this.el.style.display = 'block';
    host.appendChild(this.el);
  }
  async init() {
    const S = await loadShaders();
    const wgl = this.wgl = WrappedGL.create(this.el, { preserveDrawingBuffer: true });
    if (!wgl) throw new Error('WebGL is not available');
    wgl.getExtension('OES_texture_float'); wgl.getExtension('OES_texture_float_linear');
    this.rect = new Rectangle(0, 0, this.w, this.h);
    this.sim = new Simulator(wgl, S, this.w, this.h);
    this.brush = new Brush(wgl, S, MAX_B);
    this.prog = {
      ryb: wgl.createProgram(S['shaders/painting.vert'], S['shaders/painting.frag']),
      rgb: wgl.createProgram(S['shaders/painting.vert'], '#define RGB \n ' + S['shaders/painting.frag']),
    };
    this.quad = wgl.createBuffer();
    wgl.bufferData(this.quad, wgl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, -1, 1, 1]), wgl.STATIC_DRAW);
    this.model = 'ryb'; this.down = false; this.inited = false; this.needs = true; this.alive = true;
    this.scale = 30; this.z = BRUSH_HEIGHT * this.scale;
    // one simulation step per 1/60 s on any screen (see ticker in bench/core.js)
    const next = ticker();
    const loop = () => { if (!this.alive) return; this.tick(); next(loop); };
    next(loop);
  }
  tick() {
    if (this.inited) this.brush.update(this.bx, this.by, this.z, this.scale);
    if (this.down) {
      const bt = (this.brush.bristleCount - MIN_B) / (MAX_B - MIN_B);
      const lo = THIN[0] + (THICK[0] - THIN[0]) * bt, hi = THIN[1] + (THICK[1] - THIN[1]) * bt;
      const color = this.color.slice(); color[3] = lo + (hi - lo) * this.load;
      this.sim.splat(this.brush, Z_THRESHOLD * this.scale, this.rect, color, SPLAT_RADIUS * this.scale, SPLAT_VELOCITY_SCALE * color[3]);
    }
    if (this.sim.simulate()) this.needs = true;
    if (this.needs) { this.draw(); this.needs = false; }
  }
  draw() {
    const wgl = this.wgl, V = this.V, p = this.prog[this.model];
    wgl.clear(wgl.createClearState().bindFramebuffer(null).clearColor(1, 1, 1, 1), wgl.COLOR_BUFFER_BIT);
    const st = wgl.createDrawState()
      .bindFramebuffer(null)
      .vertexAttribPointer(this.quad, p.getAttribLocation('a_position'), 2, wgl.FLOAT, false, 0, 0)
      .useProgram(p)
      .uniform1f('u_normalScale', V.normal)
      .uniform1f('u_roughness', V.rough)
      .uniform1f('u_diffuseScale', V.diffuse)
      .uniform1f('u_specularScale', V.spec)
      .uniform1f('u_F0', 0.05)
      .uniform3f('u_lightDirection', 0, 1, 1)
      .uniform2f('u_paintingPosition', 0, 0)
      .uniform2f('u_paintingResolution', this.sim.resolutionWidth, this.sim.resolutionHeight)
      .uniform2f('u_paintingSize', this.w, this.h)
      .uniform2f('u_screenResolution', this.w, this.h)
      .uniformTexture('u_paintTexture', 0, wgl.TEXTURE_2D, this.sim.paintTexture)
      .viewport(0, 0, this.w, this.h);
    wgl.drawArrays(st, wgl.TRIANGLE_STRIP, 0, 4);
  }
  place(pt) {
    this.bx = pt.x; this.by = this.h - pt.y;
    this.z = this.scale * (3.4 - 2.0 * clamp(pt.p, 0, 1));      // pressure lowers the brush (2.0 = Fluid Paint's fixed height)
  }
  begin(pt, s) {
    const prm = s.params || {}, V = this.V;
    this.model = prm.model || 'ryb';
    const bt = Math.pow(prm.bristles ?? V.bristles, 2);
    this.brush.setBristleCount(Math.floor(MIN_B + bt * (MAX_B - MIN_B)));
    this.load = prm.load ?? V.load;
    this.sim.fluidity = prm.fluidity ?? V.fluidity;
    this.scale = clamp(s.size * V.scale, 5, 110);
    if (this.model === 'ryb') this.color = rybFor(s.color).slice();
    else { const [r, g, b] = hexToRgb(s.color).map(v => v / 255); this.color = [1 - g, 1 - r, 1 - b]; }
    this.place(pt);
    this.brush.initialize(this.bx, this.by, this.z, this.scale);
    this.inited = true; this.down = true;
  }
  move(pt) { this.place(pt); }
  async end() {
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    this.down = false;
  }
  async settle(maxMs = 6000) {
    const t0 = performance.now();
    while (performance.now() - t0 < maxMs) {
      if (!this.down && this.sim.splatAreas.length === 0) return { ms: Math.round(performance.now() - t0), atRest: true };
      await new Promise(r => setTimeout(r, 50));
    }
    return { ms: maxMs, atRest: false };
  }
  snapshot() {
    this.draw();
    const c = document.createElement('canvas');
    c.width = this.w; c.height = this.h;
    c.getContext('2d').drawImage(this.el, 0, 0);
    return c;
  }
  clear() { this.sim.clear(); this.needs = true; }
  destroy() {
    this.alive = false;
    this.el.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext();
    this.el.remove();
  }
}

export const oil = make('oil');
export const acrylic = make('acrylic');
// Retained only for before/after comparisons. The bench uses the blade model in knife.js.
export const legacyKnife = make('knife');

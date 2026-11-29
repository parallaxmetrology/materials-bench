// materials-bench copy of vendor/watercolour/engine.js (Watercolor Playground, MIT, Maksim Surguy), 2026-11-27.
// Six changes, each off by default, which leaves the upstream engine exactly (pin, pinExact, rim, pool in DEFAULT_PARAMS;
// the constructor options floatInk and floatWet):
// - pin (advectWetFS, PIN_LO/PIN_HI): a pinned wet front. Upstream, water spreads into every neighbouring texel, dry
//   paper included; pinned, it spreads only between texels already in the wet area, so dry paper stays dry unless a
//   brush wets it. Wet-into-wet still bleeds, since both texels are wet.
// - rim (stampFS): each dab's footprint gets a hard boundary instead of a soft fringe. Measured to change nothing
//   (README, "Pinned edges"); kept for the record, off in the medium.
// - pool (poolFS, a pass after advectInkFS): pigment mixes quickly within standing water, so a stroke evens out
//   across its puddle instead of keeping the dome that overlapping dabs lay. advectInkFS itself is upstream's. With
//   float pigment it was measured to improve colour but not edges; the hard edges first seen with it came from the
//   half-float truncation below (README, "Exact pigment"). In drawings the pin is what raises the crisp share.
// - float pigment (constructor option floatInk; allocateTargets): pigment stored at 32-bit float, since some GPUs
//   truncate half floats on write and a wet wash then loses pigment with every pass that moves it.
// - float water (constructor option floatWet) and pinExact (advectWetFS): the wet field at 32-bit float, and the
//   pinned front sampling neighbours one texel away so it conserves water; together the water dries at the set rate.
// upstream/watercolor-playground/src/engine/brushes.ts
var TIP_SIZE = 192;
var DEG = Math.PI / 180;
var Noise = class {
  constructor(seed) {
    this.seed = seed;
    this.state = seed | 0 || 1;
  }
  state;
  /** mulberry32 */
  rnd() {
    this.state = this.state + 1831565813 | 0;
    let t = Math.imul(this.state ^ this.state >>> 15, 1 | this.state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  hash(ix, iy) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(this.seed, 982451653) | 0;
    h = Math.imul(h ^ h >>> 13, 1274126177);
    return ((h ^ h >>> 16) >>> 0) / 4294967296;
  }
  value(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = this.hash(ix, iy), b = this.hash(ix + 1, iy), c = this.hash(ix, iy + 1), d = this.hash(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  fbm(x, y, octaves = 4) {
    let v = 0, amp = 0.5, sum = 0;
    for (let i = 0; i < octaves; i++) {
      v += amp * this.value(x, y);
      sum += amp;
      x = x * 2.03 + 17.1;
      y = y * 2.01 + 9.7;
      amp *= 0.5;
    }
    return v / sum;
  }
  /** Distances to the nearest and second-nearest jittered cell point. */
  worley(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let f1 = 9, f2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j;
      const px = cx + this.hash(cx, cy), py = cy + this.hash(cx + 71, cy + 13);
      const d = Math.hypot(px - x, py - y);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) f2 = d;
    }
    return [f1, f2];
  }
};
var clamp01 = (v) => Math.min(1, Math.max(0, v));
var smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
var soft = (r, hard) => 1 - smoothstep(hard, 1, r);
function tip(fn) {
  return (n) => {
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      const v = (j + 0.5) / n * 2 - 1;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n * 2 - 1;
        out[j * n + i] = clamp01(fn(u, v, Math.hypot(u, v), Math.atan2(v, u)));
      }
    }
    return out;
  };
}
function hairs(segments, width, u, v) {
  let sum = 0;
  for (const [ax, ay, bx, by] of segments) {
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const t = clamp01(((u - ax) * dx + (v - ay) * dy) / len2);
    const d = Math.hypot(u - ax - dx * t, v - ay - dy * t);
    sum += Math.exp(-(d * d) / (width * width));
  }
  return sum;
}
var BASE = {
  aspect: 1,
  rotation: "fixed",
  angle: 0,
  angleJitter: 0,
  size: [0.011, 0.05],
  pressureSize: 1,
  speedThin: 0,
  spacing: 0.3,
  scatter: 0,
  dabs: 1,
  sizeJitter: 0,
  water: 1,
  load: 1,
  flow: 1,
  capacity: 1,
  grain: 0,
  wetRound: 0.6
};
var define = (p) => ({ ...BASE, ...p });
var BRUSH_PRESETS = [
  define({
    id: "round",
    name: "Round",
    hint: "A pointed round #8: the everyday brush",
    tip: (n, N) => tip((u, v, r, ang) => {
      const rr = r * (1 + 0.08 * (N.fbm(ang * 0.8 + 3, r * 2.5) * 2 - 1));
      return soft(rr, 0.3) * (1 - 0.12 * N.fbm(u * 5, v * 5));
    })(n)
  }),
  define({
    id: "detail",
    name: "Detail",
    hint: "A small round #2 for fine work",
    size: [25e-4, 0.014],
    pressureSize: 0.9,
    water: 0.7,
    load: 1.15,
    capacity: 0.6,
    spacing: 0.28,
    wetRound: 0.8,
    tip: (n) => tip((_u, _v, r) => soft(r, 0.55))(n)
  }),
  define({
    id: "rigger",
    name: "Rigger",
    hint: "Long thin liner: holds a lot of paint for continuous lines",
    size: [15e-4, 65e-4],
    pressureSize: 0.7,
    speedThin: 0.08,
    water: 0.55,
    load: 1.3,
    capacity: 1.8,
    spacing: 0.25,
    wetRound: 0.9,
    tip: (n) => tip((_u, _v, r) => soft(r, 0.65))(n)
  }),
  define({
    id: "flat",
    name: "Flat",
    hint: 'A \xBD" flat: thick or thin depending on direction; tilt the pen to turn it',
    aspect: 0.26,
    rotation: "fixed",
    angle: 40,
    angleJitter: 1.5,
    size: [0.02, 0.038],
    pressureSize: 1.4,
    spacing: 0.14,
    water: 0.8,
    wetRound: 0.25,
    tip: (n, N) => tip((u, v) => {
      const chisel = 0.06 * (N.fbm(v * 3 + 9, 2, 3) * 2 - 1);
      const ex = 1 - smoothstep(0.8, 0.98, Math.abs(u) + chisel);
      const ey = 1 - smoothstep(0.8, 1, Math.abs(v));
      const bristles = 1 - 0.4 * smoothstep(0.4, 0.75, N.fbm(u * 10, v * 0.7, 3));
      return ex * ey * bristles;
    })(n)
  }),
  define({
    id: "hake",
    name: "Hake",
    hint: "Wide soft goat-hair wash brush; streaky, carries lots of water",
    aspect: 0.2,
    rotation: "follow",
    angle: 90,
    angleJitter: 2,
    size: [0.05, 0.08],
    pressureSize: 1.6,
    spacing: 0.1,
    water: 1.6,
    load: 0.75,
    flow: 1.2,
    capacity: 2.2,
    wetRound: 0.5,
    tip: (n, N) => tip((u, v) => {
      const ex = 1 - smoothstep(0.72, 1, Math.abs(u) + 0.1 * (N.fbm(v * 2 + 4, 1, 3) * 2 - 1));
      const ey = 1 - smoothstep(0.55, 1, Math.abs(v));
      const bristles = 1 - 0.65 * smoothstep(0.35, 0.7, N.fbm(u * 16, v * 0.9, 3));
      const gaps = smoothstep(0.25, 0.45, N.fbm(u * 7 + 20, v * 0.4, 2));
      return ex * ey * bristles * (0.4 + 0.6 * gaps);
    })(n)
  }),
  define({
    id: "filbert",
    name: "Filbert",
    hint: "Oval tip: soft rounded marks that change with direction",
    aspect: 0.55,
    rotation: "fixed",
    angle: 25,
    angleJitter: 2,
    size: [0.012, 0.036],
    spacing: 0.18,
    wetRound: 0.5,
    tip: (n, N) => tip((u, _v, r) => soft(r, 0.45) * (1 - 0.25 * N.fbm(u * 8, 0.7, 3)))(n)
  }),
  define({
    id: "mop",
    name: "Mop",
    hint: "Big squirrel mop: floods the paper for washes",
    size: [0.03, 0.075],
    pressureSize: 0.8,
    spacing: 0.25,
    water: 1.8,
    load: 0.8,
    flow: 1.3,
    capacity: 2.6,
    wetRound: 0.7,
    tip: (n, N) => tip((u, v, r, ang) => {
      const rr = r * (1 + 0.22 * (N.fbm(ang * 1.2, 1.7, 3) * 2 - 1));
      return Math.pow(soft(rr, 0.1), 1.3) * (1 - 0.25 * N.fbm(u * 3, v * 3));
    })(n)
  }),
  define({
    id: "dry",
    name: "Dry Brush",
    hint: "Scruffy bristles with little water: skips over the paper tooth",
    aspect: 0.75,
    rotation: "follow",
    angle: 0,
    angleJitter: 8,
    size: [0.012, 0.036],
    spacing: 0.12,
    water: 0.2,
    load: 1.1,
    capacity: 0.6,
    grain: 0.9,
    wetRound: 0,
    tip: (n, N) => tip((u, v, r) => {
      const holes = smoothstep(0.42, 0.62, N.fbm(u * 5.5, v * 5.5, 5));
      const streaks = 1 - 0.3 * N.fbm(u * 14, v * 1.2, 3);
      return soft(r, 0.2) * holes * streaks;
    })(n)
  }),
  define({
    id: "fan",
    name: "Fan",
    hint: "Splayed hairs: grass, fur and fine parallel texture",
    aspect: 0.5,
    rotation: "follow",
    angle: 90,
    angleJitter: 3,
    size: [0.02, 0.045],
    pressureSize: 1.2,
    spacing: 0.1,
    water: 0.3,
    load: 1,
    capacity: 0.8,
    grain: 0.5,
    wetRound: 0,
    tip: (n, N) => {
      const segs = [];
      for (let i = 0; i < 13; i++) {
        const x = -0.95 + 1.9 * i / 12 + (N.rnd() - 0.5) * 0.08;
        segs.push([x * 0.25, -1.3, x, 0.75 + N.rnd() * 0.25]);
      }
      return tip((u, v) => Math.min(1, hairs(segs, 0.045, u, v)) * (1 - smoothstep(0.85, 1, Math.abs(v))))(n);
    }
  }),
  define({
    id: "sponge",
    name: "Sponge",
    hint: "Natural sponge: dabbed cellular texture for foliage and stone",
    rotation: "random",
    size: [0.025, 0.05],
    pressureSize: 0.7,
    spacing: 0.55,
    scatter: 0.3,
    sizeJitter: 0.3,
    water: 0.5,
    load: 0.9,
    capacity: 1.2,
    grain: 0.45,
    wetRound: 0.1,
    tip: (n, N) => tip((u, v, r) => {
      const [f1, f2] = N.worley(u * 4.5, v * 4.5);
      return soft(r, 0.55) * smoothstep(0.03, 0.14, f2 - f1) * (0.55 + 0.45 * N.fbm(u * 7, v * 7, 3));
    })(n)
  }),
  define({
    id: "spatter",
    name: "Spatter",
    hint: "Flicked droplets: sparse at a light touch, dense when pressing",
    rotation: "random",
    size: [3e-3, 8e-3],
    pressureSize: 0.8,
    spacing: 4.5,
    scatter: 10,
    dabs: 5,
    sizeJitter: 0.75,
    water: 1.3,
    load: 1.1,
    capacity: 1.5,
    wetRound: 0,
    tip: (n) => tip((_u, _v, r) => soft(r, 0.72))(n)
  }),
  define({
    id: "sumi",
    name: "Sumi",
    hint: "Oriental brush: hairline to broad with pressure, fibrous edges",
    size: [2e-3, 0.052],
    pressureSize: 1.3,
    speedThin: 0.12,
    spacing: 0.22,
    water: 0.8,
    load: 1.3,
    capacity: 1.2,
    wetRound: 0.75,
    tip: (n, N) => tip((_u, _v, r, ang) => {
      const rr = r * (1 + 0.35 * (N.fbm(ang * 2.5 + r * 2, 1, 3) * 2 - 1));
      return Math.pow(soft(rr, 0.25), 1.5) * (1 - 0.3 * N.fbm(r * 8, ang * 3, 3));
    })(n)
  }),
  define({
    id: "dagger",
    name: "Dagger",
    hint: "Sword liner: calligraphic strokes from a tapered blade",
    aspect: 0.38,
    rotation: "fixed",
    angle: 55,
    angleJitter: 1,
    size: [6e-3, 0.03],
    pressureSize: 1.1,
    speedThin: 0.06,
    spacing: 0.15,
    load: 1.1,
    capacity: 1.4,
    wetRound: 0.3,
    tip: (n) => tip((u, v) => {
      const t = (u + 1) / 2;
      const w = Math.sqrt(Math.max(0, 4 * t * (1 - t))) * (1 - 0.5 * t);
      return 1 - smoothstep(w * 0.8, w, Math.abs(v));
    })(n)
  }),
  define({
    id: "stipple",
    name: "Stipple",
    hint: "A cluster of hard dots: pointillist texture",
    rotation: "random",
    size: [0.015, 0.035],
    pressureSize: 0.8,
    spacing: 0.7,
    scatter: 0.2,
    sizeJitter: 0.2,
    water: 0.35,
    load: 1.1,
    grain: 0.3,
    wetRound: 0,
    tip: (n, N) => {
      const dots = [];
      while (dots.length < 46) {
        const x = N.rnd() * 2 - 1, y = N.rnd() * 2 - 1;
        if (Math.hypot(x, y) < 0.86) dots.push([x, y, 0.06 + N.rnd() * 0.08]);
      }
      return tip((u, v) => {
        let m = 0;
        for (const [x, y, rd] of dots) m = Math.max(m, soft(Math.hypot(u - x, v - y) / rd, 0.6));
        return m;
      })(n);
    }
  })
];
var CUSTOM_BASE = {
  ...BASE,
  rotation: "follow",
  angleJitter: 4,
  spacing: 0.2,
  wetRound: 0.4
};
function buildBrush(preset, seed = 7) {
  const { tip: source, ...rest } = preset;
  let tipData, tipSize;
  if (source instanceof Uint8Array) {
    tipData = source;
    tipSize = Math.round(Math.sqrt(source.length));
  } else {
    tipSize = TIP_SIZE;
    const f = source(tipSize, new Noise(seed + hashString(preset.id)));
    tipData = new Uint8Array(f.length);
    for (let i = 0; i < f.length; i++) tipData[i] = Math.round(clamp01(f[i]) * 255);
  }
  let sum = 0;
  for (let i = 0; i < tipData.length; i++) sum += tipData[i];
  return { ...rest, tipSize, tipData, tipMean: Math.max(0.01, sum / (255 * tipData.length)) };
}
function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// upstream/watercolor-playground/src/engine/half.ts
var f32 = new Float32Array(1);
var u32 = new Uint32Array(f32.buffer);
// half (as uint16 bits) -> float32 (materials-bench change, for float pigment)
function halfToFloat32(src) {
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const h = src[i], s = h & 32768 ? -1 : 1, e = h >> 10 & 31, m = h & 1023;
    out[i] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return out;
}
function toHalf(v) {
  f32[0] = v;
  const x = u32[0];
  const sign = x >>> 16 & 32768;
  let exp = x >>> 23 & 255;
  let mant = x & 8388607;
  if (exp === 255) return sign | 31744 | (mant ? 512 : 0);
  const e = exp - 127 + 15;
  if (e >= 31) return sign | 31744;
  if (e <= 0) {
    if (e < -10) return sign;
    mant |= 8388608;
    const shift = 14 - e;
    let h2 = mant >>> shift;
    const rem2 = mant & (1 << shift) - 1, half = 1 << shift - 1;
    if (rem2 > half || rem2 === half && h2 & 1) h2++;
    return sign | h2;
  }
  let h = e << 10 | mant >>> 13;
  const rem = mant & 8191;
  if (rem > 4096 || rem === 4096 && h & 1) h++;
  return sign | h;
}
function f32ToF16(src, dst, n = src.length) {
  for (let i = 0; i < n; i++) dst[i] = toHalf(src[i]);
}

// upstream/watercolor-playground/src/engine/gl.ts
var QUAD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
var GL = class {
  gl;
  vs;
  resources = /* @__PURE__ */ new Map();
  constructor(gl) {
    this.gl = gl;
    this.vs = this.compile(gl.VERTEX_SHADER, QUAD_VS);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
  compile(type, src) {
    const { gl } = this;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const numbered = src.split("\n").map((l, i) => `${i + 1}: ${l}`).join("\n");
      throw new Error(`${gl.getShaderInfoLog(s)}
${numbered}`);
    }
    return s;
  }
  program(fs) {
    const { gl } = this;
    const p = gl.createProgram();
    gl.attachShader(p, this.vs);
    gl.attachShader(p, this.compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link failed");
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, info.name);
    }
    return { u, bind: () => gl.useProgram(p) };
  }
  target(w, h, formats, filter) {
    const { gl } = this;
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const tex = [];
    const views = [];
    formats.forEach((f, i) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texStorage2D(gl.TEXTURE_2D, 1, f.internal, w, h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      tex.push(t);
    });
    gl.drawBuffers(formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`framebuffer incomplete: 0x${status.toString(16)}`);
    for (const t of tex) {
      const v = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, v);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      views.push(v);
    }
    const target = { w, h, fbo, tex, views };
    this.clearTarget(target);
    this.resources.set(target, () => {
      gl.deleteFramebuffer(fbo);
      views.forEach((v) => gl.deleteFramebuffer(v));
      tex.forEach((t) => gl.deleteTexture(t));
    });
    return target;
  }
  double(w, h, formats, filter) {
    let a = this.target(w, h, formats, filter);
    let b = this.target(w, h, formats, filter);
    return {
      w,
      h,
      get read() {
        return a;
      },
      get write() {
        return b;
      },
      swap() {
        const t = a;
        a = b;
        b = t;
      }
    };
  }
  clearTarget(t, rect) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    if (rect) this.scissor(rect);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
  }
  scissor(r) {
    const { gl } = this;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(r.x0, r.y0, Math.max(0, r.x1 - r.x0), Math.max(0, r.y1 - r.y0));
  }
  /** Draw the full-screen triangle into `target` (or the canvas), optionally scissored. */
  draw(target, rect, canvasSize) {
    const { gl } = this;
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.w, target.h);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvasSize[0], canvasSize[1]);
    }
    if (rect) this.scissor(rect);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (rect) gl.disable(gl.SCISSOR_TEST);
  }
  /** Upload a CPU image as a texture. The caller owns it (it is not freed by disposeTargets). */
  texture(w, h, f, data, filter) {
    const { gl } = this;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, f.internal, w, h, 0, f.format, f.type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  bindTex(unit, tex) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return unit;
  }
  /** Copy a rectangle between single-texture framebuffers (same format). */
  blit(src, sx, sy, dst, dx, dy, w, h) {
    const { gl } = this;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    gl.blitFramebuffer(sx, sy, sx + w, sy + h, dx, dy, dx + w, dy + h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }
  /**
   * Read a single-attachment float framebuffer (a `Target.views[i]`) as half floats:
   * `channels` (1 or 4) per texel, rows bottom-up (row 0 is y = 0), within `rect`
   * (default: all of it). Reads HALF_FLOAT directly when the driver allows, else
   * FLOAT in bands converted on the CPU.
   */
  readHalf(fb, w, h, channels, rect) {
    const { gl } = this;
    const x0 = rect?.x0 ?? 0, y0 = rect?.y0 ?? 0, rw = (rect?.x1 ?? w) - x0, rh = (rect?.y1 ?? h) - y0;
    const out = new Uint16Array(Math.max(0, rw * rh * channels));
    if (rw <= 0 || rh <= 0) return out;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    const type = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE);
    const format = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT);
    const direct = format === gl.RGBA && type === gl.HALF_FLOAT;
    gl.getError();
    const rows = Math.max(1, Math.floor(4 * 1024 * 1024 / (rw * 4)));
    const band32 = direct ? null : new Float32Array(rw * rows * 4);
    const band16 = direct && channels === 1 ? new Uint16Array(rw * rows * 4) : null;
    for (let y = 0; y < rh; y += rows) {
      const n = Math.min(rows, rh - y);
      if (direct && channels === 4) {
        gl.readPixels(x0, y0 + y, rw, n, gl.RGBA, gl.HALF_FLOAT, out.subarray(y * rw * 4, (y + n) * rw * 4));
        continue;
      }
      let src;
      if (direct) {
        gl.readPixels(x0, y0 + y, rw, n, gl.RGBA, gl.HALF_FLOAT, band16);
        src = band16;
      } else {
        gl.readPixels(x0, y0 + y, rw, n, gl.RGBA, gl.FLOAT, band32);
        if (channels === 4) {
          f32ToF16(band32, out.subarray(y * rw * 4), n * rw * 4);
          continue;
        }
        src = new Uint16Array(n * rw * 4);
        f32ToF16(band32, src, n * rw * 4);
      }
      const base = y * rw;
      for (let i = 0, m = n * rw; i < m; i++) out[base + i] = src[i * 4];
    }
    const err = gl.getError();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (err) throw new Error("This GPU cannot read its paint layers back.");
    return out;
  }
  /** Upload half floats into a texStorage2D texture at (x, y); `format` is RGBA or RED to match it. */
  uploadHalf(tex, x, y, w, h, format, data) {
    const { gl } = this;
    if (w <= 0 || h <= 0) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, format, gl.HALF_FLOAT, data);
  }
  /** Free one target now (a scratch target that should not live until disposeTargets). */
  disposeTarget(t) {
    this.resources.get(t)?.();
    this.resources.delete(t);
  }
  /** Free every target created so far (used on document re-creation). */
  disposeTargets() {
    this.resources.forEach((f) => f());
    this.resources.clear();
  }
};

// upstream/watercolor-playground/src/engine/history.ts
var TILE = 128;
var Pool = class {
  atlas;
  /** One tile per layer, so undo can swap a tile's content without allocating a slot. */
  scratch;
  cols;
  free = [];
  constructor(g, tiles, formats) {
    const maxTex = g.gl.getParameter(g.gl.MAX_TEXTURE_SIZE);
    this.cols = Math.min(tiles, Math.floor(maxTex / TILE));
    const rows = Math.ceil(tiles / this.cols);
    this.atlas = formats.map((f) => g.target(this.cols * TILE, rows * TILE, [f], g.gl.NEAREST));
    this.scratch = formats.map((f) => g.target(TILE, TILE, [f], g.gl.NEAREST));
    for (let i = tiles - 1; i >= 0; i--) this.free.push(i);
  }
  dispose(g) {
    [...this.atlas, ...this.scratch].forEach((t) => g.disposeTarget(t));
  }
};
var History = class {
  /** `groups[i]` lists a pool's layer formats and its capacity in documents' worth of tiles. */
  constructor(g, w, h, groups) {
    this.g = g;
    this.w = w;
    this.h = h;
    this.groups = groups;
    this.allocate();
  }
  pools;
  tilesX;
  tilesY;
  steps = [];
  redoSteps = [];
  maxSteps = 50;
  /** False after undo / redo until the next step begins: the sim settling then is saved only while slots are free. */
  recording = false;
  /** Bumped whenever a step is dropped to make room, so the engine can tell the UI. */
  evictions = 0;
  allocate() {
    this.tilesX = Math.ceil(this.w / TILE);
    this.tilesY = Math.ceil(this.h / TILE);
    const tiles = this.tilesX * this.tilesY;
    this.pools = this.groups.map((gr) => new Pool(this.g, Math.ceil(tiles * gr.documents), gr.formats));
  }
  get canUndo() {
    return this.steps.length > 0;
  }
  get canRedo() {
    return this.redoSteps.length > 0;
  }
  /** Every step, oldest first (applied ones, then undone ones), and how many are applied. */
  entries() {
    const info = (s) => ({ kind: s.kind, label: s.label });
    return { list: [...this.steps.map(info), ...[...this.redoSteps].reverse().map(info)], index: this.steps.length };
  }
  /** The step undo would take back, if any. */
  peekUndo() {
    return this.peek(this.steps);
  }
  /** The step redo would re-apply, if any. */
  peekRedo() {
    return this.peek(this.redoSteps);
  }
  peek(stack) {
    const s = stack[stack.length - 1];
    return s ? { kind: s.kind, label: s.label, boundary: !!s.boundary } : null;
  }
  begin(info, meta) {
    this.clearRedo();
    this.steps.push({ ...info, tiles: this.pools.map(() => /* @__PURE__ */ new Map()), meta });
    this.recording = true;
    while (this.steps.length > this.maxSteps) this.dropOldest();
  }
  /**
   * Record a change of sheet size to `w`×`h`. Earlier steps hold tiles of the old sheet,
   * so they are forgotten; the step itself keeps the old document in `meta`.
   */
  beginBoundary(info, meta, w, h) {
    this.clearRedo();
    for (const s of this.steps) this.release(s);
    this.steps = [{ ...info, tiles: [], meta, boundary: true }];
    this.recording = true;
    this.resize(w, h);
  }
  /** Re-create the tile pools for a `w`×`h` sheet (after a boundary step was crossed). */
  resize(w, h) {
    for (const s of this.steps) {
      this.release(s);
      s.tiles = [];
    }
    for (const s of this.redoSteps) {
      this.release(s);
      s.tiles = [];
    }
    this.dispose();
    this.w = w;
    this.h = h;
    this.allocate();
    for (const s of [...this.steps, ...this.redoSteps]) if (!s.boundary) s.tiles = this.pools.map(() => /* @__PURE__ */ new Map());
  }
  /** Save not-yet-saved tiles of `rect` (document texels) of pool `p` before they change. */
  protect(p, rect, layers) {
    const step = this.steps[this.steps.length - 1];
    if (!step) return;
    if (step.boundary) return;
    const pool = this.pools[p], saved = step.tiles[p];
    const tx0 = Math.max(0, Math.floor(rect.x0 / TILE)), tx1 = Math.min(this.tilesX - 1, Math.floor((rect.x1 - 1) / TILE));
    const ty0 = Math.max(0, Math.floor(rect.y0 / TILE)), ty1 = Math.min(this.tilesY - 1, Math.floor((rect.y1 - 1) / TILE));
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const id = ty * this.tilesX + tx;
        if (saved.has(id)) continue;
        const slot = this.recording ? this.allocSlot(pool) : pool.free.pop();
        if (slot === void 0) return;
        saved.set(id, slot);
        this.copyTile(pool, id, slot, layers, true);
      }
    }
  }
  /**
   * Restore the last step. `layers[p][i]` lists every framebuffer that should receive
   * layer i of pool p (both halves of a ping-pong pair; the first is read from when the
   * current content is saved for redo). `metaNow` is the engine state to come back to
   * on redo. Returns the step's meta and the document rect that changed.
   */
  undo(layers, metaNow) {
    return this.swap(this.steps, this.redoSteps, layers, metaNow);
  }
  /** Re-apply the last undone step. */
  redo(layers, metaNow) {
    return this.swap(this.redoSteps, this.steps, layers, metaNow);
  }
  /**
   * Undo and redo are the same move in opposite directions: pop a step from `from`,
   * swap the content of each of its tiles with what is on the sheet now (through a
   * scratch tile, so nothing is allocated and no other step can be lost), and push
   * the step, now holding the way back, onto `to`.
   */
  swap(from, to, layers, metaNow) {
    const step = from.pop();
    if (!step) return null;
    this.recording = false;
    const info = { kind: step.kind, label: step.label };
    if (step.boundary) {
      for (const s of to) this.release(s);
      to.length = 0;
      to.push({ ...info, tiles: [], meta: metaNow, boundary: true });
      return { meta: step.meta, rect: null, info };
    }
    const back = { ...info, tiles: step.tiles, meta: metaNow };
    let rect = null;
    step.tiles.forEach((saved, p) => {
      const pool = this.pools[p];
      for (const [id, slot] of saved) {
        const tx = id % this.tilesX, ty = Math.floor(id / this.tilesX);
        const w = Math.min(TILE, this.w - tx * TILE), h = Math.min(TILE, this.h - ty * TILE);
        const sx = slot % pool.cols * TILE, sy = Math.floor(slot / pool.cols) * TILE;
        layers[p].forEach((fbs, i) => {
          const atlas = pool.atlas[i].views[0], scratch = pool.scratch[i].views[0];
          this.g.blit(fbs[0], tx * TILE, ty * TILE, scratch, 0, 0, w, h);
          for (const fb of fbs) this.g.blit(atlas, sx, sy, fb, tx * TILE, ty * TILE, w, h);
          this.g.blit(scratch, 0, 0, atlas, sx, sy, w, h);
        });
        const r = { x0: tx * TILE, y0: ty * TILE, x1: tx * TILE + w, y1: ty * TILE + h };
        rect = rect ? { x0: Math.min(rect.x0, r.x0), y0: Math.min(rect.y0, r.y0), x1: Math.max(rect.x1, r.x1), y1: Math.max(rect.y1, r.y1) } : r;
      }
    });
    to.push(back);
    return { meta: step.meta, rect, info };
  }
  /**
   * A free slot of `pool`, making room if needed: the oldest undo steps go first (the
   * step being recorded never does), then redo steps, newest first. Only recording
   * allocates; undo and redo swap tiles in place.
   */
  allocSlot(pool) {
    while (!pool.free.length) {
      if (this.steps.length > 1) this.release(this.steps.shift());
      else if (this.redoSteps.length) this.release(this.redoSteps.pop());
      else break;
      this.evictions++;
    }
    return pool.free.pop();
  }
  dropOldest() {
    const s = this.steps.shift();
    if (s) this.release(s);
  }
  /** Forget the redo stack (after an undone step should not come back). */
  discardRedo() {
    this.clearRedo();
  }
  /** Free the atlases (when the document is replaced without disposing every target). */
  dispose() {
    this.pools.forEach((p) => p.dispose(this.g));
  }
  /** Forget everything (the document was replaced). */
  reset() {
    for (const s of this.steps) this.release(s);
    this.steps = [];
    this.clearRedo();
  }
  clearRedo() {
    for (const s of this.redoSteps) this.release(s);
    this.redoSteps = [];
  }
  release(s) {
    s.tiles.forEach((saved, p) => {
      for (const slot of saved.values()) this.pools[p].free.push(slot);
    });
  }
  copyTile(pool, id, slot, layers, save) {
    const tx = id % this.tilesX * TILE, ty = Math.floor(id / this.tilesX) * TILE;
    const sx = slot % pool.cols * TILE, sy = Math.floor(slot / pool.cols) * TILE;
    const w = Math.min(TILE, this.w - tx), h = Math.min(TILE, this.h - ty);
    layers.forEach((fb, i) => {
      const atlas = pool.atlas[i].views[0];
      if (save) this.g.blit(fb, tx, ty, atlas, sx, sy, w, h);
      else this.g.blit(atlas, sx, sy, fb, tx, ty, w, h);
    });
  }
};

// upstream/watercolor-playground/src/engine/papers.ts
var PAPERS = [
  { id: "cold", name: "Cold Press", hint: "Medium tooth, natural white: the all-round watercolour sheet", kind: 0, tint: "#f6f3ec", fleck: "#8a8070", bump: 1, mottle: 0.05 },
  { id: "hot", name: "Hot Press", hint: "Pressed smooth and bright: crisp edges, little granulation", kind: 1, tint: "#f8f7f3", fleck: "#8a8478", bump: 0.6, mottle: 0.04 },
  { id: "rough", name: "Rough", hint: "Deep, knobbly tooth: dry brush breaks up, pigment pools in the hollows", kind: 2, tint: "#f5f1e8", fleck: "#857a68", bump: 0.8, mottle: 0.06 },
  { id: "khadi", name: "Khadi", hint: "Handmade cotton rag: lumpy, cream, with fibres and specks", kind: 3, tint: "#efe7d6", fleck: "#6d5f4a", bump: 1, mottle: 0.12 },
  { id: "washi", name: "Washi", hint: "Japanese kozo: smooth, cloudy, with long silky fibres", kind: 4, tint: "#f1ece0", fleck: "#7a6a52", bump: 0.8, mottle: 0.14 },
  { id: "laid", name: "Laid", hint: "Ingres-style laid lines with chain lines every inch", kind: 5, tint: "#f2ebdb", fleck: "#8a7c64", bump: 1, mottle: 0.05 },
  { id: "canvas", name: "Canvas", hint: "Primed cotton canvas board: a fine plain weave", kind: 6, tint: "#f3efe6", fleck: "#8a8070", bump: 1, mottle: 0.04 },
  { id: "toned", name: "Toned Sand", hint: "Mi-Teintes-style honeycomb tooth on a warm tan sheet", kind: 7, tint: "#d9c8a6", fleck: "#6e5f45", bump: 1, mottle: 0.06 },
  { id: "kraft", name: "Kraft", hint: "Recycled brown kraft: smooth, streaky, flecked", kind: 8, tint: "#b99872", fleck: "#4e3b28", bump: 0.8, mottle: 0.12 },
  { id: "cellulose", name: "Student", hint: "Wood-pulp student paper: a regular machine-pressed texture", kind: 9, tint: "#f7f7f4", fleck: "#8a8a84", bump: 1, mottle: 0.03 }
];
var DEFAULT_PAPER = PAPERS[0];
function linearRGB(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return [f(n >> 16 & 255), f(n >> 8 & 255), f(n & 255)];
}

// upstream/watercolor-playground/src/engine/spectralData.ts
var SPECTRAL_EPSILON = 1e-4;
var PRIMARIES = [[0.96853629, 0.51567122, 0.02055257, 0.03147571, 0.49108579, 0.97901834], [0.96855103, 0.5401552, 0.02059936, 0.03146636, 0.46944057, 0.97901649], [0.96859338, 0.62645502, 0.02062723, 0.03140624, 0.4016578, 0.97901118], [0.96877345, 0.75595012, 0.02073387, 0.03119611, 0.2449042, 0.97892146], [0.96942204, 0.92826996, 0.02114202, 0.03053888, 0.0682688, 0.97858555], [0.97143709, 0.97223624, 0.02233154, 0.02856855, 0.02732883, 0.97743705], [0.97541862, 0.98616174, 0.02556857, 0.02459485, 0.013606, 0.97428075], [0.98074186, 0.98955255, 0.03330189, 0.0192952, 0.01000187, 0.96663223], [0.98580992, 0.98676237, 0.05185294, 0.01423112, 0.01284127, 0.94822893], [0.98971194, 0.97312575, 0.10087639, 0.01033111, 0.02636635, 0.89937713], [0.99238027, 0.91944277, 0.24000413, 765876e-8, 0.07058713, 0.76070164], [0.99409844, 0.32564851, 0.53589066, 593693e-8, 0.70421692, 0.4642044], [0.995172, 0.13820628, 0.79874659, 485616e-8, 0.85473994, 0.20123039], [0.99576545, 0.05015143, 0.91186529, 426186e-8, 0.95081565, 0.08808402], [0.99593552, 0.02912336, 0.95399623, 409039e-8, 0.9717037, 0.04592894], [0.99564041, 0.02421691, 0.97137099, 438375e-8, 0.97651888, 0.02860373], [0.99464769, 0.02660696, 0.97939505, 537525e-8, 0.97429245, 0.02060067], [0.99229579, 0.03407586, 0.98345207, 772962e-8, 0.97012917, 0.01656701], [0.98638762, 0.04835936, 0.98553736, 0.0136612, 0.9425863, 0.01451549], [0.96829712, 1172e-7, 0.98648905, 0.03181352, 0.99989207, 0.01357964], [0.89228016, 8554e-8, 0.98674535, 0.10791525, 0.99989891, 0.01331243], [0.53740239, 0.85267882, 0.98657555, 0.46249516, 0.13823139, 0.01347661], [0.15360445, 0.93188793, 0.98611877, 0.84604333, 0.06968113, 0.01387181], [0.05705719, 0.94810268, 0.98559942, 0.94275572, 0.05628787, 0.01435472], [0.03126539, 0.94200977, 0.98507063, 0.96860996, 0.06111561, 0.01479836], [0.02205445, 0.91478045, 0.98460039, 0.97783966, 0.08987709, 0.0151525], [0.01802271, 0.87065445, 0.98425301, 0.98187757, 0.13656016, 0.01540513], [0.0161346, 0.78827548, 0.98403909, 0.98377315, 0.22169624, 0.01557233], [0.01520947, 0.65738359, 0.98388535, 0.98470202, 0.32176956, 0.0156571], [0.01475977, 0.59909403, 0.98376116, 0.98515481, 0.36157329, 0.01571025], [0.01454263, 0.56817268, 0.98368246, 0.98537114, 0.4836192, 0.01571916], [0.01444459, 0.54031997, 0.98365023, 0.98546685, 0.46488579, 0.01572133], [0.01439897, 0.52110241, 0.98361309, 0.98550011, 0.47440306, 0.01572502], [0.0143762, 0.51041094, 0.98357259, 0.98551031, 0.4857699, 0.01571717], [0.01436343, 0.50526577, 0.98353856, 0.98550741, 0.49267971, 0.01571905], [0.01435687, 0.5025508, 0.98351247, 0.98551323, 0.49625685, 0.01571059], [0.0143537, 0.50126452, 0.98350101, 0.98551563, 0.49807754, 0.01569728], [0.01435408, 0.50083021, 0.98350852, 0.98551547, 0.49889859, 0.0157002]];
var BASIS = [[0.1441295, 0.1442537, 0.1447023, 0.1481238, 0.1558969, 0.1598567, 0.1620447, 0.1627555, 0.1616249, 0.1577825, 0.1510664, 0.1434845, 0.1548815, 0.1665376, 0.1732235, 0.176503, 0.1775172, 0.1768919, 0.1748587, 0.1783071, 0.17098, 0.1527153, 0.1627231, 0.169401, 0.1714174, 0.170287, 0.1680602, 0.1648873, 0.162965, 0.1626282, 0.159549, 0.1605975, 0.1607086, 0.1606138, 0.1605312, 0.1604933, 0.1604751, 0.160461], [-0.2038064, -0.203989, -0.2047454, -0.2096147, -0.2221909, -0.229624, -0.2342462, -0.2354314, -0.2303617, -0.2137209, -0.1783547, -0.124576, -0.08767601, -0.06654336, -0.05408394, -0.04631953, -0.04068168, -0.03551027, -0.02914774, -0.01869558, 0.01093349, 0.05936064, 0.1243476, 0.151563, 0.1619576, 0.1663112, 0.1683766, 0.1696986, 0.171131, 0.1718488, 0.1723758, 0.1726696, 0.172894, 0.1730376, 0.1731037, 0.1731485, 0.1731795, 0.1731822], [0.03137849, 0.03651497, 0.05369401, 0.09161207, 0.1575574, 0.1842324, 0.1949895, 0.1940139, 0.181434, 0.1530233, 0.09984866, -0.09188325, -0.1765157, -0.2432063, -0.2743489, -0.2876131, -0.2893418, -0.2831437, -0.2674148, -0.3019731, -0.2652804, 0.04536814, 0.1224234, 0.1512875, 0.1570717, 0.1463656, 0.128849, 0.1015794, 0.07210673, 0.06066822, 0.0405239, 0.04040221, 0.03731743, 0.03480428, 0.03341753, 0.03269546, 0.03233622, 0.03218968], [0.3475249, 0.3394636, 0.3120142, 0.2222812, 0.02525531, -0.07617525, -0.131711, -0.1551115, -0.1569514, -0.1445308, -0.1209759, 0.1224517, 0.04911107, -0.01336119, -0.05756325, -0.0821194, -0.0923594, -0.09218955, -0.0876826, -0.1097293, -0.08213999, -0.2512941, -0.2629964, -0.2346993, -0.1994343, -0.1372833, -0.07003431, 0.01097949, 0.07361673, 0.09292193, 0.1495078, 0.1393326, 0.1419586, 0.1459523, 0.1484407, 0.1497109, 0.1503627, 0.1506628], [0.06142204, 0.05786618, 0.04493868, -1667544e-9, -0.1239341, -0.18922, -0.2092335, -0.1813051, -0.09951376, 0.04750551, 0.2508217, 0.4173112, 0.3464263, 0.2114988, 0.1065638, 0.0396658, 1179382e-9, -0.02244844, -0.04379864, -0.2757395, -0.4358296, 2079004e-9, 0.08929734, 0.1616104, 0.1808936, 0.1600107, 0.1229764, 0.06541057, -1589698e-9, -0.02956237, -0.06381081, -0.07050402, -0.07924397, -0.08523274, -0.08834905, -0.09000503, -0.09082922, -0.09112351], [-0.2849056, -0.2809993, -0.2670309, -0.2146758, -0.04397425, 0.07688784, 0.1561441, 0.1960707, 0.2022741, 0.1829012, 0.1568899, 0.1352822, 0.1607311, 0.1282205, 0.08742798, 0.05524357, 0.03074158, 7401419e-9, -0.02492709, -0.144013, -0.2534114, -0.279643, -0.284807, -0.2400265, -0.1937673, -0.1278778, -0.06158691, 0.0106791, 0.06228573, 0.07793386, 0.1189043, 0.1120231, 0.1139095, 0.1167035, 0.118432, 0.119318, 0.1197796, 0.1199808], [-0.04867795, -0.03848097, -6388283e-9, 6091587e-10, -0.0367139, -0.0675538, -0.07838973, -0.06227753, -0.01207089, 0.08113584, 0.2171174, 0.1783848, 0.06910126, -0.09273659, -0.1425212, -0.1316225, -0.07574946, 0.0125239, 0.1328408, -0.1632446, 0.05201528, 0.7089535, 0.1776335, -0.1592273, -0.2833049, -0.2661033, -0.1976904, -0.09221338, -0.02023599, -4615753e-9, 0.08051684, 0.05602729, 0.05512528, 0.058801, 0.06145249, 0.06280478, 0.06355499, 0.06393252]];
var DISPLAY_BANDS = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32];
var DISPLAY_RGB_WEIGHTS = [[7598756e-9, 0.0144316, 0.02304203], [-0.07190809, -0.05764169, 0.1207272], [0.299773, 0.0127048, 0.3249726], [-0.2579063, -0.06517872, 0.4461339], [0.07037487, 0.05889296, 0.1350291], [-0.2104469, 0.1285821, 0.09775973], [-0.02718884, 0.2208098, -0.09346024], [-0.3172512, 0.4457301, 0.04248862], [0.2293731, 0.1134161, -0.06150663], [0.1930991, 0.1395861, -0.01283952], [0.5274069, 0.03838932, -0.02348521], [0.3899227, 0.07193636, 0.01268301], [-0.165677, -0.2589753, -0.01230862], [0.5972293, 0.3119106, -548141e-8], [-0.197781, 0.08099158, 0.05785604], [-0.06596648, -0.2556352, -0.05165295]];

// upstream/watercolor-playground/src/engine/spectral.ts
var COEFFS = 7;
var uncompand = (x) => x < 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
function hexToRgb(hex) {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}
function reflectance(srgb) {
  let [r, g, b] = srgb.map(uncompand);
  const w = Math.min(r, g, b);
  r -= w;
  g -= w;
  b -= w;
  const c = Math.min(g, b), m = Math.min(r, b), y = Math.min(r, g);
  const rr = Math.min(Math.max(0, r - b), Math.max(0, r - g));
  const gg = Math.min(Math.max(0, g - b), Math.max(0, g - r));
  const bb = Math.min(Math.max(0, b - g), Math.max(0, b - r));
  return PRIMARIES.map((k) => Math.max(SPECTRAL_EPSILON, w + c * k[0] + m * k[1] + y * k[2] + rr * k[3] + gg * k[4] + bb * k[5]));
}
function pigmentFromHex(hex) {
  const absorbance = reflectance(hexToRgb(hex)).map((v) => -Math.log(v));
  const coeffs = new Float32Array(COEFFS);
  for (let k = 0; k < COEFFS; k++) {
    let s = 0;
    for (let i = 0; i < absorbance.length; i++) s += BASIS[k][i] * absorbance[i];
    coeffs[k] = s;
  }
  return { coeffs, white: 0 };
}
var WHITE_GOUACHE = { coeffs: new Float32Array(COEFFS), white: 1 };
function displayBasisGLSL() {
  const f = (v) => Number.isInteger(v) ? v.toFixed(1) : v.toPrecision(7);
  const lines = [];
  DISPLAY_BANDS.forEach((band, i) => {
    const b = BASIS.map((v) => v[band]);
    const w = DISPLAY_RGB_WEIGHTS[i];
    lines.push(
      `  tr = exp(-max(dot(a, vec4(${b.slice(0, 4).map(f).join(",")})) + dot(b, vec3(${b.slice(4, 7).map(f).join(",")})), 0.0));
  rgb += tr * vec3(${w.map(f).join(",")});`
    );
  });
  return lines.join("\n");
}

// upstream/watercolor-playground/src/engine/shaders.ts
var HEADER = `#version 300 es
precision highp float;
in vec2 vUv;
`;
var splatFS = `${HEADER}
layout(location=0) out vec4 o0;
layout(location=1) out vec4 o1;
uniform float uAspect, uRadius, uHardness;
uniform vec2 uPoint;
uniform vec4 uColor0, uColor1;
void main(){
  vec2 p = vUv - uPoint; p.x *= uAspect;
  float d = dot(p, p) / (uRadius * uRadius);
  float f = exp(-pow(d, uHardness));
  o0 = uColor0 * f;
  o1 = uColor1 * f;
}`;
var stampFS = `${HEADER}
layout(location=0) out vec4 o0;
layout(location=1) out vec4 o1;
uniform sampler2D uTip, uPaper;
uniform float uAspect, uRadius, uTipAspect, uRound, uGrain, uGrainThr, uRim;
uniform vec2 uPoint, uAxis;
uniform vec4 uColor0, uColor1;
void main(){
  vec2 p = vUv - uPoint; p.x *= uAspect;
  vec2 q = vec2(dot(p, uAxis), dot(p, vec2(-uAxis.y, uAxis.x))) / uRadius;
  q.y /= uTipAspect;
  if (abs(q.x) > 1.0 || abs(q.y) > 1.0) discard;
  float t = texture(uTip, q * 0.5 + 0.5).r;
  float d = dot(q, q);
  float round = 1.0 - smoothstep(0.15, 1.0, d);
  float f = mix(t, round, uRound);
  // hard rim (materials-bench change; uRim 0 = upstream): a loaded brush on dry paper leaves a puddle with a sharp
  // boundary, so the footprint's faint fringe is cut and its faint interior raised; the outline follows the tip
  float hard = smoothstep(0.1, 0.18, f);
  f = mix(f, max(f, 0.35) * hard, uRim);
  float h = texture(uPaper, vUv).g;
  f *= mix(1.0, smoothstep(uGrainThr - 0.08, uGrainThr + 0.08, h), uGrain);
  o0 = uColor0 * f;
  o1 = uColor1 * f;
}`;
var advectVelocityFS = `${HEADER}
out vec4 o;
uniform sampler2D uVelocity, uWet;
uniform vec2 uTexel;
uniform float uDt, uDissipation;
void main(){
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uTexel;
  vec2 vel = texture(uVelocity, coord).xy * uDissipation;
  float w = texture(uWet, vUv).x;
  o = vec4(vel * smoothstep(0.005, 0.2, w), 0.0, 1.0);
}`;
var divergenceFS = `${HEADER}
out vec4 o;
uniform sampler2D uVelocity; uniform vec2 uTexel;
void main(){
  float L = texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uVelocity, vUv - vec2(0.0, uTexel.y)).y;
  float T = texture(uVelocity, vUv + vec2(0.0, uTexel.y)).y;
  o = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`;
var pressureFS = `${HEADER}
out vec4 o;
uniform sampler2D uPressure, uDivergence; uniform vec2 uTexel;
void main(){
  float L = texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  o = vec4((L + R + B + T - texture(uDivergence, vUv).x) * 0.25, 0.0, 0.0, 1.0);
}`;
var gradientSubtractFS = `${HEADER}
out vec4 o;
uniform sampler2D uPressure, uVelocity; uniform vec2 uTexel;
void main(){
  float L = texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  o = vec4(texture(uVelocity, vUv).xy - 0.5 * vec2(R - L, T - B), 0.0, 1.0);
}`;
var curlFS = `${HEADER}
out vec4 o;
uniform sampler2D uVelocity; uniform vec2 uTexel;
void main(){
  float L = texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).y;
  float R = texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).y;
  float B = texture(uVelocity, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture(uVelocity, vUv + vec2(0.0, uTexel.y)).x;
  o = vec4(0.5 * ((R - L) - (T - B)), 0.0, 0.0, 1.0);
}`;
var vorticityFS = `${HEADER}
out vec4 o;
uniform sampler2D uVelocity, uCurl;
uniform vec2 uTexel; uniform float uCurlAmount, uDt;
void main(){
  float L = texture(uCurl, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uCurl, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uCurl, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture(uCurl, vUv + vec2(0.0, uTexel.y)).x;
  float C = texture(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 1e-4;
  force *= uCurlAmount * C * vec2(1.0, -1.0);
  o = vec4(clamp(texture(uVelocity, vUv).xy + force * uDt, -1000.0, 1000.0), 0.0, 1.0);
}`;
var scaleFS = `${HEADER}
out vec4 o;
uniform sampler2D uTex; uniform float uValue;
void main(){ o = texture(uTex, vUv) * uValue; }`;
var wetMaskFS = `${HEADER}
out vec4 o;
uniform sampler2D uWet;
uniform vec2 uBlock;        // one output texel, in wet-texture uv
uniform float uThreshold;
void main(){
  vec2 base = vUv - uBlock * 0.5;
  float m = 0.0;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    vec2 p = base + uBlock * (vec2(float(x), float(y)) + 0.5) / 8.0;
    m = max(m, texture(uWet, p).r);
  }
  o = vec4(m > uThreshold ? 1.0 : 0.0, 0.0, 0.0, 1.0);
}`;
var advectWetFS = `${HEADER}
out vec4 o;
uniform sampler2D uVelocity, uWet;
uniform vec2 uSimTexel, uTexel;
uniform float uDt, uDecay, uSpread;
uniform float uPin, uPinLo, uPinHi;   // pinned wet front (materials-bench change; uPin 0 = upstream)
uniform float uPinExact;             // 1: pinned, sample neighbours one texel away (see below)
float wetArea(float x){ return smoothstep(uPinLo, uPinHi, x); }
void main(){
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uSimTexel * 0.6;
  float w = texture(uWet, coord).x;
  // upstream samples neighbours 1.6 texels away, a blend of two texels. Pinned, at the rim that blend mixes dry paper
  // into a sample still counted as wet, so the rim's water is pulled down and nothing receives it: the pinned area
  // loses water faster than the set drying. uPinExact samples one texel away, so each exchange is between two texels
  // and water is conserved (materials-bench change; 0 = as first pinned)
  vec2 b = uTexel * mix(1.6, 1.0, uPin * uPinExact);
  float n0 = texture(uWet, coord + vec2(b.x, 0.0)).x, n1 = texture(uWet, coord - vec2(b.x, 0.0)).x;
  float n2 = texture(uWet, coord + vec2(0.0, b.y)).x, n3 = texture(uWet, coord - vec2(0.0, b.y)).x;
  // upstream: water spreads into every neighbour, dry paper included, so a wash's wet front creeps outward
  // and blurs; pinned: it averages only over neighbours inside the wet area (dry paper does not draw it in)
  float k0 = mix(1.0, wetArea(n0), uPin), k1 = mix(1.0, wetArea(n1), uPin);
  float k2 = mix(1.0, wetArea(n2), uPin), k3 = mix(1.0, wetArea(n3), uPin);
  float kk = k0 + k1 + k2 + k3;
  float n = kk > 1e-4 ? (n0 * k0 + n1 * k1 + n2 * k2 + n3 * k3) / kk : w;
  float spread = uSpread * kk * 0.25;
  float wo = mix(w, n, spread);
  // pinned: a texel outside the wet area stays as it was (only a brush wets dry paper)
  float here = texture(uWet, vUv).x;
  wo = mix(wo, mix(here, wo, wetArea(here)), uPin);
  o = vec4(wo * uDecay, 0.0, 0.0, 1.0);
}`;
var advectInkFS = `${HEADER}
layout(location=0) out vec4 oA;
layout(location=1) out vec4 oB;
uniform sampler2D uVelocity, uInkA, uInkB, uWet;
uniform vec2 uSimTexel, uTexel;
uniform float uDt, uBleed, uEdge, uAspect, uKeep;
uniform vec3 uBrush;  // x, y, radius (radius <= 0: no brush down)

float mobility(float w){ return smoothstep(0.02, 0.45, w); }

void face(vec2 off, float w, float m, vec4 A, vec4 B, float diffusion, float edge,
          inout vec4 dA, inout vec4 dB){
  vec2 uv = vUv + off;
  float wn = texture(uWet, uv).x;
  float g = m * mobility(wn);
  if (g <= 0.0) return;
  vec4 An = texture(uInkA, uv), Bn = texture(uInkB, uv);
  float d = diffusion * g;
  // positive: water (and pigment) drifts from this texel toward the drier neighbour
  float e = clamp(edge * (w - wn), -0.08, 0.08) * g;
  dA += d * (An - A) - (e > 0.0 ? e * A : e * An);
  dB += d * (Bn - B) - (e > 0.0 ? e * B : e * Bn);
}

void main(){
  float w = texture(uWet, vUv).x;
  float m = mobility(w);
  vec4 A = texture(uInkA, vUv), B = texture(uInkB, vUv);
  if (m < 0.002){ oA = A * uKeep; oB = B * uKeep; return; }

  vec2 vel = texture(uVelocity, vUv).xy;
  vec2 coord = vUv - uDt * vel * uSimTexel * m;
  vec4 a = mix(A, texture(uInkA, coord), m);
  vec4 b = mix(B, texture(uInkB, coord), m);

  float brush = 0.0;
  if (uBrush.z > 0.0){
    vec2 d = vUv - uBrush.xy; d.x *= uAspect;
    brush = exp(-dot(d, d) / (uBrush.z * uBrush.z));
  }
  float diffusion = clamp(uBleed * (0.25 + 1.3 * brush) * 0.3, 0.0, 0.15);
  vec4 dA = vec4(0.0), dB = vec4(0.0);
  face(vec2( uTexel.x, 0.0), w, m, A, B, diffusion, uEdge, dA, dB);
  face(vec2(-uTexel.x, 0.0), w, m, A, B, diffusion, uEdge, dA, dB);
  face(vec2(0.0,  uTexel.y), w, m, A, B, diffusion, uEdge, dA, dB);
  face(vec2(0.0, -uTexel.y), w, m, A, B, diffusion, uEdge, dA, dB);

  // no clamping: basis coefficients are signed (only the spectrum they encode is positive)
  oA = (a + dA) * uKeep;
  oB = vec4((b + dB).rgb, max(b.a + dB.a, 0.0)) * uKeep;
}`;
// pool (materials-bench change; a separate pass, run only when params.pool > 0, so with it off the engine is upstream
// exactly): water standing in a puddle mixes its pigment quickly, so a stroke's pigment evens out across it instead
// of keeping the dome that overlapping dabs lay. Pure diffusion on the ink as advectInkFS left it: each face exchanges at the lower of its two texels'
// rates (so pigment is moved, never made, and never enters paper drier than the puddle), at most 0.15 a face, so a
// texel keeps at least 0.4 of what it holds and the pass cannot amplify anything. (Folding this into advectInkFS's
// own diffusion was unstable: there the diffusion is taken from the field before advection while advection has
// already moved it, so a large rate gives a texel a negative weight.)
var poolFS = `${HEADER}
layout(location=0) out vec4 oA;
layout(location=1) out vec4 oB;
uniform sampler2D uInkA, uInkB, uWet;
uniform vec2 uTexel;
uniform float uPool;
float rate(float w){ return min(uPool * smoothstep(0.1, 0.4, w), 0.15); }
void main(){
  float r = rate(texture(uWet, vUv).x);
  vec4 A = texture(uInkA, vUv), B = texture(uInkB, vUv);
  if (r <= 0.0){ oA = A; oB = B; return; }
  vec4 dA = vec4(0.0), dB = vec4(0.0);
  vec2 offs[4] = vec2[4](vec2(uTexel.x, 0.0), vec2(-uTexel.x, 0.0), vec2(0.0, uTexel.y), vec2(0.0, -uTexel.y));
  for (int i = 0; i < 4; i++){
    vec2 uv = vUv + offs[i];
    float d = min(r, rate(texture(uWet, uv).x));
    dA += d * (texture(uInkA, uv) - A);
    dB += d * (texture(uInkB, uv) - B);
  }
  oA = A + dA;
  oB = vec4((B + dB).rgb, max(B.a + dB.a, 0.0));
}`;
var settleFS = `${HEADER}
layout(location=0) out vec4 oA;
layout(location=1) out vec4 oB;
uniform sampler2D uInkA, uInkB;
uniform float uSettle;
void main(){
  vec4 A = texture(uInkA, vUv), B = texture(uInkB, vUv);
  float keep = 1.0 - (1.0 - exp(-2.2 * B.a)) * uSettle;
  oA = A * uSettle * keep;
  oB = vec4(B.rgb * uSettle * keep, 0.0);
}`;
var bleachFS = `${HEADER}
layout(location=0) out vec4 oA;
layout(location=1) out vec4 oB;
uniform sampler2D uInkB;
uniform float uSettle;
void main(){
  float keep = 1.0 - (1.0 - exp(-2.2 * texture(uInkB, vUv).a)) * uSettle;
  oA = vec4(keep);
  oB = vec4(keep);
}`;
var liftFS = `${HEADER}
layout(location=0) out vec4 o0;
layout(location=1) out vec4 o1;
uniform float uAspect, uRadius, uAmount;
uniform vec2 uPoint;
void main(){
  vec2 p = vUv - uPoint; p.x *= uAspect;
  float f = uAmount * exp(-pow(dot(p, p) / (uRadius * uRadius), 2.0));
  o0 = vec4(f);
  o1 = vec4(f);
}`;
var paperFieldFS = `${HEADER}
out vec4 o;
uniform vec2 uRes, uOffset;   // target size and where it sits on the sheet (texels)
uniform float uScale;         // units per texel
uniform float uSeed;
uniform int uKind;
const float PI = 3.14159265;

uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float hash(vec2 c, float salt){
  ivec2 i = ivec2(floor(c));
  return float(pcg(uint(i.x) + pcg(uint(i.y) + pcg(uint(salt) + uint(uSeed * 7919.0))))) * (1.0 / 4294967296.0);
}
vec2 hash2(vec2 c, float salt){ return vec2(hash(c, salt), hash(c, salt + 1.0)); }
float vnoise(vec2 p, float salt){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i, salt), hash(i + vec2(1.0, 0.0), salt), f.x),
             mix(hash(i + vec2(0.0, 1.0), salt), hash(i + vec2(1.0, 1.0), salt), f.x), f.y);
}
// normalised to 0..1; each octave rotated so the lattice never shows
float fbm(vec2 p, int oct, float salt){
  float v = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 6; i++){
    if (i >= oct) break;
    v += a * vnoise(p, salt + float(i) * 13.0); n += a;
    p = mat2(0.8, -0.6, 0.6, 0.8) * p * 2.03 + 17.1; a *= 0.5;
  }
  return v / n;
}
// distances to the nearest and second-nearest of a jittered lattice of points
vec2 cells(vec2 p, float jitter, float salt){
  vec2 i = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    vec2 c = vec2(x, y);
    float d = length(c + 0.5 + (hash2(i + c, salt) - 0.5) * jitter - f);
    if (d < d1){ d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return vec2(d1, d2);
}
// Rounded hills of random size and height scattered on a jittered grid; never polygonal
// like cells, because neighbouring hills simply add up. Roughly 0..1.
float blobs(vec2 p, float salt){
  vec2 i = floor(p), f = fract(p);
  float h = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    vec2 c = vec2(x, y);
    vec4 r = vec4(hash2(i + c, salt), hash2(i + c, salt + 2.0));
    vec2 d = c + r.xy - f;
    float rad = 0.35 + 0.4 * r.z;
    h += (0.5 + 0.5 * r.w) * exp(-dot(d, d) / (rad * rad));
  }
  return h * 0.75;
}
float segment(vec2 p, vec2 a, vec2 b){
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
// Thin strands scattered over a grid of 'cell' units, up to 'len' cells long and 'width'
// units wide; returns the coverage of the nearest. 'along' lines them up with x, the
// way a paper machine lays its fibres; 'density' is the share of grid slots that hold one.
float fibres(vec2 p, float cell, float len, float width, float density, float along, float salt){
  p /= cell;
  vec2 i = floor(p);
  float cov = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++){
    vec2 c = i + vec2(x, y);
    for (int k = 0; k < 2; k++){
      float s = salt + float(k) * 31.0;
      vec4 h = vec4(hash2(c, s), hash2(c, s + 2.0));
      if (h.w < density){
        float a = (h.z - 0.5) * PI * (1.0 - along);
        vec2 d = vec2(cos(a), sin(a)) * len * (0.35 + 0.65 * hash(c, s + 4.0)) * 0.5;
        float dist = segment(p, c + h.xy - d, c + h.xy + d) * cell;
        cov = max(cov, (1.0 - smoothstep(width * 0.5, width * 0.5 + 0.9, dist)) * (0.55 + 0.45 * hash(c, s + 5.0)));
      }
    }
  }
  return cov;
}
// small round specks: coverage of the nearest, 'density' of grid slots hold one
float specks(vec2 p, float cell, float radius, float density, float salt){
  vec2 i = floor(p / cell), f = p / cell - i;
  float cov = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    vec2 c = vec2(x, y);
    if (hash(i + c, salt + 2.0) < density){
      float r = radius * (0.4 + 0.6 * hash(i + c, salt + 3.0));
      float d = length(c + hash2(i + c, salt) - f) * cell;
      cov = max(cov, 1.0 - smoothstep(r * 0.6, r + 0.6, d));
    }
  }
  return cov;
}
// distance to the nearest centre of a hexagonal lattice with spacing 1
float hexDist(vec2 p){
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
  return min(length(a), length(b));
}
vec2 warp(vec2 p, float freq, float amount, float salt){
  return p + (vec2(fbm(p * freq, 3, salt), fbm(p * freq, 3, salt + 50.0)) - 0.5) * amount;
}

// Cold press: rounded, irregular bumps of mixed size (~0.5-2 mm) over a fine felt.
vec3 coldPress(vec2 p){
  vec2 q = warp(p, 0.02, 10.0, 100.0);
  float hills = blobs(q / 11.0, 110.0) * 0.6 + blobs(q / 5.5, 115.0) * 0.4;
  float h = hills * 0.5 + fbm(q * 0.09, 5, 120.0) * 0.38 + vnoise(p * 0.5, 130.0) * 0.12;
  return vec3(0.5 + (h - 0.5) * 1.3, fbm(p * 0.012, 4, 140.0), 0.5);
}
// Hot press: pressed nearly flat; only a faint felt and the fibres show.
vec3 hotPress(vec2 p){
  float h = fbm(p * 0.06, 4, 200.0) * 0.6 + vnoise(p * 0.4, 210.0) * 0.25 + fibres(p, 16.0, 2.5, 0.8, 0.3, 0.0, 220.0) * 0.05;
  return vec3(0.5 + (h - 0.4) * 0.45, fbm(p * 0.01, 4, 230.0), 0.5);
}
// Rough: big knobbly hills (~2-4 mm) with deep valleys between them.
vec3 rough(vec2 p){
  vec2 q = warp(p, 0.01, 40.0, 300.0);
  // hill size varies across the sheet, as on a mould-made rough
  float big = smoothstep(0.3, 0.7, fbm(p * 0.006, 3, 305.0));
  float hills = blobs(q / 26.0, 310.0) * (0.35 + 0.4 * big) + blobs(q / 12.0, 315.0) * (0.45 - 0.25 * big);
  float h = hills * 0.65 + fbm(q * 0.06, 5, 320.0) * 0.25 + vnoise(p * 0.45, 325.0) * 0.1;
  return vec3(0.5 + (h - 0.52) * 1.5, fbm(p * 0.01, 4, 330.0), 0.5);
}
// Khadi: handmade, lumpy at every scale, with raised fibres and dark inclusions.
vec3 khadi(vec2 p){
  vec2 q = warp(p, 0.008, 60.0, 400.0);
  float lumps = fbm(q * 0.035, 5, 410.0);
  vec2 c = cells(q / 13.0, 1.0, 420.0);
  float knobs = 1.0 - smoothstep(0.0, 0.9, c.x);
  float fib = fibres(warp(p, 0.05, 8.0, 430.0), 9.0, 3.0, 1.1, 0.6, 0.0, 440.0);
  float h = lumps * 0.5 + knobs * 0.3 + fbm(p * 0.2, 3, 450.0) * 0.16 + fib * 0.03;
  float dark = max(specks(p, 60.0, 2.0, 0.3, 460.0), fibres(warp(p, 0.06, 10.0, 465.0), 110.0, 0.4, 0.9, 0.3, 0.0, 470.0) * 0.6);
  return vec3(0.5 + (h - 0.5) * 1.6, fbm(p * 0.006, 4, 480.0) * 0.7 + fib * 0.25, 0.5 - dark * 0.35 + fib * 0.06);
}
// Washi: smooth and cloudy, a web of long kozo fibres lying on top, the odd bark speck.
vec3 washi(vec2 p){
  vec2 q = warp(p, 0.025, 28.0, 500.0);
  float longF = fibres(q, 42.0, 3.4, 1.3, 0.4, 0.0, 510.0) * (0.6 + 0.4 * vnoise(p * 0.05, 512.0));
  float fineF = fibres(warp(p, 0.05, 10.0, 515.0), 14.0, 3.0, 0.6, 0.45, 0.0, 520.0);
  float h = fbm(p * 0.05, 4, 530.0) * 0.8 + longF * 0.08 + fineF * 0.03;
  float cloud = fbm(p * 0.005, 5, 540.0);
  float bark = specks(p, 70.0, 1.6, 0.18, 550.0);
  return vec3(0.5 + (h - 0.42) * 0.7, cloud * 0.85 + longF * 0.15, 0.5 + longF * 0.16 + fineF * 0.05 - bark * 0.4);
}
// Laid: close laid lines (~1 mm) crossed by chain lines (~25 mm), over a soft felt.
vec3 laid(vec2 p){
  float wob = (fbm(p * vec2(0.004, 0.02), 3, 600.0) - 0.5) * 6.0;
  float lines = pow(0.5 + 0.5 * cos(2.0 * PI * (p.y + wob) / 5.6), 2.0);
  float cx = p.x + (fbm(p * vec2(0.02, 0.004), 3, 610.0) - 0.5) * 8.0;
  float dc = abs(fract(cx / 140.0) - 0.5) * 140.0;   // distance to the nearest chain line
  float chain = 1.0 - smoothstep(1.0, 3.5, dc);
  float h = lines * 0.1 + chain * 0.05 + fbm(p * 0.08, 4, 620.0) * 0.6;
  // the sheet runs a touch thicker beside each chain line, and the laid lines read faintly in the tone
  float tone = 0.5 - 0.12 * exp(-dc / 12.0) - 0.06 * lines + (fbm(p * 0.01, 3, 630.0) - 0.5) * 0.6;
  return vec3(0.5 + (h - 0.36) * 1.1, tone, 0.5);
}
// Canvas: a plain weave of slightly uneven threads under a coat of gesso.
vec3 canvas(vec2 p){
  const float T = 8.0;
  p += (vec2(vnoise(p * 0.02, 700.0), vnoise(p * 0.02, 701.0)) - 0.5) * T * 1.2;
  vec2 c = p / T, i = floor(c), f = fract(c);
  float tx = 0.8 + 0.2 * hash(vec2(i.x, 0.0), 702.0) + 0.3 * (vnoise(vec2(i.x * 5.0, c.y * 0.35), 703.0) - 0.5);
  float ty = 0.8 + 0.2 * hash(vec2(0.0, i.y), 704.0) + 0.3 * (vnoise(vec2(c.x * 0.35, i.y * 5.0), 705.0) - 0.5);
  // where a thread crosses over, it shows as a rice-grain bump along its length;
  // over and under alternate, so the grains make a checkerboard
  vec2 d = f - 0.5;
  bool warpUp = mod(i.x + i.y, 2.0) > 0.5;
  d *= warpUp ? vec2(2.3, 1.15) : vec2(1.15, 2.3);
  float grain = max(0.0, 1.0 - dot(d, d)) * (warpUp ? tx : ty);
  float h = sqrt(grain) * 0.75 + fbm(p * 0.15, 3, 706.0) * 0.25;
  return vec3(0.5 + (h - 0.55) * 1.1, fbm(p * 0.01, 3, 707.0), 0.5);
}
// Toned (Mi-Teintes honeycomb): a regular mesh of shallow pits ~1.5 mm across.
vec3 toned(vec2 p){
  vec2 q = warp(p, 0.05, 7.0, 800.0) / 9.0;
  float d = hexDist(q) * (0.8 + 0.4 * vnoise(q * 2.0, 805.0));
  float rims = smoothstep(0.1, 0.55, d);
  float h = rims * 0.28 + fbm(p * 0.09, 4, 810.0) * 0.6 + fibres(p, 12.0, 2.0, 0.9, 0.35, 0.0, 820.0) * 0.04;
  return vec3(0.5 + (h - 0.42) * 1.2, fbm(p * 0.012, 4, 830.0), 0.5 - specks(p, 60.0, 1.2, 0.2, 840.0) * 0.3);
}
// Kraft: smooth, streaky along the machine direction, with dark bark and recycled flecks.
vec3 kraft(vec2 p){
  float h = fbm(p * 0.07, 4, 900.0) * 0.6 + vnoise(p * 0.35, 910.0) * 0.32 + fibres(p, 10.0, 2.5, 0.9, 0.6, 0.7, 920.0) * 0.04;
  float streak = fbm(p * vec2(0.004, 0.03), 5, 930.0);
  float dark = max(fibres(warp(p, 0.08, 10.0, 935.0), 60.0, 0.35, 0.7, 0.2, 0.6, 940.0) * 0.6, specks(p, 40.0, 1.3, 0.35, 950.0));
  float light = fibres(warp(p, 0.08, 10.0, 955.0), 70.0, 0.4, 1.0, 0.25, 0.5, 960.0);
  return vec3(0.5 + (h - 0.45) * 0.7, streak * 0.8 + fbm(p * 0.01, 3, 970.0) * 0.2, 0.5 - dark * 0.28 + light * 0.12);
}
// Student (cellulose): a felt-pressed texture of small bumps all of one size, evenly spread.
vec3 student(vec2 p){
  vec2 q = warp(p, 0.03, 3.0, 995.0);
  vec2 c = cells(q / 7.0, 0.7, 1000.0);
  float bumps = 1.0 - smoothstep(0.0, 0.7, c.x);
  float h = bumps * 0.6 + fbm(p * 0.12, 3, 1010.0) * 0.4;
  return vec3(0.5 + (h - 0.48) * 1.1, fbm(p * 0.015, 3, 1020.0), 0.5);
}

void main(){
  vec2 p = (vUv * uRes + uOffset) * uScale;
  vec3 f;
  switch (uKind){
    case 1: f = hotPress(p); break;
    case 2: f = rough(p); break;
    case 3: f = khadi(p); break;
    case 4: f = washi(p); break;
    case 5: f = laid(p); break;
    case 6: f = canvas(p); break;
    case 7: f = toned(p); break;
    case 8: f = kraft(p); break;
    case 9: f = student(p); break;
    default: f = coldPress(p);
  }
  o = vec4(clamp(f, 0.0, 1.0), 1.0);
}`;
var paperLightFS = `${HEADER}
out vec4 o;
uniform sampler2D uField;
uniform vec2 uTexel;
uniform float uBump;          // relief strength, already divided by units per texel
void main(){
  vec4 f = texture(uField, vUv);
  float l = texture(uField, vUv - vec2(uTexel.x, 0.0)).x, r = texture(uField, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uField, vUv - vec2(0.0, uTexel.y)).x, t = texture(uField, vUv + vec2(0.0, uTexel.y)).x;
  vec3 n = normalize(vec3((l - r) * uBump, (b - t) * uBump, 1.0));
  vec3 L = normalize(vec3(-0.5, 0.6, 0.62));
  // a little ambient occlusion: valleys sit in shadow whichever way the light falls
  float lit = 0.5 + (dot(n, L) - L.z) * 1.3 + (f.x - 0.5) * 0.25;
  o = vec4(clamp(lit, 0.0, 1.0), f.x, f.y, f.z);
}`;
var PAPER_COLOUR = `
uniform vec3 uPaperTint, uFleckTint;
uniform float uMottle;
uniform float uTexture;       // texture strength: 0 a flat sheet of the tint, 1 full relief
vec3 paperColour(vec4 paper, vec3 base){
  vec3 c = base * (1.0 + uTexture * ((paper.r - 0.5) * 0.32 + (paper.b - 0.5) * uMottle * 2.0));
  float fl = (paper.a - 0.5) * 2.0 * uTexture;
  return fl < 0.0 ? mix(c, uFleckTint, -fl) : mix(c, min(base * 1.1 + 0.02, vec3(1.0)), fl);
}`;
var TO_SRGB = `
vec3 toSRGB(vec3 c){
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}`;
var paperSwatchFS = `${HEADER}
out vec4 o;
uniform sampler2D uPaper;
${PAPER_COLOUR}
${TO_SRGB}
void main(){
  vec4 paper = texture(uPaper, vUv);
  vec3 c = paperColour(paper, uPaperTint);
  float x = vUv.x * 0.62 + (1.0 - vUv.y) * 0.38 + (paper.g - 0.5) * 0.03;
  float wash = smoothstep(0.6, 0.605, x);
  float gran = 1.0 + (0.5 - paper.g) * 2.4;
  float tide = 1.0 + 0.5 * exp(-(x - 0.6) * 90.0) * wash;
  c *= mix(vec3(1.0), pow(vec3(0.3, 0.38, 0.72), vec3(gran * tide)), wash);
  o = vec4(toSRGB(c), 1.0);
}`;
var fillFS = `${HEADER}
layout(location=0) out vec4 o0;
layout(location=1) out vec4 o1;
uniform highp sampler2D uField;
uniform sampler2D uPaper;
uniform float uFrom, uTo, uWidth, uSoft, uGrain, uGrainThr, uJitter;
uniform int uCumulative;
uniform vec4 uColor0, uColor1;
float ramp(float x){ return smoothstep(0.0, 1.0, clamp(x / uWidth, 0.0, 1.0)); }
void main(){
  vec2 f = texture(uField, vUv).rg;
  if (f.r < 0.0) discard;
  float h = texture(uPaper, vUv).g;
  float r = max(0.0, f.r + (h - 0.5) * uJitter);
  float w = ramp(uTo - r) - (uCumulative == 1 ? 0.0 : ramp(uFrom - r));
  if (w <= 0.0) discard;
  float edge = uSoft > 0.0 ? smoothstep(0.0, uSoft, f.g + 0.5) : 1.0;
  w *= edge * mix(1.0, smoothstep(uGrainThr - 0.08, uGrainThr + 0.08, h), uGrain);
  o0 = uColor0 * w;
  o1 = uColor1 * w;
}`;
var displayFS = `${HEADER}
out vec4 o;
uniform sampler2D uInkA, uInkB, uFixedA, uFixedB, uWet, uPaper;
uniform vec4 uView;       // canvas px -> document uv: uv = (fragCoord - xy) / zw
uniform vec2 uTexel;      // document texel size
uniform float uGranulation, uEdgeDarken;
uniform float uFlat;      // 1: ignore the paper's relief, grain and wetness (for region picking)
uniform vec3 uDesk;
uniform int uMode;        // 0 screen, 1 export on paper, 2 export transparent, 3 export on white
uniform sampler2D uRef;   // reference image (screen only), sRGB, y up
uniform vec4 uRefRect;    // its placement in document uv: xy origin, zw size
uniform float uRefOpacity;
uniform float uShadow;    // screen only: size of the sheet's shadow on the desk (canvas px), 0 for exports
uniform float uDpr;
${PAPER_COLOUR}
${TO_SRGB}
float density(vec2 uv){ return texture(uInkA, uv).x + texture(uFixedA, uv).x; }

// Signed distance (canvas px) from p to the sheet, moved down by \`drop\`.
float sheetDist(vec2 p, float drop){
  vec2 q = abs(p - uView.xy - uView.zw * 0.5 + vec2(0.0, drop)) - uView.zw * 0.5;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}

// The sheet lying on the desk: a tight contact shadow at its edge and a soft one
// cast a little downward, as from a light above and in front.
vec3 desk(vec2 p){
  float R = uShadow;
  float contact = 1.0 - smoothstep(0.0, 0.12 * R, sheetDist(p, 0.03 * R));
  float d = max(sheetDist(p, 0.3 * R), 0.0) / R;
  float ambient = exp(-3.0 * d * d) * 0.75 + exp(-0.9 * d) * 0.25;   // a soft core with a long, faint tail
  vec3 lin = pow(uDesk, vec3(2.2)) * (1.0 - 0.45 * contact) * (1.0 - 0.32 * ambient);
  return toSRGB(lin);
}

void main(){
  vec2 uv = (gl_FragCoord.xy - uView.xy) / uView.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0){
    o = vec4(uShadow > 0.0 ? desk(gl_FragCoord.xy) : uDesk, 1.0);
    return;
  }

  vec4 paper = mix(texture(uPaper, uv), vec4(0.5), uFlat);
  vec4 iB = texture(uInkB, uv);
  vec4 a = texture(uInkA, uv) + texture(uFixedA, uv);
  vec3 b = iB.rgb + texture(uFixedB, uv).rgb;

  // Granulation: pigment settles into the valleys of the paper.
  float d0 = a.x;
  float gran = 1.0 + uGranulation * (0.5 - paper.g) * 2.2;
  // Edge darkening from the density gradient keeps fine pen work crisp.
  float l = density(uv - vec2(uTexel.x, 0.0)), r = density(uv + vec2(uTexel.x, 0.0));
  float bt = density(uv - vec2(0.0, uTexel.y)), t = density(uv + vec2(0.0, uTexel.y));
  float edge = min(length(vec2(r - l, t - bt)) / (d0 + 1.0), 1.0);
  float k = mix(gran * (1.0 + uEdgeDarken * edge), 1.0, uFlat);
  a *= k; b *= k;

  vec3 rgb = vec3(0.0);
  float tr;
${displayBasisGLSL()}

  // White gouache sits on top as an opaque layer, a little patchy on the tooth.
  float cov = 1.0 - exp(-2.2 * iB.a);
  cov = clamp(cov * (1.0 + (paper.g - 0.5) * 0.5), 0.0, 1.0);
  vec3 gouache = vec3(0.96, 0.955, 0.94) * (1.0 + 0.1 * (paper.r - 0.5) * uTexture);

  if (uMode == 2){
    // Transparent: the pigment's transmittance over white, unmixed into colour + alpha
    // (exact when the image is laid back over white), then the gouache over that.
    vec3 t = toSRGB(rgb);
    float a1 = 1.0 - min(min(t.r, t.g), t.b);
    vec3 c1 = a1 > 1e-4 ? (t - (1.0 - a1)) / a1 : vec3(0.0);
    vec3 g = toSRGB(gouache);
    float al = cov + a1 * (1.0 - cov);
    vec3 c = al > 1e-4 ? (g * cov + c1 * a1 * (1.0 - cov)) / al : vec3(0.0);
    o = vec4(c, al);   // straight alpha, as ImageData wants it
    return;
  }

  // Paper: the sheet's tint, lit relief, fibre mottling and flecks (linear light).
  vec3 paperCol = paperColour(paper, uMode == 3 ? vec3(1.0) : uPaperTint);
  // On screen, a reference image shows through the paper, under the paint.
  if (uMode == 0 && uRefOpacity > 0.0){
    vec2 ruv = (uv - uRefRect.xy) / uRefRect.zw;
    if (ruv.x >= 0.0 && ruv.y >= 0.0 && ruv.x <= 1.0 && ruv.y <= 1.0){
      vec4 r = texture(uRef, ruv);
      vec3 lin = pow(r.rgb, vec3(2.2));
      paperCol = mix(paperCol, lin, r.a * uRefOpacity);
    }
  }
  vec3 col = rgb * paperCol;
  col = mix(col, uMode == 3 ? vec3(1.0) : gouache, cov);

  // Wet paper reads darker and slightly cool.
  float ws = uMode == 3 ? 0.0 : smoothstep(0.02, 0.7, texture(uWet, uv).x) * (1.0 - uFlat);
  col *= vec3(1.0) - ws * vec3(0.12, 0.11, 0.08);

  // On screen, the cut edge of the sheet catches a faint shade, so it reads as a thin card.
  if (uShadow > 0.0){
    float inside = -sheetDist(gl_FragCoord.xy, 0.0);
    col *= mix(0.9, 1.0, smoothstep(0.0, 1.5 * uDpr, inside));
  }

  o = vec4(toSRGB(col), 1.0);
}`;

// upstream/watercolor-playground/src/engine/Engine.ts
var DEFAULT_PARAMS = {
  size: 0.5,
  water: 0.6,
  load: 0.5,
  flow: 0.45,
  bleed: 0.5,
  dry: 0.4,
  edge: 0.5,
  granulation: 0.45,
  pin: 0,
  pinExact: 0,
  rim: 0,
  pool: 0
};
var MODE = { screen: 0, paper: 1, transparent: 2, white: 3 };
var MAX_REF_SIDE = 4096;
var DEG2 = Math.PI / 180;
var SCRIPT_POINTER = -1;
var STROKE_LABEL = { brush: "Brush stroke", water: "Water", pen: "Pen", lift: "Lift" };
var HALF_FLOAT_RG = { internal: WebGL2RenderingContext.RG16F, format: WebGL2RenderingContext.RG, type: WebGL2RenderingContext.HALF_FLOAT };
var HALF_FLOAT_R = { internal: WebGL2RenderingContext.R16F, format: WebGL2RenderingContext.RED, type: WebGL2RenderingContext.HALF_FLOAT };
var HALF_FLOAT_RGBA = { internal: WebGL2RenderingContext.RGBA16F, format: WebGL2RenderingContext.RGBA, type: WebGL2RenderingContext.HALF_FLOAT };
// float pigment (materials-bench change): see the constructor's options.floatInk
var FLOAT_RGBA = { internal: WebGL2RenderingContext.RGBA32F, format: WebGL2RenderingContext.RGBA, type: WebGL2RenderingContext.FLOAT };
var FLOAT_R = { internal: WebGL2RenderingContext.R32F, format: WebGL2RenderingContext.RED, type: WebGL2RenderingContext.FLOAT };
var RGBA8 = { internal: WebGL2RenderingContext.RGBA8, format: WebGL2RenderingContext.RGBA, type: WebGL2RenderingContext.UNSIGNED_BYTE };
var FLOAT_RG = { internal: WebGL2RenderingContext.RG32F, format: WebGL2RenderingContext.RG, type: WebGL2RenderingContext.FLOAT };
var FILL_WATER_LEAD = 10;
var FILL_WIDTH = 24;
var FILL_JITTER = 3;
var SIM_BASE = 256;
var PRESSURE_ITERATIONS = 20;
var SCREEN_DOC_LONG = 2048;
var SCREEN_DOC_SHORT = 1536;
var MAX_DOC_LONG = 3072;
var MAX_DOC_PIXELS = 42e5;
var MIN_DOC_SIDE = 256;
var MIN_ZOOM = 0.02;
var MAX_ZOOM = 32;
var FIT_PADDING = 24;
var PAN_KEEP = 48;
var FIX_DURATION = 1.2;
var WET_THRESHOLD = 4e-3;
// materials-bench: the wet area's edge for the pinned front, in the wet field's units (a brush lays about
// 0.3-0.6; ink stops moving below 0.02, see mobility() in advectInkFS)
var PIN_LO = 0.01;
var PIN_HI = 0.03;
var MASK_BLOCK = 16;
var MASK_EVERY = 10;
var MASK_MARGIN = MASK_BLOCK + 8;
var PROTECT_MARGIN = 24;
var DESK = [1, 1, 1];
var PAPER_UNITS = 1100;
var clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function clampDocSize(w, h, maxSide = MAX_DOC_LONG) {
  w = Math.max(MIN_DOC_SIDE, Math.round(w) || MIN_DOC_SIDE);
  h = Math.max(MIN_DOC_SIDE, Math.round(h) || MIN_DOC_SIDE);
  const s = Math.min(1, Math.min(MAX_DOC_LONG, maxSide) / Math.max(w, h), Math.sqrt(MAX_DOC_PIXELS / (w * h)));
  return [Math.max(MIN_DOC_SIDE, Math.round(w * s)), Math.max(MIN_DOC_SIDE, Math.round(h * s))];
}
var union = (a, b) => a ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) } : { ...b };
var WatercolorEngine = class {
  /** `size` is the sheet in texels; omitted, the sheet follows the window ("screen"). */
  constructor(canvas, cursor, callbacks = {}, size, options = {}) {
    this.canvas = canvas;
    this.cursor = cursor;
    this.callbacks = callbacks;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      depth: false,
      stencil: false,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance"
    });
    if (!gl) throw new Error("WebGL2 is not available in this browser.");
    if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float"))
      throw new Error("This GPU cannot render to floating-point textures.");
    this.gl = gl;
    this.g = new GL(gl);
    // float pigment (materials-bench change; off = upstream): the mobile and fixed pigment layers are stored at 32-bit
    // float instead of half. Some GPUs (seen on Apple M-series through ANGLE Metal) truncate toward zero when they
    // write a half float, so every pass that changes a texel's pigment loses on average half a step (1/256 at a value
    // of 10): a wash loses about a tenth of its pigment while wet, more the more it moves. Needs 32-bit float render
    // targets and linear filtering of them; without either it stays half. Undo history stays half.
    this.floatInk = !!options.floatInk && !!gl.getExtension("EXT_color_buffer_float") && !!gl.getExtension("OES_texture_float_linear");
    // float water (materials-bench change; off = upstream): the wet field likewise at 32-bit float (same conditions)
    this.floatWet = !!options.floatWet && !!gl.getExtension("EXT_color_buffer_float") && !!gl.getExtension("OES_texture_float_linear");
    gl.disable(gl.BLEND);
    this.programs = {
      splat: this.g.program(splatFS),
      stamp: this.g.program(stampFS),
      fill: this.g.program(fillFS),
      advectVelocity: this.g.program(advectVelocityFS),
      divergence: this.g.program(divergenceFS),
      pressure: this.g.program(pressureFS),
      gradient: this.g.program(gradientSubtractFS),
      curl: this.g.program(curlFS),
      vorticity: this.g.program(vorticityFS),
      scale: this.g.program(scaleFS),
      advectWet: this.g.program(advectWetFS),
      wetMask: this.g.program(wetMaskFS),
      advectInk: this.g.program(advectInkFS),
      pool: this.g.program(poolFS),
      settle: this.g.program(settleFS),
      bleach: this.g.program(bleachFS),
      lift: this.g.program(liftFS),
      paperField: this.g.program(paperFieldFS),
      paperLight: this.g.program(paperLightFS),
      paperSwatch: this.g.program(paperSwatchFS),
      display: this.g.program(displayFS)
    };
    this.fitCanvas();
    this.createDocument(size ?? this.screenSize);
    this.attachInput();
    this.schedule();
  }
  params = { ...DEFAULT_PARAMS };
  tool = "brush";
  pigment = pigmentFromHex("#2338a8");
  brush = buildBrush(BRUSH_PRESETS[0]);
  /** Once an Apple Pencil / stylus is seen, fingers paint with clear water. */
  fingerIsWater = true;
  /** When false, pointers on the paper are ignored (another tool, e.g. text, is driving it). */
  interactive = true;
  /** Footprint scale of the scripted stroke in progress (see scriptBegin). */
  scriptScale = 1;
  nav = false;
  tipTextures = /* @__PURE__ */ new Map();
  paperPreset = DEFAULT_PAPER;
  paperSeed = 0;
  paperStrength = 1;
  paperScale = 1;
  // paper units per texel, fixed when the sheet is made
  paperOrigin = [0, 0];
  // where the sheet sits in the paper's field (texels)
  // reference image: shown under the paint on screen only, never exported
  ref = null;
  refRect = { x: 0, y: 0, w: 1, h: 1 };
  refOpacity = 0.5;
  refVisible = true;
  lastDir = [1, 0];
  // direction of the last stroke, for the first dab
  lastAngle = 0;
  // tip angle shown by the hover cursor
  g;
  gl;
  programs;
  canvasSize = [1, 1];
  dpr = 1;
  view = { x: 0, y: 0, w: 1, h: 1 };
  // document placement in canvas px
  zoomLevel = 1;
  // 1 = one document texel per CSS px
  pan = [0, 0];
  // sheet centre from canvas centre (canvas px, y up)
  fitMode = true;
  // keep the sheet fitted as the window changes
  // document state
  dw = 1;
  dh = 1;
  velocity;
  pressure;
  divergence;
  curl;
  ink;
  fixed;
  wet;
  paper;
  wetMask;
  // coarse "is there water here" map, read back to bound the sim
  maskPixels = new Uint8Array(0);
  maskCounter = 0;
  history;
  // simulation bookkeeping
  active = null;
  // document texels the sim must process
  painted = null;
  // where mobile pigment may exist (since the last fix)
  everPainted = null;
  // where any pigment, mobile or fixed, may exist
  dirty = null;
  // document texels to redraw
  dirtyAll = true;
  lastWet = -Infinity;
  // ms timestamp of the last water added
  wetPeak = 0;
  minAwakeUntil = 0;
  fixTimer = 0;
  flowSpeed = 0;
  // upper bound on water speed (sim texels / s)
  growCarry = 0;
  // fractional texels the active rect still has to grow
  brushNow = { x: 0, y: 0, r: 0 };
  raf = 0;
  lastFrame = 0;
  seenEvictions = 0;
  // history.evictions as of the last onHistoryChange
  // input
  stroke = null;
  fill = null;
  // a paint-bucket wash in progress
  queue = [];
  pencilSeen = false;
  hover = { x: 0, y: 0, inside: false, type: "mouse" };
  force = { value: 0, t: -Infinity };
  disposers = [];
  /* ------------------------------------------------------------------ setup */
  fitCanvas() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(2, Math.round(r.width * this.dpr)), h = Math.max(2, Math.round(r.height * this.dpr));
    this.canvas.width = w;
    this.canvas.height = h;
    this.canvasSize = [w, h];
    if (this.fitMode) this.fitZoom();
    else this.updateView();
  }
  /** The zoom that shows the whole sheet with a margin. */
  fitZoom() {
    const [cw, ch] = this.canvasSize;
    const pad = 2 * FIT_PADDING * this.dpr;
    const z = Math.min((cw - pad) / this.dw, (ch - pad) / this.dh) / this.dpr;
    this.zoomLevel = clamp(z, MIN_ZOOM, MAX_ZOOM);
    this.pan = [0, 0];
    this.fitMode = true;
    this.updateView();
  }
  /** Place the sheet from zoom and pan; everything that maps pointers goes through `view`. */
  updateView() {
    const [cw, ch] = this.canvasSize;
    const s = this.zoomLevel * this.dpr, w = this.dw * s, h = this.dh * s;
    const keep = PAN_KEEP * this.dpr;
    const mx = Math.max(0, (cw + w) / 2 - keep), my = Math.max(0, (ch + h) / 2 - keep);
    this.pan = [clamp(this.pan[0], -mx, mx), clamp(this.pan[1], -my, my)];
    this.view = { x: (cw - w) / 2 + this.pan[0], y: (ch - h) / 2 + this.pan[1], w, h };
    this.dirtyAll = true;
    this.updateCursor();
    this.callbacks.onViewChange?.(this.zoomLevel, [this.dw, this.dh]);
  }
  /** A sheet the shape of the window, in device pixels, within the "screen" limits. */
  get screenSize() {
    const [cw, ch] = this.canvasSize;
    const s = Math.min(1, SCREEN_DOC_LONG / Math.max(cw, ch), SCREEN_DOC_SHORT / Math.min(cw, ch));
    return clampDocSize(cw * s, ch * s, this.maxSide);
  }
  /** The longest sheet side this GPU allows. */
  get maxSide() {
    return Math.min(MAX_DOC_LONG, this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE));
  }
  /** Allocate every document-sized target for a `dw`×`dh` sheet (the old ones are the caller's to free). */
  allocateTargets() {
    const { gl, g } = this;
    const ar = this.dw / this.dh;
    const sim = ar > 1 ? { w: Math.round(SIM_BASE * ar), h: SIM_BASE } : { w: SIM_BASE, h: Math.round(SIM_BASE / ar) };
    this.velocity = g.double(sim.w, sim.h, [HALF_FLOAT_RG], gl.LINEAR);
    this.pressure = g.double(sim.w, sim.h, [HALF_FLOAT_R], gl.NEAREST);
    this.divergence = g.target(sim.w, sim.h, [HALF_FLOAT_R], gl.NEAREST);
    this.curl = g.target(sim.w, sim.h, [HALF_FLOAT_R], gl.NEAREST);
    const INK = this.floatInk ? FLOAT_RGBA : HALF_FLOAT_RGBA;
    this.ink = g.double(this.dw, this.dh, [INK, INK], gl.LINEAR);
    this.fixed = g.target(this.dw, this.dh, [INK, INK], gl.LINEAR);
    this.wet = g.double(this.dw, this.dh, [this.floatWet ? FLOAT_R : HALF_FLOAT_R], gl.LINEAR);
    this.paper = g.target(this.dw, this.dh, [RGBA8], gl.LINEAR);
    this.wetMask = g.target(Math.ceil(this.dw / MASK_BLOCK), Math.ceil(this.dh / MASK_BLOCK), [RGBA8], gl.NEAREST);
    this.maskPixels = new Uint8Array(this.wetMask.w * this.wetMask.h * 4);
  }
  allocateHistory() {
    this.history = new History(this.g, this.dw, this.dh, [
      { formats: [HALF_FLOAT_RGBA, HALF_FLOAT_RGBA, HALF_FLOAT_R], documents: 2 },
      // mobile pigment + water
      { formats: [HALF_FLOAT_RGBA, HALF_FLOAT_RGBA], documents: 1 }
      // fixed pigment
    ]);
  }
  /** The targets that hold the sheet (not the sim grids, not the history atlases). */
  docTargets() {
    return [
      this.velocity.read,
      this.velocity.write,
      this.pressure.read,
      this.pressure.write,
      this.divergence,
      this.curl,
      this.ink.read,
      this.ink.write,
      this.fixed,
      this.wet.read,
      this.wet.write,
      this.paper,
      this.wetMask
    ];
  }
  /** (Re)create a blank `w`×`h` sheet. Discards the painting. */
  createDocument([w, h]) {
    const oldAspect = this.aspect;
    [this.dw, this.dh] = clampDocSize(w, h, this.maxSide);
    if (this.ref && Math.abs(this.aspect - oldAspect) > 1e-3) this.fitReference();
    this.g.disposeTargets();
    this.allocateTargets();
    this.allocateHistory();
    this.paperSeed = Math.random();
    this.paperScale = PAPER_UNITS / this.dh;
    this.paperOrigin = [0, 0];
    this.drawPaper(this.paper, this.paperOrigin, this.paperScale);
    this.resetPaintState();
    if (this.fitMode) this.fitZoom();
    else this.updateView();
    this.notifyHistory();
  }
  resetPaintState() {
    this.active = null;
    this.painted = null;
    this.everPainted = null;
    this.dirty = null;
    this.dirtyAll = true;
    this.lastWet = -Infinity;
    this.wetPeak = 0;
    this.fixTimer = 0;
    this.flowSpeed = 0;
  }
  /**
   * Change the sheet to `w`×`h` texels, keeping the painting at its size and centred:
   * a bigger sheet adds blank paper around it, a smaller one crops it. The paper grain
   * stays registered under the paint. The change is one undo step; the steps before it
   * are forgotten (their undo tiles belong to the old sheet).
   */
  resizeDocument(w, h) {
    [w, h] = clampDocSize(w, h, this.maxSide);
    const ow = this.dw, oh = this.dh;
    if (w === ow && h === oh) return;
    this.stroke = null;
    this.dropFill();
    this.queue = [];
    const { g } = this;
    const ox = Math.round((w - ow) / 2), oy = Math.round((h - oh) / 2);
    const meta = { ...this.currentMeta(), whole: this.captureWhole(), paperOrigin: [...this.paperOrigin] };
    const old = { targets: this.docTargets(), ink: this.ink.read, fixed: this.fixed, wet: this.wet.read };
    this.dw = w;
    this.dh = h;
    this.allocateTargets();
    this.history.beginBoundary({ kind: "resize", label: `Resize ${w} \xD7 ${h}` }, meta, w, h);
    const sx = Math.max(0, -ox), sy = Math.max(0, -oy), dx = Math.max(0, ox), dy = Math.max(0, oy);
    const cw = Math.min(ow - sx, w - dx), ch = Math.min(oh - sy, h - dy);
    const copy = (src, dsts) => {
      if (cw > 0 && ch > 0) src.views.forEach((v, i) => dsts.forEach((d) => g.blit(v, sx, sy, d.views[i], dx, dy, cw, ch)));
    };
    copy(old.ink, [this.ink.read, this.ink.write]);
    copy(old.wet, [this.wet.read, this.wet.write]);
    copy(old.fixed, [this.fixed]);
    old.targets.forEach((t) => g.disposeTarget(t));
    this.paperOrigin = [this.paperOrigin[0] - ox, this.paperOrigin[1] - oy];
    this.drawPaper(this.paper, this.paperOrigin, this.paperScale);
    const shift = (r) => {
      if (!r) return null;
      const n = { x0: Math.max(0, r.x0 + ox), y0: Math.max(0, r.y0 + oy), x1: Math.min(w, r.x1 + ox), y1: Math.min(h, r.y1 + oy) };
      return n.x1 > n.x0 && n.y1 > n.y0 ? n : null;
    };
    this.active = shift(this.active);
    this.painted = shift(this.painted);
    this.everPainted = shift(this.everPainted);
    this.dirty = null;
    const rr = this.refRect;
    this.refRect = { x: (rr.x * ow + ox) / w, y: (rr.y * oh + oy) / h, w: rr.w * ow / w, h: rr.h * oh / h };
    if (this.fitMode) this.fitZoom();
    else this.updateView();
    this.notifyHistory();
    this.callbacks.onDocumentChange?.(this.docState());
    this.schedule();
  }
  /* ------------------------------------------------- whole-document state */
  /** The paint layers, cropped to where anything was ever painted. */
  captureWhole() {
    const r = this.everPainted;
    const { g, dw, dh } = this;
    const read = (fb, ch) => r ? g.readHalf(fb, dw, dh, ch, r) : new Uint16Array(0);
    return {
      w: dw,
      h: dh,
      rect: r ? { ...r } : null,
      layers: {
        inkA: read(this.ink.read.views[0], 4),
        inkB: read(this.ink.read.views[1], 4),
        fixedA: read(this.fixed.views[0], 4),
        fixedB: read(this.fixed.views[1], 4),
        wet: read(this.wet.read.views[0], 1)
      }
    };
  }
  /** Put `whole`'s layers into the (blank) current targets; both halves of the ping-pong pairs. */
  uploadWhole(whole) {
    const r = whole.rect;
    if (!r) return;
    const { gl, g } = this;
    const w = r.x1 - r.x0, h = r.y1 - r.y0;
    const up = (tex, format, data) => g.uploadHalf(tex, r.x0, r.y0, w, h, format, data);
    // float pigment: saved layers are half floats; widen them for 32-bit targets
    const upInk = !this.floatInk ? up : (tex, format, data) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x0, r.y0, w, h, format, gl.FLOAT, halfToFloat32(data));
    };
    for (const t of [this.ink.read, this.ink.write]) {
      upInk(t.tex[0], gl.RGBA, whole.layers.inkA);
      upInk(t.tex[1], gl.RGBA, whole.layers.inkB);
    }
    upInk(this.fixed.tex[0], gl.RGBA, whole.layers.fixedA);
    upInk(this.fixed.tex[1], gl.RGBA, whole.layers.fixedB);
    const upWet = !this.floatWet ? up : (tex, format, data) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x0, r.y0, w, h, format, gl.FLOAT, halfToFloat32(data));
    };
    for (const t of [this.wet.read, this.wet.write]) upWet(t.tex[0], gl.RED, whole.layers.wet);
    this.everPainted = { ...r };
  }
  /** Replace the sheet with `whole` (another size, usually), keeping the history atlases. */
  applyWhole(whole, paperOrigin) {
    const old = this.docTargets();
    this.dw = whole.w;
    this.dh = whole.h;
    this.allocateTargets();
    old.forEach((t) => this.g.disposeTarget(t));
    this.history.resize(this.dw, this.dh);
    this.paperOrigin = [...paperOrigin];
    this.drawPaper(this.paper, this.paperOrigin, this.paperScale);
    this.everPainted = null;
    this.uploadWhole(whole);
    this.dirty = null;
    this.dirtyAll = true;
    if (this.fitMode) this.fitZoom();
    else this.updateView();
  }
  docState() {
    return {
      paperId: this.paperPreset.id,
      paperStrength: this.paperStrength,
      reference: { image: this.ref?.src ?? null, rect: { ...this.refRect }, opacity: this.refOpacity, visible: this.refVisible }
    };
  }
  /** Paper and reference state as undo tracks it. */
  get documentState() {
    return this.docState();
  }
  /** Bring paper / reference state back (after undo, redo or a project opened). */
  applyDocState(d) {
    const preset = PAPERS.find((p) => p.id === d.paperId);
    if (preset && preset !== this.paperPreset) {
      this.paperPreset = preset;
      this.drawPaper(this.paper, this.paperOrigin, this.paperScale);
    }
    this.paperStrength = clamp(d.paperStrength, 0, 1);
    const r = d.reference;
    if (r.image !== (this.ref?.src ?? null)) this.uploadReference(r.image);
    this.refRect = { ...r.rect };
    this.refOpacity = r.opacity;
    this.refVisible = r.visible;
    this.dirtyAll = true;
  }
  /**
   * Record a document-level change that has already been applied (paper, reference) as
   * one undo step; `before` is the state to come back to.
   */
  recordChange(kind, label, before) {
    this.dropFill();
    this.history.begin({ kind, label }, { ...this.currentMeta(), doc: before });
    this.notifyHistory();
  }
  /** The painting as it is now, ready to be saved. */
  snapshot() {
    const m = this.currentMeta();
    return {
      whole: this.captureWhole(),
      paper: { id: this.paperPreset.id, seed: this.paperSeed, origin: [...this.paperOrigin], scale: this.paperScale, strength: this.paperStrength },
      wet: { wetAgo: m.wetAgo, wetPeak: m.wetPeak, active: m.active, painted: m.painted },
      reference: m.doc.reference,
      view: { zoom: this.zoomLevel, pan: [...this.pan], fitted: this.fitMode }
    };
  }
  /** Replace the painting with a saved one. History starts afresh. */
  restore(s) {
    const [w, h] = clampDocSize(s.whole.w, s.whole.h, this.maxSide);
    if (w !== s.whole.w || h !== s.whole.h) throw new Error(`This sheet (${s.whole.w} \xD7 ${s.whole.h}) is too large for this GPU.`);
    this.stroke = null;
    this.dropFill();
    this.queue = [];
    if (this.ref) {
      this.gl.deleteTexture(this.ref.tex);
      this.ref = null;
    }
    this.g.disposeTargets();
    this.dw = w;
    this.dh = h;
    this.allocateTargets();
    this.allocateHistory();
    this.resetPaintState();
    this.paperPreset = PAPERS.find((p) => p.id === s.paper.id) ?? DEFAULT_PAPER;
    this.paperSeed = s.paper.seed;
    this.paperScale = s.paper.scale || PAPER_UNITS / this.dh;
    this.paperOrigin = [...s.paper.origin];
    this.paperStrength = clamp(s.paper.strength, 0, 1);
    this.drawPaper(this.paper, this.paperOrigin, this.paperScale);
    this.uploadWhole(s.whole);
    const now = performance.now();
    this.lastWet = Number.isFinite(s.wet.wetAgo) ? now - s.wet.wetAgo : -Infinity;
    this.wetPeak = s.wet.wetPeak;
    this.active = s.wet.active ? { ...s.wet.active } : null;
    this.painted = s.wet.painted ? { ...s.wet.painted } : null;
    if (this.active) this.minAwakeUntil = now + 250;
    this.uploadReference(s.reference.image);
    this.refRect = { ...s.reference.rect };
    this.refOpacity = clamp(s.reference.opacity, 0, 1);
    this.refVisible = s.reference.visible;
    this.zoomLevel = clamp(s.view.zoom, MIN_ZOOM, MAX_ZOOM);
    this.pan = [...s.view.pan];
    this.fitMode = s.view.fitted;
    if (this.fitMode) this.fitZoom();
    else this.updateView();
    this.notifyHistory();
    this.callbacks.onDocumentChange?.(this.docState());
    this.schedule();
  }
  /* ---------------------------------------------------------------- view */
  /** Current zoom: 1 shows one document texel per CSS pixel. */
  get zoom() {
    return this.zoomLevel;
  }
  /** True while the sheet is fitted to the window (it stays fitted as the window changes). */
  get fitted() {
    return this.fitMode;
  }
  /** While navigating (e.g. Space held) pointers on the paper pan instead of paint. */
  get navigating() {
    return this.nav;
  }
  set navigating(v) {
    this.nav = v;
    this.updateCursor();
  }
  /** Zoom by `factor` keeping the document point under (clientX, clientY) in place. */
  zoomAt(clientX, clientY, factor) {
    const r = this.canvas.getBoundingClientRect();
    const [cw, ch] = this.canvasSize;
    const z = clamp(this.zoomLevel * factor, MIN_ZOOM, MAX_ZOOM);
    const k = z / this.zoomLevel;
    if (k === 1) return;
    const px = (clientX - r.left) * this.dpr, py = ch - (clientY - r.top) * this.dpr;
    const cx = cw / 2 + this.pan[0], cy = ch / 2 + this.pan[1];
    this.pan = [px - (px - cx) * k - cw / 2, py - (py - cy) * k - ch / 2];
    this.zoomLevel = z;
    this.fitMode = false;
    this.updateView();
    this.schedule();
  }
  /** Zoom to `z` about the middle of the window. */
  zoomTo(z) {
    const r = this.canvas.getBoundingClientRect();
    this.zoomAt(r.left + r.width / 2, r.top + r.height / 2, z / this.zoomLevel);
  }
  /** Show the whole sheet. */
  zoomToFit() {
    this.fitZoom();
    this.schedule();
  }
  /** Move the sheet by (dx, dy) CSS pixels. */
  panBy(dx, dy) {
    if (!dx && !dy) return;
    this.pan = [this.pan[0] + dx * this.dpr, this.pan[1] - dy * this.dpr];
    this.fitMode = false;
    this.updateView();
    this.schedule();
  }
  /* ------------------------------------------------------------- public API */
  setParams(p) {
    Object.assign(this.params, p);
  }
  /** Document width / height. Document uv has y up; x spans `aspect` heights. */
  get aspect() {
    return this.dw / this.dh;
  }
  /** Client (CSS px) -> document uv. */
  clientToDoc(clientX, clientY) {
    return this.toUv({ clientX, clientY });
  }
  /** Document uv -> client (CSS px). */
  docToClient(x, y) {
    const r = this.canvas.getBoundingClientRect();
    return [r.left + (this.view.x + x * this.view.w) / this.dpr, r.top + (this.canvasSize[1] - this.view.y - y * this.view.h) / this.dpr];
  }
  /** Document size in texels. */
  get docSize() {
    return [this.dw, this.dh];
  }
  /* ------------------------------------------------- paint-bucket fills (fill) */
  /** Is a bucket fill in progress? */
  get filling() {
    return this.fill !== null;
  }
  /** How far (px) past the farthest field distance a fill must run so its roughened front covers everything. */
  get fillMargin() {
    return FILL_WIDTH + FILL_JITTER + 1;
  }
  /**
   * The document as a flat image: pigment on plain paper with no relief, grain, edge
   * darkening or wet tint, so areas of one colour read as one colour. RGBA8, row 0 is
   * document y = 0 (uv is y-up, so no flip is needed to index it by texel).
   */
  readFlat() {
    return this.readback(true);
  }
  /**
   * Start a bucket fill: `field` is RG per document texel (distance from the tap in
   * px, -1 outside the area; distance to the area's edge), `bbox` the half-open texel
   * rect around it. Opens one undo step for the whole wash. False while a stroke is
   * still on the paper.
   */
  fillBegin(field, bbox, label = "Fill") {
    if (this.stroke) return false;
    if (field.length !== this.dw * this.dh * 2) throw new Error("fill field does not match the document");
    this.beginStep("fill", label);
    const tex = this.g.texture(this.dw, this.dh, FLOAT_RG, field, this.gl.NEAREST);
    this.fill = { tex, bbox: { ...bbox } };
    return true;
  }
  /**
   * Deposit the band `from < distance <= to` of the current fill: pigment (if `paint`)
   * and water, feathered over `soft` px at the area's edge. False once the fill is
   * gone (undo, clear, another action), in which case the caller should stop.
   */
  fillStep(from, to, o) {
    const f = this.fill;
    if (!f) return false;
    const { gl, g } = this;
    const P = this.params;
    this.touch(f.bbox);
    const p = this.programs.fill;
    p.bind();
    gl.uniform1i(p.u.uField, g.bindTex(0, f.tex));
    gl.uniform1i(p.u.uPaper, g.bindTex(1, this.paper.tex[0]));
    gl.uniform1f(p.u.uSoft, Math.max(0, o.soft));
    gl.uniform1f(p.u.uGrainThr, 0.5);
    gl.uniform1f(p.u.uJitter, FILL_JITTER);
    gl.uniform1f(p.u.uWidth, FILL_WIDTH);
    gl.enable(gl.BLEND);
    if (o.paint) {
      const conc = 0.15 * Math.exp(P.load * 2.8) * 0.84;
      const amount = conc * o.strength;
      const c = this.pigment.coeffs;
      gl.uniform1i(p.u.uCumulative, 0);
      gl.uniform1f(p.u.uFrom, from);
      gl.uniform1f(p.u.uTo, to);
      gl.uniform1f(p.u.uGrain, 0.12);
      gl.uniform4f(p.u.uColor0, c[0] * amount, c[1] * amount, c[2] * amount, c[3] * amount);
      gl.uniform4f(p.u.uColor1, c[4] * amount, c[5] * amount, c[6] * amount, this.pigment.white * amount * 1.6);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE);
      g.draw(this.ink.read, f.bbox);
    }
    const wetAmt = (0.25 + 0.75 * o.water) * 0.9;
    gl.uniform1i(p.u.uCumulative, 1);
    gl.uniform1f(p.u.uTo, to + FILL_WATER_LEAD);
    gl.uniform1f(p.u.uGrain, 0);
    gl.uniform4f(p.u.uColor0, wetAmt, 0, 0, 0);
    gl.uniform4f(p.u.uColor1, 0, 0, 0, 0);
    gl.blendEquation(gl.MAX);
    g.draw(this.wet.read, f.bbox);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    this.wetPeak = Math.max(this.wetPeak * this.wetDecay(), wetAmt);
    this.lastWet = performance.now();
    this.schedule();
    return true;
  }
  /** Finish (or stop) the current fill; what has been laid down stays. */
  fillEnd() {
    this.dropFill();
  }
  dropFill() {
    if (!this.fill) return;
    this.gl.deleteTexture(this.fill.tex);
    this.fill = null;
  }
  /* -------------------------------------------------- scripted strokes (text) */
  /** Is a code-driven stroke in progress? */
  get scripting() {
    return this.stroke?.pointerId === SCRIPT_POINTER;
  }
  /**
   * Start a stroke driven by code rather than a pointer; it runs through the same
   * pipeline (spacing, speed thinning, dwell, undo). Returns false while another
   * stroke is still on the paper. A string `step` opens an undo step with that label;
   * pass false to group several strokes (the letters of a word) into one. `maxRadius`
   * (document heights) shrinks a footprint that would be wider than that at full
   * pressure, so a big brush still writes small letters legibly.
   */
  scriptBegin(tool, x, y, pressure, step = "Stroke", maxRadius) {
    if (this.stroke) return false;
    if (step !== false) this.beginStep("script", step);
    this.scriptScale = maxRadius ? Math.min(1, maxRadius / this.radius(tool, 1, 0)) : 1;
    this.stroke = {
      pointerId: SCRIPT_POINTER,
      pointerType: "pen",
      tool,
      started: false,
      ending: false,
      x: 0,
      y: 0,
      cx: 0,
      cy: 0,
      pr: 0,
      t: performance.now(),
      speed: 0,
      simPressure: 0.45,
      carry: 0,
      travelled: 0,
      moved: false,
      dx: this.lastDir[0],
      dy: this.lastDir[1],
      angle: this.lastAngle,
      azimuth: null
    };
    this.queue.push({ x, y, p: clamp(pressure, 0.02, 1), t: performance.now(), tx: 0, ty: 0 });
    this.schedule();
    return true;
  }
  /** Feed the scripted stroke a sample; `t` is a performance.now() timestamp. False once the stroke is gone (undo, clear). */
  scriptMove(x, y, pressure, t) {
    if (!this.scripting) return false;
    this.queue.push({ x, y, p: clamp(pressure, 0.02, 1), t, tx: 0, ty: 0 });
    this.schedule();
    return true;
  }
  scriptEnd() {
    if (!this.scripting) return;
    this.stroke.ending = true;
    this.schedule();
  }
  setPigment(p) {
    this.pigment = p;
  }
  /* ------------------------------------------------------------------ paper */
  get paperId() {
    return this.paperPreset.id;
  }
  /** How strongly the sheet's relief, fibres and flecks show (0: a flat tint, 1: full), on screen and in textured exports. */
  get paperTexture() {
    return this.paperStrength;
  }
  set paperTexture(v) {
    v = clamp(v, 0, 1);
    if (v === this.paperStrength) return;
    this.paperStrength = v;
    this.redraw();
  }
  /**
   * Swap the sheet under the painting. Only the paper changes: the paint stays, and
   * granulation and dry brush follow the new tooth from here on.
   */
  setPaper(p) {
    if (p === this.paperPreset) return;
    this.paperPreset = p;
    this.drawPaper(this.paper, this.paperOrigin, this.paperScale);
    this.redraw();
  }
  /**
   * A preview of a paper at the scale it appears on screen: `w`×`h` device pixels of
   * the sheet with a granulating wash across one corner, as an sRGB canvas.
   */
  paperSwatch(p, w, h) {
    const { gl, g } = this;
    const paper = g.target(w, h, [RGBA8], gl.LINEAR);
    const out = g.target(w, h, [RGBA8], gl.NEAREST);
    this.drawPaper(paper, [w * 0.7, h * 1.3], this.paperScale * (this.dh / this.view.h), p);
    const s = this.programs.paperSwatch;
    s.bind();
    gl.uniform1i(s.u.uPaper, g.bindTex(0, paper.tex[0]));
    this.paperUniforms(s, p, 1);
    g.draw(out);
    const px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    g.disposeTarget(paper);
    g.disposeTarget(out);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    ctx.putImageData(img, 0, 0);
    return c;
  }
  /** Generate a paper into `t`: `offset` places it on the sheet (texels), `scale` is paper units per texel. */
  drawPaper(t, offset, scale, preset = this.paperPreset) {
    const { gl, g } = this;
    const field = g.target(t.w, t.h, [HALF_FLOAT_RGBA], gl.NEAREST);
    const f = this.programs.paperField;
    f.bind();
    gl.uniform2f(f.u.uRes, t.w, t.h);
    gl.uniform2f(f.u.uOffset, offset[0], offset[1]);
    gl.uniform1f(f.u.uScale, scale);
    gl.uniform1f(f.u.uSeed, this.paperSeed);
    gl.uniform1i(f.u.uKind, preset.kind);
    g.draw(field);
    const l = this.programs.paperLight;
    l.bind();
    gl.uniform1i(l.u.uField, g.bindTex(0, field.tex[0]));
    gl.uniform2f(l.u.uTexel, 1 / t.w, 1 / t.h);
    gl.uniform1f(l.u.uBump, preset.bump * 1.4 / scale);
    g.draw(t);
    g.disposeTarget(field);
  }
  paperUniforms(p, preset, texture) {
    const { gl } = this;
    gl.uniform3fv(p.u.uPaperTint, linearRGB(preset.tint));
    gl.uniform3fv(p.u.uFleckTint, linearRGB(preset.fleck));
    gl.uniform1f(p.u.uMottle, preset.mottle);
    gl.uniform1f(p.u.uTexture, texture);
  }
  setTool(t) {
    this.tool = t;
    this.updateCursor();
  }
  setBrush(b) {
    this.brush = b;
    this.lastAngle = b.rotation === "fixed" ? b.angle * DEG2 : b.rotation === "follow" ? Math.atan2(this.lastDir[1], this.lastDir[0]) + b.angle * DEG2 : 0;
    this.updateCursor();
  }
  /* ------------------------------------------------------- reference image */
  get hasReference() {
    return this.ref !== null;
  }
  /** Width / height of the reference image, or 0 without one. */
  get referenceAspect() {
    return this.ref?.aspect ?? 0;
  }
  /**
   * Show `img` under the paint (or remove it with null), fitted to the paper, as one
   * undo step. It survives clearing the paper and is never part of an export.
   */
  setReference(img) {
    const before = this.docState();
    let src = null;
    if (img) {
      const max = Math.min(MAX_REF_SIDE, this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE));
      const s = Math.min(1, max / Math.max(img.width, img.height));
      src = document.createElement("canvas");
      src.width = Math.max(1, Math.round(img.width * s));
      src.height = Math.max(1, Math.round(img.height * s));
      src.getContext("2d").drawImage(img, 0, 0, src.width, src.height);
    }
    this.uploadReference(src);
    if (src) this.fitReference();
    this.recordChange("reference", src ? "Reference added" : "Reference removed", before);
    this.redraw();
  }
  /** The reference image as the engine keeps it (downscaled), or null. */
  referenceImage() {
    return this.ref?.src ?? null;
  }
  /** Put `src` on the GPU as the reference (or drop it with null); placement is left alone. */
  uploadReference(src) {
    const { gl } = this;
    if (this.ref?.src === src) return;
    if (this.ref) {
      gl.deleteTexture(this.ref.tex);
      this.ref = null;
    }
    if (!src) return;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.ref = { tex, aspect: src.width / src.height, src };
  }
  /** The reference placed as large as fits, centred on the paper. */
  fitReference() {
    if (!this.ref) return;
    const k = this.ref.aspect / this.aspect;
    const w = k > 1 ? 1 : k, h = k > 1 ? 1 / k : 1;
    this.referenceRect = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }
  /**
   * The reference as placed on the paper, at document resolution, over plain white
   * (where it does not cover the paper, and through any transparency). Same layout as
   * readFlat: RGBA8, opaque, row 0 is document y = 0. Null without a reference.
   */
  readReferenceFlat() {
    if (!this.ref) return null;
    const { dw, dh } = this, r = this.refRect;
    const c = document.createElement("canvas");
    c.width = dw;
    c.height = dh;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, dw, dh);
    ctx.drawImage(this.ref.src, r.x * dw, (1 - r.y - r.h) * dh, r.w * dw, r.h * dh);
    const top = ctx.getImageData(0, 0, dw, dh).data;
    const out = new Uint8Array(dw * dh * 4), row = dw * 4;
    for (let y = 0; y < dh; y++) out.set(top.subarray((dh - 1 - y) * row, (dh - y) * row), y * row);
    for (let i = 3; i < out.length; i += 4) out[i] = 255;
    return out;
  }
  get referenceRect() {
    return { ...this.refRect };
  }
  set referenceRect(r) {
    const c = this.refRect;
    if (r.x === c.x && r.y === c.y && r.w === c.w && r.h === c.h) return;
    this.refRect = { ...r };
    this.redraw();
  }
  get referenceOpacity() {
    return this.refOpacity;
  }
  set referenceOpacity(v) {
    v = clamp(v, 0, 1);
    if (v === this.refOpacity) return;
    this.refOpacity = v;
    this.redraw();
  }
  /** Does the Fill tool find its areas on the reference (traced) rather than on the paint? */
  referenceForFill = false;
  get referenceVisible() {
    return this.refVisible;
  }
  set referenceVisible(v) {
    if (v !== this.refVisible) {
      this.refVisible = v;
      this.redraw();
    }
  }
  redraw() {
    this.dirtyAll = true;
    this.schedule();
  }
  /** Drop the GPU copy of a brush tip (after a custom brush is removed or replaced). */
  forgetBrush(id) {
    const t = this.tipTextures.get(id);
    if (t) {
      this.gl.deleteTexture(t);
      this.tipTextures.delete(id);
    }
  }
  tipTexture(b) {
    let t = this.tipTextures.get(b.id);
    if (t) return t;
    const { gl } = this;
    t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, b.tipSize, b.tipSize, 0, gl.RED, gl.UNSIGNED_BYTE, b.tipData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tipTextures.set(b.id, t);
    return t;
  }
  /** Dry everything and bake the mobile pigment into the paper. */
  fix() {
    if (!this.painted || this.fixTimer > 0) return;
    this.beginStep("dry", "Dry");
    this.history.protect(1, this.painted, this.fixed.views);
    this.fixTimer = FIX_DURATION;
    this.touch(this.painted);
    this.schedule();
  }
  /** Wipe the paint as one undo step. The sheet (and its grain) stays. */
  clear() {
    this.stroke = null;
    this.queue = [];
    if (!this.everPainted && !this.fill) return;
    this.beginStep("clear", "Clear");
    if (this.everPainted) {
      this.history.protect(0, this.everPainted, this.snapshotLayers());
      this.history.protect(1, this.everPainted, this.fixed.views);
    }
    for (const t of this.docTargets()) if (t !== this.paper) this.g.clearTarget(t);
    this.resetPaintState();
    this.notifyHistory();
    this.schedule();
  }
  /** Take back the stroke in progress as if it never happened (a touch that became a pinch). */
  abortStroke() {
    const s = this.stroke;
    if (!s) return;
    this.stroke = null;
    this.queue = [];
    if (s.pointerId !== SCRIPT_POINTER) this.callbacks.onStrokeTool?.(null);
    if (this.history.canUndo) {
      this.travel("undo");
      this.history.discardRedo();
      this.notifyHistory();
    }
  }
  undo() {
    if (this.history.canUndo) this.travel("undo");
  }
  redo() {
    if (this.history.canRedo) this.travel("redo");
  }
  /** Undo or redo until `index` steps are applied. */
  jumpTo(index) {
    const { index: now, list } = this.history.entries();
    index = clamp(Math.round(index), 0, list.length);
    for (let i = now; i > index && this.history.canUndo; i--) this.travel("undo", false);
    for (let i = now; i < index && this.history.canRedo; i++) this.travel("redo", false);
    this.notifyHistory();
  }
  get canUndo() {
    return this.history.canUndo;
  }
  get canRedo() {
    return this.history.canRedo;
  }
  /** Step through history in either direction. */
  travel(dir, notify = true) {
    this.stroke = null;
    this.dropFill();
    this.queue = [];
    this.fixTimer = 0;
    const next = dir === "undo" ? this.history.peekUndo() : this.history.peekRedo();
    const metaNow = this.currentMeta();
    if (next?.boundary) {
      metaNow.whole = this.captureWhole();
      metaNow.paperOrigin = [...this.paperOrigin];
    }
    this.sleep();
    const ink = this.ink, wet = this.wet;
    const layers = [
      [[ink.read.views[0], ink.write.views[0]], [ink.read.views[1], ink.write.views[1]], [wet.read.views[0], wet.write.views[0]]],
      [[this.fixed.views[0]], [this.fixed.views[1]]]
    ];
    const res = dir === "undo" ? this.history.undo(layers, metaNow) : this.history.redo(layers, metaNow);
    if (!res) return;
    const meta = res.meta;
    const now = performance.now();
    if (meta.whole) {
      this.applyWhole(meta.whole, meta.paperOrigin ?? [0, 0]);
      this.painted = meta.painted ? { ...meta.painted } : null;
    }
    if (res.info.kind !== "paper" && res.info.kind !== "reference") {
      this.lastWet = now - meta.wetAgo;
      this.wetPeak = meta.wetPeak;
      this.active = meta.active ? { ...meta.active } : null;
    }
    if (res.rect) {
      this.dirty = union(this.dirty, res.rect);
      this.painted = union(this.painted, res.rect);
      this.everPainted = union(this.everPainted, res.rect);
    }
    this.applyDocState(meta.doc);
    this.callbacks.onDocumentChange?.(this.docState());
    if (notify) this.notifyHistory();
    this.schedule();
  }
  notifyHistory() {
    this.seenEvictions = this.history.evictions;
    const { list, index } = this.history.entries();
    this.callbacks.onHistoryChange?.(list, index);
  }
  currentMeta() {
    return {
      wetAgo: performance.now() - this.lastWet,
      wetPeak: this.wetPeak,
      active: this.active ? { ...this.active } : null,
      painted: this.painted ? { ...this.painted } : null,
      doc: this.docState()
    };
  }
  /**
   * Render the document at full resolution as an image file. The reference image is
   * never included. JPEG has no alpha, so a transparent JPEG is put on white.
   */
  async exportImage(o) {
    const { dw, dh } = this;
    const bg = o.format === "jpeg" && o.background === "transparent" ? "white" : o.background;
    const px = this.readback(false, MODE[bg], o.texture ?? true);
    const c = document.createElement("canvas");
    c.width = dw;
    c.height = dh;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(dw, dh);
    const row = dw * 4;
    for (let y = 0; y < dh; y++) img.data.set(px.subarray((dh - 1 - y) * row, (dh - y) * row), y * row);
    ctx.putImageData(img, 0, 0);
    const type = `image/${o.format}`;
    return new Promise((resolve, reject) => c.toBlob((b) => {
      if (!b) reject(new Error("export failed"));
      else if (b.type !== type) reject(new Error(`This browser cannot save ${o.format.toUpperCase()}`));
      else resolve(b);
    }, type, o.quality));
  }
  /** The composited document at full resolution as RGBA8 bytes, bottom row first. */
  readback(flat, mode = MODE.paper, texture = true) {
    const { gl, g, dw, dh } = this;
    const out = g.target(dw, dh, [RGBA8], gl.NEAREST);
    this.drawDisplay(out, { x: 0, y: 0, w: dw, h: dh }, null, flat, mode, texture);
    const px = new Uint8Array(dw * dh * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
    gl.readPixels(0, 0, dw, dh, gl.RGBA, gl.UNSIGNED_BYTE, px);
    g.disposeTarget(out);
    return px;
  }
  resize() {
    this.fitCanvas();
    this.schedule();
  }
  destroy() {
    cancelAnimationFrame(this.raf);
    this.dropFill();
    this.disposers.forEach((d) => d());
    this.tipTextures.forEach((t) => this.gl.deleteTexture(t));
    this.tipTextures.clear();
    if (this.ref) this.gl.deleteTexture(this.ref.tex);
    this.ref = null;
    this.g.disposeTargets();
  }
  /* ------------------------------------------------------------------ input */
  toUv(e) {
    const r = this.canvas.getBoundingClientRect();
    const cx = (e.clientX - r.left) * this.dpr;
    const cy = this.canvasSize[1] - (e.clientY - r.top) * this.dpr;
    return [(cx - this.view.x) / this.view.w, (cy - this.view.y) / this.view.h];
  }
  attachInput() {
    const c = this.canvas;
    const on = (el, type, fn, opts) => {
      el.addEventListener(type, fn, opts);
      this.disposers.push(() => el.removeEventListener(type, fn, opts));
    };
    on(c, "pointerdown", (e) => {
      e.preventDefault();
      if (!this.interactive || this.nav || e.button === 1) return;
      if (this.stroke) return;
      if (e.pointerType === "pen") this.pencilSeen = true;
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
      }
      let tool = this.tool;
      if (e.pointerType === "touch" && this.pencilSeen && this.fingerIsWater) tool = "water";
      if (e.pointerType === "pen" && e.buttons & 32) tool = "lift";
      else if (e.pointerType === "pen" && e.buttons & 2) tool = tool === "water" ? "brush" : "water";
      this.stroke = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        tool,
        started: false,
        ending: false,
        x: 0,
        y: 0,
        cx: 0,
        cy: 0,
        pr: 0,
        t: e.timeStamp,
        speed: 0,
        simPressure: 0.45,
        carry: 0,
        travelled: 0,
        moved: false,
        dx: this.lastDir[0],
        dy: this.lastDir[1],
        angle: this.lastAngle,
        azimuth: null
      };
      if (tool !== this.tool) this.callbacks.onStrokeTool?.(tool);
      this.beginStep("stroke", STROKE_LABEL[tool]);
      this.pushSample(e);
      this.trackHover(e);
      this.schedule();
    });
    on(c, "pointermove", (e) => {
      if (e.pointerType === "pen") this.pencilSeen = true;
      this.trackHover(e);
      if (!this.stroke || e.pointerId !== this.stroke.pointerId) return;
      const events = e.getCoalescedEvents?.() ?? [];
      for (const s of events.length ? events : [e]) this.pushSample(s);
      this.schedule();
    });
    const end = (e) => {
      if (!this.stroke || e.pointerId !== this.stroke.pointerId) return;
      this.stroke.ending = true;
      this.schedule();
    };
    on(c, "pointerup", end);
    on(c, "pointercancel", end);
    on(c, "pointerleave", () => {
      this.hover.inside = false;
      this.updateCursor();
    });
    on(c, "contextmenu", (e) => e.preventDefault());
    on(window, "blur", () => {
      if (this.stroke) this.stroke.ending = true;
    });
    on(c, "webkitmouseforcechanged", (e) => {
      const f = e.webkitForce;
      if (typeof f === "number") this.force = { value: clamp((f - 1) / 1.7, 0.04, 1), t: performance.now() };
    });
  }
  pushSample(e) {
    const [x, y] = this.toUv(e);
    let p = -1;
    if (e.pointerType === "pen") p = e.pressure > 0 ? Math.pow(e.pressure, 0.8) : 0.5;
    else if (e.pointerType === "mouse" && performance.now() - this.force.t < 3e3) p = this.force.value;
    this.queue.push({ x, y, p, t: e.timeStamp, tx: e.tiltX || 0, ty: e.tiltY || 0 });
  }
  trackHover(e) {
    this.hover.x = e.clientX;
    this.hover.y = e.clientY;
    this.hover.inside = true;
    this.hover.type = e.pointerType;
    this.updateCursor();
  }
  updateCursor() {
    const el = this.cursor;
    if (!el) return;
    if (!this.hover.inside || this.hover.type === "touch" || !this.interactive || this.nav) {
      el.style.opacity = "0";
      return;
    }
    const tool = this.stroke?.tool ?? this.tool;
    const r = this.radius(tool, this.stroke ? this.pressureOf(this.stroke, -1) : 0.4, 0);
    const shaped = tool === "brush" || tool === "water";
    const b = this.brush;
    const d = Math.max(4, 2 * r * this.view.h / this.dpr);
    const h = shaped ? Math.max(3, d * b.aspect) : d;
    const angle = shaped && b.rotation !== "random" ? -(this.stroke?.angle ?? this.lastAngle) : 0;
    el.style.opacity = "1";
    el.style.width = `${d}px`;
    el.style.height = `${h}px`;
    el.style.transform = `translate(${this.hover.x - d / 2}px, ${this.hover.y - h / 2}px) rotate(${angle}rad)`;
    el.style.borderRadius = shaped && b.aspect < 0.6 ? `${h * 0.4}px / 50%` : "50%";
    el.dataset.tool = tool;
  }
  /* -------------------------------------------------------------- strokes */
  sizeMult() {
    return Math.pow(3, (this.params.size - 0.5) * 2) * (this.scripting ? this.scriptScale : 1);
  }
  /** Footprint radius in document heights. */
  radius(tool, pr, speed) {
    const m = this.sizeMult();
    switch (tool) {
      case "pen":
        return (16e-4 + 42e-4 * pr) * clamp(1.12 - speed * 0.3, 0.55, 1.12) * m;
      case "brush":
        return this.brushRadius(pr, speed);
      case "water":
        return this.brushRadius(pr, speed) * 1.3 * (1 + Math.min(speed, 2.5) * 0.12);
      case "lift":
        return (0.012 + 0.03 * pr) * m;
    }
  }
  /** Half the long axis of the current brush's footprint, in document heights. */
  brushRadius(pr, speed) {
    const b = this.brush;
    const t = Math.pow(clamp(pr, 0, 1), b.pressureSize);
    return (b.size[0] + (b.size[1] - b.size[0]) * t) * clamp(1 - speed * b.speedThin, 0.4, 1) * this.sizeMult() * 0.8;
  }
  /** Tip angle for the next dab, in the document frame. */
  brushAngle(s) {
    const b = this.brush;
    let a;
    if (b.rotation === "random") a = Math.random() * Math.PI * 2;
    else if (b.rotation === "follow") a = Math.atan2(s.dy, s.dx) + b.angle * DEG2;
    else a = s.azimuth ?? b.angle * DEG2;
    if (b.angleJitter) a += (Math.random() - 0.5) * 2 * b.angleJitter * DEG2;
    s.angle = a;
    if (b.rotation !== "random") this.lastAngle = a;
    return a;
  }
  pressureOf(s, p) {
    return p >= 0 ? p : s.simPressure;
  }
  processInput(dt) {
    const s = this.stroke;
    if (!s) return;
    s.moved = false;
    const aspect = this.dw / this.dh;
    for (const q of this.queue) {
      if (Math.hypot(q.tx, q.ty) > 12) s.azimuth = Math.atan2(-q.ty, q.tx);
      if (!s.started) {
        s.started = true;
        s.x = s.cx = q.x;
        s.y = s.cy = q.y;
        s.t = q.t;
        s.pr = this.pressureOf(s, q.p);
        this.stamp(s, q.x, q.y, s.pr, 0, 0, 1);
        continue;
      }
      const sdt = Math.max(q.t - s.t, 1) / 1e3;
      s.t = q.t;
      const k = s.pointerType === "mouse" ? 0.5 : 0.65;
      const nx = s.cx + (q.x - s.cx) * k, ny = s.cy + (q.y - s.cy) * k;
      const len = Math.hypot((nx - s.cx) * aspect, ny - s.cy);
      s.speed += (len / sdt - s.speed) * (1 - Math.exp(-sdt * 10));
      const target = clamp(1.18 - s.speed * 0.95, 0.12, 1);
      s.simPressure += (target - s.simPressure) * (1 - Math.exp(-sdt * 6));
      const pr = this.pressureOf(s, q.p);
      const vx = (nx - s.cx) / sdt, vy = (ny - s.cy) / sdt;
      if (s.pointerId === SCRIPT_POINTER) {
        this.trace(s, nx, ny, nx, ny, pr, vx, vy);
      } else {
        this.trace(s, s.cx, s.cy, (s.cx + nx) / 2, (s.cy + ny) / 2, pr, vx, vy);
      }
      s.cx = nx;
      s.cy = ny;
      if (len > 0) s.moved = true;
    }
    this.queue = [];
    if (s.started && (!s.moved || s.ending) && (s.x !== s.cx || s.y !== s.cy)) this.trace(s, s.cx, s.cy, s.cx, s.cy, s.pr, 0, 0);
    if (!s.moved && s.started && !s.ending) this.stamp(s, s.x, s.y, this.pressureOf(s, -1), 0, 0, 0, dt);
    if (s.ending) {
      this.stroke = null;
      if (s.pointerId !== SCRIPT_POINTER) this.callbacks.onStrokeTool?.(null);
    }
  }
  /**
   * Lay dabs along the quadratic from the stroke's end (s.x, s.y) through control (qx, qy)
   * to (ex, ey), every `spacing` of arc length so deposits don't depend on event rate.
   * Pressure ramps from s.pr to `pr`; direction follows the curve's tangent.
   */
  trace(s, qx, qy, ex, ey, pr, vx, vy) {
    const aspect = this.dw / this.dh;
    const x0 = s.x, y0 = s.y, pr0 = s.pr;
    const approx = Math.hypot((qx - x0) * aspect, qy - y0) + Math.hypot((ex - qx) * aspect, ey - qy);
    if (approx < 1e-7) return;
    const fine = this.radius(s.tool, Math.max(pr0, pr), s.speed) * this.spacingFrac(s.tool);
    const n = clamp(Math.ceil(approx / Math.max(fine, 1e-5)), 1, 48);
    let px = x0, py = y0;
    for (let i = 1; i <= n; i++) {
      const u = i / n, w = 1 - u;
      const cx = w * w * x0 + 2 * w * u * qx + u * u * ex;
      const cy = w * w * y0 + 2 * w * u * qy + u * u * ey;
      const dx = (cx - px) * aspect, dy = cy - py;
      const len = Math.hypot(dx, dy);
      const p = pr0 + (pr - pr0) * u;
      if (len > 1e-5) {
        const kd = 1 - Math.exp(-len / (this.radius(s.tool, p, s.speed) * 1.5 + 1e-4));
        s.dx += (dx / len - s.dx) * kd;
        s.dy += (dy / len - s.dy) * kd;
        const m = Math.hypot(s.dx, s.dy) || 1;
        s.dx /= m;
        s.dy /= m;
        this.lastDir = [s.dx, s.dy];
      }
      const spacing = this.radius(s.tool, p, s.speed) * this.spacingFrac(s.tool);
      let pos = 0;
      while (len - pos >= spacing - s.carry) {
        pos += spacing - s.carry;
        s.carry = 0;
        const t = pos / len;
        this.stamp(s, px + (cx - px) * t, py + (cy - py) * t, p, vx, vy, 1);
      }
      s.carry += len - pos;
      s.travelled += len;
      px = cx;
      py = cy;
    }
    s.x = ex;
    s.y = ey;
    s.pr = pr;
  }
  /** Dab spacing as a fraction of the footprint radius. */
  spacingFrac(tool) {
    const b = this.brush;
    return tool === "brush" || tool === "water" ? b.spacing * Math.sqrt(b.aspect) : 0.5;
  }
  /** One dab of the current tool. `moving` = 0 with `dt` set means a dwell. */
  stamp(s, x, y, pr, vx, vy, moving, dt = 0) {
    const P = this.params;
    const r = this.radius(s.tool, pr, s.speed);
    const dwell = moving ? 1 : dt * 8;
    switch (s.tool) {
      case "brush": {
        const b = this.brush;
        const reservoir = 0.25 + 0.75 * Math.exp(-s.travelled / ((1.5 + 3 * P.water) * b.capacity));
        const dryness = clamp(b.grain + (1 - b.grain) * clamp((0.5 - reservoir) * 2.5, 0, 1) * 0.6, 0, 1);
        const grainThr = 0.74 - 0.45 * pr - 0.05 * P.water;
        const conc = 0.15 * Math.exp(P.load * 2.8) * reservoir * (0.6 + 0.4 * pr) * b.load;
        const norm = clamp(Math.sqrt(0.5 / b.tipMean), 0.7, 2.2);
        const amount = conc * Math.min(b.spacing, 1) / 1.8 * norm * dwell;
        const wet = (0.25 + 0.75 * P.water) * (0.7 + 0.3 * pr) * b.water * (0.4 + 0.6 * reservoir);
        const c = this.pigment.coeffs;
        const c0 = [c[0] * amount, c[1] * amount, c[2] * amount, c[3] * amount];
        const c1 = [c[4] * amount, c[5] * amount, c[6] * amount, this.pigment.white * amount * 1.6];
        this.eachDab(s, x, y, r, (dx, dy, dr, angle) => {
          this.brushInk(dx, dy, dr, angle, c0, c1, dryness, grainThr);
          this.brushWet(dx, dy, dr * (1 + 0.12 * b.wetRound), angle, wet, b.wetRound, dryness, grainThr);
        });
        if (moving) this.splatVelocity(x, y, r * 1.2, vx, vy, (15 + P.flow * 95) * 0.25 * b.flow);
        break;
      }
      case "water": {
        const b = this.brush;
        const reservoir = 0.25 + 0.75 * Math.exp(-s.travelled / ((3 + 4 * P.water) * b.capacity));
        const amp = (0.35 + 0.65 * P.water) * (0.5 + 0.5 * pr) * clamp(b.water, 0.6, 1.5) * (0.7 + 0.3 * reservoir);
        const dryness = b.grain * 0.7;
        const grainThr = 0.55 - 0.3 * pr;
        this.eachDab(s, x, y, r, (dx, dy, dr, angle) => {
          this.brushWet(dx, dy, dr, angle, amp, Math.max(b.wetRound, 0.3), dryness, grainThr);
        });
        this.brushNow = { x, y, r };
        if (moving) this.splatVelocity(x, y, r * 1.15, vx, vy, (15 + P.flow * 95) * b.flow);
        else {
          const a = Math.random() * Math.PI * 2, m = (6 + 26 * P.flow) * pr;
          this.splatVelocityRaw(x, y, r * 0.9, Math.cos(a) * m, Math.sin(a) * m);
        }
        break;
      }
      case "pen": {
        const dens = (0.9 + 1.6 * pr) * clamp(1.25 - s.speed * 0.45, 0.6, 1.25) * (0.5 + P.load);
        const amount = dens * 0.5 / 1.8 * dwell;
        const c = this.pigment.coeffs;
        this.splatInk(
          x,
          y,
          r,
          [c[0] * amount, c[1] * amount, c[2] * amount, c[3] * amount],
          [c[4] * amount, c[5] * amount, c[6] * amount, this.pigment.white * amount * 3],
          2
        );
        this.splatWet(x, y, r * 2.6, 0.13, 1);
        break;
      }
      case "lift": {
        const amount = Math.min(0.9, 0.22 * dwell);
        this.lift(x, y, r, amount);
        break;
      }
    }
  }
  /* --------------------------------------------------------------- splats */
  /** Run `fn` for every dab of a stamp: one for most brushes, a scattered burst for spatter. */
  eachDab(s, x, y, r, fn) {
    const b = this.brush;
    const aspect = this.dw / this.dh;
    for (let i = 0; i < b.dabs; i++) {
      let dx = x, dy = y, dr = r;
      if (b.scatter > 0) {
        const a = Math.random() * Math.PI * 2, m = Math.sqrt(Math.random()) * b.scatter * r;
        dx += Math.cos(a) * m / aspect;
        dy += Math.sin(a) * m;
      }
      if (b.sizeJitter > 0) dr *= clamp(1 + (Math.random() * 2 - 1) * b.sizeJitter, 0.15, 2);
      fn(dx, dy, dr, this.brushAngle(s));
    }
  }
  drawStamp(t, x, y, r, angle, c0, c1, round, grain, grainThr) {
    const { gl, g } = this;
    const b = this.brush;
    const p = this.programs.stamp;
    p.bind();
    gl.uniform1i(p.u.uTip, g.bindTex(0, this.tipTexture(b)));
    gl.uniform1i(p.u.uPaper, g.bindTex(1, this.paper.tex[0]));
    gl.uniform1f(p.u.uAspect, t.w / t.h);
    gl.uniform2f(p.u.uPoint, x, y);
    gl.uniform1f(p.u.uRadius, r);
    gl.uniform1f(p.u.uTipAspect, b.aspect);
    gl.uniform2f(p.u.uAxis, Math.cos(angle), Math.sin(angle));
    gl.uniform1f(p.u.uRound, round);
    gl.uniform1f(p.u.uGrain, grain);
    gl.uniform1f(p.u.uGrainThr, grainThr);
    gl.uniform1f(p.u.uRim, this.params.rim ?? 0);
    gl.uniform4fv(p.u.uColor0, c0);
    gl.uniform4fv(p.u.uColor1, c1);
    g.draw(t, this.stampRect(x, y, r, t.w, t.h, Math.sqrt(1 + b.aspect * b.aspect) * 1.02));
  }
  brushInk(x, y, r, angle, c0, c1, grain, grainThr) {
    const { gl } = this;
    this.touch(this.stampRect(x, y, r, this.dw, this.dh, 1.5));
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.drawStamp(this.ink.read, x, y, r, angle, c0, c1, 0, grain, grainThr);
    gl.disable(gl.BLEND);
  }
  brushWet(x, y, r, angle, amount, round, grain, grainThr) {
    const { gl } = this;
    this.touch(this.stampRect(x, y, r, this.dw, this.dh, 1.5));
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    this.drawStamp(this.wet.read, x, y, r, angle, [amount, 0, 0, 0], [0, 0, 0, 0], round, grain, grainThr);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    this.wetPeak = Math.max(this.wetPeak * this.wetDecay(), amount);
    this.lastWet = performance.now();
  }
  /** Rect (in texels of a w×h grid) covered by a stamp of radius r (doc heights). */
  stampRect(x, y, r, w, h, extent) {
    const e = Math.ceil(r * extent * h) + 2;
    const cx = Math.round(x * w), cy = Math.round(y * h);
    return { x0: clamp(cx - e, 0, w), y0: clamp(cy - e, 0, h), x1: clamp(cx + e, 0, w), y1: clamp(cy + e, 0, h) };
  }
  /**
   * Grow the simulated region. With `save`, the tiles around `rect` are saved for undo
   * first: a step restores what its own dabs and fills touched (plus a margin for what
   * spread from them), while the rest of the sheet simply keeps drying. That keeps a
   * step's cost proportional to the stroke, not to everything that happens to be wet.
   */
  touch(rect, wake = true, save = true) {
    if (rect.x1 <= rect.x0 || rect.y1 <= rect.y0) return;
    const next = union(this.active, rect);
    if (save) {
      const m = PROTECT_MARGIN;
      this.history.protect(0, { x0: Math.max(0, rect.x0 - m), y0: Math.max(0, rect.y0 - m), x1: Math.min(this.dw, rect.x1 + m), y1: Math.min(this.dh, rect.y1 + m) }, this.snapshotLayers());
    }
    this.active = next;
    this.painted = union(this.painted, rect);
    this.everPainted = union(this.everPainted, rect);
    this.dirty = union(this.dirty, rect);
    if (wake) this.minAwakeUntil = Math.max(this.minAwakeUntil, performance.now() + 250);
  }
  snapshotLayers() {
    return [this.ink.read.views[0], this.ink.read.views[1], this.wet.read.views[0]];
  }
  drawSplat(t, x, y, r, c0, c1, hardness, extent) {
    const { gl, g } = this;
    const p = this.programs.splat;
    p.bind();
    gl.uniform1f(p.u.uAspect, t.w / t.h);
    gl.uniform2f(p.u.uPoint, x, y);
    gl.uniform1f(p.u.uRadius, r);
    gl.uniform1f(p.u.uHardness, hardness);
    gl.uniform4fv(p.u.uColor0, c0);
    gl.uniform4fv(p.u.uColor1, c1);
    g.draw(t, this.stampRect(x, y, r, t.w, t.h, extent));
  }
  splatInk(x, y, r, c0, c1, hardness) {
    const { gl } = this;
    const extent = hardness > 1.4 ? 2.2 : 3.2;
    this.touch(this.stampRect(x, y, r, this.dw, this.dh, extent));
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.drawSplat(this.ink.read, x, y, r, c0, c1, hardness, extent);
    gl.disable(gl.BLEND);
  }
  splatWet(x, y, r, amount, hardness) {
    const { gl } = this;
    const extent = hardness > 1.4 ? 2.2 : 3.2;
    this.touch(this.stampRect(x, y, r, this.dw, this.dh, extent));
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    this.drawSplat(this.wet.read, x, y, r, [amount, 0, 0, 0], [0, 0, 0, 0], hardness, extent);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    this.wetPeak = Math.max(this.wetPeak * this.wetDecay(), amount);
    this.lastWet = performance.now();
  }
  splatVelocity(x, y, r, vx, vy, force) {
    let fx = vx * force, fy = vy * force;
    const m = Math.hypot(fx, fy), vmax = 240;
    if (m > vmax) {
      fx *= vmax / m;
      fy *= vmax / m;
    }
    this.flowSpeed = Math.max(this.flowSpeed, Math.min(m, vmax));
    this.splatVelocityRaw(x, y, r, fx, fy);
  }
  splatVelocityRaw(x, y, r, fx, fy) {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.drawSplat(this.velocity.read, x, y, r, [fx, fy, 0, 0], [0, 0, 0, 0], 1, 3);
    gl.disable(gl.BLEND);
  }
  lift(x, y, r, amount) {
    const { gl, g } = this;
    const rect = this.stampRect(x, y, r, this.dw, this.dh, 2);
    this.touch(rect);
    const p = this.programs.lift;
    p.bind();
    gl.uniform1f(p.u.uAspect, this.dw / this.dh);
    gl.uniform2f(p.u.uPoint, x, y);
    gl.uniform1f(p.u.uRadius, r);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_COLOR);
    gl.uniform1f(p.u.uAmount, amount);
    g.draw(this.ink.read, rect);
    gl.uniform1f(p.u.uAmount, amount * 0.8);
    g.draw(this.wet.read, rect);
    gl.disable(gl.BLEND);
  }
  /* ----------------------------------------------------------- simulation */
  dryTau() {
    return this.fixTimer > 0 ? 0.25 : 2 + (1 - this.params.dry) * 16;
  }
  wetDecay() {
    return Math.exp(-(performance.now() - this.lastWet) / 1e3 / this.dryTau());
  }
  /** Time (ms) until standing water everywhere has dried below the threshold. */
  wetUntil() {
    if (this.wetPeak <= WET_THRESHOLD) return this.lastWet;
    return this.lastWet + this.dryTau() * Math.log(this.wetPeak / WET_THRESHOLD) * 1e3;
  }
  beginStep(kind, label) {
    this.dropFill();
    this.history.begin({ kind, label }, this.currentMeta());
    this.notifyHistory();
  }
  step(dt) {
    const { gl, g, programs: P } = this;
    const fixing = this.fixTimer > 0;
    if (fixing) {
      this.fixTimer -= dt;
      if (this.fixTimer <= 0) {
        this.wetPeak = 0;
        this.minAwakeUntil = 0;
        this.painted = null;
      }
    }
    const vel = this.velocity;
    const simTexel = [1 / vel.w, 1 / vel.h];
    const texel = [1 / this.dw, 1 / this.dh];
    const flow = this.params.flow;
    const rect = this.active;
    P.advectVelocity.bind();
    gl.uniform1i(P.advectVelocity.u.uVelocity, g.bindTex(0, vel.read.tex[0]));
    gl.uniform1i(P.advectVelocity.u.uWet, g.bindTex(1, this.wet.read.tex[0]));
    gl.uniform2fv(P.advectVelocity.u.uTexel, simTexel);
    gl.uniform1f(P.advectVelocity.u.uDt, dt);
    gl.uniform1f(P.advectVelocity.u.uDissipation, Math.exp(-dt * (3 - flow * 2.4)) * (fixing ? Math.exp(-dt * 7) : 1));
    g.draw(vel.write);
    vel.swap();
    P.curl.bind();
    gl.uniform1i(P.curl.u.uVelocity, g.bindTex(0, vel.read.tex[0]));
    gl.uniform2fv(P.curl.u.uTexel, simTexel);
    g.draw(this.curl);
    P.vorticity.bind();
    gl.uniform1i(P.vorticity.u.uVelocity, g.bindTex(0, vel.read.tex[0]));
    gl.uniform1i(P.vorticity.u.uCurl, g.bindTex(1, this.curl.tex[0]));
    gl.uniform2fv(P.vorticity.u.uTexel, simTexel);
    gl.uniform1f(P.vorticity.u.uCurlAmount, 4 + flow * 22);
    gl.uniform1f(P.vorticity.u.uDt, dt);
    g.draw(vel.write);
    vel.swap();
    P.divergence.bind();
    gl.uniform1i(P.divergence.u.uVelocity, g.bindTex(0, vel.read.tex[0]));
    gl.uniform2fv(P.divergence.u.uTexel, simTexel);
    g.draw(this.divergence);
    P.scale.bind();
    gl.uniform1i(P.scale.u.uTex, g.bindTex(0, this.pressure.read.tex[0]));
    gl.uniform1f(P.scale.u.uValue, 0.8);
    g.draw(this.pressure.write);
    this.pressure.swap();
    P.pressure.bind();
    gl.uniform1i(P.pressure.u.uDivergence, g.bindTex(1, this.divergence.tex[0]));
    gl.uniform2fv(P.pressure.u.uTexel, simTexel);
    for (let i = 0; i < PRESSURE_ITERATIONS; i++) {
      gl.uniform1i(P.pressure.u.uPressure, g.bindTex(0, this.pressure.read.tex[0]));
      g.draw(this.pressure.write);
      this.pressure.swap();
    }
    P.gradient.bind();
    gl.uniform1i(P.gradient.u.uPressure, g.bindTex(0, this.pressure.read.tex[0]));
    gl.uniform1i(P.gradient.u.uVelocity, g.bindTex(1, vel.read.tex[0]));
    gl.uniform2fv(P.gradient.u.uTexel, simTexel);
    g.draw(vel.write);
    vel.swap();
    P.advectWet.bind();
    gl.uniform1i(P.advectWet.u.uVelocity, g.bindTex(0, vel.read.tex[0]));
    gl.uniform1i(P.advectWet.u.uWet, g.bindTex(1, this.wet.read.tex[0]));
    gl.uniform2fv(P.advectWet.u.uSimTexel, simTexel);
    gl.uniform2fv(P.advectWet.u.uTexel, texel);
    gl.uniform1f(P.advectWet.u.uDt, dt);
    gl.uniform1f(P.advectWet.u.uDecay, Math.exp(-dt / this.dryTau()));
    gl.uniform1f(P.advectWet.u.uSpread, 0.12);
    gl.uniform1f(P.advectWet.u.uPin, this.params.pin ?? 0);
    gl.uniform1f(P.advectWet.u.uPinLo, PIN_LO);
    gl.uniform1f(P.advectWet.u.uPinHi, PIN_HI);
    gl.uniform1f(P.advectWet.u.uPinExact, this.params.pinExact ?? 0);
    g.draw(this.wet.write, rect);
    this.wet.swap();
    const settle = fixing ? 1 - Math.exp(-dt * 5) : 0;
    if (fixing) {
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
      P.bleach.bind();
      gl.uniform1i(P.bleach.u.uInkB, g.bindTex(0, this.ink.read.tex[1]));
      gl.uniform1f(P.bleach.u.uSettle, settle);
      g.draw(this.fixed, rect);
      gl.blendFunc(gl.ONE, gl.ONE);
      P.settle.bind();
      gl.uniform1i(P.settle.u.uInkA, g.bindTex(0, this.ink.read.tex[0]));
      gl.uniform1i(P.settle.u.uInkB, g.bindTex(1, this.ink.read.tex[1]));
      gl.uniform1f(P.settle.u.uSettle, settle);
      g.draw(this.fixed, rect);
      gl.disable(gl.BLEND);
    }
    const p = P.advectInk;
    p.bind();
    gl.uniform1i(p.u.uVelocity, g.bindTex(0, vel.read.tex[0]));
    gl.uniform1i(p.u.uInkA, g.bindTex(1, this.ink.read.tex[0]));
    gl.uniform1i(p.u.uInkB, g.bindTex(2, this.ink.read.tex[1]));
    gl.uniform1i(p.u.uWet, g.bindTex(3, this.wet.read.tex[0]));
    gl.uniform2fv(p.u.uSimTexel, simTexel);
    gl.uniform2fv(p.u.uTexel, texel);
    gl.uniform1f(p.u.uDt, dt);
    gl.uniform1f(p.u.uBleed, this.params.bleed);
    gl.uniform1f(p.u.uEdge, this.params.edge * 1.4);
    gl.uniform1f(p.u.uAspect, this.dw / this.dh);
    gl.uniform1f(p.u.uKeep, 1 - settle);
    gl.uniform3f(p.u.uBrush, this.brushNow.x, this.brushNow.y, this.brushNow.r);
    g.draw(this.ink.write, rect);
    this.ink.swap();
    // pool (materials-bench change): see poolFS; skipped at 0, which leaves the upstream step exactly
    const pool = (this.params.pool ?? 0) * 0.2;
    if (pool > 0) {
      const q = P.pool;
      q.bind();
      gl.uniform1i(q.u.uInkA, g.bindTex(0, this.ink.read.tex[0]));
      gl.uniform1i(q.u.uInkB, g.bindTex(1, this.ink.read.tex[1]));
      gl.uniform1i(q.u.uWet, g.bindTex(2, this.wet.read.tex[0]));
      gl.uniform2fv(q.u.uTexel, texel);
      gl.uniform1f(q.u.uPool, pool);
      g.draw(this.ink.write, rect);
      this.ink.swap();
    }
    this.dirty = union(this.dirty, rect);
  }
  /**
   * The active rect grows blindly each frame so the wet front can creep; left alone it
   * would cover the sheet in a minute, and every undo step would have to save all of
   * it. Now and then, find where there is actually water and cut the rect down to that.
   */
  trimActive() {
    const a = this.active;
    if (!a) return;
    const { gl, g } = this;
    const m = this.wetMask;
    const p = this.programs.wetMask;
    p.bind();
    gl.uniform1i(p.u.uWet, g.bindTex(0, this.wet.read.tex[0]));
    gl.uniform2f(p.u.uBlock, 1 / m.w, 1 / m.h);
    gl.uniform1f(p.u.uThreshold, WET_THRESHOLD);
    g.draw(m);
    gl.bindFramebuffer(gl.FRAMEBUFFER, m.fbo);
    gl.readPixels(0, 0, m.w, m.h, gl.RGBA, gl.UNSIGNED_BYTE, this.maskPixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
    const px = this.maskPixels;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      if (!px[(y * m.w + x) * 4]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    let next = null;
    if (x1 >= 0) {
      const wet = {
        x0: Math.max(0, x0 * MASK_BLOCK - MASK_MARGIN),
        y0: Math.max(0, y0 * MASK_BLOCK - MASK_MARGIN),
        x1: Math.min(this.dw, (x1 + 1) * MASK_BLOCK + MASK_MARGIN),
        y1: Math.min(this.dh, (y1 + 1) * MASK_BLOCK + MASK_MARGIN)
      };
      const r = { x0: Math.max(a.x0, wet.x0), y0: Math.max(a.y0, wet.y0), x1: Math.min(a.x1, wet.x1), y1: Math.min(a.y1, wet.y1) };
      if (r.x1 > r.x0 && r.y1 > r.y0) next = r;
    }
    if (next && next.x0 === a.x0 && next.y0 === a.y0 && next.x1 === a.x1 && next.y1 === a.y1) return;
    const w = a.x1 - a.x0, h = a.y1 - a.y0;
    for (const d of [this.ink, this.wet])
      d.read.views.forEach((v, i) => g.blit(v, a.x0, a.y0, d.write.views[i], a.x0, a.y0, w, h));
    if (next) this.active = next;
    else this.sleep();
  }
  /** Make both halves of the ping-pong buffers identical, then stop simulating. */
  sleep() {
    const rect = this.active;
    if (rect) {
      const { g } = this;
      const w = rect.x1 - rect.x0, h = rect.y1 - rect.y0;
      for (const d of [this.ink, this.wet])
        d.read.views.forEach((v, i) => g.blit(v, rect.x0, rect.y0, d.write.views[i], rect.x0, rect.y0, w, h));
    }
    for (const d of [this.velocity, this.pressure]) {
      this.g.clearTarget(d.read);
      this.g.clearTarget(d.write);
    }
    this.active = null;
    this.wetPeak = 0;
    this.flowSpeed = 0;
  }
  /* -------------------------------------------------------------- display */
  drawDisplay(target, view, scissor, flat = false, mode = MODE.screen, texture = true) {
    const { gl, g } = this;
    const p = this.programs.display;
    p.bind();
    gl.uniform1i(p.u.uInkA, g.bindTex(0, this.ink.read.tex[0]));
    gl.uniform1i(p.u.uInkB, g.bindTex(1, this.ink.read.tex[1]));
    gl.uniform1i(p.u.uFixedA, g.bindTex(2, this.fixed.tex[0]));
    gl.uniform1i(p.u.uFixedB, g.bindTex(3, this.fixed.tex[1]));
    gl.uniform1i(p.u.uWet, g.bindTex(4, this.wet.read.tex[0]));
    gl.uniform1i(p.u.uPaper, g.bindTex(5, this.paper.tex[0]));
    gl.uniform4f(p.u.uView, view.x, view.y, view.w, view.h);
    gl.uniform2f(p.u.uTexel, 1 / this.dw, 1 / this.dh);
    gl.uniform1f(p.u.uGranulation, this.params.granulation * 0.55);
    gl.uniform1f(p.u.uEdgeDarken, 0.8);
    gl.uniform1f(p.u.uFlat, flat ? 1 : 0);
    gl.uniform3fv(p.u.uDesk, DESK);
    gl.uniform1i(p.u.uMode, mode);
    this.paperUniforms(p, this.paperPreset, texture ? this.paperStrength : 0);
    const ref = mode === MODE.screen && !flat && this.refVisible ? this.ref : null;
    gl.uniform1f(p.u.uRefOpacity, ref ? this.refOpacity : 0);
    gl.uniform1i(p.u.uRef, g.bindTex(6, ref ? ref.tex : this.paper.tex[0]));
    const r = this.refRect;
    gl.uniform4f(p.u.uRefRect, r.x, r.y, r.w, r.h);
    const shadow = mode === MODE.screen && !target ? clamp(Math.min(view.w, view.h) / this.dpr * 0.05, 14, 48) * this.dpr : 0;
    gl.uniform1f(p.u.uShadow, shadow);
    gl.uniform1f(p.u.uDpr, this.dpr);
    g.draw(target, scissor, this.canvasSize);
  }
  render() {
    if (!this.dirtyAll && !this.dirty) return;
    let rect = null;
    if (!this.dirtyAll && this.dirty) {
      const v = this.view, d = this.dirty;
      rect = {
        x0: Math.floor(v.x + d.x0 / this.dw * v.w) - 2,
        y0: Math.floor(v.y + d.y0 / this.dh * v.h) - 2,
        x1: Math.ceil(v.x + d.x1 / this.dw * v.w) + 2,
        y1: Math.ceil(v.y + d.y1 / this.dh * v.h) + 2
      };
    }
    this.drawDisplay(null, this.view, rect);
    this.dirty = null;
    this.dirtyAll = false;
  }
  /* ------------------------------------------------------------ main loop */
  schedule() {
    if (!this.raf) {
      this.lastFrame = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }
  frame = (now) => {
    this.raf = 0;
    const dt = clamp((now - this.lastFrame) / 1e3, 1 / 240, 1 / 30);
    this.lastFrame = now;
    this.brushNow.r = 0;
    this.processInput(dt);
    const awake = this.active !== null && (this.stroke !== null || this.fixTimer > 0 || now < this.minAwakeUntil || now < this.wetUntil());
    if (awake) {
      this.flowSpeed *= Math.exp(-dt * (3 - this.params.flow * 2.4));
      this.growCarry += 0.4 + Math.min(3, 0.15 * this.flowSpeed * dt * (this.dw / this.velocity.w));
      const grow = Math.floor(this.growCarry);
      if (grow > 0) {
        this.growCarry -= grow;
        const a = this.active;
        this.touch({ x0: Math.max(0, a.x0 - grow), y0: Math.max(0, a.y0 - grow), x1: Math.min(this.dw, a.x1 + grow), y1: Math.min(this.dh, a.y1 + grow) }, false, false);
      }
      this.step(dt);
      if (this.fixTimer <= 0 && ++this.maskCounter >= MASK_EVERY) {
        this.maskCounter = 0;
        this.trimActive();
      }
    }
    this.render();
    if (this.history.evictions !== this.seenEvictions) this.notifyHistory();
    if (!awake && this.active) this.sleep();
    if (awake || this.stroke) this.schedule();
  };
};
export {
  BRUSH_PRESETS,
  DEFAULT_PARAMS,
  MAX_ZOOM,
  MIN_DOC_SIDE,
  MIN_ZOOM,
  PAPERS,
  WatercolorEngine,
  buildBrush,
  clampDocSize,
  pigmentFromHex
};

// The page's charcoal: the engine's strokes laid again at screen resolution, through the same stamp.
import { stamp, toothOf, paperTooth, rng } from "./engine.mjs";
import { M, PAPER, inkOf } from "./media.mjs";

export const PAPER_RGB = [247, 245, 240];
const VELLUM_RGB = [233, 229, 219];

// one colour per teacher, for the view that shows where each mark was learned
export const ORIGIN = {
  habit: { i: 1, rgb: [34, 31, 30] },
  "sv-a": { i: 2, rgb: [206, 102, 31] },
  "sv-b": { i: 3, rgb: [121, 92, 168] },
  "sv-c": { i: 4, rgb: [43, 104, 204] },
  "sv-d": { i: 5, rgb: [196, 38, 58] },
  "sv-e": { i: 6, rgb: [34, 150, 136] },
  "sv-f": { i: 7, rgb: [205, 158, 18] },
  "sv-g": { i: 8, rgb: [70, 140, 58] },
  "sv-h": { i: 9, rgb: [88, 104, 120] },
  "sv-i": { i: 10, rgb: [150, 70, 40] },
  yours: { i: 11, rgb: [205, 30, 120] },
};
const BY_INDEX = [];
for (const k in ORIGIN) BY_INDEX[ORIGIN[k].i] = ORIGIN[k].rgb;

// a teacher's colour can be taken from the thing itself
export function setOriginRGB(thing, rgb) {
  BY_INDEX[originIndex(thing)] = rgb;
}

// a value of the drawing as a colour: the medium's pigment below the paper, its white above
function lut(paper) {
  const t = new Uint8ClampedArray(1024 * 3);
  for (let k = 0; k < 1024; k++) {
    const v = k / 1023;
    for (let c = 0; c < 3; c++) {
      t[k * 3 + c] = v < PAPER ? M.rgb[c] + (paper[c] - M.rgb[c]) * Math.max(0, (v - M.dark) / (PAPER - M.dark)) : paper[c] + (M.whiteRGB[c] - paper[c]) * Math.min(1, (v - PAPER) / (M.whiteV - PAPER));
    }
  }
  return t;
}
let LUT = null, LUT_FOR = null;
const lutNow = () => (LUT_FOR === M.key + M.white ? LUT : ((LUT_FOR = M.key + M.white), (LUT = lut(M.paperRGB || PAPER_RGB))));

// the paper's tooth at screen resolution: the engine's tooth, magnified, with finer fibre on top
function surfaceTooth(W, H, scale, sw, sh, seed) {
  const eg = paperTooth(W, H, seed);
  const R = rng(seed * 7 + 3);
  const fine = new Float32Array((sw + 2) * (sh + 2));
  for (let i = 0; i < fine.length; i++) fine[i] = R();
  const g = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    const v = Math.min(H - 1.001, y / scale), iy = v | 0, ty = v - iy;
    for (let x = 0; x < sw; x++) {
      const u = Math.min(W - 1.001, x / scale), ix = u | 0, tx = u - ix;
      const a = eg[iy * W + ix], b = eg[iy * W + ix + 1], c = eg[(iy + 1) * W + ix], d = eg[(iy + 1) * W + ix + 1];
      const coarse = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
      const f = (fine[y * (sw + 2) + x] + fine[y * (sw + 2) + x + 1] + fine[(y + 1) * (sw + 2) + x]) / 3;
      // laid paper: faint horizontal lines about every third of an engine pixel's width apart
      const laid = 0.5 + 0.5 * Math.sin((y / scale) * 6.1 + Math.sin(x * 0.013) * 0.8);
      g[y * sw + x] = 0.7 * coarse + 0.18 * f + 0.12 * laid;
    }
  }
  return g;
}

let shared = null; // scratch buffers shared by every surface of the same size
function scratch(n) {
  if (!shared || shared.A.length < n) shared = { A: new Float32Array(n), gen: new Uint32Array(n), touched: new Int32Array(n), g: 0 };
  return shared;
}

export class Surface {
  constructor(W, H, scale, { seed = 11, vellum = false } = {}) {
    this.W = W;
    this.H = H;
    this.scale = scale;
    this.sw = Math.max(1, Math.round(W * scale));
    this.sh = Math.max(1, Math.round(H * scale));
    const n = this.sw * this.sh;
    this.C = new Float32Array(n).fill(PAPER);
    this.owner = new Uint8Array(n);
    this.grain = surfaceTooth(W, H, scale, this.sw, this.sh, seed);
    this.img = new ImageData(this.sw, this.sh);
    this.vellum = vellum;
    this.mode = "charcoal";
    this.dirty = [0, 0, this.sw - 1, this.sh - 1];
    this.fillAll();
  }

  lay(m, pts, dark, origin) {
    const s = scratch(this.sw * this.sh);
    const g = ++s.g;
    const nt = stamp(m, pts, this.scale, this.sw, this.sh, s.A, s.gen, g, s.touched, 3);
    const ink = inkOf(dark);
    const { C, owner, grain, sw } = this;
    let x0 = this.sw, y0 = this.sh, x1 = -1, y1 = -1;
    for (let k = 0; k < nt; k++) {
      const i = s.touched[k];
      const aa = s.A[i] * toothOf(m, grain[i]);
      C[i] += aa * (ink - C[i]);
      if (aa > 0.12) owner[i] = origin;
      const x = i % sw, y = (i / sw) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x1 >= 0) this.grow(x0, y0, x1, y1);
  }

  grow(x0, y0, x1, y1) {
    const d = this.dirty;
    this.dirty = d ? [Math.min(d[0], x0), Math.min(d[1], y0), Math.max(d[2], x1), Math.max(d[3], y1)] : [x0, y0, x1, y1];
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.dirty = [0, 0, this.sw - 1, this.sh - 1];
  }

  fillAll() {
    this.dirty = [0, 0, this.sw - 1, this.sh - 1];
  }

  // write the dirty rectangle into the canvas. Only the ink is painted: bare paper stays transparent so
  // the drawing sits on the sketchbook page itself (a vellum sheet is milky instead).
  paint(ctx) {
    const d = this.dirty;
    if (!d) return;
    this.dirty = null;
    const [x0, y0, x1, y1] = d;
    const { C, owner, sw, img } = this;
    const px = img.data, prov = this.mode === "origin", vel = this.vellum;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * sw + x, o = i * 4;
        const v = C[i];
        const dark = v < PAPER;
        const a = dark ? Math.min(1, (PAPER - v) / (PAPER - M.dark)) : Math.min(1, (v - PAPER) / (M.whiteV - PAPER));
        let rgb = dark ? M.rgb : M.whiteRGB;
        if (prov && owner[i]) {
          const c = BY_INDEX[owner[i]];
          rgb = dark ? c : [c[0] + (255 - c[0]) * 0.6, c[1] + (255 - c[1]) * 0.6, c[2] + (255 - c[2]) * 0.6];
        }
        if (vel) {
          // milky sheet, ink on it
          const k = Math.pow(a, 0.85);
          px[o] = VELLUM_RGB[0] + (rgb[0] - VELLUM_RGB[0]) * k;
          px[o + 1] = VELLUM_RGB[1] + (rgb[1] - VELLUM_RGB[1]) * k;
          px[o + 2] = VELLUM_RGB[2] + (rgb[2] - VELLUM_RGB[2]) * k;
          px[o + 3] = 214 + 41 * k;
        } else {
          px[o] = rgb[0];
          px[o + 1] = rgb[1];
          px[o + 2] = rgb[2];
          px[o + 3] = 255 * Math.min(1, prov ? Math.pow(a, 0.8) : a);
        }
      }
    }
    ctx.putImageData(img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }
}

// a specimen of a mark, drawn on a scrap of the same paper, fitted to the scrap
export function specimen(canvas, m, cssW, cssH, dpr, most = 0.62) {
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const R = rng(97 + (m.id || 0));
  const lines = m.lines > 1 ? 1 : m.mode === "fixed" || m.mode === "across" ? 4 : 1;
  const step = Math.max(0.7, Math.min(m.w * 0.4, 3));
  const len = Math.min(m.len, 200);
  const paths = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < lines; k++) {
    const pts = [];
    let a = lines > 1 ? (m.mode === "fixed" ? -1.0 : -0.35) : -m.curl * len * 0.5;
    let x = lines > 1 ? k * Math.max(m.w * 1.7, 3.4) : 0, y = 0;
    for (let L = 0; L <= len; L += step) {
      pts.push(x, y);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      a += m.curl * step + (R() - 0.5) * m.jit;
      // a zigzag swings either side of its course, turning back every zper
      const az = m.mode === "zig" ? a + (((L / m.zper) | 0) % 2 ? m.zamp : -m.zamp) : a;
      x += Math.cos(az) * step;
      y += Math.sin(az) * step;
    }
    paths.push(pts);
  }
  const pad = m.w / 2 + 2;
  const bw = x1 - x0 + 2 * pad, bh = y1 - y0 + 2 * pad;
  const s = Math.min(most * dpr, canvas.width / bw, canvas.height / bh);
  const W = Math.ceil(canvas.width / s), H = Math.ceil(canvas.height / s);
  const ox = (W - (x1 - x0)) / 2 - x0, oy = (H - (y1 - y0)) / 2 - y0;
  const surf = new Surface(W, H, s, { seed: 5 + (m.id || 0) });
  for (const pts of paths) {
    for (let i = 0; i < pts.length; i += 2) {
      pts[i] += ox;
      pts[i + 1] += oy;
    }
    surf.lay(m, pts, true, 0);
  }
  surf.paint(canvas.getContext("2d"));
}

// one value of the drawing as the page shows it (for study thumbnails)
export function tintInto(gray, out) {
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    const LUT = lutNow(), t = Math.max(0, Math.min(1023, ((gray[i] / 255) * 1023) | 0)) * 3;
    out[j] = LUT[t];
    out[j + 1] = LUT[t + 1];
    out[j + 2] = LUT[t + 2];
    out[j + 3] = 255;
  }
}

export function originIndex(thing) {
  if (ORIGIN[thing]) return ORIGIN[thing].i;
  return String(thing).startsWith("yours") ? ORIGIN.yours.i : ORIGIN.habit.i;
}
export const originRGB = (thing) => BY_INDEX[originIndex(thing)];

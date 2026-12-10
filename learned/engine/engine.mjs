// know between — a drawing hand whose marks can only be learned from things it looks at.
//
// The hand keeps a vocabulary of mark types. It draws an encounter greedily: at a place where the drawing
// is wrong it tries the marks it has and lays down the one that makes the drawing least wrong, if that
// mark pays for itself. Where nothing it has can answer the thing, it studies: it tries a handful of new
// marks in that spot against everything it already has, and keeps one only when the thing demands it by
// more than the price of carrying a new mark. A hand that never pays that price draws everything in its
// familiar rhythm.
//
// What a drawing is answerable to: the thing's edges, pixel by pixel, and its masses, judged over 4px
// blocks, so that hatching can read as tone the way it does at arm's length.
//
// Pure module: no DOM. Runs in a worker, in node, and on the page.

// White paper; the pigment, its marks and an optional white on top come from the live medium (media.mjs).
// (The original sat on a mid-tone ground at 0.6 and lifted every light with chalk.)
import { M, PAPER, inkOf } from "./media.mjs";
export { PAPER };
const BLOCK = 4;
const CELL = 8; // a multiple of BLOCK

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- looking

function blur(src, W, H, sigma) {
  const r = Math.ceil(sigma * 3);
  const k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) s += k[i + r] = Math.exp((-i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] /= s;
  const tmp = new Float32Array(W * H);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let i = -r; i <= r; i++) v += src[row + Math.min(W - 1, Math.max(0, x + i))] * k[i + r];
      tmp[row + x] = v;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let i = -r; i <= r; i++) v += tmp[Math.min(H - 1, Math.max(0, y + i)) * W + x] * k[i + r];
      out[y * W + x] = v;
    }
  }
  return out;
}

function percentile(arr, p) {
  const bins = new Uint32Array(1024);
  for (let i = 0; i < arr.length; i++) bins[Math.max(0, Math.min(1023, (arr[i] * 1023) | 0))]++;
  let acc = 0;
  for (let b = 0; b < 1024; b++) if ((acc += bins[b]) >= p * arr.length) return b / 1023;
  return 1;
}

const linear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

// A thing, as the hand can see it: values, edges, which way the edges run, how wide its features are.
// `px` is RGBA (canvas ImageData) or RGB; `labels` optionally names regions of the thing.
export function look(px, W, H, { stride = px.length / (W * H), labels = null, name = "", colour = 0.9, sheet = false } = {}) {
  const N = W * H;
  const L = new Float32Array(N), A = new Float32Array(N), Bb = new Float32Array(N);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let i = 0; i < N; i++) {
    const r = linear(px[i * stride] / 255), g = linear(px[i * stride + 1] / 255), b = linear(px[i * stride + 2] / 255);
    const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089;
    const fy = f(Y);
    L[i] = (116 * fy - 16) / 100;
    A[i] = (5 * (f(X) - fy)); // CIELAB a and b, over 100
    Bb[i] = (2 * (fy - f(Z)));
  }
  // colour, read as value: a painting keeps planes apart by hue as much as by lightness. The draughtsman's
  // convention: warm comes forward and reads light, cool recedes and reads dark (so a pink mountain lifts
  // off a violet sky, and a blue one settles into a dark mass). Temperature is mostly CIELAB b (yellow
  // against blue), with some a (red against green).
  if (colour > 0) {
    const C = new Float32Array(N);
    let mC = 0, mL = 0;
    for (let i = 0; i < N; i++) {
      C[i] = Bb[i] + 0.35 * A[i];
      mC += C[i];
      mL += L[i];
    }
    mC /= N;
    mL /= N;
    let sC = 0, sL = 0;
    for (let i = 0; i < N; i++) {
      sC += (C[i] - mC) ** 2;
      sL += (L[i] - mL) ** 2;
    }
    sC = Math.sqrt(sC / N);
    sL = Math.sqrt(sL / N);
    // a nearly grey thing has no temperature to read; do not amplify its noise
    const w = (colour * Math.min(1, sC / 0.06) * sL) / (sC || 1);
    for (let i = 0; i < N; i++) L[i] += w * (C[i] - mC);
  }
  // a value study stretches the thing's range onto the paper's range, most of the way
  // a drawing is ink on a sheet that is itself toned: the sheet's own tone is the paper, and only what is
  // darker than it asks for a mark. Most of a drawing is bare sheet, so a high percentile finds its tone.
  if (sheet) {
    // (a medium can say where the paper sits: a draughtsman of dark masses leaves only his lightest bare)
    const paper = Math.max(0.05, percentile(L, M.paperAt ?? 0.7));
    for (let i = 0; i < N; i++) L[i] = Math.min(1, L[i] / paper);
    // an old sheet is foxed, stained and uneven; a medium can say how much darkening is still just paper
    // (a share of the sheet's own range, so a faint drawing is not erased along with its stains)
    const q = (M.quiet || 0) * (1 - percentile(L, 0.01));
    if (q > 0) for (let i = 0; i < N; i++) L[i] = 1 - Math.max(0, 1 - L[i] - q) / (1 - q);
  }
  // a wash medium keeps (a share of) a sheet's own values, so a pale grey wash stays paler; otherwise the
  // sheet's darkest goes to the medium's black
  const lo = (sheet ? 1 - (M.keepRange || 0) : 1) * percentile(L, 0.01), hi = sheet ? 1 : percentile(L, 0.995), span = Math.max(0.08, hi - lo);
  for (let i = 0; i < N; i++) L[i] = Math.max(0, Math.min(1, 0.78 * (0.03 + (0.94 * (L[i] - lo)) / span) + 0.22 * L[i]));
  // on white paper the study is keyed high, onto the medium's own range: midtones lift toward the paper
  // so pigment is spent on the darks, nothing is darker than the medium goes or lighter than the paper
  // a painting keeps its planes apart by colour more than value, so the study pulls neighbouring planes
  // apart (local contrast) and keys each thing to itself: its median lands light, whatever it started as
  const Lb = blur(L, W, H, 8);
  for (let i = 0; i < N; i++) L[i] = Math.max(0, Math.min(1, L[i] + 0.7 * (L[i] - Lb[i])));
  const med = Math.max(0.05, Math.min(0.95, percentile(L, 0.5)));
  // a painting is keyed to itself; a drawing already is (its sheet is the paper), so only the medium's lift applies
  const key = (sheet ? 1 : Math.max(0.25, Math.min(1.2, Math.log(0.78) / Math.log(med)))) * (M.lift / 0.6);
  for (let i = 0; i < N; i++) L[i] = M.dark + (PAPER - M.dark) * Math.pow(L[i], key);
  const T = blur(L, W, H, 0.6);

  // the structure tensor gives an edge field: which way a mark that follows the thing should go
  const Ls = blur(L, W, H, 1.0);
  const jxx = new Float32Array(N), jxy = new Float32Array(N), jyy = new Float32Array(N);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const gx = (Ls[i - W + 1] + 2 * Ls[i + 1] + Ls[i + W + 1] - Ls[i - W - 1] - 2 * Ls[i - 1] - Ls[i + W - 1]) / 8;
      const gy = (Ls[i + W - 1] + 2 * Ls[i + W] + Ls[i + W + 1] - Ls[i - W - 1] - 2 * Ls[i - W] - Ls[i - W + 1]) / 8;
      jxx[i] = gx * gx;
      jxy[i] = gx * gy;
      jyy[i] = gy * gy;
    }
  }
  const sxx = blur(jxx, W, H, 3), sxy = blur(jxy, W, H, 3), syy = blur(jyy, W, H, 3);
  const tx = new Float32Array(N), ty = new Float32Array(N), coh = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = sxx[i], b = sxy[i], c = syy[i];
    const phi = 0.5 * Math.atan2(2 * b, a - c);
    tx[i] = -Math.sin(phi);
    ty[i] = Math.cos(phi);
    const tr = a + c;
    coh[i] = tr > 1e-9 ? Math.pow((2 * Math.sqrt(((a - c) * (a - c)) / 4 + b * b)) / tr, 2) : 0;
  }

  // characteristic width: the scale at which the thing's ridges and blobs answer most strongly
  const scale = new Float32Array(N).fill(0.8), best = new Float32Array(N);
  for (const s of [0.8, 1.6, 3.2, 6.4, 12.8]) {
    const B = blur(L, W, H, s);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const lap = Math.abs(B[i - 1] + B[i + 1] + B[i - W] + B[i + W] - 4 * B[i]) * s * s;
        if (lap > best[i]) (best[i] = lap), (scale[i] = s);
      }
    }
  }

  // what a drawing answers to: the thing's forward differences, and its sums over blocks
  const tgx = new Float32Array(N), tgy = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      tgx[i] = x < W - 1 ? T[i + 1] - T[i] : 0;
      tgy[i] = y < H - 1 ? T[i + W] - T[i] : 0;
    }
  }
  const bw = Math.ceil(W / BLOCK), bh = Math.ceil(H / BLOCK);
  const sT = new Float32Array(bw * bh), nB = new Float32Array(bw * bh);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const b = ((y / BLOCK) | 0) * bw + ((x / BLOCK) | 0);
      sT[b] += T[y * W + x];
      nB[b]++;
    }
  }
  return { name, W, H, T, tx, ty, coh, scale, tgx, tgy, bw, bh, sT, nB, labels };
}

export function labelAt(thing, x, y) {
  if (!thing.labels) return thing.name;
  const u = x / thing.W, v = y / thing.H;
  if (thing.labels.where) {
    // a picture nobody has labelled: say where in it
    const col = u < 0.34 ? "left" : u > 0.66 ? "right" : "", row = v < 0.34 ? "top" : v > 0.66 ? "bottom" : "";
    return `${thing.labels.where}${row || col ? [row, col].filter(Boolean).join(" ") : "the middle"}`;
  }
  for (const r of thing.labels.regions || []) {
    if (r.box) {
      const [l, t, rr, b] = r.box;
      if (u >= l && u <= rr && v >= t && v <= b) return r.label;
    } else if (r.circle) {
      const [cx, cy, rad] = r.circle;
      if ((u - cx) ** 2 + (((v - cy) * thing.H) / thing.W) ** 2 <= rad * rad) return r.label;
    } else if (r.ellipse) {
      const [cx, cy, rx, ry] = r.ellipse;
      const [l, t, rr, b] = r.within || [0, 0, 1, 1];
      if (((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1 && u >= l && u <= rr && v >= t && v <= b) return r.label;
    } else if (r.poly) {
      let inside = false;
      const p = r.poly;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if (p[i][1] > v !== p[j][1] > v && u < ((p[j][0] - p[i][0]) * (v - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
      }
      if (inside) return r.label;
    }
  }
  return thing.labels.rest || thing.name;
}

// ---------------------------------------------------------------- marks

// A mark type. Lengths and widths are engine pixels at a 440px long side.
//   mode  along (follows the thing's edges), across (cross-contour), fixed (a set angle)
//   bend  how strongly it turns toward the thing's field; curl, its own turning: the hand's rhythm
//   flat  broad marks are made with the side of the stick, a band with square ends
export function mark(p) {
  // no stick is wider than about a ninth of the sheet; without this, copying the most-used mark
  // wider and wider turns marks into washes
  const w = Math.min(48, p.w);
  return {
    id: p.id ?? 0,
    mode: p.mode ?? "along",
    len: Math.min(240, Math.max(p.len, w * (p.kind === 'knife' ? 0.5 : 3))), // knife facets can be shorter than their width
    w,
    bend: p.bend ?? 0.7,
    curl: p.curl ?? 0,
    taper: p.taper ?? 0.7,
    soft: p.soft ?? 0.5,
    press: p.press ?? 0.6,
    jit: p.jit ?? 0.04,
    angle: p.angle ?? 1.05,
    flat: p.flat ?? (w >= M.flatAt ? 1 : 0),
    kind: p.kind ?? M.kind, // stick, brush, point, dots
    dry: p.dry ?? 0, // brush: how soon the bristles run out of ink
    dot: p.dot ?? 1, // dots: the pen's radius
    gap: p.gap ?? 2.5, // dots: spacing along the stroke
    lines: p.lines ?? 1, // a hatch is several parallel lines laid as one mark
    nib: p.nib ?? 0.65, // reed pen: the angle of the cut nib; the line is broad across it and thin along it
    zper: p.zper ?? 5, // zigzag: how far the pen runs before it turns back
    zamp: p.zamp ?? 1.15, // zigzag: how sharply it turns
    spacing: p.spacing ?? 0,
    origin: p.origin ?? { thing: "habit", label: "came with the hand" },
    fam: p.fam ?? 0.3,
    uses: 0,
    win: 0,
  };
}

// the hand it came with: sweeping gesture curves in two sizes, both turning the same way
export function habit() {
  return M.habit.map((p, k) => mark({ ...p, id: k + 1, fam: 1 }));
}

export function describe(m) {
  if (m.kind === 'knife') return `${m.w < 5 ? 'fine edge' : m.len < m.w * 1.5 ? 'short facet' : m.w > 18 ? 'broad spread' : 'blade pull'}${m.bend > 0.4 ? ', following' : ''}`;
  // several lines laid as one mark: a hatch, a run of dashes, or a contour said more than once
  if (m.lines > 1) {
    if (m.lines <= 3 && m.mode === "along") return `contour restated ${m.lines === 2 ? "twice" : "three times"}`;
    const dens = m.spacing < 2.2 ? "close " : m.spacing > 3.6 ? "open " : "";
    if (m.kind === "reed" && m.mode === "fixed" && m.len < 20) return `${dens}run of dashes`;
    const how = m.mode === "across" ? " across the form" : m.mode === "along" ? " along the form" : "";
    return `${dens}${m.kind === "brush" ? "ink " : ""}hatching${how}`;
  }
  if (m.mode === "zig") return `${m.zper < 4 ? "tight " : m.zper > 6 ? "open " : ""}zigzag hatching`;
  if (m.kind === "wash") return `${m.w > 26 ? "broad " : m.w < 14 ? "narrow " : ""}${m.press < 0.35 ? "pale " : ""}wash`;
  if (m.kind === "reed") {
    const length = m.len > 110 ? "long " : m.len < 30 ? "short " : "";
    const shape = Math.abs(m.curl) > 0.01 ? "sweep" : m.bend < 0.3 ? "straight" : "contour";
    const touch = m.dry > 0.45 ? "dry " : m.w > 4.5 ? "heavy " : m.w < 1.6 ? "fine " : "";
    return `${length}${touch}reed-pen ${shape}`.trim();
  }
  if (m.kind === "dots") {
    const tone = m.gap < 1.8 ? "dense" : m.gap > 2.9 ? "loose" : "";
    const shape = m.w < 1.8 ? "dotted line" : m.w > 14 ? "stipple field" : "stipple";
    return `${tone} ${m.dot > 1.3 ? "heavy " : m.dot < 0.9 ? "fine " : ""}${shape}`.trim();
  }
  if (m.kind === "brush") {
    const length = m.len > 110 ? "long " : m.len < 26 ? "short " : "";
    const shape = m.mode === "fixed" ? "hatching" : Math.abs(m.curl) > 0.01 ? "sweep" : m.bend < 0.3 ? "straight" : "stroke";
    const touch = m.dry > 0.6 ? "dry-brush " : m.dry > 0.25 ? "half-dry " : m.w > 9 ? "loaded " : "";
    const size = m.w < 1.6 ? "fine-line " : m.w > 14 ? "broad " : "";
    return `${length}${touch}${size}${shape}`.trim();
  }
  const length = m.len > 110 ? "long " : m.len < 26 ? "short " : "";
  if (m.flat) {
    const how = m.mode === "fixed" ? " hatching" : m.bend < 0.3 ? "" : ", following";
    const width = m.w < 14 ? "narrow " : m.w > 24 ? "wide " : "";
    const touch = m.press < 0.3 ? "light " : m.soft > 0.85 ? "soft " : "";
    return `${length}${touch}${width}side stroke${how}`;
  }
  const size = m.w < 2 ? "hairline" : m.w < 4 ? "thin" : m.w > 7.5 ? "heavy" : "";
  const shape =
    m.mode === "across" ? "cross-contour" : m.mode === "fixed" ? "hatching" : Math.abs(m.curl) > 0.01 ? "sweep" : m.jit > 0.2 ? "broken line" : m.bend < 0.3 ? "straight" : "edge line";
  const edge = m.soft > 0.85 ? "soft " : m.soft < 0.3 && shape !== "straight" ? "hard " : "";
  if (size === "hairline" && (shape === "straight" || shape === "edge line")) return `${length}hairline${shape === "straight" ? ", straight" : ""}`;
  return `${length}${edge}${size ? size + " " : ""}${shape}`.trim();
}

// how far apart two marks are, as a hand would feel it
function apart(a, b) {
  return (
    Math.abs(Math.log(a.len / b.len)) +
    1.4 * Math.abs(Math.log(a.w / b.w)) +
    (a.mode !== b.mode ? 1 : 0) +
    Math.abs(a.bend - b.bend) +
    25 * Math.abs(a.curl - b.curl) +
    0.6 * Math.abs(a.soft - b.soft) +
    (a.flat !== b.flat ? 0.5 : 0) +
    ((a.jit > 0.2) !== (b.jit > 0.2) ? 0.6 : 0) +
    (a.kind !== b.kind ? 1 : 0) +
    1.5 * Math.abs(a.dry - b.dry) +
    Math.abs(a.lines - b.lines) * 0.25 +
    (a.kind === "dots" ? Math.abs(Math.log(a.gap / b.gap)) + Math.abs(Math.log(a.dot / b.dot)) : 0)
  );
}

// ---------------------------------------------------------------- the stroke itself

// Rasterize a stroke's coverage at `scale` (engine pixels -> surface pixels) into A. Within one stroke,
// coverage is the max of its stamps: one pass of charcoal does not darken where it overlaps itself.
// Pixels touched for the first time in generation g are listed in `touched`; returns how many.
// The engine and the page both draw through this, so what is seen is exactly what was judged.
// a repeatable coin toss, so the engine and the page break a brush or place a dot identically
function hash(a, b) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b + 0x632be5ab) | 0, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

export function stamp(m, pts, scale, W, H, A, gen, g, touched, dense = 1) {
  let nt = 0;
  const n = pts.length / 2;
  // strokes are identified by where they start, at float32 precision (how the page receives them)
  const sid = (Math.floor(Math.fround(pts[0]) * 16) * 73856093) ^ (Math.floor(Math.fround(pts[1]) * 16) * 19349663);
  const brush = m.kind === "brush", dots = m.kind === "dots", reed = m.kind === "reed", wash = m.kind === "wash";
  // a brush touched lightly does not lay a flat grey: it skips and breaks, as if it were running dry
  const dry = brush ? Math.min(0.95, m.dry + 0.9 * Math.max(0, 0.85 - m.press)) : 0;
  const nb = brush ? Math.max(3, Math.min(40, Math.round(m.w * 1.3))) : 0; // bristles across the brush
  const dotEvery = dots ? Math.max(1, Math.round(m.gap / Math.max(0.7, Math.min(m.w * 0.4, 3)))) : 0;
  const w = m.w * scale;
  const step = Math.max(0.7, Math.min(m.w * 0.4, 3));
  const rim = 0.7 * scale;
  // the side of the stick is an ellipse across the stroke; the page lays stamps `dense` times closer
  // than the engine judged them, so edges are smooth instead of scalloped
  const raFlat = Math.max(0.9, step * 1.6) * scale;
  const total = (n - 1) * dense;
  for (let li = 0; li < m.lines; li++) {
  // each line of a hatch is offset across the stroke, and starts and stops a little differently
  // (and a hand's lines are never evenly spaced, nor all the same length: the patch has ragged ends)
  const hatch = m.lines > 1;
  const lo = (li - (m.lines - 1) / 2 + 0.35 * (hash(sid + 17, li) - 0.5)) * m.spacing;
  const lp = hatch ? 0.55 + 0.45 * hash(sid + 19, li) : 1; // each line of a hatch pressed a little differently
  // a hand's patch is a lens, not a rectangle: the middle lines run longest, the outer ones are shorter
  const edge = hatch ? Math.abs(li - (m.lines - 1) / 2) / ((m.lines - 1) / 2) : 0;
  const trim = hatch ? 0.06 + 0.34 * edge * edge : 0;
  const t0 = hatch ? trim * (0.4 + 0.9 * hash(sid + 11, li)) : 0, t1 = hatch ? 1 - trim * (0.4 + 0.9 * hash(sid + 13, li)) : 1;
  // and its lines are not parallel: each turns a little about the patch's middle, so the patch fans
  const fan = hatch ? (hash(sid + 23, li) - 0.5) * 0.12 + (li - (m.lines - 1) / 2) * 0.012 : 0;
  for (let q = 0; q <= total; q++) {
    const k = Math.min(n - 1, Math.floor(q / dense)), j = q - k * dense;
    const k2 = Math.min(n - 1, k + 1), f0 = j / dense;
    const t = n > 1 ? q / total : 0.5;
    if (t < t0 || t > t1) continue;
    const sw = Math.sin(Math.PI * t);
    let r = Math.max(0.55 * scale, (w / 2) * (1 - (m.flat ? 0.25 : 0.85) * m.taper * (1 - sw)));
    // the side of the stick arrives and leaves softly rather than ending in a square cut
    const ends = m.flat ? Math.pow(Math.min(1, t / 0.22, (1 - t) / 0.22), 0.8) : 1;
    let p = lp * m.press * ends * (1 - (m.flat ? 0.5 : 0.45) * m.taper * (1 - Math.sqrt(sw)));
    if (hatch) {
      // pressed on at the start, flicked off at the end
      const u = (t - t0) / (t1 - t0 || 1);
      p *= Math.min(1, u * 7) * (1 - 0.75 * u ** 1.6);
      r *= 1 - 0.35 * u;
    }
    let cx = (pts[2 * k] + (pts[2 * k2] - pts[2 * k]) * f0) * scale;
    let cy = (pts[2 * k + 1] + (pts[2 * k2 + 1] - pts[2 * k + 1]) * f0) * scale;
    const ka = Math.max(0, k - (j === 0 ? 1 : 0)), kb = Math.min(n - 1, k + 1);
    let ux = pts[2 * kb] - pts[2 * ka], uy = pts[2 * kb + 1] - pts[2 * ka + 1];
    const ul = Math.hypot(ux, uy) || 1;
    ux /= ul;
    uy /= ul;
    const off = lo + (hatch ? (t - 0.5) * m.len * fan : 0);
    if (off) (cx += -uy * off * scale), (cy += ux * off * scale);
    if (reed) {
      // a cut reed is broad across its nib and thin along it, so the line swells and narrows as it turns;
      // it runs out of ink as it goes, and skips where it is running dry
      r = Math.max(0.45 * scale, r * (0.28 + 0.72 * Math.abs(Math.sin(Math.atan2(uy, ux) - m.nib))));
      p *= 1 - 0.55 * m.dry * t;
      if (m.dry > 0 && hash(sid + 7, (t * m.len * 0.45) | 0) < m.dry * 0.6 * t) p *= 0.12;
    }
    // a pen that dots: one dot every few steps, scattered across the stroke's width
    if (dots) {
      if (j !== 0 || k % dotEvery) continue;
      const off = (hash(sid, k) - 0.5) * m.w, along = (hash(sid + 1, k) - 0.5) * m.gap * 0.6;
      cx += (-uy * off + ux * along) * scale;
      cy += (ux * off + uy * along) * scale;
      // a lighter touch makes smaller, greyer dots; no two dots quite the same
      const hd = hash(sid + 2, k);
      r = m.dot * (0.55 + 0.45 * m.press) * (0.6 + 0.8 * hd * hd) * scale;
      p *= 0.6 + 0.4 * hash(sid + 4, k);
    }
    const e = r * (1 - m.soft);
    const ra = m.flat ? raFlat : r;
    // exact spans: for each row, the x-interval inside the stamp grown by the soft rim
    const s2 = (r + rim) * (r + rim);
    let qa = 0, qb = 0, qc = 0, hy;
    if (m.flat) {
      const ka2 = (r * r) / (ra * ra);
      qa = ka2 * ux * ux + uy * uy;
      qb = 2 * ux * uy * (ka2 - 1);
      qc = ka2 * uy * uy + ux * ux;
      hy = Math.sqrt((s2 * qa) / (qa * qc - (qb * qb) / 4));
    } else hy = r + rim;
    const by0 = Math.max(0, Math.floor(cy - hy)), by1 = Math.min(H - 1, Math.ceil(cy + hy));
    for (let y = by0; y <= by1; y++) {
      const dy = y + 0.5 - cy;
      let xl, xr;
      if (m.flat) {
        const bq = qb * dy, disc = bq * bq - 4 * qa * (qc * dy * dy - s2);
        if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        xl = (-bq - sq) / (2 * qa);
        xr = (-bq + sq) / (2 * qa);
      } else {
        const h = s2 - dy * dy;
        if (h < 0) continue;
        xr = Math.sqrt(h);
        xl = -xr;
      }
      const x0 = Math.max(0, Math.floor(cx + xl - 0.5)), x1 = Math.min(W - 1, Math.ceil(cx + xr - 0.5));
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        let d;
        if (m.flat) {
          const al = dx * ux + dy * uy, ac = dy * ux - dx * uy;
          d = r * Math.sqrt((al / ra) ** 2 + (ac / r) ** 2);
        } else d = Math.sqrt(dx * dx + dy * dy);
        if (d > r + rim) continue;
        let f = d <= e ? 1 : 1 - (d - e) / (r - e + rim);
        if (f <= 0) continue;
        f = f * f * (3 - 2 * f);
        if (wash) {
          // a wash dries darker at its edge (the tide line) and a little uneven inside
          const q = d / (r + rim);
          f *= 0.5 + 0.5 * Math.min(1, Math.max(0, (q - 0.5) / 0.4)) ** 2;
          f *= 0.82 + 0.36 * hash(sid + 9, (((x / scale) | 0) * 131 + ((y / scale) | 0)) | 0);
          if (f <= 0) continue;
        }
        if (brush) {
          // which bristle laid this pixel; a dry brush loses bristles along the stroke, and skips
          const u = Math.max(-1, Math.min(0.999, (dy * ux - dx * uy) / (r || 1)));
          const b = ((u + 1) * 0.5 * nb) | 0;
          const out = 1 - dry * (0.2 + 0.8 * hash(sid, b)); // where this bristle runs dry
          if (t > out) f *= Math.max(0, 1 - (t - out) * 10);
          if (dry > 0 && hash(sid + 3 + b, (t * m.len * 0.7) | 0) < dry * 0.55 * t) f *= 0.12;
          if (hash(sid + 5, b) < dry * 0.2) f *= 0.25; // a bristle that never held much
          if (f <= 0) continue;
          f = Math.min(1, f * (1 + 1.2 * (dry - m.dry))); // where a dry brush does touch, it is still ink
        }
        const i = y * W + x;
        if (gen[i] !== g) {
          gen[i] = g;
          A[i] = 0;
          touched[nt++] = i;
        }
        if (p * f > A[i]) A[i] = p * f;
      }
    }
  }
  }
  return nt;
}

// the side of the stick skates over the valleys and leaves the paper's grain showing
// (each medium catches the tooth its own way)
export const toothOf = (m, grain) => M.tooth(m, grain);

// ---------------------------------------------------------------- drawing

export class Drawing {
  constructor(thing, hand, opts = {}) {
    const { W, H } = thing;
    Object.assign(this, { thing, hand, W, H });
    this.C = new Float32Array(W * H).fill(PAPER);
    this.owner = new Int16Array(W * H); // which mark last laid ink here
    this.R = rng(opts.seed ?? 7);
    this.grain = paperTooth(W, H, opts.seed ?? 7);
    this.cw = Math.ceil(W / CELL);
    this.ch = Math.ceil(H / CELL);
    const nc = this.cw * this.ch;
    this.cellErr = new Float64Array(nc);
    this.cellEdge = new Float64Array(nc);
    this.cellMass = new Float64Array(nc);
    this.resist = new Float32Array(nc);
    this.studied = new Uint8Array(nc);
    this.maxStrokes = opts.maxStrokes ?? 7000;
    this.maxAttempts = opts.maxAttempts ?? 16000; // per pass: a long tone phase cannot starve the detail passes
    this.goBack = opts.goBack ?? 4; // how many times it goes back into the drawing before it is done; the last two are for detail
    this.detailPasses = opts.detailPasses ?? 2;
    this.relaxed = 0;
    this.studyEvery = opts.studyEvery ?? 150;
    this.maxStudies = opts.maxStudies ?? 10;
    this.maxKept = opts.maxKept ?? 4; // a thing can teach only so much in one sitting
    this.tau = 0.03; // a stroke stops where its ink no longer helps
    this.leave = opts.leave ?? 0.055; // differences smaller than this stay bare paper
    this.mu = opts.mu ?? M.mu ?? 4; // how much edges count against masses (textured media count them less)
    this.consider = opts.consider ?? 8; // how many marks the hand weighs for one stroke
    this.scratch = new Float32Array(W * H); // coverage of the stroke under consideration
    this.next = new Float32Array(W * H); // what the drawing would become under it
    this.touched = new Int32Array(W * H);
    this.gen = new Uint32Array(W * H);
    this.seen = new Uint32Array(W * H);
    this.g = 0;
    this.nt = 0;
    this.blockDelta = new Float64Array(thing.bw * thing.bh);
    this.blockGen = new Uint32Array(thing.bw * thing.bh);
    this.blocks = new Int32Array(thing.bw * thing.bh);
    this.cellGen = new Uint32Array(Math.ceil(W / CELL) * Math.ceil(H / CELL));
    this.strokes = [];
    this.studies = [];
    for (let c = 0; c < nc; c++) this.refreshCell(c, this.C, this.cellErr, true);
    this.E0 = this.error();
    this.minGain = (opts.cost ?? 0.0003) * this.E0; // every stroke must pay for itself
    this.setRestraint(opts.restraint ?? 0);
    this.done = false;
  }

  // ------------------------------------------------ the void

  // Restraint, 0..1. At 0 the hand chases likeness everywhere (the original). Above 0, open paper is
  // worth something: a dark stroke pays for the paper it covers, dearest where the thing has least
  // structure (so flat middle tones stay open rather than fogged), and each place is worked only until
  // it has partly emerged. When every place has emerged enough, the hand stops.
  setRestraint(r) {
    const { W, H, thing } = this, N = W * H;
    this.restraint = r;
    this.resolve = 1 - 0.55 * r; // how much of each place's wrongness the hand will answer
    this.floor = new Float64Array(this.cellErr.length);
    for (let c = 0; c < this.floor.length; c++) this.floor[c] = (1 - this.resolve) * this.cellErr[c];
    // covering the whole sheet at full strength would cost this share of everything wrong with it
    this.paperPrice = (0.9 * r * this.E0) / (N * (PAPER - M.dark));
    this.open = new Float32Array(N);
    if (!r) return;
    const edge = new Float32Array(N), dark = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      edge[i] = Math.abs(thing.tgx[i]) + Math.abs(thing.tgy[i]);
      dark[i] = (PAPER - thing.T[i]) / (PAPER - M.dark);
    }
    const E = blur(edge, W, H, 5), D = blur(dark, W, H, 5);
    const e95 = percentile(E, 0.95) || 1;
    for (let i = 0; i < N; i++) this.open[i] = 1 - Math.min(1, Math.max(E[i] / e95, D[i] * 1.4));
  }

  // going back in: smaller marks are worth laying, and each place may resolve further than before
  relax() {
    this.relaxed++;
    if (this.relaxed > this.goBack - this.detailPasses) return this.detailPass();
    this.minGain *= 0.45;
    this.paperPrice *= 0.7;
    for (let c = 0; c < this.floor.length; c++) this.floor[c] *= 0.5;
  }

  // The last pass, with a sharp point: tone first was right, but once the tone is close, a missing eye or a
  // spectacle frame is too small an error to pay for. Now edges count three times more, the hand works only
  // where the thing has structure (the top third of places by the thing's own edge energy), every place may
  // resolve fully, and a mark need only pay half as much again.
  // A second detail pass goes finer still: half again the price, and the top half of places, not the top third.
  detailPass() {
    const { thing, cw, ch, W, H } = this;
    const first = !this.detail;
    this.detail = true;
    if (first) {
      this.mu0 = this.mu;
      this.mu *= 3;
    }
    this.minGain *= 0.5;
    this.floor.fill(0);
    const energy = new Float64Array(cw * ch);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      energy[((y / CELL) | 0) * cw + ((x / CELL) | 0)] += Math.abs(thing.tgx[i]) + Math.abs(thing.tgy[i]);
    }
    const cut = [...energy].sort((a, b) => a - b)[Math.floor(energy.length * (first ? 0.67 : 0.5))];
    this.salient = [];
    for (let c = 0; c < energy.length; c++) if (energy[c] >= cut && energy[c] > 0) this.salient.push(c);
    for (let c = 0; c < this.cellErr.length; c++) this.refreshCell(c, this.C, this.cellErr, true);
  }

  // how much of the sheet is still bare paper
  bare() {
    let n = 0;
    for (let i = 0; i < this.C.length; i++) if (this.C[i] >= PAPER - 0.02) n++;
    return n / this.C.length;
  }

  // ------------------------------------------------ error bookkeeping

  refreshCell(c, C, cellErr, main) {
    const { W, H, thing, mu } = this;
    const cx = (c % this.cw) * CELL, cy = ((c / this.cw) | 0) * CELL;
    const xe = Math.min(W, cx + CELL), ye = Math.min(H, cy + CELL);
    let edge = 0, mass = 0;
    for (let y = cy; y < ye; y++) {
      for (let x = cx; x < xe; x++) {
        const i = y * W + x;
        const dx = (x < W - 1 ? C[i + 1] - C[i] : 0) - thing.tgx[i];
        const dy = (y < H - 1 ? C[i + W] - C[i] : 0) - thing.tgy[i];
        edge += mu * (dx * dx + dy * dy);
      }
    }
    for (let by = cy; by < ye; by += BLOCK) {
      for (let bx = cx; bx < xe; bx += BLOCK) {
        let sum = 0;
        for (let y = by; y < Math.min(H, by + BLOCK); y++) for (let x = bx; x < Math.min(W, bx + BLOCK); x++) sum += C[y * W + x];
        const b = (by / BLOCK) * thing.bw + bx / BLOCK;
        const d = sum - thing.sT[b];
        mass += (d * d) / thing.nB[b];
      }
    }
    cellErr[c] = edge + mass;
    if (main) {
      this.cellEdge[c] = edge;
      this.cellMass[c] = mass;
    }
  }

  // refresh the cells the last covered stroke touched, including the pixel left of and above each
  refreshCells(C, cellErr, main) {
    const { W } = this, touched = this.touched, cgen = this.cellGen, g = this.g;
    for (let k = 0; k < this.nt; k++) {
      const i = touched[k], x = i % W, y = (i / W) | 0;
      for (const [xx, yy] of [[x, y], [x - 1, y], [x, y - 1]]) {
        if (xx < 0 || yy < 0) continue;
        const c = ((yy / CELL) | 0) * this.cw + ((xx / CELL) | 0);
        if (cgen[c] !== g) {
          cgen[c] = g;
          this.refreshCell(c, C, cellErr, main);
        }
      }
    }
  }

  error(cellErr = this.cellErr) {
    let e = 0;
    for (let c = 0; c < cellErr.length; c++) e += cellErr[c];
    return e;
  }

  // ------------------------------------------------ one stroke

  // walk a mark from a seed through the thing's field
  trace(m, x0, y0, dark, C, R) {
    const { W, H, thing } = this;
    const step = Math.max(0.7, Math.min(m.w * 0.4, 3));
    const pts = [x0, y0];
    const i0 = (y0 | 0) * W + (x0 | 0);
    let hx, hy;
    const set = m.mode === "fixed" || m.mode === "zig";
    if (set || thing.coh[i0] < 0.02) {
      const a = set ? m.angle : 1.05;
      hx = Math.cos(a);
      hy = Math.sin(a);
    } else {
      hx = thing.tx[i0];
      hy = thing.ty[i0];
      if (m.mode === "across") [hx, hy] = [-hy, hx];
    }
    if (R() < 0.5) (hx = -hx), (hy = -hy);
    const minL = Math.max(Math.min(m.len * 0.3, 6), m.w * 2.2);
    let x = x0, y = y0, L = 0;
    const bx = hx, by = hy; // a zigzag keeps its course and swings either side of it
    while (L < m.len) {
      const i = (y | 0) * W + (x | 0);
      if (m.mode === "zig") {
        const a = (((L / m.zper) | 0) % 2 ? 1 : -1) * m.zamp;
        (hx = bx * Math.cos(a) - by * Math.sin(a)), (hy = bx * Math.sin(a) + by * Math.cos(a));
      } else if (m.mode !== "fixed") {
        let fx = thing.tx[i], fy = thing.ty[i];
        if (m.mode === "across") [fx, fy] = [-fy, fx];
        if (fx * hx + fy * hy < 0) (fx = -fx), (fy = -fy);
        const k = m.bend * Math.min(1, thing.coh[i] * 4);
        hx = hx * (1 - k) + fx * k;
        hy = hy * (1 - k) + fy * k;
      }
      const a = m.curl * step + (R() - 0.5) * m.jit;
      const ca = Math.cos(a), sa = Math.sin(a);
      if (m.mode !== "zig") [hx, hy] = [hx * ca - hy * sa, hx * sa + hy * ca];
      const n = Math.hypot(hx, hy) || 1;
      hx /= n;
      hy /= n;
      const nx = x + hx * step, ny = y + hy * step;
      if (nx < 1 || ny < 1 || nx > W - 2 || ny > H - 2) break;
      if (L >= minL) {
        const j = (ny | 0) * W + (nx | 0);
        const d = thing.T[j] - C[j];
        if (dark ? d > -this.tau : d < this.tau) break;
      }
      x = nx;
      y = ny;
      L += step;
      pts.push(x, y);
    }
    return pts;
  }

  // rasterize a stroke's coverage into scratch, keeping the list of pixels it touches
  cover(m, pts) {
    const g = ++this.g;
    this.nt = stamp(m, pts, 1, this.W, this.H, this.scratch, this.gen, g, this.touched);
    return g;
  }

  // charcoal catches the paper's peaks; soft marks show more tooth than pressed hard ones
  tooth(m, i) {
    return toothOf(m, this.grain[i]);
  }

  // change in error if the last covered stroke were laid down: edges against the thing's edges,
  // block masses against the thing's masses. Negative is better.
  gain(m, dark, C) {
    const { W, H, thing, mu } = this;
    const A = this.scratch, N = this.next, gen = this.gen, g = this.g, touched = this.touched, nt = this.nt;
    const ink = inkOf(dark);
    const pp = this.paperPrice, open = this.open;
    let paper = 0;
    const bd = this.blockDelta, bgen = this.blockGen, blocks = this.blocks;
    let nb = 0;
    for (let k = 0; k < nt; k++) {
      const i = touched[k];
      const v = A[i] * this.tooth(m, i) * (ink - C[i]);
      N[i] = C[i] + v;
      if (v < 0 && pp) paper -= v * (1 + 2 * open[i]);
      const b = (((i / W) | 0) >> 2) * thing.bw + ((i % W) >> 2);
      if (bgen[b] !== g) {
        bgen[b] = g;
        bd[b] = 0;
        blocks[nb++] = b;
      }
      bd[b] += v;
    }
    // forward differences change at a touched pixel and at the pixels left of and above it
    const seen = this.seen;
    let dE = 0;
    const edgeAt = (j) => {
      if (seen[j] === g) return;
      seen[j] = g;
      const x = j % W, y = (j / W) | 0;
      const c = C[j], n = gen[j] === g ? N[j] : c;
      let o = 0, q = 0;
      if (x < W - 1) {
        const r1 = C[j + 1], r2 = gen[j + 1] === g ? N[j + 1] : r1;
        const a = r1 - c - thing.tgx[j], b = r2 - n - thing.tgx[j];
        o += a * a;
        q += b * b;
      }
      if (y < H - 1) {
        const d1 = C[j + W], d2 = gen[j + W] === g ? N[j + W] : d1;
        const a = d1 - c - thing.tgy[j], b = d2 - n - thing.tgy[j];
        o += a * a;
        q += b * b;
      }
      dE += mu * (q - o);
    };
    for (let k = 0; k < nt; k++) {
      const i = touched[k];
      edgeAt(i);
      if (i % W > 0) edgeAt(i - 1);
      if (i >= W) edgeAt(i - W);
    }
    for (let k = 0; k < nb; k++) {
      const b = blocks[k], d = bd[b];
      const bx = (b % thing.bw) * BLOCK, by = ((b / thing.bw) | 0) * BLOCK;
      let sum = 0;
      for (let y = by; y < Math.min(H, by + BLOCK); y++) for (let x = bx; x < Math.min(W, bx + BLOCK); x++) sum += C[y * W + x];
      const o = sum - thing.sT[b], q = o + d;
      dE += (q * q - o * o) / thing.nB[b];
    }
    return dE + pp * paper;
  }

  // lay the covered stroke; returns how much it changed the sheet (its ink, for receipts)
  lay(m, dark, C, owner) {
    const A = this.scratch, touched = this.touched, ink = inkOf(dark);
    let spent = 0;
    for (let k = 0; k < this.nt; k++) {
      const i = touched[k];
      const aa = A[i] * this.tooth(m, i);
      const dv = aa * (ink - C[i]);
      C[i] += dv;
      spent += Math.abs(dv);
      if (owner && aa > 0.12) owner[i] = m.id;
    }
    return spent;
  }

  // where to put the next stroke: somewhere wrong, in proportion to how wrong
  pickSeed(C, cellErr, R, cells) {
    const { W, H, thing, mu } = this;
    // a place that has emerged enough is left alone
    const fl = this.floor, want = (c) => Math.max(0, cellErr[c] - fl[c]);
    let total = 0;
    if (cells) for (const c of cells) total += want(c);
    else for (let c = 0; c < cellErr.length; c++) total += want(c);
    if (total <= 1e-9) return null;
    let u = R() * total, c = cells ? cells[0] : 0;
    if (cells) {
      for (const cc of cells) if ((u -= want((c = cc))) <= 0) break;
    } else for (c = 0; c < cellErr.length - 1; c++) if ((u -= want(c)) <= 0) break;
    const cx = (c % this.cw) * CELL, cy = ((c / this.cw) | 0) * CELL;
    let best = -1, bx = 0, by = 0;
    for (let k = 0; k < 16; k++) {
      const x = Math.min(W - 2, Math.max(1, cx + R() * CELL)), y = Math.min(H - 2, Math.max(1, cy + R() * CELL));
      const i = (y | 0) * W + (x | 0);
      const gx = C[i + 1] - C[i] - thing.tgx[i], gy = C[i + W] - C[i] - thing.tgy[i];
      const e = (C[i] - thing.T[i]) ** 2 + mu * (gx * gx + gy * gy);
      if (e > best) (best = e), (bx = x), (by = y);
    }
    return [bx, by, c];
  }

  // the marks the hand weighs for one stroke: the ones that have been working, and a couple of others
  weigh(vocab, R, extra) {
    const n = this.consider - (extra ? 1 : 0);
    let out = vocab;
    if (vocab.length > n) {
      const ranked = [...vocab].sort((a, b) => b.win + 0.3 * b.fam - (a.win + 0.3 * a.fam));
      out = ranked.slice(0, n - 2);
      const rest = ranked.slice(n - 2);
      for (let k = 0; k < 2; k++) out.push(rest.splice((R() * rest.length) | 0, 1)[0]);
    }
    return extra ? [...out, extra] : out;
  }

  // this laying of a mark: its pressure for this place, and for a hatch, its direction here. A hatch
  // turns toward the form or keeps the hand's slant, wobbles, and sometimes crosses what is there.
  variant(m, pf, i, R) {
    const v = Object.create(m);
    v.press = Math.min(1, m.press * pf);
    if (M.steadyHatch && m.mode === "fixed") {
      // a hand whose hatching keeps one slant (Cézanne's constructive stroke): only a small wobble, never crossed
      v.angle = m.angle + (R() - 0.5) * 0.25;
    } else if (m.mode === "fixed" || m.mode === "zig") {
      const t = this.thing;
      let a = t.coh[i] > 0.05 && R() < 0.5 ? Math.atan2(t.ty[i], t.tx[i]) + (R() < 0.5 ? 1 : -1) * (Math.PI / 4) : m.angle;
      a += (R() - 0.5) * 0.9;
      if (R() < 0.25) a += Math.PI / 2;
      v.angle = a;
    }
    return v;
  }

  // one greedy placement on canvas C
  attempt(vocab, C, cellErr, R, owner, cells, habitWeight, main, extra) {
    const seed = this.pickSeed(C, cellErr, R, cells);
    if (!seed) return null;
    const [x, y, c] = seed;
    const i = (y | 0) * this.W + (x | 0);
    const d = this.thing.T[i] - C[i];
    if (Math.abs(d) < this.leave) return { c, ok: false };
    const dark = d < 0;
    if (!dark && !M.white) return { c, ok: false }; // without a white, the medium only darkens
    const weighed = this.weigh(vocab, R, extra);
    // the hand presses as hard as the place needs: how far it has to go, of how far the pigment can take it
    const reach = Math.abs(C[i] - inkOf(dark)) || 1;
    const pf = Math.max(0.2, Math.min(1.4, (1.5 * Math.abs(d)) / reach)) * (0.8 + 0.4 * R());
    const i0 = i;
    let best = null, bestScore = 0;
    for (const m of weighed) {
      const v = this.variant(m, pf, i0, R);
      const pts = this.trace(v, x, y, dark, C, R);
      if (pts.length < 4) continue;
      this.cover(v, pts);
      const g = this.gain(v, dark, C);
      // fluency: a familiar mark looks a little better to the hand than it is
      // fluency, and the medium's own preference (pen and bistre would rather use the pen than the wash)
      const score = g * (1 + habitWeight * m.fam) * (M.prefer?.[m.kind] ?? 1);
      if (score < bestScore) (bestScore = score), (best = { m, v, pts, g });
    }
    if (main) for (const m of weighed) m.win *= 0.98;
    if (!best || best.g > -this.minGain) return { c, ok: false };
    if (main) best.m.win += 0.02;
    this.cover(best.v, best.pts);
    const spent = this.lay(best.v, dark, C, owner);
    this.refreshCells(C, cellErr, main);
    return { c, ok: true, m: best.m, pts: best.pts, dark, g: best.g, press: best.v.press, spent };
  }

  // ------------------------------------------------ studying

  // the 5x5-cell window where the thing most resists the hand, in edges or in masses
  worstRegion(kind) {
    const { cw, ch } = this;
    const err = kind === "edge" ? this.cellEdge : this.cellMass;
    let best = -1, bc = -1;
    for (let cy = 2; cy < ch - 2; cy++) {
      for (let cx = 2; cx < cw - 2; cx++) {
        const c = cy * cw + cx;
        if (this.studied[c]) continue;
        let e = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) e += err[c + dy * cw + dx] * (1 + 0.15 * this.resist[c + dy * cw + dx]);
        if (e > best) (best = e), (bc = c);
      }
    }
    if (bc < 0) return null;
    const cx = bc % cw, cy = (bc / cw) | 0;
    const cells = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) cells.push((cy + dy) * cw + cx + dx);
    return { kind, cells, x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, x0: (cx - 2) * CELL, y0: (cy - 2) * CELL, size: 5 * CELL };
  }

  // what the thing's structure suggests, around a place
  proposals(region) {
    // a hand that invents proposes marks bred from its own learned vocabulary, not the medium's stock
    if (this.hand.invent) {
      const bred = breed(this.hand, this.R, region.kind, 6);
      if (bred.length) return bred;
    }
    const { W, thing, R, mu, C } = this;
    let vx = 0, vy = 0, wsum = 0;
    const scales = [];
    for (let y = region.y0; y < region.y0 + region.size; y++) {
      for (let x = region.x0; x < region.x0 + region.size; x++) {
        const i = y * W + x;
        const gx = C[i + 1] - C[i] - thing.tgx[i], gy = C[i + W] - C[i] - thing.tgy[i];
        const e = region.kind === "edge" ? mu * (gx * gx + gy * gy) : (C[i] - thing.T[i]) ** 2;
        const a = 2 * Math.atan2(thing.ty[i], thing.tx[i]);
        vx += Math.cos(a) * e;
        vy += Math.sin(a) * e;
        wsum += e;
        if (e > 0.002) scales.push(thing.scale[i]);
      }
    }
    // one direction dominating the unanswered error means the thing wants a straight mark here
    const theta = 0.5 * Math.atan2(vy, vx);
    const straight = Math.hypot(vx, vy) / (wsum || 1);
    scales.sort((a, b) => a - b);
    const w = Math.max(1.1, Math.min(28, 1.9 * (scales.length ? scales[(scales.length / 2) | 0] : 1.6)));
    const j = (v, f = 0.22) => v * (1 + (R() - 0.5) * 2 * f);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const base = this.hand.vocab.reduce((a, b) => (b.uses > a.uses ? b : a));
    const { edge, mass } = M.proposals({ w, straight, theta, base, j, clamp, R });
    return (region.kind === "edge" ? edge : mass).map((p) => mark({ ...p, id: 0, curl: p.curl ?? 0, fam: 0.3, origin: undefined, flat: undefined, kind: p.kind }));
  }

  // lay a few strokes in a region on a copy of the drawing; how much did this vocabulary answer there?
  trial(vocab, region, seed, extra) {
    const C = this.C.slice();
    const cellErr = this.cellErr.slice();
    const R = rng(seed);
    let answered = 0, placed = 0;
    // the same number of tries for every vocabulary; a fine mark may land more of them than a broad one
    for (let k = 0; k < 48 && placed < 32; k++) {
      const r = this.attempt(vocab, C, cellErr, R, null, region.cells, 0, false, extra);
      if (r && r.ok) (placed++, (answered -= r.g));
    }
    return { answered, C };
  }

  thumb(C, region) {
    const { W } = this, s = region.size;
    const out = new Uint8ClampedArray(s * s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) out[y * s + x] = Math.round(C[(region.y0 + y) * W + region.x0 + x] * 255);
    return out;
  }

  study(index) {
    const hand = this.hand;
    const kind = index % 2 === 0 ? "mass" : "edge";
    const region = this.worstRegion(kind);
    if (!region) return null;
    for (const c of region.cells) this.studied[c] = 1;
    let before = 0;
    for (const c of region.cells) before += this.cellErr[c];
    if (before <= 0) return null;
    const seeds = [4001 + index * 17, 7919 + index * 31];
    const measure = (extra) => {
      const ts = seeds.map((s) => this.trial(hand.vocab, region, s, extra));
      return { answered: ts.reduce((a, t) => a + t.answered, 0) / ts.length, C: ts[0].C };
    };
    const base = measure(null);
    const tried = [];
    for (const m of this.proposals(region)) {
      // a mark it nearly has already is not a new mark
      if (hand.vocab.some((v) => apart(v, m) < 0.8)) continue;
      const t = measure(m);
      tried.push({ m, answered: t.answered, thumb: this.thumb(t.C, region) });
    }
    if (!tried.length) return null;
    const win = tried.reduce((a, b) => (b.answered > a.answered ? b : a));
    // the thing must demand the new mark: it has to answer more than everything the hand already has,
    // by more than the price of carrying one more mark
    const need = (win.answered - base.answered) / before;
    const kept = need > hand.price && this.studies.filter((x) => x.kept).length < this.maxKept;
    const label = labelAt(this.thing, region.x, region.y);
    const s = {
      type: "study",
      index,
      kind,
      region: { x0: region.x0, y0: region.y0, size: region.size, x: region.x, y: region.y },
      label,
      before,
      base: { answered: base.answered, thumb: this.thumb(base.C, region) },
      tried: tried.map((t) => ({ desc: describe(t.m), answered: t.answered, thumb: t.thumb, mark: t.m, won: t === win })),
      need,
      kept,
    };
    if (kept) {
      const m = win.m;
      m.id = hand.nextId++;
      m.origin = { thing: this.thing.name, label, x: region.x / this.W, y: region.y / this.H, kind };
      if (m.parents) m.origin.bred = m.parents.map((id) => describe(hand.vocab.find((v) => v.id === id)));
      m.name = describe(m);
      hand.vocab.push(m);
      s.mark = m;
    }
    this.studies.push(s);
    return s;
  }

  // ------------------------------------------------ the whole drawing

  *run() {
    const hand = this.hand;
    let attempts = 0, passAttempts = 0, studies = 0;
    const recent = [];
    const counts = new Map(), inks = new Map();
    while (!this.done) {
      const r = this.attempt(hand.vocab, this.C, this.cellErr, this.R, this.owner, this.detail ? this.salient : null, hand.habit, true);
      attempts++;
      passAttempts++;
      if (r) {
        recent.push(r.ok ? 1 : 0);
        if (recent.length > 400) recent.shift();
        if (r.ok) {
          r.m.uses++;
          r.m.fam = Math.min(1, r.m.fam + 0.004);
          counts.set(r.m.id, (counts.get(r.m.id) || 0) + 1);
          inks.set(r.m.id, (inks.get(r.m.id) || 0) + r.spent);
          const s = { id: r.m.id, dark: r.dark, pts: Float32Array.from(r.pts), gain: r.g, press: r.press };
          this.strokes.push(s);
          yield { type: "stroke", stroke: s };
        } else this.resist[r.c]++;
      }
      if (hand.learns && studies < this.maxStudies && attempts % this.studyEvery === 0) {
        const s = this.study(studies++);
        if (s) yield s;
      }
      const rate = recent.length >= 400 ? recent.reduce((a, b) => a + b, 0) / recent.length : 1;
      const spent = passAttempts >= this.maxAttempts;
      const limit = this.strokes.length >= this.maxStrokes || (spent && this.relaxed >= this.goBack);
      // when nothing it lays pays any more, a draughtsman does not stop: he goes back in, accepting smaller
      // improvements and letting each place resolve further. Twice; then the drawing is done.
      if (!limit && (!r || rate < 0.012 || spent) && this.relaxed < this.goBack) {
        this.relax();
        recent.length = 0;
        passAttempts = 0;
      } else if (!r || limit || rate < 0.012) this.done = true;
    }
    yield { type: "done", report: this.report(counts, inks) };
  }

  report(counts, inks = new Map()) {
    // likeness is always measured the same way, whatever the last pass weighted
    if (this.mu0 !== undefined && this.mu !== this.mu0) {
      this.mu = this.mu0;
      for (let c = 0; c < this.cellErr.length; c++) this.refreshCell(c, this.C, this.cellErr, true);
    }
    const E = this.error();
    const by = {};
    for (const [id, n] of counts) {
      const m = this.hand.vocab.find((v) => v.id === id);
      const from = m.origin.thing === this.thing.name ? "here" : m.origin.thing;
      by[from] = (by[from] || 0) + n;
    }
    // what it could not get: the window with the most error left
    let worst = -1, wc = 0;
    const { cw, ch } = this;
    for (let cy = 1; cy < ch - 1; cy++) {
      for (let cx = 1; cx < cw - 1; cx++) {
        let e = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) e += this.cellErr[(cy + dy) * cw + cx + dx];
        if (e > worst) (worst = e), (wc = cy * cw + cx);
      }
    }
    const wx = ((wc % cw) + 0.5) * CELL, wy = (((wc / cw) | 0) + 0.5) * CELL;
    return {
      thing: this.thing.name,
      strokes: this.strokes.length,
      likeness: 1 - E / this.E0,
      bare: this.bare(),
      restraint: this.restraint,
      E0: this.E0,
      E,
      by,
      learned: this.studies.filter((s) => s.kept).map((s) => s.mark.id),
      // how much each mark was used here, by strokes and by ink laid: what a receipt is made of
      use: [...counts].map(([id, n]) => ({ id, strokes: n, ink: +(inks.get(id) || 0).toFixed(3) })),
      studies: this.studies.length,
      worst: { x: wx, y: wy, label: labelAt(this.thing, wx, wy) },
    };
  }
}

// Invention: children of two learned marks of the same kind, mixed and a little mutated, kept only if they
// are new to the hand (not within 0.8 of anything it has) but still near their parents (within 1.8). Parents
// are drawn in proportion to how much the hand has used them, and suit the place: washes and zigzags where
// the thing wants mass, lines where it wants edges.
const MIX = ["bend", "curl", "taper", "soft", "press", "jit", "dry", "angle", "nib", "zper", "zamp", "spacing", "gap", "dot"];
export function breed(hand, R, kind, n) {
  const learned = hand.vocab.filter((m) => m.origin.thing !== "habit" && m.uses > 0);
  if (learned.length < 2) return [];
  const suits = (m) => (kind === "mass" ? m.kind === "wash" || m.mode === "zig" || m.lines > 1 : m.kind !== "wash");
  const pool = learned.filter(suits).length >= 2 ? learned.filter(suits) : learned;
  const total = pool.reduce((a, m) => a + Math.sqrt(m.uses), 0);
  const pick = (from) => {
    let u = R() * from.reduce((a, m) => a + Math.sqrt(m.uses), 0);
    for (const m of from) if ((u -= Math.sqrt(m.uses)) <= 0) return m;
    return from[from.length - 1];
  };
  const out = [];
  for (let tries = 0; tries < n * 12 && out.length < n && total > 0; tries++) {
    const a = pick(pool);
    const kin = pool.filter((m) => m !== a && m.kind === a.kind && m.mode === a.mode);
    const b = kin.length ? pick(kin) : a;
    const t = 0.2 + 0.6 * R(), q = {};
    for (const k of MIX) q[k] = a[k] + (b[k] - a[k]) * t;
    q.len = Math.exp(Math.log(a.len) + (Math.log(b.len) - Math.log(a.len)) * t) * Math.exp((R() - 0.5) * 0.5);
    q.w = Math.exp(Math.log(a.w) + (Math.log(b.w) - Math.log(a.w)) * t) * Math.exp((R() - 0.5) * 0.5);
    for (const k of ["bend", "soft", "press", "dry"]) q[k] = Math.max(0, Math.min(1, q[k] + (R() - 0.5) * 0.24));
    q.curl += (R() - 0.5) * 0.012;
    q.zper *= Math.exp((R() - 0.5) * 0.4);
    const child = mark({ ...q, mode: a.mode, kind: a.kind, lines: Math.round(a.lines + (b.lines - a.lines) * t), id: 0, fam: 0.3 });
    const near = Math.min(...hand.vocab.map((v) => apart(v, child)));
    const kinship = Math.min(apart(child, a), apart(child, b));
    if (near < 0.8 || kinship > 1.8) continue;
    child.parents = a === b ? [a.id] : [a.id, b.id];
    out.push(child);
  }
  return out;
}

export class Hand {
  // price: how much more a new mark must answer than the old ones before the hand keeps it.
  // Infinity never learns: the familiar rhythm, applied to everything.
  constructor({ price = 0.15, habit: h = 0.35 } = {}) {
    this.vocab = habit();
    this.price = price;
    this.habit = h;
    this.learns = Number.isFinite(price);
    this.nextId = Math.max(0, ...this.vocab.map(m => m.id)) + 1;
  }
}

export function paperTooth(W, H, seed) {
  // value noise at two scales: the laid texture of drawing paper
  const R = rng(seed * 31 + 5);
  const g = new Float32Array(W * H);
  for (const [s, amp] of [[1.6, 0.6], [4.5, 0.4]]) {
    const gw = Math.ceil(W / s) + 2;
    const lat = new Float32Array(gw * (Math.ceil(H / s) + 2));
    for (let i = 0; i < lat.length; i++) lat[i] = R();
    for (let y = 0; y < H; y++) {
      const fy = y / s, iy = fy | 0, ty = fy - iy;
      for (let x = 0; x < W; x++) {
        const fx = x / s, ix = fx | 0, tx = fx - ix;
        const a = lat[iy * gw + ix], b = lat[iy * gw + ix + 1], c = lat[(iy + 1) * gw + ix], d = lat[(iy + 1) * gw + ix + 1];
        g[y * W + x] += amp * ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
      }
    }
  }
  return g;
}

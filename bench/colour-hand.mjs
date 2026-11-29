// The colour hand (step 3): the Hands engine's Drawing, measuring what is wrong in colour, not only in value,
// and choosing an ink from a palette for every stroke. Written for the bench as a subclass of the copied
// engine (learned/engine/engine.mjs, unchanged); ../hands is not touched.
//
// What changes, and what does not:
//   - The target is the picture as it is: lightness (as the engine's value, white paper at PAPER) and the two
//     colour-opponent channels of CIELAB (a: green-red, b: blue-yellow), each over 100. The engine's own
//     keying of value (local contrast, keyed to the medium) is not used: inks have to land on real colours.
//   - The error is the engine's (edges against the thing's edges, block masses against its masses) summed
//     over the three channels, the colour channels weighted by `chroma`.
//   - Each stroke takes one ink: the palette colour nearest what the place under its seed should be. A
//     transparent medium (watercolour, ink) may only use inks darker than what is already there.
//   - Laying a stroke: on an opaque medium (pastel, oil) each covered pixel moves toward the ink by the
//     stroke's coverage, in all three channels. On a transparent one (watercolour, ink) a stroke is a glaze:
//     the ink is what one layer looks like over white, and each layer filters the light (in linear RGB the
//     pixel is multiplied by 1 - coverage + coverage x ink), so layers darken beyond any one ink, as a
//     painter's glazes do, and the hand sees it. The palette then also holds lighter tints of its colours,
//     and the ink chosen is the one nearest the filter the place needs (what it should be, over what it is).
//   - Everything else is the engine's own: the marks, how they are traced along the thing's structure, how
//     hard the hand presses, restraint, going back in, the detail passes.
// The ink chosen for the stroke just yielded is in `lastInk` (Lab) and `lastHex`.

import { Drawing, look } from '../learned/engine/engine.mjs';
import { M, PAPER } from '../learned/engine/media.mjs';
import './engine-media.mjs';   // media made here (homer), registered before any hand file names one

const BLOCK = 4, CELL = 8;   // as in the engine

function labOfRGBA(px, N) {
  const L = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N);
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let i = 0; i < N; i++) {
    const r = lin(px[i * 4]), g = lin(px[i * 4 + 1]), b = lin(px[i * 4 + 2]);
    const fx = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), fy = f(0.2126 * r + 0.7152 * g + 0.0722 * b), fz = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    L[i] = 116 * fy - 16; A[i] = 500 * (fx - fy); B[i] = 200 * (fy - fz);
  }
  return { L, A, B };
}
const labHex = ([L, a, b]) => {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = t => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  return '#' + [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, -0.9692660 * X + 1.8760108 * Y + 0.0415560 * Z, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z]
    .map(v => Math.round(Math.min(255, Math.max(0, 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055)))).toString(16).padStart(2, '0')).join('');
};

// the hand's channels (value on its paper scale, a/100, b/100) <-> linear sRGB
const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function vabToLin(v, a, b) {
  const L = 100 * v / PAPER, fy = (L + 16) / 116, fx = fy + a * 100 / 500, fz = fy - b * 100 / 200;
  const inv = t => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  return [Math.max(0, 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z), Math.max(0, -0.9692660 * X + 1.8760108 * Y + 0.0415560 * Z), Math.max(0, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z)];
}
function linToVab(r, g, b) {
  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), fy = f(0.2126 * r + 0.7152 * g + 0.0722 * b), fz = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [PAPER * Math.max(0, 116 * fy - 16) / 100, 5 * (fx - fy), 2 * (fy - fz)];
}

// The thing as the colour hand sees it: the engine's look (for its structure: edge directions, coherence,
// scale, labels) with the target replaced by the picture's own lightness and colour.
export function lookColour(px, W, H, opts = {}) {
  const t = look(px, W, H, { stride: 4, name: 'picture', colour: 0.9, sheet: false, labels: { where: 'the picture, ' } });
  const N = W * H, { L, A, B } = labOfRGBA(px, N);
  const T = new Float32Array(N), TA = new Float32Array(N), TB = new Float32Array(N);
  for (let i = 0; i < N; i++) { T[i] = PAPER * Math.max(0, Math.min(100, L[i])) / 100; TA[i] = A[i] / 100; TB[i] = B[i] / 100; }
  const grads = ch => {
    const gx = new Float32Array(N), gy = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      gx[i] = x < W - 1 ? ch[i + 1] - ch[i] : 0;
      gy[i] = y < H - 1 ? ch[i + W] - ch[i] : 0;
    }
    return [gx, gy];
  };
  const sums = ch => {
    const s = new Float32Array(t.bw * t.bh);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) s[((y / BLOCK) | 0) * t.bw + ((x / BLOCK) | 0)] += ch[y * W + x];
    return s;
  };
  [t.tgx, t.tgy] = grads(T); [t.tgxA, t.tgyA] = grads(TA); [t.tgxB, t.tgyB] = grads(TB);
  t.T = T; t.TA = TA; t.TB = TB;
  t.sT = sums(T); t.sTA = sums(TA); t.sTB = sums(TB);
  return t;
}

export class ColourDrawing extends Drawing {
  // opts.palette: [[L, a, b], ...] (CIELAB); opts.chroma: weight of the colour channels; opts.transparent
  constructor(thing, hand, opts = {}) {
    super(thing, hand, opts);
    const N = this.W * this.H;
    this.wc = opts.chroma ?? 1;
    this.transparent = !!opts.transparent;
    // hatching: how much better a hatching mark (set angle, several lines) looks to the hand than it is (0: as
    // taught), and whether its hatching keeps one slant (the engine's steadyHatch, as Cezanne's hand does)
    this.hatchBias = opts.hatch ?? 0;
    this.steadyHatch = !!opts.steady;
    // masses at a slant: where the picture has little structure (coherence at the seed below massCoh), a
    // stroke runs straight at massAngle (radians; e.g. the slant measured from a corpus) instead of following
    // the forms, as a painter lays a background or a skirt in strokes that all go one way
    this.massAngle = opts.massAngle ?? null;
    this.massCoh = opts.massCoh ?? 0.2;
    const ink = c => { const v = PAPER * Math.max(0, Math.min(100, c[0])) / 100, k = { lab: c, v, a: c[1] / 100, b: c[2] / 100, hex: labHex(c) }; k.lin = vabToLin(k.v, k.a, k.b); return k; };
    this.inks = (opts.palette || [[20, 0, 0]]).map(ink);
    if (this.transparent) {
      // glazes are mostly tints: add each colour thinned to a half and a quarter (in linear light, toward white)
      for (const k of [...this.inks]) for (const t of [0.5, 0.25]) {
        const l = k.lin.map(c => 1 - t * (1 - c)), v = linToVab(...l);
        this.inks.push(ink([100 * v[0] / PAPER, 100 * v[1], 100 * v[2]]));
      }
    }
    this.CA = new Float32Array(N); this.CB = new Float32Array(N);    // white paper: no colour
    this.nextA = new Float32Array(N); this.nextB = new Float32Array(N);
    this.colour = true;
    // the base constructor measured the error in value alone; measure it again in colour
    for (let c = 0; c < this.cellErr.length; c++) this.refreshCell(c, this.C, this.cellErr, true);
    this.E0 = this.error();
    this.minGain = (opts.cost ?? 0.0003) * this.E0;
    this.setRestraint(opts.restraint ?? 0);
  }

  refreshCell(c, C, cellErr, main) {
    if (!this.colour) return super.refreshCell(c, C, cellErr, main);
    const { W, H, thing, mu, wc, CA, CB } = this;
    const cx = (c % this.cw) * CELL, cy = ((c / this.cw) | 0) * CELL;
    const xe = Math.min(W, cx + CELL), ye = Math.min(H, cy + CELL);
    let edge = 0, mass = 0;
    for (let y = cy; y < ye; y++) for (let x = cx; x < xe; x++) {
      const i = y * W + x, r = x < W - 1, d = y < H - 1;
      const v1 = (r ? C[i + 1] - C[i] : 0) - thing.tgx[i], v2 = (d ? C[i + W] - C[i] : 0) - thing.tgy[i];
      const a1 = (r ? CA[i + 1] - CA[i] : 0) - thing.tgxA[i], a2 = (d ? CA[i + W] - CA[i] : 0) - thing.tgyA[i];
      const b1 = (r ? CB[i + 1] - CB[i] : 0) - thing.tgxB[i], b2 = (d ? CB[i + W] - CB[i] : 0) - thing.tgyB[i];
      edge += mu * (v1 * v1 + v2 * v2 + wc * (a1 * a1 + a2 * a2 + b1 * b1 + b2 * b2));
    }
    for (let by = cy; by < ye; by += BLOCK) for (let bx = cx; bx < xe; bx += BLOCK) {
      let s = 0, sa = 0, sb = 0;
      for (let y = by; y < Math.min(H, by + BLOCK); y++) for (let x = bx; x < Math.min(W, bx + BLOCK); x++) { const i = y * W + x; s += C[i]; sa += CA[i]; sb += CB[i]; }
      const b = (by / BLOCK) * thing.bw + bx / BLOCK;
      const d = s - thing.sT[b], da = sa - thing.sTA[b], db = sb - thing.sTB[b];
      mass += (d * d + wc * (da * da + db * db)) / thing.nB[b];
    }
    cellErr[c] = edge + mass;
    if (main) { this.cellEdge[c] = edge; this.cellMass[c] = mass; }
  }

  // how wrong one pixel is, in colour
  wrongAt(i, C) {
    const t = this.thing, wc = this.wc;
    return (C[i] - t.T[i]) ** 2 + wc * ((this.CA[i] - t.TA[i]) ** 2 + (this.CB[i] - t.TB[i]) ** 2);
  }

  pickSeed(C, cellErr, R, cells) {
    if (!this.colour) return super.pickSeed(C, cellErr, R, cells);
    const { W, H, thing, mu } = this;
    const fl = this.floor, want = c => Math.max(0, cellErr[c] - fl[c]);
    let total = 0;
    if (cells) for (const c of cells) total += want(c); else for (let c = 0; c < cellErr.length; c++) total += want(c);
    if (total <= 1e-9) return null;
    let u = R() * total, c = cells ? cells[0] : 0;
    if (cells) { for (const cc of cells) if ((u -= want((c = cc))) <= 0) break; }
    else for (c = 0; c < cellErr.length - 1; c++) if ((u -= want(c)) <= 0) break;
    const cx = (c % this.cw) * CELL, cy = ((c / this.cw) | 0) * CELL;
    let best = -1, bx = 0, by = 0;
    for (let k = 0; k < 16; k++) {
      const x = Math.min(W - 2, Math.max(1, cx + R() * CELL)), y = Math.min(H - 2, Math.max(1, cy + R() * CELL));
      const i = (y | 0) * W + (x | 0);
      const gx = C[i + 1] - C[i] - thing.tgx[i], gy = C[i + W] - C[i] - thing.tgy[i];
      const e = this.wrongAt(i, C) + mu * (gx * gx + gy * gy);
      if (e > best) (best = e), (bx = x), (by = y);
    }
    return [bx, by, c];
  }

  // what pixel i becomes under ink at coverage aa: toward it (opaque), or filtered by it (a glaze)
  mixAt(i, C, ink, aa) {
    if (!this.transparent) return [C[i] + aa * (ink.v - C[i]), this.CA[i] + aa * (ink.a - this.CA[i]), this.CB[i] + aa * (ink.b - this.CB[i])];
    const p = vabToLin(C[i], this.CA[i], this.CB[i]), F = ink.lin;
    return linToVab(p[0] * (1 - aa + aa * F[0]), p[1] * (1 - aa + aa * F[1]), p[2] * (1 - aa + aa * F[2]));
  }

  // the ink for a place: opaque, the palette colour nearest what it should be; a glaze, the one nearest the
  // filter it needs (what it should be over what it is now), and only if that filter darkens
  inkFor(i, C) {
    const t = this.thing, wc = this.wc;
    let want = [t.T[i], t.TA[i], t.TB[i]];
    if (this.transparent) {
      const now = vabToLin(C[i], this.CA[i], this.CB[i]), goal = vabToLin(want[0], want[1], want[2]);
      const F = now.map((c, k) => Math.min(1, goal[k] / Math.max(1e-4, c)));
      if (F.every(f => f > 0.97)) return null;                    // nothing a glaze can do here
      want = linToVab(...F);
    }
    let best = null, bd = Infinity;
    for (const k of this.inks) {
      const d = (k.v - want[0]) ** 2 + wc * ((k.a - want[1]) ** 2 + (k.b - want[2]) ** 2);
      if (d < bd) (bd = d), (best = k);
    }
    return best;
  }

  // as the engine's trace, but a stroke stops where its ink no longer helps (in colour)
  trace(m, x0, y0, dark, C, R) {
    if (!this.colour) return super.trace(m, x0, y0, dark, C, R);
    const ink = this.inkNow, { W } = this;
    const stillWants = j => {
      const t = this.thing;
      const dv = t.T[j] - C[j], da = t.TA[j] - this.CA[j], db = t.TB[j] - this.CB[j];
      const m1 = this.mixAt(j, C, ink, 1), kv = m1[0] - C[j], ka = m1[1] - this.CA[j], kb = m1[2] - this.CB[j];
      const need = dv * dv + this.wc * (da * da + db * db);
      return need > this.tau * this.tau && dv * kv + this.wc * (da * ka + db * kb) > 0;
    };
    // masses at a slant: a stroke seeded where the picture has little structure runs straight at the slant
    if (this.massAngle != null && m.mode === 'along' && this.thing.coh[(y0 | 0) * W + (x0 | 0)] < this.massCoh) {
      const v = Object.create(m);
      v.mode = 'fixed'; v.angle = this.massAngle + (R() - 0.5) * 0.2; v.curl = 0;
      m = v;
    }
    // run the engine's trace with its own stopping rule switched off, then cut the path where it stops paying
    const tau = this.tau; this.tau = -1e9;
    const pts = super.trace(m, x0, y0, true, C, R);
    this.tau = tau;
    const minL = Math.max(Math.min(m.len * 0.3, 6), m.w * 2.2);
    let L = 0;
    for (let k = 2; k < pts.length; k += 2) {
      L += Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]);
      if (L >= minL && !stillWants((pts[k + 1] | 0) * W + (pts[k] | 0))) return pts.slice(0, k);
    }
    return pts;
  }

  gain(m, dark, C) {
    if (!this.colour) return super.gain(m, dark, C);
    const { W, H, thing, mu, wc } = this, ink = this.inkNow;
    const A = this.scratch, N = this.next, NA = this.nextA, NB = this.nextB, CA = this.CA, CB = this.CB;
    const gen = this.gen, g = this.g, touched = this.touched, nt = this.nt;
    const pp = this.paperPrice, open = this.open;
    let paper = 0;
    const bd = this.blockDelta, bgen = this.blockGen, blocks = this.blocks;
    const bdA = (this.bdA ??= new Float64Array(bd.length)), bdB = (this.bdB ??= new Float64Array(bd.length));
    let nb = 0;
    for (let k = 0; k < nt; k++) {
      const i = touched[k], aa = A[i] * this.tooth(m, i);
      const nx = this.mixAt(i, C, ink, aa);
      const v = nx[0] - C[i], va = nx[1] - CA[i], vb = nx[2] - CB[i];
      N[i] = nx[0]; NA[i] = nx[1]; NB[i] = nx[2];
      if (pp) paper += (1 + 2 * open[i]) * Math.max(0, -v);   // darkening open paper costs   // covering open paper costs, by how much it hides
      const b = (((i / W) | 0) >> 2) * thing.bw + ((i % W) >> 2);
      if (bgen[b] !== g) { bgen[b] = g; bd[b] = 0; bdA[b] = 0; bdB[b] = 0; blocks[nb++] = b; }
      bd[b] += v; bdA[b] += va; bdB[b] += vb;
    }
    const seen = this.seen;
    let dE = 0;
    const edgeAt = j => {
      if (seen[j] === g) return;
      seen[j] = g;
      const x = j % W, y = (j / W) | 0, mine = gen[j] === g;
      const c = [C[j], CA[j], CB[j]], n = mine ? [N[j], NA[j], NB[j]] : c;
      const tg = [[thing.tgx[j], thing.tgy[j]], [thing.tgxA[j], thing.tgyA[j]], [thing.tgxB[j], thing.tgyB[j]]];
      const chans = [[C, N], [CA, NA], [CB, NB]];
      let o = 0, q = 0;
      for (let ch = 0; ch < 3; ch++) {
        const w = ch ? wc : 1, [Cc, Nc] = chans[ch];
        if (x < W - 1) {
          const r1 = Cc[j + 1], r2 = gen[j + 1] === g ? Nc[j + 1] : r1;
          const a = r1 - c[ch] - tg[ch][0], b = r2 - n[ch] - tg[ch][0];
          o += w * a * a; q += w * b * b;
        }
        if (y < H - 1) {
          const d1 = Cc[j + W], d2 = gen[j + W] === g ? Nc[j + W] : d1;
          const a = d1 - c[ch] - tg[ch][1], b = d2 - n[ch] - tg[ch][1];
          o += w * a * a; q += w * b * b;
        }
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
      const b = blocks[k];
      const bx = (b % thing.bw) * BLOCK, by = ((b / thing.bw) | 0) * BLOCK;
      let s = 0, sa = 0, sb = 0;
      for (let y = by; y < Math.min(H, by + BLOCK); y++) for (let x = bx; x < Math.min(W, bx + BLOCK); x++) { const i = y * W + x; s += C[i]; sa += CA[i]; sb += CB[i]; }
      const o = s - thing.sT[b], oa = sa - thing.sTA[b], ob = sb - thing.sTB[b];
      const q = o + bd[b], qa = oa + bdA[b], qb = ob + bdB[b];
      dE += (q * q - o * o + wc * (qa * qa - oa * oa + qb * qb - ob * ob)) / thing.nB[b];
    }
    return dE + pp * paper;
  }

  lay(m, dark, C, owner) {
    if (!this.colour) return super.lay(m, dark, C, owner);
    const A = this.scratch, touched = this.touched, ink = this.inkNow, CA = this.CA, CB = this.CB;
    let spent = 0;
    for (let k = 0; k < this.nt; k++) {
      const i = touched[k], aa = A[i] * this.tooth(m, i);
      const nx = this.mixAt(i, C, ink, aa);
      const dv = nx[0] - C[i], da = nx[1] - CA[i], db = nx[2] - CB[i];
      C[i] = nx[0]; CA[i] = nx[1]; CB[i] = nx[2];
      spent += Math.abs(dv) + Math.abs(da) + Math.abs(db);
      if (owner && aa > 0.12) owner[i] = m.id;
    }
    return spent;
  }

  attempt(vocab, C, cellErr, R, owner, cells, habitWeight, main, extra) {
    if (!this.colour) return super.attempt(vocab, C, cellErr, R, owner, cells, habitWeight, main, extra);
    const seed = this.pickSeed(C, cellErr, R, cells);
    if (!seed) return null;
    const [x, y, c] = seed;
    const i = (y | 0) * this.W + (x | 0);
    if (Math.sqrt(this.wrongAt(i, C)) < this.leave) return { c, ok: false };
    const ink = this.inkFor(i, C);
    if (!ink) return { c, ok: false };
    this.inkNow = ink;
    const weighed = this.weigh(vocab, R, extra);
    // as hard as the place needs: how far it has to go, of how far this ink can take it
    const t = this.thing, wc = this.wc;
    const need = Math.sqrt(this.wrongAt(i, C));
    const full = this.mixAt(i, C, ink, 1);
    const reach = Math.sqrt((full[0] - C[i]) ** 2 + wc * ((full[1] - this.CA[i]) ** 2 + (full[2] - this.CB[i]) ** 2)) || 1;
    const pf = Math.max(0.2, Math.min(1.4, (1.5 * need) / reach)) * (0.8 + 0.4 * R());
    let best = null, bestScore = 0;
    for (const m of weighed) {
      const v = this.variant(m, pf, i, R);
      const pts = this.trace(v, x, y, true, C, R);
      if (pts.length < 4) continue;
      this.cover(v, pts);
      const g = this.gain(v, true, C);
      const hatchy = m.mode === 'fixed' || m.mode === 'zig';
      const score = g * (1 + habitWeight * m.fam) * (M.prefer?.[m.kind] ?? 1) * (hatchy ? 1 + this.hatchBias : 1);
      if (score < bestScore) (bestScore = score), (best = { m, v, pts, g });
    }
    if (main) for (const m of weighed) m.win *= 0.98;
    if (!best || best.g > -this.minGain) return { c, ok: false };
    if (main) best.m.win += 0.02;
    this.cover(best.v, best.pts);
    const spent = this.lay(best.v, true, C, owner);
    this.refreshCells(C, cellErr, main);
    this.lastInk = ink.lab; this.lastHex = ink.hex;
    return { c, ok: true, m: best.m, pts: best.pts, dark: true, g: best.g, press: best.v.press, spent };
  }

  bare() {
    if (!this.colour) return super.bare();
    let n = 0;
    for (let i = 0; i < this.C.length; i++) if (this.C[i] >= PAPER - 0.02 && Math.abs(this.CA[i]) < 0.03 && Math.abs(this.CB[i]) < 0.03) n++;
    return n / this.C.length;
  }

  // with a hatching preference, the hand's hatching marks are always among the marks it weighs for a stroke
  // (the engine weighs the marks that have been working and two others at random, so a little-used
  // hatching mark would hardly ever be tried, and no preference could act on it)
  weigh(vocab, R, extra) {
    const out = super.weigh(vocab, R, extra);
    if (!this.colour || !(this.hatchBias > 0)) return out;
    for (const m of vocab) if ((m.mode === 'fixed' || m.mode === 'zig') && !out.includes(m)) out.push(m);
    return out;
  }

  // a steady slant: hatching keeps its own angle, with a small wobble, never turned or crossed
  variant(m, pf, i, R) {
    if (!this.steadyHatch || !(m.mode === 'fixed' || m.mode === 'zig')) return super.variant(m, pf, i, R);
    const v = Object.create(m);
    v.press = Math.min(1, m.press * pf);
    v.angle = m.angle + (R() - 0.5) * 0.25;
    return v;
  }

  // Studying a new mark lays trial strokes on a copy of the drawing; the engine copies only the value channel,
  // so the colour channels are saved and put back round each trial.
  trial(vocab, region, seed, extra) {
    if (!this.colour) return super.trial(vocab, region, seed, extra);
    const a = this.CA.slice(), b = this.CB.slice();
    try { return super.trial(vocab, region, seed, extra); }
    finally { this.CA.set(a); this.CB.set(b); }
  }

  // Feedback: replace the hand's picture of the sheet with what the medium actually laid (RGBA at the hand's
  // size), so its next strokes answer the real sheet: more where the medium fell short, nothing more where it
  // overshot (a glaze cannot be taken back; an opaque medium can be painted over).
  setSheet(px) {
    const N = this.W * this.H, { L, A, B } = labOfRGBA(px, N);
    // what the hand expected against what was laid, at each look (receipt: hand_report.sync_log): mean L* of the
    // hand's own picture, of the sheet, and of the picture it is drawing, and the share of pixels the sheet has
    // more than 10 L* darker than the hand expected
    let hL = 0, sL = 0, tL = 0, over = 0;
    for (let i = 0; i < N; i++) { const h = 100 * this.C[i] / PAPER; hL += h; sL += L[i]; tL += 100 * this.thing.T[i] / PAPER; if (L[i] < h - 10) over++; }
    (this.syncLog ??= []).push([this.strokes.length, +(hL / N).toFixed(1), +(sL / N).toFixed(1), +(tL / N).toFixed(1), +(over / N).toFixed(3)]);
    for (let i = 0; i < N; i++) { this.C[i] = PAPER * Math.max(0, Math.min(100, L[i])) / 100; this.CA[i] = A[i] / 100; this.CB[i] = B[i] / 100; }
    for (let c = 0; c < this.cellErr.length; c++) this.refreshCell(c, this.C, this.cellErr, true);
    this.synced = (this.synced || 0) + 1;
  }

  // the colour hand's own picture of what it has laid (for a quick look, in sRGB)
  render() {
    const N = this.W * this.H, out = new Uint8ClampedArray(N * 4);
    for (let i = 0; i < N; i++) {
      const h = labHex([100 * this.C[i] / PAPER, 100 * this.CA[i], 100 * this.CB[i]]);
      out[i * 4] = parseInt(h.slice(1, 3), 16); out[i * 4 + 1] = parseInt(h.slice(3, 5), 16); out[i * 4 + 2] = parseInt(h.slice(5, 7), 16); out[i * 4 + 3] = 255;
    }
    return out;
  }
}

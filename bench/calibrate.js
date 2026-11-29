// Calibration: how much of an ink a medium actually lays, and the correction that makes it lay what was asked.
//
// A hand (the colour hand above all) asks for a colour assuming one stroke takes a place most of the way to
// its ink. A medium may lay much less (a watercolour wash is a tint of its pigment) or more. Calibration lays
// rows of swatches through the medium, each swatch a patch of overlapping strokes of one ink at a set
// pressure and width (overlapping about as a hand's strokes do), and measures what landed once dry:
//
//   row 1  the inks as asked. Against the paper: fL, the share of the way from the paper's lightness to the
//          ink's that the medium went; fC, the share of the ink's chroma it reached (medians).
//   row 2  the inks corrected by fL and fC (asked for that far beyond the wanted ink, in CIELAB). What is still
//          off, ink by ink (mostly hue: a pigment drifts), is kept as a residual.
//   row 3  the inks corrected again, with the residual of the nearest calibration inks added. This row is the
//          check: the calibration reports mean ΔE to the wanted inks for rows 1 and 3.
//
// A medium can offer setting variants to try (watercolour: more pigment, less water), because no colour
// correction can make a medium lay more than it can: the variant with the smallest row-3 error is kept,
// and its settings are used whenever the calibration is.

import { lab, clamp, rgbToHex, hexToRgb, play, settleOrDry } from './core.js';
import { labToRgb } from './colour.js';

export const TEST_INKS = ['#3b5b8c', '#b5542c', '#d9b23a', '#2f5e3a', '#6a4f7e', '#7a6a58', '#c27a8a', '#2b2b2b'];

const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const mean = a => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);

function meanLab(canvas, x, y, w, h) {
  const d = canvas.getContext('2d').getImageData(x, y, w, h).data;
  let L = 0, A = 0, B = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { const c = lab(d[i], d[i + 1], d[i + 2]); L += c[0]; A += c[1]; B += c[2]; n++; }
  return [L / n, A / n, B / n];
}

// A line medium (pen, ballpoint, bristle hairs) leaves paper between its marks, and a patch average measures
// how close the lines are, which is the hand's business, not the ink's. For those, read the core of the marks:
// the pixels that differ most from the paper (the top 15%; a fine pen line covers little more of a patch).
function coreLab(canvas, x, y, w, h, paper) {
  const d = canvas.getContext('2d').getImageData(x, y, w, h).data, px = [];
  for (let i = 0; i < d.length; i += 4) { const c = lab(d[i], d[i + 1], d[i + 2]); px.push([Math.hypot(c[0] - paper[0], c[1] - paper[1], c[2] - paper[2]), c]); }
  px.sort((a, b) => b[0] - a[0]);
  const top = px.slice(0, Math.max(1, Math.round(px.length * 0.15))).map(p => p[1]);
  return [0, 1, 2].map(k => top.reduce((s, c) => s + c[k], 0) / top.length);
}

// first-order: ask for the ink that far beyond the wanted one, as the medium falls short
function firstOrder(want, cal) {
  const P = cal.paper, fL = clamp(cal.fL, 0.15, 3), fC = clamp(cal.fC, 0.15, 3);
  return [clamp(P[0] + (want[0] - P[0]) / fL, 2, 100), P[1] + (want[1] - P[1]) / fC, P[2] + (want[2] - P[2]) / fC];
}

// the residual for a wanted colour: from the calibration inks nearest it (inverse-distance in CIELAB)
function residual(want, cal) {
  if (!cal.table?.length) return [0, 0, 0];
  let w = 0; const r = [0, 0, 0];
  for (const t of cal.table) {
    const d2 = (t.want[0] - want[0]) ** 2 + (t.want[1] - want[1]) ** 2 + (t.want[2] - want[2]) ** 2;
    const k = 1 / (d2 + 25);
    w += k; for (let c = 0; c < 3; c++) r[c] += k * t.res[c];
  }
  return r.map(v => v / w);
}

// the ink to ask for, so that the medium lays `hex`
export function compensate(hex, cal) {
  if (!cal || cal.correct === false) return hex;
  const want = lab(...hexToRgb(hex));
  const a = firstOrder(want, cal), r = residual(want, cal);
  // the residual is a shortfall in what landed; asking for it takes 1/f as much again
  const fL = clamp(cal.fL, 0.15, 3), fC = clamp(cal.fC, 0.15, 3);
  return rgbToHex(labToRgb([clamp(a[0] + r[0] / fL, 2, 100), a[1] + r[1] / fC, a[2] + r[2] / fC]));
}

// Lay one swatch (a patch of horizontal strokes) at x, y, s square. Each stroke takes 250 ms, unless the medium
// asks for its swatches at a set speed (medium.calSpeed, px per ms): a medium whose marks depend on speed (ink wash)
// is calibrated at the speed the learned hands' strokes play at (1.2 px/ms, bench/app.js).
function swatch(x, y, s, color, size, pressure, speed = null) {
  const strokes = [];
  for (let yy = y + size; yy <= y + s - size; yy += size * 1.5) {
    const n = 10, points = [];
    for (let k = 0; k <= n; k++) points.push({ x: x + size + (s - 2 * size) * (k / n), y: yy, p: pressure, t: speed ? (s - 2 * size) * (k / n) / speed : k * 25 });
    strokes.push({ points, color, size });
  }
  return strokes;
}

async function onePass(medium, host, params, inks, size, pressure, say) {
  const W = 40 + inks.length * 70, H = 290, rowY = [20, 110, 200];
  const inst = await medium.create(host, { w: W, h: H });
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200))));
  const realtime = !!medium.needsTime;
  const row = async (k, colours) => {
    for (let i = 0; i < colours.length; i++) {
      say(`row ${k + 1} of 3, swatch ${i + 1} of ${colours.length}`);
      for (const s of swatch(20 + i * 70, rowY[k], 60, colours[i], size, pressure, medium.calSpeed)) await play(inst, s, params, { realtime });
    }
    await settleOrDry(inst, 3000);
    return inst.snapshot();
  };
  let paperRef = null;
  const read = (snap, k) => inks.map((_, i) => (medium.lineMedium && paperRef ? coreLab(snap, 20 + i * 70 + 18, rowY[k] + 18, 24, 24, paperRef) : meanLab(snap, 20 + i * 70 + 18, rowY[k] + 18, 24, 24)));
  try {
    const wants = inks.map(h => lab(...hexToRgb(h)));
    let snap = await row(0, inks);
    const paper = meanLab(snap, 20, 88, W - 40, 12);                 // a bare strip between the rows
    paperRef = paper;
    const got1 = read(snap, 0);
    // shares of the way from the paper to each ink, on whichever side of the paper the ink lies (a toned
    // sheet has inks lighter than itself); inks too close to the paper to measure a share are left out
    const fLs = got1.flatMap((g, i) => { const d = paper[0] - wants[i][0]; return Math.abs(d) < 8 ? [] : [(paper[0] - g[0]) / d]; });
    const fCs = got1.flatMap((g, i) => { const d = Math.hypot(wants[i][1] - paper[1], wants[i][2] - paper[2]); return d < 5 ? [] : [Math.hypot(g[1] - paper[1], g[2] - paper[2]) / d]; });
    if (!fLs.length) fLs.push(1);
    if (!fCs.length) fCs.push(1);
    const cal = { medium: medium.id, params, size, pressure, paper: paper.map(v => +v.toFixed(2)), fL: +median(fLs).toFixed(3), fC: +median(fCs).toFixed(3), table: [] };
    const asked2 = wants.map(w => firstOrder(w, cal));
    snap = await row(1, asked2.map(a => rgbToHex(labToRgb(a))));
    const got2 = read(snap, 1);
    cal.table = wants.map((w, i) => ({ want: w.map(v => +v.toFixed(2)), res: [0, 1, 2].map(c => +((w[c] - got2[i][c]) * 0.9).toFixed(2)) }));
    const asked3 = inks.map(h => compensate(h, cal));
    snap = await row(2, asked3);
    const got3 = read(snap, 2);
    const dE = (g, w) => Math.hypot(g[0] - w[0], g[1] - w[1], g[2] - w[2]);
    cal.rows = inks.map((h, i) => ({ ink: h, laid_as_is: rgbToHex(labToRgb(got1[i])), asked: asked3[i], laid_corrected: rgbToHex(labToRgb(got3[i])),
      dE_as_is: +dE(got1[i], wants[i]).toFixed(2), dE_corrected: +dE(got3[i], wants[i]).toFixed(2), dL_corrected: +(got3[i][0] - wants[i][0]).toFixed(2) }));
    cal.dE_as_is = mean(cal.rows.map(r => r.dE_as_is));
    cal.dE_first_order = mean(got2.map((g, i) => dE(g, wants[i])));
    cal.dE_corrected = mean(cal.rows.map(r => r.dE_corrected));
    cal.dL_corrected = mean(cal.rows.map(r => r.dL_corrected));
    cal.read = medium.lineMedium ? 'core of the marks (top 15% by change)' : 'whole patch';
    // a correction is kept only if it beats laying the inks as they are (far short of its inks, a medium
    // cannot be corrected: the extrapolation runs out of range and turns hues)
    cal.correct = cal.dE_corrected < cal.dE_as_is;
    cal.dE_used = cal.correct ? cal.dE_corrected : cal.dE_as_is;
    cal.sheet = snap.toDataURL('image/png');
    return cal;
  } finally {
    inst.destroy();
  }
}

// inks: the test inks; by default TEST_INKS, or the medium's own calInks where it has them (ink wash, exact, adds
// pale tints: its marks respond unevenly enough that a correction fitted on mid and dark inks misses the tints)
export async function calibrate(medium, host, { params = {}, inks = null, size = 7, pressure = 0.6, say = () => {} } = {}) {
  inks ??= medium.calInks || TEST_INKS;
  const variants = [{}, ...(medium.calibrationVariants || [])];
  const tried = [];
  for (let v = 0; v < variants.length; v++) {
    const p = { ...params, ...variants[v] };
    const cal = await onePass(medium, host, p, inks, size, pressure, t => say(`calibrating ${medium.name}, setting ${v + 1} of ${variants.length}: ${t}`));
    cal.variant = variants[v];
    tried.push(cal);
  }
  const best = tried.reduce((a, b) => (b.dE_used < a.dE_used ? b : a));
  best.tried = tried.map(c => ({ variant: c.variant, fL: c.fL, fC: c.fC, dE_as_is: c.dE_as_is, dE_corrected: c.dE_corrected, correct: c.correct }));
  best.at = new Date().toISOString();
  return best;
}

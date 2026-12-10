// Learned marks: a hand from the Hands library draws a picture (in a worker, with the Hands engine), and
// each stroke it lays is turned into bench strokes and played through the open medium.
//
// What carries over from a learned mark to a bench stroke:
//   path      the hand's own points, fitted to the sheet
//   pressure  the stroke's pressure, times its darkness, shaped by the mark's taper
//   width     the mark's width (w), as the bench size (a half-width), times a size factor
//   lines     a hatch (lines > 1) becomes that many strokes, offset by the mark's spacing, with ragged ends
//   dots      a stipple (kind "dots") becomes one short stroke per dot, every `gap`
// What does not: the Hands engine's own ink model (its stamp, tooth and wash). The medium supplies those.

import { DOC, clamp, lab } from './core.js';

const BASE = new URL('../learned/', import.meta.url);

// The Hands library (copied into learned/library) and the hands taught here (hands-taught/, by tools/teach_hand.mjs)
export async function handIndex() {
  const lib = (await fetch(new URL('library/index.json', BASE)).then(r => r.json())).map(h => ({ ...h, dir: 'learned/library' }));
  const taught = await fetch(new URL('../hands-taught/index.json', BASE)).then(r => (r.ok ? r.json() : [])).catch(() => []);
  return [...taught.map(h => ({ ...h, dir: 'hands-taught' })), ...lib];
}
export async function sampleIndex() {
  const [d, c] = await Promise.all([fetch(new URL('samples/index.json', BASE)).then(r => r.json()),
    fetch(new URL('colour/index.json', BASE)).then(r => (r.ok ? r.json() : [])).catch(() => [])]);
  return [...c.map(p => ({ ...p, dir: 'colour', colour: true })), ...d.map(p => ({ ...p, dir: 'samples' }))];
}
export async function loadHand(entry) {
  const dir = typeof entry === 'string' ? 'learned/library' : entry.dir;
  const file = typeof entry === 'string' ? entry : entry.file;
  return fetch(new URL(`../${dir}/${file}`, BASE)).then(r => r.json()).then(hand => {
    const ids = hand.vocabulary.map(m => m.id);
    if (new Set(ids).size !== ids.length) throw new Error('Hand contains duplicate mark IDs; retrain before playback.');
    return hand;
  });
}
export async function handInk(medium) {
  const media = await import('../learned/engine/media.mjs');
  await import('./engine-media.mjs');   // media made here (homer)
  media.setMedium(medium, false);
  return '#' + media.M.rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// A picture as the hand sees it: long side `long` px (the length the hand was taught at).
export async function pictureFrom(blobOrUrl, long = 700) {
  const blob = typeof blobOrUrl === 'string' ? await fetch(blobOrUrl).then(r => r.blob()) : blobOrUrl;
  const bmp = await createImageBitmap(blob);
  const s = long / Math.max(bmp.width, bmp.height);
  const W = Math.max(8, Math.round(bmp.width * s)), H = Math.max(8, Math.round(bmp.height * s));
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, W, H);
  return { W, H, px: g.getImageData(0, 0, W, H).data };
}

const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

// One hand stroke -> bench strokes.
export function toBench(raw, mark, fit, o) {
  const [id, dark, P, press] = raw;
  const n = P.length / 2;
  if (n < 2) return [];
  const pts = [];
  for (let i = 0; i < n; i++) pts.push([fit.ox + P[2 * i] * fit.s, fit.oy + P[2 * i + 1] * fit.s]);
  // arc length along the path
  const L = [0];
  for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = L[n - 1] || 1;
  // `dark` says only which way the stroke goes (darken, or lift toward white); how hard the hand pressed
  // for how far it had to go is already in its pressure. The bench's media only darken, so lifts are skipped.
  if (dark === false || dark === 0) return [];
  const base = clamp((press ?? mark.press) * o.pressure, 0.03, 1);
  const color = (o.fix || (h => h))(typeof dark === 'string' ? dark : o.colorOf ? o.colorOf(P) : o.color);   // a colour hand's own ink first; corrected for the medium
  const size = Math.max(0.5, mark.w * fit.s * 0.5 * o.size);
  const speed = o.speed;                                          // doc px per ms
  const profile = u => 1 - mark.taper * 0.75 * Math.pow(1 - Math.sin(Math.PI * clamp(u, 0, 1)), 1.5);
  const sid = Math.floor(P[0] * 16) * 7 + Math.floor(P[1] * 16);
  const src = { hand: o.hand, mark: id, name: mark.name, place: mark.origin?.place || 'came with the hand' };
  const kind = mark.kind;   // the mark's kind (brush, wash, stick ...): a medium may lay a brush mark differently from a wash

  // normals, for offsetting the lines of a hatch
  const nrm = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });

  if (mark.kind === 'dots') {
    const out = [], gap = Math.max(1.2, (mark.gap || 2.5) * fit.s), r = Math.max(0.5, (mark.dot || 1) * fit.s * o.size);
    for (let d = 0, i = 0; d <= total; d += gap) {
      while (i < n - 2 && L[i + 1] < d) i++;
      const f = (d - L[i]) / Math.max(1e-6, L[i + 1] - L[i]);
      const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
      out.push({ points: [{ x, y, p: base, t: 0 }, { x: x + 0.3, y, p: base, t: 12 }], color, size: r, src });
    }
    return out;
  }

  const lines = Math.max(1, mark.lines || 1), out = [];
  for (let li = 0; li < lines; li++) {
    const hatch = lines > 1;
    const off = hatch ? (li - (lines - 1) / 2 + 0.35 * (hash(sid + 17, li) - 0.5)) * (mark.spacing || 2.5) * fit.s : 0;
    const edge = hatch ? Math.abs(li - (lines - 1) / 2) / ((lines - 1) / 2) : 0;
    const trim = hatch ? 0.06 + 0.34 * edge * edge : 0;
    const u0 = hatch ? trim * (0.4 + 0.9 * hash(sid + 11, li)) : 0, u1 = hatch ? 1 - trim * (0.4 + 0.9 * hash(sid + 13, li)) : 1;
    const lp = hatch ? 0.55 + 0.45 * hash(sid + 19, li) : 1;
    const points = [];
    for (let i = 0; i < n; i++) {
      const u = L[i] / total;
      if (u < u0 || u > u1) continue;
      const uu = (u - u0) / Math.max(1e-6, u1 - u0);
      points.push({ x: pts[i][0] + nrm[i][0] * off, y: pts[i][1] + nrm[i][1] * off, p: clamp(base * lp * profile(uu), 0.02, 1), t: (L[i] - L[0]) / speed });
    }
    if (points.length < 2) continue;
    const t0 = points[0].t;
    for (const q of points) q.t -= t0;
    out.push({ points, color, size, src, kind });
  }
  return out;
}

export function fitTo(W, H, margin = 0.94) {
  const s = Math.min(DOC.w / W, DOC.h / H) * margin;
  return { s, ox: (DOC.w - W * s) / 2, oy: (DOC.h - H * s) / 2 };
}

// Run a hand on a picture; call onStrokes(rawBatch) as strokes arrive and onDone(report) at the end.
export function runHand({ file, pic, restraint, maxStrokes, sheet = true, palette = null, chroma = 1, transparent = false, sync = 0, seed }, onStrokes, onDone, onSync) {
  const w = new Worker(new URL('./learned-worker.mjs', import.meta.url), { type: 'module' });
  w.onmessage = e => {
    if (e.data.type === 'strokes') onStrokes(e.data.strokes);
    else if (e.data.type === 'done') { onDone(e.data.report, null, e.data.preview); w.terminate(); }
    else if (e.data.type === 'sync') onSync?.(px => w.postMessage({ type: 'sheet', px }));
  };
  w.onerror = e => { console.error(e); onDone(null, e.message || 'worker failed'); };
  w.postMessage({ file, px: pic.px, W: pic.W, H: pic.H, opts: { restraint, maxStrokes, sheet, palette, chroma, transparent, sync, seed } });
  return () => w.terminate();
}

// How far the medium landed from what the colour hand meant: its own picture of the drawing (preview,
// at the hand's size) against the sheet, over the fitted area. dL > 0: the medium came out lighter than meant;
// dC < 0: less saturated than meant.
export function versusHand(sheet, preview, fit) {
  const c = document.createElement('canvas'); c.width = preview.W; c.height = preview.H;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(preview.px), preview.W, preview.H), 0, 0);
  const W = Math.round(preview.W * fit.s), H = Math.round(preview.H * fit.s);
  const a = document.createElement('canvas'); a.width = W; a.height = H;
  const ga = a.getContext('2d'); ga.drawImage(c, 0, 0, W, H);
  const b = document.createElement('canvas'); b.width = W; b.height = H;
  const gb = b.getContext('2d'); gb.drawImage(sheet, Math.round(fit.ox), Math.round(fit.oy), W, H, 0, 0, W, H);
  const P = ga.getImageData(0, 0, W, H).data, S = gb.getImageData(0, 0, W, H).data;
  let n = 0, dE = 0, dL = 0, dC = 0;
  for (let i = 0; i < P.length; i += 8) {
    const p = lab(P[i], P[i + 1], P[i + 2]), s = lab(S[i], S[i + 1], S[i + 2]);
    dE += Math.hypot(s[0] - p[0], s[1] - p[1], s[2] - p[2]); dL += s[0] - p[0];
    dC += Math.hypot(s[1], s[2]) - Math.hypot(p[1], p[2]); n++;
  }
  return { mean_dE: +(dE / n).toFixed(2), mean_dL: +(dL / n).toFixed(2), mean_dChroma: +(dC / n).toFixed(2) };
}

// The sheet as the hand sees it: the fitted area of the medium's sheet, scaled to the hand's picture size (RGBA).
export function sheetForHand(sheet, pic, fit) {
  const c = document.createElement('canvas'); c.width = pic.W; c.height = pic.H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(sheet, fit.ox, fit.oy, pic.W * fit.s, pic.H * fit.s, 0, 0, pic.W, pic.H);
  return g.getImageData(0, 0, pic.W, pic.H).data;
}

// Materials bench core: the stroke format every medium takes, the standard test strokes,
// colour helpers, and the receipt (what a medium did with what it was given).
//
// Stroke: { points: [{x, y, p, t}], color: '#rrggbb', size: px, params: {...} }
//   x, y in document pixels (y down), p pressure 0..1, t ms from the stroke's start.
//
// Medium module (media/*.js) default export:
//   { id, name, family, blurb, sources: [{name, url, licence}], controls: [...],
//     async create(host, {w, h}) -> instance }
// Instance:
//   el            the element shown on the stage (sized w x h CSS px)
//   begin(pt, s)  start a stroke at pt with stroke settings s = {color, size, params}
//   move(pt)      add a point
//   end()         lift (returns a promise that resolves once the stroke is laid)
//   settle()      promise: resolves when the medium is at rest (wet media dry); returns {ms, atRest}
//   snapshot()    a 2D canvas (w x h) of how it looks now
//   clear(), destroy()

export const DOC = { w: 960, h: 640 };

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// The wet media simulate once per screen frame, so on a 120 Hz screen a stroke got twice the simulation it got on
// a 60 Hz one (watercolour laid 67% of the way to its ink instead of 87%). Every engine is stepped at 60 Hz instead,
// whatever the screen: ticker() keeps a schedule of when the next step is due (in frame timestamps) and runs the
// callback on the first frame at or after it, skipping the frames in between. On a 60 Hz screen that is every frame;
// on 120 Hz every other; on 144 Hz two frames in five are skipped, averaging 60. A screen slower than 60 Hz steps
// every frame (slower, as before).
export const STEP_MS = 1000 / 60;
export function ticker() {
  let due = -Infinity;
  return function next(cb) {
    const go = now => {
      if (now < due - 4) return requestAnimationFrame(go);
      if (due === -Infinity) due = now;
      due = Math.max(due + STEP_MS, now);     // the next step's time; missed steps never pile up into a burst
      cb(now);
    };
    return requestAnimationFrame(go);
  };
}
export const frame = () => new Promise(r => requestAnimationFrame(r));

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = ([r, g, b]) => '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export const toLin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export const fromLin = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(v, 0), 1 / 2.4) - 0.055);

// sRGB bytes -> CIE Lab (D65)
const LUT = new Float32Array(256).map((_, i) => toLin(i));
export function lab(r, g, b) {
  const R = LUT[r], G = LUT[g], B = LUT[b];
  let x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  let y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  let z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

// ---------------------------------------------------------------- test strokes
// Written in document fractions so they hold at any sheet size; built to a stroke at a given size.

function line(x0, y0, x1, y1, ms, pf = () => 0.6, n = Math.max(8, Math.round(ms / 12))) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push({ x: lerp(x0, x1, u), y: lerp(y0, y1, u), p: pf(u), t: u * ms });
  }
  return pts;
}

export const TESTS = [
  { id: 'ramp', name: 'Pressure ramp', note: 'light to heavy, left to right',
    strokes: () => [{ pts: line(0.07, 0.17, 0.93, 0.17, 1100, u => 0.05 + 0.95 * u) }] },
  { id: 'curve', name: 'Fast S-curve', note: 'speed, even pressure',
    strokes: () => {
      const pts = [], n = 50, ms = 520;
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        pts.push({ x: 0.07 + 0.86 * u, y: 0.34 + 0.07 * Math.sin(u * Math.PI * 2), p: 0.6, t: u * ms });
      }
      return [{ pts }];
    } },
  { id: 'hatch', name: 'Hatching', note: 'six strokes, building tone',
    strokes: () => Array.from({ length: 6 }, (_, i) => ({ pts: line(0.08 + i * 0.045, 0.78, 0.17 + i * 0.045, 0.48, 260, u => 0.35 + 0.4 * Math.sin(u * Math.PI)) })) },
  { id: 'overlap', name: 'Blue under yellow', note: 'mixing where wet colours cross',
    strokes: () => [
      { pts: line(0.40, 0.52, 0.66, 0.52, 700, () => 0.85), color: '#1f3a93', size: 1.8 },
      { pts: line(0.40, 0.62, 0.66, 0.62, 700, () => 0.85), color: '#1f3a93', size: 1.8 },
      { pts: line(0.47, 0.44, 0.59, 0.74, 700, () => 0.85), color: '#f2c500', size: 1.8 },
    ] },
  { id: 'dwell', name: 'Land, rest, lift', note: 'what pooling or a gob looks like',
    strokes: () => {
      const pts = [];
      for (let i = 0; i <= 30; i++) pts.push({ x: 0.76, y: 0.55, p: 0.7, t: i * 20 });
      for (let i = 1; i <= 30; i++) { const u = i / 30; pts.push({ x: 0.76 + 0.16 * u, y: 0.55 + 0.18 * u, p: 0.7 - 0.6 * u, t: 600 + u * 420 }); }
      return [{ pts }];
    } },
];

// Turn a test into concrete strokes for a sheet of w x h with a base size and colour.
export function buildTest(test, w, h, size, color) {
  return test.strokes().map(s => ({
    points: s.pts.map(p => ({ x: p.x * w, y: p.y * h, p: p.p, t: p.t })),
    color: s.color || color,
    size: size * (s.size || 1),
  }));
}

// Replay a stroke into an instance in real time (GL media need real frame times) or fast.
export async function play(inst, stroke, params, { realtime = true } = {}) {
  const pts = stroke.points;
  const s = { color: stroke.color, size: stroke.size, params: { ...params, ...stroke.params }, kind: stroke.kind };   // Saved strokes may carry their own blade contact.
  inst.begin(pts[0], s);
  const t0 = performance.now();
  for (let i = 1; i < pts.length; i++) {
    if (realtime) {
      const wait = pts[i].t - (performance.now() - t0);
      if (wait > 4) await sleep(wait);
    }
    inst.move(pts[i]);
  }
  await inst.end();
}

// Wait for a medium to come to rest; if it is still wet after maxMs and can be dried (a
// hairdryer: the engine's own "fix"), dry it so the next stroke's receipt starts clean.
export async function settleOrDry(inst, maxMs = 3000) {
  const s = await inst.settle(maxMs);
  if (s.atRest || !inst.dry) return s;
  inst.dry();
  const s2 = await inst.settle(5000);
  return { ms: s.ms + s2.ms, atRest: s2.atRest, dried: `forced after ${s.ms} ms` };
}

// ---------------------------------------------------------------- receipts

// Footprint: everything within the stroke's nominal reach (path widened to 2 x size, round caps).
function footprint(strokes, w, h) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const s of strokes) {
    g.lineWidth = Math.max(2, s.size * 2);
    g.beginPath();
    s.points.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
    if (s.points.length === 1) g.lineTo(s.points[0].x + 0.1, s.points[0].y);
    g.stroke();
  }
  return g.getImageData(0, 0, w, h).data;
}

function pixels(canvas) {
  const g = canvas.getContext('2d', { willReadFrequently: true });
  return g.getImageData(0, 0, canvas.width, canvas.height).data;
}

// What changed between two snapshots, read against what the strokes asked for.
export function receipt({ medium, params, strokes, before, after, settle }) {
  const w = after.width, h = after.height;
  const A = pixels(before), B = pixels(after), F = footprint(strokes, w, h);
  let foot = 0, changed = 0, inside = 0, outside = 0, dL = 0, sumE = 0;
  let r = 0, g = 0, b = 0, minx = w, miny = h, maxx = -1, maxy = -1;
  for (let i = 0, k = 0; i < A.length; i += 4, k++) {
    const inF = F[i + 3] > 127;
    if (inF) foot++;
    if (A[i] === B[i] && A[i + 1] === B[i + 1] && A[i + 2] === B[i + 2]) continue;
    const la = lab(A[i], A[i + 1], A[i + 2]), lb = lab(B[i], B[i + 1], B[i + 2]);
    const dE = Math.hypot(lb[0] - la[0], lb[1] - la[1], lb[2] - la[2]);
    if (dE < 2) continue;                       // below a just-noticeable difference
    changed++; sumE += dE; dL += lb[0] - la[0];
    r += B[i]; g += B[i + 1]; b += B[i + 2];
    if (inF) inside++; else outside++;
    const x = k % w, y = (k / w) | 0;
    if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
  }
  const len = strokes.reduce((a, s) => a + s.points.reduce((d, p, i) => i ? d + Math.hypot(p.x - s.points[i - 1].x, p.y - s.points[i - 1].y) : 0, 0), 0);
  const P = strokes.flatMap(s => s.points.map(p => p.p));
  const n = Math.max(changed, 1);
  return {
    medium, params,
    asked: {
      strokes: strokes.length,
      points: P.length,
      length_px: +len.toFixed(1),
      duration_ms: Math.round(strokes.reduce((a, s) => a + s.points[s.points.length - 1].t, 0)),
      pressure_mean: +(P.reduce((a, v) => a + v, 0) / P.length).toFixed(3),
      colors: [...new Set(strokes.map(s => s.color))],
      size_px: +strokes[0].size.toFixed(1),
      footprint_px: foot,
    },
    did: {
      changed_px: changed,
      coverage: +(inside / Math.max(foot, 1)).toFixed(3),       // share of the footprint the medium marked
      spill: +(outside / n).toFixed(3),                          // share of the change that landed outside it
      mean_dE: +(sumE / n).toFixed(2),
      mean_dL: +(dL / n).toFixed(2),                             // negative: darkened the sheet
      laid_color: changed ? rgbToHex([r / n, g / n, b / n]) : null,
      bbox: changed ? [minx, miny, maxx, maxy] : null,
    },
    settle,
    at: new Date().toISOString(),
  };
}

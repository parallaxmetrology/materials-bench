// Teach a hand from a book of sheets, in colour or in value, and write it as a hand file.
//
//   node tools/teach_hand.mjs <book dir> <out.hand.json> "<name>" "<artist>" <engine medium> [colour|value]
//   node tools/teach_hand.mjs books/degas-pastel hands-taught/degas-pastel.hand.json "Degas, pastel (taught in colour)" "Edgar Degas" degas colour
//
// The same teaching as hands/tools/make_hand.mjs (unchanged there): the hand reads the book's sheets in order,
// and on each it keeps a new mark only when a place on the sheet demands one the hand does not have. The
// difference is what "demands" means:
//   colour  the bench's colour hand (bench/colour-hand.mjs): the sheet as it is in CIELAB, the error summed
//           over lightness and colour, each stroke laying the sheet's own palette colour nearest the place.
//           A mark is kept when it answers what is wrong in colour, not only in value.
//   value   the Hands engine as it is (a value study of the sheet), for comparison on the same sheets.
//   colour-glaze  as colour, for a transparent medium: each stroke filters the sheet (the colour hand's glaze
//           model, as the bench uses for watercolour and ink wash) instead of covering it.
//   medium  through the bench's soft pastel (bench/medium-hand.mjs): the colour hand drawing each sheet in a
//           headless bench pastel (with its calibrated softness), looking at the real pastel sheet every 100
//           strokes, and judging every proposed mark by what its trial strokes actually lay in the pastel.
// Marks are proposed by the engine medium named (its stamp, its stock of proposals). Every kept mark records
// the sheet and the place it was learned. Writes the file and updates index.json beside it.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const B = path.join(here, '..');
const [bookDir, outPath, name, artist, mediumKey = 'degas', how = 'colour'] = process.argv.slice(2);
if (!bookDir || !outPath) { console.error('usage: node tools/teach_hand.mjs <book> <out> <name> <artist> <medium> [colour|value]'); process.exit(1); }
const eng = await import(path.join(B, 'learned/engine/engine.mjs'));
const media = await import(path.join(B, 'learned/engine/media.mjs'));
const { ColourDrawing, lookColour } = await import(path.join(B, 'bench/colour-hand.mjs'));
const { MediumDrawing, headlessMedium } = await import(path.join(B, 'bench/medium-hand.mjs'));
const { pastel } = await import(path.join(B, 'media/dry.js'));
const PASTEL = { paper: 'honeycomb', grade: 0.85, blend: 0 };     // the bench pastel, as calibrated
media.setMedium(mediumKey);
const glaze = how === 'colour-glaze';
const settings = { medium: mediumKey, taughtIn: how, ...(glaze ? { transparent: true } : {}), ...(how === 'medium' ? { benchMedium: 'pastel', benchParams: { paper: 'honeycomb', grade: 0.85, blend: 0 } } : {}), price: 0.06, restraint: 0.5, long: 700, seed: 11, palette: 12, chroma: 1 };

const book = JSON.parse(fs.readFileSync(path.join(bookDir, 'things.json'), 'utf8')).filter(t => !t.dir && !t.invent);
const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'teach-'));
// RGBA pixels of a look image at the long side the hand reads
const rgba = (file) => {
  const raw = path.join(tmp, 'px.rgba');
  const out = execFileSync('python3', ['-c', `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGBA'); s = int(sys.argv[2]) / max(im.size)
im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS); open(sys.argv[3], 'wb').write(im.tobytes()); print(im.width, im.height)`, file, String(settings.long), raw], { encoding: 'utf8' }).trim();
  const [W, H] = out.split(' ').map(Number);
  return { W, H, px: new Uint8ClampedArray(fs.readFileSync(raw)) };
};
// k-means palette in CIELAB (as the bench does), seeded so a sheet always gives the same palette
function palette(px, W, H, k, seed = 5) {
  const lab = (r, g, b) => { const l = c => (c /= 255, c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; const R = l(r), G = l(g), Bb = l(b); const fx = f((0.4124 * R + 0.3576 * G + 0.1805 * Bb) / 0.95047), fy = f(0.2126 * R + 0.7152 * G + 0.0722 * Bb), fz = f((0.0193 * R + 0.1192 * G + 0.9505 * Bb) / 1.08883); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pts = []; for (let n = 0; n < 6000; n++) { const i = Math.floor(rnd() * W * H); pts.push(lab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2])); }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const C = [pts[0]];
  while (C.length < k) { const w = pts.map(p => Math.min(...C.map(c => d2(p, c)))); let r = rnd() * w.reduce((a, b) => a + b, 0), j = 0; while (r > w[j] && j < w.length - 1) r -= w[j++]; C.push(pts[j]); }
  for (let it = 0; it < 12; it++) { const sum = C.map(() => [0, 0, 0, 0]); for (const p of pts) { let bj = 0, bd = Infinity; C.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; bj = j; } }); sum[bj][0] += p[0]; sum[bj][1] += p[1]; sum[bj][2] += p[2]; sum[bj][3]++; } sum.forEach((t, j) => { if (t[3]) C[j] = [t[0] / t[3], t[1] / t[3], t[2] / t[3]]; }); }
  return C;
}

const hand = new eng.Hand({ price: settings.price });
const sources = [];
for (const t of book) {
  const { W, H, px } = rgba(path.join(bookDir, `${t.id}.look.png`));
  let d;
  if (how === 'medium') {
    const thing = lookColour(px, W, H);
    thing.name = t.id; thing.labels = { where: 'the sheet, ' };
    const medium = await headlessMedium(pastel, W, H, PASTEL);
    d = new MediumDrawing(thing, hand, { seed: settings.seed, restraint: settings.restraint, palette: palette(px, W, H, settings.palette), chroma: settings.chroma, medium, sync: 100 });
  } else if (how === 'colour' || glaze) {
    const thing = lookColour(px, W, H);
    thing.name = t.id; thing.labels = { where: 'the sheet, ' };
    d = new ColourDrawing(thing, hand, { seed: settings.seed, restraint: settings.restraint, palette: palette(px, W, H, settings.palette), chroma: settings.chroma, transparent: glaze });
  } else {
    const thing = eng.look(px, W, H, { stride: 4, name: t.id, colour: t.colour ?? 0.9, sheet: !!t.sheet, labels: t.labels });
    d = new eng.Drawing(thing, hand, { seed: settings.seed, restraint: settings.restraint });
  }
  let rep;
  const t0 = Date.now();
  for (const ev of d.run()) if (ev.type === 'done') rep = ev.report;
  const kept = rep.learned.map(id => eng.describe(hand.vocab.find(m => m.id === id)));
  const judged = d.trials ? `  ${d.trials} trials judged in the medium` : '';
  console.log(`${t.id}  ${t.title.slice(0, 40).padEnd(40)} ${String(rep.strokes).padStart(5)} strokes  likeness ${rep.likeness.toFixed(3)}  ${((Date.now() - t0) / 1000).toFixed(1)}s${judged}  ${kept.length ? 'learned: ' + kept.join(', ') : ''}`);
  sources.push({ id: t.id, title: t.title, date: t.date, museum: t.collection, accession: t.accession, medium: t.medium_text, license: t.license, page: t.source, likeness: +rep.likeness.toFixed(3) });
}

const PARAMS = ['mode', 'kind', 'len', 'w', 'bend', 'curl', 'taper', 'soft', 'press', 'jit', 'angle', 'flat', 'dry', 'dot', 'gap', 'lines', 'spacing', 'nib', 'zper', 'zamp'];
const round = v => (typeof v === 'number' ? +v.toFixed(5) : v);
const vocabulary = hand.vocab.map(m => {
  const out = { id: m.id, name: eng.describe(m) };
  for (const k of PARAMS) out[k] = round(m[k]);
  out.fam = round(m.fam); out.uses = m.uses;
  const o = m.origin;
  out.origin = o.thing === 'habit' ? { habit: true, label: 'came with the hand' } : { source: o.thing, place: o.label, x: round(o.x), y: round(o.y), region: o.kind };
  return out;
});
const fingerprint = crypto.createHash('sha256').update(JSON.stringify(vocabulary)).digest('hex');
const file = {
  format: 'know-between-hand/1', name, artist, made: new Date().toISOString().slice(0, 10), medium: settings.medium,
  learnedWith: { ...settings, sheets: sources.length, engine: `know between, via materials-bench tools/teach_hand.mjs, taught in ${how}` },
  fingerprint,
  about: `A hand taught by ${sources.length} sheets by ${artist}, in the order they were made, ${how === 'medium' ? 'through the bench soft pastel (drawn in it, and each mark kept because what it laid in the pastel answered the sheet in lightness and colour)' : how === 'colour' ? 'in colour (each mark kept because a sheet demanded it in lightness and colour)' : glaze ? 'in colour, as glazes (each stroke filtering the sheet as transparent watercolour does; each mark kept because a sheet demanded it in lightness and colour)' : 'in value (the Hands engine as it is)'}. Its first marks came with the hand; every other mark records which sheet and where.`,
  vocabulary, sources,
};
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(file, null, 1));
fs.rmSync(tmp, { recursive: true, force: true });
const indexPath = path.join(path.dirname(outPath), 'index.json');
const index = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, 'utf8')) : [];
const entry = { file: path.basename(outPath), name, artist, medium: settings.medium, marks: vocabulary.length, sources: sources.length, fingerprint, made: file.made, taughtIn: how };
const at = index.findIndex(h => h.file === entry.file);
at >= 0 ? (index[at] = entry) : index.push(entry);
fs.writeFileSync(indexPath, JSON.stringify(index, null, 1));
console.log(`\n${vocabulary.length} marks (${vocabulary.filter(m => !m.origin.habit).length} learned) from ${sources.length} sheets -> ${outPath}  fingerprint ${fingerprint.slice(0, 16)}`);

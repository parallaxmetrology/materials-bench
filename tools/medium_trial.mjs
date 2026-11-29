// Draw a picture with a hand through a bench medium, headless, as the bench does with the colour hand
// (sheet feedback every 100 strokes, no invention), and save the medium's sheet.
//
//   node tools/medium_trial.mjs <hand.json> <picture> <medium id> '<params json>' <out.png> [maxStrokes]
//   node tools/medium_trial.mjs learned/library/degas-charcoal.hand.json learned/colour/towel.jpg pastelstick '{"grade":0.85}' out.png
//
// Prints the hand, the medium, strokes, and the mean ΔE of the sheet against the picture. Score character with
// tools/character.py on the PNG. Runs at the hand's size (long side 700), not the bench page's.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url)), B = path.join(here, '..');
const [handPath, picPath, mediumId, paramsJson = '{}', outPng, maxS = '2000', scaleArg = 'bench', seedArg = '11', handJson = '{}'] = process.argv.slice(2);
const handOpts = JSON.parse(handJson);   // colour-hand options: {hatch, steady}
const eng = await import(path.join(B, 'learned/engine/engine.mjs'));
const media = await import(path.join(B, 'learned/engine/media.mjs'));
const { lookColour } = await import(path.join(B, 'bench/colour-hand.mjs'));
const { MediumDrawing, headlessMedium, shimDOM } = await import(path.join(B, 'bench/medium-hand.mjs'));
shimDOM();
// the CPU media only (the wet media need WebGL, which Node does not have)
const CPU = [await import(path.join(B, 'media/dry.js')), await import(path.join(B, 'media/brushline.js')), await import(path.join(B, 'media/ballpoint.js')), await import(path.join(B, 'media/relief.js'))]
  .flatMap(mod => Object.values(mod)).filter(m => m && m.id && m.create);
const def = CPU.find(m => m.id === mediumId);
if (!def) { console.error(`no CPU medium "${mediumId}": ${CPU.map(m => m.id).join(', ')}`); process.exit(1); }
const params = { ...Object.fromEntries(def.controls.map(c => [c.key, c.value])), ...JSON.parse(paramsJson) };

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'trial-'));
const raw = path.join(tmp, 'px.rgba');
const [W, H] = execFileSync('python3', ['-c', `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGBA'); s = 700 / max(im.size)
im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS); open(sys.argv[2], 'wb').write(im.tobytes()); print(im.width, im.height)`, picPath, raw], { encoding: 'utf8' }).trim().split(' ').map(Number);
const px = new Uint8ClampedArray(fs.readFileSync(raw));

const file = JSON.parse(fs.readFileSync(handPath, 'utf8'));
media.setMedium(file.medium, false);
const hand = new eng.Hand({ price: Infinity });
hand.vocab = file.vocabulary.map(v => { const m = eng.mark({ ...v, origin: v.origin.habit ? { thing: 'habit', label: 'came with the hand' } : { thing: v.origin.source, label: v.origin.place } }); m.fam = v.fam; m.uses = v.uses; m.name = v.name; return m; });

// the picture's 12-colour palette (k-means in CIELAB, seeded), as the bench makes it
const lab = (r, g, b) => { const l = c => (c /= 255, c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; const R = l(r), G = l(g), Bb = l(b); const fx = f((0.4124 * R + 0.3576 * G + 0.1805 * Bb) / 0.95047), fy = f(0.2126 * R + 0.7152 * G + 0.0722 * Bb), fz = f((0.0193 * R + 0.1192 * G + 0.9505 * Bb) / 1.08883); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const pts = []; for (let n = 0; n < 6000; n++) { const i = Math.floor(rnd() * W * H); pts.push(lab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2])); }
const C = [pts[0]]; while (C.length < 12) { const ww = pts.map(p => Math.min(...C.map(c => d2(p, c)))); let r = rnd() * ww.reduce((a, b) => a + b, 0), j = 0; while (r > ww[j] && j < ww.length - 1) r -= ww[j++]; C.push(pts[j]); }
for (let it = 0; it < 12; it++) { const sum = C.map(() => [0, 0, 0, 0]); for (const p of pts) { let bj = 0, bd = Infinity; C.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; bj = j; } }); sum[bj][0] += p[0]; sum[bj][1] += p[1]; sum[bj][2] += p[2]; sum[bj][3]++; } sum.forEach((t, j) => { if (t[3]) C[j] = [t[0] / t[3], t[1] / t[3], t[2] / t[3]]; }); }

// 'bench': the scale the bench page draws this picture at (fitted to 960 x 640 at 0.94); or a number
const scale = scaleArg === 'bench' ? Math.min(960 / W, 640 / H) * 0.94 : +scaleArg;
const MW = Math.round(W * scale), MH = Math.round(H * scale);
const medium = await headlessMedium(def, MW, MH, params);
const thing = lookColour(px, W, H);
const d = new MediumDrawing(thing, hand, { ...handOpts, seed: +seedArg, restraint: 0.5, maxStrokes: +maxS, palette: C, chroma: 1, medium, sync: 100 });
const t0 = Date.now(); let rep, hatchStrokes = 0;
const byId = new Map(hand.vocab.map(m => [m.id, m]));
for (const ev of d.run()) {
  if (ev.type === 'stroke') { const m = byId.get(ev.stroke.id); if (m && (m.mode === 'fixed' || m.mode === 'zig')) hatchStrokes++; }
  if (ev.type === 'done') rep = ev.report;
}
const out = medium.render();
// ΔE against the picture, at the hand's size
const back = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const sx = Math.min(MW - 1, Math.floor((x + 0.5) * MW / W)), sy = Math.min(MH - 1, Math.floor((y + 0.5) * MH / H)); for (let c = 0; c < 4; c++) back[(y * W + x) * 4 + c] = out[(sy * MW + sx) * 4 + c]; }
let e = 0, n = 0;
for (let i = 0; i < W * H; i += 2) { e += Math.sqrt(d2(lab(back[i * 4], back[i * 4 + 1], back[i * 4 + 2]), lab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]))); n++; }
fs.writeFileSync(raw, out);
execFileSync('python3', ['-c', `
import sys
from PIL import Image
Image.frombytes('RGBA', (int(sys.argv[2]), int(sys.argv[3])), open(sys.argv[1], 'rb').read()).convert('RGB').save(sys.argv[4])`, raw, String(MW), String(MH), outPng]);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(JSON.stringify({ hand: file.name, medium: mediumId, params: JSON.parse(paramsJson), handOpts, hatch_share: +(hatchStrokes / Math.max(1, rep.strokes)).toFixed(3), scale: +scale.toFixed(3), seed: +seedArg, strokes: rep.strokes, seconds: (Date.now() - t0) / 1000, dE_to_picture: +(e / n).toFixed(2), out: path.basename(outPng) }));

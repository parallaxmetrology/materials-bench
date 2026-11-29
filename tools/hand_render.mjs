// A colour hand's own picture of a drawing, with no bench medium: what the hand means, before any paint.
//
//   node tools/hand_render.mjs <hand.json> <picture> <out.png> [seed=11] [maxStrokes=1200] [transparent=1]
//
// The colour hand (bench/colour-hand.mjs) draws the picture at its own size (long side 700) with the picture's
// 12-colour palette, as the bench's worker does, and its internal picture is saved. Score it with
// tools/character.py to ask whether a hand's marks are like its corpus independently of a medium.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url)), B = path.join(here, '..');
const [handPath, picPath, outPng, seedArg = '11', maxS = '1200', tr = '1'] = process.argv.slice(2);
const eng = await import(path.join(B, 'learned/engine/engine.mjs'));
const media = await import(path.join(B, 'learned/engine/media.mjs'));
const { ColourDrawing, lookColour } = await import(path.join(B, 'bench/colour-hand.mjs'));

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'render-'));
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

const d = new ColourDrawing(lookColour(px, W, H), hand, { seed: +seedArg, restraint: 0.5, maxStrokes: +maxS, palette: C, chroma: 1, transparent: tr === '1' });
let rep; for (const ev of d.run()) if (ev.type === 'done') rep = ev.report;
const out = d.render();
let e = 0, n = 0;
for (let i = 0; i < W * H; i += 2) { e += Math.sqrt(d2(lab(out[i * 4], out[i * 4 + 1], out[i * 4 + 2]), lab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]))); n++; }
fs.writeFileSync(raw, out);
execFileSync('python3', ['-c', `
import sys
from PIL import Image
Image.frombytes('RGBA', (int(sys.argv[2]), int(sys.argv[3])), open(sys.argv[1], 'rb').read()).convert('RGB').save(sys.argv[4])`, raw, String(W), String(H), outPng]);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(JSON.stringify({ hand: file.name, picture: path.basename(picPath), seed: +seedArg, strokes: rep.strokes, likeness: +rep.likeness.toFixed(3), dE_to_picture: +(e / n).toFixed(2), out: path.basename(outPng) }));

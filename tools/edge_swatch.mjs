// A fixed swatch for asking how a watercolour engine forms a wash's edge, apart from any hand or picture.
//
//   node tools/edge_swatch.mjs <out dir> '<json list of {name, medium, params}>'
//
// On one sheet, headless: the upper half has six strokes laid on dry paper, each waiting for the last to dry
// (washes 20, 12 and 7 px half-width, brush marks 4, 2.5 and 1.5); the lower half has three wet-into-wet pairs (a
// wash, then at once a second crossing it while it is wet). Each config's sheet is saved as <name>.png and scored
// by tools/edges.py on its two halves, so an engine change can be seen to make dry-paper edges crisp while leaving
// wet-into-wet soft. Same stroke paths and timing for every config.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { open } from './headless.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), B = path.join(here, '..');
const [outDir, cfgJson] = process.argv.slice(2);
const configs = JSON.parse(cfgJson);
fs.mkdirSync(outDir, { recursive: true });

const page = await open({ log: false });
const results = [];
for (const c of configs) {
  const dataUrl = await page.eval(`(async () => {
    const core = await import('/bench/core.js');
    await dev.pick(${JSON.stringify(c.medium)});
    const inst = bench.inst, W = inst.w, H = inst.h;
    inst.clear?.();
    const params = { ...Object.fromEntries(bench.medium.controls.map(k => [k.key, k.value])), ...${JSON.stringify(c.params || {})} };
    const line = (x0, y0, x1, size, kind, color, ms = 900) => {
      const pts = [];
      for (let i = 0; i <= 40; i++) { const u = i / 40; pts.push({ x: x0 + (x1 - x0) * u, y: y0 + 6 * Math.sin(u * Math.PI), p: 0.8, t: u * ms }); }
      return { points: pts, size, kind, color };
    };
    const dryWait = async () => { await inst.settle(20000); inst.dry?.(); await inst.settle(6000); };
    // upper half: on dry paper
    const rows = [[20, 'wash'], [12, 'wash'], [7, 'wash'], [4, 'brush'], [2.5, 'brush'], [1.5, 'brush']];
    for (let i = 0; i < rows.length; i++) {
      const y = H * (0.07 + 0.065 * i);
      await core.play(inst, line(W * 0.08, y, W * 0.92, rows[i][0], rows[i][1], '#2d4f7a'), params);
      await dryWait();
    }
    // lower half: wet into wet
    for (let i = 0; i < 3; i++) {
      const x = W * (0.12 + 0.3 * i), y = H * 0.62;
      await core.play(inst, line(x, y, x + W * 0.22, 14, 'wash', '#6a8fb0', 700), params);
      await core.play(inst, { ...line(x + W * 0.11, y - H * 0.12, x + W * 0.11, 7, 'wash', '#2a3a55', 700),
        points: Array.from({ length: 41 }, (_, k) => ({ x: x + W * 0.11 + 4 * Math.sin(k / 40 * Math.PI), y: y - H * 0.12 + H * 0.24 * k / 40, p: 0.8, t: k / 40 * 700 })) }, params);
      await dryWait();
    }
    return await dev.png();
  })()`);
  const f = path.join(outDir, `${c.name}.png`);
  fs.writeFileSync(f, Buffer.from(dataUrl.split(',')[1], 'base64'));
  // split into the dry-paper half and the wet-into-wet half, and score each
  const out = execFileSync('python3', ['-c', `
import sys, json
sys.path.insert(0, sys.argv[2])
from PIL import Image
import numpy as np
from skimage.color import rgb2lab
from edges import widths
im = Image.open(sys.argv[1]).convert('RGB'); W, H = im.size
res = {}
for name, box in (('dry', (0, 0, W, int(H * 0.47))), ('wet', (0, int(H * 0.47), W, int(H * 0.82)))):
    L = rgb2lab(np.asarray(im.crop(box)) / 255.0)[..., 0]
    w = widths(L)
    res[name] = {'median_px': round(float(np.median(w)), 2), 'crisp_share': round(float((w < 2).mean()), 3), 'edges': int(len(w))}
print(json.dumps(res))`, f, here], { encoding: 'utf8' });
  const r = { ...c, ...JSON.parse(out) };
  results.push(r);
  console.log(JSON.stringify(r));
}
fs.writeFileSync(path.join(outDir, 'swatch.json'), JSON.stringify(results, null, 1));
await page.close();

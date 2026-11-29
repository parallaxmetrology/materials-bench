// The five test strokes (bench/core.js TESTS) on a fresh 960 x 640 sheet of each medium, saved as images, for
// showing what each medium does with the same strokes. Headless (tools/headless.mjs), each medium's control
// defaults, default size and colour, as the bench's "Same strokes, every medium" tab does at full size.
//
//   node tools/stroke_sheets.mjs <out dir> [medium ids, comma-separated; default all]
//
// Writes <out dir>/<medium id>.png and <out dir>/receipts.json (each stroke's receipt in short).
import fs from 'fs';
import path from 'path';
import { open } from './headless.mjs';

const [outDir, want] = process.argv.slice(2);
if (!outDir) { console.error('usage: node tools/stroke_sheets.mjs <out dir> [ids]'); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });
const page = await open({ log: false });
const ids = want ? want.split(',') : await page.eval(`(async () => (await import('/bench/registry.js')).MEDIA.map(m => m.id))()`);
const all = {};
for (const id of ids) {
  const r = await page.eval(`(async () => {
    const core = await import('/bench/core.js');
    const { MEDIA } = await import('/bench/registry.js');
    const m = MEDIA.find(x => x.id === ${JSON.stringify(id)});
    const W = 960, H = 640;
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + W + 'px;height:' + H + 'px';
    document.body.appendChild(box);
    const inst = await m.create(box, { w: W, h: H });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const params = Object.fromEntries(m.controls.map(c => [c.key, c.value]));
    const rows = [];
    for (const t of core.TESTS) {
      const strokes = core.buildTest(t, W, H, m.defaultSize || 16, m.defaultColor || '#2a4fa0');
      const before = inst.snapshot();
      for (const s of strokes) await core.play(inst, s, params);
      const settle = await core.settleOrDry(inst, 3000);
      const rc = core.receipt({ medium: m.id, params, strokes, before, after: inst.snapshot(), settle });
      rows.push({ test: t.id, ...rc.did, settled_ms: settle.ms, at_rest: settle.atRest });
    }
    const png = inst.snapshot().toDataURL('image/png');
    inst.destroy(); box.remove();
    return { png, rows };
  })()`);
  fs.writeFileSync(path.join(outDir, id + '.png'), Buffer.from(r.png.split(',')[1], 'base64'));
  all[id] = r.rows;
  console.log(id, r.rows.map(x => `${x.test} ${x.changed_px}px`).join(' · '));
}
fs.writeFileSync(path.join(outDir, 'receipts.json'), JSON.stringify(all, null, 1));
await page.close();

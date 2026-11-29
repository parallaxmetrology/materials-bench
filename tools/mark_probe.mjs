// How wide does a mark land against the size asked for, and how dark do two marks get where they cross?
//
//   node tools/mark_probe.mjs '<json list of {name, medium, params, pre, sizes, color, pressure}>'
//
// On a fresh sheet of the medium, headless: for each size, one horizontal stroke 160 px long (pressure as given,
// default 0.6); then, for the middle size, two strokes crossing at right angles. Settles, dries (fixes), settles.
// Reads the screen as L* and, against the bare paper, reports per size: the full width at half the mark's darkest
// change (fwhm, px) and at a tenth of it (w10), each over the size asked for, and the core L* (mean of the darkest
// third of the profile); and for the crossing, core L* of one mark against the crossing's darkest 5x5 mean.
// pre: a page expression run first (as in bench_run.mjs), then a fresh sheet.
import { open } from './headless.mjs';

const configs = JSON.parse(process.argv[2]);
const page = await open({ log: false });
for (const c of configs) {
  const r = await page.eval(`(async () => {
    const core = await import('/bench/core.js');
    ${c.pre ? `await (async () => { ${c.pre} })(); await dev.pick('pencil');` : ''}
    await dev.pick(${JSON.stringify(c.medium)});
    const inst = bench.inst; inst.clear?.();
    const params = { ...Object.fromEntries(bench.medium.controls.map(k => [k.key, k.value])), ...(bench.medium.drawingParams || {}), ...${JSON.stringify(c.params || {})} };
    const sizes = ${JSON.stringify(c.sizes || [4, 8, 16])}, color = ${JSON.stringify(c.color || '#3b5b8c')}, P = ${c.pressure ?? 0.6};
    const line = async (x0, y0, x1, y1, size) => { const points = []; for (let i = 0; i <= 16; i++) points.push({ x: x0 + (x1 - x0) * i / 16, y: y0 + (y1 - y0) * i / 16, p: P, t: i * 30 }); await core.play(inst, { points, color, size }, params, { realtime: true }); };
    const rows = sizes.map((s, k) => 60 + k * 90);
    for (let k = 0; k < sizes.length; k++) await line(40, rows[k], 200, rows[k], sizes[k]);
    const sm = sizes[sizes.length >> 1], cx = 360, cy = 160;
    await line(cx - 80, cy, cx + 80, cy, sm); await line(cx, cy - 80, cx, cy + 80, sm);
    await inst.settle(20000); inst.dry?.(); await inst.settle(6000);
    const snap = inst.snapshot(), ctx = snap.getContext('2d');
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const Lof = (x, y) => { const d = ctx.getImageData(x, y, 1, 1).data; const Y = 0.2126 * lin(d[0]) + 0.7152 * lin(d[1]) + 0.0722 * lin(d[2]); return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
    let paper = 0; for (let i = 0; i < 20; i++) paper += Lof(250 + i, 330); paper /= 20;
    const profile = (x, y0) => { const p = []; for (let y = y0 - 45; y <= y0 + 45; y++) { let s = 0; for (let dx = -10; dx <= 10; dx += 5) s += Lof(x + dx, y); p.push(paper - s / 5); } return p; };
    const width = (p, f) => { const m = Math.max(...p); let a = p.findIndex(v => v >= f * m), b = p.length - 1 - [...p].reverse().findIndex(v => v >= f * m); return b - a + 1; };
    const out = { paper: +paper.toFixed(1) };
    for (let k = 0; k < sizes.length; k++) {
      const p = profile(120, rows[k]), s = [...p].sort((a, b) => b - a), top = s.slice(0, Math.max(1, Math.ceil(width(p, 0.5) / 3)));
      out['size' + sizes[k]] = { fwhm_x: +(width(p, 0.5) / sizes[k]).toFixed(2), w10_x: +(width(p, 0.1) / sizes[k]).toFixed(2), core_L: +(paper - top.reduce((a, b) => a + b, 0) / top.length).toFixed(1) };
    }
    const one = profile(cx - 50, cy), s1 = [...one].sort((a, b) => b - a).slice(0, 3);
    let cross = 99; for (let y = cy - 8; y <= cy + 8; y++) for (let x = cx - 8; x <= cx + 8; x++) { let s = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) s += Lof(x + i, y + j); cross = Math.min(cross, s / 25); }
    out.cross = { one_L: +(paper - s1.reduce((a, b) => a + b, 0) / 3).toFixed(1), crossing_L: +cross.toFixed(1) };
    return out;
  })()`);
  console.log(c.name.padEnd(16), JSON.stringify(r));
}
await page.close();

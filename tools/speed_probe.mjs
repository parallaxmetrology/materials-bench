// Does a medium's mark depend on how fast it is drawn, or on its direction? Calibration (bench/calibrate.js) draws
// its swatches at 0.18 px/ms unless the medium sets calSpeed; the learned hands' strokes play at 1.2 px/ms
// (bench/app.js). A medium whose marks change between those speeds is calibrated on marks unlike the hand's.
//
//   node tools/speed_probe.mjs [medium ids, comma-separated; default all but relief]
//
// On a fresh drawing-size sheet (960 x 640) per medium, headless: one horizontal stroke of size 7, pressure 0.6, ink
// #3b5b8c, 160 px long, at each of 0.06, 0.18, 0.5, 1.2 and 2.5 px/ms, then one vertical stroke at 1.2; the
// medium's control defaults and its drawing settings. Settles, dries, settles. Per stroke, the median over its
// middle 80 px of the darkest L* across the stroke (core) and the summed darkening against the paper across it
// (amount, L* x px). Reports both per speed, the ratio of the hands' speed to calibration's (1.2 / 0.18) for each,
// and vertical against horizontal at 1.2.
import { open } from './headless.mjs';

const want = process.argv[2] ? process.argv[2].split(',') : null;
const page = await open({ log: false });
const ids = want || (await page.eval(`(async () => (await import('/bench/registry.js')).MEDIA.map(m => m.id).filter(id => id !== 'relief'))()`));
for (const id of ids) {
  const r = await page.eval(`(async () => {
    const core = await import('/bench/core.js');
    await dev.pick('relief'); await dev.pick(${JSON.stringify(id)});
    const inst = bench.inst; inst.clear?.();
    const params = { ...Object.fromEntries(bench.medium.controls.map(k => [k.key, k.value])), ...(bench.medium.drawingParams || {}) };
    const realtime = !!bench.medium.needsTime;
    const speeds = [0.06, 0.18, 0.5, 1.2, 2.5];
    const line = async (x0, y0, x1, y1, v) => { const len = Math.hypot(x1 - x0, y1 - y0), ms = len / v, points = []; for (let i = 0; i <= 16; i++) points.push({ x: x0 + (x1 - x0) * i / 16, y: y0 + (y1 - y0) * i / 16, p: 0.6, t: ms * i / 16 }); await core.play(inst, { points, color: '#3b5b8c', size: 7 }, params, { realtime }); };
    for (let k = 0; k < speeds.length; k++) await line(60, 60 + 70 * k, 220, 60 + 70 * k, speeds[k]);
    await line(700, 60, 700, 220, 1.2);
    if (inst.settle) { await inst.settle(20000); inst.dry?.(); await inst.settle(6000); }
    const ctx = inst.snapshot().getContext('2d');
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const img = ctx.getImageData(0, 0, inst.w, inst.h).data, W = inst.w;
    const Lof = (x, y) => { const i = 4 * (y * W + x); const Y = 0.2126 * lin(img[i]) + 0.7152 * lin(img[i + 1]) + 0.0722 * lin(img[i + 2]); return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
    let paper = 0, n = 0; for (let y = 560; y < 600; y += 4) for (let x = 400; x < 600; x += 8) { paper += Lof(x, y); n++; } paper /= n;
    const read = (horiz, c, a0) => { const cores = [], amts = []; for (let a = a0; a < a0 + 80; a += 2) { let m = 999, s = 0; for (let d = -28; d <= 28; d++) { const L = horiz ? Lof(a, c + d) : Lof(c + d, a); m = Math.min(m, L); s += Math.max(0, paper - L); } cores.push(m); amts.push(s); } const med = v => v.sort((p, q) => p - q)[v.length >> 1]; return [+med(cores).toFixed(1), Math.round(med(amts))]; };
    const per = speeds.map((v, k) => [v, ...read(true, 60 + 70 * k, 100)]);
    const vert = read(false, 700, 100);
    const h12 = per[3], h018 = per[1];
    return { paper: +paper.toFixed(1), per, vertical_1_2: vert, hand_vs_cal_amount: +(h12[2] / Math.max(1, h018[2])).toFixed(2), hand_vs_cal_coreL: +(h12[1] - h018[1]).toFixed(1), vert_vs_horiz_amount: +(vert[1] / Math.max(1, h12[2])).toFixed(2) };
  })()`);
  console.log(id.padEnd(20), JSON.stringify(r));
}
await page.close();

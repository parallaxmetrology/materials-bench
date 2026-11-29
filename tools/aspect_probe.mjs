// The ink wash pen's speed across vs down the sheet (upstream aspect bug, README "Dark ink"), headless.
//   node tools/aspect_probe.mjs [ink colour, default #151515] [ink strength, default 0.5]
// On the drawing sheet (960 x 640), medium 'inkwash-exact' with chosen switches: three horizontal and three vertical
// strokes of size 5, pressure 0.6, ink strength and colour as given, 160 px, at 1.2 px/ms; settle, dry, settle.
// Core L* (median over each stroke's middle 80 px of the darkest L* across it) and amount (summed darkening, L* x px).
// Switch sets: as upstream (all off); aspectFix only; 32-bit storage only; both.
import { open } from './headless.mjs';
const COLOR = process.argv[2] || '#151515', STRENGTH = +(process.argv[3] || 0.5);
const page = await open({ log: false });
const sets = [['as upstream', { floatInk: false, floatWet: false, aspectFix: false }], ['aspect fix only', { floatInk: false, floatWet: false, aspectFix: true }],
  ['32-bit only', { floatInk: true, floatWet: true, aspectFix: false }], ['32-bit + aspect fix', { floatInk: true, floatWet: true, aspectFix: true }]];
for (const [label, sw] of sets) {
  const r = await page.eval(`(async () => {
    const core = await import('/bench/core.js');
    const { inkwashExact } = await import('/media/inkwash-exact.js');
    Object.assign(inkwashExact, ${JSON.stringify(sw)});
    await dev.pick('relief'); await dev.pick('inkwash-exact');
    const inst = bench.inst; inst.clear?.();
    const params = { ...Object.fromEntries(bench.medium.controls.map(k => [k.key, k.value])), strength: ${STRENGTH} };
    const line = async (x0, y0, x1, y1) => { const ms = Math.hypot(x1 - x0, y1 - y0) / 1.2, points = []; for (let i = 0; i <= 16; i++) points.push({ x: x0 + (x1 - x0) * i / 16, y: y0 + (y1 - y0) * i / 16, p: 0.6, t: ms * i / 16 }); await core.play(inst, { points, color: '${COLOR}', size: 5 }, params, { realtime: true }); };
    for (let k = 0; k < 3; k++) await line(60, 80 + 90 * k, 220, 80 + 90 * k);
    for (let k = 0; k < 3; k++) await line(500 + 110 * k, 60, 500 + 110 * k, 220);
    await inst.settle(20000); inst.dry(); await inst.settle(6000);
    const img = inst.snapshot().getContext('2d').getImageData(0, 0, inst.w, inst.h).data, W = inst.w;
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const Lof = (x, y) => { const i = 4 * (y * W + x); const Y = 0.2126 * lin(img[i]) + 0.7152 * lin(img[i + 1]) + 0.0722 * lin(img[i + 2]); return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
    let paper = 0, n = 0; for (let y = 560; y < 600; y += 4) for (let x = 400; x < 600; x += 8) { paper += Lof(x, y); n++; } paper /= n;
    const med = v => v.sort((p, q) => p - q)[v.length >> 1];
    const read = (horiz, c, a0) => { const cores = [], amts = []; for (let a = a0; a < a0 + 80; a += 2) { let m = 999, s = 0; for (let d = -28; d <= 28; d++) { const L = horiz ? Lof(a, c + d) : Lof(c + d, a); m = Math.min(m, L); s += Math.max(0, paper - L); } cores.push(m); amts.push(s); } return [+med(cores).toFixed(1), Math.round(med(amts))]; };
    return { switches: { FI: inst.E.floatInk, FW: inst.E.floatWet, AF: inst.E.aspectFix }, horizontal: [0, 1, 2].map(k => read(true, 80 + 90 * k, 100)), vertical: [0, 1, 2].map(k => read(false, 500 + 110 * k, 100)) };
  })()`);
  console.log(label.padEnd(22), JSON.stringify(r));
}
await page.close();

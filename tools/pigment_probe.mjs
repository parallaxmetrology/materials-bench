// How much pigment a watercolour setting lays, and where, read from the engine's own textures rather than the
// screen: is a paler patch less pigment, the same pigment spread wider, or the same pigment shown lighter?
//
//   node tools/pigment_probe.mjs '<json list of {name, medium, params, floatInk}>'
//
// On a fresh sheet, headless, lays one calibration swatch (bench/calibrate.js: a 60 px square of horizontal strokes,
// size 7, pressure 0.6, one ink), lets it dry, then reads the fixed pigment texture (coefficient 0 of the spectral
// basis, which tracks how much pigment there is) and the screen. Reports, per config: the pigment summed over the
// whole sheet, the area holding it (texels above 5% of the patch's median), the mean pigment and the mean screen
// lightness in the 24 px square the calibration reads, and the same pigment shown with the display's edge darkening
// accounted for (its factor 1 + 0.8 * |grad density| / (density + 1), averaged over that square), and lost_pct: the
// change in pigment (mobile + fixed) from the last stroke to dry. floatInk (watercolour-pinned only) sets the medium's
// pigment storage for the sheet: true 32-bit, false half (as upstream).
import { open } from './headless.mjs';

const configs = JSON.parse(process.argv[2]);
const page = await open({ log: false });
for (const c of configs) {
  const r = await page.eval(`(async () => {
    const core = await import('/bench/core.js');
    const fl = ${JSON.stringify(c.floatInk ?? null)};
    if (fl !== null) { (await import('/media/watercolour-pinned.js')).watercolourPinned.floatInk = fl; await dev.pick('pencil'); }
    await dev.pick(${JSON.stringify(c.medium)});
    const inst = bench.inst, e = inst.eng, W = inst.w, H = inst.h;
    inst.clear?.();
    const params = { ...Object.fromEntries(bench.medium.controls.map(k => [k.key, k.value])), ...${JSON.stringify(c.params || {})} };
    const X = 100, Y = 100, S = 60, size = 7, color = ${JSON.stringify(c.color || '#3b5b8c')};
    for (let yy = Y + size; yy <= Y + S - size; yy += size * 1.5) {
      const points = [];
      for (let k = 0; k <= 10; k++) points.push({ x: X + size + (S - 2 * size) * (k / 10), y: yy, p: 0.6, t: k * 25 });
      await core.play(inst, { points, color, size }, params, { realtime: true });
    }
    const gl = e.gl;
    const sumOf = t => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.views[0]); const q = new Float32Array(t.w * t.h * 4); gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.FLOAT, q); gl.bindFramebuffer(gl.FRAMEBUFFER, null); let z = 0; for (let i = 0; i < q.length; i += 4) z += q[i]; return z; };
    const before = sumOf(e.ink.read) + sumOf(e.fixed);
    await inst.settle(20000); inst.dry(); await inst.settle(6000);
    const lost = 100 * ((sumOf(e.ink.read) + sumOf(e.fixed)) / before - 1);
    const t = e.fixed, w = t.w, h = t.h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.views[0]);
    const px = new Float32Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const sx = w / W, sy = h / H, d = (x, y) => px[4 * ((h - 1 - Math.round(y * sy)) * w + Math.round(x * sx))];
    // patch median, then sheet totals
    const inside = []; for (let y = Y + 10; y < Y + S - 10; y++) for (let x = X + 10; x < X + S - 10; x++) inside.push(d(x, y));
    inside.sort((a, b) => a - b); const med = inside[inside.length >> 1];
    let total = 0, area = 0;
    for (let i = 0; i < w * h; i++) { const v = px[4 * i]; total += v; if (v > 0.05 * med) area++; }
    total /= sx * sy; area /= sx * sy;
    // the calibration's read square
    let cd = 0, ck = 0, n = 0;
    for (let y = Y + 18; y < Y + 42; y++) for (let x = X + 18; x < X + 42; x++) {
      const v = d(x, y), gx = d(x + 1, y) - d(x - 1, y), gy = d(x, y + 1) - d(x, y - 1);
      cd += v; ck += 1 + 0.8 * Math.min(Math.hypot(gx, gy) / (v + 1), 1); n++;
    }
    const snap = inst.snapshot(), ctx = snap.getContext('2d'), im = ctx.getImageData(X + 18, Y + 18, 24, 24).data;
    let L = 0; const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    for (let i = 0; i < im.length; i += 4) { const Y_ = 0.2126 * lin(im[i]) + 0.7152 * lin(im[i + 1]) + 0.0722 * lin(im[i + 2]); L += Y_ > 0.008856 ? 116 * Math.cbrt(Y_) - 16 : 903.3 * Y_; }
    return { float: !!e.floatInk, lost_pct: +lost.toFixed(1), total: +total.toFixed(1), area: Math.round(area), patch_median: +med.toFixed(3), core_pigment: +(cd / n).toFixed(3), core_edge_factor: +(ck / n).toFixed(3), core_L: +(L / (im.length / 4)).toFixed(1) };
  })()`);
  console.log(c.name.padEnd(22), JSON.stringify(r));
}
await page.close();

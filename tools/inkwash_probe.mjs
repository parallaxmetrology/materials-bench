// Does ink wash keep the ink it lays? Read from the engine's own textures (media/inkwash-engine-exact.js, which
// with floatInk, floatWet and aspectFix false is the upstream engine exactly; each is off unless the config sets it).
//
//   node tools/inkwash_probe.mjs '<json list of {name, floatInk, floatWet, aspectFix, params, brush}>'
//
// On a fresh sheet of 'inkwash-exact', headless: draws six pen lines (size 4, pressure 0.6, '#151515') across a
// 120 x 60 px block; if brush is true, then sweeps the water brush (size 24) back and forth over the block three
// times, as a wash over ink. Pigment is the sum of the absorbance channels (rgb) of the mobile ink plus the dried
// layer, over the whole sheet. Reports it right after the last stroke (p0), after the paper has dried by itself
// (settle, up to 25 s), and after fixing (the engine's 1.2 s bake): lost_wet = settle vs p0, lost_fix = fixed vs
// settle, lost = fixed vs p0, in %. Water: wet total every 2 s for the first 10 s against the decay the engine
// sets (exp(-t / tau), tau = 2 + (1 - drying) * 16 s), as water_left / intended at 10 s; spreading also moves
// water, so half and 32-bit are compared with each other as well. Also the mean screen lightness L* over the block.
import { open } from './headless.mjs';

const configs = JSON.parse(process.argv[2]);
const page = await open({ log: false });
for (const c of configs) {
  const r = await page.eval(`(async () => {
    const core = await import('/bench/core.js');
    const mod = (await import('/media/inkwash-exact.js')).inkwashExact;
    mod.floatInk = ${!!c.floatInk}; mod.floatWet = ${!!c.floatWet}; mod.aspectFix = ${!!c.aspectFix};
    await dev.pick('pencil'); await dev.pick('inkwash-exact');
    const inst = bench.inst, E = inst.E, gl = E.gl; inst.clear?.();
    const base = Object.fromEntries(bench.medium.controls.map(k => [k.key, k.value]));
    const params = { ...base, ...${JSON.stringify(c.params || {})} };
    const X = 100, Y = 100, W = 120, H = 60;
    for (let k = 0; k < 6; k++) {
      const yy = Y + 5 + k * 10, points = [];
      for (let i = 0; i <= 12; i++) points.push({ x: X + W * i / 12, y: yy, p: 0.6, t: i * 30 });
      await core.play(inst, { points, color: '#151515', size: 4 }, params, { realtime: true });
    }
    if (${!!c.brush}) {
      for (let k = 0; k < 3; k++) {
        const points = [];
        for (let i = 0; i <= 16; i++) { const u = i / 16, x = k % 2 ? X + W * (1 - u) : X + W * u; points.push({ x, y: Y + H / 2 + 18 * Math.sin(u * 6.28 + k), p: 0.7, t: i * 40 }); }
        await core.play(inst, { points, color: '#151515', size: 24 }, { ...params, tool: 'water brush' }, { realtime: true });
      }
    }
    const T = E.targets();
    const sumOf = (t, ch) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.read.fbo); const q = new Float32Array(t.read.w * t.read.h * 4); gl.readPixels(0, 0, t.read.w, t.read.h, gl.RGBA, gl.FLOAT, q); gl.bindFramebuffer(gl.FRAMEBUFFER, null); let z = 0; for (let i = 0; i < q.length; i += 4) for (const j of ch) z += q[i + j]; return z; };
    const pig = () => sumOf(T.ink, [0, 1, 2]) + sumOf(T.fixed, [0, 1, 2]);
    const p0 = pig(), w0 = sumOf(T.wet, [0]);
    const tau = 2 + (1 - params.dry) * 16, water = [];
    const t0 = performance.now();
    for (let k = 1; k <= 5; k++) { await core.sleep(2000); const t = (performance.now() - t0) / 1000; water.push([+t.toFixed(1), +(sumOf(T.wet, [0]) / w0).toFixed(3), +Math.exp(-t / tau).toFixed(3)]); }
    await inst.settle(15000);
    const p1 = pig();
    inst.dry(); await core.sleep(2500);
    const p2 = pig();
    const snap = inst.snapshot(), im = snap.getContext('2d').getImageData(X, Y, W, H).data;
    let L = 0; const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    for (let i = 0; i < im.length; i += 4) { const Y_ = 0.2126 * lin(im[i]) + 0.7152 * lin(im[i + 1]) + 0.0722 * lin(im[i + 2]); L += Y_ > 0.008856 ? 116 * Math.cbrt(Y_) - 16 : 903.3 * Y_; }
    const pc = (a, b) => +(100 * (a / b - 1)).toFixed(1);
    return { float: [E.floatInk, E.floatWet], p0: +p0.toFixed(0), lost_wet: pc(p1, p0), lost_fix: pc(p2, p1), lost: pc(p2, p0), water10: water[4], L: +(L / (im.length / 4)).toFixed(1) };
  })()`);
  console.log(c.name.padEnd(18), JSON.stringify(r));
}
await page.close();

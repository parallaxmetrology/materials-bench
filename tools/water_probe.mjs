// Does the wet field dry as the engine means it to? Lays one calibration swatch (as tools/pigment_probe.mjs) on a
// fresh sheet of watercolour-pinned, then reads the wet field's total every 0.5 s for 8 s and compares it with the
// decay the engine sets (each step multiplies water by exp(-dt / tau), tau = 2 + (1 - drying) * 16 s), and reports
// how long the sheet's wet area (texels above the engine's threshold 0.004, and above the pinned front's 0.03)
// lasts. Spreading also moves water, so the half and 32-bit runs are compared with each other as well.
//
//   node tools/water_probe.mjs '<json list of {name, floatWet, floatInk, params}>'
import { open } from './headless.mjs';

const configs = JSON.parse(process.argv[2]);
const page = await open({ log: false });
for (const c of configs) {
  const r = await page.eval(`(async () => {
    const core = await import('/bench/core.js');
    const mod = (await import('/media/watercolour-pinned.js')).watercolourPinned;
    mod.floatWet = ${!!c.floatWet}; mod.floatInk = ${c.floatInk ?? true};
    await dev.pick('pencil'); await dev.pick('watercolour-pinned');
    const inst = bench.inst, e = inst.eng; inst.clear?.();
    const params = { ...Object.fromEntries(bench.medium.controls.map(k => [k.key, k.value])), ...${JSON.stringify(c.params || {})} };
    const X = 100, Y = 100, S = 60, size = 7;
    for (let yy = Y + size; yy <= Y + S - size; yy += size * 1.5) {
      const points = [];
      for (let k = 0; k <= 10; k++) points.push({ x: X + size + (S - 2 * size) * (k / 10), y: yy, p: 0.6, t: k * 25 });
      await core.play(inst, { points, color: '#3b5b8c', size }, params, { realtime: true });
    }
    const gl = e.gl, t = e.wet;
    const read = () => { const v = t.read; gl.bindFramebuffer(gl.FRAMEBUFFER, v.views[0]); const q = new Float32Array(v.w * v.h * 4); gl.readPixels(0, 0, v.w, v.h, gl.RGBA, gl.FLOAT, q); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      let s = 0, a1 = 0, a2 = 0; for (let i = 0; i < q.length; i += 4) { s += q[i]; if (q[i] > 0.004) a1++; if (q[i] > 0.03) a2++; } return [s, a1, a2]; };
    const tau = 2 + (1 - params.dry) * 16, out = [], t0 = performance.now();
    for (let k = 0; k <= 16; k++) {
      const [s, a1, a2] = read(); out.push([+((performance.now() - t0) / 1000).toFixed(2), +s.toFixed(1), a1, a2]);
      await new Promise(r => setTimeout(r, 500));
    }
    return { float: e.floatWet, tau, out };
  })()`);
  console.log(c.name, 'float water', r.float, 'tau', r.tau);
  const s0 = r.out[0][1];
  for (const [t, s, a1, a2] of r.out) console.log('  ', String(t).padStart(5), 's  water', (s / s0).toFixed(3), ' intended', Math.exp(-t / r.tau).toFixed(3), '  wet texels', a1, a2);
}
await page.close();

// Does this browser/GPU round values written to a half-float (RGBA16F) render target to nearest, or toward zero?
//   node tools/halffloat_probe.mjs
// Writes chosen values with a shader into an RGBA16F target, copies that texture (NEAREST) into an RGBA32F target
// with a second shader, and reads the 32-bit target back, so the readback itself does no conversion. Then the same
// for 1000 repeated "add a small amount" passes (what a simulation step does), against the exact sum.
import { open } from './headless.mjs';
const page = await open({ log: false });
const r = await page.eval(`(() => {
  const c = document.createElement('canvas'); c.width = c.height = 4;
  const gl = c.getContext('webgl2'); if (!gl.getExtension('EXT_color_buffer_float')) return 'no EXT_color_buffer_float';
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); return o; };
  const VS = '#version 300 es\\nvoid main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0,0,1); }';
  const prog = fs => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); return p; };
  const tgt = (ifmt) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, ifmt, 1, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; };
  const set = prog('#version 300 es\\nprecision highp float; uniform vec4 v; out vec4 o; void main(){ o = v; }');
  const add = prog('#version 300 es\\nprecision highp float; uniform sampler2D s; uniform vec4 v; out vec4 o; void main(){ o = texelFetch(s, ivec2(0), 0) + v; }');
  const cpy = prog('#version 300 es\\nprecision highp float; uniform sampler2D s; out vec4 o; void main(){ o = texelFetch(s, ivec2(0), 0); }');
  gl.viewport(0, 0, 1, 1);
  const H = [tgt(gl.RGBA16F), tgt(gl.RGBA16F)], F = tgt(gl.RGBA32F);
  const read = (h) => { gl.useProgram(cpy); gl.bindFramebuffer(gl.FRAMEBUFFER, F.f); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, h.t); gl.uniform1i(gl.getUniformLocation(cpy, 's'), 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const px = new Float32Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px); return [...px]; };
  const write = (h, v) => { gl.useProgram(set); gl.bindFramebuffer(gl.FRAMEBUFFER, h.f); gl.uniform4fv(gl.getUniformLocation(set, 'v'), v); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  // half-float step at 8..16 is 1/128 = 0.0078125
  const single = [[10.002, 10.006, 10.0075, -10.006], [0.30004, 0.30018, 1.0009, 1.0019]].map(v => { write(H[0], v); return { wrote: v, read: read(H[0]).map(x => +x.toFixed(6)) }; });
  // 1000 passes, each adding 0.001 (a quarter of the step at 2..4 is 0.00195/2...), starting at 3.0
  write(H[0], [3, 3, 3, 3]); let a = 0;
  for (let i = 0; i < 1000; i++) { gl.useProgram(add); gl.bindFramebuffer(gl.FRAMEBUFFER, H[1 - a].f); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, H[a].t);
    gl.uniform1i(gl.getUniformLocation(add, 's'), 0); gl.uniform4fv(gl.getUniformLocation(add, 'v'), [0.001, 0.0012, -0.001, 0.0015]); gl.drawArrays(gl.TRIANGLES, 0, 3); a = 1 - a; }
  return { renderer, userAgent: navigator.userAgent, single, repeated: { start: 3, added_per_pass: [0.001, 0.0012, -0.001, 0.0015], exact: [4, 4.2, 2, 4.5], read: read(H[a]).map(x => +x.toFixed(5)) } };
})()`);
console.log(JSON.stringify(r, null, 1));
await page.close();

// Ink wash: "Pen-and-ink with living water" by Jonathan Whitaker (inkwash, MIT; see LICENSE in
// vendor/inkwash). This file is that app's engine, sliced unchanged out of its index.html by
// tools/build_inkwash.py (parameters, shaders, targets, splats, stroke engine, step, render) and
// wrapped in a factory so the bench can drive it by script instead of the page's own pointer,
// window-resize and UI code (left out). Generated: do not hand-edit; edit the build script.
export function createInkwash(canvas, { demo = false } = {}) {
const DEMO = demo;
const gl = canvas.getContext('webgl2', { alpha:false, depth:false, stencil:false,
                                         antialias:false, preserveDrawingBuffer:true });
if (!gl) throw new Error('webgl2 unavailable');
gl.getExtension('EXT_color_buffer_float');
gl.disable(gl.BLEND);
// pointer state the stroke engine reads (the bench writes it)
const ptr = { down: false, tx: 0.5, ty: 0.5, bx: 0.5, by: 0.5, speed: 0, simP: 0.35,
  force: 0, hasForce: false, forceT: 0, cx: 0, cy: 0, inWindow: false, barrel: false, type: 'pen' };
let pencilSeen = false, uiMode = 'pen', inkWhite = false, demoMode = null;
let brushNow = { x: 0, y: 0, r: 0 };
let fixTimer = 0;
function fixDrawing(){ fixTimer = 1.2; }
function activeMode(){ return demoMode || uiMode; }
function pressureNow(){
  if (ptr.hasForce && performance.now() - ptr.forceT < 3000) return ptr.force;
  return ptr.simP;
}
/* ---------------- parameters ---------------- */

const P = { SIZE: 0.5, FLOW: 0.6, BLEED: 0.5, DRY: 0.45, COLOR: 0.5, BINK: 0.0 };

const SIM_BASE = DEMO ? 192 : 256;       // velocity / pressure grid
// pigment + wetness grid: match the screen, never exceed it (portrait phones included)
const DYE_BASE = DEMO ? 1024 : Math.min(2048, Math.min(canvas.width, canvas.height));
const PRESSURE_ITER = 22;

const INK_ABS = [1.00, 0.97, 0.88];      // near-black ink, faintly cool

/* ---------------- gl plumbing ---------------- */

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.,1.); }`;

function compile(type, src){
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
  return s;
}
const quadVS = compile(gl.VERTEX_SHADER, VERT);
function program(fsSrc){
  const p = gl.createProgram();
  gl.attachShader(p, quadVS);
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++){ const inf = gl.getActiveUniform(p, i); u[inf.name] = gl.getUniformLocation(p, inf.name); }
  return { p, u, bind(){ gl.useProgram(p); } };
}

const vao = gl.createVertexArray();
gl.bindVertexArray(vao);
const vbo = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

function blit(target){
  if (target == null){
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  } else {
    gl.viewport(0, 0, target.w, target.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function createFBO(w, h, internal, format, type, filter){
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return { tex, fbo, w, h, texel: [1/w, 1/h],
           attach(unit){ gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.tex); return unit; } };
}
function createDouble(w, h, internal, format, type, filter){
  let a = createFBO(w, h, internal, format, type, filter);
  let b = createFBO(w, h, internal, format, type, filter);
  return { w, h, texel: [1/w, 1/h],
           get read(){ return a; }, get write(){ return b; },
           swap(){ const t = a; a = b; b = t; } };
}

function getRes(base){
  const ar = canvas.width / canvas.height;
  return ar > 1 ? { w: Math.round(base * ar), h: base }
                : { w: base, h: Math.round(base / ar) };
}

/* ---------------- shaders ---------------- */

const copyFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform float uValue;
void main(){ o = texture(uTex, vUv) * uValue; }`;

// drawn with additive (or MAX) blending straight into the live texture
const splatFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform float uAspect; uniform vec2 uPoint;
uniform vec4 uColor; uniform float uRadius;
void main(){
  vec2 p = vUv - uPoint; p.x *= uAspect;
  o = uColor * exp(-dot(p,p) / uRadius);
}`;

// velocity: self-advect, damp, and confine to wet paper
const advectVelFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity, uWet;
uniform vec2 uTexel;
uniform float uDt, uDissipation;
void main(){
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uTexel;
  vec2 vel = texture(uVelocity, coord).xy * uDissipation;
  float w = texture(uWet, vUv).x;
  float mask = smoothstep(0.005, 0.2, w);
  o = vec4(vel * mask, 0., 1.);
}`;

// water: carried by the flow, creeps outward, evaporates
const advectWetFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity, uWet;
uniform vec2 uTexel, uSrcTexel;
uniform float uDt, uDecay, uSpread;
void main(){
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uTexel * 0.6;
  float w = texture(uWet, coord).x;
  vec2 b = uSrcTexel * 1.6;
  float n = (texture(uWet, coord + vec2(b.x, 0.)).x + texture(uWet, coord - vec2(b.x, 0.)).x
           + texture(uWet, coord + vec2(0., b.y)).x + texture(uWet, coord - vec2(0., b.y)).x) * 0.25;
  w = mix(w, n, uSpread);
  o = vec4(w * uDecay, 0., 0., 1.);
}`;

// pigment: mobile only where wet; chromatic bleed pulls blue/violet halos out of the ink
const advectInkFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity, uSource, uWet;
uniform vec2 uTexel, uSrcTexel;
uniform float uDt, uBleed, uAspect;
uniform vec3 uChroma;
uniform vec3 uBrush;     // x, y, radius (radius <= 0 -> inactive)
void main(){
  float w = texture(uWet, vUv).x;
  float mob = smoothstep(0.02, 0.45, w);
  vec4 cur = texture(uSource, vUv);
  if (mob < 0.002){ o = cur; return; }
  vec2 vel = texture(uVelocity, vUv).xy;
  vec2 coord = vUv - uDt * vel * uTexel * mob;
  vec4 adv = texture(uSource, coord);
  float brush = 0.;
  if (uBrush.z > 0.){
    vec2 d = vUv - uBrush.xy; d.x *= uAspect;
    brush = exp(-dot(d,d) / (uBrush.z * uBrush.z));
  }
  vec2 b = uSrcTexel * 1.6;
  vec4 n = (texture(uSource, coord + vec2(b.x, 0.)) + texture(uSource, coord - vec2(b.x, 0.))
          + texture(uSource, coord + vec2(0., b.y)) + texture(uSource, coord - vec2(0., b.y))) * 0.25;
  vec4 bleedAmt = clamp(uBleed * (0.25 + 1.3 * brush) * mob * vec4(uChroma, 1.05), 0., 0.92);
  vec4 mixed = mix(adv, n, bleedAmt);
  o = mix(cur, mixed, mob);
}`;

const divergenceFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity; uniform vec2 uTexel;
void main(){
  float L = texture(uVelocity, vUv - vec2(uTexel.x, 0.)).x;
  float R = texture(uVelocity, vUv + vec2(uTexel.x, 0.)).x;
  float B = texture(uVelocity, vUv - vec2(0., uTexel.y)).y;
  float T = texture(uVelocity, vUv + vec2(0., uTexel.y)).y;
  o = vec4(0.5 * (R - L + T - B), 0., 0., 1.);
}`;

const pressureFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uPressure, uDivergence; uniform vec2 uTexel;
void main(){
  float L = texture(uPressure, vUv - vec2(uTexel.x, 0.)).x;
  float R = texture(uPressure, vUv + vec2(uTexel.x, 0.)).x;
  float B = texture(uPressure, vUv - vec2(0., uTexel.y)).x;
  float T = texture(uPressure, vUv + vec2(0., uTexel.y)).x;
  float div = texture(uDivergence, vUv).x;
  o = vec4((L + R + B + T - div) * 0.25, 0., 0., 1.);
}`;

const gradSubFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uPressure, uVelocity; uniform vec2 uTexel;
void main(){
  float L = texture(uPressure, vUv - vec2(uTexel.x, 0.)).x;
  float R = texture(uPressure, vUv + vec2(uTexel.x, 0.)).x;
  float B = texture(uPressure, vUv - vec2(0., uTexel.y)).x;
  float T = texture(uPressure, vUv + vec2(0., uTexel.y)).x;
  vec2 vel = texture(uVelocity, vUv).xy - 0.5 * vec2(R - L, T - B);
  o = vec4(vel, 0., 1.);
}`;

const curlFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity; uniform vec2 uTexel;
void main(){
  float L = texture(uVelocity, vUv - vec2(uTexel.x, 0.)).y;
  float R = texture(uVelocity, vUv + vec2(uTexel.x, 0.)).y;
  float B = texture(uVelocity, vUv - vec2(0., uTexel.y)).x;
  float T = texture(uVelocity, vUv + vec2(0., uTexel.y)).x;
  o = vec4(0.5 * ((R - L) - (T - B)), 0., 0., 1.);
}`;

const vorticityFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity, uCurl;
uniform vec2 uTexel; uniform float uCurlAmt, uDt;
void main(){
  float L = texture(uCurl, vUv - vec2(uTexel.x, 0.)).x;
  float R = texture(uCurl, vUv + vec2(uTexel.x, 0.)).x;
  float B = texture(uCurl, vUv - vec2(0., uTexel.y)).x;
  float T = texture(uCurl, vUv + vec2(0., uTexel.y)).x;
  float C = texture(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 1e-4;
  force *= uCurlAmt * C * vec2(1., -1.);
  vec2 vel = texture(uVelocity, vUv).xy + force * uDt;
  o = vec4(clamp(vel, -1000., 1000.), 0., 1.);
}`;

// pigment exchange between the mobile ink and the fixed (dried) layer:
// fixing settles mobile ink down; water (and scrubbing) slowly lifts fixed ink back up
const exchangeFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uFixed, uInk, uWet;
uniform float uSettle, uDt, uAspect, uMode;
uniform vec3 uBrush;
void main(){
  vec4 F = texture(uFixed, vUv);
  vec4 M = texture(uInk, vUv);
  float w = clamp(texture(uWet, vUv).x, 0., 1.);
  float brush = 0.;
  if (uBrush.z > 0.){
    vec2 d = vUv - uBrush.xy; d.x *= uAspect;
    brush = exp(-dot(d,d) / (uBrush.z * uBrush.z));
  }
  // re-wetting lift disabled: it haloed fresh strokes drawn over fixed work and
  // desaturated multi-layer paintings. Restore the line below to bring it back.
  // float lift = clamp(w * (0.04 + 0.35 * brush) * uDt, 0., 0.25);
  float lift = 0.0;
  if (uMode < 0.5){
    vec3 fd = F.rgb * (1.0 - lift) + M.rgb * uSettle;
    float fw = F.a * (1.0 - lift) + M.a * uSettle;
    if (uSettle > 0.0){
      // baking: white bleaches the ink beneath it and becomes part of the paper,
      // so fresh ink can be drawn over it afterwards
      float c = (1.0 - exp(-2.2 * fw)) * uSettle;
      vec3 T = exp(-fd);
      fd = -log(clamp(T * (1.0 - c) + c, 1e-4, 1.0));
      fw *= 1.0 - uSettle;
    }
    o = vec4(fd, fw);
  } else {
    o = M * (1.0 - uSettle) + F * lift;
  }
}`;

const displayFS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uInk, uFixed, uWet;
uniform vec2 uTexel, uRes;
uniform float uInkStrength, uEdge, uGrain, uWhiteTint;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  float a = hash(i), b = hash(i + vec2(1., 0.)), c = hash(i + vec2(0., 1.)), d = hash(i + vec2(1., 1.));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){ float v = 0., a = 0.5; for (int i = 0; i < 4; i++){ v += a * vnoise(p); p *= 2.07; a *= 0.5; } return v; }
vec4 pig(vec2 uv){ return texture(uInk, uv) + texture(uFixed, uv); }
void main(){
  vec4 pw = pig(vUv);
  vec3 p = pw.rgb;
  float c = dot(p, vec3(1.));
  float l = dot(pig(vUv - vec2(uTexel.x, 0.)).rgb, vec3(1.));
  float r = dot(pig(vUv + vec2(uTexel.x, 0.)).rgb, vec3(1.));
  float b = dot(pig(vUv - vec2(0., uTexel.y)).rgb, vec3(1.));
  float t = dot(pig(vUv + vec2(0., uTexel.y)).rgb, vec3(1.));
  float edge = length(vec2(r - l, t - b));
  vec2 px = vUv * uRes;
  float fiber = fbm(px * 0.055);
  float tooth = vnoise(px * 0.42);
  float grain = fbm(px * 0.12 + 31.7);
  vec3 paper = vec3(0.962, 0.954, 0.930);
  paper -= (fiber - 0.5) * 0.05;
  paper -= (tooth - 0.5) * 0.022;
  vec3 absb = p * uInkStrength;
  absb *= 1.0 + (grain - 0.5) * uGrain * clamp(c * 2.0, 0., 1.);
  absb *= 1.0 + edge * uEdge;
  vec3 col = paper * exp(-absb);
  // white gouache layer sits on top of everything below it
  float cov = 1.0 - exp(-pw.a * 2.2);
  cov = clamp(cov * (1.0 - (grain - 0.5) * 0.35), 0., 1.);
  vec3 wcol = mix(vec3(0.985, 0.982, 0.972), vec3(0.945, 0.955, 1.0), uWhiteTint);
  col = mix(col, wcol, cov);
  // wet paper darkens, slightly cool
  float wraw = texture(uWet, vUv).x;
  float ws = smoothstep(0.02, 0.6, wraw);
  col *= vec3(1.0) - ws * vec3(0.16, 0.15, 0.11);
  vec2 q = vUv - 0.5;
  col *= 1.0 - dot(q, q) * 0.16;
  o = vec4(col, 1.0);
}`;

const progCopy = program(copyFS);
const progSplat = program(splatFS);
const progAdvVel = program(advectVelFS);
const progAdvWet = program(advectWetFS);
const progAdvInk = program(advectInkFS);
const progExch = program(exchangeFS);
const progDiv = program(divergenceFS);
const progPressure = program(pressureFS);
const progGradSub = program(gradSubFS);
const progCurl = program(curlFS);
const progVort = program(vorticityFS);
const progDisplay = program(displayFS);

/* ---------------- targets ---------------- */

const HF = gl.HALF_FLOAT;
let velocity, divergence, curl, pressure, ink, fixed, wet;

function initTargets(){
  const sim = getRes(SIM_BASE), dye = getRes(DYE_BASE);
  velocity  = createDouble(sim.w, sim.h, gl.RG16F, gl.RG, HF, gl.LINEAR);
  divergence= createFBO(sim.w, sim.h, gl.R16F, gl.RED, HF, gl.NEAREST);
  curl      = createFBO(sim.w, sim.h, gl.R16F, gl.RED, HF, gl.NEAREST);
  pressure  = createDouble(sim.w, sim.h, gl.R16F, gl.RED, HF, gl.NEAREST);
  ink       = createDouble(dye.w, dye.h, gl.RGBA16F, gl.RGBA, HF, gl.LINEAR);
  fixed     = createDouble(dye.w, dye.h, gl.RGBA16F, gl.RGBA, HF, gl.LINEAR);
  wet       = createDouble(dye.w, dye.h, gl.R16F, gl.RED, HF, gl.LINEAR);
}
initTargets();

function copyInto(srcTex, dst){
  progCopy.bind();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex);
  gl.uniform1i(progCopy.u.uTex, 0);
  gl.uniform1f(progCopy.u.uValue, 1.0);
  blit(dst);
}

function clearAll(){
  for (const d of [velocity, pressure, ink, fixed, wet]){
    for (const f of [d.read, d.write]){
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }
}

/* ---------------- splats (blended, scissored) ---------------- */

function splat(target, x, y, r, c, useMax){
  const f = target.read;
  gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
  gl.viewport(0, 0, f.w, f.h);
  const ex = Math.ceil(r * 4.5 * f.h) + 2;
  const cx = Math.round(x * f.w), cy = Math.round(y * f.h);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(Math.max(cx - ex, 0), Math.max(cy - ex, 0), ex * 2, ex * 2);
  gl.enable(gl.BLEND);
  if (useMax) gl.blendEquation(gl.MAX);
  else { gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); }
  progSplat.bind();
  gl.uniform1f(progSplat.u.uAspect, canvas.width / canvas.height);
  gl.uniform2f(progSplat.u.uPoint, x, y);
  gl.uniform4f(progSplat.u.uColor, c[0], c[1], c[2], c[3]);
  gl.uniform1f(progSplat.u.uRadius, r * r);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.blendEquation(gl.FUNC_ADD);
  gl.disable(gl.BLEND);
  gl.disable(gl.SCISSOR_TEST);
}

/* ---------------- stroke engine ---------------- */

function sizeMult(){ return Math.pow(3, (P.SIZE - 0.5) * 2); }   // 1/3x .. 3x
function penRadius(pr, speed){
  return (0.0016 + 0.0042 * pr) * Math.min(Math.max(1.12 - speed * 0.3, 0.55), 1.12) * sizeMult();
}
function brushRadius(pr, speed){
  return (0.014 + 0.060 * pr) * (1 + Math.min(speed, 2.5) * 0.28) * sizeMult();
}
let inkAbs = INK_ABS.slice();
function inkColor(dens){
  return inkWhite ? [0, 0, 0, dens]
                  : [inkAbs[0]*dens, inkAbs[1]*dens, inkAbs[2]*dens, 0];
}

function updateBrush(dt){
  brushNow.r = 0;
  const k = 1 - Math.exp(-dt * 14);
  const px = ptr.bx, py = ptr.by;
  ptr.bx += (ptr.tx - ptr.bx) * k;
  ptr.by += (ptr.ty - ptr.by) * k;
  const dx = ptr.bx - px, dy = ptr.by - py;
  const dist = Math.hypot(dx, dy);
  const inst = dist / Math.max(dt, 1e-4);
  ptr.speed += (inst - ptr.speed) * (1 - Math.exp(-dt * 10));

  const targetP = Math.min(Math.max(1.18 - ptr.speed * 0.95, 0.12), 1.0);
  ptr.simP += (targetP - ptr.simP) * (1 - Math.exp(-dt * 6));

  if (!ptr.down) return;

  const pr = pressureNow();
  const speed = ptr.speed;
  const mode = activeMode();

  if (mode === 'pen'){
    const radius = penRadius(pr, speed);
    const dens = (0.55 + 1.05 * pr) * Math.min(Math.max(1.25 - speed * 0.45, 0.6), 1.25);
    if (dist < radius * 0.4){
      // ink pools while the pen rests
      splat(ink, ptr.bx, ptr.by, radius * 1.15, inkColor(dens * dt * 4), false);
      splat(wet, ptr.bx, ptr.by, radius * 2.8, [0.16, 0, 0, 0], true);
      return;
    }
    const spacing = radius * 0.6;
    const steps = Math.min(Math.ceil(dist / spacing), 60);
    for (let i = 1; i <= steps; i++){
      const t = i / steps;
      const x = px + dx * t, y = py + dy * t;
      splat(ink, x, y, radius, inkColor(dens), false);
      if (i % 2 === 0 || steps === 1)
        splat(wet, x, y, radius * 2.8, [0.16, 0, 0, 0], true);    // fresh ink is faintly wet
    }
  } else {
    const radius = brushRadius(pr, speed);
    brushNow.x = ptr.bx; brushNow.y = ptr.by; brushNow.r = radius;
    const wAmp = 0.5 + 0.5 * pr;
    const force = 15 + P.FLOW * 95;
    const vmax = 240;
    let vx = (dx / Math.max(dt, 1e-4)) * force;
    let vy = (dy / Math.max(dt, 1e-4)) * force;
    const vm = Math.hypot(vx, vy);
    if (vm > vmax){ vx *= vmax / vm; vy *= vmax / vm; }
    const bdens = P.BINK * 0.10 * (0.4 + 0.6 * pr);

    if (dist < radius * 0.25){
      splat(wet, ptr.bx, ptr.by, radius, [wAmp, 0, 0, 0], true);
      // gentle stir while the brush dwells
      const a = Math.random() * Math.PI * 2, jm = (6 + 26 * P.FLOW) * pr;
      splat(velocity, ptr.bx, ptr.by, radius * 0.9, [Math.cos(a) * jm, Math.sin(a) * jm, 0, 0], false);
      if (bdens > 0)
        splat(ink, ptr.bx, ptr.by, radius * 0.8, inkColor(bdens * dt * 5), false);
      return;
    }
    const spacing = radius * 0.7;
    const steps = Math.min(Math.ceil(dist / spacing), 12);
    for (let i = 1; i <= steps; i++){
      const t = i / steps;
      const x = px + dx * t, y = py + dy * t;
      splat(wet, x, y, radius, [wAmp, 0, 0, 0], true);
      splat(velocity, x, y, radius * 1.15, [vx, vy, 0, 0], false);
      if (bdens > 0)
        splat(ink, x, y, radius * 0.8, inkColor(bdens), false);
    }
  }
}

/* ---------------- simulation step ---------------- */

function step(dt){
  const fixing = fixTimer > 0;
  if (fixing) fixTimer -= dt;

  // velocity: advect + damp, confined to wet paper (frozen hard while fixing)
  progAdvVel.bind();
  gl.uniform1i(progAdvVel.u.uVelocity, velocity.read.attach(0));
  gl.uniform1i(progAdvVel.u.uWet, wet.read.attach(1));
  gl.uniform2f(progAdvVel.u.uTexel, velocity.texel[0], velocity.texel[1]);
  gl.uniform1f(progAdvVel.u.uDt, dt);
  gl.uniform1f(progAdvVel.u.uDissipation,
               Math.exp(-dt * (3.0 - P.FLOW * 2.4)) * (fixing ? Math.exp(-dt * 7) : 1));
  blit(velocity.write); velocity.swap();

  progCurl.bind();
  gl.uniform1i(progCurl.u.uVelocity, velocity.read.attach(0));
  gl.uniform2f(progCurl.u.uTexel, velocity.texel[0], velocity.texel[1]);
  blit(curl);

  progVort.bind();
  gl.uniform1i(progVort.u.uVelocity, velocity.read.attach(0));
  gl.uniform1i(progVort.u.uCurl, curl.attach(1));
  gl.uniform2f(progVort.u.uTexel, velocity.texel[0], velocity.texel[1]);
  gl.uniform1f(progVort.u.uCurlAmt, 4 + P.FLOW * 22);
  gl.uniform1f(progVort.u.uDt, dt);
  blit(velocity.write); velocity.swap();

  progDiv.bind();
  gl.uniform1i(progDiv.u.uVelocity, velocity.read.attach(0));
  gl.uniform2f(progDiv.u.uTexel, velocity.texel[0], velocity.texel[1]);
  blit(divergence);

  progCopy.bind();
  gl.uniform1i(progCopy.u.uTex, pressure.read.attach(0));
  gl.uniform1f(progCopy.u.uValue, 0.8);
  blit(pressure.write); pressure.swap();

  progPressure.bind();
  gl.uniform1i(progPressure.u.uDivergence, divergence.attach(1));
  gl.uniform2f(progPressure.u.uTexel, velocity.texel[0], velocity.texel[1]);
  for (let i = 0; i < PRESSURE_ITER; i++){
    gl.uniform1i(progPressure.u.uPressure, pressure.read.attach(0));
    blit(pressure.write); pressure.swap();
  }

  progGradSub.bind();
  gl.uniform1i(progGradSub.u.uPressure, pressure.read.attach(0));
  gl.uniform1i(progGradSub.u.uVelocity, velocity.read.attach(1));
  gl.uniform2f(progGradSub.u.uTexel, velocity.texel[0], velocity.texel[1]);
  blit(velocity.write); velocity.swap();

  // water dries; DRY slider sets the timescale (flash-dries while fixing)
  const dryTau = fixing ? 0.25 : 2 + (1 - P.DRY) * 16;
  progAdvWet.bind();
  gl.uniform1i(progAdvWet.u.uVelocity, velocity.read.attach(0));
  gl.uniform1i(progAdvWet.u.uWet, wet.read.attach(1));
  gl.uniform2f(progAdvWet.u.uTexel, velocity.texel[0], velocity.texel[1]);
  gl.uniform2f(progAdvWet.u.uSrcTexel, wet.texel[0], wet.texel[1]);
  gl.uniform1f(progAdvWet.u.uDt, dt);
  gl.uniform1f(progAdvWet.u.uDecay, Math.exp(-dt / dryTau));
  gl.uniform1f(progAdvWet.u.uSpread, 0.12);
  blit(wet.write); wet.swap();

  // pigment: flows and bleeds only where wet
  const C = P.COLOR;
  progAdvInk.bind();
  gl.uniform1i(progAdvInk.u.uVelocity, velocity.read.attach(0));
  gl.uniform1i(progAdvInk.u.uSource, ink.read.attach(1));
  gl.uniform1i(progAdvInk.u.uWet, wet.read.attach(2));
  gl.uniform2f(progAdvInk.u.uTexel, velocity.texel[0], velocity.texel[1]);
  gl.uniform2f(progAdvInk.u.uSrcTexel, ink.texel[0], ink.texel[1]);
  gl.uniform1f(progAdvInk.u.uDt, dt);
  gl.uniform1f(progAdvInk.u.uBleed, P.BLEED);
  gl.uniform1f(progAdvInk.u.uAspect, canvas.width / canvas.height);
  gl.uniform3f(progAdvInk.u.uChroma, 1.0 + 0.85 * C, 1.0 + 0.15 * C, Math.max(0.25, 1.0 - 0.65 * C));
  gl.uniform3f(progAdvInk.u.uBrush, brushNow.x, brushNow.y, brushNow.r);
  blit(ink.write); ink.swap();

  // exchange with the fixed layer: settle down while fixing, lift up under water/scrubbing
  const settle = fixing ? 1 - Math.exp(-dt * 5) : 0;
  progExch.bind();
  gl.uniform1i(progExch.u.uFixed, fixed.read.attach(0));
  gl.uniform1i(progExch.u.uInk, ink.read.attach(1));
  gl.uniform1i(progExch.u.uWet, wet.read.attach(2));
  gl.uniform1f(progExch.u.uSettle, settle);
  gl.uniform1f(progExch.u.uDt, dt);
  gl.uniform1f(progExch.u.uAspect, canvas.width / canvas.height);
  gl.uniform3f(progExch.u.uBrush, brushNow.x, brushNow.y, brushNow.r);
  gl.uniform1f(progExch.u.uMode, 0);
  blit(fixed.write);
  gl.uniform1f(progExch.u.uMode, 1);
  blit(ink.write);
  fixed.swap(); ink.swap();
}

function render(){
  progDisplay.bind();
  gl.uniform1i(progDisplay.u.uInk, ink.read.attach(0));
  gl.uniform1i(progDisplay.u.uWet, wet.read.attach(1));
  gl.uniform1i(progDisplay.u.uFixed, fixed.read.attach(2));
  gl.uniform2f(progDisplay.u.uTexel, ink.texel[0], ink.texel[1]);
  gl.uniform2f(progDisplay.u.uRes, canvas.width, canvas.height);
  gl.uniform1f(progDisplay.u.uInkStrength, 1.9);
  gl.uniform1f(progDisplay.u.uEdge, 1.35);
  gl.uniform1f(progDisplay.u.uGrain, 0.55);
  gl.uniform1f(progDisplay.u.uWhiteTint, P.COLOR * 0.35);
  blit(null);
}


return {
  gl, P, ptr,
  setMode(m){ uiMode = m; },
  setWhite(v){ inkWhite = v; },
  setInk(abs){ inkAbs = abs.slice(); },
  setForce(p){ ptr.force = p; ptr.hasForce = true; ptr.forceT = performance.now(); },
  fix: fixDrawing,
  get fixing(){ return fixTimer > 0; },
  updateBrush, step, render, clearAll,
  // largest wetness left on the sheet, read back coarsely (for "has it dried?")
  wetMax(){
    const w = wet.read.w, h = wet.read.h, sx = Math.max(1, Math.floor(w / 64)), sy = Math.max(1, Math.floor(h / 64));
    gl.bindFramebuffer(gl.FRAMEBUFFER, wet.read.fbo);
    const px = new Float32Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, px);
    let m = 0;
    for (let y = 0; y < h; y += sy) for (let x = 0; x < w; x += sx) m = Math.max(m, px[(y * w + x) * 4]);
    return m;
  },
};
}

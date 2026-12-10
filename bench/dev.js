// Console helpers for checking media by hand: await import('/bench/dev.js') then
//   await dev.run('pencil')        pick a medium and run all five test strokes; returns receipts in short
//   dev.loupe(x, y, w, h, k)       overlay a pixel-exact enlargement of part of the sheet (dev.loupe() off)

const sl = ms => new Promise(r => setTimeout(r, ms));

export async function run(id, maxMs = 40000) {
  while (!window.bench || !document.querySelector(`#mediaList button[data-id="${id}"]`)) await sl(100);
  while (bench.busy) await sl(100);
  document.querySelector(`#mediaList button[data-id="${id}"]`).click();
  await sl(50);
  while (!bench.inst || bench.medium.id !== id || bench.busy) await sl(100);
  const n0 = bench.receipts.length, t0 = performance.now();
  [...document.querySelectorAll('button')].find(b => b.textContent === 'all five').click();
  while (bench.receipts.length < n0 + 5 && performance.now() - t0 < maxMs) await sl(250);
  return {
    id, secs: +((performance.now() - t0) / 1000).toFixed(1),
    rows: bench.receipts.slice(n0).map(r => `${r.asked.colors.join('+')} | cov ${r.did.coverage} | spill ${r.did.spill} | dL ${r.did.mean_dL} | ${r.did.laid_color} | ${r.settle.atRest ? r.settle.ms + 'ms' : 'wet'} ${r.settle.dried || ''}`),
  };
}

export function loupe(x, y, w = 400, h = 250, k = 4) {
  document.getElementById('__loupe')?.remove();
  if (x == null) return 'off';
  const snap = bench.inst.snapshot();
  const c = document.createElement('canvas'); c.id = '__loupe'; c.width = w * k; c.height = h * k;
  Object.assign(c.style, { position: 'fixed', left: 0, top: 0, width: '100vw', height: `calc(100vw * ${h / w})`, zIndex: 99, imageRendering: 'pixelated', background: '#fff' });
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(snap, x, y, w, h, 0, 0, w * k, h * k);
  c.onclick = () => c.remove();
  document.body.appendChild(c);
  return 'loupe on (click it to close)';
}

// Draw with a learned hand into the open medium: await dev.learn('Ingres', { press: 1.4, max: 1200 })
// colour: await dev.learn('Degas', { pic: 'Degas, Woman with a Towel', ink: 'picture', lay: 'on' })
export async function learn(handStart, { press, max, size, restraint, pic, ink, lay, cell, layp, pal, chroma, sync, cal, seed, maxMs = 40000 } = {}) {
  while (!window.bench || !bench.inst || bench.busy || !document.querySelector('#lHand option')) await sl(100);
  // a field left out goes back to the page's default (it used to keep the previous call's value, so in a run of jobs
  // one job's size or look interval carried into the next job that left it out)
  // (not the stroke budget, ink and lay-in, which the page itself sets for each medium and picture)
  const set = (id, v) => { const el = document.getElementById(id);
    if (v == null) { if (['lMax', 'lInk', 'lLay'].includes(id)) return; v = el.tagName === 'SELECT' ? ([...el.options].find(o => o.defaultSelected) || el.options[0]).value : el.defaultValue; }
    el.value = v; el.oninput?.(); el.onchange?.(); };
  const hs = document.getElementById('lHand');
  hs.value = [...hs.options].find(o => o.text.startsWith(handStart)).value; hs.onchange();
  if (pic) { const ps = document.getElementById('lPic'); ps.value = [...ps.options].find(o => o.text.startsWith(pic)).value; ps.onchange(); }
  set('lPress', press); set('lMax', max); set('lSize', size); set('lRestraint', restraint);
  set('lInk', ink); set('lLay', lay); set('lCell', cell); set('lLayP', layp);
  set('lPal', pal); set('lChroma', chroma); set('lSync', sync); set('lCal', cal);
  bench.seed = seed ?? undefined;
  document.getElementById('lDraw').click();
  await sl(300);
  const t0 = performance.now();
  while (bench.busy && performance.now() - t0 < maxMs) await sl(400);
  const r = bench.receipts.at(-1);
  return { busy: bench.busy, status: document.getElementById('lStatus').textContent, did: r?.did, settle: r?.settle, learned: r?.learned, params: r?.params };
}

// Post the sheet as a PNG to a local receiver (for checking renders when the page can't be seen):
// await dev.shot('name.png', [x, y, w, h], 'http://127.0.0.1:7869/')
export async function shot(name, crop, to = 'http://127.0.0.1:7869/') {
  const s = bench.inst.snapshot();
  let c = s;
  if (crop) {
    c = document.createElement('canvas'); c.width = crop[2]; c.height = crop[3];
    c.getContext('2d').drawImage(s, crop[0], crop[1], crop[2], crop[3], 0, 0, crop[2], crop[3]);
  }
  const b = await new Promise(r => c.toBlob(r, 'image/png'));
  return (await fetch(to + name, { method: 'POST', body: b })).status;
}

// Post the colour hand's own picture of its last drawing (bench.preview) as a PNG
export async function shotPreview(name, to = 'http://127.0.0.1:7869/') {
  const p = bench.preview; if (!p) return 'no preview';
  const c = document.createElement('canvas'); c.width = p.W; c.height = p.H;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.px), p.W, p.H), 0, 0);
  const b = await new Promise(r => c.toBlob(r, 'image/png'));
  return (await fetch(to + name, { method: 'POST', body: b })).status;
}

// Choose a medium and wait until it is ready: await dev.pick('watercolour')
export async function pick(id) {
  while (!window.bench || !document.querySelector(`#mediaList button[data-id="${id}"]`)) await sl(100);
  while (bench.busy) await sl(100);
  document.querySelector(`#mediaList button[data-id="${id}"]`).click();
  await sl(50);
  while (!bench.inst || bench.medium.id !== id || bench.busy) await sl(100);
  return id;
}

// The open medium's calibration (kept in localStorage): dev.cal() reads it, dev.cal(obj) puts one in,
// await dev.calibrate() runs it as the Calibrate button does
const calKey = id => `materials-bench:cal:${id}${bench.medium.calibrationVersion ? ':' + bench.medium.calibrationVersion : ''}`;
export function cal(obj) {
  const id = bench.medium.id;
  if (obj) { localStorage.setItem(calKey(id), JSON.stringify(obj)); return 'set'; }
  try { return JSON.parse(localStorage.getItem(calKey(id))); } catch { return null; }
}
export async function calibrate(maxMs = 600000) {
  document.getElementById('lCalibrate').click();
  await sl(200);
  const t0 = performance.now();
  while (bench.busy && performance.now() - t0 < maxMs) await sl(400);
  return cal();
}

// The sheet (or part of it) as a PNG data URL, for saving from a driver
export async function png(crop) {
  const s = bench.inst.snapshot();
  let c = s;
  if (crop) {
    c = document.createElement('canvas'); c.width = crop[2]; c.height = crop[3];
    c.getContext('2d').drawImage(s, crop[0], crop[1], crop[2], crop[3], 0, 0, crop[2], crop[3]);
  }
  if (c.toDataURL) return c.toDataURL('image/png');
  const b = await c.convertToBlob({ type: 'image/png' });
  return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
}

window.dev = { run, loupe, learn, shot, shotPreview, pick, cal, calibrate, png };

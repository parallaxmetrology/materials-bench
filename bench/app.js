// The bench page: pick a medium, draw or run test strokes, read receipts; the contact sheet runs
// the same strokes on every medium; the mixing tab compares the three mixers.

import { DOC, TESTS, buildTest, play, receipt, settleOrDry, clamp, sleep, hexToRgb, lab } from './core.js';
import { MEDIA, FAMILIES } from './registry.js';
import { tubes, strip, measuredHex } from './mixing.js';
import { handIndex, sampleIndex, loadHand, handInk, pictureFrom, toBench, fitTo, runHand, versusHand, sheetForHand } from './learned.js';
import { colourer, layIn, palette } from './colour.js';
import { calibrate, compensate } from './calibrate.js';
import { finishKnife } from './knife-detail.mjs';
import { createKnifeGestures } from './knife-gestures.mjs';

const $ = id => document.getElementById(id);
const W = DOC.w, H = DOC.h;
const stage = $('stage'), host = $('host'), input = $('input');
stage.style.width = W + 'px'; stage.style.height = H + 'px';
input.style.width = W + 'px'; input.style.height = H + 'px';

const TUBES = tubes();
window.bench = null;
const state = { medium: null, inst: null, params: {}, receipts: [], strokes: [], busy: false, cut: null };

// A new sheet shows its paper only after its first frame: wait for it before any "before" snapshot.
const firstPaint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 150))));

// ------------------------------------------------------------------ tabs
document.querySelectorAll('nav.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav.tabs button').forEach(x => x.classList.toggle('on', x === b));
  for (const t of ['bench', 'sheet', 'mixing']) $('tab-' + t).classList.toggle('hidden', t !== b.dataset.tab);
  if (b.dataset.tab === 'mixing') drawMixing();
});

// ------------------------------------------------------------------ media list
function listMedia() {
  const el = $('mediaList'); el.innerHTML = '';
  for (const [fam, label] of Object.entries(FAMILIES)) {
    const h = document.createElement('h3'); h.textContent = label; el.appendChild(h);
    for (const m of MEDIA.filter(m => m.family === fam)) {
      const b = document.createElement('button');
      b.textContent = m.name; b.dataset.id = m.id;
      b.onclick = () => choose(m);
      el.appendChild(b);
    }
  }
}

async function choose(m) {
  if (state.busy) return;
  state.busy = true;
  document.querySelectorAll('#mediaList button').forEach(b => b.classList.toggle('on', b.dataset.id === m.id));
  // on a narrow screen the media are a scrolling row: bring the chosen one into view
  document.querySelector(`#mediaList button[data-id="${m.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (state.inst) { state.inst.destroy(); state.inst = null; }
  host.innerHTML = '';
  fitStage();
  state.medium = m;
  state.params = Object.fromEntries(m.controls.map(c => [c.key, c.value]));
  state.strokes = [];
  $('color').value = m.defaultColor || '#2a4fa0';
  $('size').value = m.defaultSize || 16; $('sizeV').textContent = $('size').value;
  $('mName').textContent = m.name;
  $('mBlurb').textContent = m.blurb;
  $('mSrc').innerHTML = m.sources.map(s => `<li><a href="${s.url}" target="_blank" rel="noopener">${s.name}</a> · ${s.licence}</li>`).join('');
  buildControls(m);
  try {
    state.inst = await m.create(host, { w: W, h: H });
    await firstPaint();
    fitStage();
    showCal();
    // stroke budget: layering is what builds a master's parallel, line-like fields (7,000 strokes measured closer
    // to Degas's pastel marks than 2,000, in colour too), but wet media play in real time, so they get fewer
    $('lMax').value = m.needsTime ? 1200 : 6000; $('lMaxV').textContent = $('lMax').value;
    location.hash = m.id;
  } catch (e) {
    host.innerHTML = `<div style="padding:20px;color:#a33">This medium could not start here: ${e.message}</div>`;
    console.error(e);
  }
  state.busy = false;
}

function buildControls(m) {
  const box = $('controls'); box.innerHTML = '';
  for (const c of m.controls) {
    const row = document.createElement('div'); row.className = 'ctl';
    const lab = document.createElement('label'); lab.textContent = c.label; row.appendChild(lab);
    if (c.type === 'range') {
      const r = document.createElement('input'); Object.assign(r, { type: 'range', min: c.min, max: c.max, step: c.step, value: c.value });
      const v = document.createElement('span'); v.className = 'v'; v.textContent = c.value;
      r.oninput = () => { state.params[c.key] = +r.value; v.textContent = r.value; };
      row.append(r, v);
    } else if (c.type === 'select') {
      const s = document.createElement('select');
      s.innerHTML = c.options.map(o => `<option${o === c.value ? ' selected' : ''}>${o}</option>`).join('');
      s.onchange = () => { state.params[c.key] = s.value; syncTubes(); };
      row.append(s, document.createElement('span'));
    } else if (c.type === 'tube') {
      row.className = ''; row.id = 'tubeRow';
      const t = document.createElement('div'); t.className = 'tubes';
      for (const tb of TUBES) {
        const b = document.createElement('button'); b.style.background = tb.hex; b.title = tb.label;
        b.classList.toggle('on', tb.name === c.value);
        b.onclick = () => { state.params.tube = tb.name; $('color').value = tb.hex; t.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
        t.appendChild(b);
      }
      row.append(lab, t);
    }
    box.appendChild(row);
  }
  syncTubes();
}
function syncTubes() {
  const r = $('tubeRow'); if (!r) return;
  r.classList.toggle('hidden', state.params.mixer !== 'measured');
  if (state.params.mixer === 'measured') { const t = TUBES.find(t => t.name === state.params.tube); if (t) $('color').value = t.hex; }
}

// ------------------------------------------------------------------ drawing
$('size').oninput = () => { $('sizeV').textContent = $('size').value; };
let live = null;
function docPt(e) {
  // the sheet may be shown scaled (a narrow screen): map from where it is drawn back to sheet pixels
  const r = input.getBoundingClientRect();
  return { x: clamp((e.clientX - r.left) * W / r.width, 0, W - 1), y: clamp((e.clientY - r.top) * H / r.height, 0, H - 1) };
}

// Show the sheet as large as fits, never larger than itself: it stays 960 x 640 underneath (so results are
// the same on every screen) and is scaled for display only.
function fitStage() {
  const box = $('stageBox'), avail = box.parentElement.clientWidth;
  const k = Math.min(1, avail / W);
  stage.style.transform = k < 1 ? `scale(${k})` : '';
  box.style.width = `${W * k}px`; box.style.height = `${H * k}px`;
  state.inst?.refit?.();
}
window.addEventListener('resize', fitStage);
function pressure(e, speed) {
  if ($('pmode').value === 'fixed') return 0.6;
  if (e.pointerType === 'pen' && e.pressure > 0) return e.pressure;
  return clamp(1.1 - speed * 0.9, 0.15, 1);          // mouse: slower is heavier
}
input.addEventListener('pointerdown', e => {
  if (!state.inst || state.busy) return;
  input.setPointerCapture(e.pointerId);
  state.cut?.();
  const t0 = performance.now(), p0 = docPt(e);
  const before = state.inst.snapshot();
  const pt = { ...p0, p: pressure(e, 0), t: 0 };
  const stroke = { points: [pt], color: $('color').value, size: +$('size').value };
  live = { t0, stroke, before, last: pt, speed: 0 };
  state.inst.begin(pt, { color: stroke.color, size: stroke.size, params: { ...state.params } });
});
input.addEventListener('pointermove', e => {
  if (!live) return;
  const p = docPt(e), t = performance.now() - live.t0;
  const d = Math.hypot(p.x - live.last.x, p.y - live.last.y), dt = Math.max(1, t - live.last.t);
  live.speed += (d / dt - live.speed) * 0.3;
  const pt = { ...p, p: pressure(e, live.speed), t };
  live.stroke.points.push(pt); live.last = pt;
  state.inst.move(pt);
});
const lift = async () => {
  if (!live) return;
  const L = live; live = null;
  await state.inst.end();
  await finishReceipt([L.stroke], L.before, true);
};
input.addEventListener('pointerup', lift);
input.addEventListener('pointercancel', lift);

// Settle, or stop settling when the next stroke starts, then write the receipt.
async function finishReceipt(strokes, before, interruptible) {
  const inst = state.inst, m = state.medium;
  let cutNow;
  const cut = new Promise(r => { cutNow = () => r({ ms: null, atRest: false, cut: 'next stroke began' }); });
  if (interruptible) state.cut = cutNow;
  const t0 = performance.now();
  const settle = await Promise.race([interruptible ? inst.settle() : settleOrDry(inst, 3000), cut]);
  if (settle.ms == null) settle.ms = Math.round(performance.now() - t0);
  if (state.cut === cutNow) state.cut = null;
  if (inst !== state.inst) return;
  const after = inst.snapshot();
  const r = receipt({ medium: m.id, params: { ...state.params }, strokes, before, after, settle });
  state.receipts.push(r); state.strokes.push(...strokes.map(s => ({ medium: m.id, params: { ...state.params }, ...s })));
  $('receipt').textContent = JSON.stringify(r, null, 1);
  $('nReceipts').textContent = `${state.receipts.length} receipts`;
}

// ------------------------------------------------------------------ test strokes
function testButtons() {
  const box = $('testButtons');
  for (const t of TESTS) {
    const b = document.createElement('button'); b.textContent = t.name; b.title = t.note;
    b.onclick = () => runTest([t]);
    box.appendChild(b);
  }
  $('allTests').onclick = () => runTest(TESTS);
}
async function runTest(tests) {
  if (!state.inst || state.busy) return;
  state.busy = true;
  document.querySelectorAll('.bar button').forEach(b => b.disabled = true);
  try {
    for (const t of tests) {
      const strokes = buildTest(t, W, H, +$('size').value, $('color').value);
      const before = state.inst.snapshot();
      for (const s of strokes) await play(state.inst, s, { ...state.params });
      await finishReceipt(strokes, before, false);
    }
  } finally {
    state.busy = false;
    document.querySelectorAll('.bar button').forEach(b => b.disabled = false);
  }
}

$('clear').onclick = () => { state.inst?.clear(); };
const download = (name, obj, type = 'application/json') => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(obj instanceof Blob ? obj : new Blob([JSON.stringify(obj, null, 1)], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('saveReceipts').onclick = () => download(`receipts-${Date.now()}.json`, { doc: DOC, receipts: state.receipts });
$('saveStrokes').onclick = () => download(`strokes-${state.medium?.id}-${Date.now()}.json`, { doc: DOC, strokes: state.strokes });
$('savePng').onclick = () => state.inst?.snapshot().toBlob(b => download(`${state.medium.id}-${Date.now()}.png`, b));
$('loadStrokes').onchange = async e => {
  const f = e.target.files[0]; if (!f || !state.inst) return;
  const data = JSON.parse(await f.text());
  const list = (data.strokes || data).filter(s => s.points?.length);
  state.busy = true;
  try {
    const before = state.inst.snapshot();
    for (const s of list) await play(state.inst, { points: s.points, color: s.color || $('color').value, size: s.size || +$('size').value }, { ...state.params, ...(s.medium === state.medium.id ? s.params : {}) });
    state.busy = false;
    await finishReceipt(list.map(s => ({ points: s.points, color: s.color || $('color').value, size: s.size || +$('size').value })), before, false);
  } finally { state.busy = false; e.target.value = ''; }
};

// ------------------------------------------------------------------ contact sheet
$('runSheet').onclick = async () => {
  const btn = $('runSheet'); btn.disabled = true;
  const grid = $('sheetGrid'); grid.innerHTML = '';
  const sw = 480, sh = 320, k = sw / W;
  const off = $('offstage');
  const results = [];
  for (const m of MEDIA) {
    $('sheetStatus').textContent = `Painting ${m.name}…`;
    const cell = document.createElement('div'); cell.className = 'cell';
    cell.innerHTML = `<h4>${m.name} <small>${m.sources[0].licence}</small></h4><div class="note">painting…</div>`;
    grid.appendChild(cell);
    const box = document.createElement('div'); box.style.width = sw + 'px'; box.style.height = sh + 'px'; box.style.position = 'relative';
    off.appendChild(box);
    let inst;
    try {
      inst = await m.create(box, { w: sw, h: sh });
      await firstPaint();
      const params = Object.fromEntries(m.controls.map(c => [c.key, c.value]));
      const rows = [];
      for (const t of TESTS) {
        const strokes = buildTest(t, sw, sh, Math.max(1, (m.defaultSize || 16) * k), m.defaultColor || '#2a4fa0');
        const before = inst.snapshot();
        for (const s of strokes) await play(inst, s, params);
        const settle = await settleOrDry(inst, 2500);
        const r = receipt({ medium: m.id, params, strokes, before, after: inst.snapshot(), settle });
        rows.push([t.name, r]);
        results.push(r);
      }
      const snap = inst.snapshot();
      cell.innerHTML = `<h4>${m.name} <small>${m.sources[0].licence}</small></h4>`;
      cell.appendChild(snap);
      const tb = document.createElement('table');
      tb.innerHTML = '<tr><th>stroke</th><th>coverage</th><th>spill</th><th>ΔL</th><th>settle</th></tr>' +
        rows.map(([n, r]) => `<tr><td>${n}</td><td>${r.did.coverage}</td><td>${r.did.spill}</td><td>${r.did.mean_dL}</td><td>${r.settle.atRest ? r.settle.ms + ' ms' : 'still wet'}</td></tr>`).join('');
      cell.appendChild(tb);
    } catch (e) {
      cell.innerHTML = `<h4>${m.name}</h4><div class="note" style="color:#a33">did not run: ${e.message}</div>`;
      console.error(m.id, e);
    } finally {
      inst?.destroy(); box.remove();
    }
  }
  $('sheetStatus').innerHTML = `Done: ${MEDIA.length} media × ${TESTS.length} test strokes. `;
  const b = document.createElement('button'); b.textContent = 'save these receipts (JSON)';
  b.onclick = () => download(`contact-sheet-${Date.now()}.json`, { sheet: [sw, sh], scale: k, receipts: results });
  $('sheetStatus').appendChild(b);
  btn.disabled = false;
};

// ------------------------------------------------------------------ calibrate every colour medium
function calTable() {
  const rows = MEDIA.filter(m => m.usesColor).map(m => {
    const c = getCal(m.id);
    if (!c) return `<tr><td>${m.name}</td><td class="l" colspan="7">not calibrated</td></tr>`;
    const v = Object.entries(c.variant || {}).map(([k, x]) => `${k} ${x}`).join(', ') || 'as set';
    return `<tr><td>${m.name}</td><td class="l">${v}</td><td>${Math.round(100 * c.fL)}%</td><td>${Math.round(100 * c.fC)}%</td><td>${c.dE_as_is}</td><td>${c.dE_corrected}</td><td>${c.correct === false ? 'no: settings only' : 'yes'}</td><td>${c.sheet ? `<img src="${c.sheet}" alt="swatches">` : ''}</td></tr>`;
  }).join('');
  $('calTable').innerHTML = `<tr><th>medium</th><th>setting kept</th><th>one layer: lightness</th><th>chroma</th><th>ΔE as is</th><th>ΔE corrected</th><th>correction used</th><th>swatches (as asked, corrected, corrected again)</th></tr>${rows}`;
}
$('calAll').onclick = async () => {
  if (state.busy) return;
  state.busy = true; $('calAll').disabled = true;
  const host = $('offstage');
  try {
    for (const m of MEDIA.filter(m => m.usesColor)) {
      if (getCal(m.id) && !$('calRedo').checked) continue;
      const params = Object.fromEntries(m.controls.map(c => [c.key, c.value]));
      try {
        const c = await calibrate(m, host, { params, say: t => { $('calAllStatus').textContent = t; } });
        localStorage.setItem(calKey(m.id), JSON.stringify(c));
      } catch (e) { console.error(m.id, e); $('calAllStatus').textContent = `${m.name} failed: ${e.message}`; }
      calTable();
    }
    $('calAllStatus').textContent = 'Done.';
  } finally { state.busy = false; $('calAll').disabled = false; showCal(); }
};
// ------------------------------------------------------------------ mixing
const PAIRS = [
  ['Ultramarine and a chrome yellow', '#1f3a93', '#f2c500', 'UltramarineBlue', 'ChromeYellow'],
  ['Prussian blue and a chrome yellow', '#1b3a5c', '#f2c500', 'PrussianBlue', 'ChromeYellow'],
  ['Vermilion and ultramarine', '#d8402a', '#1f3a93', 'Vermillion', 'UltramarineBlue'],
  ['Ultramarine into lead white (a tint)', '#1f3a93', '#f6f4ee', 'UltramarineBlue', 'LeadWhite'],
  ['Cochineal into lead white (a tint)', '#a3184a', '#f6f4ee', 'Cochineal', 'LeadWhite'],
];
let mixingDrawn = false;
function drawMixing() {
  if (mixingDrawn) return; mixingDrawn = true;
  const box = $('mixPairs');
  const has = n => TUBES.some(t => t.name === n);
  for (const [title, a, b, ta, tb] of PAIRS) {
    const sec = document.createElement('div'); sec.className = 'pair';
    sec.innerHTML = `<h3>${title}</h3>`;
    for (const how of ['light', 'spectral', 'measured']) {
      const ok = how !== 'measured' || (has(ta) && has(tb));
      const A = how === 'measured' && ok ? measuredHex([[ta, 1]]) : a, B = how === 'measured' && ok ? measuredHex([[tb, 1]]) : b;
      const cols = ok ? strip(A, B, 15, how, ta, tb) : [];
      const row = document.createElement('div'); row.className = 'mixrow';
      const mid = cols[7];
      const L = mid ? lab(...hexToRgb(mid)) : null;
      row.innerHTML = `<div>${how === 'light' ? 'light (sRGB)' : how === 'spectral' ? 'spectral (estimated)' : `measured: ${ta} + ${tb}`}<div class="note">${mid ? `half and half: ${mid}, L* ${L[0].toFixed(0)}` : 'tube not in the measured set'}</div></div>` +
        `<div class="strip">${cols.map(c => `<div style="background:${c}"></div>`).join('')}</div>`;
      sec.appendChild(row);
    }
    box.appendChild(sec);
  }
}

// ------------------------------------------------------------------ learned marks
const L = { hands: [], pics: [], upload: null, stop: null, cancel: false };
async function initLearned() {
  try {
    [L.hands, L.pics] = await Promise.all([handIndex(), sampleIndex()]);
  } catch (e) { $('lStatus').textContent = 'No hands found: run tools/sync_hands.sh'; $('lDraw').disabled = true; return; }
  $('lHand').innerHTML = L.hands.map((h, i) => `<option value="${i}">${h.name} · ${h.marks} marks${h.dir === 'hands-taught' ? ' (taught here)' : ''}</option>`).join('');
  const opt = (p, i) => `<option value="${i}">${p.name}</option>`;
  $('lPic').innerHTML = `<optgroup label="Colour paintings">${L.pics.map((p, i) => p.colour ? opt(p, i) : '').join('')}</optgroup>` +
    `<optgroup label="Each hand's own sheet">${L.pics.map((p, i) => p.colour ? '' : opt(p, i)).join('')}</optgroup>`;
  // each hand's own sheet is the natural first picture
  const syncPic = () => {
    const h = L.hands[+$('lHand').value], key = h.file.split('-')[0];
    const k = L.pics.findIndex(p => !p.colour && p.file.startsWith(key));
    if (k >= 0 && !L.upload && !L.pics[+$('lPic').value]?.colour) $('lPic').value = k;
    showThumb();
  };
  const picUrl = () => { const p = L.pics[+$('lPic').value]; return `learned/${p.dir}/${p.file}`; };
  L.picUrl = picUrl;
  const showThumb = () => { $('lThumb').src = L.upload ? URL.createObjectURL(L.upload) : picUrl(); };
  $('lHand').onchange = syncPic;
  $('lPic').onchange = () => {
    L.upload = null; $('lUpload').value = ''; showThumb();
    // a colour painting: take the colour from it; a drawing: the hand's own ink
    $('lInk').value = L.pics[+$('lPic').value].colour ? 'colourhand' : 'hand';
    $('lLay').value = 'off';
  };
  $('lUpload').onchange = e => { L.upload = e.target.files[0] || null; showThumb(); };
  for (const [id, out] of [['lRestraint', 'lRestraintV'], ['lMax', 'lMaxV'], ['lSize', 'lSizeV'], ['lPress', 'lPressV'], ['lCell', 'lCellV'], ['lLayP', 'lLayPV'], ['lPal', 'lPalV'], ['lChroma', 'lChromaV']]) $(id).oninput = () => { $(out).textContent = $(id).value; };
  $('lDraw').onclick = drawLearned;
  $('lCalibrate').onclick = runCalibration;
  $('lStop').onclick = () => { L.cancel = true; L.stop?.(); };
  syncPic();
}

// ------------------------------------------------------------------ calibration (per medium, kept in this browser)
const calKey = id => `materials-bench:cal:${id}${MEDIA.find(m => m.id === id)?.calibrationVersion ? ':' + MEDIA.find(m => m.id === id).calibrationVersion : ''}`;
const getCal = id => { try { return JSON.parse(localStorage.getItem(calKey(id))); } catch { return null; } };
function showCal() {
  const m = state.medium; if (!m) return;
  const c = getCal(m.id);
  $('lCalStatus').textContent = c
    ? `Calibrated ${c.at.slice(0, 10)}: one layer lays ${Math.round(100 * c.fL)}% of the way in lightness, ${Math.round(100 * c.fC)}% in chroma${Object.keys(c.variant || {}).length ? ` (with ${Object.entries(c.variant).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}; ${c.correct === false ? `inks go as asked (correcting made it worse); they land ΔE ${c.dE_as_is} from wanted` : `corrected, test inks land ΔE ${c.dE_corrected} from wanted (as is: ${c.dE_as_is})`}.`
    : `${m.name} is not calibrated: inks go to it as asked.`;
  if (m.drawingParams) $('lCalStatus').textContent += ` For drawings it uses ${Object.entries(m.drawingParams).map(([k, v]) => `${k} ${v}`).join(', ')} (measured on whole drawings; off with \"correct inks: no\").`;
}
async function runCalibration() {
  if (!state.inst || state.busy) return;
  state.busy = true;
  $('lCalibrate').disabled = $('lDraw').disabled = true;
  const m = state.medium;
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-20000px;top:0'; document.body.appendChild(host);
  try {
    const c = await calibrate(m, host, { params: { ...state.params }, say: t => { $('lCalStatus').textContent = t; } });
    localStorage.setItem(calKey(m.id), JSON.stringify(c));
    state.receipts.push({ medium: m.id, calibration: c, at: c.at });
    $('receipt').textContent = JSON.stringify({ ...c, sheet: '(the swatch sheet, as a PNG data URL, is kept in the saved receipts)' }, null, 1);
    $('nReceipts').textContent = `${state.receipts.length} receipts`;
    showCal();
  } catch (e) { console.error(e); $('lCalStatus').textContent = 'calibration failed: ' + e.message; }
  finally { host.remove(); state.busy = false; $('lCalibrate').disabled = $('lDraw').disabled = false; }
}

async function drawLearned() {
  if (!state.inst || state.busy) return;
  state.busy = true; L.cancel = false;
  $('lDraw').disabled = true; $('lStop').disabled = false;
  const say = t => { $('lStatus').textContent = t; };
  const inst = state.inst, m = state.medium;
  // with a calibration: its settings for the medium, and every ink corrected so the medium lays what was asked
  // 'settings': the calibrated settings (e.g. watercolour's pigment and water); 'on': also every ink corrected
  const calMode = $('lCal').value, cal = calMode !== 'off' ? getCal(m.id) : null;
  // a medium's drawing settings (measured end to end on whole drawings, not on swatches) go over the calibration's
  // swatch setting whenever calibrated settings are used: one layer's best is not a layered drawing's best
  const drawing = calMode !== 'off' ? (m.drawingParams || null) : null;
  const params = { ...state.params, ...(cal?.variant || {}), ...(drawing || {}) };
  const fix = cal && calMode === 'on' ? (hex => compensate(hex, cal)) : (hex => hex);
  try {
    const entry = L.hands[+$('lHand').value];
    const file = await loadHand(entry);
    const picName = L.upload ? L.upload.name : L.pics[+$('lPic').value].name;
    const pic = await pictureFrom(L.upload || L.picUrl(), file.learnedWith?.long || 700);
    const fit = fitTo(pic.W, pic.H);
    const marks = new Map(file.vocabulary.map(v => [v.id, v]));
    const inkMode = $('lInk').value;
    const color = inkMode === 'hand' ? await handInk(file.medium) : $('color').value;
    const o = { hand: file.name, color, size: +$('lSize').value, pressure: +$('lPress').value, speed: 1.2 };
    if (inkMode.startsWith('picture')) o.colorOf = colourer(pic, { colours: inkMode === 'picture8' ? 8 : 0 });
    o.fix = fix;
    const gestures = m.id === 'knife' && file.broadGestures ? createKnifeGestures(pic, fit, {seed:state.seed ?? 11,params}) : null;
    const laid = [];
    const totalBudget = +$('lMax').value;
    const fineBudget = m.id === 'knife' && inkMode === 'colourhand' && file.finishing ? Math.min(file.finishing.maxStrokes, Math.floor(totalBudget * (file.finishing.colourDetail ? 3 / 8 : 2 / 7))) : 0;
    let finishing = null;
    const before = inst.snapshot();
    // the hand starts looking at once (in its worker); the lay-in goes down meanwhile
    const queue = [], perMark = new Map();
    let report = null, done = false, err = null, handStrokes = 0;
    say(`${file.name} is looking at the picture…`);
    const colourHand = inkMode === 'colourhand';
    const pal = colourHand ? palette(pic, +$('lPal').value) : null;
    let preview = null, syncReply = null, syncs = 0;
    const sync = colourHand ? +$('lSync').value : 0;
    L.stop = runHand({ file, pic, restraint: +$('lRestraint').value, maxStrokes: totalBudget - fineBudget,
        palette: pal, chroma: +$('lChroma').value, transparent: colourHand && /watercolour|inkwash/.test(m.id), sync, seed: state.seed },
      batch => queue.push(...batch), (rep, e, pv) => { report = rep; err = e; done = true; preview = pv; },
      reply => { syncReply = reply; });

    // a lay-in of local colour first, then (once it has dried) the hand
    let layN = 0;
    if ($('lLay').value === 'on') {
      const lay = layIn(pic, fit, { cell: +$('lCell').value, strength: +$('lLayP').value, colours: inkMode === 'picture8' ? 8 : 0 });
      say(`laying in colour: ${lay.length} strokes…`);
      let ly = performance.now();
      for (const s of lay) {
        if (L.cancel) break;
        await play(inst, { ...s, color: fix(s.color) }, params, { realtime: !!m.needsTime });
        laid.push(s); layN++;
        if (performance.now() - ly > 30) { say(`laying in colour: ${layN} of ${lay.length}`); await sleep(0); ly = performance.now(); }
      }
      say('letting the lay-in dry…');
      await settleOrDry(inst, 2500);
    }
    const t0 = performance.now();
    let lastYield = t0;
    while (!L.cancel && !(done && !queue.length)) {
      if (!queue.length && syncReply) {
        // the hand is waiting to see the sheet: everything it sent is laid; let a wet medium settle a moment
        say(`the hand is looking at the sheet (${++syncs})…`);
        if (m.needsTime) await inst.settle(1500);
        const reply = syncReply; syncReply = null;
        reply(sheetForHand(inst.snapshot(), pic, fit));
        continue;
      }
      if (!queue.length) { await sleep(40); continue; }
      const raw = queue.shift(), mk = marks.get(raw[0]);
      if (!mk) continue;
      handStrokes++;
      perMark.set(raw[0], (perMark.get(raw[0]) || 0) + 1);
      for (const stroke of toBench(raw, mk, fit, o)) {
        const s = gestures ? await gestures.paint(inst,stroke) : stroke;
        if (!gestures) await play(inst, s, params, { realtime: !!m.needsTime });
        laid.push(s);
      }
      // give the page a turn every ~30 ms of work (a timeout, not a frame: frames stall when the pane isn't shown)
      if (performance.now() - lastYield > 30) {
        say(`${handStrokes} of the hand's strokes laid (${laid.length} bench strokes)${done ? '' : ', the hand still drawing'}; ${queue.length} waiting`);
        await sleep(0); lastYield = performance.now();
      }
    }
    if (inst !== state.inst) return;
    if (fineBudget && !L.cancel && !err) {
      // Keep the original fine pass intact, then refine colour and boundaries.
      const correctionBudget = file.finishing.colourDetail ? Math.floor(fineBudget / 3) : 0;
      const result = await finishKnife(inst, pic, fit, {maxStrokes:fineBudget-correctionBudget, seed:state.seed ?? 11, cancelled:()=>L.cancel || inst !== state.inst, say});
      laid.push(...result.strokes); finishing = result.report;
      if(correctionBudget && !L.cancel && inst === state.inst){
        const correction = await finishKnife(inst, pic, fit, {maxStrokes:correctionBudget, colourDetail:true, seed:state.seed ?? 11, cancelled:()=>L.cancel || inst !== state.inst, say});
        laid.push(...correction.strokes);
        finishing = {version:'knife-colour-detail-staged-1',accepted:result.report.accepted+correction.report.accepted,minAcceptedGain:Math.min(result.report.minAcceptedGain,correction.report.minAcceptedGain),foundation:result.report,correction:correction.report};
      }
    }
    if (inst !== state.inst) return;
    say(L.cancel ? 'stopped; settling…' : 'settling…');
    const settle = await settleOrDry(inst, 3000);
    const r = receipt({ medium: m.id, params, strokes: laid.length ? laid : [{ points: [{ x: 0, y: 0, p: 0, t: 0 }], color, size: 1 }], before, after: inst.snapshot(), settle });
    r.learned = {
      hand: file.name, artist: file.artist, fingerprint: file.fingerprint, hand_medium: file.medium,
      picture: picName, restraint: +$('lRestraint').value, pressure_x: o.pressure, width_x: o.size, stopped: L.cancel || !!err,
      planner: file.learnedWith?.drawing || null, finishing, broad_gestures:gestures?.report() ?? null,
      calibration: cal ? { mode: calMode, at: cal.at, fL: cal.fL, fC: cal.fC, variant: cal.variant, dE_corrected: cal.dE_corrected } : null,
      drawing_settings: drawing,
      colour: inkMode, lay_in: layN ? { strokes: layN, cell: +$('lCell').value, strength: +$('lLayP').value } : null,
      hand_strokes: handStrokes, bench_strokes: laid.length - layN, seconds: Math.round((performance.now() - t0) / 1000),
      per_mark: [...perMark].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, name: marks.get(id).name, learned_from: marks.get(id).origin?.source || 'habit', place: marks.get(id).origin?.place || 'came with the hand', strokes: n })),
      seed: state.seed ?? 11,
      hand_report: report ? { strokes: report.strokes, bare: report.bare, likeness: +report.likeness.toFixed(3), saw_the_sheet: report.synced || 0, every: sync || null, sync_log: report.syncLog || undefined } : null,
      palette: pal ? pal.map(c => c.map(v => +v.toFixed(1))) : null, chroma: colourHand ? +$('lChroma').value : null,
    };
    // a colour hand says what it meant: how far did the medium land from it?
    if (preview) r.learned.medium_vs_hand = versusHand(inst.snapshot(), preview, fit);
    // and the plain question: how far is the finished sheet from the picture itself?
    r.learned.sheet_vs_picture = versusHand(inst.snapshot(), pic, fit);
    state.receipts.push(r);
    state.strokes.push(...laid.map(s => ({ medium: m.id, ...s, params: { ...params, ...s.params } })));
    $('receipt').textContent = JSON.stringify(r, null, 1);
    $('nReceipts').textContent = `${state.receipts.length} receipts`;
    state.preview = preview;   // the colour hand's own picture of what it laid ({W, H, px}): bench.preview, for comparison
    say(`${err ? 'failed: ' + err + '. ' : ''}${handStrokes} hand strokes${finishing ? ' + ' + finishing.accepted + ' fine knife strokes' : ''} by ${file.name} through ${m.name}; ${r.learned.per_mark.length} of its ${file.vocabulary.length} marks used.`);
  } catch (e) {
    console.error(e); say('failed: ' + e.message);
  } finally {
    state.busy = false; L.stop = null;
    $('lDraw').disabled = false; $('lStop').disabled = true;
  }
}

// ------------------------------------------------------------------ start
window.bench = state;   // for poking at from the console
const learnedReady = initLearned();
calTable();
listMedia();
testButtons();
const first = MEDIA.find(m => m.id === location.hash.slice(1)) || MEDIA[0];
await Promise.all([learnedReady, choose(first)]);
// Explicit review-page preset. Ordinary launches keep their existing defaults.
const knifeColourDetail = new URLSearchParams(location.search).get('knife-colour-detail') === '1';
const knifeVaried = knifeColourDetail || new URLSearchParams(location.search).get('knife-varied') === '1';
const knifeOverlap = knifeVaried || new URLSearchParams(location.search).get('knife-overlap') === '1';
const knifeRounded = knifeOverlap || new URLSearchParams(location.search).get('knife-rounded') === '1';
const knifePrecision = knifeRounded || new URLSearchParams(location.search).get('knife-precision') === '1';
const knifeDetail = new URLSearchParams(location.search).get('knife-detail') === '1';
if (first.id === 'knife' && (knifePrecision || knifeDetail || new URLSearchParams(location.search).get('knife-pilot') === '1')) {
  const pilotControl = knifeDetail && new URLSearchParams(location.search).get('knife-control') === '1';
  const h = L.hands?.findIndex(h => h.file === (knifeColourDetail ? 'palette-knife-colour-detail.hand.json' : knifeVaried ? 'palette-knife-varied.hand.json' : knifePrecision ? 'palette-knife-precision.hand.json' : pilotControl ? 'palette-knife-control.hand.json' : knifeDetail ? 'palette-knife-detail.hand.json' : 'palette-knife-pilot.hand.json'));
  const p = L.pics?.findIndex(p => p.file === (knifeDetail || knifePrecision ? 'knife-portrait.png' : 'knife-beach.png'));
  if (h >= 0 && p >= 0) {
    $('lHand').value = h; $('lHand').onchange();
    $('lPic').value = p; $('lPic').onchange();
    Object.assign(state.params, {mode:'paint', angle:90, orientation:'follow stroke', contact:knifeRounded ? 'rounded face' : 'face', overlap:knifeOverlap ? 'wet blend' : 'layered', load:0.8, pickup:0.55});
    buildControls({...first, controls:first.controls.map(c => ({...c,value:state.params[c.key]}))});
    const values = knifePrecision ? {lMax:knifeColourDetail?4800:4200,lPal:24,lSync:'25',lCal:'off',lRestraint:0} : knifeDetail ? {lMax:3000,lPal:24,lSync:'25',lCal:'off',lRestraint:0} : {lMax:1200,lPal:12,lSync:'100',lCal:'off'};
    for (const [id,value] of Object.entries(values)) {
      $(id).value = value; $(id).oninput?.();
    }
    state.seed = 11;
  }
}

// Behaviour checks and actual browser renders for the palette-knife model.
// Run: node tools/test_knife.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { open } from './headless.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(root, process.argv[2] || 'verification/palette-knife');
fs.mkdirSync(out, { recursive: true });
const page = await open({ query: '#knife', log: true });
try {
  const result = await page.eval(`(async () => {
    for (let n = 0; n < 100 && (!window.bench || bench.busy); n++) await new Promise(r => setTimeout(r, 20));
    localStorage.setItem('materials-bench:cal:knife', JSON.stringify({ at: '2026-11-28', fL: 99, fC: 99 }));
    document.querySelector('#mediaList button[data-id="knife"]').click();
    while (bench.busy) await new Promise(r => setTimeout(r, 20));
    const { knife } = await import('/media/knife.js');
    const { play, TESTS, buildTest } = await import('/bench/core.js');
    const host = document.createElement('div'); document.body.appendChild(host);
    const inst = await knife.create(host, { w: 520, h: 300 });
    const checks = [], measurements = {};
    const check = (name, ok) => { if (!ok) throw Error(name); checks.push(name); };
    const sum = a => a.reduce((s, n) => s + n, 0);
    const mass = () => sum(inst.H) + (inst.lanes || []).reduce((s, l) => s + l.volume, 0);
    const bounds = () => {
      const pts = Array.from(inst.H, (h, k) => h > 0.01 ? [k % 520, Math.floor(k / 520)] : null).filter(Boolean);
      return [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
    };
    const stroke = (y = 120, color = '#c0392b', p = 0.7, count = 2) => ({
      color, size: 22, points: Array.from({ length: count }, (_, i) => ({ x: 60 + 380 * i / (count - 1), y, p, t: i * 800 / (count - 1) }))
    });
    const draw = async (s, params = {}) => play(inst, s, params, { realtime: false });
    await draw(stroke());
    check('paint lays a connected, broad straight blade track', inst.H[120 * 520 + 200] > 0.5 && inst.H[105 * 520 + 200] > 0.5);
    const broad = bounds();
    const saved = inst.H.slice(), savedC = inst.C.slice();
    measurements.broadWidth = broad[3] - broad[1] + 1;
    const capacity = 44 * 22 * 32 * 0.8;
    measurements.volumeError = Math.abs(mass() - capacity) / capacity;
    check('paint volume is conserved between blade and canvas', measurements.volumeError < 1e-6);
    const initialMass = mass(), initialPaint = sum(inst.H);
    inst.stamp({ x: 440, y: 120, p: 0.7 });
    check('holding still does not keep adding paint', Math.abs(mass() - initialMass) < 0.001 && Math.abs(sum(inst.H) - initialPaint) < 0.001);
    inst.clear(); await draw(stroke(120, '#c0392b', 0.7, 191));
    check('sparse and dense pointer events produce identical height fields', saved.every((v, k) => Math.abs(v - inst.H[k]) < 1e-5));
    check('sparse and dense pointer events produce identical pigment fields', savedC.every((v, k) => Math.abs(v - inst.C[k]) < 1e-4));
    inst.clear(); await draw(stroke(), { angle: 0 });
    const narrow = bounds(); measurements.edgeWidth = narrow[3] - narrow[1] + 1;
    check('rotating the blade makes an edge cut, not a round brush', measurements.edgeWidth < measurements.broadWidth * 0.4);
    inst.clear(); await draw(stroke(), { load: 0 });
    check('an unloaded blade adds no paint to blank canvas', sum(inst.H) === 0);
    inst.clear(); await draw(stroke(120, '#c0392b', 0));
    check('zero pressure leaves no mark', sum(inst.H) === 0);
    inst.clear(); await draw(stroke(120, '#c0392b', 0.1));
    const low = sum(inst.H);
    inst.clear(); await draw(stroke(120, '#c0392b', 0.9));
    check('higher pressure increases the contact and paint transfer', sum(inst.H) > low * 1.4);
    inst.clear(); await draw(stroke(), { load: 0.04 });
    const head = inst.H[120 * 520 + 90], tail = inst.H[120 * 520 + 400];
    measurements.lowLoad = { head, tail };
    check('a finite light load runs out along the stroke', tail < head * 0.35);
    inst.clear(); await draw(stroke(120, '#1f3a93', 0.9), { load: 1 });
    const under = inst.H[120 * 520 + 200];
    const beforeScrape = sum(inst.H);
    await draw(stroke(120, '#ff0000', 1), { mode: 'scrape', angle: 90 });
    measurements.scrapeRemaining = inst.H[120 * 520 + 200] / under;
    check('scraping removes most paint from the blade interior', measurements.scrapeRemaining < 0.25);
    check('scraped paint is retained on the blade or sheet', Math.abs(mass() - beforeScrape) / beforeScrape < 1e-6);
    check('scraping does not inject the selected paint colour', inst.C[3 * (120 * 520 + 200)] < 60);
    const scrapePng = inst.snapshot().toDataURL();
    inst.clear();
    await draw({ color: '#1f3a93', size: 24, points: [{x:150,y:70,p:0.9,t:0},{x:150,y:230,p:0.9,t:500}] }, { angle: 0 });
    await draw(stroke(150, '#f2c500', 0.9), { pickup: 1 });
    const pickup = Array.from(inst.C.slice(3 * (150 * 520 + 180), 3 * (150 * 520 + 180) + 3));
    measurements.carriedColour = pickup;
    check('underpaint is carried past the crossing into the new stroke', pickup[2] > 0.1 && pickup[0] < 242);
    check('no negative or nonfinite paint survives', inst.H.every(v => Number.isFinite(v) && v >= 0));
    const overlapPng = inst.snapshot().toDataURL();
    inst.clear();
    for (let i=0;i<40;i++) await draw(stroke(120, i%2 ? '#1f3a93' : '#f2c500', 0.9));
    const peak=inst.H.reduce((a,b)=>Math.max(a,b),0); measurements.repeatedLayerPeak=peak;
    check('repeated passes level the paint instead of growing endless ridges', peak<4.5);
    inst.clear();
    await draw({color:'#c0392b',size:22,points:[{x:220,y:40,p:0.7,t:0},{x:220,y:250,p:0.7,t:500}]},{orientation:'follow stroke'});
    const turning=bounds();
    check('follow-stroke orientation turns the blade across a vertical pull', turning[2]-turning[0]>35);
    inst.clear();
    await draw({ color:'#c0392b',size:60,points:[{x:-30,y:-10,p:0.7,t:0},{x:600,y:320,p:0.7,t:500}] });
    check('strokes can cross canvas boundaries safely', inst.H.every(v => Number.isFinite(v) && v >= 0));
    inst.clear(); check('clear removes both paint and carried load', sum(inst.H) === 0 && mass() === 0);
    inst.destroy(); host.remove();

    // Same five standard strokes as the baseline, using the production registry.
    const box = document.createElement('div'); document.body.appendChild(box);
    const sheet = await knife.create(box, { w: 960, h: 640 });
    for (const t of TESTS) for (const s of buildTest(t, 960, 640, knife.defaultSize, knife.defaultColor))
      await play(sheet, s, {}, { realtime: false });
    const png = sheet.snapshot().toDataURL(); sheet.destroy(); box.remove();
    check('the bench selects the new blade model', bench.medium.id === 'knife' && bench.inst.constructor.name === 'Knife');
    check('old brush calibration is not applied', document.getElementById('lCalStatus').textContent.includes('not calibrated'));
    return { checks, measurements, png, scrapePng, overlapPng };
  })()`);
  for (const [key, name] of [['png','after.png'],['scrapePng','scrape.png'],['overlapPng','pickup.png']]) {
    fs.writeFileSync(path.join(out, name), Buffer.from(result[key].split(',')[1], 'base64'));
    delete result[key];
  }
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));

  const ui = await page.eval(`(async () => {
    const r = await dev.run('knife');
    if (r.rows.length !== 5) throw Error('The five UI test strokes did not complete');
    const labels = [...document.querySelectorAll('#controls label')].map(e => e.textContent);
    if (labels.includes('bristles') || !labels.includes('blade angle')) throw Error('Wrong knife controls');
    return { ...r, controls: labels, receipts: bench.receipts.slice(-5) };
  })()`);
  const shot = await page.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'desktop.png'), Buffer.from(shot.data, 'base64'));
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.eval(`(async () => {
    window.scrollTo(0,0);
    await new Promise(r => setTimeout(r, 200));
    if (document.documentElement.scrollWidth > 390) throw Error('Mobile page overflows');
    return true;
  })()`);
  const mobile = await page.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, 'mobile.png'), Buffer.from(mobile.data, 'base64'));
  ui.mobileOverflow = false;
  fs.writeFileSync(path.join(out, 'ui-checks.json'), JSON.stringify(ui, null, 2) + '\n');

  // Side-by-side evidence uses the actual old/new renderer outputs, not a mockup.
  const comparison = await page.eval(`(async () => {
    const load = src => new Promise((resolve,reject) => { const im=new Image(); im.onload=()=>resolve(im); im.onerror=reject; im.src=src; });
    const before = await load('/verification/palette-knife/before/knife.png');
    const after = await load(${JSON.stringify('/' + path.relative(root, out).split(path.sep).join('/') + '/after.png')});
    const c=document.createElement('canvas'); c.width=1280; c.height=520;
    const g=c.getContext('2d'); g.fillStyle='#f5f3ef'; g.fillRect(0,0,c.width,c.height);
    g.fillStyle='#292724'; g.font='600 24px system-ui';
    g.fillText('Before · bristle brush',24,38); g.fillText('After · rigid blade',664,38);
    g.drawImage(before,20,62,600,400); g.drawImage(after,660,62,600,400);
    g.font='15px system-ui'; g.fillStyle='#5b5853';
    g.fillText('Same five test strokes · default settings of each renderer',24,498);
    return c.toDataURL();
  })()`);
  fs.writeFileSync(path.join(out, 'comparison.png'), Buffer.from(comparison.split(',')[1], 'base64'));
  console.log('UI: five test strokes, blade controls, desktop and mobile screenshots passed.');
} finally { await page.close(); }

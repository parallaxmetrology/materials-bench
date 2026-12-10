// Run learned-hand drawings on the bench page itself, headless (tools/headless.mjs), for any medium including the
// WebGL ones, and save each sheet (the picture's area of it) and its receipt.
//
//   node tools/bench_run.mjs <jobs.json> <out dir>
//
// jobs.json: [{ "medium": "watercolour", "hand": "Hokusai", "pic": "Cézanne", "seed": 11, "max": 1200,
//               "ink": "colourhand", "lay": "off", "cal": "settings", "params": {...}, "pre": "<page js>", "name": "..." }, ...]
// Every field but medium, hand and pic is optional (the bench's defaults otherwise). A medium's calibration is
// run once and kept in <out dir>/cal/<medium>.json, so later runs (and other jobs) use the same one.
// Writes <out dir>/<name>.png and appends the receipt's learned block, with the job, to <out dir>/runs.jsonl.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { open } from './headless.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), B = path.join(here, '..');
const [jobsPath, outDir] = process.argv.slice(2);
const jobs = JSON.parse(fs.readFileSync(jobsPath, 'utf8'));
fs.mkdirSync(path.join(outDir, 'cal'), { recursive: true });
const done = new Set(fs.existsSync(path.join(outDir, 'runs.jsonl')) ? fs.readFileSync(path.join(outDir, 'runs.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l).job.name) : []);
// the colour paintings first, then the drawings (Hand Studio's samples), as the page lists them
const pics = ['colour', 'samples'].flatMap(dir => JSON.parse(fs.readFileSync(path.join(B, 'learned', dir, 'index.json'), 'utf8')).map(p => ({ ...p, dir })));

const opener = () => open({ log: !!process.env.LOG, dpr: +(process.env.DPR || 1), flags: (process.env.FLAGS || '').split(' ').filter(Boolean) });
// a job that has not finished in this long is abandoned: the page is closed and a fresh one opened, and the job is
// tried once more (a wet medium has been seen to hang the page, once in about 300 runs)
const JOB_MS = +(process.env.JOB_MIN || 20) * 60000;
let page = await opener();
try {
  for (const job of jobs) {
    job.name ||= [job.medium, job.hand, job.pic, job.seed ?? 11, job.max ?? ''].join('_').replace(/[^\w.-]+/g, '-');
    if (done.has(job.name)) { console.log(`skip ${job.name} (done)`); continue; }
    for (let attempt = 1; attempt <= 2; attempt++) {
      let timer;
      const limit = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`timed out after ${JOB_MS / 60000} min`)), JOB_MS); });
      try { await Promise.race([runJob(job), limit]); clearTimeout(timer); break; }
      catch (e) {
        clearTimeout(timer);
        console.log(`${job.name}: attempt ${attempt} failed (${e.message}); reopening the page`);
        await page.close(); page = await opener();
      }
    }
  }
} finally { await page.close(); }

async function runJob(job) {
    // pre: a page expression run first (e.g. a medium's sheet-time option), then a fresh sheet of the medium
    if (job.pre) { await page.eval(job.pre); await page.eval(`dev.pick('pencil')`); }
    await page.eval(`dev.pick(${JSON.stringify(job.medium)})`);
    // the medium's calibration: the saved one, or run it now and save it
    const calFile = path.join(outDir, 'cal', `${job.medium}.json`);
    if ((job.cal ?? 'settings') !== 'off') {
      if (fs.existsSync(calFile)) await page.eval(`dev.cal(${fs.readFileSync(calFile, 'utf8')})`);
      else {
        const t0 = Date.now();
        const c = await page.eval(`dev.calibrate()`);
        if (!c) throw new Error(`calibration of ${job.medium} failed`);
        const { sheet, ...keep } = c;
        fs.writeFileSync(calFile, JSON.stringify(keep, null, 1));
        console.log(`calibrated ${job.medium} in ${((Date.now() - t0) / 1000).toFixed(0)} s: variant ${JSON.stringify(c.variant)}, dE ${c.dE_corrected}`);
        await page.eval(`dev.cal(${JSON.stringify(keep)})`);
      }
    }
    if (job.params) await page.eval(`(() => { Object.assign(bench.params, ${JSON.stringify(job.params)}); return true; })()`);
    const t0 = Date.now();
    const r = await page.eval(`dev.learn(${JSON.stringify(job.hand)}, ${JSON.stringify({
      pic: job.pic, ink: job.ink ?? 'colourhand', lay: job.lay ?? 'off', cal: job.cal ?? 'settings', max: job.max,
      sync: job.sync, pal: job.pal, chroma: job.chroma, restraint: job.restraint, press: job.press, size: job.size, seed: job.seed, maxMs: 3600000,
    })})`);
    if (!r.learned) throw new Error(`${job.name}: no receipt (${r.status})`);
    // the picture's area of the sheet, as the bench fits it (the picture at the hand's size, 0.94 of the sheet)
    const entry = pics.find(p => p.name.startsWith(job.pic));
    const [W, H] = execFileSync('python3', ['-c', `import sys; from PIL import Image; im = Image.open(sys.argv[1]); s = 700 / max(im.size); print(round(im.width * s), round(im.height * s))`, path.join(B, 'learned', entry.dir, entry.file)], { encoding: 'utf8' }).trim().split(' ').map(Number);
    const s = Math.min(960 / W, 640 / H) * 0.94, crop = [Math.round((960 - W * s) / 2), Math.round((640 - H * s) / 2), Math.round(W * s), Math.round(H * s)];
    const url = await page.eval(`dev.png(${JSON.stringify(crop)})`);
    fs.writeFileSync(path.join(outDir, `${job.name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    if (job.saveHeight) {
      const mask = await page.eval(`(() => {
        const [x,y,w,h]=${JSON.stringify(crop)}, c=document.createElement('canvas');c.width=w;c.height=h;
        const g=c.getContext('2d'), a=g.createImageData(w,h), H=bench.inst.H;
        if (!H) throw new Error('Paint-height mask requires a height-field medium');
        for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++) {
          const i=(yy*w+xx)*4, paint=H[(y+yy)*bench.inst.w+x+xx] >= 0.05 ? 255 : 0;
          a.data[i]=a.data[i+1]=a.data[i+2]=paint;a.data[i+3]=255;
        }
        g.putImageData(a,0,0);return c.toDataURL('image/png');
      })()`);
      fs.writeFileSync(path.join(outDir, `${job.name}.coverage.png`),Buffer.from(mask.split(',')[1],'base64'));
    }
    if (job.saveStrokes) {
      const strokes = await page.eval(`bench.strokes`);
      fs.writeFileSync(path.join(outDir, `${job.name}.strokes.json`), JSON.stringify(strokes));
    }
    const row = { job, seconds: (Date.now() - t0) / 1000, params: r.params, did: r.did, learned: { ...r.learned, per_mark: job.keepMarks ? r.learned.per_mark : undefined, palette: undefined } };
    fs.appendFileSync(path.join(outDir, 'runs.jsonl'), JSON.stringify(row) + '\n');
    console.log(`${job.name}: ${r.learned.hand_strokes} strokes, ${row.seconds.toFixed(0)} s, dE to picture ${r.learned.sheet_vs_picture.mean_dE}, to hand ${r.learned.medium_vs_hand?.mean_dE}`);
}

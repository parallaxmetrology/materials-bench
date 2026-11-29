// Drive the bench page in headless Chrome, so the WebGL media (watercolour, ink wash, oil, acrylic, knife) can be
// measured the way the CPU media are in Node. No dependencies: Chrome's DevTools protocol over Node's WebSocket.
//
//   import { open } from './headless.mjs';
//   const page = await open();                       // starts tools/serve.py on a free port and Chrome headless
//   await page.eval(`await dev.run('watercolour')`); // any expression; top-level await works
//   await page.close();
//
// CLI: node tools/headless.mjs '<expression>'   prints the result as JSON (e.g. a WebGL check)
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import net from 'net';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url)), B = path.join(here, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sl = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

export async function open({ query = '', width = 1500, height = 1100, log = false, dpr = 1, flags = [] } = {}) {
  const port = await freePort();
  const server = spawn('python3', [path.join(here, 'serve.py'), String(port)], { cwd: B, stdio: 'ignore' });
  for (let k = 0; k < 50; k++) { try { const r = await fetch(`http://127.0.0.1:${port}/`); if (r.ok) break; } catch { } await sl(100); }
  const prof = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'bench-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, `--window-size=${width},${height}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--enable-unsafe-swiftshader', `--force-device-scale-factor=${dpr}`, ...flags, 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(prof, 'DevToolsActivePort');
  for (let k = 0; k < 100 && !fs.existsSync(portFile); k++) await sl(100);
  const dport = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${dport}/json`)).json();
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const waiting = new Map(), listeners = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { const { r, j } = waiting.get(m.id); waiting.delete(m.id); m.error ? j(new Error(m.error.message)) : r(m.result); }
    else listeners.forEach(f => f(m));
  };
  const send = (method, params = {}) => new Promise((r, j) => { const i = ++id; waiting.set(i, { r, j }); ws.send(JSON.stringify({ id: i, method, params })); });
  if (log) listeners.push(m => { if (m.method === 'Runtime.consoleAPICalled') console.error('[page]', m.params.args.map(a => a.value ?? a.description).join(' ')); if (m.method === 'Runtime.exceptionThrown') console.error('[page error]', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
  await send('Runtime.enable');
  await send('Page.enable');
  const loaded = new Promise(r => listeners.push(m => { if (m.method === 'Page.loadEventFired') r(); }));
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html${query}` });
  await loaded;
  const evaluate = async (expr) => {
    const res = await send('Runtime.evaluate', { expression: `(async () => { return (${expr}); })()`, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    return res.result.value;
  };
  await evaluate(`(await import('/bench/dev.js'), true)`);
  return {
    port, eval: evaluate, send,
    async close() { try { ws.close(); } catch { } chrome.kill(); server.kill(); await sl(300); fs.rmSync(prof, { recursive: true, force: true }); },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = await open({ log: true, dpr: +(process.env.DPR || 1), flags: (process.env.FLAGS || '').split(' ').filter(Boolean) });
  try { console.log(JSON.stringify(await page.eval(process.argv[2] || `(() => { const g = document.createElement('canvas').getContext('webgl2'); const d = g && g.getExtension('WEBGL_debug_renderer_info'); return { webgl2: !!g, renderer: d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : null, float: !!(g && g.getExtension('EXT_color_buffer_float')) }; })()`), null, 1)); }
  finally { await page.close(); }
}

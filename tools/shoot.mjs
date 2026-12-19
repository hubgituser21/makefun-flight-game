// Takes the entry's screenshots: drives headless Microsoft Edge over the Chrome DevTools Protocol
// (Node's built-in WebSocket, nothing to install), opens each ?shot= preset of the game served by
// serve.ts, waits until the game says the frame is ready, and saves a JPEG under 256 KiB.
//   node tools/shoot.mjs [--only cover] [--out screenshots] [--port 8080]
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderFlags, RENDER_MODE, RENDERER_PROBE } from './edge-render.mjs';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const outDir = arg('--out', 'screenshots');
const port = arg('--port', '8080');
const only = arg('--only', null);
const SHOTS = [
  ['01-cover.jpg', 'cover'],
  ['02-ash-cloud.jpg', 'ash'],
  ['03-evacuation.jpg', 'evacuation'],
  ['04-ember-run.jpg', 'ember'],
].filter(([, q]) => !only || only.split(',').includes(q));

const debugPort = 9300 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(join(tmpdir(), 'ash-runners-edge-'));
const edge = spawn(EDGE, [
  '--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`,
  ...renderFlags(),
  '--window-size=1280,800', '--force-device-scale-factor=1', '--hide-scrollbars', '--no-first-run', 'about:blank',
], { stdio: 'ignore' });
process.on('exit', () => spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function pageSocketUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('Edge did not open a debugging port');
}

const ws = new WebSocket(await pageSocketUrl());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let nextId = 1;
const pending = new Map();
const logs = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    logs.push('EXCEPTION ' + (msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text));
  } else if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    logs.push(msg.params.type.toUpperCase() + ' ' + msg.params.args.map((a) => a.value ?? a.description).join(' '));
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    logs.push('LOG ' + msg.params.entry.text + ' ' + (msg.params.entry.url ?? ''));
  }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = nextId++;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
mkdirSync(outDir, { recursive: true });
for (const [file, query] of SHOTS) {
  logs.length = 0;
  const t0 = Date.now();
  await send('Page.navigate', { url: `http://localhost:${port}/?shot=${query}` });
  let ready = false;
  for (let i = 0; i < 600 && !ready; i++) {
    await sleep(250);
    const r = await send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
    ready = r.result?.result?.value === true;
    if (logs.some((l) => l.startsWith('EXCEPTION'))) break;
  }
  if (!ready) {
    console.log(`${file}: NOT READY`, logs.join('\n'));
    continue;
  }
  if (file === SHOTS[0][0]) {
    const r = await send('Runtime.evaluate', { expression: RENDERER_PROBE, returnByValue: true });
    console.log(`render ${RENDER_MODE}: ${r.result?.result?.value}`);
  }
  await sleep(400);
  let quality = 88;
  let data;
  for (;;) {
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality, captureBeyondViewport: false });
    data = Buffer.from(shot.result.data, 'base64');
    if (data.length <= 250 * 1024 || quality <= 50) break;
    quality -= 4;
  }
  writeFileSync(join(outDir, file), data);
  console.log(`${file}: ${data.length} bytes, quality ${quality}, ${((Date.now() - t0) / 1000).toFixed(1)} s`, logs.length ? '\n  ' + logs.join('\n  ') : '');
}
ws.close();
spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' });
process.exit(0);

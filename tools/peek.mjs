// One-off render of any game URL query in headless Edge, for debugging views: node tools/peek.mjs "shot=cover&cam=..." out.jpg
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderFlags, RENDER_MODE, RENDERER_PROBE } from './edge-render.mjs';
const [query, out] = process.argv.slice(2);
const port = 9700 + Math.floor(Math.random() * 200);
const edge = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'peek-'))}`, ...renderFlags(), '--window-size=1280,800', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let url;
for (let i = 0; i < 60 && !url; i++) { try { url = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} await sleep(250); }
const ws = new WebSocket(url);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const wait = new Map(); const logs = [];
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); } else if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description); else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ' ' + m.params.args.map((a) => a.value ?? a.description).join(' ')); });
const send = (method, params = {}) => new Promise((r) => { id++; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
const t0 = Date.now();
await send('Page.navigate', { url: `http://localhost:8080/?${query}` });
for (let i = 0; i < 400; i++) { await sleep(250); const r = await send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true }); if (r.result?.result?.value) break; if (logs.length && logs.some((l) => /Error/.test(l ?? ''))) break; }
await sleep(300);
const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
writeFileSync(out, Buffer.from(s.result.data, 'base64'));
const renderer = (await send('Runtime.evaluate', { expression: RENDERER_PROBE, returnByValue: true })).result?.result?.value;
console.log(`render ${RENDER_MODE}: ${renderer} · ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(logs.join('\n'));
ws.close(); spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }); process.exit(0);

// Approximates the judge's contact sheet: the cover fitted in 768x480 on top, the other screenshots
// in a row of smaller cells beneath it. Renders with headless Edge. Run:
//   node tools/contact-sheet.mjs <out.jpg>
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const out = process.argv[2] ?? 'contact-sheet.jpg';
const dir = resolve('screenshots');
const files = readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort();
const src = (f) => `data:image/jpeg;base64,${readFileSync(join(dir, f)).toString('base64')}`;
const rest = files.slice(1);
const cellW = Math.floor(768 / rest.length);
const html = `<html><body style="margin:0;background:#fff;width:768px">
<img src="${src(files[0])}" style="display:block;width:768px;height:480px">
<div style="display:flex">${rest.map((f) => `<img src="${src(f)}" style="width:${cellW}px;height:${Math.round(cellW * 0.625)}px">`).join('')}</div></body></html>`;
const page = join(mkdtempSync(join(tmpdir(), 'sheet-')), 'sheet.html');
writeFileSync(page, html);
const port = 9100 + Math.floor(Math.random() * 200);
const edge = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'peek-'))}`, '--window-size=768,640', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let url;
for (let i = 0; i < 120 && !url; i++) { try { url = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} await sleep(250); }
const ws = new WebSocket(url);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const wait = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m); });
const send = (method, params = {}) => new Promise((r) => { id++; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const h = 480 + Math.round(cellW * 0.625);
await send('Emulation.setDeviceMetricsOverride', { width: 768, height: h, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'file:///' + page.replace(/\\/g, '/') });
await sleep(1500);
const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
writeFileSync(out, Buffer.from(s.result.data, 'base64'));
console.log(`${out}: 768x${h}`);
process.exit(0);

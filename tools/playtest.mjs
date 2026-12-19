// Automated play-test in headless Edge: starts every sortie with a simple autopilot (full power,
// rotate at 50 kt, climb to 150 m, wings level), steps through every stage, and reports crashes,
// lift-offs and page errors. Needs `node serve.ts` running. Run: node tools/playtest.mjs
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderFlags, RENDER_MODE, RENDERER_PROBE } from './edge-render.mjs';
const port = 9500 + Math.floor(Math.random() * 200);
const edge = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'play-'))}`, ...renderFlags(), '--window-size=960,600', 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let url;
for (let i = 0; i < 60 && !url; i++) { try { url = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} await sleep(250); }
const ws = new WebSocket(url);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const wait = new Map(); const errors = [];
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ')); });
const send = (method, params = {}) => new Promise((r) => { id++; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) errors.push(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
await send('Runtime.enable');
await send('Page.navigate', { url: 'http://localhost:8080/' });
for (let i = 0; i < 120; i++) { await sleep(250); if (await ev('!!window.__ash')) break; }
console.log(`render ${RENDER_MODE}: ${await ev(RENDERER_PROBE)}`);

const AUTOPILOT = `(() => {
  const g = window.__ash, base = g.input.controls.bind(g.input);
  g.events = [];
  g.input.controls = (dt) => {
    const c = base(dt), t = g.fm.telemetry(), agl = g.fm.pos.y;
    const wantVs = g.fm.onSurface ? 0 : agl < 150 ? 600 : 0;
    c.throttle = 1; c.flaps = g.fm.onSurface ? 1 : 0; c.roll = Math.max(-1, Math.min(1, -t.roll / 20));
    c.pitch = g.fm.onSurface ? (t.ias > 50 ? 0.6 : 0) : Math.max(-1, Math.min(1, (wantVs - t.vsFpm) / 500));
    for (const e of g.fm.events) if (e.type !== 'tick') g.events.push(e.type);
    return c;
  };
})()`;
await ev(AUTOPILOT);
for (let i = 0; i < 7; i++) {
  await ev(`window.__ash.start(${i}); window.__ash.events.length = 0; 0`);
  const t0 = Date.now();
  let r;
  while (Date.now() - t0 < 14000) {
    await sleep(1000);
    r = await ev(`(() => { const g = window.__ash, t = g.fm.telemetry(); return { state: g.state, title: g.runner.sortie.title, ias: Math.round(t.ias), alt: Math.round(g.fm.pos.y), surf: g.fm.onSurface, crashed: g.fm.crashed ? g.fm.crashReason : '', egt: Math.round(g.systems.egt), events: [...new Set(g.events)].join(','), checklist: g.runner.checklist().map(c => c.state[0]).join('') }; })()`);
    if (r.crashed || r.state !== 'flying') break;
  }
  console.log(`sortie ${i + 1}`, JSON.stringify(r));
  const n = await ev(`window.__ash.runner.sortie.stages.length`);
  for (let s = 0; s < n; s++) { await ev(`window.__ash.runner.jumpToStage(${s}); 0`); await sleep(400); }
  console.log(`  stepped through ${n} stages; state ${await ev('window.__ash.state')}`);
}
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
ws.close(); spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }); process.exit(0);

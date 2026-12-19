// Flies a whole sortie in headless Edge with a simple autopilot that follows the mission's own
// targets (take-off, waypoints, water landing, taxi, boarding). Physics is stepped directly, so a
// five-minute sortie takes seconds. Needs `node serve.ts`. Run: node tools/autofly.mjs [sortie#]
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderFlags, RENDER_MODE, RENDERER_PROBE } from './edge-render.mjs';
const sortie = Number(process.argv[2] ?? 4) - 1;
const port = 9300 + Math.floor(Math.random() * 200);
const edge = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'fly-'))}`, ...renderFlags(), '--window-size=640,400', 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let url;
for (let i = 0; i < 60 && !url; i++) { try { url = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} await sleep(250); }
const ws = new WebSocket(url);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const wait = new Map(); const errors = [];
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); });
const send = (method, params = {}) => new Promise((r) => { id++; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) errors.push(r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
await send('Runtime.enable');
await send('Page.navigate', { url: 'http://localhost:8080/' });
for (let i = 0; i < 120; i++) { await sleep(250); if (await ev('!!window.__ash')) break; }
console.log(`render ${RENDER_MODE}: ${await ev(RENDERER_PROBE)}`);

await ev(`(() => {
  const g = window.__ash, fm = g.fm;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrap = (a) => ((a + 540) % 360) - 180;
  g.input.controls = () => {
    const st = g.runner.stage, t = fm.telemetry();
    let tgt = g.runner.target();
    if (st?.type === 'land' && st.target.any) tgt = { x: -5700, z: 4450, y: 0 };   // Lontar harbour
    if (tgt?.label === 'TAKE-OFF LANE') tgt = { ...tgt, z: tgt.z + 3000 };          // keep the run straight past it
    const c = { pitch: 0, roll: 0, yaw: 0, throttle: 0.7, flaps: 0, brake: 0, crank: false };
    const dx = tgt ? tgt.x - fm.pos.x : 0, dz = tgt ? tgt.z - fm.pos.z : 0, dist = Math.hypot(dx, dz);
    const hdgErr = tgt ? wrap(Math.atan2(dx, -dz) * 180 / Math.PI - t.heading) : 0;
    const type = st?.type;
    if (fm.onSurface) {
      c.yaw = clamp(hdgErr / 25, -1, 1);
      if (type === 'takeoff') { const lined = !tgt || Math.abs(hdgErr) < 12; c.throttle = lined ? 1 : 0.3; c.flaps = 1; c.pitch = t.ias > 50 ? 0.6 : 0; c.yaw = tgt ? clamp(hdgErr / 25, -1, 1) : 0; }
      else if (type === 'dock') { const vt = clamp(dist / 15, 1.2, 8); c.throttle = clamp((vt - fm.speed) * 0.15 + 0.12, 0, 0.5); c.brake = fm.speed > vt + 1 ? 1 : 0; }
      else { c.throttle = 0; c.brake = 1; }
      return c;
    }
    let altTgt = 150, wantVs;
    if (type === 'rings' && tgt) altTgt = tgt.y;
    if (type === 'land') {
      const glide = Math.max(0, (dist - 200) * 0.07);
      altTgt = Math.min(150, glide);
      c.flaps = dist < 2500 ? 2 : 0;
      c.throttle = dist < 2500 ? clamp(0.3 + (60 - t.ias) / 25, 0, 1) : 0.6;
    }
    const agl = fm.pos.y;
    wantVs = clamp((altTgt - agl) * 3.28 * 12, -700, 900);
    if (type === 'land' && agl < 12) { wantVs = -120; c.throttle = 0.05; }
    c.pitch = clamp((wantVs - t.vsFpm) / 450, -1, 1);
    const maxBank = agl < 40 ? 6 : 30;
    const bank = clamp(hdgErr * 1.2, -maxBank, maxBank);
    c.roll = clamp((bank - t.roll) / 15, -1, 1);
    if (type === 'takeoff') { c.throttle = 1; c.flaps = 1; c.roll = clamp(-t.roll / 15, -1, 1); }
    return c;
  };
  g.start(${sortie});
})()`);

let lastStage = -1;
for (let k = 0; k < 200; k++) {
  const r = await ev(`(() => {
    const g = window.__ash;
    for (let i = 0; i < 150 && g.state === 'flying'; i++) g.step(1 / 30);
    const t = g.fm.telemetry();
    return { state: g.state, stage: g.runner.stageIndex, label: g.runner.stage?.label, x: Math.round(g.fm.pos.x), z: Math.round(g.fm.pos.z), alt: Math.round(g.fm.pos.y), ias: Math.round(t.ias), surf: g.fm.onSurface, egt: Math.round(g.systems.egt), fuel: Math.round(g.systems.fuel), time: Math.round(g.runner.time), score: g.runner.score, pax: g.runner.passengers, popups: g.runner.popups.map(p => p.text).join(' | '), result: g.runner.result };
  })()`);
  if (!r) break;
  if (r.stage !== lastStage || k % 4 === 0 || r.state !== 'flying') console.log(JSON.stringify(r));
  lastStage = r.stage;
  if (r.state !== 'flying') break;
}
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
ws.close(); spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }); process.exit(0);

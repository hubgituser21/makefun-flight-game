// Flies whole sorties in headless Edge with the test autopilot in autopilot-page.js. Physics is
// stepped directly, so a five-minute sortie takes seconds. Needs `node serve.ts`.
// Run: node tools/autofly.mjs [all | 1,3,5] [decision option 1|2] [-v]
// REALTIME=1 lets the game's own frame loop fly instead (slow: real minutes); STEPS=n sets the
// frames stepped between log lines.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderFlags, RENDER_MODE, RENDERER_PROBE, launchEdge } from './edge-render.mjs';
const arg = process.argv[2] ?? 'all';
const sorties = arg === 'all' ? [0, 1, 2, 3, 4, 5, 6] : arg.split(',').map((n) => Number(n) - 1);
const pick = Number(process.argv[3] ?? 1) - 1;
const verbose = process.argv.includes('-v');
const port = 9300 + Math.floor(Math.random() * 200);
const { edge } = launchEdge({ prefix: 'fly-', port, size: '640,400' });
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

const pilot = readFileSync(new URL('./autopilot-page.js', import.meta.url), 'utf8').replace('const pick = PICK;', `const pick = ${pick};`);
await ev(pilot);
if (process.env.STEPS) await ev(`globalThis.STEPS = ${process.env.STEPS}; 0`);
if (process.env.REALTIME) await ev('globalThis.REALTIME = true; 0');
const results = [];
for (const sortie of sorties) {
  await ev(`window.__ash.start(${sortie}); 0`);
  let last = '';
  console.log(`--- sortie ${sortie + 1}, decision option ${pick + 1}`);
  for (let k = 0; k < 400 * 150 / Number(process.env.STEPS ?? 150); k++) {
    const r = await ev(`(() => {
      const g = window.__ash;
      if (!globalThis.REALTIME) for (let i = 0; i < (globalThis.STEPS ?? 150) && g.state === 'flying'; i++) g.step(1 / 30);
      const t = g.fm.telemetry();
      return { state: g.state, stage: g.runner.stageIndex, label: g.runner.stage?.label, mode: window.__ap.mode, dbg: window.__ap.dbg, note: window.__ap.note, x: Math.round(g.fm.pos.x), z: Math.round(g.fm.pos.z), alt: Math.round(g.fm.pos.y), ias: Math.round(t.ias), roll: Math.round(t.roll), hdg: Math.round(t.heading), surf: g.fm.onSurface, egt: Math.round(g.systems.egt), fuel: Math.round(g.systems.fuel), time: Math.round(g.runner.time), score: g.runner.score, progress: g.runner.stage?.progress, popups: g.runner.popups.map((p) => p.text).join(' | '), result: g.runner.result };
    })()`);
    if (!r) break;
    if (process.env.REALTIME) await sleep(5000);
    const key = `${r.stage} ${r.mode} ${r.note} ${r.progress} ${r.popups}`;
    if (verbose || key !== last || r.state !== 'flying') console.log(verbose ? JSON.stringify(r) : JSON.stringify(r).slice(0, 400));
    last = key;
    if (r.state !== 'flying') { results.push({ sortie: sortie + 1, ...r }); break; }
  }
}
console.log('=== summary');
for (const r of results) console.log(`sortie ${r.sortie}: ${r.result?.won ? 'WON' : 'LOST'} ${r.result?.reason ?? ''} medal=${r.result?.medal ?? '-'} score=${r.score} time=${r.time}s fuel=${r.fuel}`);
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
ws.close(); process.exit(0);

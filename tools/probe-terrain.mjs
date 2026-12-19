// Prints terrain height and surface kind at the map's key points, to place sorties safely.
import { heightAt, surfaceAt } from '../game/src/terrain.js';
import { LAGOONS, DOCKS, RUNWAYS, VILLAGES, runwayPoint } from '../game/src/world-map.js';
const pts = process.argv.slice(2).map((s) => s.split(',').map(Number));
const show = (label, x, z) => console.log(label.padEnd(26), String(Math.round(x)).padStart(6), String(Math.round(z)).padStart(6), heightAt(x, z).toFixed(1).padStart(8), surfaceAt(x, z).kind);
for (const l of LAGOONS) show('lagoon ' + l.id, l.x, l.z);
for (const d of DOCKS) show('dock ' + d.id, d.x, d.z);
for (const v of VILLAGES) show('village ' + v.id, v.x, v.z);
for (const r of RUNWAYS) for (const a of [-1, 0, 1]) { const p = runwayPoint(r, a * r.length / 2); show(`rw ${r.id} ${a}`, p.x, p.z); }
for (const [x, z] of pts) show('pt', x, z);

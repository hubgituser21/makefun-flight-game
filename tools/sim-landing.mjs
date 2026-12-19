// Headless check of the flight model: short final to Lontar Field, idle power, gentle flare.
// Prints the descent and the touchdown/roll-out events. Run: node tools/sim-landing.mjs
globalThis.performance ??= { now: () => Date.now() };
const { FlightModel } = await import('../game/src/flight-model.js');
const { AircraftSystems } = await import('../game/src/damage-fuel.js');

function run(label, pose, ctlAt, seconds = 40) {
  const fm = new FlightModel();
  const sys = new AircraftSystems();
  fm.reset(pose);
  const dt = 1 / 120;
  let log = [];
  for (let i = 0; i < seconds / dt; i++) {
    const t = i * dt;
    const tel = fm.telemetry();
    const ctl = { pitch: 0, roll: 0, yaw: 0, throttle: 0.2, flaps: 2, brake: 0, ...ctlAt(t, tel, fm) };
    fm.fuelMass = sys.fuel * 0.72;
    fm.step(dt, ctl, { power: sys.power, wingDamageL: 0, wingDamageR: 0, dragPenalty: sys.dragPenalty });
    sys.update(dt, fm.rpm, 0, fm.onSurface === 'water');
    for (const e of fm.events.splice(0)) log.push(`${t.toFixed(1)}s EVENT ${JSON.stringify(e)}`);
    if (i % 240 === 0) log.push(`${t.toFixed(1)}s ias ${tel.ias.toFixed(0)}kt alt ${(fm.pos.y).toFixed(1)}m vs ${tel.vsFpm.toFixed(0)} pitch ${tel.pitch.toFixed(1)} surf ${fm.onSurface || '-'}`);
    if (fm.crashed) { log.push(`CRASH: ${fm.crashReason}`); break; }
  }
  console.log(`--- ${label}\n` + log.join('\n'));
}

const h = (55 * Math.PI) / 180, dx = Math.sin(h), dz = -Math.cos(h);
const from = 900;
run('lontar final', { x: -4300 - dx * from, y: 18 + 40, z: 3050 - dz * from, heading: 55, speed: 34, pitch: -2, throttle: 0.25, flaps: 2 },
  (t, tel, fm) => {
    const agl = fm.pos.y - 18;
    const wantVs = agl > 8 ? -380 : -120;
    return { pitch: Math.max(-1, Math.min(1, (wantVs - tel.vsFpm) / 400)), throttle: agl > 8 ? 0.25 : 0.05, brake: fm.onSurface ? 1 : 0 };
  });
run('water landing seruni bay', { x: 700, y: 30, z: 3300, heading: 0, speed: 33, pitch: -2, throttle: 0.2, flaps: 2 },
  (t, tel, fm) => {
    const agl = fm.pos.y;
    const wantVs = agl > 6 ? -350 : -100;
    return { pitch: Math.max(-1, Math.min(1, (wantVs - tel.vsFpm) / 400)), throttle: agl > 6 ? 0.2 : 0.0 };
  });
run('takeoff from water', { x: 700, y: 0, z: 3200, heading: 0, speed: 0, throttle: 1, flaps: 1 },
  (t, tel, fm) => ({ throttle: 1, flaps: 1, pitch: tel.ias > 52 ? 0.5 : 0 }), 30);
{
  const { SORTIES } = await import('../game/src/missions.js');
  run('takeoff from Lontar runway (sortie 2 start)', { ...SORTIES[1].start, throttle: 1, flaps: 1 },
    (t, tel) => ({ throttle: 1, flaps: 1, pitch: tel.ias > 50 ? 0.5 : 0 }), 24);
}

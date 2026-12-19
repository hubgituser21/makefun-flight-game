// Ash Runners of Nusa Seruni: boot, world assembly, the game loop (fixed-step flight physics,
// systems, sortie logic, camera, effects, sound), the HUD frame, the campaign / flying / debrief
// state machine, and the ?shot= screenshot mode.
import * as THREE from 'three';
import { buildIslandMeshes } from './terrain.js';
import { buildOcean, buildSky, buildLights, applyMood, animateOcean, followSun } from './ocean-sky.js';
import { buildIslandProps } from './island-props.js';
import { buildRunways } from './rings-and-runways.js';
import { AshSystem } from './volcano-ash.js';
import { buildAircraft } from './aircraft-mesh.js';
import { FlightModel, MS_TO_KT } from './flight-model.js';
import { AircraftSystems } from './damage-fuel.js';
import { MissionRunner } from './mission-runner.js';
import { SORTIES } from './missions.js';
import { DecisionBox } from './decisions.js';
import { RadioChannel } from './radio-dialogue.js';
import { Effects } from './effects.js';
import { ChaseCamera } from './camera-chase.js';
import { Input } from './input.js';
import { FlightAudio } from './audio.js';
import { Campaign } from './campaign.js';
import { HudPanels } from './hud-panels.js';
import { Minimap } from './minimap.js';
import { drawSpeedTape, drawAltTape, drawHeadingTape, drawFlightPath, drawObjective, drawPopups } from './hud-tapes.js';
import { drawGaugePanel } from './gauge-panel.js';
import { SHOTS } from './shots.js';
import { headingOf } from './world-map.js';

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const shot = shotName ? SHOTS[shotName] : null;
const PHYSICS_DT = 1 / 120;

// ---------- Renderer and world ----------
const canvas = document.getElementById('scene');
const hudCanvas = document.getElementById('hud-canvas');
const hud = hudCanvas.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !!shot, powerPreference: 'high-performance' });
renderer.setPixelRatio(shot ? 1 : Math.min(window.devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, 16 / 10, 1, 90000);
const sky = buildSky();
scene.add(sky);
const lights = buildLights(scene);
const ocean = buildOcean();
scene.add(ocean, buildIslandMeshes());
const props = buildIslandProps();
scene.add(props, buildRunways());
const world = { scene, sky, lights };
const ash = new AshSystem(scene);
const aircraft = buildAircraft();
scene.add(aircraft.root);

const fm = new FlightModel();
const systems = new AircraftSystems();
const radio = new RadioChannel();
const decisions = new DecisionBox();
const effects = new Effects(scene);
const audio = new FlightAudio();
const input = new Input(canvas);
const chase = new ChaseCamera(camera);
const campaign = new Campaign(shot ? null : window.localStorage);
const panels = new HudPanels();
const minimap = new Minimap();
const runner = new MissionRunner({ scene, fm, systems, ash, radio, decisions, effects, audio });

const screens = {
  campaign: document.getElementById('screen-campaign'),
  debrief: document.getElementById('screen-debrief'),
  pause: document.getElementById('screen-pause'),
};
const hudLayer = document.getElementById('hud');

let state = 'campaign';
let sortieIndex = 0;
let time = 0;
let endTimer = 0;
let bombClock = 0;
let lastResult = null;
let earned = 0;
let speedHistory = [];
let view = { w: 1280, h: 800, s: 1, vw: 1280, vh: 800 };

// ---------- Layout ----------
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  hudCanvas.width = w;
  hudCanvas.height = h;
  const s = Math.min(w / 1280, h / 800);
  view = { w, h, s, vw: w / s, vh: h / s };
  for (const el of [hudLayer, screens.campaign, screens.debrief, screens.pause]) {
    el.style.width = `${view.vw}px`;
    el.style.height = `${view.vh}px`;
    el.style.transform = `scale(${s})`;
  }
}
window.addEventListener('resize', resize);
resize();

// ---------- State changes ----------
function showScreen(name) {
  for (const [k, el] of Object.entries(screens)) el.classList.toggle('show', k === name);
  hudLayer.classList.toggle('hidden', name === 'campaign' || name === 'debrief');
}

function openCampaign() {
  state = 'campaign';
  campaign.renderBoard(screens.campaign);
  showScreen('campaign');
  radio.clear();
  decisions.active = null;
}

function startSortie(index) {
  sortieIndex = index;
  const s = SORTIES[index];
  runner.start(s, campaign.data.upgrades);
  applyMood(world, s.mood, s.ashfall * 0.6);
  input.throttle = s.start.throttle ?? 0.6;
  input.flaps = 0;
  chase.snap(fm);
  state = 'flying';
  endTimer = 0;
  bombClock = 0;
  showScreen(null);
}

function endSortie() {
  lastResult = { ...runner.result, decisions: decisions.history.slice() };
  decisions.history.length = 0;
  earned = campaign.record(sortieIndex, lastResult);
  campaign.renderDebrief(screens.debrief, sortieIndex, lastResult, earned);
  state = 'debrief';
  showScreen('debrief');
}

function setPause(on) {
  state = on ? 'paused' : 'flying';
  screens.pause.innerHTML = on
    ? '<div class="debrief" style="top:200px;text-align:center"><h1>PAUSED</h1><div class="press"><kbd>P</kbd> RESUME · <kbd>R</kbd> RESTART SORTIE · <kbd>ESC</kbd> CAMPAIGN · <kbd>M</kbd> SOUND</div></div>'
    : '';
  showScreen(on ? 'pause' : null);
}

ash.onBombImpact = (p) => {
  effects.explosion(p, p.y < 1);
  const d = p.distanceTo(fm.pos);
  if (state === 'flying' && d < 70) {
    systems.damage(['wingL', 'wingR', 'floats', 'tail', 'engine'][Math.floor(Math.random() * 5)], 25 * (1 - d / 70));
    runner.popups.push({ text: 'LAVA BOMB HIT', age: 0, bad: true });
  }
};

// ---------- Input per state ----------
function handleKeys() {
  if (state === 'campaign') {
    for (const code of input.pressed) if (campaign.handleKey(code)) {
      audio.start();
      startSortie(campaign.selected);
      return;
    }
    if (input.pressed.size) campaign.renderBoard(screens.campaign);
    return;
  }
  if (state === 'debrief') {
    if (input.hit('Enter') && lastResult?.won && sortieIndex + 1 < SORTIES.length) startSortie(sortieIndex + 1);
    else if (input.hit('KeyR')) startSortie(sortieIndex);
    else if (input.hit('Escape')) openCampaign();
    return;
  }
  if (state === 'paused') {
    if (input.hit('KeyP') || input.hit('Enter')) setPause(false);
    else if (input.hit('KeyR')) startSortie(sortieIndex);
    else if (input.hit('Escape')) openCampaign();
    if (input.hit('KeyM')) audio.toggleMute();
    return;
  }
  if (input.hit('KeyP') || (input.hit('Escape') && !runner.result)) return setPause(true);
  if (input.hit('Escape')) return openCampaign();
  if (input.hit('KeyR') && runner.result) return startSortie(sortieIndex);
  if (input.hit('Space')) runner.dropCrate();
  if (input.hit('Digit1')) decisions.pick(0);
  if (input.hit('Digit2')) decisions.pick(1);
  if (input.hit('KeyC')) chase.cycle();
  if (input.hit('KeyM')) audio.toggleMute();
}

// ---------- Simulation ----------
/** Ash radar: look down the flight path so the banner warns before the engine starts to cook. */
function scanAshAhead() {
  systems.ashAheadM = 0;
  if (systems.inAsh > 0.12 || fm.onSurface || fm.speed < 5) return;
  const dir = fm.vel.clone().normalize();
  const probe = new THREE.Vector3();
  for (const d of [150, 300, 450, 600, 750, 900]) {
    if (ash.densityAt(probe.copy(fm.pos).addScaledVector(dir, d)) > 0.25) {
      systems.ashAheadM = d;
      return;
    }
  }
}

function stepFlight(dt) {
  const ctl = input.controls(dt);
  fm.framePos.copy(fm.pos);
  let remaining = dt;
  while (remaining > 1e-6) {
    const h = Math.min(PHYSICS_DT, remaining);
    remaining -= h;
    fm.fuelMass = systems.fuel * 0.72;
    fm.step(h, ctl, {
      power: systems.power,
      wingDamageL: 1 - systems.health.wingL / 100,
      wingDamageR: 1 - systems.health.wingR / 100,
      dragPenalty: systems.dragPenalty,
    });
    systems.update(h, fm.rpm, ash.densityAt(fm.pos), fm.onSurface === 'water');
    if (ctl.crank && systems.crank(h)) runner.popups.push({ text: 'ENGINE RESTARTED', age: 0 });
  }
  scanAshAhead();
  decisions.update(dt);
  radio.update(dt);
  const status = runner.update(dt);
  if (runner.sortie.bombs && !runner.result) {
    bombClock -= dt;
    if (bombClock <= 0) {
      ash.launchBomb();
      bombClock = 1.1 + Math.random() * 1.2;
    }
    if (ash.nearestBomb(fm.pos) < 14) {
      systems.damage('wingL', 30);
      runner.popups.push({ text: 'DIRECT HIT', age: 0, bad: true });
    }
  }
  if (status !== 'flying') {
    endTimer += dt;
    if (endTimer > (status === 'won' ? 2.5 : 4)) endSortie();
  }
  // Wake and spray while on the water; dust on strips.
  if (fm.onSurface === 'water' && fm.speed > 3 && Math.random() < 0.6) {
    const back = fm.forward(new THREE.Vector3()).multiplyScalar(-3);
    effects.wake(new THREE.Vector3(fm.pos.x + back.x, 0.3, fm.pos.z + back.z));
  }
  speedHistory.push(fm.speed * MS_TO_KT);
  if (speedHistory.length > 30) speedHistory.shift();
}

function poseAircraft(dt) {
  aircraft.root.position.copy(fm.pos);
  aircraft.root.quaternion.copy(fm.quat);
  aircraft.root.visible = !(runner.result && !runner.result.won);
  aircraft.animate({ pitch: input.axes.pitch, roll: input.axes.roll, yaw: input.axes.yaw, flaps: fm.flaps, rpm: fm.rpm, cargo: runner.cargo > 0, landingLight: runner.sortie?.mood === 'dusk' }, dt, time);
}

// ---------- HUD ----------
const _p = new THREE.Vector3();

function project(x, y, z) {
  _p.set(x, y, z).project(camera);
  const behind = _p.z > 1;
  const sx = ((_p.x + 1) / 2) * view.vw;
  const sy = ((1 - _p.y) / 2) * view.vh;
  const onScreen = !behind && sx > 40 && sx < view.vw - 40 && sy > 60 && sy < view.vh - 220;
  return { x: behind ? view.vw - sx : sx, y: behind ? view.vh : sy, onScreen };
}

function drawHud() {
  hud.setTransform(1, 0, 0, 1, 0, 0);
  hud.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
  if (state === 'campaign' || state === 'debrief') return;
  hud.setTransform(view.s, 0, 0, view.s, 0, 0);
  const { vw, vh } = view;
  const tel = fm.telemetry();
  const target = runner.target();
  const bug = target ? headingOf(target.x - fm.pos.x, target.z - fm.pos.z) : null;
  // Ash haze over the whole picture when inside a cloud.
  if (systems.inAsh > 0.05) {
    hud.fillStyle = `rgba(110,92,78,${Math.min(0.26, systems.inAsh * 0.4)})`;
    hud.fillRect(0, 0, vw, vh);
    const vg = hud.createRadialGradient(vw / 2, vh / 2, vh * 0.2, vw / 2, vh / 2, vh * 0.85);
    vg.addColorStop(0, 'rgba(60,40,30,0)');
    vg.addColorStop(1, `rgba(60,30,20,${Math.min(0.6, systems.inAsh * 0.7)})`);
    hud.fillStyle = vg;
    hud.fillRect(0, 0, vw, vh);
  }
  const trend = speedHistory.length > 10 ? (speedHistory[speedHistory.length - 1] - speedHistory[0]) / (speedHistory.length * 0.016) / 6 : 0;
  drawHeadingTape(hud, vw / 2, 10, 560, tel.heading, bug);
  drawSpeedTape(hud, 362, 350, 214, tel.ias, { trend, stallKt: fm.flaps === 2 ? 45 : fm.flaps === 1 ? 50 : 55 });
  drawAltTape(hud, vw - 410, 350, 214, tel.altFt, tel.vsFpm, tel.aglFt);
  if (fm.speed > 5) {
    const v = fm.vel.clone().normalize().multiplyScalar(300).add(fm.pos);
    const s = project(v.x, v.y, v.z);
    if (s.onScreen) drawFlightPath(hud, s.x, s.y, tel.stalled ? '#ff4a3a' : '#5dff9a');
  }
  if (target) {
    const dist = Math.hypot(target.x - fm.pos.x, (target.y ?? 0) - fm.pos.y, target.z - fm.pos.z);
    drawObjective(hud, vw, vh, project(target.x, (target.y ?? 0) + (target.ring ? 0 : 8), target.z), target.label, dist);
  }
  if (runner.stage?.type === 'drop' && runner.cargo > 0) {
    const p = runner.predictDrop();
    const s = project(p.x, p.y, p.z);
    if (s.onScreen) {
      hud.strokeStyle = '#ff8a2a';
      hud.lineWidth = 3;
      hud.beginPath();
      hud.arc(s.x, s.y, 12, 0, Math.PI * 2);
      hud.moveTo(s.x - 20, s.y);
      hud.lineTo(s.x + 20, s.y);
      hud.moveTo(s.x, s.y - 20);
      hud.lineTo(s.x, s.y + 20);
      hud.stroke();
      hud.fillStyle = '#ffd27a';
      hud.font = 'bold 15px Arial';
      hud.fillText('CRATE WILL LAND', s.x, s.y + 34);
    }
  }
  const rings = [];
  for (const st of runner.stages) if (st.course && st.enabled) st.course.rings.forEach((r, i) => rings.push({ x: r.x, z: r.z, passed: r.passed, next: st === runner.stage && i === st.course.next }));
  minimap.draw(hud, vw - 114, 112, 100, {
    pos: fm.pos,
    heading: tel.heading,
    target,
    rings,
    clouds: ash.clouds,
    zones: effects.markers,
  });
  drawGaugePanel(hud, vw, vh, { ...tel, egt: systems.egt, fuel: systems.fuelFraction, fuelL: systems.fuel, bug }, time);
  drawPopups(hud, vw, vh, runner.popups);
  // Throttle and flaps quadrant next to the speed tape.
  hud.fillStyle = 'rgba(8,16,24,0.7)';
  hud.fillRect(356, 572, 104, 26);
  hud.fillStyle = '#ffb21e';
  hud.fillRect(360, 588, fm.throttle * 96, 6);
  hud.fillStyle = '#e9f3f7';
  hud.font = 'bold 14px Arial';
  hud.textAlign = 'left';
  hud.textBaseline = 'middle';
  hud.fillText(`THR ${Math.round(fm.throttle * 100)}%  ${['FLAP UP', 'FLAP 15', 'FLAP 30'][fm.flaps]}`, 362, 580);
  if (input.mouse.active) {
    const mx = ((input.mouse.x + 1) / 2) * vw;
    const my = ((input.mouse.y + 1) / 2) * vh;
    hud.strokeStyle = '#ffffff';
    hud.lineWidth = 2;
    hud.beginPath();
    hud.arc(mx, my, 10, 0, Math.PI * 2);
    hud.stroke();
  }
  panels.update({ runner, systems, tel, radioView: radio.view(), decisions, sortieIndex, time });
}

// ---------- Main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;
  handleKeys();
  if (state === 'flying') stepFlight(dt);
  if (state === 'flying' || state === 'paused' || state === 'debrief') {
    poseAircraft(state === 'flying' ? dt : 0);
    if (state !== 'paused') chase.update(fm, dt);
  } else {
    chase.orbit(new THREE.Vector3(0, 700, 0), time * 0.25 + 3, 5200, 900);
  }
  const focus = state === 'campaign' ? new THREE.Vector3(0, 0, 2000) : fm.pos;
  ash.update(state === 'paused' ? 0 : dt, time, camera, state === 'flying' ? fm.pos : null);
  effects.update(dt, time);
  animateOcean(ocean, time);
  followSun(world, focus);
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
  drawHud();
  audio.update(dt, fm.telemetry(), systems, state);
  input.endFrame();
  requestAnimationFrame(frame);
}

// ---------- Screenshot mode ----------
function renderShot() {
  const preset = shot;
  sortieIndex = preset.sortie;
  if (preset.screen === 'campaign') {
    campaign.data = { ...campaign.data, ...preset.progress };
    campaign.selected = preset.sortie;
    state = 'campaign';
    applyMood(world, 'morning', 0.1);
    ash.eruption = 0.9;
    ash.setClouds([]);
    for (let i = 0; i < 200; i++) ash.update(0.1, i * 0.1, camera, null);
    const o = preset.orbit;
    camera.position.set(o.x + Math.cos(o.t) * o.radius, o.height, o.z + Math.sin(o.t) * o.radius);
    camera.lookAt(o.x + 1400, 250, o.z + 600);
    campaign.renderBoard(screens.campaign);
    showScreen('campaign');
    followSun(world, new THREE.Vector3(0, 0, 0));
    sky.position.copy(camera.position);
    renderer.render(scene, camera);
    drawHud();
    return;
  }
  const s = SORTIES[preset.sortie];
  runner.start(s, {});
  applyMood(world, s.mood, s.ashfall * 0.6);
  runner.jumpToStage(preset.stage);
  if (preset.passRings) {
    const c = runner.stage.course;
    for (let i = 0; i < preset.passRings; i++) c.rings[i].passed = true;
    c.next = preset.passRings;
    runner.stage.progress = `${preset.passRings}/${c.total}`;
  }
  runner.time = preset.time;
  runner.score = preset.score;
  fm.reset(preset.pose);
  input.flaps = preset.pose.flaps;
  input.throttle = preset.pose.throttle;
  fm.throttle = fm.rpm = preset.pose.throttle;
  fm.flaps = preset.pose.flaps;
  systems.fuel = (preset.systems.fuel / 100) * systems.capacity;
  systems.egt = preset.systems.egt;
  Object.assign(systems.health, preset.systems.health);
  systems.update(0.0001, fm.rpm, ash.densityAt(fm.pos), fm.onSurface === 'water');
  scanAshAhead();
  if (preset.boardTimer) runner.boardTimer = preset.boardTimer;
  radio.sayNow(...preset.radio);
  if (preset.decision !== undefined) {
    decisions.open(s.decisions[preset.decision], () => {}, 18);
    decisions.timeLeft = preset.decisionTime;
  }
  state = 'flying';
  showScreen(null);
  for (const c of runner.courses) c.refresh(1.2);
  for (let i = 0; i < 240; i++) {
    ash.update(1 / 30, i / 30, camera, fm.pos);
    effects.update(1 / 30, i / 30);
  }
  effects.setBeacon(runner.target());
  poseAircraft(0.016);
  if (preset.camera?.view !== undefined) chase.view = preset.camera.view;
  chase.snap(fm);
  for (let i = 0; i < 30; i++) chase.update(fm, 1 / 30);
  const debugCam = params.get('cam');
  if (debugCam) {
    const [x, y, z, lx, ly, lz] = debugCam.split(',').map(Number);
    camera.position.set(x, y, z);
    camera.up.set(0, 1, 0);
    camera.lookAt(lx, ly, lz);
  }
  followSun(world, fm.pos);
  sky.position.copy(camera.position);
  animateOcean(ocean, preset.time);
  renderer.render(scene, camera);
  drawHud();
}

// Read-only handle for play-testing from the browser console.
window.__ash = { fm, systems, runner, input, decisions, start: (i) => startSortie(i), step: (dt) => stepFlight(dt), get state() { return state; } };

document.getElementById('loading').classList.add('hide');
if (shot) {
  renderShot();
  renderShot();
  window.__shotReady = true;
} else {
  openCampaign();
  input.onAnyKey = () => audio.start();
  requestAnimationFrame(frame);
}

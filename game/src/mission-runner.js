// Runs one sortie: advances its stages (ring gates, take-off, reach, drop, land, stop, dock, board,
// escape the ash), fires its decisions, events and radio calls, flies the supply crates, grades
// every landing, and scores the sortie into a medal.
import * as THREE from 'three';
import { RingCourse } from './rings-and-runways.js';
import { runwayById, lagoonById, runwayPoint } from './world-map.js';
import { heightAt, surfaceAt } from './terrain.js';
import { buildDropCrate } from './aircraft-mesh.js';
import { M_TO_FT } from './flight-model.js';

const PASSENGER_KG = 75;
const CRATE_KG = 60;

/** Does a touchdown satisfy a landing target? */
function touchdownMatches(target, td) {
  if (target.any) return target.any.some((t) => touchdownMatches(t.startsWith('runway:') ? { runway: t.slice(7) } : { lagoon: t.slice(7) }, td));
  if (target.runway) return td.kind === 'runway' && td.runway === target.runway;
  if (target.lagoon) {
    const lg = lagoonById(target.lagoon);
    return td.kind === 'water' && Math.hypot(td.x - lg.x, td.z - lg.z) < lg.r * 1.25;
  }
  return td.kind !== 'land';
}

function targetPoint(target) {
  if (target.any) return targetPoint(target.any[0].startsWith('runway:') ? { runway: target.any[0].slice(7) } : { lagoon: target.any[0].slice(7) });
  if (target.runway) {
    const rw = runwayById(target.runway);
    const p = runwayPoint(rw, -rw.length * 0.3);
    return { x: p.x, z: p.z, y: rw.elev, r: 40, label: rw.name, noBeacon: true };
  }
  const lg = lagoonById(target.lagoon);
  return { x: lg.x, z: lg.z, y: 0, r: lg.r, label: lg.name };
}

/** Landing grade from sink rate (ft/min) and, on a strip, where the wheels met it. */
export function gradeLanding(td) {
  const fpm = td.vs * 196.85;
  let grade = fpm < 140 ? 'BUTTER' : fpm < 280 ? 'SMOOTH' : fpm < 480 ? 'FIRM' : 'HARD';
  let score = fpm < 140 ? 500 : fpm < 280 ? 400 : fpm < 480 ? 250 : 100;
  let note = `${Math.round(fpm)} ft/min`;
  if (td.kind === 'runway') {
    const rw = runwayById(td.runway);
    const s = surfaceAt(td.x, td.z);
    const fromThreshold = (s.along ?? 0) + rw.length / 2;
    note += `, ${Math.round(fromThreshold)} m from threshold`;
    if (fromThreshold > rw.length * 0.45) {
      score -= 120;
      grade += ' / LONG';
    }
    if (Math.abs(s.across ?? 0) > rw.width * 0.3) {
      score -= 60;
      grade += ' / OFF-CENTRE';
    }
  }
  return { grade, score: Math.max(score, 50), note };
}

export class MissionRunner {
  constructor(ctx) {
    this.ctx = ctx;
    this.courses = [];
    this.crates = [];
  }

  start(sortie, upgrades = {}) {
    const { scene, fm, systems, ash, radio, effects } = this.ctx;
    this.cleanup();
    this.sortie = sortie;
    this.upgrades = upgrades;
    this.time = 0;
    this.score = 0;
    this.log = [];
    this.flags = {};
    this.stageIndex = 0;
    this.stageTime = 0;
    this.result = null;
    this.landings = [];
    this.passengers = 0;
    this.cargo = sortie.cargo ?? 0;
    this.drops = [];
    this.dockAt = null;
    this.escapeTimer = 0;
    this.boardTimer = 0;
    this.firedDecisions = new Set();
    this.firedEvents = new Set();
    this.stages = sortie.stages.map((s) => ({ ...s, enabled: s.enabled !== false, state: 'todo', progress: '' }));
    this.landTargetOverride = null;
    this.popups = [];
    systems.reset({ fuel: sortie.fuel, upgrades });
    if (sortie.egt) systems.egt = sortie.egt;
    fm.reset(sortie.start);
    fm.thrustScale = systems.powerBoost;
    fm.hardLandingLimit = 3.4 * systems.floatStrength;
    fm.fuelMass = systems.fuel * 0.72;
    fm.extraMass = this.cargo * CRATE_KG;
    fm.clBonus = upgrades.stol ? 0.12 : 0;
    ash.eruption = sortie.eruption;
    ash.ambientAshfall = sortie.ashfall;
    ash.setClouds(sortie.clouds ?? []);
    radio.clear();
    effects.clear();
    // Ring courses: every ring stage is built up front so the next gates are always in view.
    this.stages.forEach((st) => {
      if (st.type === 'rings') {
        st.course = new RingCourse(scene, st.rings);
        st.course.group.visible = st.enabled;
        this.courses.push(st.course);
      }
    });
    const villagers = scene.getObjectByName('villagers-seruni');
    if (villagers) villagers.visible = true;
    this.say('start');
    this.enterStage(this.firstEnabled(0));
  }

  cleanup() {
    for (const c of this.courses) c.dispose(this.ctx.scene);
    this.courses = [];
    for (const c of this.crates) this.ctx.scene.remove(c.mesh);
    this.crates = [];
  }

  say(key) {
    const line = this.sortie.radio?.[key];
    if (line) this.ctx.radio.say(line[0], line[1]);
  }

  firstEnabled(from) {
    let i = from;
    while (i < this.stages.length && !this.stages[i].enabled) {
      this.stages[i].state = 'skipped';
      i++;
    }
    return i;
  }

  get stage() {
    return this.stages[this.stageIndex] ?? null;
  }

  enterStage(i) {
    this.stageIndex = i;
    this.stageTime = 0;
    const st = this.stage;
    if (!st) return this.finish(true);
    st.state = 'active';
    if (i > 0) this.say(`stage:${i}`);
    if (st.type === 'drop') this.ctx.effects.setSmokeMarkers(st.zones.map((z) => ({ ...z, hit: false })));
    this.checkDecisions(`stage:${i}`);
  }

  completeStage(bonus = 0, why = '') {
    const st = this.stage;
    st.state = 'done';
    if (bonus) this.addScore(bonus, why);
    this.ctx.audio?.chime(2);
    this.enterStage(this.firstEnabled(this.stageIndex + 1));
  }

  addScore(n, why) {
    this.score += n;
    if (why) this.popups.push({ text: `+${n} ${why}`, age: 0 });
  }

  /** Apply a decision option's effect. */
  applyEffect(e) {
    if (e.score) this.flags.pendingScore = (this.flags.pendingScore ?? 0) + e.score;
    if (e.flag) this.flags[e.flag] = true;
    if (e.disableGroup) {
      for (const st of this.stages) {
        if (st.group === e.disableGroup) {
          st.enabled = false;
          if (st.course) st.course.group.visible = false;
          if (st.state !== 'done') st.state = 'skipped';
        }
      }
      if (this.stage && !this.stage.enabled) this.enterStage(this.firstEnabled(this.stageIndex));
    }
    if (e.enableGroup) {
      for (const st of this.stages) {
        if (st.group === e.enableGroup) {
          st.enabled = true;
          st.state = 'todo';
          if (st.course) st.course.group.visible = true;
        }
      }
      if (this.stage && this.stages.indexOf(this.stage) > this.stages.findIndex((s) => s.group === e.enableGroup)) {
        this.enterStage(this.stages.findIndex((s) => s.group === e.enableGroup));
      }
    }
    if (e.skipStage) {
      const st = this.stages.find((s) => s.type === e.skipStage && s.state !== 'done');
      if (st) {
        st.enabled = false;
        st.state = 'skipped';
        this.ctx.effects.setSmokeMarkers([]);
        if (st === this.stage) this.enterStage(this.firstEnabled(this.stageIndex + 1));
      }
    }
    if (e.landTarget) {
      this.landTargetOverride = e.landTarget;
      const land = this.stages.find((s) => s.type === 'land');
      if (land) land.label = e.landTarget.runway ? 'Glide to the Batu Hitam strip' : 'Ditch in Sari Lagoon';
    }
    if (e.passengers) this.flags.passengers = e.passengers;
  }

  checkDecisions(trigger) {
    const { decisions, systems, radio } = this.ctx;
    for (const [i, d] of (this.sortie.decisions ?? []).entries()) {
      if (this.firedDecisions.has(i) || decisions.active) continue;
      // Some calls only make sense on one leg (an overheat warning inside the ash gates).
      if (d.during && this.stage?.group !== d.during) continue;
      let fire = false;
      if (d.when === trigger) fire = true;
      else if (d.when.startsWith('fuel<')) fire = systems.fuelFraction < Number(d.when.slice(5)) && this.stage?.type !== 'land';
      else if (d.when.startsWith('time>')) fire = this.time > Number(d.when.slice(5));
      else if (d.when === 'engineOut') fire = systems.engineOut;
      else if (d.when.startsWith('egt>')) fire = systems.egt > Number(d.when.slice(4));
      if (!fire) continue;
      this.firedDecisions.add(i);
      decisions.open(d, (opt) => {
        this.applyEffect(opt.effect ?? {});
        radio.say('ratna', `Copy: ${opt.label.toLowerCase()}.`, 3);
        this.ctx.audio?.chime(1);
      });
    }
  }

  checkEvents() {
    for (const [i, ev] of (this.sortie.events ?? []).entries()) {
      if (this.firedEvents.has(i)) continue;
      if (ev.when.startsWith('time>') && this.time > Number(ev.when.slice(5))) {
        this.firedEvents.add(i);
        if (ev.action === 'seizeEngine') {
          this.ctx.systems.egt = 960;
          this.ctx.systems.killEngine('ash seized the engine');
          this.ctx.systems.restartLocked = true;
        }
      }
    }
  }

  /** Release a crate (SPACE). */
  dropCrate() {
    const { fm, scene } = this.ctx;
    if (this.cargo <= 0 || fm.onSurface || this.stage?.type !== 'drop') return false;
    this.cargo--;
    fm.extraMass = Math.max(0, fm.extraMass - CRATE_KG);
    const mesh = buildDropCrate();
    mesh.position.copy(fm.pos).add(new THREE.Vector3(0, -1.5, 0));
    scene.add(mesh);
    this.crates.push({ mesh, vel: fm.vel.clone(), age: 0, landed: false });
    this.ctx.audio?.thunk();
    return true;
  }

  /** Where a crate dropped now would land (for the drop sight upgrade and the HUD). */
  predictDrop() {
    const { fm } = this.ctx;
    const p = fm.pos.clone();
    const v = fm.vel.clone();
    for (let i = 0; i < 600; i++) {
      const chute = i * 0.05 > 1.2;
      v.y -= 9.81 * 0.05;
      if (chute) {
        v.x *= 0.96;
        v.z *= 0.96;
        v.y = Math.max(v.y, -7);
      }
      p.addScaledVector(v, 0.05);
      if (p.y < Math.max(heightAt(p.x, p.z), 0)) break;
    }
    return p;
  }

  updateCrates(dt) {
    const st = this.stage;
    for (const c of this.crates) {
      if (c.landed) continue;
      c.age += dt;
      const chute = c.age > 1.2;
      c.mesh.getObjectByName('chute').visible = chute;
      c.vel.y -= 9.81 * dt;
      if (chute) {
        c.vel.x *= Math.pow(0.45, dt);
        c.vel.z *= Math.pow(0.45, dt);
        c.vel.y = Math.max(c.vel.y, -7);
      }
      c.mesh.position.addScaledVector(c.vel, dt);
      const ground = Math.max(heightAt(c.mesh.position.x, c.mesh.position.z), 0);
      if (c.mesh.position.y <= ground + 0.4) {
        c.landed = true;
        c.mesh.position.y = ground + 0.4;
        c.mesh.getObjectByName('chute').visible = false;
        this.scoreCrate(c.mesh.position, st);
      }
    }
  }

  scoreCrate(p, st) {
    if (!st || st.type !== 'drop') return;
    let best = null;
    let bestD = Infinity;
    for (const z of this.ctx.effects.markers) {
      if (z.hit) continue;
      const d = Math.hypot(p.x - z.x, p.z - z.z);
      if (d < bestD) {
        bestD = d;
        best = z;
      }
    }
    this.drops.push(bestD);
    if (best && bestD < best.r * 1.6) {
      best.hit = true;
      const pts = Math.round(300 * Math.max(0.3, 1 - bestD / (best.r * 1.6)));
      this.addScore(pts, `DROP ${Math.round(bestD)} m`);
      this.ctx.effects.dust(p, '#ffb070');
    } else {
      this.popups.push({ text: `MISSED BY ${Math.round(bestD)} m`, age: 0, bad: true });
    }
    const hits = this.ctx.effects.markers.filter((m) => m.hit).length;
    st.progress = `${hits}/${st.zones.length}`;
    if (hits === st.zones.length || (this.cargo === 0 && this.crates.every((c) => c.landed))) this.completeStage(0);
  }

  /** The point the HUD arrow, minimap and beacon should lead the pilot to. */
  target() {
    const st = this.stage;
    if (!st) return null;
    if (st.type === 'rings') {
      const r = st.course.current();
      return r ? { x: r.x, y: r.y, z: r.z, r: 20, label: `GATE ${st.course.passedCount + 1}/${st.course.total}`, noBeacon: true, ring: true } : null;
    }
    if (st.type === 'reach') return { x: st.x, z: st.z, y: 0, r: st.r, label: st.label.toUpperCase() };
    if (st.type === 'drop') {
      const m = this.ctx.effects.markers.find((z) => !z.hit);
      return m ? { x: m.x, z: m.z, y: Math.max(heightAt(m.x, m.z), 0), r: m.r, label: 'DROP ZONE', noBeacon: true } : null;
    }
    if (st.type === 'land') return targetPoint(this.landTargetOverride ?? st.target);
    if (st.type === 'dock' || st.type === 'board') {
      const d = st.type === 'dock' ? st : this.stages.slice(0, this.stageIndex).reverse().find((s) => s.type === 'dock');
      return d ? { x: d.x, z: d.z, y: 0, r: d.r ?? 50, label: 'JETTY' } : null;
    }
    if (st.type === 'takeoff' && st.lane && this.ctx.fm.onSurface) return { x: st.lane.x, z: st.lane.z, y: 0, r: 60, label: 'TAKE-OFF LANE' };
    return null;
  }

  /** Per-frame sortie logic. Returns 'flying', 'won' or 'lost'. */
  update(dt) {
    const { fm, systems, ash, decisions, effects } = this.ctx;
    if (this.result) return this.result.won ? 'won' : 'lost';
    this.time += dt;
    this.stageTime += dt;
    for (const p of this.popups) p.age += dt;
    this.popups = this.popups.filter((p) => p.age < 2.6);
    this.checkEvents();
    this.checkDecisions('tick');
    this.updateCrates(dt);
    for (const c of this.courses) c.refresh(this.time);

    for (const ev of fm.events) {
      if (ev.type === 'touchdown') this.onTouchdown(ev);
      if (ev.type === 'hard-landing') systems.hardLanding(ev.vs);
      if (ev.type === 'crash') {
        effects.explosion(new THREE.Vector3(ev.x, ev.y, ev.z), ev.onWater);
        this.ctx.audio?.crash();
        this.finish(false, `CRASHED: ${ev.reason}`);
      }
    }
    fm.events.length = 0;
    if (this.result) return 'lost';
    // Dry tanks on the water with only the jetty left: the villagers row out and tow you in.
    if (systems.fuel <= 0 && fm.onSurface === 'water' && fm.speed < 1 && this.stage?.type === 'dock' && !this.flags.towed) {
      this.flags.towed = true;
      this.score = Math.max(0, this.score - 150);
      this.popups.push({ text: 'OUT OF FUEL: TOWED TO THE JETTY · -150', age: 0, bad: true });
      this.ctx.radio?.say('darman', 'Tanks dry? Hold on, Runner. We are rowing out with a line.', 4);
      this.completeStage(0);
      return this.result ? (this.result.won ? 'won' : 'lost') : 'flying';
    }
    // Dry tanks and no way on: the sortie is over.
    if (systems.fuel <= 0 && fm.onSurface && fm.speed < 1) {
      this.finish(false, fm.onSurface === 'water' ? 'OUT OF FUEL: ADRIFT' : 'OUT OF FUEL: STRANDED');
      return 'lost';
    }

    const st = this.stage;
    if (!st) return this.finish(true);
    const speed = fm.speed;
    const aglM = fm.pos.y - 2.47 - Math.max(heightAt(fm.pos.x, fm.pos.z), 0);
    switch (st.type) {
      case 'rings': {
        const res = st.course.test(fm.framePos, fm.pos);
        if (res === 'pass') {
          this.addScore(100, 'GATE');
          this.ctx.audio?.chime(3);
          st.progress = `${st.course.passedCount}/${st.course.total}`;
          if (st.course.next >= st.course.total) this.completeStage(st.course.total >= 6 ? 300 : 0, st.course.total >= 6 ? 'COURSE CLEAN' : '');
        } else if (res === 'clip') {
          systems.damage(Math.random() < 0.5 ? 'wingL' : 'wingR', 18);
          this.popups.push({ text: 'CLIPPED THE GATE', age: 0, bad: true });
        } else if (res === 'miss') {
          this.popups.push({ text: 'MISSED GATE: GO AROUND', age: 0, bad: true });
        }
        st.progress = `${st.course.passedCount}/${st.course.total}`;
        break;
      }
      case 'takeoff':
        if (!fm.onSurface && aglM > 15) this.completeStage(100, 'AIRBORNE');
        break;
      case 'reach': {
        const d = Math.hypot(fm.pos.x - st.x, fm.pos.z - st.z);
        st.progress = `${(d / 1852).toFixed(1)} nm`;
        if (d < st.r && (!st.minAltFt || fm.pos.y * M_TO_FT > st.minAltFt)) this.completeStage(100, 'WAYPOINT');
        break;
      }
      case 'drop':
        st.progress = `${effects.markers.filter((m) => m.hit).length}/${st.zones.length} · ${this.cargo} left`;
        break;
      case 'land':
        break;
      case 'stop':
        if (fm.onSurface && speed < 2) this.completeStage(150, 'STOPPED');
        break;
      case 'dock': {
        const d = Math.hypot(fm.pos.x - st.x, fm.pos.z - st.z);
        st.progress = `${Math.round(d)} m`;
        if (fm.onSurface && d < st.r && speed < 3.5) this.completeStage(150, 'DOCKED');
        break;
      }
      case 'board': {
        if (fm.onSurface && speed < 2) this.boardTimer += dt;
        st.progress = `${Math.min(100, Math.round((this.boardTimer / st.seconds) * 100))}%`;
        if (this.boardTimer >= st.seconds && !decisions.active) {
          this.passengers = this.flags.passengers ?? st.passengers ?? 5;
          fm.extraMass += this.passengers * PASSENGER_KG;
          const villagers = this.ctx.scene.getObjectByName('villagers-seruni');
          if (villagers) villagers.visible = false;
          this.completeStage(this.passengers * 50, `${this.passengers} ABOARD`);
        }
        break;
      }
      case 'escape': {
        const dens = ash.densityAt(fm.pos);
        if (dens < 0.05) this.escapeTimer += dt;
        else this.escapeTimer = 0;
        if (this.escapeTimer > 1.5) this.completeStage(150, 'CLEAR OF ASH');
        break;
      }
      default:
        break;
    }
    if (this.flags.pendingScore && this.stage !== st) {
      this.addScore(this.flags.pendingScore, 'DECISION');
      this.flags.pendingScore = 0;
    }
    effects.setBeacon(this.target());
    return this.result ? (this.result.won ? 'won' : 'lost') : 'flying';
  }

  onTouchdown(td) {
    const st = this.stage;
    const { effects, fm } = this.ctx;
    const pos = new THREE.Vector3(td.x, td.kind === 'water' ? 0.5 : fm.pos.y - 2.3, td.z);
    if (td.kind === 'water') effects.splash(pos, 1.5);
    else effects.dust(pos);
    const g = gradeLanding(td);
    this.lastLanding = { ...td, ...g };
    this.ctx.audio?.touchdown(td.kind);
    if (st?.type === 'land') {
      const target = this.landTargetOverride ?? st.target;
      if (touchdownMatches(target, td)) {
        this.landings.push(this.lastLanding);
        this.popups.push({ text: `${g.grade} LANDING · ${g.note}`, age: -0.5, big: true });
        this.completeStage(g.score, 'LANDING');
      } else {
        this.popups.push({ text: 'WRONG FIELD: TAKE OFF AGAIN', age: 0, bad: true });
      }
    }
  }

  finish(won, reason = '') {
    if (this.result) return;
    const { systems } = this.ctx;
    if (won) {
      const timeBonus = Math.max(0, Math.round((this.sortie.par - this.time) * 2));
      if (timeBonus) this.addScore(timeBonus, 'TIME');
      const care = Math.round((systems.health.engine + systems.health.wingL + systems.health.wingR + systems.health.floats) / 4) * 2;
      this.addScore(care, 'AIRFRAME');
      if (this.flags.pendingScore) this.addScore(this.flags.pendingScore, 'DECISION');
    }
    const ref = this.reference();
    const medal = !won ? 'none' : this.score >= ref * 0.85 ? 'gold' : this.score >= ref * 0.6 ? 'silver' : 'bronze';
    this.result = { won, reason, score: this.score, medal, time: this.time, landings: this.landings, passengers: this.passengers, ref };
    return won ? 'won' : 'lost';
  }

  /** A strong but reachable score for this sortie, the bar for gold. */
  reference() {
    let ref = 200 + 150;
    for (const st of this.sortie.stages) {
      if (st.rings) ref += st.rings.length * 100 + (st.rings.length >= 6 ? 300 : 0);
      if (st.type === 'land') ref += 400;
      if (st.type === 'drop') ref += st.zones.length * 220;
      if (['takeoff', 'reach', 'stop', 'dock', 'escape'].includes(st.type)) ref += 120;
      if (st.type === 'board') ref += 300;
    }
    for (const d of this.sortie.decisions ?? []) ref += Math.max(...d.options.map((o) => o.effect?.score ?? 0)) * 0.6;
    return Math.round(ref);
  }

  /** Skip ahead to a stage as if the earlier ones were flown (screenshots and practice). */
  jumpToStage(index) {
    for (let i = 0; i < index; i++) {
      const st = this.stages[i];
      if (!st.enabled) continue;
      st.state = 'done';
      if (st.course) {
        st.course.rings.forEach((r) => (r.passed = true));
        st.course.next = st.course.total;
        st.progress = `${st.course.total}/${st.course.total}`;
      }
      if (st.type === 'drop') st.progress = `${st.zones.length}/${st.zones.length}`;
      if (st.type === 'dock') st.progress = '0 m';
    }
    this.ctx.radio.clear();
    this.stageIndex = index;
    this.stages[index].state = 'active';
    if (this.stages[index].type === 'drop') this.ctx.effects.setSmokeMarkers(this.stages[index].zones.map((z) => ({ ...z, hit: false })));
  }

  checklist() {
    return this.stages.map((s) => ({ label: s.label, state: s.state, progress: s.progress }));
  }
}

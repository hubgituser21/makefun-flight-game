// Flight model of the Seruni Runner floatplane: lift, drag, thrust and side force from angle of
// attack and sideslip, a stall that drops the nose, control authority that fades with airspeed but
// never vanishes, and contact with water, runways and ground (touchdown, roll-out, crash).
import * as THREE from 'three';
import { clamp, smoothstep } from './rng.js';
import { surfaceAt, heightAt } from './terrain.js';

const RHO = 1.225;
const G = 9.81;
const DEG = Math.PI / 180;
export const MS_TO_KT = 1.94384;
export const M_TO_FT = 3.28084;

export const AIRFRAME = {
  emptyMass: 1450,
  wingArea: 22,
  maxThrust: 6600,
  floatDepth: 2.47,
  wingTip: 7.1,
  rotateSpeed: 27,
  stallAlpha: 15 * DEG,
};

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _f = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qi = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const FWD = new THREE.Vector3(0, 0, -1);
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);

export class FlightModel {
  constructor() {
    this.pos = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();
    /** Where the aircraft was at the start of the last rendered frame (gate tests sweep from here). */
    this.framePos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.rates = new THREE.Vector3();
    this.throttle = 0.6;
    this.rpm = 0.6;
    this.flaps = 0;
    this.thrustScale = 1;
    this.extraMass = 0;
    this.fuelMass = 200;
    this.onSurface = null;
    this.crashed = null;
    this.touchdown = null;
    this.events = [];
    this.alpha = 0;
    this.beta = 0;
    this.gLoad = 1;
    this.stalled = false;
    this.hardLandingLimit = 3.4;
  }

  /** Place the aircraft: airborne at speed, or at rest on a surface. */
  reset({ x, y, z, heading, speed = 0, pitch = 0, roll = 0, throttle = 0.6, flaps = 0 }) {
    this.pos.set(x, y, z);
    this.prevPos.copy(this.pos);
    this.framePos.copy(this.pos);
    _e.set(pitch * DEG, -heading * DEG, -roll * DEG, 'YXZ');
    this.quat.setFromEuler(_e);
    this.vel.copy(FWD).applyQuaternion(this.quat).multiplyScalar(speed);
    // Start level in flight: velocity along the nose minus a little climb angle.
    this.rates.set(0, 0, 0);
    this.throttle = throttle;
    this.rpm = throttle;
    this.flaps = flaps;
    this.crashed = null;
    this.touchdown = null;
    this.onSurface = null;
    this.events.length = 0;
    const s = surfaceAt(x, z);
    if (speed < 5 || y - AIRFRAME.floatDepth <= s.height + 0.05) {
      this.pos.y = s.height + AIRFRAME.floatDepth;
      this.onSurface = s.kind;
    }
  }

  get mass() {
    return AIRFRAME.emptyMass + this.fuelMass + this.extraMass;
  }

  get speed() {
    return this.vel.length();
  }

  forward(out = new THREE.Vector3()) {
    return out.copy(FWD).applyQuaternion(this.quat);
  }

  up(out = new THREE.Vector3()) {
    return out.copy(UP).applyQuaternion(this.quat);
  }

  right(out = new THREE.Vector3()) {
    return out.copy(RIGHT).applyQuaternion(this.quat);
  }

  /** Yaw/pitch/roll in degrees (heading 0..360, pitch up +, roll right +). */
  attitude() {
    _e.setFromQuaternion(this.quat, 'YXZ');
    return { heading: ((-_e.y / DEG) % 360 + 360) % 360, pitch: _e.x / DEG, roll: -_e.z / DEG };
  }

  liftCoefficient(alpha) {
    const flapsCl = 0.33 * this.flaps;
    const stall = AIRFRAME.stallAlpha - this.flaps * 1.2 * DEG;
    const a = Math.abs(alpha);
    const sign = Math.sign(alpha) || 1;
    const bonus = this.clBonus ?? 0;
    if (a <= stall) return 0.28 + flapsCl + bonus + 5.1 * alpha;
    const peak = 0.28 + flapsCl + bonus + 5.1 * stall * sign;
    return peak * Math.max(0.42, 1 - (a - stall) * 2.6);
  }

  /**
   * Advance one fixed step.
   * ctl: { pitch, roll, yaw, throttle, flaps, brake } each -1..1 / 0..1
   * sys: { power (0..1 engine output), wingDamageL, wingDamageR (0..1), dragPenalty }
   */
  step(dt, ctl, sys) {
    if (this.crashed) return;
    this.prevPos.copy(this.pos);
    this.throttle = clamp(ctl.throttle, 0, 1);
    this.flaps = ctl.flaps;
    const targetRpm = sys.power > 0 ? Math.max(0.14, this.throttle) * sys.power : 0;
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 1.8);

    const mass = this.mass;
    const V = this.vel.length();
    _qi.copy(this.quat).invert();
    const vb = _v.copy(this.vel).applyQuaternion(_qi);
    const alpha = V > 2 ? Math.atan2(-vb.y, -vb.z) : 0;
    const beta = V > 2 ? Math.atan2(vb.x, -vb.z) : 0;
    this.alpha = alpha;
    this.beta = beta;
    const qd = 0.5 * RHO * V * V;
    const cl = this.liftCoefficient(alpha);
    const stallLimit = AIRFRAME.stallAlpha - this.flaps * 1.2 * DEG;
    this.stalled = V > 8 && Math.abs(alpha) > stallLimit && !this.onSurface;
    // Stall warning, like a real vane: high angle of attack at low speed, a few knots before the break.
    const stallKt = 55 - this.flaps * 5;
    this.nearStall = !this.stalled && !this.onSurface && V > 8 && alpha > stallLimit - 3.2 * DEG && V * MS_TO_KT < stallKt + 14;
    const cd = 0.036 + 0.028 * this.flaps + 0.055 * cl * cl + Math.abs(beta) * 0.25 + (this.stalled ? 0.14 : 0) + (sys.dragPenalty ?? 0);
    const wingLoss = 1 - ((sys.wingDamageL ?? 0) + (sys.wingDamageR ?? 0)) * 0.18;

    const force = _f.set(0, -G * mass, 0);
    if (V > 0.5) {
      const vdir = _w.copy(this.vel).divideScalar(V);
      // Lift: perpendicular to the airflow, in the plane of the wings' up axis.
      const up = this.up(new THREE.Vector3());
      const liftDir = up.addScaledVector(vdir, -up.dot(vdir)).normalize();
      const lift = qd * AIRFRAME.wingArea * cl * wingLoss;
      force.addScaledVector(liftDir, lift);
      this.gLoad = lift / (mass * G);
      force.addScaledVector(vdir, -qd * AIRFRAME.wingArea * cd);
      // Side force: the fuselage and floats push sideways airflow back in line with the nose.
      const right = this.right(new THREE.Vector3());
      force.addScaledVector(right, -qd * AIRFRAME.wingArea * 0.85 * beta);
    }
    const thrust = AIRFRAME.maxThrust * this.thrustScale * this.rpm * Math.max(0, 1 - V / 108);
    force.addScaledVector(this.forward(new THREE.Vector3()), thrust);

    // Rotation: commanded rates scaled by dynamic pressure, plus weathervane stability.
    const authority = clamp(qd / 1250, 0.22, 1.35);
    const vFactor = clamp(V / 40, 0.15, 1.5);
    let pitchCmd = ctl.pitch * 0.95 * authority;
    if (ctl.pitch > 0) pitchCmd *= 0.35 + 0.65 * smoothstep(stallLimit + 0.06, stallLimit - 0.1, alpha);
    pitchCmd += -(alpha - 0.03) * 2.6 * vFactor;
    const att = this.attitude();
    let rollCmd = ctl.roll * 1.4 * Math.min(authority, 1);
    if (Math.abs(ctl.roll) < 0.05) rollCmd += -att.roll * DEG * 0.35;
    rollCmd += ((sys.wingDamageR ?? 0) - (sys.wingDamageL ?? 0)) * 0.5;
    if (this.stalled) rollCmd += Math.sin(performance.now() * 0.004) * 0.25;
    const yawCmd = ctl.yaw * 0.55 * authority + beta * 2.2 * vFactor;
    // Body rates: x = pitch up, y = yaw left, z = roll left.
    const target = _w.set(pitchCmd, -yawCmd, -rollCmd);
    this.rates.lerp(target, 1 - Math.exp(-dt * 5.5));

    if (this.onSurface) {
      this.surfaceStep(dt, ctl, force, mass, V, att);
    } else {
      this.vel.addScaledVector(force, dt / mass);
      this.pos.addScaledVector(this.vel, dt);
      const r = this.rates;
      const angle = r.length() * dt;
      if (angle > 0) {
        _q.setFromAxisAngle(_w.copy(r).normalize(), angle);
        this.quat.multiply(_q).normalize();
      }
      this.checkContact(V);
    }
  }

  /** Rolling or taxiing on water, runway or ground. */
  surfaceStep(dt, ctl, force, mass, V, att) {
    const s = surfaceAt(this.pos.x, this.pos.z);
    const kind = s.kind;
    // Friction opposes ground speed; water drag grows with speed (floats plough until on the step).
    const horiz = _v.set(this.vel.x, 0, this.vel.z);
    const hs = horiz.length();
    let decel = 0;
    // Floats plough hardest at the hump (~11 m/s), then climb on the step and the drag falls away.
    if (kind === 'water') decel = 0.45 + 1.15 * Math.exp(-(((hs - 11) / 7) ** 2)) + hs * 0.008 + (ctl.brake ? 1.5 : 0);
    else if (kind === 'runway') decel = 0.25 + (ctl.brake ? 4.5 : 0);
    else decel = 1.6 + (ctl.brake ? 3.5 : 0);
    if (hs > 0.01) force.addScaledVector(horiz.normalize(), -Math.min(decel * mass, (hs / dt) * mass));
    this.vel.addScaledVector(force, dt / mass);
    // Keels and wheels kill sideways sliding.
    const right = this.right(new THREE.Vector3());
    right.y = 0;
    right.normalize();
    const side = this.vel.dot(right);
    this.vel.addScaledVector(right, -side * Math.min(1, dt * 6));
    // Steering and attitude on the surface.
    const steer = ctl.yaw * 0.7 + ctl.roll * 0.25;
    const heading = att.heading + steer * dt * (hs < 2 ? 25 : 18);
    const wantPitch = clamp(att.pitch + ctl.pitch * dt * 10 * clamp(hs / 25, 0, 1), 0, 13);
    const pitch = hs < AIRFRAME.rotateSpeed * 0.7 ? att.pitch + (3 - att.pitch) * Math.min(1, dt * 2) : wantPitch;
    const bob = kind === 'water' && hs < 6 ? Math.sin(performance.now() * 0.0016) * 1.2 : 0;
    _e.set(pitch * DEG, -heading * DEG, -(att.roll * 0.6 + bob) * DEG, 'YXZ');
    this.quat.setFromEuler(_e);
    // Keep velocity pointed down the nose while rolling.
    const fwd = this.forward(new THREE.Vector3());
    fwd.y = 0;
    fwd.normalize();
    const along = this.vel.x * fwd.x + this.vel.z * fwd.z;
    this.vel.x = fwd.x * along;
    this.vel.z = fwd.z * along;
    this.pos.addScaledVector(this.vel, dt);
    const s2 = surfaceAt(this.pos.x, this.pos.z);
    const floor = s2.height + AIRFRAME.floatDepth;
    // Wings carrying the weight: climb away (the floor clamp below would otherwise pin us down).
    if (this.vel.y > 0.4) {
      this.pos.y = Math.max(this.pos.y, floor + 0.05);
      this.onSurface = null;
      this.events.push({ type: 'liftoff', speed: hs });
      this.rates.set(0, 0, 0);
      return;
    }
    this.pos.y = floor;
    if (this.vel.y < 0) this.vel.y = 0;
    if (s2.kind !== this.onSurface) {
      // Rolling off a runway onto rough ground, or into water from a beach.
      if (s2.kind === 'land' && hs > 14) this.crash('ran off the strip into the trees', hs);
      this.onSurface = s2.kind;
    }
    if (s2.kind === 'land' && heightAt(this.pos.x + fwd.x * 6, this.pos.z + fwd.z * 6) > this.pos.y - 0.5 && hs > 4) {
      this.crash('taxied into rising ground', hs);
    }
  }

  /** Airborne: has anything touched the sea, a strip or the ground? */
  checkContact(prevSpeed) {
    const s = surfaceAt(this.pos.x, this.pos.z);
    const up = this.up(_v);
    const bottom = this.pos.y - AIRFRAME.floatDepth * Math.max(up.y, 0.2);
    // Nose and wingtips against terrain.
    const fwd = this.forward(new THREE.Vector3());
    const right = this.right(new THREE.Vector3());
    const probes = [
      [fwd, 4.8, 0],
      [right, AIRFRAME.wingTip, 1.3],
      [right, -AIRFRAME.wingTip, 1.3],
    ];
    for (const [axis, dist, lift] of probes) {
      const px = this.pos.x + axis.x * dist + up.x * lift;
      const py = this.pos.y + axis.y * dist + up.y * lift;
      const pz = this.pos.z + axis.z * dist + up.z * lift;
      const ground = Math.max(heightAt(px, pz), 0);
      if (py < ground) {
        this.crash(axis === fwd ? (ground > 0.5 ? 'flew into the terrain' : 'nosed into the sea') : 'caught a wingtip', prevSpeed);
        return;
      }
    }
    if (bottom > s.height) return;
    const vs = -this.vel.y;
    const att = this.attitude();
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const td = { kind: s.kind, vs, pitch: att.pitch, roll: att.roll, speed: hs, runway: s.runway?.id ?? null, x: this.pos.x, z: this.pos.z };
    this.touchdown = td;
    this.events.push({ type: 'touchdown', ...td });
    if (vs > 7.5) return this.crash(`hit the ${s.kind === 'water' ? 'water' : 'ground'} at ${Math.round(vs * 196.85)} ft/min`, hs);
    if (Math.abs(att.roll) > 24) return this.crash('touched down with the wings banked', hs);
    if (att.pitch < -9) return this.crash('landed nose-first', hs);
    if (s.kind === 'land' && hs > 20) return this.crash('landed on rough ground off the strip', hs);
    if (vs > this.hardLandingLimit) this.events.push({ type: 'hard-landing', vs });
    this.onSurface = s.kind;
    this.pos.y = s.height + AIRFRAME.floatDepth;
    this.vel.y = 0;
    this.rates.set(0, 0, 0);
  }

  crash(reason, speed) {
    if (this.crashed) return;
    this.crashed = { reason, speed, x: this.pos.x, y: this.pos.y, z: this.pos.z, onWater: surfaceAt(this.pos.x, this.pos.z).kind === 'water' };
    this.events.push({ type: 'crash', ...this.crashed });
    this.vel.set(0, 0, 0);
    this.rates.set(0, 0, 0);
  }

  /** Telemetry for the HUD and gauges. */
  telemetry() {
    const att = this.attitude();
    const ground = Math.max(heightAt(this.pos.x, this.pos.z), 0);
    return {
      ias: this.vel.length() * MS_TO_KT,
      altFt: (this.pos.y - AIRFRAME.floatDepth) * M_TO_FT,
      aglFt: (this.pos.y - AIRFRAME.floatDepth - ground) * M_TO_FT,
      vsFpm: this.vel.y * 196.85,
      heading: att.heading,
      pitch: att.pitch,
      roll: att.roll,
      alphaDeg: this.alpha / DEG,
      stalled: this.stalled,
      nearStall: this.nearStall,
      g: this.gLoad,
      rpm: this.rpm,
      throttle: this.throttle,
      flaps: this.flaps,
      onSurface: this.onSurface,
    };
  }
}

// The chase camera: sits behind and above the floatplane, follows its heading smoothly (never its
// every twitch), leans a little into turns, stays out of the sea and the hills, and pulls back
// with speed. C cycles chase, far chase and a low wing view.
import * as THREE from 'three';
import { heightAt } from './terrain.js';

const VIEWS = [
  { name: 'CHASE', back: 26, up: 7.6, look: 70, lift: -1.5 },
  { name: 'FAR CHASE', back: 38, up: 10, look: 40, lift: 3 },
  { name: 'WING', back: 6, up: 2.4, look: 30, lift: 1.4, side: 9 },
];

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.view = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.upVec = new THREE.Vector3(0, 1, 0);
    this.yaw = 0;
    this.initialised = false;
  }

  get viewName() {
    return VIEWS[this.view].name;
  }

  cycle() {
    this.view = (this.view + 1) % VIEWS.length;
  }

  /** Snap straight to the ideal pose (screenshots, sortie start). */
  snap(fm) {
    this.initialised = false;
    this.camera.fov = this.fovFor(fm);
    this.camera.updateProjectionMatrix();
    this.update(fm, 1);
  }

  /** Lens angle: a narrow chase lens that widens a little with speed. */
  fovFor(fm) {
    return 50 + Math.min(fm.speed / 70, 1.2) * 5;
  }

  update(fm, dt) {
    const v = VIEWS[this.view];
    const fwd = fm.forward(new THREE.Vector3());
    const up = fm.up(new THREE.Vector3());
    const yaw = Math.atan2(fwd.x, -fwd.z);
    if (!this.initialised) this.yaw = yaw;
    let dy = yaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 3.2);
    const flat = new THREE.Vector3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const pitchLean = THREE.MathUtils.clamp(fwd.y, -0.6, 0.6);
    const speedPull = Math.min(fm.speed / 60, 1.3) * 3;
    const back = v.back + speedPull;
    const desired = fm.pos.clone()
      .addScaledVector(flat, -back * Math.cos(pitchLean * 0.6))
      .add(new THREE.Vector3(0, v.up - pitchLean * back * 0.45, 0));
    if (v.side) desired.add(new THREE.Vector3(-flat.z, 0, flat.x).multiplyScalar(v.side));
    const floor = Math.max(heightAt(desired.x, desired.z), 0) + 2.5;
    if (desired.y < floor) desired.y = floor;
    const target = fm.pos.clone().addScaledVector(fwd, v.look).add(new THREE.Vector3(0, v.lift, 0));
    if (!this.initialised) {
      this.pos.copy(desired);
      this.look.copy(target);
      this.initialised = true;
    } else {
      const k = 1 - Math.exp(-dt * 6);
      this.pos.lerp(desired, k);
      this.look.lerp(target, 1 - Math.exp(-dt * 9));
    }
    // Lean into turns a little, but keep the horizon readable.
    this.upVec.set(0, 1, 0).lerp(up, 0.28).normalize();
    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.upVec);
    this.camera.lookAt(this.look);
    const fov = this.fovFor(fm);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 2);
      this.camera.updateProjectionMatrix();
    }
  }

  /** Slow orbit around a point (title screen, crash replay). */
  orbit(center, t, radius = 70, height = 18) {
    this.camera.position.set(center.x + Math.cos(t * 0.18) * radius, center.y + height, center.z + Math.sin(t * 0.18) * radius);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(center);
    this.initialised = false;
  }
}

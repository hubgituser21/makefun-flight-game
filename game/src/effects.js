// Visual effects that tell the pilot what just happened: fireball and debris on a crash, spray on a
// water touchdown, tyre smoke on a strip, orange smoke columns on drop zones, a light column over
// the current objective, and wake behind the floats.
import * as THREE from 'three';
import { softDiscTexture } from './mesh-kit.js';
import { makeRng } from './rng.js';
import { heightAt } from './terrain.js';

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'effects';
    scene.add(this.group);
    this.puff = softDiscTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)', 64, true);
    this.glow = softDiscTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64, false);
    this.particles = [];
    this.rng = makeRng(5);
    this.markers = [];
    this.beacon = this.buildBeacon();
  }

  buildBeacon() {
    const geo = new THREE.CylinderGeometry(9, 9, 420, 16, 1, true);
    geo.translate(0, 210, 0);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffb21e', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const beam = new THREE.Mesh(geo, mat);
    beam.visible = false;
    this.group.add(beam);
    return beam;
  }

  /** Show the objective column at (x, z), or hide it. */
  setBeacon(target) {
    if (!target || target.noBeacon) {
      this.beacon.visible = false;
      return;
    }
    this.beacon.visible = true;
    this.beacon.position.set(target.x, Math.max(heightAt(target.x, target.z), 0), target.z);
    const s = (target.r ?? 60) / 9;
    this.beacon.scale.set(Math.min(s, 12), 1, Math.min(s, 12));
  }

  spawn(opts) {
    const mat = new THREE.SpriteMaterial({
      map: opts.glow ? this.glow : this.puff,
      color: opts.color,
      transparent: true,
      depthWrite: false,
      opacity: opts.opacity ?? 1,
      blending: opts.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const s = new THREE.Sprite(mat);
    s.position.copy(opts.pos);
    s.scale.setScalar(opts.size);
    this.group.add(s);
    this.particles.push({ s, vel: opts.vel ?? new THREE.Vector3(), life: opts.life, age: 0, grow: opts.grow ?? 1, fade: opts.opacity ?? 1, gravity: opts.gravity ?? 0, size: opts.size });
  }

  explosion(pos, onWater) {
    const r = this.rng;
    for (let i = 0; i < 26; i++) {
      this.spawn({ pos, glow: true, color: i % 3 ? '#ff7a1a' : '#ffd23a', size: r.range(8, 20), life: r.range(0.6, 1.4), grow: 2.2, vel: new THREE.Vector3(r.range(-14, 14), r.range(4, 22), r.range(-14, 14)) });
    }
    for (let i = 0; i < 34; i++) {
      this.spawn({ pos, color: onWater ? '#e6f4f2' : '#2b2724', opacity: 0.85, size: r.range(8, 16), life: r.range(2.5, 6), grow: 3, vel: new THREE.Vector3(r.range(-6, 6), r.range(6, 16), r.range(-6, 6)) });
    }
    for (let i = 0; i < 18; i++) {
      this.spawn({ pos, color: '#3a3330', size: r.range(0.8, 1.6), life: 3, grow: 1, gravity: 9.8, vel: new THREE.Vector3(r.range(-25, 25), r.range(8, 30), r.range(-25, 25)) });
    }
  }

  splash(pos, strength = 1) {
    const r = this.rng;
    for (let i = 0; i < 14 * strength; i++) {
      this.spawn({ pos, color: '#f2fbff', opacity: 0.8, size: r.range(2, 5), life: r.range(0.6, 1.3), grow: 2.5, gravity: 6, vel: new THREE.Vector3(r.range(-6, 6), r.range(3, 9), r.range(-6, 6)) });
    }
  }

  dust(pos, color = '#d9d2c4') {
    this.spawn({ pos, color, opacity: 0.6, size: 3, life: 1.6, grow: 3, vel: new THREE.Vector3(0, 1.5, 0) });
  }

  wake(pos) {
    this.spawn({ pos, color: '#ffffff', opacity: 0.55, size: 2.5, life: 1.8, grow: 3.5, vel: new THREE.Vector3(0, 0.2, 0) });
  }

  /** Orange smoke markers over drop zones: [{x, z, hit}] */
  setSmokeMarkers(zones) {
    this.markers = zones.map((z) => ({ ...z, t: 0 }));
  }

  update(dt, t) {
    for (const m of this.markers) {
      if (m.hit) continue;
      m.t += dt;
      if (m.t > 0.12) {
        m.t = 0;
        const h = Math.max(heightAt(m.x, m.z), 0);
        this.spawn({ pos: new THREE.Vector3(m.x, h + 2, m.z), color: '#ff8a2a', opacity: 0.8, size: 7, life: 5, grow: 4, vel: new THREE.Vector3(1.5 + this.rng() * 2, 9, 1 + this.rng() * 2) });
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.group.remove(p.s);
        p.s.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.s.position.addScaledVector(p.vel, dt);
      const k = p.age / p.life;
      p.s.scale.setScalar(p.size * (1 + k * (p.grow - 1)));
      p.s.material.opacity = p.fade * (1 - k);
    }
    if (this.beacon.visible) this.beacon.material.opacity = 0.12 + Math.sin(t * 3) * 0.05;
  }

  clear() {
    for (const p of this.particles) this.group.remove(p.s);
    this.particles.length = 0;
    this.markers = [];
  }
}

// Gunung Seruni's eruption: the smoking plume, drifting ash clouds (the ASH CLOUD mechanic reads
// their density), ashfall streaming past the windscreen, and lava bombs in the final sortie.
import * as THREE from 'three';
import { softDiscTexture } from './mesh-kit.js';
import { makeRng, clamp, smoothstep } from './rng.js';
import { heightAt } from './terrain.js';

export const CRATER = new THREE.Vector3(0, 1010, 0);

/** Wind that carries the plume: toward the south-east, rising with height. */
export const ASH_WIND = new THREE.Vector3(0.62, 0, 0.78).normalize();

export class AshSystem {
  constructor(scene, seed = 11) {
    this.scene = scene;
    this.rng = makeRng(seed);
    this.group = new THREE.Group();
    this.group.name = 'volcano-ash';
    scene.add(this.group);
    this.puffTex = softDiscTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)', 128, true);
    this.glowTex = softDiscTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64, false);
    this.eruption = 0.35;
    this.clouds = [];
    this.cloudSprites = [];
    this.bombs = [];
    this.buildPlume();
    this.buildAshfall();
    this.craterLight = new THREE.PointLight('#ff6a20', 4, 2600, 1.2);
    this.craterLight.position.copy(CRATER).add(new THREE.Vector3(0, 60, 0));
    this.group.add(this.craterLight);
  }

  buildPlume() {
    this.plume = [];
    for (let i = 0; i < 230; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.puffTex, color: '#6f6862', transparent: true, depthWrite: false, opacity: 0.8, fog: false });
      const s = new THREE.Sprite(mat);
      s.userData.age = i / 230;
      s.userData.spin = this.rng.range(-1, 1);
      s.userData.jx = this.rng.range(-1, 1);
      s.userData.jz = this.rng.range(-1, 1);
      this.group.add(s);
      this.plume.push(s);
    }
    // Glowing embers low in the column.
    this.embers = [];
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.glowTex, color: '#ff7a2a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const s = new THREE.Sprite(mat);
      s.userData.age = i / 40;
      s.userData.jx = this.rng.range(-1, 1);
      s.userData.jz = this.rng.range(-1, 1);
      this.group.add(s);
      this.embers.push(s);
    }
  }

  buildAshfall() {
    const n = 1400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = this.rng.range(-120, 120);
      pos[i * 3 + 1] = this.rng.range(-60, 80);
      pos[i * 3 + 2] = this.rng.range(-120, 120);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.ashfall = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#4a4440', size: 0.9, transparent: true, opacity: 0, depthWrite: false }));
    this.ashfall.frustumCulled = false;
    this.group.add(this.ashfall);
  }

  /** Replace the sortie's ash clouds: [{ x, y, z, r, thick }]. */
  setClouds(list) {
    for (const s of this.cloudSprites) this.group.remove(s);
    this.cloudSprites = [];
    this.clouds = list.map((c) => ({ thick: 1, ...c }));
    for (const c of this.clouds) {
      const count = Math.round(16 + c.r / 14);
      for (let i = 0; i < count; i++) {
        const u = this.rng();
        const v = this.rng();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const rr = Math.cbrt(this.rng()) * c.r * 0.85;
        const mat = new THREE.SpriteMaterial({
          map: this.puffTex,
          color: new THREE.Color('#5a5049'),
          transparent: true,
          depthWrite: false,
          opacity: 0.55 * c.thick,
        });
        const s = new THREE.Sprite(mat);
        s.position.set(c.x + Math.sin(phi) * Math.cos(theta) * rr * 1.3, c.y + Math.cos(phi) * rr * 0.5, c.z + Math.sin(phi) * Math.sin(theta) * rr * 1.3);
        s.scale.setScalar(this.rng.range(0.5, 0.95) * c.r);
        // Shade by height so the cloud reads as a mass: sooty underneath, paler where the sun hits the top.
        const h = THREE.MathUtils.clamp((s.position.y - c.y) / (c.r * 0.45) * 0.5 + 0.5, 0, 1);
        mat.color.set('#352d28').lerp(new THREE.Color('#a39282'), h * 0.85 + this.rng() * 0.15);
        s.userData.base = s.position.clone();
        s.userData.phase = this.rng() * 6.28;
        this.group.add(s);
        this.cloudSprites.push(s);
      }
    }
  }

  /** Ash concentration 0..1 at a point: the sortie's clouds plus the plume column. */
  densityAt(p) {
    let d = 0;
    for (const c of this.clouds) {
      const dx = (p.x - c.x) / (c.r * 1.25);
      const dy = (p.y - c.y) / (c.r * 0.6);
      const dz = (p.z - c.z) / (c.r * 1.25);
      const q = Math.sqrt(dx * dx + dy * dy + dz * dz);
      d += smoothstep(1, 0.35, q) * c.thick;
    }
    // Plume column, leaning downwind.
    const rise = p.y - CRATER.y;
    if (rise > -150) {
      const cx = CRATER.x + ASH_WIND.x * Math.max(rise, 0) * 0.9;
      const cz = CRATER.z + ASH_WIND.z * Math.max(rise, 0) * 0.9;
      const radius = 160 + Math.max(rise, 0) * 0.35;
      d += smoothstep(radius, radius * 0.3, Math.hypot(p.x - cx, p.z - cz)) * (0.6 + this.eruption);
    }
    return clamp(d, 0, 1.5);
  }

  /** Launch a glowing lava bomb from the crater (final sortie). */
  launchBomb() {
    const mat = new THREE.SpriteMaterial({ map: this.glowTex, color: '#ff7020', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const s = new THREE.Sprite(mat);
    s.scale.setScalar(26);
    s.position.copy(CRATER);
    const a = this.rng() * Math.PI * 2;
    const speed = this.rng.range(70, 150);
    s.userData.vel = new THREE.Vector3(Math.cos(a) * speed * 0.55, this.rng.range(110, 170), Math.sin(a) * speed * 0.55);
    s.userData.trail = 0;
    this.group.add(s);
    this.bombs.push(s);
  }

  update(dt, t, camera, focus) {
    const e = this.eruption;
    // Plume: puffs rise, swell and drift downwind, then recycle at the vent.
    for (const s of this.plume) {
      s.userData.age = (s.userData.age + dt * (0.012 + e * 0.02)) % 1;
      const a = s.userData.age;
      // The column climbs fast, then slows and spreads sideways into an umbrella cloud.
      const top = 1500 + e * 1400;
      const climb = smoothstep(0, 0.62, a);
      const rise = top * (climb * 0.92 + a * 0.08);
      const umbrella = smoothstep(0.45, 1, a);
      const spread = 60 + a * 330 + umbrella * 1400;
      const drift = rise * 0.75 + umbrella * 1200;
      s.position.set(
        CRATER.x + ASH_WIND.x * drift + s.userData.jx * spread,
        CRATER.y + rise - umbrella * Math.abs(s.userData.jz) * 260,
        CRATER.z + ASH_WIND.z * drift + s.userData.jz * spread * 0.6,
      );
      s.scale.setScalar(360 + a * 1000 + umbrella * 900);
      const fadeIn = smoothstep(0, 0.04, a);
      const fadeOut = smoothstep(1, 0.78, a);
      s.material.opacity = Math.min(1, 0.8 + e * 0.3) * fadeIn * fadeOut * (1 - umbrella * 0.35);
      // Glowing orange at the vent, dark and dense in the column, paler where the sun reaches the top.
      const glow = smoothstep(0.09, 0, a) * e;
      const lift = smoothstep(0.25, 0.9, a);
      s.material.color.setRGB(0.17 + lift * 0.1 + glow * 0.7, 0.15 + lift * 0.09 + glow * 0.25, 0.14 + lift * 0.09 + glow * 0.03);
      s.material.rotation = s.userData.spin * a * 2;
    }
    for (const s of this.embers) {
      s.userData.age = (s.userData.age + dt * (0.25 + e * 0.4)) % 1;
      const a = s.userData.age;
      s.position.set(CRATER.x + s.userData.jx * (30 + a * 120), CRATER.y + a * (160 + e * 260), CRATER.z + s.userData.jz * (30 + a * 120));
      s.scale.setScalar(30 + (1 - a) * 50);
      s.material.opacity = (1 - a) * (0.5 + e * 0.5);
    }
    this.craterLight.intensity = 3 + e * 6 + Math.sin(t * 7) * 0.8 + Math.sin(t * 2.3) * 0.6;
    for (const s of this.cloudSprites) {
      s.position.x = s.userData.base.x + Math.sin(t * 0.07 + s.userData.phase) * 14;
      s.position.y = s.userData.base.y + Math.sin(t * 0.11 + s.userData.phase) * 6;
    }
    // Ashfall follows the camera; it shows when the aircraft is in ash.
    if (focus) {
      const dens = this.densityAt(focus);
      this.ashfall.position.copy(camera.position);
      const p = this.ashfall.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - dt * 9;
        if (y < -60) y += 140;
        p.setY(i, y);
      }
      p.needsUpdate = true;
      this.ashfall.material.opacity = clamp(dens * 1.2 + this.ambientAshfall, 0, 0.9);
    }
    // Lava bombs arc out of the crater and burst on impact.
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.userData.vel.y -= 9.81 * dt;
      b.position.addScaledVector(b.userData.vel, dt);
      if (b.position.y < Math.max(heightAt(b.position.x, b.position.z), 0)) {
        this.group.remove(b);
        this.bombs.splice(i, 1);
        this.onBombImpact?.(b.position.clone());
      }
    }
  }

  ambientAshfall = 0;

  /** Nearest lava bomb distance to a point, for the damage model. */
  nearestBomb(p) {
    let best = Infinity;
    for (const b of this.bombs) best = Math.min(best, b.position.distanceTo(p));
    return best;
  }
}

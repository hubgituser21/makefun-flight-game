// Airstrips with painted markings, approach lights and PAPI, lagoon buoys, and the ring gates a
// sortie threads. Rings are passed by crossing their plane inside the hoop, in order.
import * as THREE from 'three';
import { RUNWAYS, LAGOONS, headingVector, runwayPoint } from './world-map.js';
import { canvasTexture, softDiscTexture } from './mesh-kit.js';
import { heightAt } from './terrain.js';

function runwayTexture(rw) {
  const len = 1024;
  const wid = Math.round((rw.width / rw.length) * len * 4);
  return canvasTexture(wid, len * 2, (ctx, w, h) => {
    const grass = rw.id === 'kenari';
    ctx.fillStyle = grass ? '#7f9f50' : '#55524f';
    ctx.fillRect(0, 0, w, h);
    // Grain.
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = grass ? `rgba(40,70,20,${Math.random() * 0.25})` : `rgba(255,255,255,${Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    if (grass) {
      ctx.fillStyle = '#f3f0e6';
      for (let y = 40; y < h; y += 180) {
        ctx.fillRect(4, y, 14, 60);
        ctx.fillRect(w - 18, y, 14, 60);
      }
      return;
    }
    ctx.fillStyle = '#f3f0e6';
    ctx.fillRect(3, 0, 5, h);
    ctx.fillRect(w - 8, 0, 5, h);
    // Threshold piano keys and the designator at each end.
    const keys = 8;
    for (let k = 0; k < keys; k++) {
      const x = 12 + k * ((w - 24) / keys);
      ctx.fillRect(x + 2, h - 70, (w - 24) / keys - 6, 60);
      ctx.fillRect(x + 2, 10, (w - 24) / keys - 6, 60);
    }
    const num = String(Math.round(rw.heading / 10) % 36 || 36).padStart(2, '0');
    const back = String((Math.round(rw.heading / 10) + 18) % 36 || 36).padStart(2, '0');
    ctx.font = `bold ${Math.round(w * 0.42)}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText(num, w / 2, h - 95);
    ctx.save();
    ctx.translate(w / 2, 95);
    ctx.rotate(Math.PI);
    ctx.fillText(back, 0, 0);
    ctx.restore();
    // Touchdown zone bars and dashed centreline.
    for (let y = 230; y < h - 230; y += 70) ctx.fillRect(w / 2 - 2, y, 4, 38);
    ctx.fillRect(w * 0.2, h - 380, w * 0.16, 70);
    ctx.fillRect(w * 0.64, h - 380, w * 0.16, 70);
    ctx.fillRect(w * 0.2, 310, w * 0.16, 70);
    ctx.fillRect(w * 0.64, 310, w * 0.16, 70);
  });
}

/** Lit glow sprite (approach lights, buoys, beacons). */
function glowSprite(texture, color, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  s.scale.setScalar(size);
  return s;
}

export function buildRunways() {
  const group = new THREE.Group();
  group.name = 'runways';
  const glowTex = softDiscTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64, false);
  const lights = [];
  for (const rw of RUNWAYS) {
    const dir = headingVector(rw.heading);
    const yaw = -Math.atan2(dir.x, -dir.z);
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(rw.width, rw.length),
      new THREE.MeshLambertMaterial({ map: runwayTexture(rw) }),
    );
    strip.rotation.order = 'YXZ';
    strip.rotation.set(-Math.PI / 2, yaw, 0);
    strip.position.set(rw.x, rw.elev + 0.25, rw.z);
    strip.receiveShadow = true;
    group.add(strip);
    // Shoulder.
    const shoulder = new THREE.Mesh(new THREE.PlaneGeometry(rw.width + 16, rw.length + 40), new THREE.MeshLambertMaterial({ color: rw.id === 'kenari' ? '#7f9a52' : '#b8a888' }));
    shoulder.rotation.order = 'YXZ';
    shoulder.rotation.set(-Math.PI / 2, yaw, 0);
    shoulder.position.set(rw.x, rw.elev + 0.12, rw.z);
    shoulder.receiveShadow = true;
    group.add(shoulder);
    // Edge lights along both sides.
    for (let a = -rw.length / 2; a <= rw.length / 2; a += 60) {
      for (const side of [-1, 1]) {
        const p = runwayPoint(rw, a, side * (rw.width / 2 + 2));
        const g = glowSprite(glowTex, '#ffe7a0', 4.5);
        g.position.set(p.x, rw.elev + 1, p.z);
        group.add(g);
        lights.push(g);
      }
    }
    // Approach light bars over the ground (or sea) before the threshold.
    for (let k = 1; k <= 7; k++) {
      const p = runwayPoint(rw, -rw.length / 2 - k * 45, 0);
      const ground = Math.max(heightAt(p.x, p.z), 0);
      for (let s = -2; s <= 2; s++) {
        const q = runwayPoint(rw, -rw.length / 2 - k * 45, s * 4);
        const g = glowSprite(glowTex, k % 2 ? '#ffffff' : '#ffd36a', 2.6);
        g.position.set(q.x, Math.max(ground, rw.elev - 6) + 2.5, q.z);
        group.add(g);
        lights.push(g);
      }
    }
    // PAPI: four lights left of the touchdown zone (two white, two red on a correct glide path).
    for (let k = 0; k < 4; k++) {
      const p = runwayPoint(rw, -rw.length / 2 + 120, -(rw.width / 2 + 12 + k * 6));
      const g = glowSprite(glowTex, k < 2 ? '#ffffff' : '#ff3a2a', 7);
      g.position.set(p.x, rw.elev + 1.5, p.z);
      group.add(g);
      lights.push(g);
    }
  }
  // Lagoon buoys mark each water landing lane.
  for (const lg of LAGOONS) {
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const x = lg.x + Math.cos(a) * lg.r;
      const z = lg.z + Math.sin(a) * lg.r;
      if (heightAt(x, z) > -1) continue;
      const buoy = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.6, 8), new THREE.MeshLambertMaterial({ color: k % 2 ? '#ff7a1a' : '#f3efe6' }));
      buoy.position.set(x, 1.2, z);
      group.add(buoy);
      const g = glowSprite(glowTex, '#ffb040', 7);
      g.position.set(x, 4.2, z);
      group.add(g);
    }
  }
  group.userData.lights = lights;
  return group;
}

const RING_RADIUS = 20;

/** A course of ring gates. */
export class RingCourse {
  constructor(scene, rings) {
    this.group = new THREE.Group();
    this.group.name = 'ring-course';
    this.rings = [];
    this.next = 0;
    const tubeGeo = new THREE.TorusGeometry(RING_RADIUS, 1.6, 10, 40);
    const glowTex = softDiscTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)', 64, false);
    for (const r of rings) {
      const mat = new THREE.MeshStandardMaterial({ color: '#ff8a1e', emissive: '#ff6a00', emissiveIntensity: 1.2, roughness: 0.4, metalness: 0.1 });
      const mesh = new THREE.Mesh(tubeGeo, mat);
      const dir = headingVector(r.heading);
      mesh.position.set(r.x, r.y, r.z);
      mesh.rotation.y = -Math.atan2(dir.x, -dir.z);
      mesh.castShadow = true;
      // Four marker lamps around the hoop.
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffd080', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        lamp.scale.setScalar(9);
        lamp.position.set(Math.cos(a) * RING_RADIUS, Math.sin(a) * RING_RADIUS, 0);
        mesh.add(lamp);
      }
      this.group.add(mesh);
      this.rings.push({ ...r, mesh, normal: new THREE.Vector3(dir.x, 0, dir.z), passed: false });
    }
    scene.add(this.group);
    this.refresh();
  }

  get total() {
    return this.rings.length;
  }

  get passedCount() {
    return this.rings.filter((r) => r.passed).length;
  }

  current() {
    return this.rings[this.next] ?? null;
  }

  refresh(time = 0) {
    this.rings.forEach((r, i) => {
      const mat = r.mesh.material;
      if (r.passed) {
        mat.color.set('#3fe07a');
        mat.emissive.set('#13a040');
        mat.emissiveIntensity = 0.5;
        mat.opacity = 0.35;
        mat.transparent = true;
      } else if (i === this.next) {
        mat.color.set('#ffb21e');
        mat.emissive.set('#ff8a00');
        mat.emissiveIntensity = 1.4 + Math.sin(time * 6) * 0.5;
        r.mesh.scale.setScalar(1 + Math.sin(time * 4) * 0.04);
      } else {
        mat.color.set('#ff7a2a');
        mat.emissive.set('#a03a00');
        mat.emissiveIntensity = 0.6;
      }
    });
  }

  /** Check the segment prev -> pos against the next ring. Returns 'pass', 'miss' or null. */
  test(prev, pos) {
    const r = this.current();
    if (!r) return null;
    const c = r.mesh.position;
    const d0 = (prev.x - c.x) * r.normal.x + (prev.z - c.z) * r.normal.z;
    const d1 = (pos.x - c.x) * r.normal.x + (pos.z - c.z) * r.normal.z;
    if (d0 < 0 && d1 >= 0) {
      const t = d0 / (d0 - d1);
      const x = prev.x + (pos.x - prev.x) * t;
      const y = prev.y + (pos.y - prev.y) * t;
      const z = prev.z + (pos.z - prev.z) * t;
      const off = Math.hypot(x - c.x, y - c.y, z - c.z);
      if (off <= RING_RADIUS - 1) {
        r.passed = true;
        this.next++;
        return 'pass';
      }
      if (off <= RING_RADIUS + 3) return 'clip';
      if (off < 140) return 'miss';
    }
    return null;
  }

  dispose(scene) {
    scene.remove(this.group);
  }
}

export { RING_RADIUS };

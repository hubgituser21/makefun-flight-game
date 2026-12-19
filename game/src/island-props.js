// Life on the islands: palms and rainforest, stilt villages with coloured roofs, jetties with
// outrigger boats, the Lontar hangar and tower, a lighthouse, the volcano observatory and a radio mast.
import * as THREE from 'three';
import { heightAt, surfaceAt } from './terrain.js';
import { ISLANDS, VILLAGES, DOCKS, LANDMARKS, RUNWAYS, runwayPoint, headingVector } from './world-map.js';
import { makeRng } from './rng.js';
import { part, bakedMesh } from './mesh-kit.js';

const ROOF_COLOURS = ['#b5462f', '#c9643a', '#8f3a2c', '#3e6b8a', '#c7a24a', '#6d8f3c'];
const WALL_COLOURS = ['#e8dcc0', '#d9c39a', '#f1e9d8', '#c9b48a', '#a7c4c9'];

function nearVillageOrRunway(x, z) {
  for (const v of VILLAGES) if (Math.hypot(x - v.x, z - v.z) < v.r + 30) return true;
  for (const rw of RUNWAYS) {
    const d = headingVector(rw.heading);
    const rx = x - rw.x;
    const rz = z - rw.z;
    if (Math.abs(rx * d.x + rz * d.z) < rw.length / 2 + 120 && Math.abs(rx * -d.z + rz * d.x) < rw.width / 2 + 45) return true;
  }
  return false;
}

function scatterVegetation(rng) {
  const palms = [];
  const trees = [];
  for (const isl of ISLANDS) {
    const tries = isl.kind === 'volcano' ? 5200 : isl.kind === 'atoll' ? 900 : 2600;
    for (let i = 0; i < tries; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * isl.r * 1.05;
      const x = isl.x + Math.cos(a) * d;
      const z = isl.z + Math.sin(a) * d;
      const h = heightAt(x, z);
      if (h < 2 || nearVillageOrRunway(x, z)) continue;
      const slope = Math.abs(heightAt(x + 8, z) - h) + Math.abs(heightAt(x, z + 8) - h);
      if (slope > 9) continue;
      if (h < 30 && rng() < 0.85) palms.push({ x, z, h, s: rng.range(0.8, 1.35), lean: rng.range(-0.25, 0.25), turn: rng() * 6.28 });
      else if (h < 520 && isl.kind !== 'atoll' && rng() < (isl.kind === 'rock' ? 0.25 : 0.7)) trees.push({ x, z, h, s: rng.range(0.8, 1.6), turn: rng() * 6.28 });
    }
  }
  return { palms, trees };
}

function instanced(geometry, material, items, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  items.forEach((it, i) => {
    place(it, p, e, s);
    q.setFromEuler(e);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildVegetation(rng) {
  const { palms, trees } = scatterVegetation(rng);
  const group = new THREE.Group();
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.55, 11, 5);
  trunkGeo.translate(0, 5.5, 0);
  const crownParts = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    crownParts.push(part(new THREE.BoxGeometry(1.4, 0.25, 6.5), i % 2 ? '#3f8a3a' : '#4f9c3f', { pos: [Math.cos(a) * 2.8, 10.6, Math.sin(a) * 2.8], rot: [0, -a + Math.PI / 2, 0.35], order: 'YXZ' }));
  }
  crownParts.push(part(new THREE.IcosahedronGeometry(0.9, 0), '#6b4f2a', { pos: [0, 10.8, 0] }));
  const lambert = new THREE.MeshLambertMaterial({ color: '#7a5c3a', flatShading: true });
  group.add(
    instanced(trunkGeo, lambert, palms, (it, p, e, s) => {
      p.set(it.x, it.h - 0.5, it.z);
      e.set(it.lean, it.turn, it.lean * 0.5);
      s.setScalar(it.s);
    }),
  );
  const crown = bakedMesh(crownParts);
  group.add(
    instanced(crown.geometry, crown.material, palms, (it, p, e, s) => {
      p.set(it.x, it.h - 0.5, it.z);
      e.set(it.lean, it.turn, it.lean * 0.5);
      s.setScalar(it.s);
    }),
  );
  const treeGeo = new THREE.IcosahedronGeometry(6, 0);
  treeGeo.scale(1, 0.8, 1);
  treeGeo.translate(0, 8, 0);
  const treeMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
  const treeMesh = instanced(treeGeo, treeMat, trees, (it, p, e, s) => {
    p.set(it.x, it.h - 1, it.z);
    e.set(0, it.turn, 0);
    s.set(it.s, it.s * 1.1, it.s);
  });
  const shade = new THREE.Color();
  trees.forEach((it, i) => {
    shade.set(it.h > 260 ? '#6f8a5a' : i % 3 === 0 ? '#3b7f3a' : i % 3 === 1 ? '#4d9440' : '#2f6c32');
    treeMesh.setColorAt(i, shade);
  });
  group.add(treeMesh);
  group.userData.counts = { palms: palms.length, trees: trees.length };
  return group;
}

function buildVillages(rng) {
  const parts = [];
  for (const v of VILLAGES) {
    let placed = 0;
    for (let t = 0; t < v.houses * 8 && placed < v.houses; t++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * v.r;
      const x = v.x + Math.cos(a) * d;
      const z = v.z + Math.sin(a) * d;
      const h = heightAt(x, z);
      if (h < 1.5 || surfaceAt(x, z).kind === 'runway') continue;
      const w = rng.range(7, 12);
      const l = rng.range(9, 15);
      const turn = rng() * Math.PI;
      const stilt = 1.6;
      const wall = rng.pick(WALL_COLOURS);
      const roof = rng.pick(ROOF_COLOURS);
      parts.push(part(new THREE.BoxGeometry(w, 3.6, l), wall, { pos: [x, h + stilt + 1.8, z], rot: [0, turn, 0] }));
      const roofGeo = new THREE.ConeGeometry(1, 1, 4, 1);
      roofGeo.rotateY(Math.PI / 4);
      parts.push(part(roofGeo, roof, { pos: [x, h + stilt + 3.6 + 2.2, z], rot: [0, turn, 0], scale: [w * 0.82, 4.4, l * 0.82] }));
      parts.push(part(new THREE.BoxGeometry(w + 1, stilt, l + 1), '#5a4632', { pos: [x, h + stilt / 2, z], rot: [0, turn, 0] }));
      placed++;
    }
    // A mosque-like meeting hall with a green dome marks each village centre.
    const h0 = Math.max(heightAt(v.x, v.z), 1);
    parts.push(part(new THREE.BoxGeometry(16, 7, 16), '#efe6d2', { pos: [v.x, h0 + 3.5, v.z] }));
    parts.push(part(new THREE.SphereGeometry(6, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#2f8a5a', { pos: [v.x, h0 + 7, v.z] }));
  }
  return bakedMesh(parts);
}

function buildDocksAndBoats(rng) {
  const parts = [];
  for (const d of DOCKS) {
    const dir = headingVector(d.heading);
    const yaw = -Math.atan2(dir.x, -dir.z);
    for (let s = 0; s < d.length; s += 10) {
      const x = d.x + dir.x * s;
      const z = d.z + dir.z * s;
      parts.push(part(new THREE.BoxGeometry(6, 0.6, 10.5), '#8a6a45', { pos: [x, 1.6, z], rot: [0, yaw, 0] }));
      parts.push(part(new THREE.CylinderGeometry(0.3, 0.3, 6, 5), '#4f3b28', { pos: [x - dir.z * 3, -1, z + dir.x * 3] }));
      parts.push(part(new THREE.CylinderGeometry(0.3, 0.3, 6, 5), '#4f3b28', { pos: [x + dir.z * 3, -1, z - dir.x * 3] }));
    }
    for (let b = 0; b < 5; b++) {
      const s = 20 + b * 24;
      const side = b % 2 ? 9 : -9;
      const x = d.x + dir.x * s - dir.z * side;
      const z = d.z + dir.z * s + dir.x * side;
      const turn = yaw + rng.range(-0.3, 0.3);
      const hull = rng.pick(['#d64933', '#2e7bbf', '#f0c23a', '#2f9a6a']);
      parts.push(part(new THREE.BoxGeometry(1.6, 1.0, 9), hull, { pos: [x, 0.4, z], rot: [0, turn, 0] }));
      parts.push(part(new THREE.BoxGeometry(5.5, 0.2, 0.2), '#3b2c1e', { pos: [x, 1.1, z], rot: [0, turn, 0] }));
      parts.push(part(new THREE.BoxGeometry(0.3, 0.3, 7), '#e8dcc0', { pos: [x + Math.cos(turn) * 2.7, 0.3, z - Math.sin(turn) * 2.7], rot: [0, turn, 0] }));
      parts.push(part(new THREE.BoxGeometry(0.3, 0.3, 7), '#e8dcc0', { pos: [x - Math.cos(turn) * 2.7, 0.3, z + Math.sin(turn) * 2.7], rot: [0, turn, 0] }));
    }
  }
  return bakedMesh(parts);
}

function buildAirfieldBuildings() {
  const parts = [];
  for (const rw of RUNWAYS) {
    const dir = headingVector(rw.heading);
    const yaw = -Math.atan2(dir.x, -dir.z);
    const side = rw.width / 2 + 55;
    const hp = runwayPoint(rw, -rw.length * 0.15, side);
    const h = Math.max(heightAt(hp.x, hp.z), rw.elev);
    const big = rw.id === 'lontar';
    const hangarGeo = new THREE.CylinderGeometry(big ? 14 : 9, big ? 14 : 9, big ? 34 : 22, 10, 1, false, 0, Math.PI);
    parts.push(part(hangarGeo, '#9aa3a6', { pos: [hp.x, h, hp.z], rot: [0, yaw, Math.PI / 2], order: 'YXZ' }));
    parts.push(part(new THREE.BoxGeometry(big ? 26 : 16, big ? 12 : 8, 0.5), '#3a3f44', { pos: [hp.x + dir.x * (big ? 17 : 11), h + (big ? 6 : 4), hp.z + dir.z * (big ? 17 : 11)], rot: [0, yaw, 0] }));
    // Tower (big field) or a fuel shed.
    const tp = runwayPoint(rw, rw.length * 0.12, side + 10);
    const th = Math.max(heightAt(tp.x, tp.z), rw.elev);
    if (big) {
      parts.push(part(new THREE.BoxGeometry(6, 16, 6), '#e6e1d4', { pos: [tp.x, th + 8, tp.z] }));
      parts.push(part(new THREE.BoxGeometry(9, 4, 9), '#2b4a63', { pos: [tp.x, th + 18, tp.z] }));
      parts.push(part(new THREE.BoxGeometry(10, 0.8, 10), '#d64933', { pos: [tp.x, th + 20.4, tp.z] }));
    } else {
      parts.push(part(new THREE.BoxGeometry(8, 4, 6), '#c7b08a', { pos: [tp.x, th + 2, tp.z] }));
      parts.push(part(new THREE.CylinderGeometry(1.8, 1.8, 5, 8), '#d64933', { pos: [tp.x + 7, th + 2.5, tp.z] }));
    }
    // Windsock near the threshold.
    const wp = runwayPoint(rw, -rw.length / 2 + 60, -(rw.width / 2 + 22));
    const wh = Math.max(heightAt(wp.x, wp.z), rw.elev);
    parts.push(part(new THREE.CylinderGeometry(0.2, 0.25, 8, 5), '#dddddd', { pos: [wp.x, wh + 4, wp.z] }));
    const sock = new THREE.ConeGeometry(0.9, 5, 8, 1, true);
    parts.push(part(sock, '#ff7a1a', { pos: [wp.x + 2.4, wh + 7.6, wp.z], rot: [0, 0, Math.PI / 2 + 0.15] }));
  }
  return bakedMesh(parts);
}

function buildLandmarks() {
  const parts = [];
  const glows = [];
  for (const lm of LANDMARKS) {
    const h = heightAt(lm.x, lm.z);
    if (lm.kind === 'lighthouse') {
      for (let i = 0; i < 6; i++) parts.push(part(new THREE.CylinderGeometry(3.2 - i * 0.25, 3.4 - i * 0.25, 5, 10), i % 2 ? '#d33a2c' : '#f3efe6', { pos: [lm.x, h + 2.5 + i * 5, lm.z] }));
      parts.push(part(new THREE.CylinderGeometry(2.4, 2.4, 3, 10), '#ffe9a6', { pos: [lm.x, h + 32, lm.z] }));
      parts.push(part(new THREE.ConeGeometry(3, 3, 10), '#3a3a3a', { pos: [lm.x, h + 35, lm.z] }));
      glows.push({ x: lm.x, y: h + 32, z: lm.z, color: '#fff2b0', size: 22 });
    } else if (lm.kind === 'observatory') {
      parts.push(part(new THREE.BoxGeometry(14, 6, 10), '#e9e4da', { pos: [lm.x, h + 3, lm.z] }));
      parts.push(part(new THREE.SphereGeometry(5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#c9ced3', { pos: [lm.x + 3, h + 6, lm.z] }));
      parts.push(part(new THREE.CylinderGeometry(0.3, 0.3, 18, 4), '#888888', { pos: [lm.x - 5, h + 9, lm.z] }));
      glows.push({ x: lm.x - 5, y: h + 18.5, z: lm.z, color: '#ff4030', size: 8 });
    } else if (lm.kind === 'mast') {
      for (let i = 0; i < 8; i++) parts.push(part(new THREE.CylinderGeometry(0.6, 0.9, 6, 4), i % 2 ? '#d33a2c' : '#f3efe6', { pos: [lm.x, h + 3 + i * 6, lm.z] }));
      glows.push({ x: lm.x, y: h + 49, z: lm.z, color: '#ff3020', size: 10 });
    }
  }
  return { mesh: bakedMesh(parts), glows };
}

/** Villagers waiting at the end of the Seruni jetty, some in conical caping hats, with bundles. */
function buildVillagers(rng) {
  const parts = [];
  const shirts = ['#d64933', '#2e7bbf', '#f0c23a', '#2f9a6a', '#8e4ec9', '#f3efe6', '#e8642a', '#3a8fb0'];
  for (let i = 0; i < 8; i++) {
    const x = 700 + (i % 2 ? 1.6 : -1.6) + rng.range(-0.4, 0.4);
    const z = 2372 - Math.floor(i / 2) * 3.2 + rng.range(-0.5, 0.5);
    const y = 1.9;
    const tall = rng.range(0.85, 1.05);
    parts.push(part(new THREE.CylinderGeometry(0.32, 0.4, 1.15 * tall, 6), shirts[i], { pos: [x, y + 0.75 * tall, z] }));
    parts.push(part(new THREE.CylinderGeometry(0.18, 0.2, 0.6 * tall, 5), '#3a3f55', { pos: [x, y + 0.2, z] }));
    parts.push(part(new THREE.SphereGeometry(0.26, 8, 6), '#9a6440', { pos: [x, y + 1.55 * tall, z] }));
    if (i % 3 === 0) parts.push(part(new THREE.ConeGeometry(0.6, 0.35, 10), '#d9c38a', { pos: [x, y + 1.85 * tall, z] }));
    if (i % 3 === 1) parts.push(part(new THREE.BoxGeometry(0.6, 0.45, 0.5), '#a8743a', { pos: [x + 0.55, y + 0.5, z] }));
  }
  const mesh = bakedMesh(parts);
  mesh.name = 'villagers-seruni';
  return mesh;
}

/** Everything placed on the islands, plus warm point glows the night sorties light up. */
export function buildIslandProps(seed = 7) {
  const rng = makeRng(seed);
  const group = new THREE.Group();
  group.name = 'island-props';
  const veg = buildVegetation(rng);
  group.add(veg, buildVillages(rng), buildDocksAndBoats(rng), buildAirfieldBuildings(), buildVillagers(rng));
  const { mesh, glows } = buildLandmarks();
  group.add(mesh);
  group.userData.glows = glows;
  group.userData.counts = veg.userData.counts;
  return group;
}

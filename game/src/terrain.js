// Terrain of Nusa Seruni: an analytic height function (cheap enough for collision every frame) and
// low-poly, flat-shaded island meshes coloured by height, slope and volcanic ash.
import * as THREE from 'three';
import { fbm, ridged, smoothstep, clamp, lerp } from './rng.js';
import { ISLANDS, RUNWAYS, BAYS, headingVector } from './world-map.js';
import { softDiscTexture } from './mesh-kit.js';

const SEABED = -42;

function islandProfile(isl, x, z) {
  const dx = x - isl.x;
  const dz = z - isl.z;
  const raw = Math.hypot(dx, dz) / isl.r;
  if (raw > 1.6) return SEABED;
  // Irregular coastline: warp the radius with low-frequency noise.
  const warp = 1 + (fbm(x * 0.00055 + isl.r, z * 0.00055, 3, 7) - 0.5) * 0.55;
  const d = raw * warp;
  if (isl.kind === 'volcano') {
    const cone = Math.pow(clamp(1 - d, 0, 1), 1.35);
    let h = isl.peak * cone;
    const gullies = ridged(x * 0.0021, z * 0.0021, 3, 3);
    h -= gullies * 70 * cone * (1 - cone * 0.6);
    h += (fbm(x * 0.004, z * 0.004, 3, 9) - 0.5) * 40 * cone;
    // Crater bowl at the summit.
    if (raw < 0.085) h -= (1 - raw / 0.085) ** 1.5 * 190;
    // Gentle coastal shelf so the village and bay have flat ground.
    h = lerp(SEABED, h, smoothstep(1.12, 0.92, d)) + smoothstep(1.05, 0.75, d) * 18;
    return h;
  }
  if (isl.kind === 'atoll') {
    const ring = 1 - Math.abs(d - 0.78) / 0.2;
    const h = ring > 0 ? 4 + ring * isl.peak * (0.6 + fbm(x * 0.01, z * 0.01, 2, 5) * 0.6) : -6 - (d < 0.78 ? 3 : 20);
    return lerp(SEABED, h, smoothstep(1.3, 0.95, d));
  }
  const mask = smoothstep(1.05, 0.25, d);
  const hills = fbm(x * 0.0024, z * 0.0024, 4, isl.kind === 'rock' ? 21 : 11);
  let h;
  if (isl.kind === 'rock') {
    const cliff = smoothstep(1.0, 0.82, d);
    h = cliff * (35 + hills * isl.peak * 0.9 * smoothstep(0.95, 0.2, d)) + (ridged(x * 0.004, z * 0.004, 2, 4) - 0.5) * 30 * cliff;
  } else {
    h = mask * isl.peak * (0.35 + hills * 0.9) * smoothstep(1.0, 0.45, d) + smoothstep(1.02, 0.8, d) * 6;
  }
  return lerp(SEABED, h - 3, smoothstep(1.25, 0.9, d));
}

/** Weight (0..1) of a runway's flattening at (x, z), with a soft shoulder. */
function runwayMask(rw, x, z) {
  const d = headingVector(rw.heading);
  const rx = x - rw.x;
  const rz = z - rw.z;
  const along = rx * d.x + rz * d.z;
  const across = rx * -d.z + rz * d.x;
  const a = smoothstep(rw.length / 2 + 320, rw.length / 2 + 40, Math.abs(along));
  const c = smoothstep(rw.width / 2 + 300, rw.width / 2 + 40, Math.abs(across));
  return a * c;
}

/**
 * Approach corridors: beyond each end of a strip the ground is cut below a 2.2-degree slope, so a
 * pilot on a normal glide path always clears the hills (a cleared valley leading to the threshold).
 */
function approachCap(rw, x, z, h) {
  const d = headingVector(rw.heading);
  const rx = x - rw.x;
  const rz = z - rw.z;
  const along = Math.abs(rx * d.x + rz * d.z) - rw.length / 2 - 40;
  if (along < 0 || along > 2600) return h;
  const across = Math.abs(rx * -d.z + rz * d.x);
  const widen = rw.width / 2 + 90 + along * 0.15;
  const m = smoothstep(widen + 260, widen, across);
  if (m <= 0) return h;
  const cap = rw.elev - 1 + along * 0.04;
  return lerp(h, Math.min(h, cap), m);
}

/** Ground or seabed height in metres at (x, z). Sea level is 0. */
export function heightAt(x, z) {
  let h = SEABED;
  for (const isl of ISLANDS) {
    const ih = islandProfile(isl, x, z);
    if (ih > h) h = ih;
  }
  for (const rw of RUNWAYS) {
    const m = runwayMask(rw, x, z);
    if (m > 0) h = lerp(h, rw.elev, m);
    h = Math.min(h, approachCap(rw, x, z, h));
  }
  for (const bay of BAYS) {
    const m = smoothstep(bay.r, bay.r * 0.55, Math.hypot(x - bay.x, z - bay.z));
    if (m > 0) h = Math.min(h, lerp(h, bay.depth, m));
  }
  return h;
}

/** What is under (x, z): the runway the point lies on, if any, and whether it is open water. */
export function surfaceAt(x, z) {
  const ground = heightAt(x, z);
  for (const rw of RUNWAYS) {
    const d = headingVector(rw.heading);
    const rx = x - rw.x;
    const rz = z - rw.z;
    const along = rx * d.x + rz * d.z;
    const across = rx * -d.z + rz * d.x;
    if (Math.abs(along) <= rw.length / 2 + 25 && Math.abs(across) <= rw.width / 2 + 6) {
      return { kind: 'runway', height: rw.elev, runway: rw, along, across };
    }
  }
  if (ground < 0) return { kind: 'water', height: 0, depth: -ground };
  return { kind: 'land', height: ground };
}

const PALETTE = {
  sand: new THREE.Color('#e9d49c'),
  wetSand: new THREE.Color('#c9b27c'),
  grass: new THREE.Color('#79a94a'),
  jungle: new THREE.Color('#3d7433'),
  darkJungle: new THREE.Color('#2b5a2b'),
  rock: new THREE.Color('#7b6a5a'),
  cliff: new THREE.Color('#5f5148'),
  ash: new THREE.Color('#8c8780'),
  basalt: new THREE.Color('#463f3c'),
  scorched: new THREE.Color('#5a3a2c'),
  lava: new THREE.Color('#ff6a1e'),
  coral: new THREE.Color('#e7e0c4'),
};

function colourFor(isl, x, h, slope, z, out) {
  const n = fbm(x * 0.01, z * 0.01, 2, 77);
  if (h < 2.5) return out.copy(h < 0.6 ? PALETTE.wetSand : PALETTE.sand);
  if (isl.kind === 'atoll') return out.copy(h < 7 ? PALETTE.coral : PALETTE.grass).lerp(PALETTE.jungle, n * 0.4);
  if (isl.kind === 'volcano') {
    const dist = Math.hypot(x - isl.x, z - isl.z);
    if (dist < 330 && h > 900) return out.copy(PALETTE.scorched).lerp(PALETTE.lava, smoothstep(250, 80, dist) * 0.9);
    // A lava channel running down the north-east flank.
    const ang = Math.atan2(x, -z);
    const channel = Math.abs(ang - lavaChannelAngle(dist));
    if (channel < 0.035 && h > 220 && dist < 1900) return out.copy(PALETTE.lava).lerp(PALETTE.scorched, smoothstep(0.012, 0.035, channel));
    if (h > 560) return out.copy(PALETTE.basalt).lerp(PALETTE.ash, n * 0.5 + slope * 0.4);
    if (h > 260) return out.copy(PALETTE.ash).lerp(PALETTE.rock, n * 0.6).lerp(PALETTE.jungle, smoothstep(420, 260, h) * 0.5);
    return out.copy(PALETTE.jungle).lerp(PALETTE.grass, n * 0.7).lerp(PALETTE.ash, 0.18);
  }
  if (slope > 0.55) return out.copy(isl.kind === 'rock' ? PALETTE.cliff : PALETTE.rock).lerp(PALETTE.basalt, n * 0.3);
  if (isl.kind === 'rock') return out.copy(PALETTE.rock).lerp(PALETTE.grass, smoothstep(0.35, 0.1, slope) * 0.6 * n);
  if (h < 40) return out.copy(PALETTE.grass).lerp(PALETTE.jungle, n * 0.6);
  return out.copy(PALETTE.jungle).lerp(PALETTE.darkJungle, n);
}

/**
 * One flat-shaded mesh per island: a regular grid over its bounds, triangles below the sea floor of
 * the lagoons dropped, each triangle coloured by its centroid.
 */
export function buildIslandMeshes() {
  const group = new THREE.Group();
  group.name = 'islands';
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const c = new THREE.Color();
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pc = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  for (const isl of ISLANDS) {
    const span = isl.r * 1.3;
    const cell = isl.kind === 'volcano' ? 46 : 30;
    const n = Math.ceil((span * 2) / cell);
    const heights = new Float32Array((n + 1) * (n + 1));
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        heights[j * (n + 1) + i] = heightAt(isl.x - span + i * cell, isl.z - span + j * cell);
      }
    }
    const pos = [];
    const col = [];
    const tri = (ax, az, ah, bx, bz, bh, cx, cz, ch) => {
      if (ah < -4 && bh < -4 && ch < -4) return;
      pa.set(ax, ah, az);
      pb.set(bx, bh, bz);
      pc.set(cx, ch, cz);
      e1.subVectors(pb, pa);
      e2.subVectors(pc, pa);
      e1.cross(e2).normalize();
      const slope = 1 - Math.abs(e1.y);
      const mh = (ah + bh + ch) / 3;
      colourFor(isl, (ax + bx + cx) / 3, mh, slope, (az + bz + cz) / 3, c);
      pos.push(ax, ah, az, bx, bh, bz, cx, ch, cz);
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    };
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x0 = isl.x - span + i * cell;
        const z0 = isl.z - span + j * cell;
        const x1 = x0 + cell;
        const z1 = z0 + cell;
        const h00 = heights[j * (n + 1) + i];
        const h10 = heights[j * (n + 1) + i + 1];
        const h01 = heights[(j + 1) * (n + 1) + i];
        const h11 = heights[(j + 1) * (n + 1) + i + 1];
        if ((i + j) % 2 === 0) {
          tri(x0, z0, h00, x0, z1, h01, x1, z1, h11);
          tri(x0, z0, h00, x1, z1, h11, x1, z0, h10);
        } else {
          tri(x0, z0, h00, x0, z1, h01, x1, z0, h10);
          tri(x1, z0, h10, x0, z1, h01, x1, z1, h11);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = `island-${isl.id}`;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  // The crater's molten lake glows on its own.
  const lake = new THREE.Mesh(
    new THREE.CircleGeometry(120, 18),
    new THREE.MeshBasicMaterial({ color: '#ff7a2a', fog: false }),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(0, heightAt(0, 0) + 6, 0);
  lake.name = 'crater-lava';
  group.add(lake);
  group.add(buildLavaFlow());
  return group;
}

/** Path of the lava channel down the north-east flank (the same line colourFor paints). */
function lavaChannelAngle(dist) {
  return 0.75 - Math.sin(dist * 0.004) * 0.08;
}

/** The lava flow: an unlit ribbon laid on the channel, white-hot in the middle, with a glow above it. */
function buildLavaFlow() {
  const flow = new THREE.Group();
  flow.name = 'lava-flow';
  const pos = [];
  const col = [];
  const idx = [];
  const hot = new THREE.Color('#ffd27a');
  const edge = new THREE.Color('#e8360c');
  const glowTex = softDiscTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64, false);
  let rows = 0;
  for (let d = 300; d <= 1900; d += 20) {
    const a = lavaChannelAngle(d);
    const cx = Math.sin(a) * d;
    const cz = -Math.cos(a) * d;
    if (heightAt(cx, cz) < 220) break;
    const half = Math.max(6, d * 0.016) * (0.8 + 0.2 * Math.sin(d * 0.03));
    for (const side of [-1, 0, 1]) {
      const x = cx + Math.cos(a) * half * side;
      const z = cz + Math.sin(a) * half * side;
      pos.push(x, heightAt(x, z) + 1.4, z);
      const c = side === 0 ? hot : edge;
      col.push(c.r, c.g, c.b);
    }
    if (rows > 0) {
      const b = (rows - 1) * 3;
      const t = rows * 3;
      idx.push(b, t, b + 1, b + 1, t, t + 1, b + 1, t + 1, b + 2, b + 2, t + 1, t + 2);
    }
    if (rows % 5 === 0) {
      const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ff6a20', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55, fog: false }));
      g.position.set(cx, heightAt(cx, cz) + 8, cz);
      g.scale.setScalar(half * 5);
      flow.add(g);
    }
    rows++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const ribbon = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  flow.add(ribbon);
  return flow;
}

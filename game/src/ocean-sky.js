// Sea, sky and light. The sea takes its colour from a depth map baked from the terrain, so reefs
// and lagoons glow turquoise; a procedural normal map ripples it. The sky is a gradient dome whose
// colours shift with each sortie's time of day and with how much ash is in the air.
import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { WORLD_HALF } from './world-map.js';
import { valueNoise } from './rng.js';

/** Times of day a sortie can fly in. */
export const SKY_MOODS = {
  morning: { zenith: '#3f7fc4', horizon: '#cfe3ee', sun: '#fff3d6', sunDir: [0.55, 0.62, 0.35], hemiSky: '#cfe6ff', hemiGround: '#5c6b3e', sunPower: 2.6, fogNear: 2200, fogFar: 15000 },
  noon: { zenith: '#2f6fbe', horizon: '#d8ecf2', sun: '#ffffff', sunDir: [0.3, 0.9, 0.2], hemiSky: '#d9ecff', hemiGround: '#61703f', sunPower: 2.8, fogNear: 2500, fogFar: 16000 },
  ashen: { zenith: '#5c6b80', horizon: '#c9b7a0', sun: '#ffe2b8', sunDir: [-0.4, 0.55, 0.6], hemiSky: '#cbbfae', hemiGround: '#4c4a3c', sunPower: 2.1, fogNear: 1500, fogFar: 11000 },
  dusk: { zenith: '#27305a', horizon: '#f2925a', sun: '#ffb27a', sunDir: [-0.75, 0.22, 0.45], hemiSky: '#9aa0c8', hemiGround: '#3a2e2a', sunPower: 2.0, fogNear: 1600, fogFar: 12000 },
};

function makeWaterNormalMap(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const h = (x, y) => valueNoise(x / 18, y / 18, 3) * 0.6 + valueNoise(x / 7, y / 7, 5) * 0.4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = h((x + 1) % size, y) - h((x - 1 + size) % size, y);
      const dy = h(x, (y + 1) % size) - h(x, (y - 1 + size) % size);
      const i = (y * size + x) * 4;
      img.data[i] = 128 + dx * 300;
      img.data[i + 1] = 128 + dy * 300;
      img.data[i + 2] = 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(520, 520);
  return tex;
}

/** Depth-tinted sea colour map covering the whole archipelago. */
function makeSeaColourMap(size = 320) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const deep = new THREE.Color('#1f78a8');
  const mid = new THREE.Color('#22a2bc');
  const shallow = new THREE.Color('#58e0cf');
  const foam = new THREE.Color('#bff3e6');
  const c = new THREE.Color();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wx = -WORLD_HALF + ((x + 0.5) / size) * WORLD_HALF * 2;
      const wz = -WORLD_HALF + ((y + 0.5) / size) * WORLD_HALF * 2;
      const depth = -heightAt(wx, wz);
      if (depth < 1.5) c.copy(foam);
      else if (depth < 12) c.copy(shallow).lerp(mid, (depth - 1.5) / 10.5);
      else c.copy(mid).lerp(deep, Math.min(1, (depth - 12) / 26));
      const i = (y * size + x) * 4;
      img.data[i] = c.r * 255;
      img.data[i + 1] = c.g * 255;
      img.data[i + 2] = c.b * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function buildOcean() {
  const normalMap = makeWaterNormalMap();
  const material = new THREE.MeshPhongMaterial({
    map: makeSeaColourMap(),
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    shininess: 90,
    specular: new THREE.Color('#bfe7ff'),
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2), material);
  sea.rotation.x = -Math.PI / 2;
  sea.receiveShadow = true;
  sea.name = 'sea';
  // Open ocean beyond the map, so the horizon never shows an edge.
  const outer = new THREE.Mesh(
    new THREE.RingGeometry(WORLD_HALF * 0.999, WORLD_HALF * 6, 64, 1),
    new THREE.MeshPhongMaterial({ color: '#1f78a8', shininess: 60, specular: new THREE.Color('#9fd0ff') }),
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.05;
  const group = new THREE.Group();
  group.add(sea, outer);
  group.userData.normalMap = normalMap;
  return group;
}

export function animateOcean(ocean, t) {
  const nm = ocean.userData.normalMap;
  nm.offset.set((t * 0.004) % 1, (t * 0.0025) % 1);
}

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const skyFragment = /* glsl */ `
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 sunColour;
uniform vec3 sunDir;
uniform float ash;
varying vec3 vDir;
void main() {
  float h = clamp(vDir.y, -0.2, 1.0);
  vec3 col = mix(horizon, zenith, pow(max(h, 0.0), 0.55));
  float sun = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
  col += sunColour * (pow(sun, 900.0) * 2.5 + pow(sun, 12.0) * 0.35);
  col = mix(col, vec3(0.55, 0.5, 0.46), ash * 0.6 * (1.0 - h * 0.5));
  gl_FragColor = vec4(col, 1.0);
}`;

export function buildSky() {
  const uniforms = {
    zenith: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
    sunColour: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3() },
    ash: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(40000, 32, 16),
    new THREE.ShaderMaterial({ uniforms, vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  sky.name = 'sky';
  sky.renderOrder = -10;
  return sky;
}

/** Sun, hemisphere light and fog, all tuned together for one sky mood. */
export function buildLights(scene) {
  const hemi = new THREE.HemisphereLight('#cfe6ff', '#5c6b3e', 1.15);
  const sun = new THREE.DirectionalLight('#ffffff', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = -90;
  cam.right = 90;
  cam.top = 90;
  cam.bottom = -90;
  cam.near = 10;
  cam.far = 900;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.4;
  scene.add(hemi, sun, sun.target);
  scene.fog = new THREE.Fog('#cfe3ee', 2200, 15000);
  return { hemi, sun };
}

/** Apply a sky mood, then thicken the haze by `ash` (0..1). */
export function applyMood(world, moodName, ash = 0) {
  const mood = SKY_MOODS[moodName] ?? SKY_MOODS.morning;
  const u = world.sky.material.uniforms;
  u.zenith.value.set(mood.zenith);
  u.horizon.value.set(mood.horizon);
  u.sunColour.value.set(mood.sun);
  u.sunDir.value.set(...mood.sunDir).normalize();
  u.ash.value = ash;
  world.lights.sun.color.set(mood.sun);
  world.lights.sun.intensity = mood.sunPower * (1 - ash * 0.45);
  world.lights.hemi.color.set(mood.hemiSky);
  world.lights.hemi.groundColor.set(mood.hemiGround);
  const fogCol = new THREE.Color(mood.horizon).lerp(new THREE.Color('#8a8076'), ash * 0.85);
  world.scene.fog.color.copy(fogCol);
  world.scene.fog.near = mood.fogNear * (1 - ash * 0.9) + 40 * ash;
  world.scene.fog.far = mood.fogFar * (1 - ash * 0.88) + 200 * ash;
  world.moodSunDir = new THREE.Vector3(...mood.sunDir).normalize();
}

/** Keep the sun's shadow box centred on the aircraft. */
export function followSun(world, focus) {
  const sun = world.lights.sun;
  const d = world.moodSunDir ?? new THREE.Vector3(0.5, 0.7, 0.3).normalize();
  sun.position.set(focus.x + d.x * 400, focus.y + d.y * 400, focus.z + d.z * 400);
  sun.target.position.copy(focus);
  sun.target.updateMatrixWorld();
}

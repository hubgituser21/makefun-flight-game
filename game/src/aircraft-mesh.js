// The "Seruni Runner" PK-ASR: a high-wing amphibious floatplane modelled from primitives, with a
// spinning three-blade propeller, moving ailerons, elevator and rudder, lit nav lights, a beacon,
// a glowing instrument panel behind the windscreen, and the cargo crate it drops.
import * as THREE from 'three';
import { part, mergeParts, canvasTexture, softDiscTexture } from './mesh-kit.js';

const CREAM = '#efe6cf';
const ORANGE = '#e8642a';
const NAVY = '#24425e';
const GREY = '#c9ccd0';
const DARK = '#2b2f33';
const GLASS = '#1d2c3a';

function mesh(parts, opts = {}) {
  const m = new THREE.Mesh(
    mergeParts(parts),
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: opts.rough ?? 0.55, metalness: opts.metal ?? 0.15 }),
  );
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function decal(text, w, h, colour, flip = false) {
  const tex = canvasTexture(512, 128, (ctx, cw, ch) => {
    ctx.clearRect(0, 0, cw, ch);
    ctx.font = 'bold 92px Arial';
    ctx.fillStyle = colour;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (flip) {
      ctx.translate(cw, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillText(text, cw / 2, ch / 2 + 4);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
}

/** A hinged control surface: the pivot sits on the hinge line, the panel trails behind it. */
function hinged(geometry, colour, hingePos, offset) {
  const pivot = new THREE.Group();
  pivot.position.set(...hingePos);
  const m = mesh([part(geometry, colour, { pos: offset })]);
  pivot.add(m);
  return pivot;
}

export function buildAircraft() {
  const root = new THREE.Group();
  root.name = 'seruni-runner';
  const body = [];
  // Fuselage: cowling, cabin, tapering tail boom.
  body.push(part(new THREE.CylinderGeometry(0.78, 0.86, 1.5, 12), CREAM, { pos: [0, 0.15, -3.75], rot: [Math.PI / 2, 0, 0] }));
  body.push(part(new THREE.CylinderGeometry(0.62, 0.78, 0.25, 12), DARK, { pos: [0, 0.15, -4.55], rot: [Math.PI / 2, 0, 0] }));
  body.push(part(new THREE.BoxGeometry(1.55, 1.75, 3.4), CREAM, { pos: [0, 0.3, -1.45] }));
  body.push(part(new THREE.BoxGeometry(1.58, 0.28, 3.42), ORANGE, { pos: [0, -0.15, -1.45] }));
  body.push(part(new THREE.BoxGeometry(1.6, 0.12, 3.44), NAVY, { pos: [0, 0.05, -1.45] }));
  const boom = new THREE.CylinderGeometry(0.22, 0.8, 5.2, 10);
  body.push(part(boom, CREAM, { pos: [0, 0.55, 2.75], rot: [Math.PI / 2 + 0.07, 0, 0] }));
  body.push(part(new THREE.CylinderGeometry(0.25, 0.82, 5.25, 10, 1, true, Math.PI * 0.75, Math.PI * 0.5), ORANGE, { pos: [0, 0.53, 2.75], rot: [Math.PI / 2 + 0.07, 0, 0] }));
  // Windscreen and cabin windows.
  body.push(part(new THREE.BoxGeometry(1.4, 0.75, 0.1), GLASS, { pos: [0, 0.95, -3.0], rot: [-0.55, 0, 0] }));
  for (const side of [-1, 1]) {
    body.push(part(new THREE.BoxGeometry(0.06, 0.62, 0.9), GLASS, { pos: [side * 0.79, 0.75, -2.35] }));
    body.push(part(new THREE.BoxGeometry(0.06, 0.62, 0.8), GLASS, { pos: [side * 0.79, 0.75, -1.3] }));
    body.push(part(new THREE.BoxGeometry(0.06, 0.55, 0.65), GLASS, { pos: [side * 0.79, 0.75, -0.4] }));
  }
  // High wing with orange tips and struts.
  body.push(part(new THREE.BoxGeometry(14.2, 0.24, 1.85), CREAM, { pos: [0, 1.32, -1.6] }));
  for (const side of [-1, 1]) {
    body.push(part(new THREE.BoxGeometry(1.3, 0.26, 1.87), ORANGE, { pos: [side * 6.5, 1.32, -1.6] }));
    body.push(part(new THREE.CylinderGeometry(0.06, 0.06, 3.1, 5), GREY, { pos: [side * 1.95, 0.05, -1.65], rot: [0, 0, side * 0.95] }));
    body.push(part(new THREE.CylinderGeometry(0.06, 0.06, 3.1, 5), GREY, { pos: [side * 1.95, 0.05, -1.05], rot: [0, 0, side * 0.95] }));
  }
  // Tail: fin and horizontal stabiliser (moving parts are separate).
  const fin = new THREE.BoxGeometry(0.14, 1.9, 1.25);
  body.push(part(fin, CREAM, { pos: [0, 1.65, 4.75], rot: [-0.32, 0, 0] }));
  body.push(part(new THREE.BoxGeometry(0.16, 0.42, 1.3), ORANGE, { pos: [0, 2.35, 4.98], rot: [-0.32, 0, 0] }));
  body.push(part(new THREE.BoxGeometry(4.3, 0.12, 0.95), CREAM, { pos: [0, 0.85, 4.85] }));
  // Floats with spreader bars and struts.
  for (const side of [-1, 1]) {
    body.push(part(new THREE.CylinderGeometry(0.42, 0.42, 6.2, 10), GREY, { pos: [side * 1.7, -2.05, -0.6], rot: [Math.PI / 2, 0, 0] }));
    body.push(part(new THREE.ConeGeometry(0.42, 1.4, 10), GREY, { pos: [side * 1.7, -1.95, -4.4], rot: [-Math.PI / 2 + 0.12, 0, 0] }));
    body.push(part(new THREE.ConeGeometry(0.42, 1.1, 10), GREY, { pos: [side * 1.7, -1.95, 3.05], rot: [Math.PI / 2 - 0.1, 0, 0] }));
    body.push(part(new THREE.BoxGeometry(0.1, 0.18, 6.0), NAVY, { pos: [side * 2.13, -2.0, -0.6] }));
    body.push(part(new THREE.CylinderGeometry(0.07, 0.07, 2.0, 5), GREY, { pos: [side * 1.2, -1.15, -2.1], rot: [0, 0, side * 0.5] }));
    body.push(part(new THREE.CylinderGeometry(0.07, 0.07, 2.0, 5), GREY, { pos: [side * 1.2, -1.15, 0.6], rot: [0, 0, side * 0.5] }));
  }
  body.push(part(new THREE.BoxGeometry(3.4, 0.12, 0.2), GREY, { pos: [0, -1.65, -2.1] }));
  body.push(part(new THREE.BoxGeometry(3.4, 0.12, 0.2), GREY, { pos: [0, -1.65, 0.6] }));
  // Exhaust stub and step.
  body.push(part(new THREE.CylinderGeometry(0.08, 0.1, 0.6, 6), DARK, { pos: [0.7, -0.35, -3.2], rot: [Math.PI / 2 - 0.3, 0, 0] }));
  const airframe = mesh(body);
  airframe.name = 'airframe';
  root.add(airframe);

  // Instrument glow behind the windscreen: amber and green dials, lit.
  const panelTex = canvasTexture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#0b0f12';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      const x = 24 + i * 42;
      ctx.strokeStyle = i % 2 ? '#7dffb0' : '#ffc060';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, h / 2, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, h / 2);
      ctx.lineTo(x + 12 * Math.cos(i), h / 2 - 12 * Math.sin(i));
      ctx.stroke();
    }
  });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.42), new THREE.MeshBasicMaterial({ map: panelTex }));
  panel.position.set(0, 0.72, -2.78);
  panel.rotation.set(-0.25, Math.PI, 0);
  root.add(panel);

  // Registration and name decals.
  for (const side of [-1, 1]) {
    const reg = decal('PK-ASR', 2.4, 0.6, '#24425e', side < 0);
    reg.position.set(side * 0.6, 0.62, 2.4);
    reg.rotation.y = side * Math.PI / 2;
    root.add(reg);
    const name = decal('ASH RUNNER', 2.2, 0.55, '#e8642a', side < 0);
    name.position.set(side * 0.81, 0.0, -1.45);
    name.rotation.y = side * Math.PI / 2;
    root.add(name);
  }
  const wingTop = decal('PK-ASR', 5, 1.25, '#24425e');
  wingTop.position.set(-3.6, 1.46, -1.6);
  wingTop.rotation.set(-Math.PI / 2, 0, Math.PI);
  root.add(wingTop);

  // Propeller: spinner and three blades, plus a translucent disc that shows at high rpm.
  const prop = new THREE.Group();
  prop.position.set(0, 0.15, -4.75);
  const blades = [part(new THREE.ConeGeometry(0.32, 0.7, 10), ORANGE, { pos: [0, 0, -0.25], rot: [-Math.PI / 2, 0, 0] })];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    blades.push(part(new THREE.BoxGeometry(0.22, 1.25, 0.06), DARK, { pos: [Math.sin(a) * 0.68, Math.cos(a) * 0.68, 0], rot: [0.25, 0, -a] }));
    blades.push(part(new THREE.BoxGeometry(0.23, 0.18, 0.07), '#ffd23a', { pos: [Math.sin(a) * 1.25, Math.cos(a) * 1.25, 0], rot: [0.25, 0, -a] }));
  }
  const propMesh = mesh(blades, { metal: 0.4 });
  prop.add(propMesh);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.38, 32), new THREE.MeshBasicMaterial({ color: '#3a3a3a', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
  prop.add(disc);
  root.add(prop);

  // Moving control surfaces.
  const aileronL = hinged(new THREE.BoxGeometry(3.2, 0.12, 0.5), ORANGE, [-4.6, 1.3, -0.68], [0, 0, 0.25]);
  const aileronR = hinged(new THREE.BoxGeometry(3.2, 0.12, 0.5), ORANGE, [4.6, 1.3, -0.68], [0, 0, 0.25]);
  const elevator = hinged(new THREE.BoxGeometry(4.2, 0.1, 0.62), NAVY, [0, 0.85, 5.32], [0, 0, 0.31]);
  const rudder = hinged(new THREE.BoxGeometry(0.12, 1.7, 0.62), NAVY, [0, 1.75, 5.25], [0, 0, 0.31]);
  rudder.rotation.x = -0.32;
  const flapL = hinged(new THREE.BoxGeometry(2.6, 0.1, 0.45), CREAM, [-1.9, 1.28, -0.7], [0, 0, 0.22]);
  const flapR = hinged(new THREE.BoxGeometry(2.6, 0.1, 0.45), CREAM, [1.9, 1.28, -0.7], [0, 0, 0.22]);
  root.add(aileronL, aileronR, elevator, rudder, flapL, flapR);

  // Lights: red port, green starboard, white tail, red flashing beacon, landing light.
  const glowTex = softDiscTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64, false);
  const lamp = (color, pos, size) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.position.set(...pos);
    s.scale.setScalar(size);
    root.add(s);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshBasicMaterial({ color }));
    bulb.position.set(...pos);
    root.add(bulb);
    return s;
  };
  const navL = lamp('#ff2a2a', [-7.15, 1.32, -1.6], 1.6);
  const navR = lamp('#2aff5a', [7.15, 1.32, -1.6], 1.6);
  const tail = lamp('#ffffff', [0, 2.6, 5.35], 1.2);
  const beacon = lamp('#ff3a1a', [0, 1.25, 0.3], 1.8);
  const landing = lamp('#fff4d0', [-1.2, 1.2, -2.5], 2.2);

  // Cargo crate under the fuselage, released by the drop key.
  const crate = mesh([
    part(new THREE.BoxGeometry(1.1, 0.8, 1.4), '#a8743a', {}),
    part(new THREE.BoxGeometry(1.14, 0.12, 1.44), '#e8642a', { pos: [0, 0.2, 0] }),
  ]);
  crate.position.set(0, -0.85, -1.2);
  root.add(crate);

  const state = { propAngle: 0 };
  return {
    root,
    crate,
    /** Pose the moving parts. c: { pitch, roll, yaw, flaps (0..2), rpm (0..1), cargo (bool) } */
    animate(c, dt, t) {
      state.propAngle += dt * (8 + c.rpm * 110);
      prop.rotation.z = state.propAngle;
      propMesh.visible = c.rpm < 0.55 || Math.floor(t * 30) % 3 !== 0;
      disc.material.opacity = 0.05 + c.rpm * 0.25;
      aileronL.rotation.x = c.roll * 0.35;
      aileronR.rotation.x = -c.roll * 0.35;
      elevator.rotation.x = c.pitch * 0.4;
      rudder.rotation.y = -c.yaw * 0.4;
      flapL.rotation.x = flapR.rotation.x = c.flaps * 0.22;
      const blink = Math.sin(t * 7) > 0.6;
      beacon.material.opacity = blink ? 1 : 0.1;
      tail.material.opacity = Math.sin(t * 3.1) > 0.85 ? 1 : 0.5;
      navL.material.opacity = navR.material.opacity = 0.95;
      landing.visible = c.landingLight ?? false;
      crate.visible = c.cargo ?? false;
    },
  };
}

/** A free-falling supply crate with a parachute, spawned by a drop. */
export function buildDropCrate() {
  const g = new THREE.Group();
  const box = mesh([part(new THREE.BoxGeometry(1.1, 0.8, 1.4), '#a8743a'), part(new THREE.BoxGeometry(1.14, 0.12, 1.44), '#e8642a', { pos: [0, 0.2, 0] })]);
  g.add(box);
  const chute = mesh([
    part(new THREE.SphereGeometry(3.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), '#ff7a1a', { pos: [0, 5.2, 0] }),
    part(new THREE.SphereGeometry(3.25, 12, 6, 0, Math.PI * 2, 0, Math.PI / 6), '#f3efe6', { pos: [0, 5.2, 0] }),
  ]);
  chute.name = 'chute';
  chute.visible = false;
  g.add(chute);
  return g;
}

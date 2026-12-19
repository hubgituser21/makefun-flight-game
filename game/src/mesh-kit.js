// Small helpers for building models out of primitives: place a coloured primitive, then bake many
// of them into one vertex-coloured geometry so a whole village or airframe is a single draw call.
import * as THREE from 'three';

const tmpColor = new THREE.Color();

/**
 * A coloured primitive positioned in its parent's space.
 * opts: { pos: [x,y,z], rot: [x,y,z] (radians), scale: [x,y,z] | number }
 */
export function part(geometry, color, opts = {}) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(opts.rot ?? [0, 0, 0]), opts.order ?? 'XYZ'));
  const s = opts.scale === undefined ? [1, 1, 1] : typeof opts.scale === 'number' ? [opts.scale, opts.scale, opts.scale] : opts.scale;
  m.compose(new THREE.Vector3(...(opts.pos ?? [0, 0, 0])), q, new THREE.Vector3(...s));
  return { geometry, color, matrix: m };
}

/** Bake parts into one non-indexed BufferGeometry with per-vertex colour. */
export function mergeParts(parts) {
  const positions = [];
  const normals = [];
  const colors = [];
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  for (const p of parts) {
    const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry;
    const pos = g.getAttribute('position');
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const nor = g.getAttribute('normal');
    nm.getNormalMatrix(p.matrix);
    tmpColor.set(p.color);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(p.matrix);
      positions.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      normals.push(v.x, v.y, v.z);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return out;
}

/** A mesh from parts, flat-shaded and vertex-coloured. */
export function bakedMesh(parts, { flat = true, emissive = null, castShadow = true } = {}) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: flat });
  if (emissive) mat.emissive = new THREE.Color(emissive);
  const mesh = new THREE.Mesh(mergeParts(parts), mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

/** Draw a texture on a fresh canvas with a callback (ctx, w, h). */
export function canvasTexture(w, h, draw, { repeat = null, srgb = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  tex.anisotropy = 4;
  return tex;
}

/** A soft round sprite texture: used for ash puffs, smoke, glows and sparks. */
export function softDiscTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 128, lumpy = true) {
  return canvasTexture(size, size, (ctx, w) => {
    const r = w / 2;
    if (lumpy) {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const cx = r + Math.cos(a) * r * 0.28;
        const cy = r + Math.sin(a) * r * 0.28;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.62);
        g.addColorStop(0, inner);
        g.addColorStop(1, outer);
        ctx.fillStyle = g;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(0, 0, w, w);
      }
      ctx.globalAlpha = 1;
    }
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });
}

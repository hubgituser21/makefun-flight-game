// Round moving map, north up: the islands baked once from the height function, then the strips,
// lagoons, ash clouds, the plume's drift, ring gates, drop zones, the objective and the aircraft.
import { heightAt } from './terrain.js';
import { RUNWAYS, LAGOONS, WORLD_HALF, headingVector } from './world-map.js';
import { CRATER, ASH_WIND } from './volcano-ash.js';

const MAP_PX = 360;

function bakeIslands() {
  const c = document.createElement('canvas');
  c.width = c.height = MAP_PX;
  const g = c.getContext('2d');
  const img = g.createImageData(MAP_PX, MAP_PX);
  for (let y = 0; y < MAP_PX; y++) {
    for (let x = 0; x < MAP_PX; x++) {
      const wx = -WORLD_HALF + (x / MAP_PX) * WORLD_HALF * 2;
      const wz = -WORLD_HALF + (y / MAP_PX) * WORLD_HALF * 2;
      const h = heightAt(wx, wz);
      let r;
      let gr;
      let b;
      if (h < -10) [r, gr, b] = [14, 58, 88];
      else if (h < 0) [r, gr, b] = [34, 120, 136];
      else if (h < 4) [r, gr, b] = [222, 204, 150];
      else if (h < 250) [r, gr, b] = [70 + h * 0.1, 128 - h * 0.12, 60];
      else if (h < 800) [r, gr, b] = [120, 112, 104];
      else [r, gr, b] = [80, 70, 66];
      const i = (y * MAP_PX + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = gr;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

export class Minimap {
  constructor() {
    this.base = bakeIslands();
    this.rangeM = 6500;
  }

  /** Draw at (cx, cy) radius r. view: { pos, heading, target, rings, clouds, zones } */
  draw(g, cx, cy, r, view) {
    const scale = r / this.rangeM;
    const toScreen = (x, z) => [cx + (x - view.pos.x) * scale, cy + (z - view.pos.z) * scale];
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = '#0e3a58';
    g.fill();
    g.clip();
    const pxPerM = MAP_PX / (WORLD_HALF * 2);
    const sx = (view.pos.x + WORLD_HALF) * pxPerM - (this.rangeM * pxPerM);
    const sy = (view.pos.z + WORLD_HALF) * pxPerM - (this.rangeM * pxPerM);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.base, sx, sy, this.rangeM * 2 * pxPerM, this.rangeM * 2 * pxPerM, cx - r, cy - r, r * 2, r * 2);
    // Plume drift and ash clouds.
    g.fillStyle = 'rgba(70,60,55,0.55)';
    for (const c of view.clouds) {
      const [x, y] = toScreen(c.x, c.z);
      g.beginPath();
      g.arc(x, y, c.r * 1.2 * scale, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(70,60,55,0.6)';
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(...toScreen(CRATER.x, CRATER.z));
    g.lineTo(...toScreen(CRATER.x + ASH_WIND.x * 4000, CRATER.z + ASH_WIND.z * 4000));
    g.stroke();
    // Strips and lagoons.
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    for (const rw of RUNWAYS) {
      const d = headingVector(rw.heading);
      const [x1, y1] = toScreen(rw.x - d.x * rw.length / 2, rw.z - d.z * rw.length / 2);
      const [x2, y2] = toScreen(rw.x + d.x * rw.length / 2, rw.z + d.z * rw.length / 2);
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
    g.strokeStyle = 'rgba(120,240,255,0.8)';
    g.lineWidth = 1.5;
    for (const l of LAGOONS) {
      const [x, y] = toScreen(l.x, l.z);
      g.beginPath();
      g.arc(x, y, l.r * scale, 0, Math.PI * 2);
      g.stroke();
    }
    // Crater.
    const [vx, vy] = toScreen(CRATER.x, CRATER.z);
    g.fillStyle = '#ff6a1e';
    g.beginPath();
    g.arc(vx, vy, 4, 0, Math.PI * 2);
    g.fill();
    // Rings and drop zones.
    g.fillStyle = '#ffb21e';
    for (const ring of view.rings) {
      const [x, y] = toScreen(ring.x, ring.z);
      g.globalAlpha = ring.passed ? 0.3 : 1;
      g.beginPath();
      g.arc(x, y, ring.next ? 4.5 : 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    for (const zn of view.zones) {
      const [x, y] = toScreen(zn.x, zn.z);
      g.strokeStyle = zn.hit ? '#3fe07a' : '#ff8a2a';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 5, 0, Math.PI * 2);
      g.stroke();
    }
    if (view.target) {
      const [x, y] = toScreen(view.target.x, view.target.z);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.5;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(x, y);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#ff8a1e';
      g.beginPath();
      g.moveTo(x, y - 7);
      g.lineTo(x + 7, y);
      g.lineTo(x, y + 7);
      g.lineTo(x - 7, y);
      g.closePath();
      g.fill();
    }
    g.restore();
    // Aircraft at the centre, pointing along its heading.
    g.save();
    g.translate(cx, cy);
    g.rotate((view.heading * Math.PI) / 180);
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#000000';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -11);
    g.lineTo(9, 7);
    g.lineTo(0, 3);
    g.lineTo(-9, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    // Ring and north mark.
    g.strokeStyle = '#e8642a';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = 'bold 16px Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', cx, cy - r + 13);
    g.font = 'bold 12px Arial';
    g.fillStyle = '#cfe3ee';
    g.fillText(`${(this.rangeM / 1852).toFixed(1)} NM`, cx, cy + r - 12);
  }
}

// HUD tapes drawn on the overlay canvas: airspeed tape (left), altitude tape with vertical-speed
// bar (right), heading tape with the objective bug (top), the flight-path marker, the objective
// marker or edge arrow, and score pop-ups. Big digits so they read when the screen is shrunk.

const PANEL = 'rgba(8,16,24,0.62)';
const LINE = '#e9f3f7';
const AMBER = '#ffb21e';
const GREEN = '#5dff9a';
const RED = '#ff4a3a';

function box(g, x, y, w, h, fill = PANEL, stroke = 'rgba(255,255,255,0.25)') {
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
  g.strokeStyle = stroke;
  g.lineWidth = 1.5;
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

function readout(g, x, y, w, h, text, colour = '#ffffff', size = 34, pointer = 0) {
  g.fillStyle = '#05090c';
  g.strokeStyle = colour;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  if (pointer > 0) {
    g.lineTo(x + w, y + h / 2 - 8);
    g.lineTo(x + w + pointer, y + h / 2);
    g.lineTo(x + w, y + h / 2 + 8);
  }
  g.lineTo(x + w, y + h);
  g.lineTo(x, y + h);
  if (pointer < 0) {
    g.lineTo(x, y + h / 2 + 8);
    g.lineTo(x + pointer, y + h / 2);
    g.lineTo(x, y + h / 2 - 8);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = colour;
  g.font = `bold ${size}px Consolas, "Lucida Console", monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x + w / 2, y + h / 2 + 2);
}

/** Airspeed tape in knots, with stall (red), flap (white) and normal (green) bands. */
export function drawSpeedTape(g, x, top, h, ias, { stallKt = 54, flapKt = 85, trend = 0 } = {}) {
  const w = 92;
  box(g, x, top, w, h);
  const pxPerKt = 3.4;
  const mid = top + h / 2;
  g.save();
  g.beginPath();
  g.rect(x, top, w, h);
  g.clip();
  const band = (from, to, col) => {
    const y1 = mid - (to - ias) * pxPerKt;
    const y2 = mid - (from - ias) * pxPerKt;
    g.fillStyle = col;
    g.fillRect(x + w - 10, y1, 8, y2 - y1);
  };
  band(0, stallKt, RED);
  band(stallKt - 10, flapKt, '#f3f3f3');
  band(stallKt, 125, GREEN);
  band(125, 145, AMBER);
  g.strokeStyle = LINE;
  g.fillStyle = LINE;
  g.font = 'bold 20px Consolas, monospace';
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  const lo = Math.floor((ias - h / 2 / pxPerKt) / 5) * 5;
  for (let k = lo; k < ias + h / 2 / pxPerKt; k += 5) {
    if (k < 0) continue;
    const y = mid - (k - ias) * pxPerKt;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x + w - 12, y);
    g.lineTo(x + w - (k % 10 === 0 ? 26 : 19), y);
    g.stroke();
    if (k % 10 === 0) g.fillText(String(k), x + w - 30, y);
  }
  // Trend arrow: where the speed will be in 6 seconds.
  if (Math.abs(trend) > 1) {
    g.strokeStyle = '#ff6ad5';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x + w - 4, mid);
    g.lineTo(x + w - 4, mid - trend * pxPerKt * 6);
    g.stroke();
  }
  g.restore();
  readout(g, x - 6, mid - 24, w - 4, 48, String(Math.round(ias)).padStart(3, ' '), ias < stallKt ? RED : '#ffffff', 36, 14);
  g.fillStyle = '#cfe3ee';
  g.font = 'bold 18px Arial';
  g.textAlign = 'center';
  g.fillText('IAS KT', x + w / 2, top - 14);
}

/** Altitude tape in feet with a vertical speed bar and radar altitude. */
export function drawAltTape(g, x, top, h, alt, vs, agl) {
  const w = 104;
  box(g, x, top, w, h);
  const pxPerFt = 0.36;
  const mid = top + h / 2;
  g.save();
  g.beginPath();
  g.rect(x, top, w, h);
  g.clip();
  g.strokeStyle = LINE;
  g.fillStyle = LINE;
  g.font = 'bold 19px Consolas, monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const lo = Math.floor((alt - h / 2 / pxPerFt) / 50) * 50;
  for (let a = lo; a < alt + h / 2 / pxPerFt; a += 50) {
    const y = mid - (a - alt) * pxPerFt;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x + 2, y);
    g.lineTo(x + (a % 100 === 0 ? 18 : 10), y);
    g.stroke();
    if (a % 200 === 0 && a >= 0) g.fillText(String(a), x + 22, y);
  }
  // Ground (radar) band.
  const groundY = mid + agl * pxPerFt;
  if (groundY < top + h) {
    g.fillStyle = 'rgba(140,90,40,0.75)';
    g.fillRect(x, groundY, w, top + h - groundY);
    g.strokeStyle = AMBER;
    g.beginPath();
    for (let k = x; k < x + w; k += 10) {
      g.moveTo(k, groundY);
      g.lineTo(k + 10, groundY + 10);
    }
    g.stroke();
  }
  g.restore();
  readout(g, x + 10, mid - 24, w - 4, 48, String(Math.round(alt)).padStart(4, ' '), agl < 150 ? AMBER : '#ffffff', 34, -14);
  // VSI bar.
  const vx = x + w + 8;
  box(g, vx, top + 20, 20, h - 40);
  const vsClamped = Math.max(-2000, Math.min(2000, vs));
  const vy = mid - (vsClamped / 2000) * (h / 2 - 24);
  g.fillStyle = vs < -800 ? RED : GREEN;
  g.fillRect(vx + 3, Math.min(mid, vy), 14, Math.abs(vy - mid));
  g.fillStyle = '#cfe3ee';
  g.font = 'bold 18px Arial';
  g.textAlign = 'center';
  g.fillText('ALT FT', x + w / 2, top - 14);
  g.font = 'bold 17px Consolas, monospace';
  g.fillStyle = vs < -800 ? RED : '#ffffff';
  g.fillText(`${vs >= 0 ? '+' : ''}${Math.round(vs / 10) * 10} FPM`, x + w / 2 + 10, top + h + 16);
  g.fillStyle = agl < 150 ? AMBER : '#cfe3ee';
  g.fillText(`RA ${Math.max(0, Math.round(agl))}`, x + w / 2 + 10, top + h + 38);
}

const CARDINALS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

/** Heading tape with cardinal letters and the bearing bug to the objective. */
export function drawHeadingTape(g, cx, y, w, heading, bug = null) {
  const h = 46;
  const x = cx - w / 2;
  box(g, x, y, w, h);
  const pxPerDeg = 4.2;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = LINE;
  g.fillStyle = LINE;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lo = Math.floor((heading - w / 2 / pxPerDeg) / 5) * 5;
  for (let d = lo; d < heading + w / 2 / pxPerDeg; d += 5) {
    const px = cx + (d - heading) * pxPerDeg;
    const dd = ((d % 360) + 360) % 360;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(px, y + h);
    g.lineTo(px, y + h - (dd % 10 === 0 ? 14 : 8));
    g.stroke();
    if (CARDINALS[dd] !== undefined) {
      g.font = 'bold 22px Arial';
      g.fillStyle = dd % 90 === 0 ? AMBER : LINE;
      g.fillText(CARDINALS[dd], px, y + 17);
    } else if (dd % 30 === 0) {
      g.font = 'bold 18px Consolas, monospace';
      g.fillStyle = LINE;
      g.fillText(String(dd / 10).padStart(2, '0'), px, y + 17);
    }
  }
  if (bug !== null) {
    let rel = bug - heading;
    rel = ((rel + 540) % 360) - 180;
    const bx = cx + Math.max(-w / 2 + 10, Math.min(w / 2 - 10, rel * pxPerDeg));
    g.fillStyle = '#ff8a1e';
    g.beginPath();
    g.moveTo(bx - 10, y + h);
    g.lineTo(bx + 10, y + h);
    g.lineTo(bx, y + h - 14);
    g.fill();
  }
  g.restore();
  readout(g, cx - 40, y + h - 4, 80, 36, String(Math.round(heading) % 360).padStart(3, '0'), '#ffffff', 28);
}

/** Flight-path marker: where the aircraft is actually going. */
export function drawFlightPath(g, x, y, colour = GREEN) {
  g.strokeStyle = colour;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(x, y, 9, 0, Math.PI * 2);
  g.moveTo(x - 24, y);
  g.lineTo(x - 9, y);
  g.moveTo(x + 9, y);
  g.lineTo(x + 24, y);
  g.moveTo(x, y - 9);
  g.lineTo(x, y - 18);
  g.stroke();
}

/** Objective brackets on screen, or an arrow at the edge pointing to it. */
export function drawObjective(g, vw, vh, scr, label, distM) {
  const text = `${label}  ${distM > 1852 ? (distM / 1852).toFixed(1) + ' NM' : Math.round(distM) + ' M'}`;
  g.font = 'bold 18px Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (scr.onScreen) {
    const s = Math.max(14, Math.min(40, 1800 / Math.max(distM, 1) * 10));
    g.strokeStyle = '#ffb21e';
    g.lineWidth = 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      g.beginPath();
      g.moveTo(scr.x + sx * s, scr.y + sy * s * 0.5);
      g.lineTo(scr.x + sx * s, scr.y + sy * s);
      g.lineTo(scr.x + sx * s * 0.5, scr.y + sy * s);
      g.stroke();
    }
    const tw = g.measureText(text).width + 16;
    g.fillStyle = 'rgba(8,16,24,0.7)';
    g.fillRect(scr.x - tw / 2, scr.y - s - 30, tw, 24);
    g.fillStyle = '#ffd27a';
    g.fillText(text, scr.x, scr.y - s - 17);
    return;
  }
  const cx = vw / 2;
  const cy = vh * 0.45;
  const a = Math.atan2(scr.y - cy, scr.x - cx);
  const r = Math.min(vw * 0.3, vh * 0.3);
  const ax = cx + Math.cos(a) * r;
  const ay = cy + Math.sin(a) * r;
  g.save();
  g.translate(ax, ay);
  g.rotate(a);
  g.fillStyle = '#ffb21e';
  g.beginPath();
  g.moveTo(26, 0);
  g.lineTo(-8, -16);
  g.lineTo(0, 0);
  g.lineTo(-8, 16);
  g.closePath();
  g.fill();
  g.restore();
  g.fillStyle = '#ffd27a';
  g.fillText(text, ax, ay + 30);
}

/** Score and event pop-ups rising from the centre. */
export function drawPopups(g, vw, vh, popups) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  popups.forEach((p, i) => {
    const a = Math.max(0, Math.min(1, 2.6 - p.age, p.age + 0.5 > 0 ? 1 : 0));
    g.globalAlpha = a;
    g.font = p.big ? 'bold 34px Arial' : 'bold 26px Arial';
    const y = vh * 0.33 - i * 36 - Math.max(p.age, 0) * 14;
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(0,0,0,0.7)';
    g.strokeText(p.text, vw / 2, y);
    g.fillStyle = p.bad ? '#ff6a5a' : p.big ? '#7dffb0' : '#ffe08a';
    g.fillText(p.text, vw / 2, y);
  });
  g.globalAlpha = 1;
}

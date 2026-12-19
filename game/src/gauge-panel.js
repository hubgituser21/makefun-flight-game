// The lit instrument panel along the bottom of the screen: eight analog gauges (airspeed, attitude,
// altimeter, heading, vertical speed, tachometer, exhaust gas temperature, fuel) with glowing
// markings and needles, set in a riveted panel.
import { EGT } from './damage-fuel.js';

const GLOW = '#ffcf7a';
const FACE = '#0d1114';

function bezel(g, cx, cy, r) {
  const grd = g.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.2, cx, cy, r + 6);
  grd.addColorStop(0, '#5b6168');
  grd.addColorStop(1, '#1b1e21');
  g.fillStyle = grd;
  g.beginPath();
  g.arc(cx, cy, r + 6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = FACE;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  // Backlight.
  const lit = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  lit.addColorStop(0, 'rgba(255,190,100,0.14)');
  lit.addColorStop(1, 'rgba(255,190,100,0)');
  g.fillStyle = lit;
  g.fill();
}

function arcBand(g, cx, cy, r, a0, a1, colour, width = 6) {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.beginPath();
  g.arc(cx, cy, r, a0, a1);
  g.stroke();
}

function ticks(g, cx, cy, r, a0, a1, n, major, colour = GLOW) {
  g.strokeStyle = colour;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const big = i % major === 0;
    g.lineWidth = big ? 2.5 : 1.3;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * (r - (big ? 11 : 6)), cy + Math.sin(a) * (r - (big ? 11 : 6)));
    g.lineTo(cx + Math.cos(a) * (r - 1), cy + Math.sin(a) * (r - 1));
    g.stroke();
  }
}

function needle(g, cx, cy, a, len, colour = '#fff4d6', width = 3.5) {
  g.save();
  g.shadowColor = colour;
  g.shadowBlur = 8;
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - Math.cos(a) * len * 0.18, cy - Math.sin(a) * len * 0.18);
  g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
  g.stroke();
  g.restore();
  g.fillStyle = '#2a2a2a';
  g.beginPath();
  g.arc(cx, cy, 4.5, 0, Math.PI * 2);
  g.fill();
}

function label(g, cx, y, text, colour = GLOW, size = 13) {
  g.fillStyle = colour;
  g.font = `bold ${size}px Arial`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, cx, y);
}

const START = Math.PI * 0.75;
const SWEEP = Math.PI * 1.5;
const ang = (v, lo, hi) => START + SWEEP * Math.max(0, Math.min(1, (v - lo) / (hi - lo)));

function airspeedGauge(g, cx, cy, r, t) {
  bezel(g, cx, cy, r);
  arcBand(g, cx, cy, r - 4, ang(45, 0, 160), ang(85, 0, 160), '#e9e9e9', 4);
  arcBand(g, cx, cy, r - 9, ang(54, 0, 160), ang(125, 0, 160), '#3fe07a');
  arcBand(g, cx, cy, r - 9, ang(125, 0, 160), ang(145, 0, 160), '#ffb21e');
  arcBand(g, cx, cy, r - 9, ang(145, 0, 160), ang(160, 0, 160), '#ff3a2a');
  ticks(g, cx, cy, r, START, START + SWEEP, 16, 2);
  label(g, cx, cy + r * 0.42, 'KNOTS', GLOW, 10);
  label(g, cx, cy - r * 0.3, String(Math.round(t.ias)), '#ffffff', 17);
  needle(g, cx, cy, ang(t.ias, 0, 160), r * 0.8);
}

function attitudeGauge(g, cx, cy, r, t) {
  bezel(g, cx, cy, r);
  g.save();
  g.beginPath();
  g.arc(cx, cy, r - 2, 0, Math.PI * 2);
  g.clip();
  g.translate(cx, cy);
  g.rotate((-t.roll * Math.PI) / 180);
  const off = Math.max(-r, Math.min(r, t.pitch * 2.2));
  g.fillStyle = '#2f7fd0';
  g.fillRect(-r * 2, -r * 2 + off, r * 4, r * 2);
  g.fillStyle = '#8a5a2c';
  g.fillRect(-r * 2, off, r * 4, r * 2);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-r, off);
  g.lineTo(r, off);
  for (let p = -20; p <= 20; p += 10) {
    if (!p) continue;
    const y = off - p * 2.2;
    g.moveTo(-r * 0.25, y);
    g.lineTo(r * 0.25, y);
  }
  g.stroke();
  g.restore();
  // Fixed aircraft symbol.
  g.strokeStyle = '#ffb21e';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(cx - r * 0.55, cy);
  g.lineTo(cx - r * 0.18, cy);
  g.lineTo(cx, cy + 8);
  g.lineTo(cx + r * 0.18, cy);
  g.lineTo(cx + r * 0.55, cy);
  g.stroke();
  // Bank scale.
  ticks(g, cx, cy, r, -Math.PI * 0.83, -Math.PI * 0.17, 6, 3, '#ffffff');
}

function altimeterGauge(g, cx, cy, r, t) {
  bezel(g, cx, cy, r);
  ticks(g, cx, cy, r, -Math.PI / 2, Math.PI * 1.5, 50, 5);
  g.fillStyle = GLOW;
  g.font = 'bold 13px Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    g.fillText(String(i), cx + Math.cos(a) * (r - 20), cy + Math.sin(a) * (r - 20));
  }
  const alt = Math.max(0, t.altFt);
  label(g, cx, cy + r * 0.38, `${Math.round(alt)}`, '#ffffff', 13);
  needle(g, cx, cy, -Math.PI / 2 + ((alt % 10000) / 10000) * Math.PI * 2, r * 0.45, '#ffb21e', 5);
  needle(g, cx, cy, -Math.PI / 2 + ((alt % 1000) / 1000) * Math.PI * 2, r * 0.8);
}

function headingGauge(g, cx, cy, r, t) {
  bezel(g, cx, cy, r);
  g.save();
  g.translate(cx, cy);
  g.rotate((-t.heading * Math.PI) / 180);
  for (let d = 0; d < 360; d += 10) {
    const a = (d * Math.PI) / 180 - Math.PI / 2;
    g.strokeStyle = GLOW;
    g.lineWidth = d % 30 === 0 ? 2.5 : 1.2;
    g.beginPath();
    g.moveTo(Math.cos(a) * (r - (d % 30 === 0 ? 11 : 6)), Math.sin(a) * (r - (d % 30 === 0 ? 11 : 6)));
    g.lineTo(Math.cos(a) * (r - 1), Math.sin(a) * (r - 1));
    g.stroke();
    if (d % 90 === 0) {
      g.save();
      g.translate(Math.cos(a) * (r - 22), Math.sin(a) * (r - 22));
      g.rotate(a + Math.PI / 2);
      g.fillStyle = d === 0 ? '#ff7a3a' : '#ffffff';
      g.font = 'bold 15px Arial';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d], 0, 0);
      g.restore();
    }
  }
  if (t.bug !== null && t.bug !== undefined) {
    const a = (t.bug * Math.PI) / 180 - Math.PI / 2;
    g.fillStyle = '#ff8a1e';
    g.beginPath();
    g.arc(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4), 5, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  // Little aircraft.
  g.fillStyle = '#ffb21e';
  g.beginPath();
  g.moveTo(cx, cy - 16);
  g.lineTo(cx + 4, cy + 6);
  g.lineTo(cx + 15, cy + 8);
  g.lineTo(cx + 4, cy + 11);
  g.lineTo(cx, cy + 16);
  g.lineTo(cx - 4, cy + 11);
  g.lineTo(cx - 15, cy + 8);
  g.lineTo(cx - 4, cy + 6);
  g.closePath();
  g.fill();
}

function vsiGauge(g, cx, cy, r, t) {
  bezel(g, cx, cy, r);
  const a0 = Math.PI;
  const map = (v) => a0 + (Math.max(-2000, Math.min(2000, v)) / 2000) * Math.PI * 0.85;
  ticks(g, cx, cy, r, a0 - Math.PI * 0.85, a0 + Math.PI * 0.85, 20, 5);
  label(g, cx + r * 0.25, cy - r * 0.35, 'UP', GLOW, 11);
  label(g, cx + r * 0.25, cy + r * 0.35, 'DN', GLOW, 11);
  label(g, cx + r * 0.38, cy, `${Math.round(t.vsFpm / 100) / 10}k`, '#ffffff', 12);
  // Needle sweeps up for climb (counter-clockwise from the 9 o'clock rest position).
  needle(g, cx, cy, map(t.vsFpm), r * 0.8);
}

function tachGauge(g, cx, cy, r, t) {
  bezel(g, cx, cy, r);
  arcBand(g, cx, cy, r - 9, ang(2100, 0, 3000), ang(2600, 0, 3000), '#3fe07a');
  arcBand(g, cx, cy, r - 9, ang(2700, 0, 3000), ang(3000, 0, 3000), '#ff3a2a');
  ticks(g, cx, cy, r, START, START + SWEEP, 30, 5);
  const rpm = t.rpm * 2700;
  label(g, cx, cy + r * 0.42, 'RPM', GLOW, 10);
  label(g, cx, cy - r * 0.3, String(Math.round(rpm / 10) * 10), '#ffffff', 15);
  needle(g, cx, cy, ang(rpm, 0, 3000), r * 0.8);
}

function egtGauge(g, cx, cy, r, t, time) {
  bezel(g, cx, cy, r);
  const lo = 300;
  const hi = 1000;
  arcBand(g, cx, cy, r - 9, ang(lo, lo, hi), ang(EGT.caution, lo, hi), '#3fe07a');
  arcBand(g, cx, cy, r - 9, ang(EGT.caution, lo, hi), ang(EGT.power, lo, hi), '#ffb21e');
  arcBand(g, cx, cy, r - 9, ang(EGT.power, lo, hi), ang(hi, lo, hi), '#ff3a2a', 8);
  ticks(g, cx, cy, r, START, START + SWEEP, 14, 2);
  const hot = t.egt > EGT.caution;
  label(g, cx, cy + r * 0.42, '°C', GLOW, 11);
  label(g, cx, cy - r * 0.3, String(Math.round(t.egt)), hot ? (Math.sin(time * 10) > 0 ? '#ff5a3a' : '#ffffff') : '#ffffff', 16);
  needle(g, cx, cy, ang(t.egt, lo, hi), r * 0.8, hot ? '#ff8a6a' : '#fff4d6');
}

function fuelGauge(g, cx, cy, r, t) {
  bezel(g, cx, cy, r);
  const a0 = Math.PI * 0.8;
  const a1 = Math.PI * 2.2;
  arcBand(g, cx, cy, r - 9, a0, a0 + (a1 - a0) * 0.15, '#ff3a2a');
  ticks(g, cx, cy, r, a0, a1, 8, 2);
  label(g, cx - r * 0.55, cy + r * 0.45, 'E', '#ff7a5a', 14);
  label(g, cx + r * 0.55, cy + r * 0.45, 'F', GLOW, 14);
  label(g, cx, cy + r * 0.42, `${Math.round(t.fuelL)} L`, '#ffffff', 13);
  needle(g, cx, cy, a0 + (a1 - a0) * Math.max(0, Math.min(1, t.fuel)), r * 0.8);
}

const GAUGES = [
  ['AIRSPEED', airspeedGauge],
  ['ATTITUDE', attitudeGauge],
  ['ALTIMETER', altimeterGauge],
  ['HEADING', headingGauge],
  ['VERT SPEED', vsiGauge],
  ['TACH', tachGauge],
  ['ENGINE TEMP', egtGauge],
  ['FUEL', fuelGauge],
];

/** Draw the panel across the bottom of a vw x vh HUD; returns its top edge. */
export function drawGaugePanel(g, vw, vh, t, time, height = 150) {
  const top = vh - height - 30;
  // Panel body with a soft top edge, rivets and a glare-shield lip.
  const grd = g.createLinearGradient(0, top, 0, top + height);
  grd.addColorStop(0, '#2a3036');
  grd.addColorStop(1, '#14181b');
  g.fillStyle = grd;
  const n = GAUGES.length;
  const gap = 132;
  const width = n * gap + 40;
  const x0 = vw / 2 - width / 2;
  g.beginPath();
  g.moveTo(x0, top + height);
  g.lineTo(x0 + 18, top);
  g.lineTo(x0 + width - 18, top);
  g.lineTo(x0 + width, top + height);
  g.closePath();
  g.fill();
  g.strokeStyle = '#e8642a';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x0 + 18, top + 1.5);
  g.lineTo(x0 + width - 18, top + 1.5);
  g.stroke();
  g.fillStyle = '#5a6169';
  for (let i = 0; i < 18; i++) {
    g.beginPath();
    g.arc(x0 + 30 + (i * (width - 60)) / 17, top + 8, 2, 0, Math.PI * 2);
    g.fill();
  }
  const r = 52;
  GAUGES.forEach(([name, draw], i) => {
    const cx = vw / 2 - ((n - 1) * gap) / 2 + i * gap;
    const cy = top + 20 + r + 6;
    draw(g, cx, cy, r, t, time);
    const warn = (name === 'ENGINE TEMP' && t.egt > EGT.caution) || (name === 'FUEL' && t.fuel < 0.18) || (name === 'AIRSPEED' && t.stalled);
    label(g, cx, top + 13 + 2, name, warn ? '#ff6a4a' : '#cfd6dc', 12);
  });
  return top;
}

// Radio: a queue of calls from the people of Nusa Seruni, each shown with a portrait painted in
// code (face, hair, headset, cap, glasses, scarf) and typed out a few letters at a time.
import { CHARACTERS } from './missions.js';

const portraitCache = new Map();

/** Paint a character's portrait onto a canvas (cached per character and size). */
export function paintPortrait(id, size = 96) {
  const key = `${id}:${size}`;
  if (portraitCache.has(key)) return portraitCache.get(key);
  const c = CHARACTERS[id];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const s = size / 96;
  g.scale(s, s);
  // Background: radio-room glow.
  const bg = g.createLinearGradient(0, 0, 0, 96);
  bg.addColorStop(0, '#1d2a36');
  bg.addColorStop(1, '#0c1218');
  g.fillStyle = bg;
  g.fillRect(0, 0, 96, 96);
  g.fillStyle = c.accent;
  g.globalAlpha = 0.18;
  g.beginPath();
  g.arc(70, 22, 30, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  // Shoulders and scarf.
  g.fillStyle = c.helmet ? '#e8642a' : '#2c3e50';
  g.beginPath();
  g.ellipse(48, 100, 40, 26, 0, Math.PI, 0);
  g.fill();
  g.fillStyle = c.scarf;
  g.beginPath();
  g.moveTo(30, 78);
  g.lineTo(48, 92);
  g.lineTo(66, 78);
  g.lineTo(60, 74);
  g.lineTo(48, 84);
  g.lineTo(36, 74);
  g.fill();
  // Neck and head.
  g.fillStyle = c.skin;
  g.fillRect(41, 58, 14, 16);
  if (c.hijab) {
    g.fillStyle = c.hijab;
    g.beginPath();
    g.ellipse(48, 46, 25, 30, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(24, 50);
    g.lineTo(72, 50);
    g.lineTo(66, 82);
    g.lineTo(30, 82);
    g.fill();
  }
  g.fillStyle = c.skin;
  g.beginPath();
  g.ellipse(48, 44, 17, 21, 0, 0, Math.PI * 2);
  g.fill();
  if (!c.hijab) {
    g.fillStyle = c.hair;
    g.beginPath();
    g.ellipse(48, 31, 18, 11, 0, Math.PI, 0);
    g.fill();
    g.fillRect(30, 30, 5, 16);
    g.fillRect(61, 30, 5, 16);
  }
  if (c.cap) {
    g.fillStyle = c.cap;
    g.beginPath();
    g.ellipse(48, 28, 19, 10, 0, Math.PI, 0);
    g.fill();
    g.fillRect(29, 27, 38, 4);
    g.fillRect(44, 26, 30, 4);
  }
  // Eyes, brows, mouth.
  g.fillStyle = '#1a1210';
  g.fillRect(40, 42, 4, 3);
  g.fillRect(52, 42, 4, 3);
  g.fillRect(38, 38, 8, 2);
  g.fillRect(50, 38, 8, 2);
  g.fillStyle = '#6b3a2a';
  g.fillRect(43, 55, 10, 2);
  if (c.moustache) {
    g.fillStyle = c.hair;
    g.fillRect(40, 51, 16, 3);
  }
  if (c.glasses) {
    g.strokeStyle = '#e9e4da';
    g.lineWidth = 1.5;
    g.strokeRect(37, 39, 10, 8);
    g.strokeRect(49, 39, 10, 8);
    g.beginPath();
    g.moveTo(47, 43);
    g.lineTo(49, 43);
    g.stroke();
  }
  if (c.headset || c.helmet) {
    g.strokeStyle = '#222';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(48, 42, 21, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
    g.fillStyle = '#333';
    g.fillRect(25, 38, 7, 13);
    g.fillRect(64, 38, 7, 13);
    g.strokeStyle = '#444';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(29, 50);
    g.quadraticCurveTo(32, 60, 42, 58);
    g.stroke();
  }
  // Frame.
  g.strokeStyle = c.accent;
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, 93, 93);
  portraitCache.set(key, canvas);
  return canvas;
}

export class RadioChannel {
  constructor() {
    this.queue = [];
    this.current = null;
    this.log = [];
  }

  say(who, text, hold = 7) {
    this.queue.push({ who, text, hold });
  }

  /** Show a call immediately, typed out in full (screenshots use this). */
  sayNow(who, text) {
    this.current = { who, text, hold: 9999, age: 99, shown: text.length };
  }

  clear() {
    this.queue.length = 0;
    this.current = null;
  }

  update(dt) {
    if (this.current) {
      this.current.age += dt;
      this.current.shown = Math.min(this.current.text.length, Math.floor(this.current.age * 45));
      if (this.current.age > this.current.hold + this.current.text.length / 45) this.current = null;
    }
    if (!this.current && this.queue.length) {
      const next = this.queue.shift();
      this.current = { ...next, age: 0, shown: 0 };
      this.log.push(next);
      this.onCall?.(next);
    }
  }

  /** What the HUD shows: character, role, visible text. */
  view() {
    if (!this.current) return null;
    const c = CHARACTERS[this.current.who];
    return { id: this.current.who, name: c.name, role: c.role, text: this.current.text.slice(0, this.current.shown) };
  }
}

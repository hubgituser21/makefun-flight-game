// Keyboard and mouse. Stick axes ease toward the keys so the aircraft answers smoothly at every
// speed; holding the left mouse button flies with the mouse (offset from screen centre is stick
// deflection) and the wheel sets the throttle.
import { clamp } from './rng.js';

const KEYMAP = {
  pitchDown: ['KeyW', 'ArrowUp'],
  pitchUp: ['KeyS', 'ArrowDown'],
  rollLeft: ['KeyA', 'ArrowLeft'],
  rollRight: ['KeyD', 'ArrowRight'],
  yawLeft: ['KeyQ'],
  yawRight: ['KeyE'],
  throttleUp: ['ShiftLeft', 'ShiftRight', 'Equal', 'NumpadAdd', 'PageUp'],
  throttleDown: ['ControlLeft', 'ControlRight', 'Minus', 'NumpadSubtract', 'PageDown'],
  brake: ['KeyB'],
  crank: ['KeyX'],
};

export class Input {
  constructor(target) {
    this.down = new Set();
    this.pressed = new Set();
    this.axes = { pitch: 0, roll: 0, yaw: 0 };
    this.throttle = 0.6;
    this.flaps = 0;
    this.mouse = { active: false, x: 0, y: 0 };
    this.wheel = 0;
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      this.onAnyKey?.();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    target.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouse.active = true;
      this.onAnyKey?.();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.active = false;
    });
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    });
    target.addEventListener('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  held(action) {
    return KEYMAP[action].some((k) => this.down.has(k));
  }

  /** True once per key press. */
  hit(code) {
    return this.pressed.has(code);
  }

  /** Call at the end of each frame. */
  endFrame() {
    this.pressed.clear();
    this.wheel = 0;
  }

  /** Ease the stick axes and throttle; returns the control set the flight model reads. */
  controls(dt) {
    const ease = (cur, target, rate) => cur + clamp(target - cur, -rate * dt, rate * dt);
    let tp = (this.held('pitchUp') ? 1 : 0) - (this.held('pitchDown') ? 1 : 0);
    let tr = (this.held('rollRight') ? 1 : 0) - (this.held('rollLeft') ? 1 : 0);
    const ty = (this.held('yawRight') ? 1 : 0) - (this.held('yawLeft') ? 1 : 0);
    if (this.mouse.active) {
      tp = clamp(this.mouse.y * 1.6, -1, 1);
      tr = clamp(this.mouse.x * 1.6, -1, 1);
    }
    this.axes.pitch = ease(this.axes.pitch, tp, tp === 0 ? 5 : 3.2);
    this.axes.roll = ease(this.axes.roll, tr, tr === 0 ? 6 : 4);
    this.axes.yaw = ease(this.axes.yaw, ty, 4);
    if (this.held('throttleUp')) this.throttle += dt * 0.55;
    if (this.held('throttleDown')) this.throttle -= dt * 0.55;
    this.throttle = clamp(this.throttle - this.wheel * 0.05, 0, 1);
    if (this.hit('KeyF')) this.flaps = (this.flaps + 1) % 3;
    return {
      pitch: this.axes.pitch,
      roll: this.axes.roll,
      yaw: this.axes.yaw,
      throttle: this.throttle,
      flaps: this.flaps,
      brake: this.held('brake'),
      crank: this.held('crank'),
    };
  }
}

// Sound, all synthesised with Web Audio: a radial engine with propeller chop, wind that rises with
// airspeed, a gritty hiss inside ash, the stall horn, the ash and low-fuel alarms, gate chimes,
// crate thunks, splashes, touchdowns and the crash.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  /** Browsers only allow sound after a user gesture: call from a key or click. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);
    // Engine: two detuned oscillators through a low-pass, amplitude-chopped by the blades.
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 500;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'square';
    this.chop = ctx.createOscillator();
    this.chop.type = 'sine';
    this.chopDepth = ctx.createGain();
    this.chopDepth.gain.value = 0.25;
    this.chopGain = ctx.createGain();
    this.chopGain.gain.value = 0.75;
    this.chop.connect(this.chopDepth).connect(this.chopGain.gain);
    this.osc1.connect(this.engFilter);
    this.osc2.connect(this.engFilter);
    this.engFilter.connect(this.chopGain).connect(this.engGain).connect(this.master);
    this.osc1.start();
    this.osc2.start();
    this.chop.start();
    // Wind and ash: filtered noise.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
      d[i] = (Math.random() * 2 - 1) * 0.5 + last * 4;
    }
    this.noiseBuffer = noise;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noise;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();
    const ashSrc = ctx.createBufferSource();
    ashSrc.buffer = noise;
    ashSrc.loop = true;
    ashSrc.playbackRate.value = 1.7;
    this.ashFilter = ctx.createBiquadFilter();
    this.ashFilter.type = 'highpass';
    this.ashFilter.frequency.value = 2500;
    this.ashGain = ctx.createGain();
    this.ashGain.gain.value = 0;
    ashSrc.connect(this.ashFilter).connect(this.ashGain).connect(this.master);
    ashSrc.start();
    this.alarmClock = 0;
  }

  tone(freq, dur, type = 'sine', vol = 0.2, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  burst(dur, vol, freq = 800) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur);
  }

  chime(n = 2) {
    const notes = [659, 784, 988, 1319];
    for (let i = 0; i < n; i++) this.tone(notes[i % notes.length], 0.35, 'triangle', 0.14, i * 0.07);
  }

  thunk() {
    this.tone(90, 0.25, 'square', 0.25);
    this.burst(0.2, 0.3, 400);
  }

  touchdown(kind) {
    if (kind === 'water') this.burst(0.9, 0.5, 1800);
    else {
      this.tone(70, 0.2, 'sine', 0.4);
      this.burst(0.35, 0.35, 900);
    }
  }

  crash() {
    this.burst(2.5, 0.9, 600);
    this.tone(48, 1.5, 'sawtooth', 0.4);
  }

  /** Per-frame: engine, wind, ash hiss and the alarms. */
  update(dt, tel, systems, state) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const on = !this.muted && state === 'flying';
    const rpm = tel.rpm;
    const base = 26 + rpm * 70;
    this.osc1.frequency.setTargetAtTime(base, now, 0.08);
    this.osc2.frequency.setTargetAtTime(base * 1.505, now, 0.08);
    this.chop.frequency.setTargetAtTime(base * 0.75, now, 0.08);
    this.engFilter.frequency.setTargetAtTime(280 + rpm * 1400, now, 0.1);
    this.engGain.gain.setTargetAtTime(on ? 0.05 + rpm * 0.16 : 0, now, 0.15);
    const speed = tel.ias / 1.94384;
    this.windFilter.frequency.setTargetAtTime(300 + speed * 18, now, 0.2);
    this.windGain.gain.setTargetAtTime(on ? Math.min(0.32, speed * 0.0045) : 0, now, 0.2);
    this.ashGain.gain.setTargetAtTime(on ? systems.inAsh * 0.22 : 0, now, 0.2);
    if (!on) return;
    this.alarmClock -= dt;
    if (this.alarmClock <= 0) {
      if (tel.stalled) {
        this.tone(520, 0.22, 'square', 0.12);
        this.alarmClock = 0.28;
      } else if (tel.nearStall) {
        this.tone(520, 0.1, 'square', 0.06);
        this.alarmClock = 0.55;
      } else if (systems.inAsh > 0.12 || systems.egt > 840) {
        this.tone(880, 0.12, 'square', 0.09);
        this.tone(660, 0.12, 'square', 0.09, 0.14);
        this.alarmClock = 0.7;
      } else if (systems.fuelFraction < 0.12) {
        this.tone(1046, 0.18, 'sine', 0.1);
        this.alarmClock = 2.2;
      } else {
        this.alarmClock = 0.2;
      }
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
  }
}

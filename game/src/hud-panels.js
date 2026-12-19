// The HUD's text panels, as DOM: the mission checklist with ticks, the fuel / engine temperature /
// damage panel with an airframe diagram, the radio call with its portrait, the numbered decision
// box, the ASH CLOUD banner, status banners and the keyboard bar. Each updates only on change.
import { PARTS, PART_LABELS, EGT } from './damage-fuel.js';
import { paintPortrait } from './radio-dialogue.js';
import { contentCounts, SORTIES } from './missions.js';

const $ = (id) => document.getElementById(id);

function setHtml(el, html) {
  if (el._html !== html) {
    el._html = html;
    el.innerHTML = html;
  }
}

function toggle(el, on) {
  el.classList.toggle('show', !!on);
}

const healthColour = (h) => (h > 75 ? '#5dff9a' : h > 45 ? '#ffb21e' : '#ff4a3a');

/** Top-down airframe silhouette with each part tinted by its health. */
function drawDamageDiagram(canvas, health) {
  const g = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  g.clearRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h / 2);
  g.scale(w / 104, h / 84);
  const part = (name, draw) => {
    g.fillStyle = healthColour(health[name]);
    g.globalAlpha = 0.9;
    g.beginPath();
    draw();
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 1;
    g.stroke();
  };
  part('floats', () => {
    g.roundRect(-14, -30, 6, 46, 3);
    g.roundRect(8, -30, 6, 46, 3);
  });
  g.fillStyle = '#d8d2c4';
  g.fillRect(-4, -36, 8, 66);
  part('engine', () => g.roundRect(-5, -40, 10, 12, 3));
  part('wingL', () => g.rect(-50, -22, 46, 10));
  part('wingR', () => g.rect(4, -22, 46, 10));
  part('tail', () => g.rect(-16, 22, 32, 7));
  g.restore();
}

export class HudPanels {
  constructor() {
    this.mission = $('mission-panel');
    this.systems = $('systems-panel');
    this.radio = $('radio-panel');
    this.decision = $('decision-box');
    this.ash = $('ash-banner');
    this.status = $('status-banner');
    this.controls = $('controls-bar');
    this.counts = contentCounts();
    this.buildSystems();
    this.buildControls();
    this.portraitCanvas = null;
  }

  buildSystems() {
    this.systems.innerHTML = `
      <div class="sys-row"><div class="head"><b>FUEL</b><span id="fuel-pct"></span></div><div class="bar"><i id="fuel-bar"></i></div><small id="fuel-info"></small></div>
      <div class="sys-row"><div class="head"><b>ENGINE TEMP</b><span id="egt-num"></span></div><div class="bar egt"><i id="egt-bar" style="background:transparent"></i><div class="mark" id="egt-mark"></div></div><small id="egt-info"></small></div>
      <div class="sys-row"><div class="head"><b>DAMAGE</b><span id="dmg-total"></span></div>
        <div class="damage"><canvas id="dmg-canvas" width="208" height="168"></canvas><ul id="dmg-list"></ul></div></div>
      <div class="cargo"><b>CARGO <span id="cargo-n"></span></b><b>PAX <span id="pax-n"></span></b><b>FLAPS <span id="flaps-n"></span></b></div>`;
  }

  buildControls() {
    const k = (keys, what) => `<span>${keys.map((x) => `<kbd>${x}</kbd>`).join('')} ${what}</span>`;
    this.controls.innerHTML = [
      k(['W', 'S'], 'PITCH'),
      k(['A', 'D'], 'ROLL'),
      k(['Q', 'E'], 'RUDDER'),
      k(['SHIFT', 'CTRL'], 'THROTTLE'),
      k(['F'], 'FLAPS'),
      k(['B'], 'BRAKE'),
      k(['SPACE'], 'DROP'),
      k(['1', '2'], 'DECIDE'),
      k(['X'], 'CRANK'),
      k(['C'], 'CAMERA'),
      k(['P'], 'PAUSE'),
      '<span>MOUSE: HOLD TO FLY</span>',
    ].join('');
  }

  update(state) {
    const { runner, systems, tel, radioView, decisions, sortieIndex, time } = state;
    // Mission checklist.
    const list = runner.checklist().map((c) => {
      const mark = c.state === 'done' ? '✓' : c.state === 'skipped' ? '–' : '';
      return `<li class="${c.state}"><span class="box">${mark}</span>${c.label}<span class="prog">${c.state === 'active' || c.state === 'done' ? c.progress ?? '' : ''}</span></li>`;
    });
    const mm = Math.floor(runner.time / 60);
    const ss = Math.floor(runner.time % 60);
    const n = this.counts;
    setHtml(
      this.mission,
      `<div class="sortie">SORTIE ${sortieIndex + 1} / ${SORTIES.length}</div><div class="title">${runner.sortie.title}</div><ul>${list.join('')}</ul>` +
        `<div class="score"><span>SCORE ${runner.score.toLocaleString('en-US')}</span><span>${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}</span></div>` +
        `<div class="content">${n.sorties} SORTIES · ${n.stages} STAGES · ${n.rings} GATES · ${n.landings} LANDINGS · ${n.decisions} DECISIONS</div>`,
    );
    // Fuel, engine temperature, damage.
    const fuelPct = Math.round(systems.fuelFraction * 100);
    $('fuel-pct').textContent = `${fuelPct}%`;
    $('fuel-pct').style.color = fuelPct < 18 ? '#ff4a3a' : '#f3efe6';
    const fb = $('fuel-bar');
    fb.style.width = `${fuelPct}%`;
    fb.style.background = fuelPct < 18 ? '#ff4a3a' : fuelPct < 35 ? '#ffb21e' : '#5dff9a';
    $('fuel-info').textContent = `${Math.round(systems.fuel)} L · ${systems.enduranceMin(tel.rpm).toFixed(1)} MIN AT THIS POWER`;
    const egtFrac = Math.max(0, Math.min(1, (systems.egt - 300) / 700));
    $('egt-num').textContent = `${Math.round(systems.egt)}°C`;
    $('egt-num').style.color = systems.egt > EGT.power ? '#ff4a3a' : systems.egt > EGT.caution ? '#ffb21e' : '#f3efe6';
    $('egt-mark').style.left = `${egtFrac * 100}%`;
    $('egt-info').textContent = systems.engineOut
      ? `ENGINE OUT: ${systems.engineOutReason.toUpperCase()}`
      : systems.egt > EGT.power
        ? `POWER LOSS ${Math.round((1 - systems.power) * 100)}% · SEIZES AT ${EGT.seize}°C`
        : `POWER ${Math.round(systems.power * 100)}% · SEIZES AT ${EGT.seize}°C`;
    const dmgList = PARTS.map((p) => `<li><b>${PART_LABELS[p]}</b><span style="color:${healthColour(systems.health[p])}">${Math.round(systems.health[p])}%</span></li>`).join('');
    setHtml($('dmg-list'), dmgList);
    const key = PARTS.map((p) => Math.round(systems.health[p])).join(',');
    if (this.lastDamageKey !== key) {
      this.lastDamageKey = key;
      drawDamageDiagram($('dmg-canvas'), systems.health);
    }
    const avg = Math.round(PARTS.reduce((s, p) => s + systems.health[p], 0) / PARTS.length);
    $('dmg-total').textContent = `${100 - avg}%`;
    $('cargo-n').textContent = `${runner.cargo}`;
    $('pax-n').textContent = `${runner.passengers}`;
    $('flaps-n').textContent = ['UP', '15°', '30°'][tel.flaps] ?? 'UP';
    // Radio.
    toggle(this.radio, radioView);
    if (radioView) {
      if (this.portraitId !== radioView.id) {
        this.portraitId = radioView.id;
        setHtml(this.radio, `<canvas width="96" height="96"></canvas><div><div class="tag">RADIO · 121.5</div><div class="who"></div><div class="text"></div></div>`);
        const c = this.radio.querySelector('canvas');
        c.getContext('2d').drawImage(paintPortrait(radioView.id, 96), 0, 0);
      }
      setHtml(this.radio.querySelector('.who'), `${radioView.name}<small>${radioView.role.toUpperCase()}</small>`);
      this.radio.querySelector('.text').textContent = radioView.text;
    } else {
      this.portraitId = null;
    }
    // Decision box.
    const d = decisions.active;
    toggle(this.decision, d);
    if (d) {
      setHtml(
        this.decision,
        `<div class="title">${d.title}</div><div class="prompt">${d.prompt}</div>` +
          `<div class="opts">${d.options.map((o, i) => `<div class="opt"><div class="key">${i + 1}</div><div><b>${o.label}</b><small>${o.detail}</small></div></div>`).join('')}</div>` +
          `<div class="timer"><i></i></div>`,
      );
      this.decision.querySelector('.timer i').style.width = `${Math.max(0, (decisions.timeLeft / decisions.duration) * 100)}%`;
    }
    // ASH CLOUD banner.
    const inAsh = systems.inAsh > 0.12 && !runner.result;
    const ahead = !inAsh && systems.ashAheadM > 0 && !runner.result;
    toggle(this.ash, inAsh || ahead);
    this.ash.classList.toggle('ahead', ahead);
    this.decision.classList.toggle('below-ash', inAsh || ahead);
    if (ahead) {
      const pct = Math.round(Math.max(0, Math.min(1, (systems.egt - 300) / (EGT.seize - 300))) * 100);
      setHtml(
        this.ash,
        `<div class="big">ASH CLOUD AHEAD</div><div class="sub">${systems.ashAheadM} M · ENGINE ${Math.round(systems.egt)}°C · CLIMB OR TURN NOW</div><div class="bar egt"><i style="width:${pct}%;background:rgba(255,255,255,0.35)"></i></div>`,
      );
    }
    if (inAsh) {
      const pct = Math.round(Math.max(0, Math.min(1, (systems.egt - 300) / (EGT.seize - 300))) * 100);
      setHtml(
        this.ash,
        `<div class="big">ASH CLOUD</div><div class="sub">ENGINE ${Math.round(systems.egt)}°C · SEIZES AT ${EGT.seize}°C · TURN OR CLIMB OUT</div><div class="bar egt"><i style="width:${pct}%;background:rgba(255,255,255,0.35)"></i></div>`,
      );
      this.ash.querySelector('.bar i').style.width = `${pct}%`;
    }
    // Status: stall, engine out, crash.
    let status = '';
    if (runner.result && !runner.result.won) status = `CRASHED<small>${runner.result.reason.replace('CRASHED: ', '')} · R TO RETRY · ESC FOR CAMPAIGN</small>`;
    else if (systems.engineOut && !tel.onSurface) status = `ENGINE OUT<small>${systems.restartLocked ? 'NO RESTART: GLIDE AT 70 KT' : 'HOLD X TO RESTART ONCE BELOW 620°C'}</small>`;
    else if (tel.stalled) status = Math.sin(time * 12) > -0.3 ? 'STALL<small>NOSE DOWN · POWER UP</small>' : '';
    else if (tel.nearStall) status = 'SLOW<small>STALL AHEAD · EASE THE NOSE DOWN</small>';
    this.status.classList.toggle('caution', !!tel.nearStall && !tel.stalled && !systems.engineOut && !runner.result);
    toggle(this.status, status);
    setHtml(this.status, status);
  }
}

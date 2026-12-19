// Campaign progress (unlocked sorties, medals, best scores, credits, upgrades) saved in
// localStorage, and the two full screens that frame every sortie: the campaign board with the
// upgrade hangar, and the debrief with the medal and the score breakdown.
import { SORTIES, UPGRADES, contentCounts } from './missions.js';

const KEY = 'ash-runners-campaign-v1';
const MEDAL_TEXT = { gold: 'GOLD', silver: 'SILVER', bronze: 'BRONZE', none: '—' };
const MEDAL_CREDITS = { gold: 600, silver: 400, bronze: 250, none: 0 };

export class Campaign {
  constructor(storage = window.localStorage) {
    this.storage = storage;
    this.data = this.load();
    this.selected = Math.min(this.data.unlocked - 1, SORTIES.length - 1);
    this.shopIndex = -1;
  }

  load() {
    const fresh = { unlocked: 1, medals: {}, best: {}, credits: 0, upgrades: {} };
    try {
      const raw = this.storage?.getItem(KEY);
      return raw ? { ...fresh, ...JSON.parse(raw) } : fresh;
    } catch {
      return fresh;
    }
  }

  save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* private mode: progress lasts the session */
    }
  }

  /** Record a sortie result; returns the credits earned. */
  record(index, result) {
    const s = SORTIES[index];
    if (!result.won) return 0;
    const rank = { none: 0, bronze: 1, silver: 2, gold: 3 };
    const prev = this.data.medals[s.id] ?? 'none';
    if (rank[result.medal] > rank[prev]) this.data.medals[s.id] = result.medal;
    this.data.best[s.id] = Math.max(this.data.best[s.id] ?? 0, result.score);
    this.data.unlocked = Math.max(this.data.unlocked, Math.min(index + 2, SORTIES.length));
    const earned = Math.round(result.score / 10) + MEDAL_CREDITS[result.medal];
    this.data.credits += earned;
    this.save();
    return earned;
  }

  buy(id) {
    const u = UPGRADES.find((x) => x.id === id);
    if (!u || this.data.upgrades[id] || this.data.credits < u.cost) return false;
    this.data.credits -= u.cost;
    this.data.upgrades[id] = true;
    this.save();
    return true;
  }

  /** Keyboard on the campaign board: arrows pick a sortie, 1-6 buy upgrades, Enter flies. */
  handleKey(code) {
    if (code === 'ArrowUp' || code === 'KeyW') this.selected = Math.max(0, this.selected - 1);
    if (code === 'ArrowDown' || code === 'KeyS') this.selected = Math.min(this.data.unlocked - 1, this.selected + 1);
    const digit = /^Digit([1-6])$/.exec(code);
    if (digit) this.buy(UPGRADES[Number(digit[1]) - 1].id);
    return code === 'Enter' || code === 'Space';
  }

  renderBoard(el) {
    const n = contentCounts();
    const cards = SORTIES.map((s, i) => {
      const locked = i >= this.data.unlocked;
      const medal = this.data.medals[s.id] ?? 'none';
      const tags = [s.mood.toUpperCase(), s.stages.some((x) => x.rings) ? 'GATES' : '', s.stages.some((x) => x.type === 'drop') ? 'AIRDROP' : '', s.stages.some((x) => x.type === 'board') ? 'EVACUATION' : '', s.clouds?.length ? 'ASH' : '', s.events?.length ? 'DEAD STICK' : '', s.stages.some((x) => x.target?.lagoon) ? 'WATER LANDING' : ''].filter(Boolean).join(' · ');
      return `<div class="sortie-card ${i === this.selected ? 'sel' : ''} ${locked ? 'locked' : ''}">
        <div class="num">${i + 1}</div>
        <div><div class="t">${s.title}${locked ? ' 🔒' : ''}</div><div class="s">${s.subtitle}</div><div class="tags">${tags}</div></div>
        <div class="medal ${medal}">${MEDAL_TEXT[medal]}</div></div>`;
    }).join('');
    const shop = UPGRADES.map((u, i) => {
      const owned = this.data.upgrades[u.id];
      return `<div class="upg ${owned ? 'owned' : ''}"><b>${i + 1} · ${u.name}</b><em>${owned ? 'FITTED' : u.cost}</em><span>${u.text}</span></div>`;
    }).join('');
    el.innerHTML = `<div class="camp">
      <div>
        <div class="logo">ASH RUNNERS<em>OF NUSA SERUNI</em></div>
        <div class="tagline"><b>ASH CLOUD</b><span>Fly into volcanic ash and your engine cooks: power fades, then it seizes. Thread the gates, land on short island strips and lagoons, and get out before the sky closes.</span></div>
        <div class="counts">
          <div><b>${n.sorties}</b><span>SORTIES</span></div><div><b>${n.stages}</b><span>STAGES</span></div><div><b>${n.rings}</b><span>RING GATES</span></div>
          <div><b>${n.islands}</b><span>ISLANDS</span></div><div><b>${n.decisions}</b><span>DECISIONS</span></div><div><b>${n.upgrades}</b><span>UPGRADES</span></div>
        </div>
        <div class="press">PRESS <kbd>ENTER</kbd> TO FLY SORTIE ${this.selected + 1}</div>
        <div class="hint"><kbd>↑</kbd> <kbd>↓</kbd> choose sortie · <kbd>1</kbd>–<kbd>6</kbd> buy upgrade<br>Fly: <kbd>W</kbd><kbd>S</kbd> pitch · <kbd>A</kbd><kbd>D</kbd> roll · <kbd>SHIFT</kbd>/<kbd>CTRL</kbd> throttle · <kbd>F</kbd> flaps · or hold the mouse</div>
      </div>
      <div><h2>CAMPAIGN · GUNUNG SERUNI AWAKENS</h2><div class="sorties">${cards}</div></div>
      <div class="shop"><h2>HANGAR · UPGRADES</h2><div class="credits">${this.data.credits.toLocaleString('en-US')} CR</div>${shop}</div>
    </div>`;
  }

  renderDebrief(el, index, result, earned) {
    const s = SORTIES[index];
    const rows = [
      ['Result', result.won ? 'SORTIE COMPLETE' : result.reason],
      ['Score', result.score.toLocaleString('en-US')],
      ['Gold bar', result.ref.toLocaleString('en-US')],
      ['Flight time', `${Math.floor(result.time / 60)}:${String(Math.floor(result.time % 60)).padStart(2, '0')}`],
      ...result.landings.map((l, i) => [`Landing ${i + 1}`, `${l.grade} · ${l.note}`]),
      ...(result.passengers ? [['Evacuees flown out', String(result.passengers)]] : []),
      ...(result.decisions ?? []).map((d) => [d.title, d.choice]),
      ['Credits earned', `+${earned} CR`],
    ];
    el.innerHTML = `<div class="debrief">
      <div class="head"><div class="medal ${result.medal}">${MEDAL_TEXT[result.medal]}</div>
      <h1><small>SORTIE ${index + 1} · ${s.title}</small>${result.won ? 'MISSION COMPLETE' : 'MISSION FAILED'}</h1></div>
      <table>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>
      <div class="press">${result.won && index + 1 < SORTIES.length ? '<kbd>ENTER</kbd> NEXT SORTIE · ' : ''}<kbd>R</kbd> FLY AGAIN · <kbd>ESC</kbd> CAMPAIGN</div>
    </div>`;
  }
}

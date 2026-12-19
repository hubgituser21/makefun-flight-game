// Numbered decision boxes: a sortie stops asking politely and makes the pilot choose (press 1 or
// 2). Each choice carries an effect the mission runner applies: score, skipped stages, a new
// landing target, passengers. If the pilot dithers, the clock picks the safe option.

export class DecisionBox {
  constructor() {
    this.active = null;
    this.timeLeft = 0;
    this.history = [];
  }

  /** Open a decision: { title, prompt, options: [{ label, detail, effect }] }. */
  open(decision, onPick, seconds = 18) {
    this.active = { ...decision, onPick };
    this.timeLeft = seconds;
    this.duration = seconds;
  }

  pick(index) {
    const d = this.active;
    if (!d || !d.options[index]) return false;
    this.active = null;
    this.history.push({ title: d.title, choice: d.options[index].label });
    d.onPick(d.options[index], index);
    return true;
  }

  update(dt) {
    if (!this.active) return;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) this.pick(0);
  }
}

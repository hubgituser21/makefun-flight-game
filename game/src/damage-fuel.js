// Aircraft systems: fuel burn, engine temperature (the ASH CLOUD mechanic: ash cooks the engine
// and eats its power until it seizes), per-part damage to engine, wings, floats and tail, the
// restart procedure, and the warnings the HUD and alarms read.
import { clamp, smoothstep } from './rng.js';

export const PARTS = ['engine', 'wingL', 'wingR', 'floats', 'tail'];
export const PART_LABELS = { engine: 'ENGINE', wingL: 'L WING', wingR: 'R WING', floats: 'FLOATS', tail: 'TAIL' };

export const EGT = { normal: 640, caution: 760, power: 840, seize: 950 };

export class AircraftSystems {
  constructor() {
    this.reset({});
  }

  reset({ fuel = 120, capacity = 160, upgrades = {} }) {
    this.capacity = capacity * (upgrades.longTank ? 1.35 : 1);
    this.fuel = Math.min(fuel * (upgrades.longTank ? 1.35 : 1), this.capacity);
    this.egt = 560;
    this.health = { engine: 100, wingL: 100, wingR: 100, floats: 100, tail: 100 };
    this.engineOut = false;
    this.engineOutReason = '';
    this.restartTimer = 0;
    this.restartLocked = false;
    this.ashExposure = 0;
    this.ashFilter = upgrades.ashFilter ? 0.6 : 1;
    this.powerBoost = upgrades.bigEngine ? 1.15 : 1;
    this.floatStrength = upgrades.floats ? 1.6 : 1;
    this.leak = 0;
    this.warnings = [];
    this.inAsh = 0;
    this.timeInAsh = 0;
  }

  get fuelFraction() {
    return this.fuel / this.capacity;
  }

  /** Engine output 0..1 the flight model turns into thrust. */
  get power() {
    if (this.engineOut || this.fuel <= 0) return 0;
    const heat = this.egt > EGT.power ? 0.35 + 0.65 * smoothstep(EGT.seize, EGT.power, this.egt) : 1;
    const wear = 0.45 + 0.55 * (this.health.engine / 100);
    return heat * wear * (1 - this.inAsh * 0.25);
  }

  damage(partName, amount) {
    this.health[partName] = clamp(this.health[partName] - amount, 0, 100);
    if (partName === 'floats' && this.health.floats < 60) this.leak = (60 - this.health.floats) / 60;
    if (partName === 'engine' && this.health.engine <= 0) this.killEngine('engine destroyed');
  }

  killEngine(reason) {
    if (this.engineOut) return;
    this.engineOut = true;
    this.engineOutReason = reason;
  }

  /** Hold the restart key: cranks for three seconds, catches only if the engine has cooled. */
  crank(dt) {
    if (!this.engineOut || this.restartLocked || this.fuel <= 0) return false;
    this.restartTimer += dt;
    if (this.restartTimer > 3) {
      this.restartTimer = 0;
      if (this.egt < 620 && this.health.engine > 15) {
        this.engineOut = false;
        this.engineOutReason = '';
        return true;
      }
    }
    return false;
  }

  /** Advance the systems: rpm and throttle from the flight model, ash density at the aircraft. */
  update(dt, rpm, ashDensity, onWater) {
    this.inAsh = clamp(ashDensity, 0, 1);
    if (this.inAsh > 0.05) this.timeInAsh += dt;
    if (!this.engineOut) this.fuel = Math.max(0, this.fuel - dt * (0.08 + rpm * 0.32));
    if (this.fuel <= 0 && !this.engineOut) this.killEngine('fuel exhausted');
    // Exhaust gas temperature: chases a rpm-set baseline, pushed up hard by ash.
    const base = this.engineOut ? 120 : 420 + rpm * 260;
    const ashHeat = this.inAsh * (150 + rpm * 260) * this.ashFilter;
    const target = base + ashHeat * 1.6;
    const rate = target > this.egt ? (this.inAsh > 0.05 ? 0.07 + this.inAsh * 0.04 : 0.3) : 0.22;
    this.egt += (target - this.egt) * Math.min(1, dt * rate);
    if (this.inAsh > 0.05 && !this.engineOut) {
      this.ashExposure += this.inAsh * dt;
      this.damage('engine', this.inAsh * dt * 0.9 * this.ashFilter);
    }
    if (this.egt >= EGT.seize) this.killEngine('ash seized the engine');
    // A holed float takes on water while floating.
    if (onWater && this.leak > 0) this.fuel = Math.max(0, this.fuel - dt * this.leak * 0.05);

    const w = [];
    if (this.engineOut) w.push({ id: 'engine-out', text: 'ENGINE OUT', level: 3 });
    if (this.inAsh > 0.12) w.push({ id: 'ash', text: 'ASH CLOUD', level: 3 });
    if (this.egt > EGT.caution && !this.engineOut) w.push({ id: 'egt', text: `EGT ${Math.round(this.egt)}°C`, level: this.egt > EGT.power ? 3 : 2 });
    if (this.fuelFraction < 0.18) w.push({ id: 'fuel', text: this.fuelFraction < 0.08 ? 'FUEL CRITICAL' : 'LOW FUEL', level: this.fuelFraction < 0.08 ? 3 : 2 });
    if (this.health.floats < 50) w.push({ id: 'floats', text: 'FLOAT DAMAGE', level: 2 });
    this.warnings = w;
  }

  /** A firm touchdown bends the floats; a hard one cracks them. */
  hardLanding(vs) {
    const over = vs - 3.4 * this.floatStrength;
    if (over > 0) this.damage('floats', over * 22);
  }

  /** Minutes of fuel left at the current burn. */
  enduranceMin(rpm) {
    return this.fuel / (0.08 + rpm * 0.32) / 60;
  }

  /** Damage drag the flight model adds. */
  get dragPenalty() {
    return (200 - this.health.wingL - this.health.wingR) * 0.0002 + (100 - this.health.floats) * 0.0002;
  }
}

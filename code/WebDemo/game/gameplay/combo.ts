// Combo chaining / banking. Mirrors Game/Gameplay/ComboEngine.*.
import { Ev, type EventLog } from "./events.ts";

// C++ std::lround (half away from zero)
export const lround = (v: number) => (v < 0 ? -Math.round(-v) : Math.round(v));

export class ComboEngine {
  active = false;
  count = 0;
  pot = 0;
  multiplier = 1;
  timer = 0;
  line = "";
  names: string[] = [];
  score = 0;
  best = 0;
  lastBanked = 0;
  tuning = { window: 5.0, maxMultiplier: 10, repeatDecay: 0.25, minDecay: 0.25 };
  log: EventLog | null;
  constructor(log: EventLog | null = null) {
    this.log = log;
  }
  private reset() {
    this.active = false;
    this.count = 0;
    this.pot = 0;
    this.multiplier = 1;
    this.timer = 0;
    this.line = "";
    this.names = [];
  }
  add(name: string, base: number, difficulty: number): number {
    if (!this.active) {
      this.reset();
      this.active = true;
      this.log?.emit(Ev.ComboStart, name, 0);
    }
    const repeats = this.names.filter((n) => n === name).length;
    const decay = Math.max(this.tuning.minDecay, 1 - this.tuning.repeatDecay * repeats);
    const pts = lround(base * difficulty * decay);
    this.pot += pts;
    this.count += 1;
    this.multiplier = Math.min(this.tuning.maxMultiplier, this.count);
    this.names.push(name);
    this.line = this.line ? `${this.line} → ${name}` : name;
    this.timer = this.tuning.window;
    this.log?.emit(Ev.Trick, name, pts);
    this.log?.emit(Ev.ComboExtend, name, this.multiplier);
    return pts;
  }
  tick(dt: number, canDecay: boolean) {
    if (!this.active || !canDecay) return;
    this.timer -= dt;
    if (this.timer <= 0) this.bank();
  }
  bank(): number {
    if (!this.active) return 0;
    const banked = this.pot * this.multiplier;
    this.score += banked;
    this.lastBanked = banked;
    this.log?.emit(Ev.ComboBanked, this.line, banked);
    if (banked > this.best) {
      this.best = banked;
      this.log?.emit(Ev.NewBest, "", banked);
    }
    this.reset();
    return banked;
  }
  bail(): number {
    const lost = this.active ? this.pot * this.multiplier : 0;
    if (this.active) this.log?.emit(Ev.ComboLost, this.line, lost);
    this.log?.emit(Ev.Bail, "", lost);
    this.reset();
    return lost;
  }
  live() {
    return this.pot * this.multiplier;
  }
}

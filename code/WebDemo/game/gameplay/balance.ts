// Manual / grind balance meter. Mirrors Game/Gameplay/BalanceMeter.*.
import { Ev, type EventLog } from "./events.ts";

export type BalanceTuning = {
  baseInstability: number;
  growth: number;
  control: number;
  damping: number;
  warnAt: number;
};
export const manualBalanceTuning = (): BalanceTuning => ({
  baseInstability: 0.6,
  growth: 0.35,
  control: 4.0,
  damping: 1.5,
  warnAt: 0.7,
});
export const grindBalanceTuning = (): BalanceTuning => ({
  baseInstability: 0.35,
  growth: 0.2,
  control: 3.5,
  damping: 1.5,
  warnAt: 0.7,
});

export class BalanceMeter {
  active = false;
  value = 0;
  velocity = 0;
  time = 0;
  warned = false;
  id = "";
  tuning: BalanceTuning = manualBalanceTuning();
  start(tuning: BalanceTuning, nudge: number, id: string) {
    this.tuning = tuning;
    this.active = true;
    this.value = nudge;
    this.velocity = 0;
    this.time = 0;
    this.warned = false;
    this.id = id;
  }
  stop() {
    this.active = false;
  }
  update(dt: number, steer: number, log: EventLog | null): boolean {
    if (!this.active) return false;
    this.time += dt;
    const instability = this.tuning.baseInstability + this.tuning.growth * this.time;
    const dir = this.value >= 0 ? 1 : -1;
    this.velocity += (dir * instability - steer * this.tuning.control) * dt;
    const keep = Math.max(0, 1 - this.tuning.damping * dt);
    this.velocity *= keep;
    this.value += this.velocity * dt;
    const mag = Math.abs(this.value);
    if (mag >= this.tuning.warnAt && !this.warned) {
      this.warned = true;
      log?.emit(Ev.BalanceWarn, this.id, this.value);
    } else if (mag < this.tuning.warnAt * 0.6) {
      this.warned = false;
    }
    if (mag >= 1) {
      this.active = false;
      return true;
    }
    return false;
  }
}

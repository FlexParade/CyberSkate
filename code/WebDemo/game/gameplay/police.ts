// Heat, patrol, chase, busted/escape. Mirrors Game/Gameplay/PoliceSystem.*.
import { findDistrict } from "./content.ts";
import { Ev, type EventLog } from "./events.ts";
import { dist2D, type GVec, type RiderMode } from "./types.ts";

export type OfficerState = "patrol" | "chase";
export type Officer = { pos: GVec; state: OfficerState; patrolIndex: number; bustTimer: number };

function moveToward(p: GVec, target: GVec, maxStep: number) {
  const dx = target.x - p.x;
  const dz = target.z - p.z;
  const d = Math.hypot(dx, dz);
  if (d <= maxStep || d < 1e-9) {
    p.x = target.x;
    p.z = target.z;
    return;
  }
  p.x += (dx / d) * maxStep;
  p.z += (dz / d) * maxStep;
}

export class PoliceSystem {
  heat = 0;
  chasing = false;
  lostTimer = 0;
  officers: Officer[] = [];
  district = "";
  spawnCursor = 0;
  tuning = {
    sight: 28,
    witnessSight: 20,
    witnessBonus: 0.5,
    patrolSpeed: 2,
    chaseBase: 7,
    chasePerLevel: 1.2,
    chaseMax: 13,
    bustRadius: 1.6,
    bustSpeed: 6,
    bustTime: 1,
    escapeTime: 8,
    heatDecay: 0.1,
    maxUnits: 4,
  };
  level(): number {
    const l = Math.floor(this.heat);
    return l < 0 ? 0 : l > 5 ? 5 : l;
  }
  clear() {
    this.heat = 0;
    this.chasing = false;
    this.lostTimer = 0;
    this.officers = [];
    this.spawnCursor = 0;
    const d = findDistrict(this.district);
    if (d && d.policeArea && d.patrolRoute.length) {
      const p = d.patrolRoute[0];
      this.officers.push({
        pos: { ...p },
        state: "patrol",
        patrolIndex: 1 % d.patrolRoute.length,
        bustTimer: 0,
      });
    }
  }
  setDistrict(id: string, _log: EventLog) {
    this.district = id;
    this.clear();
  }
  addHeat(amount: number, reason: string, where: GVec, log: EventLog) {
    const before = this.level();
    let total = amount;
    for (const o of this.officers) {
      if (dist2D(o.pos, where) <= this.tuning.witnessSight) {
        total += this.tuning.witnessBonus;
        break;
      }
    }
    this.heat = Math.min(5, this.heat + total);
    const after = this.level();
    if (after > before) log.emit(Ev.HeatUp, reason, after);
    if (after >= 1) this.spawnUnits(log);
  }
  private spawnUnits(log: EventLog) {
    const d = findDistrict(this.district);
    const want = Math.min(this.tuning.maxUnits, this.level());
    for (const o of this.officers) o.state = "chase";
    while (this.officers.length < want && d && d.policeSpawns.length) {
      const p = d.policeSpawns[this.spawnCursor % d.policeSpawns.length];
      this.officers.push({ pos: { ...p }, state: "chase", patrolIndex: 0, bustTimer: 0 });
      this.spawnCursor++;
    }
    if (!this.chasing) {
      this.chasing = true;
      this.lostTimer = 0;
      log.emit(Ev.ChaseStart, this.district, this.level());
    }
  }
  update(dt: number, riderPos: GVec, riderSpeed: number, mode: RiderMode, log: EventLog) {
    const d = findDistrict(this.district);
    let seen = false;
    const level = this.level();
    const chaseSpeed = Math.min(
      this.tuning.chaseMax,
      this.tuning.chaseBase + this.tuning.chasePerLevel * level,
    );
    for (const o of this.officers) {
      if (o.state === "patrol") {
        if (d && d.patrolRoute.length) {
          const target = d.patrolRoute[o.patrolIndex];
          moveToward(o.pos, target, this.tuning.patrolSpeed * dt);
          if (dist2D(o.pos, target) < 0.05) o.patrolIndex = (o.patrolIndex + 1) % d.patrolRoute.length;
        }
        continue;
      }
      moveToward(o.pos, riderPos, chaseSpeed * dt);
      const dist = dist2D(o.pos, riderPos);
      if (dist <= this.tuning.sight) seen = true;
      const catchable = riderSpeed < this.tuning.bustSpeed || mode === "bail";
      if (dist <= this.tuning.bustRadius && catchable) o.bustTimer += dt;
      else o.bustTimer = o.bustTimer > dt ? o.bustTimer - dt : 0;
      if (o.bustTimer >= this.tuning.bustTime) {
        log.emit(Ev.Busted, this.district, 100 * (level > 0 ? level : 1));
        this.clear();
        return;
      }
    }
    if (!this.chasing) return;
    if (seen) {
      this.lostTimer = 0;
      return;
    }
    this.lostTimer += dt;
    const before = this.level();
    this.heat = Math.max(0, this.heat - this.tuning.heatDecay * dt);
    if (this.level() < before) log.emit(Ev.HeatDown, this.district, this.level());
    if (this.lostTimer >= this.tuning.escapeTime) {
      log.emit(Ev.ChaseEscaped, this.district, before > 0 ? before : 1);
      this.clear();
    }
  }
}

// District missions. Mirrors Game/Gameplay/MissionSystem.*.
import { MISSIONS, TAG_SPOTS, findRoute, type MissionDef } from "./content.ts";
import { Ev, type EventLog, type GameplayEvent } from "./events.ts";
import type { GraffitiSystem } from "./graffiti.ts";
import { findTrickByName } from "./tricks.ts";
import { dist2D, type RiderSnapshot } from "./types.ts";

export type MissionStatus = "locked" | "available" | "active" | "completed" | "failed";
export type ObjectiveRuntime = { current: number; done: boolean };
export type MissionRuntime = {
  def: MissionDef;
  status: MissionStatus;
  objectives: ObjectiveRuntime[];
  timeLeft: number;
  warned: boolean;
};

function trickMatches(target: string, name: string) {
  if (!target || target === name) return true;
  if (name.startsWith(target + " ")) return true;
  const t = findTrickByName(name);
  return !!t && target === t.category;
}

export class MissionSystem {
  missions: MissionRuntime[] = [];
  completedThisFrame: MissionDef[] = [];
  activeIndex = -1;
  constructor() {
    this.reset();
  }
  reset() {
    this.missions = MISSIONS.map((def) => ({
      def,
      status: "locked" as MissionStatus,
      objectives: def.objectives.map(() => ({ current: 0, done: false })),
      timeLeft: 0,
      warned: false,
    }));
    this.activeIndex = -1;
    this.completedThisFrame = [];
  }
  find(id: string) {
    return this.missions.find((m) => m.def.id === id);
  }
  active(): MissionRuntime | null {
    return this.activeIndex >= 0 ? this.missions[this.activeIndex] : null;
  }
  refreshAvailability(rep: number, log: EventLog) {
    let harborWasOpen = this.missions.some((m) => m.def.district === "Harbor" && m.status !== "locked");
    for (const m of this.missions) {
      if (m.status !== "locked") continue;
      let ok = rep >= m.def.minRep;
      for (const req of m.def.prerequisites) {
        const r = this.find(req);
        if (!r || r.status !== "completed") ok = false;
      }
      if (!ok) continue;
      m.status = "available";
      log.emit(Ev.MissionUnlocked, m.def.id, 0);
      if (m.def.district === "Harbor" && !harborWasOpen) {
        harborWasOpen = true;
        log.emit(Ev.DistrictUnlocked, "Harbor", 0);
      }
    }
  }
  start(id: string, graffiti: GraffitiSystem, log: EventLog): boolean {
    if (this.activeIndex >= 0) return false;
    const i = this.missions.findIndex((m) => m.def.id === id);
    if (i < 0) return false;
    const m = this.missions[i];
    if (m.status !== "available" && m.status !== "failed") return false;
    m.status = "active";
    m.objectives = m.def.objectives.map(() => ({ current: 0, done: false }));
    m.timeLeft = m.def.timeLimit;
    m.warned = false;
    this.activeIndex = i;
    log.emit(Ev.MissionStart, id, m.def.timeLimit);
    m.def.objectives.forEach((od, o) => {
      if (od.kind === "tag" && od.target) {
        const s = graffiti.find(od.target);
        if (s && s.owner === graffiti.playerCrew) this.progress(o, od.amount, log);
      }
    });
    this.checkDone(log);
    return true;
  }
  fail(_reason: string, log: EventLog) {
    const m = this.active();
    if (!m) return;
    m.status = "failed";
    log.emit(Ev.MissionFailed, m.def.id, 0);
    this.activeIndex = -1;
  }
  private progress(objective: number, value: number, log: EventLog) {
    const m = this.active();
    if (!m) return;
    const o = m.objectives[objective];
    const def = m.def.objectives[objective];
    if (o.done) return;
    o.current = value;
    log.emit(Ev.ObjectiveProgress, `${m.def.id}#${objective}`, value);
    if (o.current >= def.amount) {
      o.done = true;
      log.emit(Ev.ObjectiveComplete, `${m.def.id}#${objective}`, def.amount);
    }
  }
  private checkDone(log: EventLog) {
    const m = this.active();
    if (!m) return;
    if (m.objectives.some((o) => !o.done)) return;
    m.status = "completed";
    log.emit(Ev.MissionComplete, m.def.id, m.def.reward.money);
    this.completedThisFrame.push(m.def);
    this.activeIndex = -1;
  }
  update(dt: number, rider: RiderSnapshot, log: EventLog) {
    let m = this.active();
    if (!m) return;
    for (let i = 0; i < m.def.objectives.length; i++) {
      const od = m.def.objectives[i];
      const o = m.objectives[i];
      if (o.done) continue;
      if (od.kind === "manual_time" && rider.mode === "manual") {
        const before = o.current;
        o.current += dt;
        if (Math.floor(o.current) > Math.floor(before) || o.current >= od.amount)
          this.progress(i, o.current, log);
      } else if (od.kind === "checkpoints") {
        const route = findRoute(od.target);
        const next = Math.trunc(o.current);
        if (route && next < route.points.length && dist2D(rider.pos, route.points[next]) <= route.radius) {
          log.emit(Ev.Checkpoint, od.target, next + 1);
          this.progress(i, next + 1, log);
        }
      }
    }
    this.checkDone(log);
    m = this.active();
    if (!m || m.def.timeLimit <= 0) return;
    m.timeLeft -= dt;
    if (!m.warned && m.timeLeft <= 10) {
      m.warned = true;
      log.emit(Ev.TimerWarning, m.def.id, m.timeLeft);
    }
    if (m.timeLeft <= 0) {
      m.timeLeft = 0;
      this.fail("timeout", log);
    }
  }
  onEvent(e: GameplayEvent, log: EventLog) {
    const m = this.active();
    if (!m) return;
    if (e.type === Ev.Busted) {
      this.fail("busted", log);
      return;
    }
    for (let i = 0; i < m.def.objectives.length; i++) {
      const od = m.def.objectives[i];
      const o = m.objectives[i];
      if (o.done) continue;
      switch (od.kind) {
        case "tricks":
          if (e.type === Ev.Trick && trickMatches(od.target, e.id)) this.progress(i, o.current + 1, log);
          break;
        case "grinds":
          if (e.type === Ev.GrindStart) this.progress(i, o.current + 1, log);
          break;
        case "wallrides":
          if (e.type === Ev.WallRideStart) this.progress(i, o.current + 1, log);
          break;
        case "multiplier":
          if (e.type === Ev.ComboExtend && e.value > o.current) this.progress(i, e.value, log);
          break;
        case "bank_score":
          if (e.type === Ev.ComboBanked && e.value > o.current) this.progress(i, e.value, log);
          break;
        case "total_score":
          if (e.type === Ev.ComboBanked) this.progress(i, o.current + e.value, log);
          break;
        case "tag":
          if (e.type === Ev.SprayComplete) {
            const spot = TAG_SPOTS.find((s) => s.id === e.id);
            const match = od.target ? e.id === od.target : !!spot && spot.district === m.def.district;
            if (match) this.progress(i, o.current + 1, log);
          }
          break;
        case "escape":
          if (e.type === Ev.ChaseEscaped) this.progress(i, o.current + 1, log);
          break;
        case "race":
          if (e.type === Ev.RivalDefeated && e.id === od.target) this.progress(i, 1, log);
          else if (e.type === Ev.RivalWon && e.id === od.target) {
            this.fail("race_lost", log);
            return;
          }
          break;
        default:
          break;
      }
    }
    this.checkDone(log);
  }
  hudLine(): string {
    if (this.activeIndex < 0) return "Free skate";
    const m = this.missions[this.activeIndex];
    for (let i = 0; i < m.def.objectives.length; i++) {
      if (m.objectives[i].done) continue;
      const od = m.def.objectives[i];
      return `${od.label} (${Math.trunc(m.objectives[i].current)}/${Math.trunc(od.amount)})`;
    }
    return m.def.title;
  }
}

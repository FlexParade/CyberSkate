// GameplaySession - runs every rule system for a district. Mirrors GameplaySession.*.
import { manualBalanceTuning, grindBalanceTuning, BalanceMeter } from "./balance.ts";
import { ComboEngine, lround } from "./combo.ts";
import { REP_TIERS, findMissionDef } from "./content.ts";
import { Ev, EventLog, type GameplayEvent } from "./events.ts";
import { GraffitiSystem } from "./graffiti.ts";
import { MissionSystem } from "./missions.ts";
import { PedestrianSystem } from "./pedestrians.ts";
import { PoliceSystem } from "./police.ts";
import { RivalSystem } from "./rivals.ts";
import { FactionSystem } from "./factions.ts";
import { composeLanding, findTrick, selectManual, type LandingResult } from "./tricks.ts";
import {
  GameplayRandom,
  vec,
  type GameplayInput,
  type GVec,
  type RiderMode,
  type RiderSnapshot,
} from "./types.ts";

export type HudState = {
  score: number;
  comboPot: number;
  multiplier: number;
  comboTimer: number;
  comboLine: string;
  balance: number;
  balancing: boolean;
  paint: number;
  sprayProgress: number;
  sprayTarget: string;
  heat: number;
  rep: number;
  repTier: string;
  money: number;
  mission: string;
  missionTime: number;
  district: string;
  territory: number;
  rivalFaction: string;
  rivalChallenge: string;
  rivalProgress: number;
  rivalTarget: number;
  rivalTime: number;
};

export class GameplaySession {
  log = new EventLog();
  rng: GameplayRandom;
  combo: ComboEngine;
  manualBalance = new BalanceMeter();
  grindBalance = new BalanceMeter();
  graffiti = new GraffitiSystem();
  police = new PoliceSystem();
  peds = new PedestrianSystem();
  rivals = new RivalSystem();
  factions = new FactionSystem();
  missions = new MissionSystem();
  district = "";
  prevMode: RiderMode = "ground";
  lastPos: GVec = vec(0, 0, 0);
  lastRider: RiderSnapshot = { pos: vec(0, 0, 0), speed: 0, mode: "ground" };
  modeTime = 0;
  missionMoney = 0;
  factionMoney = 0;
  missionStyle = 0;
  fines = 0;
  unlocks: string[] = [];
  modeBailed = false;
  bailRequested = false;
  respawnRequested = false;
  processed = 0;

  constructor(seed = 1337) {
    this.rng = new GameplayRandom(seed);
    this.combo = new ComboEngine(this.log);
    this.missions.refreshAvailability(this.graffiti.rep, this.log);
    this.enterDistrict("Downtown");
  }
  enterDistrict(id: string) {
    this.district = id;
    this.police.setDistrict(id, this.log);
    this.peds.setDistrict(id);
    this.rivals.setDistrict(id);
    this.factions.setDistrict(id, this.log);
    this.log.emit(Ev.DistrictEnter, id, this.graffiti.districtControl(id));
  }
  startMission(id: string): boolean {
    const def = findMissionDef(id);
    if (!def) return false;
    if (def.district !== this.district) this.enterDistrict(def.district);
    if (!this.missions.start(id, this.graffiti, this.log)) return false;
    for (const o of def.objectives) if (o.kind === "race") this.rivals.startRace(o.target, this.log);
    return true;
  }
  addTrick(name: string, base: number, difficulty: number): number {
    const pts = this.combo.add(name, base, difficulty);
    this.peds.onTrick(this.lastPos, this.log);
    return pts;
  }
  addTrickById(id: string): number {
    const t = findTrick(id);
    return t ? this.addTrick(t.name, t.baseScore, t.difficulty) : 0;
  }
  land(
    pendingName: string,
    pendingBase: number,
    spinDegrees: number,
    popped: boolean,
    speed: number,
  ): LandingResult {
    const r = composeLanding(pendingName, pendingBase, spinDegrees, popped, speed);
    if (r.name) this.addTrick(r.name, r.base, 1);
    return r;
  }
  bail(_reason: string) {
    this.modeBailed = true;
    this.combo.bail();
    this.manualBalance.stop();
    this.grindBalance.stop();
  }
  consumeBailRequest(): boolean {
    const b = this.bailRequested;
    this.bailRequested = false;
    return b;
  }
  consumeRespawnRequest(): boolean {
    const b = this.respawnRequested;
    this.respawnRequested = false;
    return b;
  }
  drainEvents(): GameplayEvent[] {
    this.settle(this.lastRider);
    this.processed = 0;
    return this.log.drain();
  }
  money(): number {
    return Math.max(0, this.graffiti.money + this.missionMoney + this.factionMoney - this.fines);
  }
  rep(): number {
    return this.graffiti.rep;
  }
  private handleTransitions(rider: RiderSnapshot, input: GameplayInput) {
    const cur = rider.mode;
    const prev = this.prevMode;
    if (cur === prev) return;
    if (prev === "manual") {
      this.log.emit(Ev.ManualEnd, "", this.modeTime);
      this.manualBalance.stop();
      if (cur !== "bail" && !this.modeBailed && this.modeTime >= 0.5) {
        const m = selectManual(input.steer);
        this.addTrick(m.name, lround(m.baseScore + 80 * this.modeTime), m.difficulty);
      }
    }
    if (prev === "grind") {
      this.log.emit(Ev.GrindEnd, "", this.modeTime);
      this.grindBalance.stop();
    }
    if (prev === "wall") this.log.emit(Ev.WallRideEnd, "", this.modeTime);
    if (prev === "air" && (cur === "ground" || cur === "manual")) this.log.emit(Ev.Land, "", rider.speed);
    const nudge = (this.rng.uniform() < 0.5 ? -1 : 1) * 0.05;
    if (cur === "manual") {
      this.log.emit(Ev.ManualStart, "", rider.speed);
      this.manualBalance.start(manualBalanceTuning(), nudge, "manual");
    } else if (cur === "grind") {
      this.log.emit(Ev.GrindStart, "", rider.speed);
      this.grindBalance.start(grindBalanceTuning(), nudge, "grind");
    } else if (cur === "wall") this.log.emit(Ev.WallRideStart, "", rider.speed);
    else if (cur === "air") this.log.emit(Ev.AirStart, "", rider.speed);
    this.modeTime = 0;
    this.modeBailed = false;
    this.prevMode = cur;
  }
  private processEvents(rider: RiderSnapshot) {
    while (this.processed < this.log.events.length) {
      const e = this.log.events[this.processed];
      this.processed++;
      if (e.type === Ev.Crime) this.police.addHeat(e.value, e.id, rider.pos, this.log);
      else if (e.type === Ev.Busted) {
        this.fines += Math.trunc(e.value);
        this.combo.bail();
        this.manualBalance.stop();
        this.grindBalance.stop();
        this.respawnRequested = true;
      }
      this.missions.onEvent(e, this.log);
      this.factions.onEvent(e, this.graffiti, this.rivals, this.log);
    }
  }
  update(dt: number, rider: RiderSnapshot, input: GameplayInput) {
    this.log.time += dt;
    this.lastPos = { ...rider.pos };
    this.lastRider = { pos: { ...rider.pos }, speed: rider.speed, mode: rider.mode };
    this.handleTransitions(rider, input);
    this.modeTime += dt;
    // BRC / JSRF arcade rule: keep balance sway active visually, but never bail on manual or grind.
    if (rider.mode === "manual" && this.manualBalance.active) {
      this.manualBalance.update(dt, input.steer, this.log);
      if (Math.abs(this.manualBalance.value) > 0.85) {
        this.manualBalance.value = Math.sign(this.manualBalance.value) * 0.85;
        this.manualBalance.velocity *= -0.35;
      }
    }
    if (rider.mode === "grind" && this.grindBalance.active) {
      this.grindBalance.update(dt, input.steer, this.log);
      if (Math.abs(this.grindBalance.value) > 0.85) {
        this.grindBalance.value = Math.sign(this.grindBalance.value) * 0.85;
        this.grindBalance.velocity *= -0.35;
      }
    }
    this.combo.tick(dt, rider.mode === "ground");
    const canSpray = rider.mode === "ground" || rider.mode === "manual";
    this.graffiti.update(dt, rider.pos, input.spray && canSpray, this.district, this.log);
    if (this.peds.update(dt, rider, this.log)) {
      this.bail("ped_hit");
      this.bailRequested = true;
      this.log.emit(Ev.Crime, "ped_hit", 0.6);
    }
    this.processEvents(rider);
    this.police.update(dt, rider.pos, rider.speed, rider.mode, this.log);
    this.rivals.update(dt, rider.pos, this.graffiti, this.log);
    if (
      this.factions.update(
        dt,
        rider,
        this.missions.activeIndex >= 0,
        this.graffiti.rep,
        this.graffiti,
        this.rivals,
        this.log,
      )
    ) {
      this.bail("faction_knockdown");
      this.bailRequested = true;
    }
    this.missions.update(dt, rider, this.log);
    this.settle(rider);
  }
  private settle(rider: RiderSnapshot) {
    this.processEvents(rider);
    for (const def of this.missions.completedThisFrame) {
      this.missionMoney += def.reward.money;
      this.missionStyle += def.reward.style;
      this.graffiti.addRep(def.reward.rep, this.log);
      if (def.reward.unlock) this.unlocks.push(def.reward.unlock);
    }
    this.missions.completedThisFrame = [];
    if (this.factions.pendingMoney !== 0 || this.factions.pendingRep !== 0) {
      this.factionMoney += this.factions.pendingMoney;
      this.graffiti.addRep(this.factions.pendingRep, this.log);
      this.factions.pendingMoney = 0;
      this.factions.pendingRep = 0;
    }
    this.missions.refreshAvailability(this.graffiti.rep, this.log);
    this.processEvents(rider);
  }
  hud(): HudState {
    const active = this.manualBalance.active
      ? this.manualBalance
      : this.grindBalance.active
        ? this.grindBalance
        : null;
    const spot = this.graffiti.find(this.graffiti.activeSpot);
    const m = this.missions.active();
    const sq = this.factions.active();
    return {
      score: this.combo.score,
      comboPot: this.combo.pot,
      multiplier: this.combo.multiplier,
      comboTimer: this.combo.timer,
      comboLine: this.combo.line,
      balance: active ? active.value : 0,
      balancing: !!active,
      paint: this.graffiti.paint,
      sprayProgress: spot ? spot.progress : 0,
      sprayTarget: this.graffiti.activeSpot,
      heat: this.police.level(),
      rep: this.graffiti.rep,
      repTier: REP_TIERS[this.graffiti.tier].name,
      money: this.money(),
      mission: this.missions.hudLine(),
      missionTime: m ? m.timeLeft : 0,
      district: this.district,
      territory: this.graffiti.districtControl(this.district),
      rivalFaction: sq ? sq.faction.name : "",
      rivalChallenge: sq ? sq.faction.challenge : "",
      rivalProgress: sq ? sq.progress : 0,
      rivalTarget: sq ? sq.faction.challengeTarget : 0,
      rivalTime: sq ? sq.challengeTime : 0,
    };
  }
}

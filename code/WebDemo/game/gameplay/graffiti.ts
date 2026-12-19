// Tag spots, spray progress, paint tank, territory & rep. Mirrors GraffitiSystem.*.
import { TAG_RULES, TAG_SPOTS, PAINT_SHOPS, REP_TIERS, repTierIndex, type TagSpotDef } from "./content.ts";
import { Ev, type EventLog } from "./events.ts";
import { dist2D, type GVec } from "./types.ts";

export type TagSpotState = { def: TagSpotDef; owner: string; progress: number };

export class GraffitiSystem {
  spots: TagSpotState[] = [];
  paint = 100;
  rep = 0;
  money = 0;
  style = 0;
  tier = 0;
  activeSpot = "";
  emptyWarned = false;
  paintRegen = 1.5;
  playerCrew = "player";
  constructor() {
    this.reset();
  }
  reset() {
    this.spots = TAG_SPOTS.map((def) => ({ def, owner: def.owner, progress: 0 }));
    this.paint = 100;
    this.rep = 0;
    this.money = 0;
    this.style = 0;
    this.tier = 0;
    this.activeSpot = "";
    this.emptyWarned = false;
  }
  find(id: string) {
    return this.spots.find((s) => s.def.id === id);
  }
  districtControl(district: string): number {
    let total = 0;
    let owned = 0;
    for (const s of this.spots) {
      if (s.def.district !== district) continue;
      total++;
      if (s.owner === this.playerCrew) owned++;
    }
    return total ? owned / total : 0;
  }
  addRep(amount: number, log: EventLog) {
    this.rep += amount;
    const t = repTierIndex(this.rep);
    if (t > this.tier) {
      this.tier = t;
      log.emit(Ev.RepTierUp, REP_TIERS[t].name, this.rep);
    }
  }
  private nearestOpen(pos: GVec, district: string): TagSpotState | null {
    let best: TagSpotState | null = null;
    let bestD = 1e9;
    for (const s of this.spots) {
      if (s.def.district !== district || s.owner === this.playerCrew) continue;
      const d = dist2D(pos, s.def.pos);
      if (d <= s.def.radius && d < bestD) {
        best = s;
        bestD = d;
      }
    }
    return best;
  }
  private complete(spot: TagSpotState, log: EventLog) {
    const rules = TAG_RULES[spot.def.size];
    const before = this.districtControl(spot.def.district);
    spot.owner = this.playerCrew;
    spot.progress = 1;
    this.activeSpot = "";
    this.money += rules.money;
    this.style += rules.style;
    log.emit(Ev.SprayComplete, spot.def.id, rules.rep);
    log.emit(Ev.DecalPlace, spot.def.decalId, rules.decalWidth / rules.decalHeight);
    this.addRep(rules.rep, log);
    if (spot.def.restricted) log.emit(Ev.Crime, "restricted_tag", 1.2);
    const after = this.districtControl(spot.def.district);
    log.emit(Ev.TerritoryChanged, spot.def.district, after);
    if (before < 0.6 && after >= 0.6) log.emit(Ev.TerritoryCaptured, spot.def.district, after);
  }
  update(dt: number, riderPos: GVec, sprayHeld: boolean, district: string, log: EventLog) {
    for (const shop of PAINT_SHOPS) {
      if (shop.district === district && dist2D(riderPos, shop.pos) <= shop.radius && this.paint < 100) {
        this.paint = 100;
        this.emptyWarned = false;
        log.emit(Ev.PaintRefill, shop.id, this.paint);
      }
    }
    const spot = sprayHeld ? this.nearestOpen(riderPos, district) : null;
    if (this.activeSpot && (!spot || spot.def.id !== this.activeSpot)) {
      const prev = this.find(this.activeSpot);
      log.emit(Ev.SprayCancel, this.activeSpot, prev ? prev.progress : 0);
      this.activeSpot = "";
    }
    if (!spot) {
      this.paint = Math.min(100, this.paint + this.paintRegen * dt);
      return;
    }
    if (this.paint <= 0) {
      if (!this.emptyWarned) {
        this.emptyWarned = true;
        log.emit(Ev.PaintEmpty, spot.def.id, 0);
      }
      return;
    }
    const rules = TAG_RULES[spot.def.size];
    if (!this.activeSpot) {
      this.activeSpot = spot.def.id;
      log.emit(Ev.SprayStart, this.activeSpot, spot.progress);
    }
    const rate = dt / rules.sprayTime;
    const before = spot.progress;
    spot.progress += rate;
    this.paint = Math.max(0, this.paint - rules.paintCost * rate);
    for (let q = 1; q <= 3; q++) {
      const mark = q * 0.25;
      if (before < mark && spot.progress >= mark) log.emit(Ev.SprayProgress, spot.def.id, mark);
    }
    if (spot.progress >= 1) this.complete(spot, log);
  }
  rivalRetag(spotId: string, crew: string, log: EventLog): boolean {
    for (const s of this.spots) {
      if (s.def.id !== spotId || s.owner !== this.playerCrew) continue;
      const before = this.districtControl(s.def.district);
      s.owner = crew;
      s.progress = 0;
      log.emit(Ev.RivalRetag, spotId, 0);
      const after = this.districtControl(s.def.district);
      log.emit(Ev.TerritoryChanged, s.def.district, after);
      if (before >= 0.6 && after < 0.6) log.emit(Ev.TerritoryLost, s.def.district, after);
      return true;
    }
    return false;
  }
}

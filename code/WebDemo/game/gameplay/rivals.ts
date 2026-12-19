// Rival crews: races + territory retags. Mirrors RivalSystem.*.
import { RIVALS, type RivalDef } from "./content.ts";
import { Ev, type EventLog } from "./events.ts";
import type { GraffitiSystem } from "./graffiti.ts";
import { clamp, dist2D, type GVec } from "./types.ts";

export type RivalState = "roam" | "racing" | "done";
export type Rival = {
  def: RivalDef;
  pos: GVec;
  state: RivalState;
  rivalIndex: number;
  playerIndex: number;
  retagTimer: number;
};

export class RivalSystem {
  rivals: Rival[] = [];
  checkpointRadius = 4.0;
  retagInterval = 40.0;
  setDistrict(district: string) {
    this.rivals = RIVALS.filter((d) => d.district === district).map((def) => ({
      def,
      pos: { ...def.racePath[0] },
      state: "roam" as RivalState,
      rivalIndex: 1,
      playerIndex: 1,
      retagTimer: 0,
    }));
  }
  find(id: string) {
    return this.rivals.find((r) => r.def.id === id);
  }
  startRace(rivalId: string, log: EventLog): boolean {
    const r = this.find(rivalId);
    if (!r) return false;
    r.state = "racing";
    r.pos = { ...r.def.racePath[0] };
    r.rivalIndex = 1;
    r.playerIndex = 1;
    log.emit(Ev.RivalRaceStart, rivalId, r.def.racePath.length);
    return true;
  }
  update(dt: number, riderPos: GVec, graffiti: GraffitiSystem, log: EventLog) {
    for (const r of this.rivals) {
      const path = r.def.racePath;
      const last = path.length - 1;
      if (r.state === "racing") {
        if (r.playerIndex <= last && dist2D(riderPos, path[r.playerIndex]) <= this.checkpointRadius) {
          log.emit(Ev.RaceCheckpoint, r.def.id, r.playerIndex);
          r.playerIndex++;
          if (r.playerIndex > last) {
            r.state = "done";
            log.emit(Ev.RivalDefeated, r.def.id, 1);
            continue;
          }
        }
        const gap = r.playerIndex - r.rivalIndex;
        const rubber = clamp(gap * 0.05, -0.2, 0.2);
        let step = r.def.speed * (1 + rubber) * dt;
        while (step > 0 && r.rivalIndex <= last) {
          const t = path[r.rivalIndex];
          const dx = t.x - r.pos.x;
          const dz = t.z - r.pos.z;
          const len = Math.hypot(dx, dz);
          if (len <= step) {
            r.pos.x = t.x;
            r.pos.z = t.z;
            step -= len;
            r.rivalIndex++;
          } else {
            r.pos.x += (dx / len) * step;
            r.pos.z += (dz / len) * step;
            step = 0;
          }
        }
        if (r.rivalIndex > last) {
          r.state = "done";
          log.emit(Ev.RivalWon, r.def.id, 0);
        }
        continue;
      }
      if (r.state === "roam") {
        r.retagTimer += dt;
        if (r.retagTimer >= this.retagInterval) {
          r.retagTimer = 0;
          if (graffiti.tier >= 2) continue;
          for (const s of graffiti.spots) {
            if (s.def.district === r.def.district && s.owner === graffiti.playerCrew && !s.def.restricted) {
              graffiti.rivalRetag(s.def.id, r.def.id, log);
              break;
            }
          }
        }
      }
    }
  }
}

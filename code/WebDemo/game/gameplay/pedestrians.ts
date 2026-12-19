// Pedestrians: walk / watch / panic / knocked. Mirrors PedestrianSystem.*.
import { PED_ROUTES, type PedRouteDef } from "./content.ts";
import { Ev, type EventLog } from "./events.ts";
import { dist2D, type GVec, type RiderSnapshot } from "./types.ts";

export type PedState = "walk" | "watch" | "panic" | "knocked";
export type Pedestrian = {
  route: PedRouteDef;
  pos: GVec;
  target: number;
  state: PedState;
  timer: number;
  fleeX: number;
  fleeZ: number;
};

export class PedestrianSystem {
  peds: Pedestrian[] = [];
  walkSpeed = 1.4;
  panicSpeed = 4.0;
  panicRadius = 6.0;
  panicRiderSpeed = 9.0;
  hitRadius = 0.9;
  hitRiderSpeed = 4.0;
  watchRadius = 10.0;
  setDistrict(district: string) {
    this.peds = PED_ROUTES.filter((r) => r.district === district && r.points.length).map((route) => ({
      route,
      pos: { ...route.points[0] },
      target: 1 % route.points.length,
      state: "walk" as PedState,
      timer: 0,
      fleeX: 0,
      fleeZ: 0,
    }));
  }
  onTrick(riderPos: GVec, log: EventLog) {
    let cheered = false;
    for (const p of this.peds) {
      if (p.state !== "walk" || dist2D(p.pos, riderPos) > this.watchRadius) continue;
      p.state = "watch";
      p.timer = 2.0;
      if (!cheered) {
        cheered = true;
        log.emit(Ev.PedCheer, p.route.id, 0);
      }
    }
  }
  update(dt: number, rider: RiderSnapshot, log: EventLog): boolean {
    let hit = false;
    for (const p of this.peds) {
      const d = dist2D(p.pos, rider.pos);
      if (p.state === "knocked") {
        p.timer -= dt;
        if (p.timer <= 0) p.state = "walk";
        continue;
      }
      const riderLow =
        rider.pos.y < 1.0 && rider.mode !== "bail" && rider.mode !== "grind" && rider.mode !== "wall";
      if (!hit && riderLow && rider.speed > this.hitRiderSpeed && d < this.hitRadius) {
        p.state = "knocked";
        p.timer = 3.0;
        hit = true;
        log.emit(Ev.PedHit, p.route.id, rider.speed);
        continue;
      }
      if (p.state !== "panic" && rider.speed > this.panicRiderSpeed && d < this.panicRadius) {
        p.state = "panic";
        p.timer = 2.5;
        let dx = p.pos.x - rider.pos.x;
        let dz = p.pos.z - rider.pos.z;
        let len = Math.hypot(dx, dz);
        if (len < 1e-6) {
          dx = 1;
          dz = 0;
          len = 1;
        }
        p.fleeX = dx / len;
        p.fleeZ = dz / len;
        log.emit(Ev.PedPanic, p.route.id, d);
      }
      if (p.state === "panic" || p.state === "watch") {
        if (p.state === "panic") {
          p.pos.x += p.fleeX * this.panicSpeed * dt;
          p.pos.z += p.fleeZ * this.panicSpeed * dt;
        }
        p.timer -= dt;
        if (p.timer <= 0) p.state = "walk";
        continue;
      }
      const t = p.route.points[p.target];
      const dx = t.x - p.pos.x;
      const dz = t.z - p.pos.z;
      const len = Math.hypot(dx, dz);
      const step = this.walkSpeed * dt;
      if (len <= step) {
        p.pos.x = t.x;
        p.pos.z = t.z;
        p.target = (p.target + 1) % p.route.points.length;
      } else {
        p.pos.x += (dx / len) * step;
        p.pos.z += (dz / len) * step;
      }
    }
    return hit;
  }
}

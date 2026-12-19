import {
  Ev,
  GameplaySession,
  selectFlip,
  selectGrab,
  selectGrind,
  type GameplayEvent,
  type RiderMode,
} from "./gameplay/index.ts";

export const PHYSICS = {
  gravity: 24,
  acceleration: 34,
  airAcceleration: 6,
  friction: 1.7,
  maxSpeed: 22,
  boostSpeed: 32,
  jumpForce: 10,
  followDistance: 4.15,
  followHeight: 1.62,
  followSpeed: 11,
  lookAheadDistance: 1.05,
  speedZoom: 0.04,
  collisionPadding: 0.3,
  grindRadius: 1.35,
  grindSpeed: 14,
  turnRate: 9.4,
  airTurn: 4.6,
  comboDuration: 5,
  rampGravity: 9.8,
} as const;
export type Rail = { ax: number; ay: number; az: number; bx: number; by: number; bz: number };
export type Ramp = { x: number; z: number; heading: number; length: number; width: number; height: number };
export type Wall = { x: number; z: number; yaw: number; length: number; height: number };
export const RAILS: Rail[] = [
  { ax: -8, ay: 0.46, az: -6, bx: -8, by: 0.46, bz: -24 },
  { ax: -8, ay: 3.2, az: -30, bx: 8, by: 3.2, bz: -30 },
  { ax: 18, ay: 1.05, az: -6, bx: 18, by: 1.05, bz: 16 },
];
export const RAMPS: Ramp[] = [
  { x: 0, z: -20, heading: 0, length: 12, width: 7, height: 3.2 },
  { x: -16, z: 8, heading: Math.PI * 0.5, length: 10, width: 6, height: 2.2 },
];
export const WALLS: Wall[] = [{ x: 11, z: 0, yaw: 0, length: 22, height: 4.2 }];
/** P0 fix: ignore rail-end hits unless grind is held, and cool down re-attach to the rail just left. */
export const RAIL_END_EPS = 0.02;
export const RAIL_REATTACH_COOLDOWN = 0.35;

export type Mode = "ground" | "air" | "grind" | "wall";
export type Sim = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  vx: number;
  vz: number;
  slip: number;
  vy: number;
  mode: Mode;
  rail: number;
  railT: number;
  railDir: number;
  /** Rail just exited + re-attach cooldown (P0: no immediate GRIND -> TRANSFER loop). */
  lastRail: number;
  railCooldown: number;
  wall: number;
  wallT: number;
  wallDir: number;
  wallSide: number;
  wallTimer: number;
  manual: boolean;
  pushing: boolean;
  boost: number;
  boosting: boolean;
  score: number;
  best: number;
  multiplier: number;
  trickCount: number;
  comboTimer: number;
  comboActive: boolean;
  spin: number;
  fx: string;
  trickName: string;
  trickFlash: number;
  comboLine: string;
  pending: string;
  pendingBase: number;
  flip: number;
  popped: boolean;
  wasJump: boolean;
  wasBoost: boolean;
  wasTrick: boolean;
  gear: "board" | "blades";
  stance: "regular" | "switch";
  /** M4 gear-class physics multipliers (game/loadout.ts GEAR[cls].tune); absent = 1 */
  gearTune?: { accel: number; speed: number; jump: number; turn: number };
  // gameplay core (WebDemo/game/gameplay, parity with C++ Game/Gameplay)
  session: GameplaySession;
  events: GameplayEvent[];
  comboScore: number;
  manualLock: boolean;
  steer: number;
};
export type ControlState = {
  touchActive: boolean;
  touchThrottle: number;
  touchSteer: number;
  jump: boolean;
  grind: boolean;
  boost: boolean;
  trick: boolean;
  gear: "board" | "blades";
  stance: "regular" | "switch";
  /** roster id (game/roster.ts); defaults to "chrom" */
  character?: string;
};
const BEST_KEY = "cyberskate-best";
const scratch = { x: 0, y: 0, z: 0, t: 0 };
function readBest(): number {
  try {
    if (typeof localStorage === "undefined") return 0;
    const n = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}
function writeBest(n: number) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(BEST_KEY, String(n));
  } catch {
    /* private mode */
  }
}
export function createSim(): Sim {
  return {
    x: 0,
    y: 0,
    z: 4,
    yaw: 0,
    speed: 0,
    vx: 0,
    vz: 0,
    slip: 0,
    vy: 0,
    mode: "ground",
    rail: -1,
    railT: 0,
    railDir: 1,
    lastRail: -1,
    railCooldown: 0,
    wall: -1,
    wallT: 0,
    wallDir: 1,
    wallSide: 1,
    wallTimer: 0,
    manual: false,
    pushing: false,
    boost: 1,
    boosting: false,
    score: 0,
    best: readBest(),
    multiplier: 1,
    trickCount: 0,
    comboTimer: 0,
    comboActive: false,
    spin: 0,
    fx: "",
    trickName: "",
    trickFlash: 0,
    comboLine: "",
    pending: "",
    pendingBase: 0,
    flip: 0,
    popped: false,
    wasJump: false,
    wasBoost: false,
    wasTrick: false,
    gear: "board",
    stance: "regular",
    session: new GameplaySession(),
    events: [],
    comboScore: 0,
    manualLock: false,
    steer: 0,
  };
}
function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}
function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function headingForward(yaw: number) {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}
function headingRight(yaw: number) {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}
function syncVel(sim: Sim) {
  const f = headingForward(sim.yaw);
  sim.vx = f.x * sim.speed;
  sim.vz = f.z * sim.speed;
}
// Combo rules (pot x multiplier, ground window, repeat decay, bail loss) live in
// the shared gameplay core; the Sim mirrors its state for HUD / rider code.
function syncCombo(sim: Sim) {
  const c = sim.session.combo;
  sim.comboActive = c.active;
  sim.multiplier = c.multiplier;
  sim.trickCount = c.count;
  sim.comboTimer = c.timer;
  sim.comboLine = c.line;
  sim.comboScore = c.live();
  sim.score = c.score;
  if (c.active) sim.trickName = c.line;
  if (sim.score > sim.best) {
    sim.best = sim.score;
    writeBest(sim.best);
  }
}
function linkTrick(sim: Sim, base: number, difficulty: number, name: string) {
  sim.session.addTrick(name, base, difficulty);
  syncCombo(sim);
}
function bailCombo(sim: Sim, alreadyReported = false) {
  if (!alreadyReported) sim.session.bail("host");
  sim.pending = "";
  sim.pendingBase = 0;
  sim.flip = 0;
  sim.spin = 0;
  sim.trickName = "BAIL";
  sim.trickFlash = 1.2;
  sim.speed *= 0.35;
  sim.fx = "bail";
  syncCombo(sim);
}
function bankPending(sim: Sim) {
  if (!sim.pending) return;
  linkTrick(sim, sim.pendingBase, 1, sim.pending);
  sim.pending = "";
  sim.pendingBase = 0;
}
function railPoint(rail: Rail, t: number) {
  scratch.x = rail.ax + (rail.bx - rail.ax) * t;
  scratch.y = rail.ay + (rail.by - rail.ay) * t;
  scratch.z = rail.az + (rail.bz - rail.az) * t;
  scratch.t = t;
}
function closestRail(x: number, y: number, z: number) {
  let best = -1;
  let bestD: number = PHYSICS.grindRadius;
  let bestT = 0;
  for (let i = 0; i < RAILS.length; i++) {
    const rail = RAILS[i];
    const abx = rail.bx - rail.ax;
    const aby = rail.by - rail.ay;
    const abz = rail.bz - rail.az;
    const ab2 = abx * abx + aby * aby + abz * abz;
    let t = 0;
    if (ab2 > 0) {
      t = ((x - rail.ax) * abx + (y - rail.ay) * aby + (z - rail.az) * abz) / ab2;
      t = clamp(t, 0, 1);
    }
    const d = Math.hypot(rail.ax + abx * t - x, rail.ay + aby * t - y, rail.az + abz * t - z);
    if (d < bestD) {
      bestD = d;
      best = i;
      bestT = t;
    }
  }
  return { index: best, t: bestT };
}
function yawFromDir(dx: number, dz: number) {
  return Math.atan2(-dx, -dz);
}
function faceWish(sim: Sim, wishX: number, wishZ: number, rate: number, dt: number) {
  const mag = Math.hypot(wishX, wishZ);
  if (mag < 0.12) return 0;
  const target = yawFromDir(wishX / mag, wishZ / mag);
  const diff = wrap(target - sim.yaw);
  const step = clamp(diff, -rate * dt, rate * dt);
  sim.yaw = wrap(sim.yaw + step);
  return step / dt;
}
function onRamp(sim: Sim, fx: number, fz: number, dt: number): boolean {
  for (let i = 0; i < RAMPS.length; i++) {
    const ramp = RAMPS[i];
    const ux = -Math.sin(ramp.heading);
    const uz = -Math.cos(ramp.heading);
    const rx = Math.cos(ramp.heading);
    const rz = -Math.sin(ramp.heading);
    const dx = sim.x - ramp.x;
    const dz = sim.z - ramp.z;
    const localF = dx * ux + dz * uz;
    const localR = dx * rx + dz * rz;
    if (Math.abs(localR) > ramp.width * 0.5) continue;
    if (localF < -ramp.length * 0.5 || localF > ramp.length * 0.5) continue;
    const u = (localF + ramp.length * 0.5) / ramp.length;
    const h = u * ramp.height;
    if (sim.y > h + 0.5) continue;
    if (sim.mode === "air" && sim.vy > 2 && sim.y > h + 0.25) continue;
    sim.y = h;
    const slope = Math.atan2(ramp.height, ramp.length);
    const goingUp = fx * ux + fz * uz;
    sim.vy = Math.sin(slope) * sim.speed * (goingUp > 0 ? 1.7 : 0.3);
    const push = Math.sin(slope) * PHYSICS.rampGravity * (goingUp > 0 ? -1 : 1.4);
    sim.speed = clamp(sim.speed + push * dt, 0, sim.boosting ? PHYSICS.boostSpeed : PHYSICS.maxSpeed);
    sim.mode = "ground";
    syncVel(sim);
    return true;
  }
  return false;
}
function railAligned(sim: Sim, index: number) {
  const rail = RAILS[index];
  const dx = rail.bx - rail.ax;
  const dz = rail.bz - rail.az;
  const len = Math.hypot(dx, dz) || 1;
  const f = headingForward(sim.yaw);
  return Math.abs((dx / len) * f.x + (dz / len) * f.z);
}
function attachGrind(sim: Sim, index: number, t: number, steer = 0) {
  const rail = RAILS[index];
  const dx = rail.bx - rail.ax;
  const dz = rail.bz - rail.az;
  const f = headingForward(sim.yaw);
  sim.rail = index;
  sim.railT = t;
  sim.railDir = dx * f.x + dz * f.z >= 0 ? 1 : -1;
  sim.mode = "grind";
  sim.manual = false;
  sim.vy = 0;
  sim.speed = Math.max(sim.speed, PHYSICS.grindSpeed);
  railPoint(rail, t);
  sim.x = scratch.x;
  sim.y = scratch.y;
  sim.z = scratch.z;
  bankPending(sim);
  const g = selectGrind(steer, sim.gear === "blades");
  linkTrick(sim, g.baseScore, g.difficulty, g.name);
  sim.fx = "spark";
}
function tryWall(sim: Sim) {
  if (sim.speed < 7 || sim.y > 3.2) return false;
  for (let i = 0; i < WALLS.length; i++) {
    const wall = WALLS[i];
    const f = headingForward(wall.yaw);
    const r = headingRight(wall.yaw);
    const dx = sim.x - wall.x;
    const dz = sim.z - wall.z;
    const along = dx * f.x + dz * f.z;
    const side = dx * r.x + dz * r.z;
    if (Math.abs(along) > wall.length * 0.5 - 0.4) continue;
    if (Math.abs(side) > 0.95 || Math.abs(side) < 0.05) continue;
    if (sim.y > wall.height - 0.2) continue;
    const vel = headingForward(sim.yaw);
    sim.mode = "wall";
    sim.wall = i;
    sim.wallT = along;
    sim.wallSide = side >= 0 ? 1 : -1;
    sim.wallDir = vel.x * f.x + vel.z * f.z >= 0 ? 1 : -1;
    sim.wallTimer = 1.25;
    sim.manual = false;
    sim.vy = 0;
    bankPending(sim);
    linkTrick(sim, 400, 2, "WALL");
    sim.fx = "spark";
    return true;
  }
  return false;
}
function stepPhysics(
  sim: Sim,
  throttle: number,
  steer: number,
  jump: boolean,
  grind: boolean,
  boost: boolean,
  trick: boolean,
  camYaw: number,
  dt: number,
) {
  sim.fx = "";
  sim.slip = 0;
  if (sim.trickFlash > 0 && !sim.comboActive) sim.trickFlash -= dt;
  const blades = sim.gear === "blades";
  const switched = !blades && sim.stance === "switch";
  if (switched) steer = -steer;
  const accel = (blades
    ? PHYSICS.acceleration * 1.45
    : switched
      ? PHYSICS.acceleration * 0.65
      : PHYSICS.acceleration) * (sim.gearTune?.accel ?? 1);
  const drag = blades ? PHYSICS.friction * 0.28 : switched ? PHYSICS.friction * 1.35 : PHYSICS.friction;
  const tune = sim.gearTune;
  const turnMul = (blades ? 1.4 : 1) * (tune?.turn ?? 1);
  const jumpMul = (blades ? 0.62 : switched ? 0.88 : 1) * (tune?.jump ?? 1);
  const trickEdge = trick && !sim.wasTrick;
  sim.wasTrick = trick;
  if (trickEdge && sim.mode === "air" && !sim.pending) {
    // trick = flip, trick + grind = grab (blades always grab)
    const t = grind || blades ? selectGrab(steer, boost, blades) : selectFlip(steer, boost);
    sim.pending = t.name;
    sim.pendingBase = t.baseScore;
    sim.flip = 0.01;
    sim.fx = "jump";
  }
  if (sim.flip > 0 && sim.flip < 1) sim.flip = Math.min(1, sim.flip + dt * 2.8);
  const jumpEdge = jump && !sim.wasJump;
  sim.wasJump = jump;
  sim.wasBoost = boost;
  const camF = headingForward(camYaw);
  const camR = headingRight(camYaw);
  const wishX = camF.x * throttle - camR.x * steer;
  const wishZ = camF.z * throttle - camR.z * steer;
  const pushing = Math.hypot(wishX, wishZ) > 0.12;
  if (boost && sim.boost > 0.02 && sim.mode !== "grind") {
    sim.boosting = true;
    sim.boost = Math.max(0, sim.boost - dt * 0.42);
  } else {
    sim.boosting = false;
    sim.boost = Math.min(1, sim.boost + dt * 0.16);
  }
  if (sim.railCooldown > 0) sim.railCooldown = Math.max(0, sim.railCooldown - dt);
  if (sim.mode === "grind") {
    const rail = RAILS[sim.rail];
    const len = Math.hypot(rail.bx - rail.ax, rail.by - rail.ay, rail.bz - rail.az) || 1;
    sim.speed = Math.max(sim.speed, PHYSICS.grindSpeed);
    if (sim.boosting) sim.speed = Math.min(PHYSICS.boostSpeed, sim.speed + 10 * dt);
    sim.railT += (sim.railDir * sim.speed * dt) / len;
    if (jumpEdge || sim.railT <= 0 || sim.railT >= 1) {
      sim.railT = clamp(sim.railT, 0, 1);
      railPoint(rail, sim.railT);
      sim.x = scratch.x;
      sim.y = scratch.y;
      sim.z = scratch.z;
      sim.mode = "air";
      sim.lastRail = sim.rail;
      sim.railCooldown = RAIL_REATTACH_COOLDOWN;
      sim.vy = jumpEdge ? PHYSICS.jumpForce * 0.9 * jumpMul : 6.5;
      sim.spin = 0;
      if (!jumpEdge) linkTrick(sim, 150, 1.2, "TRANSFER");
      sim.fx = "jump";
      syncVel(sim);
      return;
    }
    railPoint(rail, sim.railT);
    sim.x = scratch.x;
    sim.y = scratch.y;
    sim.z = scratch.z;
    const dx = rail.bx - rail.ax;
    const dz = rail.bz - rail.az;
    sim.yaw = yawFromDir(dx * sim.railDir, dz * sim.railDir);
    sim.pushing = false;
    sim.manual = false;
    sim.fx = "spark";
    syncVel(sim);
    return;
  }
  if (sim.mode === "wall") {
    const wall = WALLS[sim.wall];
    const f = headingForward(wall.yaw);
    const r = headingRight(wall.yaw);
    sim.wallTimer -= dt;
    sim.speed = Math.max(sim.speed, 12);
    sim.wallT += sim.wallDir * sim.speed * dt;
    sim.y += 1.6 * dt;
    const past = Math.abs(sim.wallT) > wall.length * 0.5 - 0.3;
    if (jumpEdge || sim.wallTimer <= 0 || past || sim.y > wall.height - 0.15) {
      sim.mode = "air";
      sim.vy = 6;
      sim.x += r.x * sim.wallSide * 0.4;
      sim.z += r.z * sim.wallSide * 0.4;
      sim.spin = 0;
      sim.fx = "jump";
      sim.yaw = yawFromDir(f.x * sim.wallDir, f.z * sim.wallDir);
      syncVel(sim);
      return;
    }
    sim.x = wall.x + f.x * sim.wallT + r.x * sim.wallSide * 0.42;
    sim.z = wall.z + f.z * sim.wallT + r.z * sim.wallSide * 0.42;
    sim.yaw = yawFromDir(f.x * sim.wallDir, f.z * sim.wallDir);
    sim.pushing = false;
    sim.fx = "spark";
    syncVel(sim);
    return;
  }
  const prevYaw = sim.yaw;
  const speedBlend = 1 - clamp(sim.speed / PHYSICS.maxSpeed, 0, 1);
  const turn = sim.mode === "air" ? PHYSICS.airTurn : PHYSICS.turnRate * turnMul * (0.62 + 0.5 * speedBlend);
  const yawRate = faceWish(sim, pushing ? wishX : 0, pushing ? wishZ : 0, turn, dt);
  if (sim.mode === "air") sim.spin += wrap(sim.yaw - prevYaw);
  const cap = (sim.boosting ? PHYSICS.boostSpeed : PHYSICS.maxSpeed) * (tune?.speed ?? 1);
  const facing = headingForward(sim.yaw);
  const wishMag = Math.hypot(wishX, wishZ);
  if (sim.mode === "air") {
    sim.vy -= PHYSICS.gravity * dt;
    if (pushing) sim.speed = Math.min(cap, sim.speed + PHYSICS.airAcceleration * dt);
    const k = 1 - Math.exp(-2.2 * dt);
    sim.vx += (facing.x * sim.speed - sim.vx) * k;
    sim.vz += (facing.z * sim.speed - sim.vz) * k;
    const mag = Math.hypot(sim.vx, sim.vz) || 1;
    sim.vx = (sim.vx / mag) * sim.speed;
    sim.vz = (sim.vz / mag) * sim.speed;
  } else if (!pushing) {
    sim.speed = Math.max(0, sim.speed - drag * dt);
    const mag = Math.hypot(sim.vx, sim.vz);
    if (mag > 0.08) {
      sim.vx = (sim.vx / mag) * sim.speed;
      sim.vz = (sim.vz / mag) * sim.speed;
      const coast = yawFromDir(sim.vx, sim.vz);
      sim.yaw = wrap(sim.yaw + clamp(wrap(coast - sim.yaw), -1.5 * dt, 1.5 * dt));
    } else {
      sim.vx = 0;
      sim.vz = 0;
    }
  } else {
    const facingDot = (wishX * facing.x + wishZ * facing.z) / wishMag;
    if (facingDot < -0.25) {
      sim.speed = Math.max(0, sim.speed - 16 * dt);
    } else {
      sim.speed = Math.min(cap, sim.speed + accel * dt * Math.min(1, wishMag));
      if (sim.boosting) sim.speed = Math.min(cap, sim.speed + 14 * dt);
    }
    const slip = clamp(Math.abs(yawRate) / 5, 0, 1);
    sim.slip = slip;
    const align = 16 - slip * 12;
    const k = 1 - Math.exp(-align * dt);
    sim.vx += (facing.x * sim.speed - sim.vx) * k;
    sim.vz += (facing.z * sim.speed - sim.vz) * k;
    const mag = Math.hypot(sim.vx, sim.vz) || 1;
    const kept = Math.max(0, sim.speed - slip * 3.2 * dt);
    sim.vx = (sim.vx / mag) * kept;
    sim.vz = (sim.vz / mag) * kept;
    sim.speed = kept;
    if (slip > 0.5 && sim.speed > 8) sim.fx = "spark";
  }
  sim.pushing = pushing && sim.mode === "ground" && sim.speed < 12 && !sim.boosting && sim.slip < 0.35;
  sim.x += sim.vx * dt;
  sim.z += sim.vz * dt;
  sim.y += sim.vy * dt;
  const limit = 42;
  if (sim.x > limit || sim.x < -limit || sim.z > limit || sim.z < -limit) {
    sim.x = clamp(sim.x, -limit, limit);
    sim.z = clamp(sim.z, -limit, limit);
    sim.speed *= 0.45;
    syncVel(sim);
  }
  const wantGrind = grind || sim.speed > 5 || (sim.mode === "air" && sim.vy <= 0);
  if (wantGrind) {
    const hit = closestRail(sim.x, sim.y, sim.z);
    const align = hit.index >= 0 ? railAligned(sim, hit.index) : 0;
    const atEnd = hit.t <= RAIL_END_EPS || hit.t >= 1 - RAIL_END_EPS;
    const justLeft = hit.index === sim.lastRail && sim.railCooldown > 0;
    if (hit.index >= 0 && !justLeft && (grind || !atEnd) && align > (grind ? 0.25 : 0.72)) {
      attachGrind(sim, hit.index, hit.t, steer);
      return;
    }
  }
  if ((sim.mode === "air" || sim.speed > 8) && tryWall(sim)) return;
  const ridingRamp = onRamp(sim, sim.vx, sim.vz, dt);
  if (!ridingRamp && sim.y <= 0) {
    const wasAir = sim.mode === "air";
    sim.y = 0;
    sim.vy = 0;
    sim.mode = "ground";
    if (wasAir) {
      const deg = Math.abs(sim.spin) * (180 / Math.PI);
      const landing = sim.session.land(sim.pending, sim.pendingBase, deg, sim.popped, sim.speed);
      if (landing.bail) {
        bailCombo(sim, true);
      } else {
        sim.pending = "";
        sim.pendingBase = 0;
        sim.flip = 0;
        sim.popped = false;
        syncCombo(sim);
      }
      sim.fx = sim.fx === "bail" ? "bail" : "land";
      sim.spin = 0;
    }
  } else if (!ridingRamp && sim.y > 0.12 && sim.mode !== "air") {
    sim.mode = "air";
    sim.spin = 0;
  }
  if (!grind) sim.manualLock = false;
  sim.manual = grind && !sim.manualLock && sim.mode === "ground" && sim.speed > 6;
  if (sim.manual) {
    sim.speed = Math.max(0, sim.speed - 1.2 * dt);
    const mag = Math.hypot(sim.vx, sim.vz) || 1;
    sim.vx = (sim.vx / mag) * sim.speed;
    sim.vz = (sim.vz / mag) * sim.speed;
  }
  if (sim.mode === "ground" && jumpEdge) {
    sim.mode = "air";
    sim.manual = false;
    sim.vy = PHYSICS.jumpForce * jumpMul + Math.min(sim.speed, 16) * 0.08;
    sim.spin = 0;
    sim.flip = 0;
    sim.pending = "";
    sim.pendingBase = 0;
    sim.popped = true;
    sim.fx = "jump";
  }
}
export function step(
  sim: Sim,
  throttle: number,
  steer: number,
  jump: boolean,
  grind: boolean,
  boost: boolean,
  trick: boolean,
  camYaw: number,
  dt: number,
  spray = false,
) {
  sim.steer = steer;
  stepPhysics(sim, throttle, steer, jump, grind, boost, trick, camYaw, dt);
  const mode: RiderMode = sim.mode === "ground" && sim.manual ? "manual" : sim.mode;
  sim.session.update(dt, { pos: { x: sim.x, y: sim.y, z: sim.z }, speed: sim.speed, mode }, { steer, spray });
  if (sim.session.consumeBailRequest()) {
    // balance lost (manual / grind) or pedestrian hit
    if (sim.mode === "grind") {
      sim.mode = "air";
      sim.vy = 3;
    }
    sim.manual = false;
    sim.manualLock = true;
    bailCombo(sim, true);
  }
  if (sim.session.consumeRespawnRequest()) {
    // busted: back to the lot entrance
    sim.x = 0;
    sim.y = 0;
    sim.z = 4;
    sim.vx = 0;
    sim.vy = 0;
    sim.vz = 0;
    sim.speed = 0;
    sim.mode = "ground";
    sim.manual = false;
    sim.trickName = "BUSTED";
    sim.trickFlash = 1.6;
  }
  sim.events = sim.session.drainEvents();
  for (const e of sim.events) {
    if (e.type === Ev.ComboBanked && e.id) {
      sim.trickName = e.id;
      sim.trickFlash = 1.6;
    }
  }
  syncCombo(sim);
}

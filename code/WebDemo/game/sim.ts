import {
  Ev,
  GameplaySession,
  selectAirChainTrick,
  selectBoostTrick,
  selectGrind,
  selectGroundTrick,
  selectRailTrick,
  selectWallTrick,
  type GameplayEvent,
  type RiderMode,
} from "./gameplay/index.ts";

/**
 * BRC / JSRF-tuned arcade skating physics (fixed 60 Hz simulation).
 * Smooth controlled acceleration (~1.25s 0->cruise), crisp arcade turning with high lateral grip,
 * ~2.0m / ~1.0s jump arc, generous magnetic rail grinding, instant 90° wallrides, zero bails,
 * and tight centered trailing camera constants.
 */
export const PHYSICS = {
  gravity: 17.5,
  acceleration: 15.0,
  airAcceleration: 8.0,
  friction: 6.8,
  maxSpeed: 15.5,
  boostSpeed: 23.0,
  jumpForce: 8.35,
  followDistance: 4.1,
  followHeight: 1.85,
  followSpeed: 14.0,
  lookAheadDistance: 0.9,
  speedZoom: 0.035,
  collisionPadding: 0.3,
  grindRadius: 2.2,
  grindSpeed: 15.5,
  turnRate: 11.0,
  airTurn: 5.2,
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
export const RAIL_REATTACH_COOLDOWN = 0.22;

export type Mode = "ground" | "air" | "grind" | "wall";
export type Sim = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  yawVel: number;
  speed: number;
  vx: number;
  vz: number;
  slip: number;
  braking: boolean;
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
  /** JSRF 3-step rhythmic trick chain state (ground, air, rail, boost dash). */
  trickChain: number;
  trickChainTimer: number;
  groundTrickTimer: number;
  groundTrickName: string;
  railTrickTimer: number;
  airTrickCount: number;
  airTrickCooldown: number;
  boostDashCooldown: number;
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
    yawVel: 0,
    speed: 0,
    vx: 0,
    vz: 0,
    slip: 0,
    braking: false,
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
    trickChain: 0,
    trickChainTimer: 0,
    groundTrickTimer: 0,
    groundTrickName: "",
    railTrickTimer: 0,
    airTrickCount: 0,
    airTrickCooldown: 0,
    boostDashCooldown: 0,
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
  sim.trickName = name;
  sim.trickFlash = Math.max(sim.trickFlash, 1.15);
  syncCombo(sim);
}
/** Surface elevation directly underneath (sim.x, sim.z) for grounded hard-edged drop shadow projection. */
export function shadowSurfaceY(sim: Sim): number {
  if (sim.mode === "grind" && sim.rail >= 0) return sim.y;
  let best = 0;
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
    if (Math.abs(localR) <= ramp.width * 0.5 && localF >= -ramp.length * 0.5 && localF <= ramp.length * 0.5) {
      const h = ((localF + ramp.length * 0.5) / ramp.length) * ramp.height;
      if (h <= sim.y + 0.15 && h > best) best = h;
    }
  }
  for (let i = 0; i < RAILS.length; i++) {
    const rail = RAILS[i];
    const abx = rail.bx - rail.ax;
    const abz = rail.bz - rail.az;
    const ab2 = abx * abx + abz * abz;
    if (ab2 <= 0) continue;
    const t = clamp(((sim.x - rail.ax) * abx + (sim.z - rail.az) * abz) / ab2, 0, 1);
    const rx = rail.ax + abx * t;
    const ry = rail.ay + (rail.by - rail.ay) * t;
    const rz = rail.az + abz * t;
    if (Math.hypot(rx - sim.x, rz - sim.z) <= 0.55 && ry <= sim.y + 0.12 && ry > best) {
      best = ry;
    }
  }
  return best;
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
/** Crisp BRC / JSRF arcade steering: responsive pivot & carving with zero sluggish lag. */
function faceWishSmooth(sim: Sim, wishX: number, wishZ: number, maxRate: number, dt: number) {
  const mag = Math.hypot(wishX, wishZ);
  let targetRate = 0;
  if (mag >= 0.12) {
    const target = yawFromDir(wishX / mag, wishZ / mag);
    const diff = wrap(target - sim.yaw);
    targetRate = clamp(diff * 10.5, -maxRate, maxRate);
  }
  const resp = 1 - Math.exp(-22 * dt);
  sim.yawVel += (targetRate - sim.yawVel) * resp;
  if (Math.abs(sim.yawVel) < 1e-4 && targetRate === 0) sim.yawVel = 0;
  sim.yaw = wrap(sim.yaw + sim.yawVel * dt);
  return sim.yawVel;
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
    sim.vy = Math.sin(slope) * sim.speed * (goingUp > 0 ? 1.65 : 0.3);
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
  sim.braking = false;
  sim.vy = 0;
  sim.yawVel = 0;
  sim.airTrickCount = 0;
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
  if (sim.speed < 5.0 || sim.y > 3.6) return false;
  for (let i = 0; i < WALLS.length; i++) {
    const wall = WALLS[i];
    const f = headingForward(wall.yaw);
    const r = headingRight(wall.yaw);
    const dx = sim.x - wall.x;
    const dz = sim.z - wall.z;
    const along = dx * f.x + dz * f.z;
    const side = dx * r.x + dz * r.z;
    if (Math.abs(along) > wall.length * 0.5 - 0.35) continue;
    if (Math.abs(side) > 1.35 || Math.abs(side) < 0.04) continue;
    if (sim.y > wall.height - 0.15) continue;
    const vel = headingForward(sim.yaw);
    sim.mode = "wall";
    sim.wall = i;
    sim.wallT = along;
    sim.wallSide = side >= 0 ? 1 : -1;
    sim.wallDir = vel.x * f.x + vel.z * f.z >= 0 ? 1 : -1;
    sim.wallTimer = 1.5;
    sim.speed = Math.max(sim.speed, 14.5);
    sim.manual = false;
    sim.braking = false;
    sim.vy = 0;
    sim.yawVel = 0;
    sim.airTrickCount = 0;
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
  sim.braking = false;
  if (sim.trickFlash > 0 && !sim.comboActive) sim.trickFlash = Math.max(0, sim.trickFlash - dt);
  if (sim.trickChainTimer > 0) {
    sim.trickChainTimer = Math.max(0, sim.trickChainTimer - dt);
    if (sim.trickChainTimer === 0) sim.trickChain = 0;
  }
  if (sim.groundTrickTimer > 0) {
    sim.groundTrickTimer = Math.max(0, sim.groundTrickTimer - dt);
    if (sim.groundTrickTimer === 0) sim.groundTrickName = "";
  }
  if (sim.railTrickTimer > 0) sim.railTrickTimer = Math.max(0, sim.railTrickTimer - dt);
  if (sim.airTrickCooldown > 0) sim.airTrickCooldown = Math.max(0, sim.airTrickCooldown - dt);
  if (sim.boostDashCooldown > 0) sim.boostDashCooldown = Math.max(0, sim.boostDashCooldown - dt);

  const blades = sim.gear === "blades";
  const switched = !blades && sim.stance === "switch";
  if (switched) steer = -steer;
  const tune = sim.gearTune;
  const accelBase =
    (blades
      ? PHYSICS.acceleration * 1.06
      : switched
        ? PHYSICS.acceleration * 0.85
        : PHYSICS.acceleration) * (tune?.accel ?? 1);
  const drag = blades ? PHYSICS.friction * 0.85 : switched ? PHYSICS.friction * 1.1 : PHYSICS.friction;
  const turnMul = (blades ? 1.05 : 1) * (tune?.turn ?? 1);
  const jumpMul = (switched ? 0.94 : 1) * (tune?.jump ?? 1);

  const trickEdge = trick && !sim.wasTrick;
  sim.wasTrick = trick;
  const jumpEdge = jump && !sim.wasJump;
  sim.wasJump = jump;
  const boostEdge = boost && !sim.wasBoost;
  sim.wasBoost = boost;

  // Rapid BRC / JSRF chainable air tricks (<0.35s each, up to 5 per jump, always landable)
  if (trickEdge && sim.mode === "air" && sim.airTrickCooldown <= 0 && sim.airTrickCount < 5) {
    if (sim.pending) bankPending(sim);
    const t = selectAirChainTrick(sim.airTrickCount % 3, steer, boost, grind, blades);
    sim.pending = t.name;
    sim.pendingBase = t.baseScore;
    sim.flip = 0.01;
    sim.airTrickCount += 1;
    sim.airTrickCooldown = 0.19;
    sim.trickName = t.name;
    sim.trickFlash = 1.1;
    sim.fx = "jump";
  }
  if (sim.flip > 0 && sim.flip < 1) sim.flip = Math.min(1, sim.flip + dt * 3.8);

  const camF = headingForward(camYaw);
  const camR = headingRight(camYaw);
  const wishX = camF.x * throttle - camR.x * steer;
  const wishZ = camF.z * throttle - camR.z * steer;
  const wishMag = Math.hypot(wishX, wishZ);
  const pushing = wishMag > 0.12;

  if (boost && sim.boost > 0.02) {
    sim.boosting = true;
    sim.boost = Math.max(0, sim.boost - dt * 0.36);
  } else {
    sim.boosting = false;
    sim.boost = Math.min(1, sim.boost + dt * 0.18);
  }

  // JSRF Boost Dash trick when kicking into boost at speed on ground
  if (
    boostEdge &&
    sim.boosting &&
    sim.mode === "ground" &&
    sim.speed > 5.5 &&
    sim.boostDashCooldown <= 0
  ) {
    const bt = selectBoostTrick();
    linkTrick(sim, bt.baseScore, bt.difficulty, bt.name);
    sim.groundTrickName = bt.name;
    sim.groundTrickTimer = 0.38;
    sim.boostDashCooldown = 2.0;
    sim.fx = "jump";
  }

  if (sim.railCooldown > 0) sim.railCooldown = Math.max(0, sim.railCooldown - dt);

  if (sim.mode === "grind") {
    const rail = RAILS[sim.rail];
    const len = Math.hypot(rail.bx - rail.ax, rail.by - rail.ay, rail.bz - rail.az) || 1;
    const maxRailSpeed = PHYSICS.boostSpeed * (tune?.speed ?? 1);
    sim.speed = Math.max(sim.speed, PHYSICS.grindSpeed);
    if (sim.boosting) sim.speed = Math.min(maxRailSpeed, sim.speed + 9.5 * dt);

    // Rapid BRC / JSRF rail trick chaining (0.22s cadence + speed kick + combo link)
    if (trickEdge && sim.railTrickTimer <= 0.04) {
      const rt = selectRailTrick(sim.trickChain, steer, blades);
      sim.trickChain = (sim.trickChain + 1) % 3;
      sim.trickChainTimer = 1.8;
      sim.railTrickTimer = 0.22;
      sim.speed = Math.min(maxRailSpeed, sim.speed + 1.2);
      linkTrick(sim, rt.baseScore, rt.difficulty, rt.name);
      sim.fx = "spark";
    }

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
      sim.vy = jumpEdge ? PHYSICS.jumpForce * 0.96 * jumpMul : 6.5;
      sim.spin = 0;
      sim.airTrickCount = 0;
      if (!jumpEdge) linkTrick(sim, 150, 1.2, "TRANSFER");
      sim.fx = "jump";
      syncVel(sim);
      // Support crisp rail-to-rail lateral jumps when steering left/right
      if (jumpEdge && Math.abs(steer) > 0.2) {
        const lat = 6.2;
        sim.vx += -camR.x * steer * lat;
        sim.vz += -camR.z * steer * lat;
        sim.speed = Math.hypot(sim.vx, sim.vz);
        sim.yaw = yawFromDir(sim.vx, sim.vz);
      }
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
    sim.speed = Math.max(sim.speed, 14.5);
    if (trickEdge && sim.railTrickTimer <= 0.04) {
      const wt = selectWallTrick();
      sim.railTrickTimer = 0.22;
      linkTrick(sim, wt.baseScore, wt.difficulty, wt.name);
      sim.fx = "spark";
    }
    sim.wallT += sim.wallDir * sim.speed * dt;
    sim.y += 1.5 * dt;
    const past = Math.abs(sim.wallT) > wall.length * 0.5 - 0.3;
    if (jumpEdge || sim.wallTimer <= 0 || past || sim.y > wall.height - 0.15) {
      sim.mode = "air";
      sim.vy = jumpEdge ? 7.2 : 6;
      sim.x += r.x * sim.wallSide * 0.4;
      sim.z += r.z * sim.wallSide * 0.4;
      sim.spin = 0;
      sim.airTrickCount = 0;
      if (jumpEdge) linkTrick(sim, 300, 1.5, "WALLIE");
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

  // Responsive BRC / JSRF arcade turning (pivots on a dime at low speed, crisp carving at cruise)
  const prevYaw = sim.yaw;
  const speedFrac = clamp(sim.speed / PHYSICS.maxSpeed, 0, 1);
  const turn =
    sim.mode === "air"
      ? PHYSICS.airTurn
      : PHYSICS.turnRate * turnMul * (0.55 + 0.45 * Math.pow(1 - speedFrac, 1.1));
  const yawRate = faceWishSmooth(sim, pushing ? wishX : 0, pushing ? wishZ : 0, turn, dt);
  if (sim.mode === "air") sim.spin += wrap(sim.yaw - prevYaw);

  const baseCap = PHYSICS.maxSpeed * (tune?.speed ?? 1);
  const boostCap = PHYSICS.boostSpeed * (tune?.speed ?? 1);
  const facing = headingForward(sim.yaw);

  if (sim.mode === "air") {
    sim.vy -= PHYSICS.gravity * dt;
    if (pushing) sim.speed = Math.min(sim.boosting ? boostCap : baseCap, sim.speed + PHYSICS.airAcceleration * dt);
    const k = 1 - Math.exp(-5.5 * dt);
    sim.vx += (facing.x * sim.speed - sim.vx) * k;
    sim.vz += (facing.z * sim.speed - sim.vz) * k;
    const mag = Math.hypot(sim.vx, sim.vz) || 1;
    sim.vx = (sim.vx / mag) * sim.speed;
    sim.vz = (sim.vz / mag) * sim.speed;
  } else if (!pushing) {
    // Snappy BRC / JSRF arcade coast & clean stop (no endless sliding)
    const coastDrag = drag * (0.75 + 0.45 * clamp(sim.speed / baseCap, 0, 1));
    const stopBoost = sim.speed < 1.2 ? 6.0 : 0;
    sim.speed = Math.max(0, sim.speed - (coastDrag + stopBoost) * dt);
    const mag = Math.hypot(sim.vx, sim.vz);
    if (mag > 0.08 && sim.speed > 0.05) {
      sim.vx = (sim.vx / mag) * sim.speed;
      sim.vz = (sim.vz / mag) * sim.speed;
      const coast = yawFromDir(sim.vx, sim.vz);
      sim.yaw = wrap(sim.yaw + clamp(wrap(coast - sim.yaw), -2.4 * dt, 2.4 * dt));
    } else {
      sim.speed = 0;
      sim.vx = 0;
      sim.vz = 0;
    }
  } else {
    const facingDot = (wishX * facing.x + wishZ * facing.z) / wishMag;
    if (facingDot < -0.25) {
      // Snappy arcade hockey-stop / T-stop braking
      sim.braking = sim.speed > 1.5;
      sim.speed = Math.max(0, sim.speed - 22.0 * dt);
    } else {
      // Smooth, responsive BRC / JSRF S-curve acceleration (~1.25s 0->cruise)
      const frac = clamp(sim.speed / Math.max(1, baseCap), 0, 1);
      const launchT = clamp(frac / 0.28, 0, 1);
      const launchSmooth = launchT * launchT * (3 - 2 * launchT);
      const curve = (0.72 + 0.36 * launchSmooth) * (1 - 0.50 * Math.pow(frac, 1.35));
      if (sim.boosting) {
        const bFrac = clamp((sim.speed - baseCap) / Math.max(1, boostCap - baseCap), 0, 1);
        const boostAccel = 14.5 * (1 - 0.5 * bFrac);
        sim.speed = Math.min(boostCap, sim.speed + (accelBase * curve + boostAccel) * dt * Math.min(1, wishMag));
      } else if (sim.speed > baseCap) {
        sim.speed = Math.max(baseCap, sim.speed - 5.5 * dt);
      } else {
        sim.speed = Math.min(baseCap, sim.speed + accelBase * curve * dt * Math.min(1, wishMag));
      }
    }
    // High lateral grip: velocity tracks facing direction tightly (no ice-rink drift)
    const slip = clamp(Math.abs(yawRate) / 5.5, 0, 1);
    sim.slip = slip;
    const align = 18 - slip * 3.5;
    const k = 1 - Math.exp(-align * dt);
    sim.vx += (facing.x * sim.speed - sim.vx) * k;
    sim.vz += (facing.z * sim.speed - sim.vz) * k;
    const mag = Math.hypot(sim.vx, sim.vz) || 1;
    const kept = Math.max(0, sim.speed - slip * 0.6 * dt);
    sim.vx = (sim.vx / mag) * kept;
    sim.vz = (sim.vz / mag) * kept;
    sim.speed = kept;
    if (slip > 0.7 && sim.speed > 8.0) sim.fx = "spark";
  }

  // Rapid BRC / JSRF 3-step ground trick chain (<0.36s each)
  if (
    trickEdge &&
    sim.mode === "ground" &&
    sim.speed > 2.0 &&
    sim.groundTrickTimer <= 0.08
  ) {
    const gt = selectGroundTrick(sim.trickChain, blades);
    sim.trickChain = (sim.trickChain + 1) % 3;
    sim.trickChainTimer = 1.65;
    sim.groundTrickTimer = 0.36;
    sim.groundTrickName = gt.name;
    linkTrick(sim, gt.baseScore, gt.difficulty, gt.name);
    sim.fx = "jump";
  }

  // Pushing/striding state: active when accelerating on ground without braking or hard carve
  sim.pushing =
    pushing &&
    sim.mode === "ground" &&
    !sim.braking &&
    !sim.boosting &&
    sim.speed < baseCap * 0.94 &&
    sim.slip < 0.45;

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
  // Generous magnetic auto-snap onto nearby rails (airborne or skating close)
  const wantGrind = grind || sim.mode === "air" || sim.speed > 3.5;
  if (wantGrind) {
    const hit = closestRail(sim.x, sim.y, sim.z);
    const align = hit.index >= 0 ? railAligned(sim, hit.index) : 0;
    const atEnd = hit.t <= RAIL_END_EPS || hit.t >= 1 - RAIL_END_EPS;
    const justLeft = hit.index === sim.lastRail && sim.railCooldown > 0;
    if (hit.index >= 0 && !justLeft && (grind || !atEnd) && align > (grind || sim.mode === "air" ? 0.15 : 0.45)) {
      attachGrind(sim, hit.index, hit.t, steer);
      return;
    }
  }
  if ((sim.mode === "air" || sim.speed > 5.0) && tryWall(sim)) return;
  const ridingRamp = onRamp(sim, sim.vx, sim.vz, dt);
  if (!ridingRamp && sim.y <= 0) {
    const wasAir = sim.mode === "air";
    sim.y = 0;
    sim.vy = 0;
    sim.mode = "ground";
    if (wasAir) {
      // Bails are disabled: every trick lands cleanly regardless of angle or timing.
      const deg = Math.abs(sim.spin) * (180 / Math.PI);
      sim.session.land(sim.pending, sim.pendingBase, deg, sim.popped, sim.speed);
      sim.pending = "";
      sim.pendingBase = 0;
      sim.flip = 0;
      sim.popped = false;
      sim.airTrickCount = 0;
      syncCombo(sim);
      sim.fx = "land";
      sim.spin = 0;
    }
  } else if (!ridingRamp && sim.y > 0.12 && sim.mode !== "air") {
    sim.mode = "air";
    sim.spin = 0;
    sim.airTrickCount = 0;
  }
  if (!grind) sim.manualLock = false;
  sim.manual = grind && !sim.manualLock && sim.mode === "ground" && sim.speed > 5.5;
  if (sim.manual) {
    sim.speed = Math.max(0, sim.speed - 1.1 * dt);
    const mag = Math.hypot(sim.vx, sim.vz) || 1;
    sim.vx = (sim.vx / mag) * sim.speed;
    sim.vz = (sim.vz / mag) * sim.speed;
  }
  if (sim.mode === "ground" && jumpEdge) {
    sim.mode = "air";
    sim.manual = false;
    sim.braking = false;
    sim.vy = PHYSICS.jumpForce * jumpMul + Math.min(sim.speed, 16) * 0.025;
    sim.spin = 0;
    sim.flip = 0;
    sim.pending = "";
    sim.pendingBase = 0;
    sim.airTrickCount = 0;
    sim.airTrickCooldown = 0;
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
  // Bails disabled: drain any legacy bail request without dropping combo or speed.
  sim.session.consumeBailRequest();
  if (sim.session.consumeRespawnRequest()) {
    // busted: back to the lot entrance
    sim.x = 0;
    sim.y = 0;
    sim.z = 4;
    sim.vx = 0;
    sim.vy = 0;
    sim.vz = 0;
    sim.speed = 0;
    sim.yawVel = 0;
    sim.mode = "ground";
    sim.manual = false;
    sim.braking = false;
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

/**
 * CyberSkate — Procedural Weight, Banking & Fluidity Controller
 * Motion & Animation Fluidity Lead (Pod 4). Drop-in for `WebDemo/game/rider.ts`
 * `poseRider()`, API-aligned with C++ `CyberSkate::AnimationController`
 * (Update(dt) / SetState(state) / GetState()).
 *
 * Pipeline per frame:
 *   1. state selection (mirrors rider.ts pickClip + variants, gear-aware incl. BMX/e-bike/motorcycle)
 *   2. transition via blend-matrix rules (priority, cancel windows, phase-sync / pose-match / inertial)
 *   3. BlendStack cross-fade (lower body + board vs upper body groups, Σw = 1)
 *   4. procedural layers (spring-damped): velocity lean, centripetal banking + low-COG carve,
 *      landing knee compression, landing prep, crouch-to-pop preload, rail/manual balance sway,
 *      wall-ride gravity roll, head/torso look-ahead, board follow-through, powerslide drift,
 *      bike lean / suspension / wheelie / bunny-hop
 *   5. foot contact solve (feet pinned to deck / ground) + joint-limit clamp
 *   6. post-clamp additive board flip spin (separate channel — never cross-faded)
 *   7. secondary motion chains (hair / cloth / accessories, incl. ZENO's split-dyed locs)
 *
 * Pure TypeScript, no three.js import (structural RigLike typing).
 */
import {
  CHANNELS, CHANNEL_COUNT, JOINT_LIMITS, CLIP_DEFS, BIKE_GEAR,
  clipLibrary, arrayToPose, blankPose, trickClipFor, contactWeight, footSurface, kneeBiasAt,
  type Pose, type Tri, type MotionState, type GearKind, type BakedClip, type ClipDef,
} from "./animation-clips.ts";
import {
  BlendStack, getTransition, canTransition, phaseSyncedStart, poseMatchedStart, grindEntryClip,
  type CurveName,
} from "./blend-curves.ts";
import { solveContacts, withKneeFlex, soleGap, type ContactSurface } from "./rig-fk.ts";
import { SecondaryMotion, type SpecLike } from "./secondary-motion.ts";

// ───────────────────────────── springs ─────────────────────────────

const MAX_SUBSTEP = 1 / 240;

/** Damped spring (semi-implicit Euler, sub-stepped → stable from 20 Hz to 240 Hz and on hitches). */
export class Spring {
  x = 0;
  v = 0;
  omega: number;
  zeta: number;
  constructor(omega: number, zeta: number) { this.omega = omega; this.zeta = zeta; }
  step(target: number, dt: number): number {
    if (!(dt > 0)) return this.x;
    const n = Math.ceil(dt / MAX_SUBSTEP);
    const h = dt / n;
    const w = this.omega, z = this.zeta;
    for (let i = 0; i < n; i++) {
      const a = w * w * (target - this.x) - 2 * z * w * this.v;
      this.v += a * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  impulse(dv: number) { this.v += dv; }
  reset(x = 0) { this.x = x; this.v = 0; }
}

// ───────────────────────────── input / output types ─────────────────────────────

export type SimMode = "ground" | "air" | "grind" | "wall";

export type MotionInput = {
  dt: number;
  mode: SimMode;
  speed: number;
  vy: number;
  /** Height above ground (m) — enables landing prep. Optional. */
  y?: number;
  /** boot.ts filtered lean (yawRate/3.2 clamped to ±1). Used when yawRate is absent. */
  lean?: number;
  /** Heading yaw rate (rad/s, + = left turn). */
  yawRate?: number;
  manual: boolean;
  pushing: boolean;
  gear: GearKind;
  stance?: "regular" | "switch";
  pending: string;
  flip: number;
  trickName: string;
  trickFlash: number;
  fx: string;
  wallSide: number;
  slip?: number;
  boosting?: boolean;
  /** Balance meter in [-1, 1] (C++ ManualSystem::balance / grind balance). Synthesised if absent. */
  balance?: number;
  manualVariant?: "tail" | "nose";
  grindVariant?: "5050" | "boardslide" | "nosegrind" | "lipslide";
  onFoot?: "walk" | "run" | null;
  action?: "spray" | "celebrate" | "interact" | null;
  /** 0..1 jump / bunny-hop button hold → crouch-to-pop preload. */
  preload?: number;
  wheelie?: boolean;
  braking?: boolean;
  pedaling?: boolean;
  /** Active JSRF ground trick timer (> 0 plays trick pose while rolling). */
  groundTrickTimer?: number;
  groundTrickName?: string;
  /** Yaw (rad, + = left) towards the next rail / corner for look-ahead. */
  lookAheadYaw?: number;
  maxSpeed?: number;
};

export type BikeOutput = {
  /** Frame roll (rad, + = rider-right per demo rig axes). */
  frameLean: number;
  /** Suspension travel (m, + = compressed). */
  suspensionFront: number;
  suspensionRear: number;
  handlebarYaw: number;
  /** Bike pitch (rad, - = front wheel up). */
  pitch: number;
};

export type MotionFrame = {
  state: MotionState;
  clip: string;
  pose: Pose;
  /** Flat channel array (CHANNELS order) after procedural + contacts + clamp. */
  channels: number[];
  /** Post-clamp additive board spin (rad) — add to board rotation; full revolutions are seamless. */
  boardSpin: Tri;
  blendWeights: { lower: number[]; upper: number[] };
  events: string[];
  boardVisible: boolean;
  shadowVisible: boolean;
  expression: "Neutral" | "Happy" | "Angry" | "Shocked" | "Laughing";
  impact: number;
  compression: number;
  bank: number;
  bike: BikeOutput | null;
  secondary: Record<string, Tri>;
  playbackRate: number;
};

// ───────────────────────────── constants ─────────────────────────────

/**
 * Demo rig: local -X is the rider's RIGHT (root yaw + PI in boot.ts), and hip.z > 0
 * tilts the spine toward -X. Leaning INTO a left turn (yawRate > 0) therefore needs
 * hip.z < 0 → BANK_SIGN = -1. (rider.ts currently adds +lean*0.42 = outward lean.)
 */
export const BANK_SIGN = -1;
export const BANK_GAIN = 0.55;
export const MAX_BANK = 0.5;
/** Stiffness of the runtime contact-correction filter (rad/s). ~1.5 frame lag at 60 fps; removes IK hand-off pops. */
export const CONTACT_SPRING_OMEGA = 75;
/**
 * Heavy-landing knee-bias band: the biased (front) knee stays within [bias, bias + range]. At the clip peak the bias is
 * 45°, so the front knee lands in 45–55° even when the impact spring adds compression (dual-knee shock absorption).
 */
export const KNEE_BIAS_FLEX_RANGE = (10 * Math.PI) / 180;
export const BIKE_MAX_LEAN = (50 * Math.PI) / 180; // skeleton-spec gearRigs.motorcycle.contacts.maxLeanDeg
export const BIKE_LEAN_FOLLOW = 1.1;               // gearProfiles.motorcycle.leanFollow
export const BIKE_COUNTER_TORSO = (8 * Math.PI) / 180;
export const LOOK_GAIN = 0.12;
export const IMPACT_REF_VY = 14;   // |vy| (m/s) that maps to impact 1.0
export const HEAVY_IMPACT = 0.75;  // → land_heavy
export const DEFAULT_MAX_SPEED = 22; // sim.ts PHYSICS.maxSpeed

const I: Record<string, number> = Object.fromEntries(CHANNELS.map((c, i) => [c, i]));
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const PHYS_GROUP: Record<MotionState, string> = {
  idle: "ground", walk: "foot", run: "foot", push: "ground", stride: "ground", coast: "ground", carve: "ground", powerslide: "ground",
  jump: "air", fall: "air", trick: "air", grind: "grind", wall: "wall", manual: "ground", land: "ground",
  crash: "crash", getup: "crash", spray: "foot", celebrate: "ground", interact: "foot",
  bike_ride: "bike", bike_pedal: "bike", bike_wheelie: "bike", bike_brake: "bike", bike_bunnyhop: "bikeAir", bike_air: "bikeAir", bike_land: "bike",
  npc: "npc",
};
const CADENCE_STATES: ReadonlySet<MotionState> = new Set(["push", "stride", "run", "walk", "bike_pedal"]);

const defOf = new Map<string, ClipDef>(CLIP_DEFS.map((d) => [d.id, d]));

// ───────────────────────────── controller ─────────────────────────────

export type ControllerOptions = {
  characterId?: string;
  /** Parsed skeleton-spec.json (secondary chain templates); built-in ZENO data used otherwise. */
  skeletonSpec?: SpecLike;
  /** Disable foot contact solving (e.g. when Rigging lead's footPlanting.ts runs downstream). */
  contactSolve?: boolean;
};

/** sim.flip fraction by which the board flip visual completes (short-hop readability). */
export const FLIP_READ_WINDOW = 0.34;

export class MotionFluidityController {
  readonly stack = new BlendStack();
  private lib: Map<string, BakedClip>;
  state: MotionState = "idle";
  clip = "idle";
  private chainFrom: MotionState | null = null;
  private forcedState: MotionState | null = null;
  private time = 0;

  // event / landing bookkeeping
  private prevMode: SimMode = "ground";
  private lastAirVy = 0;
  private landTimer = 0;
  private impact = 0;
  private crashLatch = false;
  private prevSpeed = 0;
  private prevVy = 0;
  private prevTopTime = 0;
  private prevTopClip = "idle";
  private hyst = { tuck: false, carve: false, balance: 0 as -1 | 0 | 1 };

  // procedural springs
  /** Contact-IK correction filters: hipY, thighL.x, thighR.x, shinL, shinR (ω=CONTACT_SPRING_OMEGA, ζ=1). */
  readonly contactSprings = [0, 1, 2, 3, 4].map(() => new Spring(CONTACT_SPRING_OMEGA, 1));
  private contactPrimed = false;
  readonly springs = {
    lean: new Spring(8, 1), bank: new Spring(9, 0.9), comp: new Spring(16, 0.5), prep: new Spring(14, 1),
    preload: new Spring(18, 1), bal: new Spring(6, 0.8), balW: new Spring(10, 1), wall: new Spring(9, 1),
    look: new Spring(10, 1), boardLag: new Spring(7, 0.55), drift: new Spring(8, 1), accel: new Spring(12, 1),
    bikeLean: new Spring(6, 0.95), bar: new Spring(9, 0.6), suspF: new Spring(18, 0.55), suspR: new Spring(18, 0.55),
  };
  private balPhase = 0;
  private synthT = 0;
  private out: number[] = new Array(CHANNEL_COUNT).fill(0);
  private secondary: SecondaryMotion | null;
  private contactSolve: boolean;

  constructor(opts: ControllerOptions = {}) {
    this.lib = clipLibrary();
    this.stack.reset(this.lib.get("idle")!, 0);
    this.secondarySpec = opts.skeletonSpec;
    this.characterId = opts.characterId ? opts.characterId.toLowerCase() : null;
    this.secondary = this.characterId ? new SecondaryMotion(this.characterId, opts.skeletonSpec ?? {}) : null;
    this.contactSolve = opts.contactSolve ?? true;
  }

  /**
   * Character swap (WebDemo 1-4 / C): re-key ONLY the secondary-motion chains (coat/poncho/cape/skirt/hair/locs)
   * to the incoming rider. Blend stack, clip clock, springs, state and last pose are preserved, so the swap
   * frame continues the exact live pose (no reset to idle / rest pose, no T-pose flash).
   */
  setCharacter(characterId: string | null, spec?: SpecLike) {
    if (spec) this.secondarySpec = spec;
    this.characterId = characterId ? characterId.toLowerCase() : null;
    this.secondary = this.characterId ? new SecondaryMotion(this.characterId, this.secondarySpec ?? {}) : null;
  }
  /** Rider id the secondary chains are keyed to (null = no secondary chains). */
  characterId: string | null = null;
  private secondarySpec: SpecLike | undefined;

  /** C++ AnimationController::SetState parity — force a state (null releases to sim-driven selection). */
  setState(state: MotionState | null) { this.forcedState = state; }
  /** C++ AnimationController::GetState parity. */
  getState(): MotionState { return this.state; }

  /** Build MotionInput from a WebDemo `Sim` (sim.ts) + boot.ts `lean`. Extra fields optional. */
  static fromSim(sim: {
    mode: SimMode; speed: number; vy: number; y: number; manual: boolean; pushing: boolean; gear: string; stance: "regular" | "switch";
    pending: string; flip: number; trickName: string; trickFlash: number; fx: string; wallSide: number; slip: number; boosting: boolean;
  }, lean: number, dt: number, extra: Partial<MotionInput> = {}): MotionInput {
    return {
      dt, mode: sim.mode, speed: sim.speed, vy: sim.vy, y: sim.y, lean, yawRate: lean * 3.2, manual: sim.manual, pushing: sim.pushing,
      gear: (sim.gear as GearKind) ?? "board", stance: sim.stance, pending: sim.pending, flip: sim.flip, trickName: sim.trickName,
      trickFlash: sim.trickFlash, fx: sim.fx, wallSide: sim.wallSide, slip: sim.slip, boosting: sim.boosting, ...extra,
    };
  }

  // ── state selection ──

  private isBike(inp: MotionInput) { return BIKE_GEAR.includes(inp.gear); }

  private desiredState(inp: MotionInput, finishedOneShot: MotionState | null): MotionState {
    if (this.forcedState) return this.forcedState;
    const crashCond = (inp.trickName === "BAIL" && inp.trickFlash > 0.05) || inp.fx === "bail";
    if (crashCond && !this.crashLatch) { this.crashLatch = true; return "crash"; }
    if (!crashCond) this.crashLatch = false;
    if ((this.state === "crash" || this.state === "getup") && finishedOneShot !== this.state && crashCond) return this.state;
    const maxS = inp.maxSpeed ?? DEFAULT_MAX_SPEED;
    const lean = inp.lean ?? clamp((inp.yawRate ?? 0) / 3.2, -1, 1);
    if (this.isBike(inp)) {
      if (this.landTimer > 0 && inp.mode === "ground" && finishedOneShot !== "bike_land") return "bike_land";
      if (inp.mode === "air") return inp.fx === "jump" || (this.prevMode !== "air" && inp.vy > 0.8) ? "bike_bunnyhop" : this.state === "bike_bunnyhop" ? "bike_bunnyhop" : "bike_air";
      if (inp.wheelie) return "bike_wheelie";
      if (inp.braking) return "bike_brake";
      if (inp.pedaling ?? (inp.pushing && inp.speed < 12)) return "bike_pedal";
      return "bike_ride";
    }
    if (this.landTimer > 0 && inp.mode === "ground" && !inp.manual && finishedOneShot !== "land") return "land";
    if (inp.mode === "grind") return "grind";
    if (inp.mode === "wall") return "wall";
    if (inp.mode === "air") {
      if (inp.pending || (inp.flip > 0 && inp.flip < 1)) return "trick";
      if (inp.vy > 0.8) return "jump";
      return "fall";
    }
    if (inp.manual) return "manual";
    if ((inp.groundTrickTimer ?? 0) > 0.05 && inp.speed > 1.5) return "trick";
    if (inp.onFoot) return inp.onFoot;
    if (inp.action && inp.speed < 1 && finishedOneShot !== inp.action) return inp.action;
    if (inp.braking || ((inp.slip ?? 0) > 0.46 && inp.speed > 6.0)) return "powerslide";
    const carveOn = this.hyst.carve ? Math.abs(lean) > 0.28 : Math.abs(lean) > 0.38;
    this.hyst.carve = carveOn && inp.speed > 3.2;
    if (this.hyst.carve) return "carve";
    if (inp.boosting && inp.speed > 5) return "coast";
    if (inp.gear === "blades" && inp.pushing && inp.speed > 0.5) return "stride";
    if (inp.pushing) return "push";
    if (inp.speed > 0.8) return "coast";
    void maxS;
    return "idle";
  }

  private clipFor(state: MotionState, inp: MotionInput): string {
    const maxS = inp.maxSpeed ?? DEFAULT_MAX_SPEED;
    const lean = inp.lean ?? clamp((inp.yawRate ?? 0) / 3.2, -1, 1);
    switch (state) {
      case "coast": {
        const frac = inp.speed / maxS;
        this.hyst.tuck = !!inp.boosting || (this.hyst.tuck ? frac > 0.7 : frac > 0.8);
        return this.hyst.tuck ? "coast_tuck" : "coast";
      }
      case "carve": return lean >= 0 ? "turn_left" : "turn_right";
      case "trick": return trickClipFor(inp.pending || inp.groundTrickName || this.lastPending);
      case "grind": {
        const b = this.balanceValue(inp);
        const enter = 0.6, exit = 0.4;
        if (this.hyst.balance === 0) this.hyst.balance = b > enter ? 1 : b < -enter ? -1 : 0;
        else if (Math.abs(b) < exit || Math.sign(b) !== this.hyst.balance) this.hyst.balance = 0;
        if (this.hyst.balance > 0) return "grind_balance_L";
        if (this.hyst.balance < 0) return "grind_balance_R";
        return `grind_${inp.grindVariant ?? "5050"}`;
      }
      case "wall": return inp.wallSide > 0 ? "wall_right" : "wall_left";
      case "manual": return inp.manualVariant === "nose" || (inp.manualVariant === undefined && inp.stance === "switch") ? "manual_nose" : "manual_tail";
      case "land": return this.impact > HEAVY_IMPACT ? "land_heavy" : "land_soft";
      case "crash": return "crash_tumble";
      case "getup": return "crash_getup";
      case "spray": return "spray";
      case "npc": return "npc_idle";
      default: return state; // idle, walk, run, push, stride, powerslide, jump, fall, celebrate, interact, bike_*
    }
  }
  private lastPending = "";

  private balanceValue(inp: MotionInput): number {
    if (inp.balance !== undefined && Number.isFinite(inp.balance)) return clamp(inp.balance, -1, 1);
    // synthetic balance wander until Full Code exposes ManualSystem/GrindPhysics balance
    const lean = inp.lean ?? clamp((inp.yawRate ?? 0) / 3.2, -1, 1);
    return clamp(0.32 * Math.sin(0.9 * this.synthT) + 0.14 * Math.sin(2.3 * this.synthT + 1.1) + 0.3 * lean, -1, 1);
  }

  // ── transitions ──

  private go(to: MotionState, clipId: string, forced: boolean): boolean {
    const from = this.state;
    const top = this.stack.top;
    const normT = top.clip ? (top.clip.loop ? 0 : Math.min(1, top.time / top.clip.duration)) : 1;
    const rule = getTransition(from, to);
    if (rule.via && from === "crash") return false; // tumble plays out, auto-advances to getup
    if (!canTransition(from, to, normT, forced)) return false;
    if (from !== to && to === "grind") clipId = grindEntryClip(from);
    const clip = this.lib.get(clipId);
    if (!clip) return false;
    let start = 0;
    if (rule.allowed && rule.sync === "phase") start = phaseSyncedStart(top, clip);
    else if (rule.allowed && rule.sync === "poseMatch") start = poseMatchedStart(this.stack.pose, clip);
    const dur = rule.allowed ? rule.duration : 0.2;
    const up = rule.allowed ? rule.upperDuration : 0.2;
    const curve: CurveName = rule.allowed ? rule.curve : "smootherstep";
    const upCurve: CurveName = rule.allowed && rule.locked ? "criticalSpring" : curve;
    this.stack.transition(clip, start, dur, curve, rule.allowed && rule.sync === "inertial", up, upCurve);
    this.chainFrom = null;
    this.state = to;
    this.clip = clipId;
    return true;
  }

  // ── main update ──

  update(inp: MotionInput): MotionFrame {
    const dt = clamp(Number.isFinite(inp.dt) ? inp.dt : 0, 0, 0.1);
    this.time += dt;
    this.synthT += dt;
    const events: string[] = [];
    const speed = Number.isFinite(inp.speed) ? Math.max(0, inp.speed) : 0;
    const vy = Number.isFinite(inp.vy) ? inp.vy : 0;
    const maxS = inp.maxSpeed ?? DEFAULT_MAX_SPEED;
    const yawRate = clamp(Number.isFinite(inp.yawRate ?? NaN) ? (inp.yawRate as number) : (inp.lean ?? 0) * 3.2, -20, 20);
    if (inp.pending) this.lastPending = inp.pending;

    // landing detection (sim zeroes vy on touchdown, so track last airborne vy)
    if (inp.mode === "air") this.lastAirVy = vy;
    const landed = (this.prevMode === "air" && inp.mode === "ground") || inp.fx === "land";
    if (landed && inp.fx !== "bail") {
      this.impact = clamp(Math.abs(Math.min(0, this.lastAirVy)) / IMPACT_REF_VY, 0, 1.6);
      const heavy = this.impact > HEAVY_IMPACT;
      this.landTimer = this.isBike(inp) ? 0.4 : heavy ? 0.55 : 0.32;
      this.springs.comp.impulse(7 * this.impact);
      this.springs.suspF.impulse(1.6 * this.impact); this.springs.suspR.impulse(1.9 * this.impact);
      events.push(heavy ? "land_impact_heavy" : "land_impact");
      if (!inp.pending) this.lastPending = "";
    }
    if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - dt);

    // one-shot completion / auto-advance
    const top = this.stack.top;
    let finished: MotionState | null = null;
    if (top.clip && !top.clip.loop && top.time >= top.clip.duration - 1e-6) {
      const def = defOf.get(top.clip.id);
      if (def?.next) {
        const nextDef = defOf.get(def.next)!;
        const nextClip = nextDef.state === "grind" ? this.clipFor("grind", inp) : def.next;
        const fromState = this.state;
        if (this.go(nextDef.state, nextClip, true)) this.chainFrom = fromState;
      } else finished = this.state;
    }

    // state selection & transition
    const want = this.desiredState(inp, finished);
    const satisfied = want === this.state || (this.chainFrom !== null && want === this.chainFrom);
    if (!satisfied) {
      const forced = PHYS_GROUP[want] !== PHYS_GROUP[this.state] || want === "crash" || want === "land" || want === "bike_land";
      this.go(want, this.clipFor(want, inp), forced);
    } else if (this.chainFrom === null) {
      const variant = this.clipFor(this.state, inp);
      if (variant !== this.clip && this.state !== "grind" || (this.state === "grind" && variant !== this.clip && this.clip !== "grind_snap")) {
        this.go(this.state, variant, false);
      }
    }

    // cadence (speed-scaled stride / push / pedal)
    const rate = CADENCE_STATES.has(this.state) ? clamp(0.68 + 0.92 * (speed / maxS), 0.68, 1.55) : 1;
    this.stack.top.rate = rate;
    this.stack.advance(dt);

    // events of the top clip
    const nt = this.stack.top;
    if (nt.clip) {
      const def = defOf.get(nt.clip.id);
      if (nt.clip.id !== this.prevTopClip) { events.push(`enter:${nt.clip.id}`); this.prevTopTime = nt.time - dt * nt.rate - 1e-9; }
      if (def) {
        const d = nt.clip.duration;
        const a = this.prevTopTime, b = nt.time;
        for (const e of def.events) {
          if (nt.clip.loop) {
            const ka = Math.floor((a - e.t) / d), kb = Math.floor((b - e.t) / d);
            if (kb > ka) events.push(e.name);
          } else if (e.t > a && e.t <= b) events.push(e.name);
        }
      }
      this.prevTopTime = nt.time;
      this.prevTopClip = nt.clip.id;
    }

    // ── procedural layers ──
    const o = this.out;
    for (let c = 0; c < CHANNEL_COUNT; c++) o[c] = this.stack.pose[c];
    const S = this.springs;
    const st = this.state;
    const ground = PHYS_GROUP[st] === "ground";
    const air = PHYS_GROUP[st] === "air" || st === "bike_air" || st === "bike_bunnyhop";
    const bike = this.isBike(inp) && PHYS_GROUP[st] !== "crash";

    // 1. velocity-driven forward lean (speed + filtered acceleration)
    const accel = S.accel.step(dt > 0 ? (speed - this.prevSpeed) / dt : 0, dt);
    const leanTarget = ground || st === "grind" ? clamp(0.1 * (speed / maxS) + 0.015 * accel, -0.15, 0.25) * (st === "grind" ? 0.5 : 1) : 0;
    const L = S.lean.step(leanTarget, dt);
    o[I["chest.x"]] += L; o[I["hip.x"]] += 0.3 * L; o[I["head.x"]] -= 0.6 * L;

    // 2. centripetal banking (into the turn) + low centre-of-gravity carve
    const centripetal = Math.atan2(speed * yawRate, 9.81);
    const modeGain = bike ? 0 : st === "wall" || PHYS_GROUP[st] === "crash" ? 0 : air ? 0.25 : st === "grind" ? 0.15 : st === "manual" ? 0.6 : ground || PHYS_GROUP[st] === "foot" ? 1 : 0;
    const bank = S.bank.step(clamp(BANK_GAIN * centripetal, -MAX_BANK, MAX_BANK) * modeGain, dt);
    const ab = Math.abs(bank) / MAX_BANK;
    o[I["hip.z"]] += BANK_SIGN * bank;
    o[I["chest.z"]] -= BANK_SIGN * bank * 0.25;
    o[I["head.z"]] -= BANK_SIGN * bank * 0.1;
    o[I["board.z"]] += BANK_SIGN * bank * 0.3;
    if (ground && st !== "powerslide") {
      o[I["hipY"]] -= 0.065 * ab;
      o[I["shinL"]] += 0.25 * ab; o[I["shinR"]] += 0.25 * ab;
      o[I["thighL.x"]] -= 0.12 * ab; o[I["thighR.x"]] -= 0.12 * ab;
    }

    // 3. spring-damped landing knee compression (impulse scaled by impact vy)
    const comp = clamp(S.comp.step(0, dt), -0.3, 0.8);
    if (!bike) {
      o[I["hipY"]] -= 0.16 * comp;
      o[I["shinL"]] += 0.8 * comp; o[I["shinR"]] += 0.8 * comp;
      o[I["thighL.x"]] -= 0.4 * comp; o[I["thighR.x"]] -= 0.4 * comp;
      o[I["chest.x"]] += 0.3 * comp; o[I["head.x"]] -= 0.15 * comp;
      o[I["armL.z"]] -= 0.25 * comp; o[I["armR.z"]] += 0.25 * comp;
      o[I["board.x"]] += 0.08 * comp;
    } else {
      o[I["hipY"]] -= 0.1 * comp; o[I["chest.x"]] += 0.25 * comp;
      o[I["foreL.x"]] -= 0.4 * comp; o[I["foreR.x"]] -= 0.4 * comp;
    }

    // 4. landing prep (legs extend / arms lower as the ground approaches)
    let prepTarget = 0;
    if (air && vy < -1 && inp.y !== undefined && Number.isFinite(inp.y)) prepTarget = clamp(1 - Math.max(0, inp.y) / (-vy) / 0.3, 0, 1);
    const prep = S.prep.step(prepTarget, dt);
    if (st === "fall" || st === "bike_air") {
      o[I["shinL"]] -= 0.3 * prep; o[I["shinR"]] -= 0.3 * prep;
      o[I["thighL.x"]] += 0.15 * prep; o[I["thighR.x"]] += 0.15 * prep;
      o[I["armL.x"]] += 0.4 * prep; o[I["armR.x"]] += 0.4 * prep;
      o[I["board.x"]] -= o[I["board.x"]] * 0.6 * prep;
    }

    // 5. crouch-to-pop preload (jump / bunny-hop button hold)
    const pre = S.preload.step((ground || PHYS_GROUP[st] === "bike") ? clamp(inp.preload ?? 0, 0, 1) : 0, dt);
    o[I["hipY"]] -= 0.12 * pre;
    o[I["shinL"]] += 0.6 * pre; o[I["shinR"]] += 0.6 * pre;
    o[I["thighL.x"]] -= 0.3 * pre; o[I["thighR.x"]] -= 0.3 * pre;
    o[I["chest.x"]] += 0.25 * pre;
    o[I["armL.x"]] += 0.35 * pre; o[I["armR.x"]] += 0.35 * pre;

    // 6. rail / manual / wheelie balance sway (meter-driven, phase-continuous)
    const balActive = st === "grind" || st === "manual" || st === "bike_wheelie";
    const bs = S.bal.step(balActive ? this.balanceValue(inp) : 0, dt);
    const balW = clamp(S.balW.step(balActive ? 1 : 0, dt), 0, 1);
    this.balPhase = (this.balPhase + 2 * Math.PI * (1.4 + 2.6 * Math.abs(bs)) * dt) % (2 * Math.PI);
    const amp = 0.035 + 0.11 * bs * bs;
    const sway = (0.28 * bs + Math.sin(this.balPhase) * amp) * balW;
    if (st === "grind" || (!balActive && this.clip.startsWith("grind"))) {
      o[I["hip.z"]] += sway; o[I["chest.z"]] -= 1.2 * sway; o[I["head.z"]] -= 0.4 * sway;
      o[I["armL.z"]] -= 0.35 * Math.abs(bs) * balW + 0.2 * sway; o[I["armR.z"]] += 0.35 * Math.abs(bs) * balW - 0.2 * sway;
      const knee = Math.sin(this.balPhase + 1) * amp * 2 * balW; // dynamic knee flex
      o[I["shinL"]] += knee; o[I["shinR"]] -= knee;
    } else if (balActive) {
      o[I["hip.x"]] += 0.5 * sway; o[I["chest.x"]] -= 0.6 * sway;
      if (st === "manual") o[I["board.x"]] += 0.25 * sway;
      else o[I["rootRot.x"]] += 0.3 * sway;
      o[I["armL.z"]] -= 0.2 * Math.abs(bs) * balW; o[I["armR.z"]] += 0.2 * Math.abs(bs) * balW;
    }

    // 7. wall-ride gravity-angle roll (banked lean)
    const wallTarget = st === "wall" ? Math.sign(inp.wallSide || 1) * clamp(0.18 + 0.015 * speed, 0.18, 0.5) : 0;
    const wr = S.wall.step(wallTarget, dt);
    o[I["rootRot.z"]] += 0.6 * wr; o[I["chest.z"]] -= 0.3 * wr; o[I["board.z"]] += 0.4 * wr;

    // 8. velocity-driven head / torso look-ahead (into turns, toward rails, leading air spins)
    const speedScale = clamp(speed / 4, 0, 1);
    const lookTarget = clamp(LOOK_GAIN * yawRate * (air ? 1 : speedScale) + 0.6 * (inp.lookAheadYaw ?? 0), -0.7, 0.7);
    const look = S.look.step(lookTarget, dt);
    o[I["head.y"]] += look; o[I["chest.y"]] += 0.45 * look;

    // 9. board follow-through (lags heading change, slight overshoot)
    const lag = S.boardLag.step(!bike && inp.gear !== "blades" && st !== "grind" ? -0.05 * yawRate : 0, dt);
    o[I["board.y"]] += lag;

    // 10. powerslide drift physics blend
    const driftT = ground && inp.gear !== "blades" && !bike ? clamp(((inp.slip ?? 0) - 0.3) / 0.4, 0, 1) : 0;
    const drift = S.drift.step(driftT, dt);
    const dsign = yawRate >= 0 ? 1 : -1;
    o[I["board.y"]] += 0.35 * drift * dsign; o[I["hip.x"]] -= 0.1 * drift; o[I["chest.y"]] -= 0.25 * drift * dsign;

    // 11. bike / BMX / motorcycle
    let bikeOut: BikeOutput | null = null;
    if (bike) {
      const leanT = clamp(Math.atan2(speed * yawRate, 9.81), -BIKE_MAX_LEAN, BIKE_MAX_LEAN) * (air ? 0.3 : 1);
      const bl = clamp(S.bikeLean.step(leanT, dt), -BIKE_MAX_LEAN, BIKE_MAX_LEAN);
      o[I["rootRot.z"]] += BANK_SIGN * bl;
      o[I["hip.z"]] += BANK_SIGN * bl * (BIKE_LEAN_FOLLOW - 1);
      o[I["chest.z"]] -= BANK_SIGN * Math.sign(bl) * Math.min(Math.abs(bl), BIKE_COUNTER_TORSO);
      o[I["head.z"]] -= BANK_SIGN * bl * 0.5;
      const bar = S.bar.step(clamp(-0.06 * yawRate, -0.5, 0.5), dt);
      const brake = st === "bike_brake" ? 1 : 0, wheelie = st === "bike_wheelie" ? 1 : 0;
      const sf = S.suspF.step(0.03 * brake + 0.05 * pre, dt), sr = S.suspR.step(0.04 * wheelie + 0.06 * pre, dt);
      bikeOut = { frameLean: BANK_SIGN * bl, suspensionFront: clamp(sf + comp * 0.06, -0.05, 0.12), suspensionRear: clamp(sr + comp * 0.07, -0.05, 0.12), handlebarYaw: bar, pitch: o[I["rootRot.x"]] };
    } else {
      S.bikeLean.step(0, dt); S.bar.step(0, dt); S.suspF.step(0, dt); S.suspR.step(0, dt);
    }

    // ── contacts + limits ──
    let pose = arrayToPose(o, blankPose());
    // Contact IK correction is filtered by a stiff critically-damped spring per leg channel so contact
    // hand-offs / procedural bank+compression never pop the knees or pelvis (correction lag ≈ 1–2 frames).
    const corrTarget = [0, 0, 0, 0, 0];
    if (this.contactSolve && !air && PHYS_GROUP[st] !== "crash") {
      const w = this.contactWeights();
      if (w.surfL || w.surfR) {
        const kb = this.kneeBiasNow();
        const useBias = (kb.L ?? 0) > 1e-4 || (kb.R ?? 0) > 1e-4;
        let solved = solveContacts(pose, w.L, w.R, w.surfL ?? "board", w.surfR ?? "board", useBias ? { kneeMin: kb } : undefined);
        if (useBias) solved = this.enforceKneeBias(solved, kb, w);
        corrTarget[0] = solved.hipY - pose.hipY;
        corrTarget[1] = solved.thighL[0] - pose.thighL[0]; corrTarget[2] = solved.thighR[0] - pose.thighR[0];
        corrTarget[3] = solved.shinL - pose.shinL; corrTarget[4] = solved.shinR - pose.shinR;
      }
    }
    const cs = this.contactSprings;
    const corr = corrTarget.map((t, k) => (this.contactPrimed && dt > 0 ? cs[k].step(t, dt) : (cs[k].reset(t), t)));
    this.contactPrimed = true;
    pose = { ...pose, hipY: pose.hipY + corr[0], thighL: [pose.thighL[0] + corr[1], pose.thighL[1], pose.thighL[2]], thighR: [pose.thighR[0] + corr[2], pose.thighR[1], pose.thighR[2]], shinL: pose.shinL + corr[3], shinR: pose.shinR + corr[4] };
    const flat = poseFlat(pose);
    for (let c = 0; c < CHANNEL_COUNT; c++) {
      const lim = JOINT_LIMITS[CHANNELS[c]];
      flat[c] = Number.isFinite(flat[c]) ? clamp(flat[c], lim[0], lim[1]) : 0;
    }
    pose = arrayToPose(flat, pose);

    // ── board flip spin (post-clamp additive) ──
    const boardSpin: Tri = [0, 0, 0];
    const topDef = nt.clip ? defOf.get(nt.clip.id) : undefined;
    const flipDef = topDef?.boardFlip ?? (st === "fall" && this.lastPending ? defOf.get(trickClipFor(this.lastPending))?.boardFlip ?? null : null);
    if (flipDef) {
      let p = inp.flip > 0 && inp.flip < 1 ? inp.flip : -1;
      if (p < 0 && topDef?.boardFlip && nt.time < flipDef.end) p = nt.time / flipDef.end;
      if (p >= 0 && p < 1) {
        // Fast flick, decelerating into the catch. Normalised over FLIP_READ_WINDOW so the full revolution
        // completes (and reads clearly from the 3rd-person camera) before a short WebDemo hop lands
        // (sim.flip only reaches ~0.3 before touchdown on a normal ollie), then holds.
        const pn = Math.min(1, p / FLIP_READ_WINDOW);
        const e = 1 - (1 - pn) * (1 - pn);
        for (let k = 0; k < 3; k++) boardSpin[k] = flipDef.revs[k] * 2 * Math.PI * e;
      }
    }

    // ── secondary motion ──
    let secondary: Record<string, Tri> = {};
    if (this.secondary) {
      const hipsP = pose.hip[0], chestP = hipsP + pose.chest[0], headP = chestP + pose.head[0];
      secondary = this.secondary.step({
        dt,
        accel: [clamp(speed * yawRate, -60, 60), clamp(dt > 0 ? (vy - this.prevVy) / dt : 0, -60, 60), clamp(accel, -60, 60)],
        anchorPitch: { hips: hipsP, chest: chestP, head: headP },
        anchorRoll: { hips: pose.hip[2] + pose.rootRot[2], chest: pose.hip[2] + pose.chest[2] + pose.rootRot[2], head: pose.hip[2] + pose.chest[2] + pose.head[2] + pose.rootRot[2] },
        airflow: speed,
      });
    }

    this.prevMode = inp.mode;
    this.prevSpeed = speed;
    this.prevVy = vy;

    const expression = st === "crash" ? "Shocked" : st === "celebrate" ? "Happy" : "Neutral";
    return {
      state: st, clip: this.clip, pose, channels: flat, boardSpin,
      blendWeights: { lower: this.stack.weights(0), upper: this.stack.weights(1) },
      events, boardVisible: inp.gear !== "blades" && !BIKE_GEAR.includes(inp.gear),
      shadowVisible: inp.mode === "ground" && st !== "crash",
      expression, impact: this.impact, compression: comp, bank: BANK_SIGN * bank, bike: bikeOut, secondary, playbackRate: rate,
    };
  }

  /** Blend-weighted forward knee-bias (rad) from the active layers' kneeBias envelopes. */
  private kneeBiasNow(): { L?: number; R?: number } {
    const w = this.stack.weights(0);
    let L = 0, R = 0, any = false;
    this.stack.layers.forEach((layer, i) => {
      if (!layer.clip) return;
      const d = defOf.get(layer.clip.id);
      if (!d?.kneeBias) return;
      any = true;
      const t = d.loop ? ((layer.time % d.duration) + d.duration) % d.duration : Math.min(layer.time, d.duration);
      const kb = kneeBiasAt(d, t / d.duration);
      L += w[i] * (kb?.L ?? 0); R += w[i] * (kb?.R ?? 0);
    });
    return any ? { L, R } : {};
  }

  /**
   * Guarantee the knee bias on the FINAL runtime pose: the contact correction is spring-filtered, so at the
   * compression peak the filtered knees can lag the biased target. If a biased leg is still straighter than its
   * bias, flex it and re-plant the pelvis so the feet stay on the deck.
   */
  private enforceKneeBias(solved: Pose, kb: { L?: number; R?: number }, w: { L: number; R: number; surfL: ContactSurface | null; surfR: ContactSurface | null }): Pose {
    let q = solved;
    const biased: Array<"L" | "R"> = [];
    for (const side of ["L", "R"] as const) {
      const min = side === "L" ? kb.L : kb.R;
      const surf = side === "L" ? w.surfL : w.surfR;
      const cw = side === "L" ? w.L : w.R;
      if (!min || min <= 1e-4 || !surf || cw < 0.5) continue;
      const shin = side === "L" ? q.shinL : q.shinR;
      const max = min + KNEE_BIAS_FLEX_RANGE;
      if (shin >= min - 1e-6 && shin <= max + 1e-6) continue;
      q = withKneeFlex(q, side, shin < min ? min - shin : max - shin);
      biased.push(side);
    }
    if (!biased.length) return solved;
    for (let pass = 0; pass < 4; pass++) {
      let g = 0;
      for (const side of biased) g += soleGap(q, side, (side === "L" ? w.surfL : w.surfR)!);
      g /= biased.length;
      if (Math.abs(g) < 1e-5) break;
      q = { ...q, hipY: Math.min(1.05, Math.max(0.2, q.hipY - g)) };
    }
    for (const side of ["L", "R"] as const) {
      if (biased.includes(side)) continue;
      const surf = side === "L" ? w.surfL : w.surfR;
      const cw = side === "L" ? w.L : w.R;
      if (!surf || cw <= 1e-4) continue;
      const fixed = solveContacts(q, side === "L" ? 1 : 0, side === "R" ? 1 : 0, surf, surf);
      q = side === "L" ? { ...q, shinL: fixed.shinL, thighL: [fixed.thighL[0], q.thighL[1], q.thighL[2]] } : { ...q, shinR: fixed.shinR, thighR: [fixed.thighR[0], q.thighR[1], q.thighR[2]] };
    }
    return q;
  }

  /** Blend-weighted IK contact weights over all active layers (group 0 weights). */
  private contactWeights(): { L: number; R: number; surfL: ContactSurface | null; surfR: ContactSurface | null } {
    const w = this.stack.weights(0);
    let L = 0, R = 0;
    const topDef = this.stack.top.clip ? defOf.get(this.stack.top.clip.id) : undefined;
    const surfL = topDef ? footSurface(topDef, "L") : null, surfR = topDef ? footSurface(topDef, "R") : null;
    this.stack.layers.forEach((layer, i) => {
      if (!layer.clip) return;
      const d = defOf.get(layer.clip.id);
      if (!d) return;
      const t = d.loop ? ((layer.time % d.duration) + d.duration) % d.duration : Math.min(layer.time, d.duration);
      const tg = (s: ContactSurface | null) => (s === "board" ? (["board", "rail", "wall"] as const) : (["ground"] as const));
      if (surfL && footSurface(d, "L") === surfL) L += w[i] * contactWeight(d, "L", t, tg(surfL));
      if (surfR && footSurface(d, "R") === surfR) R += w[i] * contactWeight(d, "R", t, tg(surfR));
    });
    return { L: clamp(L, 0, 1), R: clamp(R, 0, 1), surfL, surfR };
  }
}

function poseFlat(p: Pose): number[] {
  const a: number[] = [p.hipY];
  for (const k of ["hip", "chest", "head", "armL", "armR", "foreL", "foreR", "thighL", "thighR"] as const) a.push(p[k][0], p[k][1], p[k][2]);
  a.push(p.shinL, p.shinR, p.board[0], p.board[1], p.board[2], p.boardY, p.rootRot[0], p.rootRot[1], p.rootRot[2], p.boardOff[0], p.boardOff[1], p.boardOff[2]);
  return a;
}

// ───────────────────────────── rider.ts integration ─────────────────────────────

type Rot = { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown };
type Obj = { rotation: Rot; position: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown }; visible: boolean };
/** Structural subset of rider.ts `RiderRig` (no three.js import needed). */
export type RigLike = {
  root: Obj; hips: Obj; chest: Obj; head: Obj; armL: Obj; armR: Obj; forearmL: Obj; forearmR: Obj;
  thighL: Obj; thighR: Obj; shinL: Obj; shinR: Obj; shoeL: Obj; shoeR: Obj; board: Obj;
  wheels?: Array<{ rotation: { x: number } }>;
};

/**
 * Apply a MotionFrame to a rider.ts rig. Replaces the body of `poseRider()` after
 * `pickClip` (do NOT also add rider.ts's `lean * 0.42` bank — banking is in the frame).
 * Root yaw stays owned by boot.ts (`rotation.y = sim.yaw + PI`).
 */
export function applyToRig(rig: RigLike, f: MotionFrame, wheelSpin = 0) {
  const p = f.pose;
  rig.hips.position.y = p.hipY;
  rig.hips.rotation.set(p.hip[0], p.hip[1], p.hip[2]);
  rig.chest.rotation.set(p.chest[0], p.chest[1], p.chest[2]);
  rig.head.rotation.set(p.head[0], p.head[1], p.head[2]);
  rig.armL.rotation.set(p.armL[0], p.armL[1], p.armL[2]);
  rig.armR.rotation.set(p.armR[0], p.armR[1], p.armR[2]);
  rig.forearmL.rotation.set(p.foreL[0], p.foreL[1], p.foreL[2]);
  rig.forearmR.rotation.set(p.foreR[0], p.foreR[1], p.foreR[2]);
  rig.thighL.rotation.set(p.thighL[0], p.thighL[1], p.thighL[2]);
  rig.thighR.rotation.set(p.thighR[0], p.thighR[1], p.thighR[2]);
  rig.shinL.rotation.set(p.shinL, 0, 0);
  rig.shinR.rotation.set(p.shinR, 0, 0);
  rig.shoeL.rotation.set(-(p.thighL[0] + p.shinL), 0, -p.thighL[2] * 0.6); // rider.ts plant()
  rig.shoeR.rotation.set(-(p.thighR[0] + p.shinR), 0, -p.thighR[2] * 0.6);
  rig.board.visible = f.boardVisible;
  rig.board.position.set(p.boardOff[0], p.boardY + p.boardOff[1], 0.06 + p.boardOff[2]);
  rig.board.rotation.set(p.board[0] + f.boardSpin[0], p.board[1] + f.boardSpin[1], p.board[2] + f.boardSpin[2]);
  rig.root.rotation.x = p.rootRot[0];
  rig.root.rotation.z = p.rootRot[2];
  if (rig.wheels) for (const w of rig.wheels) w.rotation.x += wheelSpin;
}

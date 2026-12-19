/**
 * CyberSkate — Transition Blend Curves & State Machine (Motion & Animation Fluidity Lead, Pod 4)
 *
 * - Normalized easing curves c(x): [0,1] → [0,1], c(0)=0, c(1)=1, monotonic.
 * - Full MOTION_STATES × MOTION_STATES transition matrix (duration, curve,
 *   priority, interrupt/cancel window, sync rule). Durations are *velocity-safe*:
 *   each is raised until the cross-fade cannot exceed its angular-velocity budget
 *   for the worst-case source phase (no snapping / spikes).
 * - BlendStack: N-layer cross-fade whose weights always sum to exactly 1, with
 *   phase-sync and pose-matching entry. Mirrors rider.ts fromPose/blend logic
 *   but supports interrupting an in-flight blend without freezing motion.
 */
import {
  CHANNEL_COUNT, CHANNELS, POSITIONAL_CHANNELS, MOTION_STATES, CLIP_DEFS,
  clipLibrary, sampleClip,
  type MotionState, type BakedClip,
} from "./animation-clips.ts";

// ───────────────────────────── curves ─────────────────────────────

/**
 * Cubic / quintic / spring easing ONLY (VISION_AND_SPECS §4B.3). There is deliberately
 * no constant-slope ramp: every curve here has zero or bounded start slope and
 * non-zero curvature, asserted by qa/qa-motion.mjs.
 */
export const CURVE_NAMES = ["smoothstep", "smootherstep", "sCurve", "cubicHermite", "easeOutExpo", "criticalSpring"] as const;
export type CurveName = (typeof CURVE_NAMES)[number];

const EXPO_K = 4;            // gentle ease-out-expo (start slope ≈ 2.96, no spike)
const SPRING_W = 6;          // critically damped ω over the normalized blend window
const SPRING_NORM = 1 - (1 + SPRING_W) * Math.exp(-SPRING_W);
/** cubicHermite tangents (fast-in, settle-out) for landing compressions. */
const HERMITE_M0 = 1.6, HERMITE_M1 = 0;

export function evaluateCurve(name: CurveName, x: number): number {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  switch (name) {
    case "smoothstep": return t * t * (3 - 2 * t);
    case "smootherstep": return t * t * t * (t * (t * 6 - 15) + 10);
    case "sCurve": return 0.5 - 0.5 * Math.cos(Math.PI * t);
    case "cubicHermite": {
      const t2 = t * t, t3 = t2 * t;
      return (t3 - 2 * t2 + t) * HERMITE_M0 + (-2 * t3 + 3 * t2) + (t3 - t2) * HERMITE_M1;
    }
    case "easeOutExpo": return t >= 1 ? 1 : (1 - Math.pow(2, -EXPO_K * t)) / (1 - Math.pow(2, -EXPO_K));
    case "criticalSpring": return t >= 1 ? 1 : (1 - (1 + SPRING_W * t) * Math.exp(-SPRING_W * t)) / SPRING_NORM;
  }
}

/** Max |dc/dx| over [0,1] (numerically, cached) — used for velocity-safe durations. */
const slopeCache = new Map<CurveName, number>();
export function curveMaxSlope(name: CurveName): number {
  let s = slopeCache.get(name);
  if (s === undefined) {
    s = 0;
    const N = 2000;
    for (let i = 0; i < N; i++) {
      const d = (evaluateCurve(name, (i + 1) / N) - evaluateCurve(name, i / N)) * N;
      if (d > s) s = d;
    }
    slopeCache.set(name, s);
  }
  return s;
}

// ───────────────────────────── state machine data ─────────────────────────────

export type SyncRule = "phase" | "poseMatch" | "inertial" | "none";
export type VelocityClass = "snap" | "impact" | "responsive" | "fluid";

/** Angular velocity budgets (rad/s) and positional (m/s) budgets for the blend term. */
export const VELOCITY_BUDGET: Record<VelocityClass, { angular: number; positional: number }> = {
  /** Locked 0.06 s rail snap-on / ollie pop (Game Director §4 Pod 4 + §4B) — lower body + board. */
  snap: { angular: 60, positional: 9 },
  impact: { angular: 45, positional: 6 },
  responsive: { angular: 30, positional: 4 },
  fluid: { angular: 18, positional: 3.2 },
};

/** Upper-body channel mask (chest, head, arms). Everything else is lower body + board + root. */
export const UPPER_BODY_CHANNELS: ReadonlySet<number> = new Set(
  CHANNELS.map((c, i) => [c, i] as const).filter(([c]) => /^(chest|head|armL|armR|foreL|foreR)\./.test(c)).map(([, i]) => i),
);
export const GROUP_OF_CHANNEL: number[] = CHANNELS.map((_, i) => (UPPER_BODY_CHANNELS.has(i) ? 1 : 0)); // 0 lower, 1 upper
/** Upper body settles after a locked snap with an active spring (torso/arm balance sway). */
export const UPPER_SETTLE_MIN = 0.12;

export const PRIORITY: Record<MotionState, number> = {
  crash: 100, getup: 90, land: 70, grind: 60, wall: 60, trick: 50, jump: 45,
  fall: 30, manual: 25, powerslide: 15, push: 10, stride: 10, coast: 10, run: 10, walk: 10,
  spray: 8, celebrate: 8, interact: 8, idle: 5, carve: 12,
  bike_land: 70, bike_bunnyhop: 45, bike_air: 30, bike_wheelie: 25, bike_brake: 15, bike_pedal: 10, bike_ride: 10,
  npc: 0,
};

/** Normalized window of the *source* clip in which equal/lower priority targets may cut in. */
export const CANCEL_WINDOW: Record<MotionState, [number, number]> = {
  crash: [1, 1], getup: [0.7, 1], land: [0.6, 1], grind: [0, 1], wall: [0, 1],
  trick: [0.72, 1], jump: [0.3, 1], fall: [0, 1], manual: [0, 1], powerslide: [0, 1],
  push: [0, 1], stride: [0, 1], coast: [0, 1], run: [0, 1], walk: [0, 1],
  spray: [0, 1], celebrate: [0.5, 1], interact: [0.6, 1], idle: [0, 1], carve: [0, 1],
  bike_land: [0.6, 1], bike_bunnyhop: [0.3, 1], bike_air: [0, 1], bike_wheelie: [0, 1], bike_brake: [0, 1],
  bike_pedal: [0, 1], bike_ride: [0, 1], npc: [0, 1],
};

const GROUND_LOCO: MotionState[] = ["idle", "push", "stride", "coast", "carve", "powerslide"];
const BIKE: MotionState[] = ["bike_ride", "bike_pedal", "bike_wheelie", "bike_brake", "bike_bunnyhop", "bike_air", "bike_land"];
const ON_FOOT: MotionState[] = ["walk", "run", "spray", "interact"];
const AIR: MotionState[] = ["jump", "fall", "trick"];

export type TransitionRule = {
  from: MotionState;
  to: MotionState;
  allowed: boolean;
  /** Authored base duration before velocity-safety (seconds). */
  baseDuration: number;
  /** Final cross-fade duration (seconds) — max(base, velocity-safe minimum), or exactly base when locked. */
  duration: number;
  /** Game-Director-locked duration (0.06 s snaps, 0.08 s landing compression) — never auto-extended. */
  locked: boolean;
  /** Upper-body (chest/head/arms) cross-fade duration; == duration unless locked snap. */
  upperDuration: number;
  curve: CurveName;
  sync: SyncRule;
  velocityClass: VelocityClass;
  priority: number;
  /** "immediate" if target outranks source or a physics mode change forces it. */
  interrupt: "immediate" | "window";
  cancelWindow: [number, number];
  /** Route through another state first (e.g. crash → getup → coast). */
  via: MotionState | null;
  note: string;
};

type Partial3 = Pick<TransitionRule, "allowed" | "baseDuration" | "curve" | "sync" | "velocityClass"> & { via?: MotionState | null; locked?: boolean; note: string };

const NO: Partial3 = { allowed: false, baseDuration: 0, curve: "smootherstep", sync: "none", velocityClass: "fluid", note: "Unreachable" };

/** Authored transition rules (design intent; VISION_AND_SPECS §4 Pod 4 blend timings + §4B). */
function authoredRule(from: MotionState, to: MotionState): Partial3 {
  const cyc = (s: MotionState) => [...GROUND_LOCO, "walk", "run", "manual", "grind", "wall", "fall", "spray", "bike_ride", "bike_pedal", "bike_wheelie", "bike_brake", "bike_air"].includes(s);
  // NPC set is isolated from the player graph.
  if (from === "npc" || to === "npc") {
    return from === to ? { allowed: true, baseDuration: 0.25, curve: "smootherstep", sync: "phase", velocityClass: "fluid", note: "NPC gait change, foot-phase synced" } : { ...NO, note: "NPC clips never blend with player states" };
  }
  if (from === "crash" && to !== "crash" && to !== "getup") {
    return { allowed: true, baseDuration: 0.12, curve: "smootherstep", sync: "none", velocityClass: "fluid", via: "getup", note: "Bail always plays tumble→getup before handing back" };
  }
  if (to === "crash") return { allowed: from !== "crash", baseDuration: 0.1, curve: "criticalSpring", sync: "inertial", velocityClass: "impact", note: "Inertial bail: snapshot + critically damped spring, never snaps" };
  if (to === "getup") return { allowed: from === "crash", baseDuration: 0.12, curve: "smootherstep", sync: "poseMatch", velocityClass: "fluid", note: "crash_tumble end pose == crash_getup start pose" };

  // ── Bike / BMX / motorcycle graph ──
  const fb = BIKE.includes(from), tb = BIKE.includes(to);
  if (fb || tb) {
    if (tb && from === "getup") return { allowed: true, baseDuration: 0.3, curve: "sCurve", sync: "none", velocityClass: "fluid", note: "Remount after bail" };
    if (fb !== tb) return { ...NO, note: "Gear swap (board/blades ↔ bike) is a forced fallback blend, not a graph edge" };
    if (from === to) return to === "bike_bunnyhop" || to === "bike_land" ? { ...NO, note: "One-shot: no self re-entry" } : { allowed: true, baseDuration: 0.16, curve: "sCurve", sync: "phase", velocityClass: "fluid", note: "Variant switch" };
    if (to === "bike_bunnyhop") {
      const ok = ["bike_ride", "bike_pedal", "bike_brake", "bike_wheelie"].includes(from);
      return { allowed: ok, baseDuration: 0.06, curve: "criticalSpring", sync: "none", velocityClass: "snap", locked: true, note: "Bunny-hop preload: 0.06 s snap into compression" };
    }
    if (to === "bike_land") {
      const ok = from === "bike_air" || from === "bike_bunnyhop";
      return { allowed: ok, baseDuration: 0.08, curve: "cubicHermite", sync: "none", velocityClass: "impact", locked: true, note: "Suspension compression (0.08 s impact)" };
    }
    if (to === "bike_air") {
      const ok = from !== "bike_land";
      return { allowed: ok, baseDuration: 0.18, curve: "sCurve", sync: "none", velocityClass: "fluid", note: "Rolled off a ledge / hop apex" };
    }
    if (to === "bike_wheelie") {
      const ok = ["bike_ride", "bike_pedal", "bike_land"].includes(from);
      return { allowed: ok, baseDuration: 0.2, curve: "sCurve", sync: "poseMatch", velocityClass: "fluid", note: "Weight shift back into wheelie" };
    }
    const ok = from !== "bike_air" && from !== "bike_bunnyhop";
    return { allowed: ok, baseDuration: from === "bike_land" ? 0.16 : 0.16, curve: "smootherstep", sync: cyc(from) && cyc(to) ? "phase" : "none", velocityClass: "fluid", note: "Bike ride/pedal/brake cross-fade" };
  }

  if (from === to) {
    // Variant switches inside a state (grind 5050→boardslide, coast→tuck, wall L↔R, carve L↔R, manual tail↔nose)
    if (to === "trick" || to === "land" || to === "jump" || to === "celebrate" || to === "interact") return { ...NO, note: "One-shot: no self re-entry" };
    return { allowed: true, baseDuration: to === "carve" ? 0.14 : 0.16, curve: "sCurve", sync: cyc(to) ? "phase" : "none", velocityClass: "fluid", note: "Variant switch within state" };
  }
  if (to === "land") {
    const ok = AIR.includes(from) || from === "grind" || from === "wall";
    return ok ? { allowed: true, baseDuration: 0.08, curve: "cubicHermite", sync: "none", velocityClass: "impact", locked: true, note: "Touchdown: 0.08 s impact compression (spring-damped knees in controller)" }
      : { ...NO, note: "Land only follows airborne/rail/wall exit" };
  }
  if (to === "trick") {
    const ok = from === "jump" || from === "fall";
    return { allowed: ok, baseDuration: 0.07, curve: "easeOutExpo", sync: "none", velocityClass: "snap", locked: true, note: ok ? "Trick input must read instantly: 0.07 s snap into the flip (0.06-0.08 s band)" : "Tricks only start airborne" };
  }
  if (to === "jump") {
    const ok = [...GROUND_LOCO, "manual", "land", "grind", "wall"].includes(from);
    return ok ? { allowed: true, baseDuration: 0.06, curve: "criticalSpring", sync: "none", velocityClass: "snap", locked: true, note: "Ollie: 0.06 s snap into crouch→pop" }
      : { ...NO, note: "Jump only from board-ground/rail/wall" };
  }
  if (to === "fall") {
    const ok = from !== "getup" && !ON_FOOT.includes(from) && from !== "celebrate";
    const fromAir = from === "jump" || from === "trick";
    return { allowed: ok, baseDuration: fromAir ? 0.2 : 0.18, curve: "sCurve", sync: "none", velocityClass: "fluid", note: fromAir ? "Apex → drift: soft" : "Rolled/ejected into air" };
  }
  if (to === "grind") {
    const ok = [...AIR, ...GROUND_LOCO, "manual", "wall"].includes(from);
    return ok ? { allowed: true, baseDuration: 0.06, curve: "criticalSpring", sync: "inertial", velocityClass: "snap", locked: true, note: "Rail snap-on: 0.06 s critically damped spring (JSRF/BRC)" }
      : { ...NO, note: "Requires board" };
  }
  if (to === "wall") {
    const ok = [...AIR, ...GROUND_LOCO, "manual", "grind"].includes(from);
    return { allowed: ok, baseDuration: 0.12, curve: "criticalSpring", sync: "poseMatch", velocityClass: "responsive", note: ok ? "Wall lock-in: spring settle into banked lean" : "Requires board" };
  }
  if (to === "manual") {
    const ok = [...GROUND_LOCO, "land"].includes(from);
    return { allowed: ok, baseDuration: 0.12, curve: "sCurve", sync: "poseMatch", velocityClass: "responsive", note: ok ? "Weight shift onto tail/nose (snappy 0.12 s, inside the 0.12–0.18 s QA band)" : "Manual only from board-ground" };
  }
  if (from === "trick" || from === "jump" || from === "fall") {
    const ok = GROUND_LOCO.includes(to);
    return { allowed: ok, baseDuration: 0.16, curve: "smootherstep", sync: "none", velocityClass: "responsive", note: ok ? "Fallback touchdown without land clip" : "Not reachable from air" };
  }
  if (GROUND_LOCO.includes(to)) {
    const ok = [...GROUND_LOCO, "land", "manual", "grind", "wall", "getup", "walk", "run", "spray", "celebrate", "interact"].includes(from);
    const band = GROUND_LOCO.includes(from) || from === "manual";
    return { allowed: ok, baseDuration: band ? (to === "carve" || from === "carve" ? 0.14 : 0.16) : 0.2, curve: "smootherstep", sync: cyc(from) && cyc(to) ? "phase" : "none", velocityClass: band ? "responsive" : "fluid", note: "Locomotion cross-fade, foot-phase synced (cruise/turn/manual 0.12–0.18 s band)" };
  }
  if (ON_FOOT.includes(to) || to === "celebrate") {
    const ok = [...ON_FOOT, "idle", "coast", "push", "getup", "celebrate"].includes(from);
    return { allowed: ok, baseDuration: 0.3, curve: "sCurve", sync: cyc(from) && cyc(to) ? "phase" : "none", velocityClass: "fluid", note: ok ? "On-foot / world interaction" : "Must stop riding first" };
  }
  return NO;
}

// ───────────────────────────── velocity-safe durations ─────────────────────────────

function clipsOf(state: MotionState): BakedClip[] {
  const lib = clipLibrary();
  return CLIP_DEFS.filter((c) => c.state === state).map((c) => lib.get(c.id)!);
}

/** Entry clip used when entering a state (grind enters through grind_snap, crash through tumble). */
export function entryClipsOf(state: MotionState, from?: MotionState): BakedClip[] {
  const lib = clipLibrary();
  if (state === "grind") return [lib.get(grindEntryClip(from))!];
  return clipsOf(state);
}

/** Rail entry clip: sliding sideways (powerslide) snaps straight into a boardslide; everything else locks in via grind_snap. */
export function grindEntryClip(from?: MotionState): string {
  return from === "powerslide" ? "grind_boardslide" : "grind_snap";
}

export type PoseDelta = { lowerAngular: number; upperAngular: number; positional: number };

/** Worst-case per-channel |Δ| between any source sample (inside `window`) and any target entry pose. */
export function worstPoseDelta(from: MotionState, to: MotionState, window: [number, number] = [0, 1]): PoseDelta {
  let lo = 0, up = 0, pos = 0;
  const targets = entryClipsOf(to, from).map((c) => c.values[0]);
  for (const src of clipsOf(from)) {
    for (let k = 0; k < src.values.length; k++) {
      const u = src.times[k] / src.duration;
      if (!src.loop && (u < window[0] - 1e-6 || u > window[1] + 1e-6)) continue;
      const v = src.values[k];
      for (const tgt of targets) {
        for (let c = 0; c < CHANNEL_COUNT; c++) {
          const d = Math.abs(v[c] - tgt[c]);
          if (POSITIONAL_CHANNELS.has(CHANNELS[c])) { if (d > pos) pos = d; }
          else if (UPPER_BODY_CHANNELS.has(c)) { if (d > up) up = d; }
          else if (d > lo) lo = d;
        }
      }
    }
  }
  return { lowerAngular: lo, upperAngular: up, positional: pos };
}

/** Source window actually reachable for an edge (via-routed: via end; outranked: whole clip; else cancel window). */
export function reachableWindow(from: MotionState, to: MotionState, via: MotionState | null): { src: MotionState; window: [number, number] } {
  const src = via ?? from;
  if (via) return { src, window: [1, 1] };
  if (PRIORITY[to] > PRIORITY[src]) return { src, window: [0, 1] };
  return { src, window: CANCEL_WINDOW[src] };
}

const ceil2 = (x: number) => Math.ceil(x * 100 - 1e-6) / 100;

function buildMatrix(): TransitionRule[] {
  const rules: TransitionRule[] = [];
  for (const from of MOTION_STATES) {
    for (const to of MOTION_STATES) {
      const a = authoredRule(from, to);
      let duration = a.baseDuration, upperDuration = a.baseDuration;
      if (a.allowed) {
        const budget = VELOCITY_BUDGET[a.velocityClass];
        const { src, window } = reachableWindow(from, to, a.via ?? null);
        const d = worstPoseDelta(src, to, window);
        const slope = curveMaxSlope(a.curve);
        const needLower = Math.max((slope * d.lowerAngular) / budget.angular, (slope * d.positional) / budget.positional);
        const needUpper = (slope * d.upperAngular) / budget.angular;
        if (a.locked) {
          duration = a.baseDuration;
          // Upper body follows with an active spring settle (never a pop), budgeted at the responsive class.
          upperDuration = ceil2(Math.max(UPPER_SETTLE_MIN, (curveMaxSlope("criticalSpring") * d.upperAngular) / VELOCITY_BUDGET.responsive.angular));
        } else {
          duration = ceil2(Math.max(a.baseDuration, needLower, needUpper));
          upperDuration = duration;
        }
      }
      const prio = PRIORITY[to];
      rules.push({
        from, to, allowed: a.allowed, baseDuration: a.baseDuration, duration, locked: !!a.locked, upperDuration, curve: a.curve, sync: a.sync,
        velocityClass: a.velocityClass, priority: prio,
        interrupt: prio > PRIORITY[from] ? "immediate" : "window",
        cancelWindow: CANCEL_WINDOW[from], via: a.via ?? null, note: a.note,
      });
    }
  }
  return rules;
}

let matrixCache: TransitionRule[] | null = null;
export function transitionMatrix(): TransitionRule[] {
  if (!matrixCache) matrixCache = buildMatrix();
  return matrixCache;
}
export function getTransition(from: MotionState, to: MotionState): TransitionRule {
  const i = MOTION_STATES.indexOf(from) * MOTION_STATES.length + MOTION_STATES.indexOf(to);
  return transitionMatrix()[i];
}
/** Load a prebuilt matrix from blend-matrix.json (skips runtime computation). */
export function loadTransitionMatrix(json: { transitions: TransitionRule[] }) {
  matrixCache = json.transitions;
}

/**
 * Decide whether a requested transition may start now.
 * `forced` = physics mode changed (ground/air/grind/wall) or bail — always honoured,
 * so animation never desyncs from simulation; cancel windows only gate cosmetic swaps.
 */
export function canTransition(from: MotionState, to: MotionState, sourceNormTime: number, forced: boolean): boolean {
  const r = getTransition(from, to);
  if (!r.allowed && !r.via) return forced; // forced unknown edge → generic fallback blend
  if (forced || r.interrupt === "immediate") return true;
  return sourceNormTime >= r.cancelWindow[0] && sourceNormTime <= r.cancelWindow[1] + 1e-6;
}

// ───────────────────────────── blend stack ─────────────────────────────

export type Layer = {
  clip: BakedClip | null;     // null → static snapshot pose
  time: number;
  snapshot: number[] | null;
  /** Per-group weight [lower, upper] at the moment the newest transition started. */
  baseWeight: [number, number];
  /** Playback-rate multiplier (speed-scaled cadence). */
  rate: number;
};

export const MAX_LAYERS = 4;

/**
 * N-layer cross-fade with two channel groups (lower body+board, upper body).
 * Newest layer weight = c(progress_g); older layers share (1 - c) in proportion
 * to their weights at interruption. Σ weights == 1 per group, always.
 */
export class BlendStack {
  layers: Layer[] = [];
  elapsed = 0;
  durations: [number, number] = [0, 0];
  curves: [CurveName, CurveName] = ["smootherstep", "smootherstep"];
  private tmp: number[] = new Array(CHANNEL_COUNT).fill(0);
  readonly pose: number[] = new Array(CHANNEL_COUNT).fill(0);

  reset(clip: BakedClip, time = 0) {
    this.layers = [{ clip, time, snapshot: null, baseWeight: [1, 1], rate: 1 }];
    this.elapsed = 0;
    this.durations = [0, 0];
    this.evaluate();
  }

  get top(): Layer { return this.layers[this.layers.length - 1]; }
  get blending(): boolean { return this.layers.length > 1; }

  /** Progress of a group's cross-fade in [0,1]. */
  progress(g: 0 | 1): number {
    const d = this.durations[g];
    return d > 0 ? Math.min(1, this.elapsed / d) : 1;
  }

  /** Current weights (oldest → newest) for channel group g. */
  weights(g: 0 | 1 = 0): number[] {
    const n = this.layers.length;
    if (n === 1) return [1];
    const c = evaluateCurve(this.curves[g], this.progress(g));
    const olderSum = this.layers.slice(0, -1).reduce((s, l) => s + l.baseWeight[g], 0) || 1;
    const w = this.layers.slice(0, -1).map((l) => (l.baseWeight[g] / olderSum) * (1 - c));
    w.push(c);
    return w;
  }

  /** Start a cross-fade to `clip` at `startTime`. upperDuration defaults to duration. */
  transition(clip: BakedClip, startTime: number, duration: number, curve: CurveName, inertial: boolean, upperDuration = duration, upperCurve: CurveName = curve) {
    const w0 = this.weights(0), w1 = this.weights(1);
    if (inertial) {
      this.layers = [{ clip: null, time: 0, snapshot: this.pose.slice(), baseWeight: [1, 1], rate: 1 }];
    } else {
      this.layers.forEach((l, i) => { l.baseWeight = [w0[i], w1[i]]; });
      this.layers = this.layers.filter((l) => l.baseWeight[0] > 1e-4 || l.baseWeight[1] > 1e-4);
      while (this.layers.length >= MAX_LAYERS) {
        // collapse the two oldest into one static snapshot per group (keeps Σw = 1 per group)
        const [a, b] = this.layers;
        const pa = this.layerPose(a, new Array(CHANNEL_COUNT)), pb = this.layerPose(b, new Array(CHANNEL_COUNT));
        const ws: [number, number] = [a.baseWeight[0] + b.baseWeight[0], a.baseWeight[1] + b.baseWeight[1]];
        const snap = pa.map((v, c) => {
          const g = GROUP_OF_CHANNEL[c];
          return ws[g] > 0 ? (v * a.baseWeight[g] + pb[c] * b.baseWeight[g]) / ws[g] : v;
        });
        this.layers.splice(0, 2, { clip: null, time: 0, snapshot: snap, baseWeight: ws, rate: 1 });
      }
    }
    this.layers.push({ clip, time: startTime, snapshot: null, baseWeight: [0, 0], rate: 1 });
    this.durations = [Math.max(0, duration), Math.max(0, upperDuration)];
    this.curves = [curve, upperCurve];
    this.elapsed = 0;
    if (this.durations[0] <= 0 && this.durations[1] <= 0) { this.layers = [this.top]; this.top.baseWeight = [1, 1]; }
  }

  private layerPose(l: Layer, out: number[]): number[] {
    if (l.snapshot) { for (let c = 0; c < CHANNEL_COUNT; c++) out[c] = l.snapshot[c]; return out; }
    return sampleClip(l.clip!, l.time, out);
  }

  advance(dt: number) {
    for (const l of this.layers) l.time += dt * l.rate;
    if (this.layers.length > 1) {
      this.elapsed += dt;
      if (this.progress(0) >= 1 && this.progress(1) >= 1) { this.layers = [this.top]; this.top.baseWeight = [1, 1]; }
    }
    this.evaluate();
  }

  evaluate(): number[] {
    const w = [this.weights(0), this.weights(1)];
    this.pose.fill(0);
    for (let i = 0; i < this.layers.length; i++) {
      if (w[0][i] <= 0 && w[1][i] <= 0) continue;
      this.layerPose(this.layers[i], this.tmp);
      for (let c = 0; c < CHANNEL_COUNT; c++) this.pose[c] += this.tmp[c] * w[GROUP_OF_CHANNEL[c]][i];
    }
    return this.pose;
  }
}

/** Phase-sync: start target loop at the source's normalized phase. */
export function phaseSyncedStart(source: Layer | undefined, target: BakedClip): number {
  if (!source || !source.clip || !source.clip.loop || !target.loop) return 0;
  const u = ((source.time % source.clip.duration) + source.clip.duration) % source.clip.duration / source.clip.duration;
  return u * target.duration;
}

/** Pose-match: start target loop at the key whose pose is closest to the current pose. */
export function poseMatchedStart(current: ArrayLike<number>, target: BakedClip): number {
  if (!target.loop) return 0;
  let best = 0, bestD = Infinity;
  for (let k = 0; k < target.values.length - 1; k++) {
    let d = 0;
    const v = target.values[k];
    for (let c = 0; c < CHANNEL_COUNT; c++) { const e = v[c] - current[c]; d += e * e; }
    if (d < bestD) { bestD = d; best = target.times[k]; }
  }
  return best;
}

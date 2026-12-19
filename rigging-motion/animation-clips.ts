/**
 * CyberSkate — Animation Clips Library (Motion & Animation Fluidity Lead, Pod 4)
 *
 * Single source of truth for every authored clip. Clips are authored as smooth
 * functions / key poses over the exact Pose channels used by
 * `WebDemo/game/rider.ts` (hipY, hip, chest, head, armL/R, foreL/R, thighL/R,
 * shinL/R, board, boardY) plus two additive extensions (rootRot, boardOff) that
 * replace rider.ts's hard-coded crash tumble math.
 *
 * `bakeClipLibrary()` samples the authoring functions into uniform keyframes.
 * The baked data is emitted to `animation-clips.json` and the C++ header
 * `AnimationClipsData.h` by `build-motion-data.mjs`.
 *
 * Pure TypeScript (erasable syntax only) — no three.js import, runs in Node 22+
 * via type stripping and in the Vite/Three WebDemo unchanged.
 */

import { solveContacts, type ContactSurface } from "./rig-fk.ts";

export type Tri = [number, number, number];

/** Superset of rider.ts `Pose` (same field names & semantics, radians / metres). */
export type Pose = {
  hipY: number;
  hip: Tri; chest: Tri; head: Tri;
  armL: Tri; armR: Tri; foreL: Tri; foreR: Tri;
  thighL: Tri; thighR: Tri;
  shinL: number; shinR: number;
  board: Tri; boardY: number;
  /** Root (whole rider) Euler offset — used by crash tumble; zero elsewhere. */
  rootRot: Tri;
  /** Board local offset from rest (x, y, z) in metres — crash detach / carry. */
  boardOff: Tri;
};

/** Flat channel order used by JSON keys, C++ PoseKey::v[] and the blend stack. */
export const CHANNELS = [
  "hipY",
  "hip.x", "hip.y", "hip.z",
  "chest.x", "chest.y", "chest.z",
  "head.x", "head.y", "head.z",
  "armL.x", "armL.y", "armL.z",
  "armR.x", "armR.y", "armR.z",
  "foreL.x", "foreL.y", "foreL.z",
  "foreR.x", "foreR.y", "foreR.z",
  "thighL.x", "thighL.y", "thighL.z",
  "thighR.x", "thighR.y", "thighR.z",
  "shinL", "shinR",
  "board.x", "board.y", "board.z",
  "boardY",
  "rootRot.x", "rootRot.y", "rootRot.z",
  "boardOff.x", "boardOff.y", "boardOff.z",
] as const;
export type ChannelName = (typeof CHANNELS)[number];
export const CHANNEL_COUNT = CHANNELS.length; // 40

/** Positional (metre) channels — everything else is an angle in radians. */
export const POSITIONAL_CHANNELS: ReadonlySet<string> = new Set([
  "hipY", "boardY", "boardOff.x", "boardOff.y", "boardOff.z",
]);

const D = Math.PI / 180;
/**
 * Joint limits in rider.ts demo Euler space (radians). Body-bone limits are
 * DERIVED from Rigging & Skeleton Lead's `skeleton-spec.json` v1.0.0
 * (canonical, -Z forward, degrees) through its `demoMapping`
 * (demo (x,y,z) -> canonical (-x, y, -z), L<->R swap). qa/qa-motion.mjs
 * re-derives them from the JSON and fails on any drift.
 * Conventions: thigh.x < 0 = leg forward, shin > 0 = knee flex,
 * chest.x > 0 = lean forward, board.x > 0 = nose down.
 * Board rotation limits apply to the *base* clip pose only - flip/shuvit spins
 * are layered post-blend by MotionFluidityController.
 */
export const JOINT_LIMITS: Record<ChannelName, [number, number]> = {
  "hipY": [0.2, 1.05],
  "hip.x": [-70 * D, 70 * D], "hip.y": [-90 * D, 90 * D], "hip.z": [-60 * D, 60 * D],
  "chest.x": [-60 * D, 45 * D], "chest.y": [-60 * D, 60 * D], "chest.z": [-40 * D, 40 * D],
  "head.x": [-60 * D, 50 * D], "head.y": [-80 * D, 80 * D], "head.z": [-40 * D, 40 * D],
  "armL.x": [-170 * D, 60 * D], "armL.y": [-90 * D, 90 * D], "armL.z": [-150 * D, 30 * D],
  "armR.x": [-170 * D, 60 * D], "armR.y": [-90 * D, 90 * D], "armR.z": [-30 * D, 150 * D],
  "foreL.x": [-150 * D, 0], "foreL.y": [-80 * D, 80 * D], "foreL.z": [-5 * D, 5 * D],
  "foreR.x": [-150 * D, 0], "foreR.y": [-80 * D, 80 * D], "foreR.z": [-5 * D, 5 * D],
  "thighL.x": [-125 * D, 45 * D], "thighL.y": [-45 * D, 45 * D], "thighL.z": [-60 * D, 30 * D],
  "thighR.x": [-125 * D, 45 * D], "thighR.y": [-45 * D, 45 * D], "thighR.z": [-30 * D, 60 * D],
  "shinL": [0, 150 * D], "shinR": [0, 150 * D],
  "board.x": [-1.2, 1.2], "board.y": [-Math.PI, Math.PI], "board.z": [-1.6, 1.6],
  "boardY": [-0.1, 0.8],
  "rootRot.x": [-1.3, 1.3], "rootRot.y": [-Math.PI, Math.PI], "rootRot.z": [-1.58, 1.58],
  "boardOff.x": [-1.0, 1.0], "boardOff.y": [-1.0, 1.0], "boardOff.z": [-1.0, 1.0],
};

/** Demo channel -> canonical skeleton-spec bone (side-swapped per demoMapping.boneMap). */
export const DEMO_TO_CANONICAL: Record<string, string> = {
  hip: "hips", chest: "chest", head: "head",
  armL: "armR", armR: "armL", foreL: "forearmR", foreR: "forearmL",
  thighL: "thighR", thighR: "thighL", shinL: "shinR", shinR: "shinL",
};
export const DEMO_EULER_SIGN: Tri = [-1, 1, -1];

/**
 * rider.ts RiderRig field -> canonical bone (EXACT names from Rigging & Skeleton
 * Lead's skeleton-spec.json `bones[]` / `demoMapping.boneMap`). Canonical names
 * equal rider.ts names; only sides swap when converting to -Z-facing GLBs.
 */
export const BONE_MAP = [
  { rig: "root", bone: "root", parent: null, channels: ["rootRot"] },
  { rig: "hips", bone: "hips", parent: "root", channels: ["hipY", "hip"] },
  { rig: "chest", bone: "chest", parent: "hips", channels: ["chest"] },
  { rig: "head", bone: "head", parent: "chest", channels: ["head"] },
  { rig: "armL", bone: "armR", parent: "chest", channels: ["armL"] },
  { rig: "forearmL", bone: "forearmR", parent: "armR", channels: ["foreL"] },
  { rig: "armR", bone: "armL", parent: "chest", channels: ["armR"] },
  { rig: "forearmR", bone: "forearmL", parent: "armL", channels: ["foreR"] },
  { rig: "thighL", bone: "thighR", parent: "hips", channels: ["thighL"] },
  { rig: "shinL", bone: "shinR", parent: "thighR", channels: ["shinL"] },
  { rig: "shoeL", bone: "shoeR", parent: "shinR", channels: [] },
  { rig: "thighR", bone: "thighL", parent: "hips", channels: ["thighR"] },
  { rig: "shinR", bone: "shinL", parent: "thighL", channels: ["shinR"] },
  { rig: "shoeR", bone: "shoeL", parent: "shinL", channels: [] },
  { rig: "board", bone: "socket_board", parent: "root", channels: ["board", "boardY", "boardOff"] },
] as const;

// ───────────────────────────── clip metadata types ─────────────────────────────

/** High-level motion states (blend-matrix rows/cols). Superset of rider.ts pickClip names. */
export const MOTION_STATES = [
  "idle", "walk", "run", "push", "stride", "coast", "carve", "powerslide",
  "jump", "fall", "trick", "grind", "wall", "manual", "land",
  "crash", "getup", "spray", "celebrate", "interact",
  // BMX / e-bike / cyber-motorcycle (skeleton-spec gearProfiles.motorcycle|ebike)
  "bike_ride", "bike_pedal", "bike_wheelie", "bike_brake", "bike_bunnyhop", "bike_air", "bike_land",
  // NPC locomotion (VISION_AND_SPECS §4 Pod 4 "NPC Loops") - never blends with player states
  "npc",
] as const;
export const BIKE_STATES: readonly MotionState[] = ["bike_ride", "bike_pedal", "bike_wheelie", "bike_brake", "bike_bunnyhop", "bike_air", "bike_land"];
export type MotionState = (typeof MOTION_STATES)[number];

/** Values of C++ `CyberSkate::AnimationState` (Game/Animation/AnimationState.h). */
export type CppAnimationState =
  | "Idle" | "Walk" | "Run" | "Skate" | "Jump" | "Fall" | "Land"
  | "Grind" | "Trick" | "Spray" | "Bail";
/** Gear classes (sim.ts `gear` + skeleton-spec gearClasses/gearVariants). */
export type GearKind = "board" | "blades" | "cyber_board" | "grind_shoes" | "bmx" | "ebike" | "motorcycle";
export const BIKE_GEAR: readonly GearKind[] = ["bmx", "ebike", "motorcycle"];
/** Values of C++ `CyberSkate::AnimationLayer`. */
export type CppAnimationLayer = "FullBody" | "UpperBody" | "LowerBody" | "Facial";

export type ClipEvent = { t: number; name: string };
export type FootContact = {
  foot: "L" | "R" | "board";
  start: number; end: number;          // seconds
  target: "board" | "ground" | "rail" | "wall" | "pedal" | "grip" | "peg" | "seat";
  ik: boolean;                          // request foot-IK pinning in this window
  ramp?: number;                        // IK weight ease in/out time (s); default CONTACT_RAMP
};
export type BoardFlip = {
  /** Window (seconds) over which the spin plays; matches sim.flip rate (1/2.8 s). */
  start: number; end: number;
  /** Total revolutions about board local x (pitch/varial), y (shuvit), z (kickflip roll). */
  revs: Tri;
};

export type ClipDef = {
  id: string;
  state: MotionState;
  variant: string;
  cppState: CppAnimationState;
  layer: CppAnimationLayer;
  duration: number;
  loop: boolean;
  /** One-shots: hold final pose after end (tricks, jump) instead of finishing. */
  holdLast: boolean;
  /** One-shots: clip to auto-advance into when finished (same motion state family). */
  next: string | null;
  boardAttach: "feet" | "handR" | "free" | "detached" | "bike";
  events: ClipEvent[];
  contacts: FootContact[];
  boardFlip: BoardFlip | null;
  /** Source references (rider.ts / Game/Animation / TrickDatabase names) this clip satisfies. */
  covers: string[];
  /** Authoring function: u ∈ [0,1] normalized time → pose. Loops must be periodic in u. */
  author: (u: number) => Pose;
  /**
   * Forward knee-bias pole (radians of minimum knee flexion) applied after the contact solve, so a leg never
   * straightens while it should absorb load (heavy landing: front leg keeps a 35–55° flex at peak compression).
   * Keys are [u, minFlexRad]; evaluated with Catmull-Rom; outside the key range the bias is 0.
   */
  kneeBias?: { L?: Array<[number, number]>; R?: Array<[number, number]> };
};

export type BakedClip = Omit<ClipDef, "author"> & {
  sampleRate: number;
  times: number[];
  values: number[][]; // [key][CHANNEL_COUNT]
};

// ───────────────────────────── pose helpers ─────────────────────────────

const Z: Tri = [0, 0, 0];

/** Positional constructor identical to rider.ts `put(...)` argument order. */
export function P(
  hipY: number, hip: Tri, chest: Tri, head: Tri,
  armL: Tri, armR: Tri, foreL: Tri, foreR: Tri,
  thighL: Tri, thighR: Tri, shinL: number, shinR: number,
  board: Tri, boardY: number, rootRot: Tri = Z, boardOff: Tri = Z,
): Pose {
  return {
    hipY, hip: [...hip], chest: [...chest], head: [...head],
    armL: [...armL], armR: [...armR], foreL: [...foreL], foreR: [...foreR],
    thighL: [...thighL], thighR: [...thighR], shinL, shinR,
    board: [...board], boardY, rootRot: [...rootRot], boardOff: [...boardOff],
  };
}

export function blankPose(): Pose {
  return P(0.74, Z, Z, Z, Z, Z, Z, Z, Z, Z, 1.1, 0.8, Z, 0.09);
}

export function poseToArray(p: Pose, out: number[] = new Array(CHANNEL_COUNT)): number[] {
  let i = 0;
  out[i++] = p.hipY;
  for (const k of ["hip", "chest", "head", "armL", "armR", "foreL", "foreR", "thighL", "thighR"] as const) {
    out[i++] = p[k][0]; out[i++] = p[k][1]; out[i++] = p[k][2];
  }
  out[i++] = p.shinL; out[i++] = p.shinR;
  out[i++] = p.board[0]; out[i++] = p.board[1]; out[i++] = p.board[2];
  out[i++] = p.boardY;
  out[i++] = p.rootRot[0]; out[i++] = p.rootRot[1]; out[i++] = p.rootRot[2];
  out[i++] = p.boardOff[0]; out[i++] = p.boardOff[1]; out[i++] = p.boardOff[2];
  return out;
}

export function arrayToPose(a: ArrayLike<number>, out: Pose = blankPose()): Pose {
  let i = 0;
  out.hipY = a[i++];
  for (const k of ["hip", "chest", "head", "armL", "armR", "foreL", "foreR", "thighL", "thighR"] as const) {
    out[k][0] = a[i++]; out[k][1] = a[i++]; out[k][2] = a[i++];
  }
  out.shinL = a[i++]; out.shinR = a[i++];
  out.board[0] = a[i++]; out.board[1] = a[i++]; out.board[2] = a[i++];
  out.boardY = a[i++];
  out.rootRot[0] = a[i++]; out.rootRot[1] = a[i++]; out.rootRot[2] = a[i++];
  out.boardOff[0] = a[i++]; out.boardOff[1] = a[i++]; out.boardOff[2] = a[i++];
  return out;
}

/**
 * Smooth key-pose sequence (non-uniform Catmull-Rom / cubic Hermite through key
 * poses, one-sided tangents at the ends with zero end velocity) — C1 continuous.
 */
function seq(frames: Array<[number, Pose]>): (u: number) => Pose {
  const ts = frames.map((f) => f[0]);
  const vs = frames.map((f) => poseToArray(f[1]));
  const n = frames.length;
  const tangents = vs.map((_, i) => {
    const m = new Array(CHANNEL_COUNT).fill(0);
    if (i === 0 || i === n - 1) return m; // ease in/out at clip ends
    for (let c = 0; c < CHANNEL_COUNT; c++) {
      m[c] = (vs[i + 1][c] - vs[i - 1][c]) / (ts[i + 1] - ts[i - 1]);
    }
    return m;
  });
  return (u: number) => {
    const t = Math.min(Math.max(u, ts[0]), ts[n - 1]);
    let k = 0;
    while (k < n - 2 && t > ts[k + 1]) k++;
    const h = ts[k + 1] - ts[k];
    const s = h > 0 ? (t - ts[k]) / h : 0;
    const s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    const out = new Array(CHANNEL_COUNT);
    for (let c = 0; c < CHANNEL_COUNT; c++) {
      out[c] = h00 * vs[k][c] + h10 * h * tangents[k][c] + h01 * vs[k + 1][c] + h11 * h * tangents[k + 1][c];
    }
    return arrayToPose(out);
  };
}

const TAU = Math.PI * 2;
/** Smooth 0→1→0 pulse over one cycle (C∞; replaces rider.ts's kinked max(0, sin)). */
const pulse = (w: number) => 0.5 - 0.5 * Math.cos(w);

// ───────────────────────────── reference poses ─────────────────────────────

const COAST_POSE = P(0.7, [-0.18, 0, 0], [0.08, 0, 0], [0.16, 0, 0],
  [-0.55, 0.2, -0.62], [-0.5, -0.15, 0.58], [-0.85, 0, 0], [-0.8, 0, 0],
  [-0.95, 0, -0.18], [-0.4, 0, 0.16], 1.22, 0.82, Z, 0.09);

const JUMP_END = P(0.9, [-0.1, 0, 0], [0.1, 0, 0], [0.05, 0, 0],
  [-1.9, 0.15, -0.35], [-1.75, -0.1, 0.35], [-0.35, 0, 0], [-0.4, 0, 0],
  [-1.25, 0, 0.04], [-0.95, 0, -0.04], 1.4, 1.2, [-0.2, 0, 0], 0.16);

const GRIND_BASE = P(0.6, [0.18, 0, 0], [0.05, 0, 0], [0.12, 0.2, 0],
  [-0.35, 0.15, -0.85], [-0.3, -0.1, 0.85], [-0.4, 0, 0], [-0.35, 0, 0],
  [-0.85, 0, -0.05], [-0.4, 0, 0.08], 1.15, 0.7, Z, 0.05);

const IDLE_STAND = P(0.73, [-0.08, 0, 0], [0.12, 0, 0], [0.14, 0, 0],
  [-0.28, 0.12, -0.26], [-0.26, -0.1, 0.24], [-0.58, 0, 0], [-0.54, 0, 0],
  [-0.42, 0, -0.14], [-0.36, 0, 0.14], 0.66, 0.60, Z, 0.09);

// Board hidden for bike gear (boardAttach "bike"); seat height 0.82 m (skeleton-spec gearRigs.motorcycle.contacts.seatHeight).
const BIKE_SEATED = P(0.82, [0.35, 0, 0], [0.45, 0, 0], [-0.35, 0, 0],
  [-1.25, 0.15, -0.25], [-1.25, -0.15, 0.25], [-0.45, 0, 0], [-0.45, 0, 0],
  [-1.45, 0, -0.12], [-1.45, 0, 0.12], 1.5, 1.5, Z, 0.0);
const BIKE_AIR = P(0.92, [0.25, 0, 0], [0.45, 0, 0], [-0.3, 0, 0],
  [-1.35, 0.15, -0.25], [-1.35, -0.15, 0.25], [-0.6, 0, 0], [-0.6, 0, 0],
  [-1.2, 0, -0.12], [-1.2, 0, 0.12], 1.4, 1.4, Z, 0.0);

function withPose(base: Pose, patch: Partial<Pose>): Pose {
  const p = arrayToPose(poseToArray(base));
  for (const [k, v] of Object.entries(patch)) {
    (p as Record<string, unknown>)[k] = Array.isArray(v) ? [...v] : v;
  }
  return p;
}

// ───────────────────────────── clip authoring ─────────────────────────────

/** sim.flip advances at 2.8/s in sim.ts → the flip window is 1/2.8 s. */
export const FLIP_WINDOW = 1 / 2.8;

function clip(def: Omit<ClipDef, "variant" | "layer" | "holdLast" | "next" | "boardAttach" | "contacts" | "boardFlip" | "events" | "covers"> & Partial<ClipDef>): ClipDef {
  return {
    variant: "default", layer: "FullBody", holdLast: false, next: null,
    boardAttach: "feet", contacts: [], boardFlip: null, events: [], covers: [],
    ...def,
  };
}

function trickClip(id: string, variant: string, revs: Tri, peak: Pose, catchPose: Pose, covers: string[], extraEvents: ClipEvent[] = []): ClipDef {
  const d = 0.5;
  return clip({
    id, state: "trick", variant, cppState: "Trick", duration: d, loop: false, next: "fall",
    boardFlip: revs[0] || revs[1] || revs[2] ? { start: 0, end: FLIP_WINDOW, revs } : null,
    events: [
      { t: 0.03, name: "trick_flick" },
      { t: 0.18, name: "pop_apex" },
      { t: FLIP_WINDOW, name: "catch" },
      ...extraEvents,
    ].sort((a, b) => a.t - b.t),
    contacts: [{ foot: "board", start: FLIP_WINDOW, end: d, target: "board", ik: true, ramp: 0.16 }],
    covers,
    author: id === "trick_kickflip"
      ? seq([
          [0, JUMP_END],
          // preload coil: knees start drawing up, shoulders wind against the flick
          [0.05 / d, withPose(JUMP_END, { hipY: 0.86, chest: [0.22, -0.14, 0], thighL: [-1.55, 0, 0.12], thighR: [-1.35, 0, -0.1], shinL: 1.8, shinR: 1.55 })],
          [0.12 / d, peak],
          // spin follow-through: still tucked, torso unwinds as the board rotates under the feet
          [0.24 / d, withPose(peak, { hipY: peak.hipY + 0.03, chest: [0.26, -0.08, 0.02], head: [0.3, -0.05, 0], thighL: [peak.thighL[0] + 0.18, 0, peak.thighL[2]], thighR: [peak.thighR[0] + 0.18, 0, peak.thighR[2]], shinL: peak.shinL - 0.2, shinR: peak.shinR - 0.2, boardOff: [0, 0.08, 0] })],
          [FLIP_WINDOW / d, catchPose],
          [1, withPose(catchPose, { shinL: catchPose.shinL - 0.25, shinR: catchPose.shinR - 0.2, hipY: catchPose.hipY - 0.02 })],
        ])
      : seq([[0, JUMP_END], [0.12 / d, peak], [FLIP_WINDOW / d, catchPose], [1, withPose(catchPose, { shinL: catchPose.shinL - 0.25, shinR: catchPose.shinR - 0.2, hipY: catchPose.hipY - 0.02 })]]),
  });
}

/** Kickflip apex tuck (see trick_kickflip). Knee flexion ~ shin 2.3/2.15 rad with thighs lifted ~ -2.0 rad. */
const KICKFLIP_TUCK = P(0.8, [-0.34, -0.12, 0.04], [0.34, 0.2, -0.06], [0.22, -0.16, 0],
  [-1.25, 0.35, -1.2], [-1.15, -0.3, 1.2], [-0.55, 0, 0], [-0.5, 0, 0],
  [-2.0, 0, 0.26], [-1.9, 0, -0.22], 2.3, 2.15, [-0.28, 0, 0], 0.2, Z, [0, 0.12, 0]);

const TRICK_CATCH = P(0.9, [-0.15, 0, 0], [0.15, 0, 0], [0.25, 0, 0],
  [-1.5, 0.3, -0.25], [-1.6, -0.1, 0.3], [-0.6, 0, 0], [-0.4, 0, 0],
  [-1.35, 0, 0.1], [-1.1, 0, -0.08], 1.6, 1.4, [-0.1, 0, 0], 0.16);

function grindLoop(id: string, variant: string, patch: Partial<Pose>, covers: string[]): ClipDef {
  const base = withPose(GRIND_BASE, patch);
  return clip({
    id, state: "grind", variant, cppState: "Grind", duration: 0.9, loop: true,
    events: [{ t: 0, name: "grind_loop_scrape" }, { t: 0.45, name: "grind_loop_scrape" }],
    contacts: [{ foot: "board", start: 0, end: 0.9, target: "rail", ik: true }],
    covers,
    author: (u) => {
      const w = TAU * u;
      const bob = Math.sin(2 * w) * 0.025; // 2 cycles / 0.9 s ≈ rider.ts sin(t*14)
      const bal = Math.sin(w);
      return withPose(base, {
        hipY: base.hipY + bob,
        hip: [base.hip[0], base.hip[1], base.hip[2] + bal * 0.05],
        chest: [base.chest[0], base.chest[1], base.chest[2] - bal * 0.07],
        armL: [base.armL[0], base.armL[1], base.armL[2] - bal * 0.12],
        armR: [base.armR[0], base.armR[1], base.armR[2] - bal * 0.12],
      });
    },
  });
}

function wallLoop(side: 1 | -1): ClipDef {
  const id = side > 0 ? "wall_right" : "wall_left";
  return clip({
    id, state: "wall", variant: side > 0 ? "right" : "left", cppState: "Trick", duration: 0.8, loop: true,
    events: [{ t: 0, name: "wall_drive_pump" }],
    contacts: [{ foot: "board", start: 0, end: 0.8, target: "wall", ik: true }],
    covers: [side > 0 ? "rider.ts:wall(wallSide=+1)" : "rider.ts:wall(wallSide=-1)", "PlayerState::WallRide", "MovementState::WallRiding", "TrickType::WallRide"],
    author: (u) => {
      const w = TAU * u;
      const pump = Math.sin(w);
      return P(0.78 + pump * 0.02, [0.1, 0, side * 0.7], [0.05 + pump * 0.03, 0, side * -0.35], [0.1, side * -0.3, 0],
        [side > 0 ? -0.4 : -2.2, 0.1, -0.4 - (side < 0 ? 0.5 + pump * 0.1 : 0)],
        [side > 0 ? -2.2 : -0.4, -0.1, 0.4 + (side > 0 ? 0.5 + pump * 0.1 : 0)],
        [-0.5, 0, 0], [-0.5, 0, 0],
        // inside knee (wall side) tucked, outside leg longer — VISION 4B banked wall-ride lean
        [(side > 0 ? -1.3 : -0.55) - pump * 0.06, 0, side > 0 ? -0.15 : 0.15], [(side > 0 ? -0.55 : -1.3) + pump * 0.06, 0, side > 0 ? -0.1 : 0.1],
        (side > 0 ? 1.8 : 0.75) + pump * 0.06, (side > 0 ? 0.75 : 1.8) - pump * 0.06, [0, 0.4, side * 0.2], 0.1);
    },
  });
}

export const CLIP_DEFS: ClipDef[] = [
  // ── Locomotion ──
  clip({
    id: "idle", state: "idle", cppState: "Idle", duration: 2.4, loop: true,
    covers: ["rider.ts:idle", "AnimationState::Idle", "PlayerState::Idle", "CharacterAnimations:Idle"],
    contacts: [{ foot: "L", start: 0, end: 2.4, target: "board", ik: true }, { foot: "R", start: 0, end: 2.4, target: "board", ik: true }],
    author: (u) => {
      const b = Math.sin(TAU * u);
      return withPose(IDLE_STAND, {
        hipY: 0.73 + b * 0.022,
        hip: [-0.08 + b * 0.02, 0, b * 0.03],
        chest: [0.12 - b * 0.035, b * 0.05, 0],
        head: [0.14 + b * 0.02, b * 0.08, 0],
        armL: [-0.28 + b * 0.04, 0.12, -0.26 - b * 0.03],
        armR: [-0.26 + b * 0.04, -0.1, 0.24 + b * 0.03],
      });
    },
  }),
  clip({
    id: "walk", state: "walk", cppState: "Walk", duration: 1.0, loop: true, boardAttach: "handR",
    events: [{ t: 0.0, name: "footstep_L" }, { t: 0.5, name: "footstep_R" }],
    contacts: [{ foot: "L", start: 0, end: 0.5, target: "ground", ik: true }, { foot: "R", start: 0.5, end: 1, target: "ground", ik: true }],
    covers: ["AnimationState::Walk", "PlayerState::Walking"],
    author: (u) => {
      const w = TAU * u, s = Math.sin(w);
      const lift = (x: number) => x * x;
      return P(0.86 + 0.02 * Math.cos(2 * w), [-0.04, s * 0.08, 0], [0.06, -s * 0.12, 0], [0.1, s * 0.05, 0],
        [s * 0.45 - 0.1, 0.1, -0.15], [-0.35, -0.1, 0.35], [-0.35, 0, 0], [-1.3, 0, 0],
        [-s * 0.5 - 0.1, 0, -0.03], [s * 0.5 - 0.1, 0, 0.03],
        0.25 + 0.4 * lift(0.5 + 0.5 * s), 0.25 + 0.4 * lift(0.5 - 0.5 * s),
        [0, 0, 1.45], 0.55, Z, [0.32, 0, 0]);
    },
  }),
  clip({
    id: "run", state: "run", cppState: "Run", duration: 0.66, loop: true, boardAttach: "handR",
    events: [{ t: 0.0, name: "footstep_L" }, { t: 0.33, name: "footstep_R" }],
    contacts: [{ foot: "L", start: 0, end: 0.2, target: "ground", ik: true }, { foot: "R", start: 0.33, end: 0.53, target: "ground", ik: true }],
    covers: ["AnimationState::Run", "PlayerState::Running", "PlayerState::Boost(on-foot)", "CharacterAnimations:Sprint"],
    author: (u) => {
      const w = TAU * u, s = Math.sin(w);
      const lift = (x: number) => x * x;
      return P(0.84 + 0.03 * Math.cos(2 * w), [-0.02, s * 0.12, 0], [0.25, -s * 0.18, 0], [-0.1, s * 0.06, 0],
        [s * 0.8 - 0.2, 0.1, -0.2], [-0.35, -0.1, 0.35], [-1.4, 0, 0], [-1.3, 0, 0],
        [-s * 0.85 - 0.3, 0, -0.03], [s * 0.85 - 0.3, 0, 0.03],
        0.4 + 0.9 * lift(0.5 + 0.5 * s), 0.4 + 0.9 * lift(0.5 - 0.5 * s),
        [0, 0, 1.45], 0.55, Z, [0.32, 0, 0]);
    },
  }),
  clip({
    id: "push", state: "push", cppState: "Skate", duration: 0.8, loop: true,
    events: [{ t: 0.12, name: "push_foot_plant" }, { t: 0.52, name: "push_foot_lift" }],
    contacts: [{ foot: "L", start: 0, end: 0.8, target: "board", ik: true }, { foot: "R", start: 0.12, end: 0.52, target: "ground", ik: true }],
    covers: ["rider.ts:push", "AnimationState::Skate", "PlayerState::Skating", "CharacterAnimations:Push Skate"],
    author: (u) => {
      const k = pulse(TAU * u);
      return P(0.72 - 0.02 * k, [-0.2 - 0.04 * k, 0, 0], [0.16 + 0.05 * k, 0, 0], [0.2, 0, 0],
        [-0.4, 0.15, -0.45], [-0.9 - k * 0.4, -0.2, 0.35], [-0.7, 0, 0], [-0.4, 0, 0],
        [-0.95, 0, -0.16], [-0.3 + k * 0.95, 0, 0.14], 1.25, 0.85 - k * 0.5, [0, 0, k * 0.08], 0.09);
    },
  }),
  clip({
    // JSRF / Bomb Rush Cyberfunk stride: deep athletic push-offs, hip sway + twist,
    // opposite-arm pump; cadence is speed-scaled at runtime (MotionFluidityController.playbackRate).
    id: "stride", state: "stride", cppState: "Skate", duration: 0.7, loop: true, boardAttach: "free",
    events: [{ t: 0.175, name: "blade_push_L" }, { t: 0.525, name: "blade_push_R" }],
    contacts: [{ foot: "L", start: 0, end: 0.35, target: "ground", ik: true, ramp: 0.04 }, { foot: "R", start: 0.35, end: 0.7, target: "ground", ik: true, ramp: 0.04 }],
    covers: ["rider.ts:stride", "gear:blades", "VISION 4B:rhythmic inline stride"],
    author: (u) => {
      const w = TAU * u, s = Math.sin(w);
      const pL = 0.5 + 0.5 * s, pR = 0.5 - 0.5 * s; // alternating JSRF lateral skate push-off
      return P(0.69 - 0.038 * Math.cos(2 * w), [-0.14, s * 0.22, s * 0.15], [0.36, -s * 0.28, -s * 0.08], [-0.2, s * 0.06, s * 0.04],
        [-0.5 - s * 0.92, 0.22, -0.38 - 0.14 * s], [-0.5 + s * 0.92, -0.22, 0.38 - 0.14 * s],
        [-1.15 - 0.35 * pL, 0, 0], [-1.15 - 0.35 * pR, 0, 0],
        [-0.95 + s * 0.82, 0, -0.12 - 0.28 * pL], [-0.95 - s * 0.82, 0, 0.12 + 0.28 * pR],
        1.32 - 0.52 * pL, 1.32 - 0.52 * pR, Z, 0.02);
    },
  }),
  clip({
    id: "coast", state: "coast", variant: "neutral", cppState: "Skate", duration: 1.05, loop: true,
    contacts: [{ foot: "L", start: 0, end: 1.05, target: "board", ik: true }, { foot: "R", start: 0, end: 1.05, target: "board", ik: true }],
    covers: ["rider.ts:coast", "CharacterAnimations:Cruise"],
    author: (u) => {
      // breathing + phase-offset arm/head drift so no frame is ever static (zero dead frames)
      const w = TAU * u;
      return withPose(COAST_POSE, {
        hipY: 0.7 + Math.sin(w) * 0.02,
        chest: [COAST_POSE.chest[0] + Math.sin(w + 1.3) * 0.015, COAST_POSE.chest[1], COAST_POSE.chest[2] + Math.sin(w + 2.1) * 0.012],
        head: [COAST_POSE.head[0] + Math.sin(w + 2.4) * 0.012, COAST_POSE.head[1] + Math.sin(w + 0.7) * 0.02, COAST_POSE.head[2]],
        armL: [COAST_POSE.armL[0] + Math.sin(w + 0.9) * 0.04, COAST_POSE.armL[1], COAST_POSE.armL[2] + Math.cos(w) * 0.03],
        armR: [COAST_POSE.armR[0] + Math.sin(w + 2.6) * 0.04, COAST_POSE.armR[1], COAST_POSE.armR[2] - Math.cos(w + 0.5) * 0.03],
      });
    },
  }),
  clip({
    id: "coast_tuck", state: "coast", variant: "tuck", cppState: "Skate", duration: 1.2, loop: true,
    contacts: [{ foot: "L", start: 0, end: 1.2, target: "board", ik: true }, { foot: "R", start: 0, end: 1.2, target: "board", ik: true }],
    covers: ["CharacterAnimations:Sprint", "PlayerState::Boost"],
    author: (u) => {
      // JSRF Boost Dash aero tuck: low crouched hips, torso forward, arms swept back behind hips
      const b = Math.sin(TAU * u) * 0.014;
      return P(0.58 + b, [-0.14, 0, 0], [0.62, 0, 0], [-0.42, 0, 0],
        [0.42, 0.15, -0.32], [0.42, -0.15, 0.32], [-0.65, 0, 0], [-0.65, 0, 0],
        [-1.38, 0, -0.18], [-0.82, 0, 0.16], 1.78, 1.35, Z, 0.09);
    },
  }),
  clip({
    id: "powerslide", state: "powerslide", cppState: "Skate", duration: 0.6, loop: true,
    events: [{ t: 0, name: "slide_scrape" }],
    contacts: [{ foot: "board", start: 0, end: 0.6, target: "board", ik: true }],
    covers: ["CharacterAnimations:Powerslide"],
    author: (u) => {
      const ch = Math.sin(2 * TAU * u) * 0.02;
      // Hips yaw WITH the drifting board (stance preserved), shoulders + head counter-rotate to travel direction.
      return P(0.62 + ch, [-0.3, 1.2, 0], [0.25, -0.7, 0], [0.1, -0.55, 0],
        [-0.6, 0.2, -0.9], [-0.4, -0.2, 0.7], [-0.6, 0, 0], [-0.5, 0, 0],
        [-1.05, 0, -0.18], [-0.5, 0, 0.16], 1.4, 0.95, [0, 1.2, 0.1 + ch], 0.09);
    },
  }),

  // ── Airborne ──
  clip({
    id: "jump", state: "jump", variant: "ollie", cppState: "Jump", duration: 0.42, loop: false, next: "fall",
    events: [{ t: 0, name: "pop_anticipation" }, { t: 0.07, name: "pop" }, { t: 0.17, name: "pop_apex" }],
    contacts: [{ foot: "board", start: 0.17, end: 0.42, target: "board", ik: true }],
    covers: ["rider.ts:jump", "AnimationState::Jump", "PlayerState::Jumping", "MovementState::Airborne", "CharacterAnimations:Jump", "sim:OLLIE"],
    author: seq([
      [0, P(0.66, [-0.35, 0, 0], [0.25, 0, 0], [0.15, 0, 0], [-0.6, 0.15, -0.4], [-0.5, -0.1, 0.4], [-0.6, 0, 0], [-0.6, 0, 0], [-1.3, 0, 0.04], [-0.95, 0, -0.04], 1.55, 1.25, Z, 0.09)],
      [0.07 / 0.42, P(0.86, [-0.15, 0, 0], [0.0, 0, 0], [0.05, 0, 0], [-1.5, 0.15, -0.35], [-1.3, -0.1, 0.35], [-0.35, 0, 0], [-0.4, 0, 0], [-1.0, 0, 0.04], [-0.4, 0, -0.04], 0.9, 0.5, [-0.4, 0, 0], 0.14)],
      [0.17 / 0.42, P(0.9, [-0.12, 0, 0], [0.1, 0, 0], [0.05, 0, 0], [-1.9, 0.15, -0.35], [-1.75, -0.1, 0.35], [-0.35, 0, 0], [-0.4, 0, 0], [-1.35, 0, 0.04], [-1.0, 0, -0.04], 1.45, 1.25, [-0.12, 0, 0], 0.18)],
      [1, JUMP_END],
    ]),
  }),
  clip({
    id: "fall", state: "fall", cppState: "Fall", duration: 1.2, loop: true,
    events: [{ t: 0, name: "air_drift" }],
    covers: ["rider.ts:fall", "AnimationState::Fall", "PlayerState::Falling"],
    author: (u) => {
      const w = TAU * u, f = Math.sin(w) * 0.08, g = Math.cos(w);
      return P(0.9, [0.05, 0, 0], [0.12, 0, f], [0.18, 0, 0],
        [-2.15, 0.25, -0.2 + f * 0.5], [-1.9, -0.2, 0.2 - f * 0.5], [-0.25, 0, 0], [-0.3, 0, 0],
        [-0.55 + g * 0.04, 0, 0.08], [-0.4 - g * 0.04, 0, -0.06], 0.5 + g * 0.05, 0.4 - g * 0.05, [-0.15, 0, f], 0.12);
    },
  }),

  // ── Tricks (sim.ts names: KICKFLIP, HEELFLIP, SHUVIT, 360 FLIP, LASER FLIP; TrickDatabase: Kickflip, 360 Spin) ──
  // Kickflip: dynamic athletic tuck — hips compressed & dropped, both knees pulled up high toward the chest,
  // torso coiled forward with a shoulder counter-twist, arms flared wide for balance; the board pops off the
  // feet (boardOff lift) and rolls a full revolution on the separate post-clamp boardSpin channel.
  trickClip("trick_kickflip", "kickflip", [0, 0, 1],
    KICKFLIP_TUCK,
    TRICK_CATCH, ["rider.ts:trick", "sim:KICKFLIP", "TrickDatabase:Kickflip", "TrickType::Flip", "CharacterAnimations:Flip Trick", "AnimationState::Trick", "PlayerState::Trick"]),
  trickClip("trick_heelflip", "heelflip", [0, 0, -1],
    P(0.92, [-0.2, 0, 0], [0.15, 0, 0], [0.3, 0, 0], [-2.35, 0.1, -0.2], [-1.5, -0.3, 0.15], [-0.3, 0, 0], [-0.9, 0, 0], [-1.55, 0, -0.25], [-1.15, 0, 0.1], 1.65, 1.45, [-0.2, 0, 0], 0.16),
    TRICK_CATCH, ["sim:HEELFLIP"]),
  trickClip("trick_shuvit", "shuvit", [0, 1, 0],
    P(0.93, [-0.15, 0, 0], [0.2, 0, 0], [0.35, 0, 0], [-1.3, 0.3, -0.5], [-1.3, -0.3, 0.5], [-0.5, 0, 0], [-0.5, 0, 0], [-1.6, 0, 0.05], [-1.5, 0, -0.05], 1.9, 1.85, [0, 0, 0], 0.16),
    TRICK_CATCH, ["sim:SHUVIT"]),
  trickClip("trick_360flip", "360flip", [0, 1, 1],
    P(0.93, [-0.25, 0.15, 0], [0.2, -0.15, 0], [0.35, 0, 0], [-1.7, 0.3, -0.3], [-2.2, -0.1, 0.4], [-0.8, 0, 0], [-0.4, 0, 0], [-1.6, 0, 0.2], [-1.4, 0, -0.25], 1.8, 1.75, [-0.2, 0, 0], 0.17),
    TRICK_CATCH, ["sim:360 FLIP"]),
  trickClip("trick_laserflip", "laserflip", [0, -1, -1],
    P(0.94, [-0.2, -0.2, 0], [-0.35, 0.4, 0], [0.25, -0.2, 0], [-2.6, 0.3, -0.15], [-2.35, -0.1, 0.2], [-0.9, 0, 0], [-0.3, 0, 0], [-1.55, 0, -0.2], [-1.4, 0, 0.25], 1.85, 1.75, [-0.2, 0, 0], 0.17),
    TRICK_CATCH, ["sim:LASER FLIP", "TrickType::Special"]),
  trickClip("trick_grab", "grab", [0, 0, 0],
    P(0.95, [0.1, 0, 0], [0.6, 0, 0], [-0.1, 0, 0], [-1.9, 0.3, -0.6], [-0.45, -0.1, 0.25], [-0.6, 0, 0], [-0.25, 0, 0], [-1.85, 0, 0.1], [-1.7, 0, -0.1], 2.1, 2.0, [0.05, 0, 0], 0.22),
    withPose(TRICK_CATCH, { armR: [-0.6, -0.1, 0.3], chest: [0.45, 0, 0] }),
    ["CharacterAnimations:Grab", "TrickType::Grab"], [{ t: 0.12, name: "grab_start" }, { t: 0.4, name: "grab_release" }]),
  trickClip("trick_spin360", "spin360", [0, 0, 0],
    P(0.92, [-0.15, 0.5, 0], [0.15, -0.6, 0], [0.2, 0.6, 0], [-1.2, 0.3, -1.1], [-1.2, -0.3, 1.1], [-0.4, 0, 0], [-0.4, 0, 0], [-1.4, 0, 0.08], [-1.2, 0, -0.08], 1.7, 1.55, [-0.1, 0, 0], 0.16),
    withPose(TRICK_CATCH, { chest: [0.15, 0.3, 0], head: [0.25, -0.3, 0] }),
    ["TrickDatabase:360 Spin", "TrickType::Spin", "CharacterAnimations:Spin", "sim:360", "sim:180"]),
  trickClip("trick_unity", "unity", [0, 1, 0],
    P(0.84, [-0.16, 0.65, 0.08], [0.22, -0.75, -0.06], [0.15, 0.5, 0],
      [-1.4, 0.55, -0.85], [-1.0, -0.55, 0.95], [-1.1, 0, 0], [-0.95, 0, 0],
      [-1.35, 0.25, -0.14], [-1.05, -0.25, 0.14], 1.65, 1.4, [0, 0.2, 0], 0.14),
    TRICK_CATCH, ["sim:UNITY SPIN", "sim:TAIL SPIN", "sim:FLATSPIN"]),
  trickClip("trick_misty", "misty", [1, 0, 1],
    P(0.88, [-0.42, 0.35, 0.22], [0.45, -0.45, -0.18], [0.2, 0.25, 0],
      [-2.1, 0.35, -1.05], [-1.85, -0.35, 1.15], [-0.8, 0, 0], [-0.8, 0, 0],
      [-1.95, 0.15, -0.24], [-1.85, -0.15, 0.24], 2.2, 2.1, [-0.35, 0.2, 0.15], 0.22),
    TRICK_CATCH, ["sim:MISTY FLIP", "sim:BIO 540", "sim:TOKYO FLIP", "sim:CYBER 360", "sim:WALL FLIP"]),
  trickClip("trick_jetstream", "jetstream", [0, 1, 0],
    P(0.92, [-0.18, 0, 0], [0.48, 0, 0], [-0.32, 0, 0],
      [0.35, 0.25, -1.35], [0.35, -0.25, 1.35], [-0.3, 0, 0], [-0.3, 0, 0],
      [-1.65, 0, -0.28], [-1.65, 0, 0.28], 1.95, 1.95, [0, 0, 0], 0.22),
    TRICK_CATCH, ["sim:JET STREAM", "sim:BOOST DASH"]),
    trickClip("trick_special", "signature", [0, 1, 0],
    P(0.95, [-0.1, 0, 0], [-0.4, 0, 0], [-0.3, 0, 0], [-2.8, 0.6, -1.2], [-2.8, -0.6, 1.2], [-0.2, 0, 0], [-0.2, 0, 0], [-1.9, 0, 0.3], [-1.9, 0, -0.3], 2.2, 2.2, [0, 0, 0], 0.24),
    TRICK_CATCH, ["TrickType::Special", "SignatureTrick(moveName)"], [{ t: 0.2, name: "signature_pose" }]),

  // ── Grind ──
  clip({
    id: "grind_snap", state: "grind", variant: "lock_in", cppState: "Grind", duration: 0.18, loop: false, next: "grind_5050",
    events: [{ t: 0.06, name: "rail_lock" }],
    contacts: [{ foot: "board", start: 0, end: 0.18, target: "rail", ik: true }],
    covers: ["GrindFlow:Snap Animation", "GrindAnimation::Start"],
    author: seq([[0, withPose(JUMP_END, { hipY: 0.84 })], [0.06 / 0.18, withPose(GRIND_BASE, { hipY: 0.54, shinL: 1.4, shinR: 0.95, chest: [0.15, 0, 0] })], [1, GRIND_BASE]]),
  }),
  grindLoop("grind_5050", "5050", { board: [0, 0, 0], thighL: [-0.8, 0, -0.05], thighR: [-0.6, 0, 0.08], shinR: 0.9 },
    ["rider.ts:grind", "AnimationState::Grind", "PlayerState::Grinding", "MovementState::Grinding", "CharacterAnimations:Grind", "CharacterAnimations:Balance", "GrindFlow:Grinding Pose", "TrickDatabase:Rail Grind", "TrickType::Grind", "sim:GRIND"]),
  grindLoop("grind_boardslide", "boardslide", { board: [0.05, 1.25, 0.08], hip: [0.18, 0.9, 0], chest: [0.05, -0.4, 0], head: [0.12, -0.5, 0] },
    ["CharacterAnimations:Slide", "rider.ts:grind(board yaw 1.25)"]),
  grindLoop("grind_nosegrind", "nosegrind", { board: [0.3, 0, 0], hip: [0.3, 0, 0], chest: [0.25, 0, 0], thighL: [-1.0, 0, -0.05], shinL: 1.35, thighR: [-0.3, 0, 0.08], shinR: 0.5 },
    ["grind:nosegrind"]),
  grindLoop("grind_lipslide", "lipslide", { board: [0.05, -1.25, -0.08], hip: [0.18, -0.9, 0], chest: [0.05, 0.4, 0], head: [0.12, 0.5, 0] },
    ["grind:lipslide"]),

  // ── Wall-ride ──
  wallLoop(-1),
  wallLoop(1),

  // ── Manual ──
  clip({
    id: "manual_tail", state: "manual", variant: "tail", cppState: "Trick", duration: 1.4, loop: true,
    contacts: [{ foot: "board", start: 0, end: 1.4, target: "board", ik: true }],
    covers: ["rider.ts:manual", "PlayerState::Manual", "MovementState::Manual", "CharacterAnimations:Manual", "TrickType::Manual", "ManualSystem", "sim:MANUAL"],
    author: (u) => {
      const sw = Math.sin(TAU * u);
      return P(0.76, [-0.05, 0, sw * 0.12], [0.12, 0, sw * -0.18], [0.2, 0, sw * -0.1],
        [-0.3, 0.2, -0.95 - sw * 0.1], [-0.25, -0.15, 0.95 - sw * 0.1], [-0.35, 0, 0], [-0.3, 0, 0],
        [-1.05, 0, -0.1], [-0.55, 0, 0.1], 1.35, 0.7, [-0.5 + sw * 0.06, 0, 0], 0.11);
    },
  }),
  clip({
    id: "manual_nose", state: "manual", variant: "nose", cppState: "Trick", duration: 1.4, loop: true,
    contacts: [{ foot: "board", start: 0, end: 1.4, target: "board", ik: true }],
    covers: ["manual:nose"],
    author: (u) => {
      const sw = Math.sin(TAU * u);
      return P(0.74, [0.25, 0, sw * 0.12], [0.35, 0, sw * -0.18], [0.0, 0, sw * -0.1],
        [-0.4, 0.2, -1.0 - sw * 0.1], [-0.35, -0.15, 1.0 - sw * 0.1], [-0.35, 0, 0], [-0.3, 0, 0],
        [-1.2, 0, -0.1], [-0.35, 0, 0.1], 1.6, 0.5, [0.45 - sw * 0.06, 0, 0], 0.11);
    },
  }),

  // ── Landing ──
  clip({
    id: "land_soft", state: "land", variant: "soft", cppState: "Land", duration: 0.32, loop: false,
    events: [{ t: 0, name: "land_impact" }, { t: 0.07, name: "land_compress_max" }, { t: 0.3, name: "land_recover" }],
    contacts: [{ foot: "L", start: 0, end: 0.32, target: "board", ik: true }, { foot: "R", start: 0, end: 0.32, target: "board", ik: true }],
    covers: ["rider.ts:land", "AnimationState::Land", "PlayerState::Landing", "LandingSystem", "TrickFlow:Landing Check"],
    author: seq([
      [0, P(0.7, [-0.2, 0, 0], [0.12, 0, 0], [0.2, 0, 0], [-0.9, 0.15, -0.5], [-0.8, -0.1, 0.5], [-0.6, 0, 0], [-0.6, 0, 0], [-1.0, 0, -0.1], [-0.6, 0, 0.1], 1.1, 0.85, [-0.05, 0, 0], 0.09)],
      [0.07 / 0.32, P(0.5, [-0.39, 0, 0], [0.3, 0, 0], [0.3, 0, 0], [-0.4, 0.1, -0.75], [-0.35, -0.1, 0.75], [-0.9, 0, 0], [-0.85, 0, 0], [-1.6, 0, -0.12], [-1.1, 0, 0.12], 1.9, 1.6, [0.03, 0, 0], 0.085)],
      [1, COAST_POSE],
    ]),
  }),
  clip({
    id: "land_heavy", state: "land", variant: "heavy", cppState: "Land", duration: 0.55, loop: false,
    events: [{ t: 0, name: "land_impact_heavy" }, { t: 0.1, name: "land_compress_max" }, { t: 0.5, name: "land_recover" }],
  // GD change request: dual-knee shock absorption — the front (L) leg keeps a forward knee bend instead of straightening.
  kneeBias: { L: [[0.0, 33 * Math.PI / 180], [0.1 / 0.55, 45 * Math.PI / 180], [0.28 / 0.55, 36 * Math.PI / 180], [0.8, 30 * Math.PI / 180]] },
    contacts: [{ foot: "L", start: 0, end: 0.55, target: "board", ik: true }, { foot: "R", start: 0, end: 0.55, target: "board", ik: true }],
    covers: ["LandingSystem::GetImpact(heavy)", "LandingBonus"],
    author: seq([
      [0, P(0.72, [-0.2, 0, 0], [0.12, 0, 0], [0.2, 0, 0], [-1.0, 0.15, -0.5], [-0.9, -0.1, 0.5], [-0.6, 0, 0], [-0.6, 0, 0], [-0.9, 0, -0.1], [-0.55, 0, 0.1], 1.0, 0.8, [-0.05, 0, 0], 0.09)],
      [0.1 / 0.55, P(0.47, [-0.5, 0, 0], [0.6, 0, 0], [0.1, 0, 0], [-0.3, 0.1, -0.95], [-0.6, -0.1, 0.5], [-1.0, 0, 0], [-0.2, 0, 0], [-1.65, 0, -0.15], [-1.15, 0, 0.15], 2.0, 1.7, [0.04, 0, 0], 0.08)],
      [0.28 / 0.55, P(0.64, [-0.25, 0, 0], [0.2, 0, 0], [0.2, 0, 0], [-0.5, 0.2, -0.7], [-0.45, -0.15, 0.65], [-0.85, 0, 0], [-0.8, 0, 0], [-1.05, 0, -0.18], [-0.5, 0, 0.16], 1.35, 0.95, [0, 0, 0], 0.09)],
      [1, COAST_POSE],
    ]),
  }),

  // ── Crash / Bail ──
  clip({
    id: "crash_tumble", state: "crash", variant: "tumble", cppState: "Bail", duration: 0.7, loop: false, next: "crash_getup", boardAttach: "detached",
    events: [{ t: 0, name: "bail_impact" }, { t: 0.05, name: "board_detach" }, { t: 0.4, name: "body_ground_hit" }, { t: 0.65, name: "slide_stop" }],
    covers: ["rider.ts:crash", "AnimationState::Bail", "PlayerState::Knockdown", "MovementState::KnockedDown", "GrindFlow:Bail", "sim:BAIL"],
    author: seq([
      [0, P(0.7, [0.4, 0, 0], [0.3, 0, 0.1], [0.3, 0.3, 0], [-2.4, 0.4, -1.0], [-2.0, -0.3, 1.0], [-0.6, 0, 0], [-0.4, 0, 0], [-0.6, 0, 0.2], [0.3, 0, -0.2], 0.6, 0.9, [0.2, 0.5, 0.3], 0.15, [0.3, 0, 0.2], [0.05, 0, 0.1])],
      [0.18 / 0.7, P(0.45, [1.1, 0.3, 0.2], [0.5, 0, 0.3], [0.4, 0.6, 0], [-0.4, 0.4, -1.4], [0.6, -0.3, 1.3], [-1.4, 0, 0], [-0.5, 0, 0], [-0.3, 0, 0.4], [0.6, 0, -0.3], 0.5, 1.5, [0.6, 1.8, 0.6], 0.3, [1.0, 0.4, 0.6], [0.3, 0.1, 0.5])],
      [0.4 / 0.7, P(0.3, [1.15, -0.2, -0.1], [0.4, 0, -0.2], [0.5, -0.5, 0], [-0.2, 0.4, -1.2], [0.4, -0.3, 1.1], [-1.2, 0, 0], [-0.4, 0, 0], [-0.2, 0, 0.4], [0.6, 0, -0.3], 0.4, 1.4, [0.1, 2.6, 0.2], 0.03, [0.6, -0.2, -0.4], [-0.25, 0, 0.6])],
      [1, P(0.28, [1.2, 0, 0], [0.35, 0, 0], [0.45, 0, 0], [-0.3, 0.3, -1.0], [0.2, -0.3, 1.0], [-1.0, 0, 0], [-0.5, 0, 0], [-0.5, 0, 0.3], [0.2, 0, -0.25], 0.9, 1.2, [0, 2.8, 0], 0.03, [0.35, 0, 0], [-0.2, 0, 0.55])],
    ]),
  }),
  clip({
    id: "crash_getup", state: "getup", variant: "recover", cppState: "Bail", duration: 0.45, loop: false, boardAttach: "detached",
    events: [{ t: 0.22, name: "board_grab" }, { t: 0.43, name: "getup_ready" }],
    covers: ["GrindFlow:Fall", "PlayerHealth(recover)"],
    author: seq([
      [0, P(0.28, [1.2, 0, 0], [0.35, 0, 0], [0.45, 0, 0], [-0.3, 0.3, -1.0], [0.2, -0.3, 1.0], [-1.0, 0, 0], [-0.5, 0, 0], [-0.5, 0, 0.3], [0.2, 0, -0.25], 0.9, 1.2, [0, 2.8, 0], 0.03, [0.35, 0, 0], [-0.2, 0, 0.55])],
      [0.22 / 0.45, P(0.5, [0.6, 0, 0], [0.4, 0, 0], [0.2, 0, 0], [-0.8, 0.2, -0.4], [-1.2, -0.2, 0.3], [-0.8, 0, 0], [-0.6, 0, 0], [-1.6, 0, -0.1], [-0.6, 0, 0.1], 2.0, 1.4, [0, 1.2, 0], 0.06, [0.1, 0, 0], [-0.08, 0, 0.25])],
      [1, IDLE_STAND],
    ]),
  }),

  // ── World / social (CharacterAnimations.txt "World") ──
  clip({
    id: "spray", state: "spray", cppState: "Spray", duration: 1.2, loop: true, layer: "FullBody", boardAttach: "free",
    events: [{ t: 0, name: "spray_hiss_start" }, { t: 0.6, name: "spray_shake" }],
    contacts: [{ foot: "L", start: 0, end: 1.2, target: "ground", ik: true }, { foot: "R", start: 0, end: 1.2, target: "ground", ik: true }],
    covers: ["AnimationState::Spray", "CharacterAnimations:Spray Wall"],
    author: (u) => {
      const s = Math.sin(TAU * u);
      return P(0.88, [-0.02, 0.1, 0], [0.05, 0.15 + s * 0.15, 0], [0.0, 0.2 + s * 0.2, 0],
        [-0.3, 0.1, -0.2], [-1.5, -0.2, 0.2 + s * 0.25], [-0.6, 0, 0], [-0.2, 0, 0],
        [-0.1, 0, -0.08], [0.05, 0, 0.08], 0.15, 0.1, Z, 0.03, Z, [-0.45, 0, 0.1]);
    },
  }),
  clip({
    id: "celebrate", state: "celebrate", cppState: "Idle", duration: 1.2, loop: false, layer: "UpperBody",
    events: [{ t: 0.3, name: "celebrate_peak" }],
    covers: ["CharacterAnimations:Celebrate", "ExpressionState::Happy"],
    author: seq([[0, IDLE_STAND], [0.3 / 1.2, withPose(IDLE_STAND, { armL: [-2.8, 0.2, -0.4], armR: [-2.8, -0.2, 0.4], foreL: [-0.6, 0, 0], foreR: [-0.6, 0, 0], head: [-0.3, 0, 0], chest: [-0.15, 0, 0] })], [0.7 / 1.2, withPose(IDLE_STAND, { armR: [-2.6, -0.2, 0.3], foreR: [-1.4, 0, 0], head: [-0.1, 0, 0] })], [1, IDLE_STAND]]),
  }),
  clip({
    id: "interact", state: "interact", cppState: "Idle", duration: 0.8, loop: false, layer: "UpperBody",
    events: [{ t: 0.4, name: "interact_contact" }],
    covers: ["CharacterAnimations:Interact"],
    author: seq([[0, IDLE_STAND], [0.4 / 0.8, withPose(IDLE_STAND, { armR: [-1.4, -0.1, 0.15], foreR: [-0.2, 0, 0], chest: [0.25, 0, 0], head: [0.3, 0, 0] })], [1, IDLE_STAND]]),
  }),

  // ── Carve (low centre-of-gravity corner carving, VISION 4B) ──
  ...([1, -1] as const).map((sgn) => clip({
    // sgn +1 = left turn (sim yaw increasing). Demo-rig local -X is the rider's RIGHT
    // (rider.ts root yaw+PI), so leaning INTO a left turn is hip.z < 0; inside limbs are demo "R".
    id: sgn > 0 ? "turn_left" : "turn_right", state: "carve", variant: sgn > 0 ? "left" : "right", cppState: "Skate",
    duration: 1.0, loop: true,
    contacts: [{ foot: "L", start: 0, end: 1, target: "board", ik: true }, { foot: "R", start: 0, end: 1, target: "board", ik: true }],
    covers: [sgn > 0 ? "CharacterAnimations:Turn Left" : "CharacterAnimations:Turn Right", "VISION 4B:low COG carving"],
    author: (u: number) => {
      const b = Math.sin(TAU * u) * 0.012;
      const inside = { arm: [-0.2, 0, 0] as Tri, sh: 1.75, th: -1.3 }, outside = { arm: [-0.9, 0, 0] as Tri, sh: 1.35, th: -0.95 };
      const L = sgn > 0 ? outside : inside, R = sgn > 0 ? inside : outside;
      return P(0.66 + b, [-0.25, 0.15 * sgn, -0.32 * sgn], [0.3, 0.2 * sgn, 0.12 * sgn], [-0.12, 0.35 * sgn, 0.1 * sgn],
        [L.arm[0], 0.2, sgn > 0 ? -0.9 : -0.25], [R.arm[0], -0.2, sgn > 0 ? 0.25 : 0.9], [-0.7, 0, 0], [-0.7, 0, 0],
        [L.th, 0, -0.15 * sgn], [R.th, 0, -0.15 * sgn], L.sh, R.sh, [0, 0, -0.12 * sgn], 0.09);
    },
  })),

  // ── Grind balance correction loops (VISION 4B "grind_balance_L/R") ──
  ...([1, -1] as const).map((sgn) => grindLoop(sgn > 0 ? "grind_balance_L" : "grind_balance_R", sgn > 0 ? "balance_L" : "balance_R", {
    board: [0, 0, 0.06 * sgn], hip: [0.18, 0, 0.22 * sgn], chest: [0.12, 0, -0.3 * sgn], head: [0.12, 0.2, -0.12 * sgn],
    armL: [-0.35 - 0.4 * (sgn < 0 ? 1 : 0), 0.15, -1.2], armR: [-0.3 - 0.4 * (sgn > 0 ? 1 : 0), -0.1, 1.2],
    thighL: [-0.85, 0, -0.05], thighR: [-0.5, 0, 0.08], shinL: 1.25, shinR: 0.85,
  }, ["grind:balance correction", "GrindAnimation::Balance"])),

  // ── NPC loops (VISION §4 Pod 4) — on-foot, no board ──
  clip({
    id: "npc_idle", state: "npc", variant: "idle", cppState: "Idle", duration: 3.0, loop: true, boardAttach: "free",
    contacts: [{ foot: "L", start: 0, end: 3, target: "ground", ik: true }, { foot: "R", start: 0, end: 3, target: "ground", ik: true }],
    covers: ["NPC:npc_idle", "Game/AI/CivilianAI"],
    author: (u) => { const b = Math.sin(TAU * u); return P(0.88 + b * 0.008, [0, b * 0.03, 0], [0.02, -b * 0.03, 0], [0.05, b * 0.15, 0], [0.05, 0.1, -0.12], [0.05, -0.1, 0.12], [-0.25, 0, 0], [-0.25, 0, 0], [-0.05, 0, -0.04], [-0.05, 0, 0.04], 0.08, 0.08, Z, 0.0, Z, [0, -0.5, 0]); },
  }),
  ...([["npc_walk", 1.1, 0.35, 0.3, 0.06, "NPC:npc_walk"], ["npc_panic_run", 0.6, 0.95, 1.1, 0.3, "NPC:npc_panic_run"], ["police_chase_run", 0.62, 0.8, 0.9, 0.35, "NPC:police_chase_run"]] as const).map(([id, d, amp, knee, lean, cov]) => clip({
    id, state: "npc", variant: id, cppState: id === "npc_walk" ? "Walk" : "Run", duration: d, loop: true, boardAttach: "free",
    events: [{ t: 0, name: "footstep_L" }, { t: d / 2, name: "footstep_R" }],
    contacts: [{ foot: "L", start: 0, end: d * 0.4, target: "ground", ik: true }, { foot: "R", start: d / 2, end: d * 0.9, target: "ground", ik: true }],
    covers: [cov, "Game/AI/PoliceAI", "Game/AI/NPCController"],
    author: (u: number) => {
      const w = TAU * u, s = Math.sin(w);
      const panic = id === "npc_panic_run";
      return P(0.88 + 0.025 * Math.cos(2 * w), [-0.02, s * 0.08 * amp, 0], [lean, -s * 0.12 * amp, 0], [panic ? -0.25 : 0.05 - lean * 0.5, s * 0.05, 0],
        panic ? [-2.2 + s * 0.4, 0.3, -0.6] : [s * amp * 0.8 - 0.1, 0.1, -0.15], panic ? [-2.2 - s * 0.4, -0.3, 0.6] : [-s * amp * 0.8 - 0.1, -0.1, 0.15],
        [-(0.3 + amp * 0.8), 0, 0], [-(0.3 + amp * 0.8), 0, 0],
        [-s * amp * 0.6 - 0.15, 0, -0.03], [s * amp * 0.6 - 0.15, 0, 0.03],
        0.2 + knee * (0.5 + 0.5 * s) ** 2, 0.2 + knee * (0.5 - 0.5 * s) ** 2, Z, 0.0, Z, [0, -0.5, 0]);
    },
  })),

  // ── BMX / e-bike / cyber-motorcycle (skeleton-spec gearProfiles: seat/grips/pegs|pedals) ──
  clip({
    id: "bike_ride", state: "bike_ride", variant: "seated", cppState: "Skate", duration: 1.2, loop: true, boardAttach: "bike",
    contacts: [{ foot: "L", start: 0, end: 1.2, target: "peg", ik: true }, { foot: "R", start: 0, end: 1.2, target: "peg", ik: true }],
    covers: ["gearProfiles.motorcycle:ride", "gearProfiles.ebike:ride", "EquipmentType:Motorcycle", "EquipmentType:EBike"],
    author: (u) => { const b = Math.sin(TAU * u); return withPose(BIKE_SEATED, { chest: [0.45 + b * 0.02, 0, 0], head: [-0.35 - b * 0.02, 0, 0] }); },
  }),
  clip({
    id: "bike_pedal", state: "bike_pedal", variant: "pedal", cppState: "Skate", duration: 0.8, loop: true, boardAttach: "bike",
    events: [{ t: 0.2, name: "pedal_down_L" }, { t: 0.6, name: "pedal_down_R" }],
    contacts: [{ foot: "L", start: 0, end: 0.8, target: "pedal", ik: true }, { foot: "R", start: 0, end: 0.8, target: "pedal", ik: true }],
    covers: ["gearProfiles.ebike:pedal", "gearProfiles.ebike:stand_pedal(procedural preload)", "BMX:pedal"],
    author: (u) => {
      const w = TAU * u, s = Math.sin(w), c = Math.cos(w);
      return withPose(BIKE_SEATED, {
        hip: [0.35, s * 0.05, s * 0.06], chest: [0.5, -s * 0.06, -s * 0.05],
        thighL: [-1.3 + 0.35 * s, 0, -0.12], thighR: [-1.3 - 0.35 * s, 0, 0.12], shinL: 1.5 + 0.4 * c, shinR: 1.5 - 0.4 * c,
      });
    },
  }),
  clip({
    id: "bike_wheelie", state: "bike_wheelie", variant: "wheelie", cppState: "Trick", duration: 1.0, loop: true, boardAttach: "bike",
    events: [{ t: 0, name: "wheelie_balance" }],
    contacts: [{ foot: "L", start: 0, end: 1, target: "pedal", ik: true }, { foot: "R", start: 0, end: 1, target: "pedal", ik: true }],
    covers: ["gearProfiles.motorcycle:wheelie", "BMX:manual/wheelie weight shift"],
    author: (u) => {
      const s = Math.sin(TAU * u);
      return withPose(BIKE_SEATED, {
        hipY: 0.86, hip: [-0.2, 0, s * 0.05], chest: [0.05 + s * 0.04, 0, -s * 0.05], head: [0.1, 0, 0],
        armL: [-1.0, 0.15, -0.25], armR: [-1.0, -0.15, 0.25], foreL: [-0.15, 0, 0], foreR: [-0.15, 0, 0],
        rootRot: [-0.35 + s * 0.03, 0, 0],
      });
    },
  }),
  clip({
    id: "bike_brake", state: "bike_brake", variant: "brake", cppState: "Skate", duration: 0.6, loop: true, boardAttach: "bike",
    events: [{ t: 0, name: "brake_skid" }],
    contacts: [{ foot: "L", start: 0, end: 0.6, target: "peg", ik: true }, { foot: "R", start: 0, end: 0.6, target: "peg", ik: true }],
    covers: ["gearProfiles.motorcycle:brake"],
    author: (u) => {
      const s = Math.sin(TAU * u) * 0.015;
      return withPose(BIKE_SEATED, { hipY: 0.9 + s, hip: [0.5, 0, 0], chest: [0.6, 0, 0], head: [-0.5, 0, 0], foreL: [-0.9, 0, 0], foreR: [-0.9, 0, 0], rootRot: [0.08, 0, 0] });
    },
  }),
  clip({
    id: "bike_bunnyhop", state: "bike_bunnyhop", variant: "bunnyhop", cppState: "Jump", duration: 0.5, loop: false, next: "bike_air", boardAttach: "bike",
    events: [{ t: 0, name: "hop_preload" }, { t: 0.12, name: "hop_pop" }, { t: 0.3, name: "hop_tuck" }],
    contacts: [{ foot: "L", start: 0, end: 0.5, target: "pedal", ik: true }, { foot: "R", start: 0, end: 0.5, target: "pedal", ik: true }],
    covers: ["gearProfiles.ebike:bunnyhop", "VISION 4B:bunny-hop preload"],
    author: seq([
      [0, withPose(BIKE_SEATED, { hipY: 0.74, hip: [0.45, 0, 0], chest: [0.7, 0, 0], head: [-0.6, 0, 0], foreL: [-1.2, 0, 0], foreR: [-1.2, 0, 0], thighL: [-1.6, 0, -0.12], thighR: [-1.6, 0, 0.12], shinL: 1.9, shinR: 1.9 })],
      [0.12 / 0.5, withPose(BIKE_SEATED, { hipY: 0.98, hip: [0.1, 0, 0], chest: [0.25, 0, 0], head: [-0.2, 0, 0], armL: [-1.6, 0.15, -0.25], armR: [-1.6, -0.15, 0.25], foreL: [-0.3, 0, 0], foreR: [-0.3, 0, 0], thighL: [-0.7, 0, -0.12], thighR: [-0.7, 0, 0.12], shinL: 0.6, shinR: 0.6, rootRot: [-0.12, 0, 0] })],
      [0.3 / 0.5, withPose(BIKE_AIR, { thighL: [-1.7, 0, -0.12], thighR: [-1.7, 0, 0.12], shinL: 2.0, shinR: 2.0, rootRot: [-0.15, 0, 0] })],
      [1, BIKE_AIR],
    ]),
  }),
  clip({
    id: "bike_air", state: "bike_air", variant: "air", cppState: "Fall", duration: 1.0, loop: true, boardAttach: "bike",
    contacts: [{ foot: "L", start: 0, end: 1, target: "peg", ik: true }, { foot: "R", start: 0, end: 1, target: "peg", ik: true }],
    covers: ["gearProfiles.motorcycle:air", "BMX:air (whip/spin follow-through procedural)"],
    author: (u) => { const s = Math.sin(TAU * u); return withPose(BIKE_AIR, { hip: [0.25, 0, s * 0.04], chest: [0.45, 0, -s * 0.05] }); },
  }),
  clip({
    id: "bike_land", state: "bike_land", variant: "suspension", cppState: "Land", duration: 0.4, loop: false, next: "bike_ride", boardAttach: "bike",
    events: [{ t: 0, name: "bike_land_impact" }, { t: 0.08, name: "suspension_bottom_out" }, { t: 0.36, name: "bike_land_recover" }],
    contacts: [{ foot: "L", start: 0, end: 0.4, target: "peg", ik: true }, { foot: "R", start: 0, end: 0.4, target: "peg", ik: true }],
    covers: ["VISION 4B:suspension compression on landing", "LandingSystem(bike)"],
    author: seq([
      [0, BIKE_AIR],
      [0.08 / 0.4, withPose(BIKE_SEATED, { hipY: 0.72, hip: [0.45, 0, 0], chest: [0.7, 0, 0], head: [-0.55, 0, 0], foreL: [-1.3, 0, 0], foreR: [-1.3, 0, 0], thighL: [-1.6, 0, -0.12], thighR: [-1.6, 0, 0.12], shinL: 2.0, shinR: 2.0, rootRot: [0.05, 0, 0] })],
      [1, BIKE_SEATED],
    ]),
  }),
];

/** Procedural layers (motion-fluidity.ts) that satisfy source references without a dedicated clip. */
export const PROCEDURAL_COVERAGE: Record<string, string> = {
  "CharacterAnimations:Turn Left": "MotionFluidityController.banking (lean < 0)",
  "CharacterAnimations:Turn Right": "MotionFluidityController.banking (lean > 0)",
  "GrindAnimation::Balance": "MotionFluidityController.balance (grind)",
  "GrindAnimation::End": "blend-matrix grind→fall / grind→jump",
  "GrindFlow:Perfect": "MotionFluidityController.balance (|balance| < 0.2)",
  "GrindFlow:Continue": "grind loop continues",
  "AirControl::RotateInAir": "MotionFluidityController.lookAhead (air spin lead)",
  "AnimationLayer::LowerBody": "BlendStack per-channel masks (LOWER_BODY_CHANNELS)",
  "AnimationLayer::Facial": "ExpressionState hint passthrough (MotionFrame.expression)",
  "ExpressionState::Neutral": "MotionFrame.expression",
  "ExpressionState::Angry": "MotionFrame.expression",
  "ExpressionState::Shocked": "MotionFrame.expression (crash)",
  "ExpressionState::Laughing": "MotionFrame.expression",
};

/** Game Director clip IDs (VISION_AND_SPECS §4 Pod 4 "Required Animation Clips") -> clip ids here. */
export const SPEC_CLIP_IDS: Record<string, string> = {
  idle: "idle", walk: "walk", run: "run", push_skate: "push", cruise: "coast", sprint_tuck: "coast_tuck",
  turn_left: "turn_left", turn_right: "turn_right", powerslide: "powerslide", manual_balance: "manual_tail",
  jump_ollie: "jump", air_fall: "fall", land_clean: "land_soft", land_heavy: "land_heavy",
  trick_kickflip: "trick_kickflip", trick_360_spin: "trick_spin360", trick_indy_grab: "trick_grab", trick_heelflip: "trick_heelflip",
  grind_snap: "grind_snap", grind_5050: "grind_5050", grind_boardslide: "grind_boardslide",
  grind_balance_L: "grind_balance_L", grind_balance_R: "grind_balance_R", wallride_L: "wall_left", wallride_R: "wall_right",
  spray_wall: "spray", interact: "interact", celebrate: "celebrate", bail_fall: "crash_tumble", bail_recover: "crash_getup",
  npc_idle: "npc_idle", npc_walk: "npc_walk", npc_panic_run: "npc_panic_run", police_chase_run: "police_chase_run",
};

// ───────────────────────────── baking & sampling ─────────────────────────────

/** Contact ramp (s): IK weights ease in/out over this window so contacts never pop. */
export const CONTACT_RAMP = 0.08;
const smooth01 = (x: number) => { const t = x <= 0 ? 0 : x >= 1 ? 1 : x; return t * t * (3 - 2 * t); };

/** Smooth IK weight of a foot at time t (loops wrap). foot "board" counts for both feet. */
export function contactWeight(def: Pick<ClipDef, "contacts" | "duration" | "loop">, foot: "L" | "R", t: number, targets: ReadonlyArray<FootContact["target"]> = ["board", "rail", "wall", "ground"]): number {
  let w = 0;
  for (const c of def.contacts) {
    if (!c.ik || !targets.includes(c.target)) continue;
    if (c.foot !== foot && c.foot !== "board") continue;
    if (c.start <= 1e-6 && c.end >= def.duration - 1e-6) return 1;
    const shifts = def.loop ? [-def.duration, 0, def.duration] : [0];
    for (const sh of shifts) {
      const x = t + sh;
      let v: number;
      const ramp = c.ramp ?? CONTACT_RAMP;
      if (x < c.start) v = smooth01(1 - (c.start - x) / ramp);
      else if (x > c.end) v = smooth01(1 - (x - c.end) / ramp);
      else v = 1;
      if (!def.loop && c.start <= 1e-6 && x < c.start) v = 1;
      if (!def.loop && c.end >= def.duration - 1e-6 && x > c.end) v = 1;
      if (v > w) w = v;
    }
  }
  return w;
}

/** Contact surface per foot for a clip (null = no solve). Board/rail/wall feet use the deck plane. */
export function footSurface(def: Pick<ClipDef, "boardAttach" | "contacts" | "state">, foot: "L" | "R"): ContactSurface | null {
  if (def.boardAttach === "bike") return null; // pegs/pedals solved against the gear rig by Rigging lead's IK
  const mine = def.contacts.filter((c) => c.ik && (c.foot === foot || c.foot === "board"));
  if (mine.some((c) => c.target === "board" || c.target === "rail" || c.target === "wall")) return "board";
  if (mine.some((c) => c.target === "ground")) return def.state === "stride" ? "blade" : "ground";
  return null;
}
/** @deprecated use footSurface — kept for callers wanting one surface per clip. */
export function contactSurface(def: Pick<ClipDef, "boardAttach" | "contacts" | "state">): ContactSurface | null {
  return footSurface(def, "L") ?? footSurface(def, "R");
}

/** Author → contact-solved pose (feet pinned to board deck / ground / blade height). */
export function authoredPose(def: ClipDef, u: number): Pose {
  const p = def.author(u);
  const sL = footSurface(def, "L"), sR = footSurface(def, "R");
  if (!sL && !sR) return p;
  const t = u * def.duration;
  const tg = (s: ContactSurface | null): FootContact["target"][] => (s === "board" ? ["board", "rail", "wall"] : ["ground"]);
  const kb = kneeBiasAt(def, u);
  return solveContacts(p, sL ? contactWeight(def, "L", t, tg(sL)) : 0, sR ? contactWeight(def, "R", t, tg(sR)) : 0, sL ?? "board", sR ?? "board", kb ? { kneeMin: kb } : undefined);
}

/** Evaluate a clip's knee-bias envelope at normalized time u (0 outside the authored key range). */
export function kneeBiasAt(def: Pick<ClipDef, "kneeBias">, u: number): { L?: number; R?: number } | undefined {
  if (!def.kneeBias) return undefined;
  const ev = (keys?: Array<[number, number]>) => {
    if (!keys || !keys.length) return undefined;
    if (u < keys[0][0] || u > keys[keys.length - 1][0]) return 0;
    let i = 0;
    while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    const vm = i > 0 ? keys[i - 1] : keys[i], vp = i + 2 < keys.length ? keys[i + 2] : keys[i + 1];
    const s = t1 > t0 ? (u - t0) / (t1 - t0) : 0;
    const m0 = (v1 - vm[1]) * (t1 - t0) / Math.max(1e-9, keys[i + 1][0] - vm[0]);
    const m1 = (vp[1] - v0) * (t1 - t0) / Math.max(1e-9, vp[0] - t0);
    const s2 = s * s, s3 = s2 * s;
    return Math.max(0, (2 * s3 - 3 * s2 + 1) * v0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * v1 + (s3 - s2) * m1);
  };
  return { L: ev(def.kneeBias.L), R: ev(def.kneeBias.R) };
}


export const BAKE_RATE = 30; // Hz

export function bakeClip(def: ClipDef, rate = BAKE_RATE): BakedClip {
  const segs = Math.max(8, Math.round(def.duration * rate));
  const times: number[] = [];
  const values: number[][] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const v = poseToArray(authoredPose(def, def.loop && i === segs ? 0 : u)); // loops: exact wrap
    for (let c = 0; c < CHANNEL_COUNT; c++) { const [lo, hi] = JOINT_LIMITS[CHANNELS[c]]; v[c] = Math.min(hi, Math.max(lo, v[c])); } // authored keys never exceed rig limits
    times.push(u * def.duration);
    values.push(v);
  }
  const { author: _a, ...meta } = def;
  return { ...meta, sampleRate: segs / def.duration, times, values };
}

export function bakeClipLibrary(): BakedClip[] {
  return CLIP_DEFS.map((d) => bakeClip(d));
}

let cached: Map<string, BakedClip> | null = null;
export function clipLibrary(): Map<string, BakedClip> {
  if (!cached) cached = new Map(bakeClipLibrary().map((c) => [c.id, c]));
  return cached;
}

/** Load baked clips from parsed `animation-clips.json` (skips re-baking at runtime). */
export function loadClipLibrary(json: { clips: BakedClip[] }): Map<string, BakedClip> {
  cached = new Map(json.clips.map((c) => [c.id, c]));
  return cached;
}

/**
 * Sample a baked clip at time t (seconds) with uniform Catmull-Rom interpolation.
 * Loops wrap; one-shots clamp (hold last pose).
 */
export function sampleClip(clipData: BakedClip, t: number, out: number[] = new Array(CHANNEL_COUNT)): number[] {
  const n = clipData.times.length;
  const segs = n - 1;
  const d = clipData.duration;
  let u: number;
  if (clipData.loop) u = (((t % d) + d) % d) / d;
  else u = Math.min(Math.max(t / d, 0), 1);
  const x = u * segs;
  let i = Math.floor(x);
  if (i >= segs) i = segs - 1;
  const s = x - i;
  const V = clipData.values;
  const idx = (k: number) => {
    if (clipData.loop) return ((k % segs) + segs) % segs; // key[segs] == key[0]
    return Math.min(Math.max(k, 0), segs);
  };
  const p0 = V[idx(i - 1)], p1 = V[idx(i)], p2 = V[clipData.loop && i + 1 === segs ? segs : idx(i + 1)], p3 = V[idx(i + 2)];
  const s2 = s * s, s3 = s2 * s;
  for (let c = 0; c < CHANNEL_COUNT; c++) {
    const a = p1[c], b = p2[c];
    const m1 = (b - p0[c]) * 0.5, m2 = (p3[c] - a) * 0.5;
    out[c] = (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * m1 + (-2 * s3 + 3 * s2) * b + (s3 - s2) * m2;
  }
  return out;
}

/** rider.ts `pending` trick string → trick clip id. */
export function trickClipFor(pending: string): string {
  const p = pending.toUpperCase();
  if (p.includes("JET STREAM") || p.includes("BOOST DASH")) return "trick_jetstream";
  if (p.includes("MISTY") || p.includes("BIO") || p.includes("TOKYO") || p.includes("CYBER 360") || p.includes("WALL FLIP")) return "trick_misty";
  if (p.includes("UNITY") || p.includes("TAIL SPIN") || p.includes("FLATSPIN")) return "trick_unity";
  if (p.includes("LASER")) return "trick_laserflip";
  if (p.includes("360 FLIP") || p.includes("TRE")) return "trick_360flip";
  if (p.includes("HEEL")) return "trick_heelflip";
  if (p.includes("SHUV")) return "trick_shuvit";
  if (p.includes("GRAB") || p.includes("JAPAN") || p.includes("MELON") || p.includes("INDY") || p.includes("METHOD") || p.includes("STALEFISH")) return "trick_grab";
  if (p.includes("SPIN") || p.includes("CROSSOVER") || p === "360" || p === "180") return "trick_spin360";
  if (p.includes("SPECIAL") || p.includes("SIGNATURE")) return "trick_special";
  return "trick_kickflip";
}

export function clipsForState(state: MotionState): string[] {
  return CLIP_DEFS.filter((c) => c.state === state).map((c) => c.id);
}

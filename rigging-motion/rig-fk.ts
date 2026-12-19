/**
 * CyberSkate — minimal forward kinematics for the rider.ts demo rig
 * (Motion & Animation Fluidity Lead). Mirrors createRider() bone offsets so QA
 * and MotionFluidityController can measure foot-to-board / rail / ground
 * contact without three.js. Euler order XYZ (Three.js default).
 */
import type { Pose, Tri } from "./animation-clips.ts";

type M3 = number[]; // row-major 3x3

function eulerXYZ(e: Tri): M3 {
  const [x, y, z] = e;
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), ee = Math.cos(z), f = Math.sin(z);
  const ae = a * ee, af = a * f, be = b * ee, bf = b * f;
  return [
    c * ee, -c * f, d,
    af + be * d, ae - bf * d, -b * c,
    bf - ae * d, be + af * d, a * c,
  ];
}
function mul(A: M3, B: M3): M3 {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) o[r * 3 + k] = A[r * 3] * B[k] + A[r * 3 + 1] * B[3 + k] + A[r * 3 + 2] * B[6 + k];
  return o;
}
function apply(A: M3, v: Tri): Tri {
  return [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
}
const add = (a: Tri, b: Tri): Tri => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** rider.ts createRider() dimensions. */
export const RIG_DIMS = {
  thighOffsetL: [-0.12, -0.02, 0.06] as Tri,
  thighOffsetR: [0.12, -0.02, -0.08] as Tri,
  thighReach: 0.22 + 0.075 * 2,
  shinReach: 0.22 + 0.06 * 2,
  shoeOffsetZ: 0.02,
  soleBelowShoe: 0.05,
  boardHalfThickness: 0.025,
  bladeHeight: 0.07, // inline frame + wheel radius under the sole (socket_blade_*)
};

export type FootFK = { soleL: Tri; soleR: Tri; boardTop: number };

/** World (root-local, root rotation ignored) sole positions + board deck top height. */
export function footFK(p: Pose): FootFK {
  const hipM = eulerXYZ(p.hip);
  const hipP: Tri = [0, p.hipY, 0];
  const leg = (off: Tri, thigh: Tri, shin: number): Tri => {
    const tM = mul(hipM, eulerXYZ(thigh));
    const knee = add(add(hipP, apply(hipM, off)), apply(tM, [0, -RIG_DIMS.thighReach, 0]));
    const sM = mul(tM, eulerXYZ([shin, 0, 0]));
    const ankle = add(knee, apply(sM, [0, -RIG_DIMS.shinReach, RIG_DIMS.shoeOffsetZ]));
    const shoeM = mul(sM, eulerXYZ([-(thigh[0] + shin), 0, -thigh[2] * 0.6]));
    return add(ankle, apply(shoeM, [0, -RIG_DIMS.soleBelowShoe, 0.05]));
  };
  return {
    soleL: leg(RIG_DIMS.thighOffsetL, p.thighL, p.shinL),
    soleR: leg(RIG_DIMS.thighOffsetR, p.thighR, p.shinR),
    boardTop: p.boardY + p.boardOff[1] + RIG_DIMS.boardHalfThickness,
  };
}

function transpose(A: M3): M3 { return [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]; }

export type ContactSurface = "board" | "ground" | "blade";

/** Signed gap (m) between a sole and its contact surface (board deck plane in board-local space). */
export function soleGap(p: Pose, side: "L" | "R", surface: ContactSurface): number {
  const fk = footFK(p);
  const sole = side === "L" ? fk.soleL : fk.soleR;
  if (surface === "ground") return sole[1];
  if (surface === "blade") return sole[1] - RIG_DIMS.bladeHeight;
  const origin: Tri = [p.boardOff[0], p.boardY + p.boardOff[1], 0.06 + p.boardOff[2]];
  const local = apply(transpose(eulerXYZ(p.board)), [sole[0] - origin[0], sole[1] - origin[1], sole[2] - origin[2]]);
  return local[1] - RIG_DIMS.boardHalfThickness;
}

function withKnee(p: Pose, side: "L" | "R", dk: number): Pose {
  const q: Pose = { ...p, thighL: [...p.thighL] as Tri, thighR: [...p.thighR] as Tri };
  if (side === "L") { q.shinL = p.shinL + dk; q.thighL[0] = p.thighL[0] - dk * 0.5; }
  else { q.shinR = p.shinR + dk; q.thighR[0] = p.thighR[0] - dk * 0.5; }
  return q;
}

const SHIN_MAX = 2.55, THIGH_MIN = -2.15;

function kneePass(q: Pose, wL: number, wR: number, surf: (s: "L" | "R") => ContactSurface): Pose {
  for (const side of ["L", "R"] as const) {
    const w = side === "L" ? wL : wR;
    if (w <= 1e-4) continue;
    const shin = side === "L" ? q.shinL : q.shinR;
    const thighX = side === "L" ? q.thighL[0] : q.thighR[0];
    const target = 0; // full solve; the correction is then scaled by w (linear in w → no pop as contacts ramp)
    let lo = Math.max(-shin, 0.02 - shin), hi = Math.min(SHIN_MAX - shin, (thighX - THIGH_MIN) * 2);
    if (hi < lo) hi = lo;
    // gap increases with knee bend (leg shortens) — bisection on f(dk) = gap(dk) - target
    const f = (dk: number) => soleGap(withKnee(q, side, dk), side, surf(side)) - target;
    let flo = f(lo), fhi = f(hi);
    let dk = 0;
    if (flo >= 0) dk = lo; else if (fhi <= 0) dk = hi;
    else {
      for (let i = 0; i < 28; i++) {
        const mid = 0.5 * (lo + hi), fm = f(mid);
        if (fm > 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
      }
      dk = 0.5 * (lo + hi);
    }
    q = withKnee(q, side, dk * w);
  }
  return q;
}

/**
 * Contact solver: (1) pelvis height absorbs the weighted mean gap, (2) per-leg
 * knee bend (thigh compensates half) closes the residual by bisection.
 * Weights in [0,1] blend the correction so contacts ease in/out (no pops).
 */
export type SolveOptions = {
  /** Forward knee-bias pole: minimum knee flexion (rad) the solver may leave on each leg while the contact weight is ≥ 0.5. */
  kneeMin?: { L?: number; R?: number };
};

/** Knee-flex DOF: shin += dk, thigh x −= dk/2 (foot stays flat/oriented). */
export function withKneeFlex(p: Pose, side: "L" | "R", dk: number): Pose { return withKnee(p, side, dk); }

export function solveContacts(p: Pose, wL: number, wR: number, surface: ContactSurface, surfaceR: ContactSurface = surface, opts?: SolveOptions): Pose {
  if (wL <= 1e-4 && wR <= 1e-4) return p;
  const surf = (side: "L" | "R") => (side === "L" ? surface : surfaceR);
  const gL = soleGap(p, "L", surface), gR = soleGap(p, "R", surfaceR);
  const wsum = wL + wR;
  const meanGap = (gL * wL + gR * wR) / wsum;
  const pelvisW = Math.max(wL, wR);
  let q: Pose = { ...p, hipY: Math.min(1.05, Math.max(0.2, p.hipY - meanGap * pelvisW)) };
  // Up to 3 passes: knee solve, then drop the pelvis by any residual a fully extended leg could not close.
  for (let pass = 0; pass < 3; pass++) {
    q = kneePass(q, wL, wR, surf);
  let residual = 0;
    for (const side of ["L", "R"] as const) {
      const w = side === "L" ? wL : wR;
      if (w > 1e-4) residual = Math.max(residual, soleGap(q, side, surf(side)) * w);
    }
    if (residual < 1e-4) break;
    q = { ...q, hipY: Math.max(0.2, q.hipY - residual) };
  }
  if (opts?.kneeMin) q = applyKneeBias(q, wL, wR, surf, opts.kneeMin);
  return q;

}

/**
 * Knee-bias pole: for a leg whose solved knee flexion is below `kneeMin`, flex the knee (thigh compensates)
 * so the knee drives forward, then re-plant the pelvis (weighted mean gap) and re-solve the OTHER leg so both
 * feet stay on their surfaces. The biased leg's full solve is skipped in the re-pass (it would undo the bias).
 */
function applyKneeBias(q0: Pose, wL: number, wR: number, surf: (s: "L" | "R") => ContactSurface, kneeMin: { L?: number; R?: number }): Pose {
  let q: Pose = { ...q0, thighL: [...q0.thighL] as Tri, thighR: [...q0.thighR] as Tri };
  const biased: Array<"L" | "R"> = [];
  for (const side of ["L", "R"] as const) {
    const w = side === "L" ? wL : wR;
    const min = kneeMin[side];
    if (min === undefined || w < 0.5) continue;
    const shin = side === "L" ? q.shinL : q.shinR;
    if (shin >= min - 1e-6) continue;
    q = withKnee(q, side, min - shin);
    biased.push(side);
  }
  if (!biased.length) return q0;
  // Re-plant the pelvis with the biased knee(s) held: close the biased leg's gap (its length is fixed by the bias).
  for (let pass = 0; pass < 4; pass++) {
    let num = 0, den = 0;
    for (const side of biased) { num += soleGap(q, side, surf(side)); den++; }
    if (Math.abs(num) < 1e-5) break;
    q = { ...q, hipY: Math.min(1.05, Math.max(0.2, q.hipY - num / den)) };
  }
  // Re-solve the unbiased planted leg(s) against the new pelvis height.
  for (const side of ["L", "R"] as const) {
    if (biased.includes(side)) continue;
    const w = side === "L" ? wL : wR;
    if (w <= 1e-4) continue;
    q = kneePass(q, side === "L" ? 1 : 0, side === "R" ? 1 : 0, surf);
    void w;
  }
  return q;
}

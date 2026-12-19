// CyberSkate Pod 4 — analytical 2-bone IK with pole vector, soft reach, optional stretch,
// joint-limit clamping, end-effector orientation and target damping.
// Works on the engine-agnostic Rig (rigBuilder.ts); copy results to THREE via applyRigToThree().
import {
  type Vec3, type Quat, sub, add, scale, dot, cross, length, normalize, dist, clamp, qFromUnitVectors, qMul, qConj,
  qNormalize, qSlerp, qAxisAngle, mGetRotation, mGetTranslation, lerp3, halfLifeAlpha,
} from "./math.ts";
import type { Rig, RigBone } from "./rigTypes.ts";
import { bone, updateWorld, applyWorldDelta, clampToLimits, parentWorldQuat } from "./rigBuilder.ts";

export interface TwoBoneIKOptions {
  /** world-space pole position (knee/elbow points toward it) */
  pole?: Vec3;
  /** world-space pole direction relative to chain root, used if `pole` is absent */
  poleDir?: Vec3;
  /** 0..1 blend with the incoming (FK) pose */
  weight?: number;
  /** soft-IK zone as a fraction of full reach (0 = hard). Avoids knee "snap" near full extension. */
  softness?: number;
  /** allow stretching up to this factor (1 = no stretch). Applied by scaling child translations. */
  maxStretch?: number;
  /** world-space orientation the end bone should take (e.g. foot aligned to deck/rail normal) */
  endRotation?: Quat;
  endRotationWeight?: number;
  /** clamp root/mid/end to their joint limits after solving */
  clampLimits?: boolean;
  /** twist chain root so the mid joint bends about its local hinge axis (default: true if mid is a hinge) */
  alignHinge?: boolean;
}

export interface IKResult { reached: boolean; error: number; stretch: number; clamped: string[] }

const EPS = 1e-6;

/** Pure analytical solve: returns desired mid (knee/elbow) world position. */
export function solveTwoBonePositions(a: Vec3, target: Vec3, l1: number, l2: number, poleDir: Vec3, softness = 0) {
  const toT = sub(target, a);
  let d = length(toT);
  const dir = d > EPS ? scale(toT, 1 / d) : [0, -1, 0] as Vec3;
  const maxR = l1 + l2;
  const minR = Math.abs(l1 - l2) + 1e-4;
  // soft IK (Andy Ferguson style): ease the last part of the reach exponentially
  if (softness > 0) {
    const ds = maxR * (1 - softness);
    if (d > ds) {
      const soft = maxR * softness;
      d = ds + soft * (1 - Math.exp(-(d - ds) / soft));
    }
  }
  const dc = clamp(d, minR, maxR - 1e-5);
  const cosA = clamp((l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  let up = sub(poleDir, scale(dir, dot(poleDir, dir)));
  if (length(up) < EPS) up = Math.abs(dir[1]) < 0.9 ? cross(dir, [0, 1, 0]) : cross(dir, [1, 0, 0]);
  up = normalize(up);
  const mid = add(a, add(scale(dir, l1 * cosA), scale(up, l1 * sinA)));
  const end = add(a, scale(dir, dc));
  return { mid, end, reachable: d <= maxR + 1e-6 && d >= minR, effectiveDistance: dc };
}

/** Solve a 2-bone chain (rootBone -> midBone -> endBone) in place on the rig. */
export function solveTwoBoneIK(rig: Rig, rootName: string, midName: string, endName: string, target: Vec3, opts: TwoBoneIKOptions = {}): IKResult {
  const rb = bone(rig, rootName), mb = bone(rig, midName), eb = bone(rig, endName);
  const weight = opts.weight ?? 1;
  const fkRoot = rb.q, fkMid = mb.q, fkEnd = eb.q;
  updateWorld(rig);
  const a = mGetTranslation(rb.world), b = mGetTranslation(mb.world), c = mGetTranslation(eb.world);
  let l1 = dist(a, b), l2 = dist(b, c);
  let stretch = 1;
  const maxStretch = opts.maxStretch ?? 1;
  const reach = dist(a, target);
  if (maxStretch > 1 && reach > l1 + l2) {
    stretch = Math.min(maxStretch, reach / (l1 + l2));
    mb.t = scale(normalize(mb.restT), length(mb.restT) * stretch);
    eb.t = scale(normalize(eb.restT), length(eb.restT) * stretch);
    l1 *= stretch; l2 *= stretch;
    updateWorld(rig);
  }
  const poleDir = opts.pole ? sub(opts.pole, a) : opts.poleDir ?? sub(b, a); // default: keep current bend plane
  const sol = solveTwoBonePositions(a, target, l1, l2, poleDir, opts.softness ?? 0);

  // 1) aim root so that mid lands on sol.mid
  applyWorldDelta(rig, rb, qFromUnitVectors(normalize(sub(b, a)), normalize(sub(sol.mid, a))));
  updateWorld(rig);
  // 1b) twist the root about its aim axis so the mid joint's hinge axis is perpendicular to the
  //     solved bend plane -> the knee/elbow solves as a pure hinge (no illegal sideways bend).
  if (opts.alignHinge ?? (mb.limits?.hinge === "x")) {
    const n = cross(sub(sol.mid, a), sub(sol.end, sol.mid));
    if (length(n) > 1e-8) {
      const xr = mb.limits ? mb.limits.x : [0, 1];
      const sign = xr[0] + xr[1] < 0 ? -1 : 1;
      const want = scale(normalize(n), sign);
      const d = normalize(sub(sol.mid, a));
      const hingeWorld = rotateByQuat(mGetRotation(mb.world), [1, 0, 0]);
      const h = normalize(sub(hingeWorld, scale(d, dot(hingeWorld, d))));
      const w = normalize(sub(want, scale(d, dot(want, d))));
      const ang = Math.atan2(dot(cross(h, w), d), dot(h, w));
      if (Math.abs(ang) > 1e-7) { applyWorldDelta(rig, rb, qAxisAngle(d, ang)); updateWorld(rig); }
    }
  }
  // 2) aim mid so that end lands on target
  const b2 = mGetTranslation(mb.world), c2 = mGetTranslation(eb.world);
  applyWorldDelta(rig, mb, qFromUnitVectors(normalize(sub(c2, b2)), normalize(sub(sol.end, b2))));
  updateWorld(rig);
  // 3) end effector orientation
  if (opts.endRotation) {
    const pw = parentWorldQuat(rig, eb);
    const want = qNormalize(qMul(qConj(pw), opts.endRotation));
    eb.q = qSlerp(eb.q, want, opts.endRotationWeight ?? 1);
  }
  const clamped: string[] = [];
  if (opts.clampLimits) for (const x of [rb, mb, eb]) if (clampToLimits(x)) clamped.push(x.name);
  if (weight < 1) { rb.q = qSlerp(fkRoot, rb.q, weight); mb.q = qSlerp(fkMid, mb.q, weight); eb.q = qSlerp(fkEnd, eb.q, weight); }
  updateWorld(rig);
  const err = dist(mGetTranslation(eb.world), target);
  return { reached: sol.reachable && err < 2e-3, error: err, stretch, clamped };
}

/** Restore stretched translations to rest (call each frame before solving if stretch is used). */
export function resetStretch(rig: Rig, names: string[]): void {
  for (const n of names) { const b = bone(rig, n); b.t = [...b.restT] as Vec3; }
}

/** Frame-rate independent target damping (critically-damped style half-life smoothing). */
export class TargetSmoother {
  private value: Vec3 | null = null;
  halfLife: number;
  constructor(halfLife = 0.05) { this.halfLife = halfLife; }
  update(target: Vec3, dt: number): Vec3 {
    if (!this.value) this.value = [...target] as Vec3;
    else this.value = lerp3(this.value, target, halfLifeAlpha(dt, this.halfLife));
    return this.value;
  }
  snap(v: Vec3): void { this.value = [...v] as Vec3; }
}

/** Character-space pole helper: returns a world pole point in front of/behind the joint. */
export function poleFromCharacter(rig: Rig, chainRoot: string, characterDir: Vec3, distance = 0.5): Vec3 {
  const rootQ = mGetRotation(rig.bones[0].world);
  const a = mGetTranslation(bone(rig, chainRoot).world);
  const d = normalize(rotateByQuat(rootQ, characterDir));
  return add(a, scale(d, distance));
}
function rotateByQuat(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q;
  const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}

export type { RigBone };

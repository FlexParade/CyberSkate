// CyberSkate Pod 4 — secondary motion (hair / cloth / accessory spring chains).
// Verlet tail particles with stiffness-to-rest, damping, gravity, parent-motion drag, per-bone max
// swing angle and capsule-ish sphere colliders on body bones. Deterministic & frame-rate aware.
import { type Vec3, add, sub, scale, normalize, length, dot, mGetTranslation, mGetRotation, qRotate, qFromUnitVectors, DEG, mTransformPoint } from "./math.ts";
import type { Rig, RigBone } from "./rigTypes.ts";
import { updateWorld, applyWorldDelta } from "./rigBuilder.ts";

const COLLIDER_RADIUS: Record<string, number> = { hips: 0.15, chest: 0.17, head: 0.13, thighL: 0.09, thighR: 0.09, shinL: 0.065, shinR: 0.065 };

interface Particle { bone: number; p: Vec3; prev: Vec3 }

export class SecondaryMotion {
  rig: Rig;
  particles: Particle[] = [];
  wind: Vec3 = [0, 0, 0];
  constructor(rig: Rig) {
    this.rig = rig;
    updateWorld(rig);
    for (const b of rig.bones) if (b.spring && b.tail) {
      const tip = mTransformPoint(b.world, b.tail);
      this.particles.push({ bone: b.index, p: tip, prev: tip });
    }
  }
  get boneCount(): number { return this.particles.length; }

  /** Reset tails to the current pose (teleports, cutscenes, respawn). */
  reset(): void {
    updateWorld(this.rig);
    for (const pt of this.particles) { const b = this.rig.bones[pt.bone]; pt.p = mTransformPoint(b.world, b.tail!); pt.prev = pt.p; }
  }

  /** Step after animation + IK; substeps keep 30-144 Hz stable. */
  update(dt: number, substeps = 2): { maxAngleDeg: number } {
    const h = Math.min(dt, 1 / 20) / substeps;
    let maxAngle = 0;
    for (let s = 0; s < substeps; s++) {
      updateWorld(this.rig);
      for (const pt of this.particles) {
        const b = this.rig.bones[pt.bone];
        const sp = b.spring!;
        const head = mGetTranslation(b.world);
        // rest tip in current parent frame (bone's own rotation removed -> use parent * restQ)
        const parentQ = b.parentIndex >= 0 ? mGetRotation(this.rig.bones[b.parentIndex].world) : [0, 0, 0, 1] as [number, number, number, number];
        const restDir = normalize(qRotate(parentQ, qRotate(b.restQ, b.tail!)));
        const segLen = length(b.tail!);
        const restTip = add(head, scale(restDir, segLen));
        const vel = scale(sub(pt.p, pt.prev), 1 - sp.damping);
        let next = add(pt.p, vel);
        next = add(next, scale(sub(restTip, next), sp.stiffness));
        next = add(next, scale([0, -9.81 * sp.gravity * h * h, 0], 1));
        next = add(next, scale(this.wind, sp.windInfluence * h * h));
        // length constraint
        let dir = normalize(sub(next, head));
        next = add(head, scale(dir, segLen));
        // body colliders
        for (const cName of b.colliders ?? []) {
          const ci = this.rig.byName.get(cName);
          if (ci == null) continue;
          const cb = this.rig.bones[ci];
          const r = (COLLIDER_RADIUS[cName] ?? 0.08) * this.rig.uniformScale;
          // sample sphere at the collider bone's midpoint (toward its first child)
          const cpos = cName.startsWith("thigh") || cName.startsWith("shin") ? mTransformPoint(cb.world, [0, -cb.length * 0.5, 0]) : cName === "chest" ? mTransformPoint(cb.world, [0, 0.2 * this.rig.uniformScale, 0]) : mGetTranslation(cb.world);
          const d = sub(next, cpos);
          const dl = length(d);
          if (dl < r && dl > 1e-6) next = add(cpos, scale(d, r / dl));
        }
        dir = normalize(sub(next, head));
        // swing limit (applied last so colliders can never push past it) vs rest direction
        const ang = Math.acos(Math.max(-1, Math.min(1, dot(dir, restDir))));
        const maxA = sp.maxAngleDeg * DEG;
        if (ang > maxA) {
          const axisPerp = normalize(sub(dir, scale(restDir, dot(dir, restDir))));
          dir = normalize(add(scale(restDir, Math.cos(maxA)), scale(axisPerp, Math.sin(maxA))));
        }
        next = add(head, scale(dir, segLen));
        pt.prev = pt.p;
        pt.p = next;
        // orient bone toward particle
        const curDir = normalize(qRotate(mGetRotation(b.world), b.tail!));
        applyWorldDelta(this.rig, b, qFromUnitVectors(curDir, dir));
        updateWorld(this.rig);
        maxAngle = Math.max(maxAngle, Math.acos(Math.max(-1, Math.min(1, dot(dir, restDir)))) / DEG);
      }
    }
    return { maxAngleDeg: maxAngle };
  }
}
export type { RigBone };

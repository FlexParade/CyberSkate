// CyberSkate Pod 4 — foot/hand planting & stance solver for all 6 gear classes (+ ebike variant).
// Produces world-space IK targets (ankle = shoe bone, wrist = hand bone), poles, hips target and
// gear detach/ragdoll flags; applyStance() drives the rig with ikSolver.ts.
import {
  type Vec3, type Quat, add, sub, scale, dot, cross, normalize, length, dist, qAxisAngle, qMul, qRotate, qFromEulerXYZ,
  mGetRotation, mGetTranslation, mInvertAffine, mTransformPoint, mCompose, DEG, clamp,
} from "./math.ts";
import type { SkeletonSpec, Rig, Side, GearRigId, StanceName } from "./rigTypes.ts";
import { bone, updateWorld, worldPos, applyWorldDelta, clampToLimits } from "./rigBuilder.ts";
import { solveTwoBoneIK, type IKResult } from "./ikSolver.ts";

export interface Pose { position: Vec3; rotation: Quat }

export type RideState =
  | "ride" | "push" | "ollie_crouch" | "ollie_pop" | "air" | "grab" | "manual" | "land"
  | "grind_5050" | "grind_boardslide" | "wallride" | "bail" | "carry" | "back"
  | "stride" | "carve" | "grind_soul" | "grind_royale"
  | "walk" | "run" | "grind_soap" | "heel_roll"
  | "lean" | "wheelie" | "pedal" | "stand_pedal" | "bank" | "dive";

export interface StanceInput {
  gear: GearRigId;
  state: RideState;
  stance?: StanceName;            // skateboard/cyber_board (regular | goofy | demo_forward)
  frontFoot?: Side;               // blades/grind shoes lead foot for grinds (default from stance)
  gearWorld: Pose;                // board_root / bike_root / broom_root world pose. Foot gear: character ground pose.
  groundNormal?: Vec3;            // slope/ramp normal (default +Y)
  railPoint?: Vec3; railDir?: Vec3; // rail top point under rider + unit direction of travel along rail
  wallNormal?: Vec3;
  crouch?: number;                // 0..1 ollie/landing compression
  pop?: number;                   // 0..1 ollie pop progress
  phase?: number;                 // radians: push / stride / pedal phase
  carve?: number;                 // -1..1 lean into turn (blades/board)
  steerRad?: number;              // bike handlebar steer
  grab?: "grab_indy" | "grab_melon" | "grab_nose" | "grab_tail";
  hoverTime?: number;             // cyber_board bob clock
}

export interface LimbTarget { position: Vec3; rotation: Quat; weight: number; pole: Vec3; contact?: Vec3 }
export interface StanceOutput {
  feet: Record<Side, LimbTarget>;
  hands: Partial<Record<Side, LimbTarget>>;
  hipsTarget: Vec3;
  rootPose: Pose;           // where to place the rider root this frame
  bodyYawDeg: number;
  /** chest forward lean (negative = forward in canonical -Z-forward frame) */
  torsoPitchDeg: number;
  gearDetached: boolean;
  ragdoll: boolean;
  boardPose?: Pose;         // (board classes) resolved board pose for grind/wall states
}

const UP: Vec3 = [0, 1, 0];

/** Quaternion whose +Y = normal and -Z = forward (projected). Canonical facing is -Z. */
export function alignToSurface(normal: Vec3, forward: Vec3): Quat {
  const y = normalize(normal);
  let f = sub(forward, scale(y, dot(forward, y)));
  if (length(f) < 1e-6) f = Math.abs(y[2]) < 0.9 ? [0, 0, -1] : [1, 0, 0];
  const zAxis = scale(normalize(f), -1); // +Z = backward
  const xAxis = normalize(cross(y, zAxis));
  const z2 = cross(xAxis, y);
  const m = [xAxis[0], xAxis[1], xAxis[2], 0, y[0], y[1], y[2], 0, z2[0], z2[1], z2[2], 0, 0, 0, 0, 1];
  return mGetRotation(m);
}

/** World position of a gear bone (gear rigs have translation-only rest poses). */
export function gearBoneWorld(spec: SkeletonSpec, gear: GearRigId, boneName: string, gearWorld: Pose, localExtra?: (name: string, t: Vec3) => Vec3): Vec3 {
  const bones = spec.gearRigs[gear].bones;
  let b = bones.find((x) => x.name === boneName);
  if (!b) throw new Error(`gear ${gear} has no bone ${boneName}`);
  let p: Vec3 = [0, 0, 0];
  while (b) {
    const t = localExtra ? localExtra(b.name, b.t) : b.t;
    p = add(p, t);
    b = b.parent ? bones.find((x) => x.name === b!.parent) : undefined;
  }
  return add(gearWorld.position, qRotate(gearWorld.rotation, p));
}

/** Deck pitch/roll/height conformity from a height field sampled at the 4 wheel contacts. */
export function conformBoard(spec: SkeletonSpec, gear: "skateboard" | "cyber_board", center: Vec3, yawRad: number, heightAt: (x: number, z: number) => number): Pose {
  const yawQ = qAxisAngle(UP, yawRad);
  const c = spec.gearRigs[gear].contacts as { wheelbase?: number; track?: number };
  const hb = (c.wheelbase ?? 0.6) / 2, ht = (c.track ?? 0.22) / 2;
  const pts = ([[-ht, -hb], [ht, -hb], [-ht, hb], [ht, hb]] as const).map(([x, z]) => {
    const w = add(center, qRotate(yawQ, [x, 0, z]));
    return [w[0], heightAt(w[0], w[2]), w[2]] as Vec3;
  });
  const [fl, fr, bl, br] = pts;
  let n = normalize(cross(sub(br, fl), sub(fr, bl)));
  if (n[1] < 0) n = scale(n, -1);
  const mid = scale(add(add(fl, fr), add(bl, br)), 0.25);
  const fwd = qRotate(yawQ, [0, 0, -1]);
  return { position: mid, rotation: alignToSurface(n, fwd) };
}

/** Board pose locked onto a rail for 50-50 (along) or boardslide (perpendicular). */
export function boardOnRail(spec: SkeletonSpec, gear: "skateboard" | "cyber_board", railPoint: Vec3, railDir: Vec3, mode: "grind_5050" | "grind_boardslide", up: Vec3 = UP): Pose {
  const deck = spec.gearRigs[gear].bones.find((b) => b.name === "deck")!.t[1];
  const contactY = mode === "grind_5050" ? (gear === "skateboard" ? 0.045 : deck - 0.155) : deck - 0.025;
  const dir = normalize(railDir);
  const fwd = mode === "grind_5050" ? dir : normalize(cross(up, dir));
  const rot = alignToSurface(up, fwd);
  return { position: sub(railPoint, scale(qRotate(rot, UP), contactY)), rotation: rot };
}

function surfaceFrame(gearWorld: Pose) {
  return { up: qRotate(gearWorld.rotation, UP), fwd: qRotate(gearWorld.rotation, [0, 0, -1]), right: qRotate(gearWorld.rotation, [1, 0, 0]) };
}

/** Core solver: compute world-space targets for the requested gear/state. */
export function solveStance(spec: SkeletonSpec, rig: Rig, input: StanceInput): StanceOutput {
  const s = rig.uniformScale;
  const legLen = (bone(rig, "shinL").restT[1] + bone(rig, "shoeL").restT[1]) * -1; // thigh+shin lengths
  const ankleH = spec.baseProportions.ankleHeight * s;
  const hipsAboveAnkle = -(bone(rig, "thighL").restT[1] + bone(rig, "shinL").restT[1] + bone(rig, "shoeL").restT[1]);
  const gearId = input.gear;
  const profile = spec.gearProfiles[gearId];
  const stanceName: StanceName = input.stance ?? "regular";
  const crouch = clamp(input.crouch ?? 0, 0, 1);
  const pop = clamp(input.pop ?? 0, 0, 1);
  const phase = input.phase ?? 0;
  let gearWorld = input.gearWorld;
  let boardPose: Pose | undefined;
  const isBoard = gearId === "skateboard" || gearId === "cyber_board";

  // Resolve board pose for grind / wall states
  if (isBoard && (input.state === "grind_5050" || input.state === "grind_boardslide") && input.railPoint && input.railDir) {
    gearWorld = boardOnRail(spec, gearId, input.railPoint, input.railDir, input.state);
    boardPose = gearWorld;
  } else if (isBoard && input.state === "wallride" && input.wallNormal) {
    const travel = qRotate(gearWorld.rotation, [0, 0, -1]);
    gearWorld = { position: gearWorld.position, rotation: alignToSurface(input.wallNormal, travel) };
    boardPose = gearWorld;
  } else if (isBoard && input.state === "ollie_pop") {
    // tail strike: pitch nose up around the rear truck
    const pitch = Math.sin(pop * Math.PI) * 22 * DEG;
    const right = qRotate(gearWorld.rotation, [1, 0, 0]);
    const pivot = gearBoneWorld(spec, gearId, "truck_b", gearWorld);
    const q = qAxisAngle(right, pitch);
    gearWorld = { position: add(pivot, qRotate(q, sub(gearWorld.position, pivot))), rotation: qMul(q, gearWorld.rotation) };
    boardPose = gearWorld;
  }
  if (gearId === "cyber_board") {
    const bob = Math.sin((input.hoverTime ?? 0) * 4) * 0.012;
    const up = qRotate(gearWorld.rotation, UP);
    gearWorld = { position: add(gearWorld.position, scale(up, bob)), rotation: gearWorld.rotation };
    boardPose = gearWorld;
  }
  const F = surfaceFrame(gearWorld);
  const groundN = normalize(input.groundNormal ?? F.up);
  const feet = {} as Record<Side, LimbTarget>;
  const hands: Partial<Record<Side, LimbTarget>> = {};
  let bodyYawDeg = 0;
  let hipsTarget: Vec3;
  let rootPose: Pose = { position: gearWorld.position, rotation: gearWorld.rotation };
  let gearDetached = false;
  let ragdoll = false;
  const kneePole = (ankle: Vec3, dirF: Vec3, out: Vec3 = [0, 0, 0]) => add(add(ankle, scale(dirF, 0.6)), add(scale(F.up, legLen * 0.6), out));

  const footAt = (contact: Vec3, n: Vec3, toeDir: Vec3, weight = 1, outward: Vec3 = [0, 0, 0]): LimbTarget => {
    const pos = add(contact, scale(n, ankleH));
    const rot = alignToSurface(n, toeDir);
    return { position: pos, rotation: rot, weight, pole: kneePole(pos, normalize(sub(toeDir, scale(n, dot(toeDir, n)))), outward), contact };
  };

  if (isBoard) {
    const deckTop = (spec.gearRigs[gearId].contacts as { deckTopY: number }).deckTopY;
    const st = profile.stances?.[stanceName] ?? spec.gearProfiles.skateboard.stances![stanceName];
    bodyYawDeg = st.bodyYawDeg;
    for (const side of ["L", "R"] as Side[]) {
      const local = [...st.feet[side]] as Vec3;
      local[1] = deckTop;
      const isFront = side === st.frontFoot;
      if (input.state === "ollie_pop" && isFront) local[2] -= 0.13 * pop; // front foot slides to the nose
      const contact = add(gearWorld.position, qRotate(gearWorld.rotation, local));
      const yaw = st.footYawDeg[side] * DEG;
      const toe = qRotate(qMul(gearWorld.rotation, qAxisAngle(UP, yaw)), [0, 0, -1]);
      const facing = qRotate(qMul(gearWorld.rotation, qAxisAngle(UP, bodyYawDeg * DEG)), [0, 0, -1]);
      feet[side] = footAt(contact, F.up, toe, 1, scale(facing, 0.0));
      feet[side].pole = add(feet[side].position, add(scale(facing, 0.6), scale(F.up, legLen * 0.6)));
    }
    if (input.state === "push") {
      // back foot leaves the deck and strokes the ground beside the board
      const back: Side = st.frontFoot === "L" ? "R" : "L";
      const sideSign = back === "R" ? 1 : -1;
      const swing = Math.sin(phase);
      const ground = add(gearWorld.position, qRotate(gearWorld.rotation, [sideSign * 0.2, 0, 0.05 + swing * 0.3]));
      const lift = Math.max(0, Math.cos(phase)) * 0.06;
      feet[back] = footAt(add(ground, scale(F.up, lift)), groundN, F.fwd, 1);
    }
    if (input.state === "grab" && input.grab) {
      const toeEdgeX = bodyYawDeg >= 0 ? -0.15 : 0.15;
      const local: Record<string, Vec3> = { grab_indy: [toeEdgeX, deckTop, 0], grab_melon: [-toeEdgeX, deckTop, 0], grab_nose: [0, deckTop, -0.45], grab_tail: [0, deckTop, 0.45] };
      const hand: Side = input.grab === "grab_melon" || input.grab === "grab_nose" ? (st.frontFoot === "L" ? "L" : "R") : (st.frontFoot === "L" ? "R" : "L");
      const pos = add(gearWorld.position, qRotate(gearWorld.rotation, local[input.grab]));
      hands[hand] = { position: pos, rotation: alignToSurface(scale(F.up, -1), F.fwd), weight: 1, pole: add(pos, add(scale(F.up, 0.4), scale(F.right, hand === "L" ? -0.3 : 0.3))) };
    }
    if (input.state === "bail") {
      gearDetached = true; ragdoll = true;
      for (const side of ["L", "R"] as Side[]) feet[side].weight = 0;
    }
    if (input.state === "carry" || input.state === "back") {
      gearDetached = false;
      for (const side of ["L", "R"] as Side[]) {
        const x = side === "L" ? -0.12 * s : 0.12 * s;
        const contact = add(input.gearWorld.position, qRotate(input.gearWorld.rotation, [x, 0, 0]));
        feet[side] = footAt(contact, groundN, qRotate(input.gearWorld.rotation, [0, 0, -1]));
      }
      bodyYawDeg = 0;
      rootPose = input.gearWorld;
    } else {
      rootPose = { position: add(gearWorld.position, scale(F.up, deckTop)), rotation: gearWorld.rotation };
    }
    let mid = scale(add(feet.L.position, feet.R.position), 0.5);
    let bend = input.state === "carry" || input.state === "back" ? 0.02 : 0.06 + 0.3 * crouch - 0.04 * pop;
    if (input.state === "grab") bend = 0.5 + 0.2 * crouch; // tucked knees, board pulled up to the body
    if (input.state === "push") { mid = add(feet[st.frontFoot].position, scale(F.right, 0)); bend = 0.2; }
    hipsTarget = add(mid, scale(F.up, hipsAboveAnkle * (1 - bend)));
    if (input.state === "bail") hipsTarget = add(mid, scale(F.up, hipsAboveAnkle * 0.6));
  } else if (gearId === "inline_skates" || gearId === "grind_shoes") {
    const lift = (spec.gearRigs[gearId].contacts as { soleLift: number }).soleLift;
    const prof = spec.gearProfiles[gearId];
    const strideCfg = (prof.stride as { pushAngleDeg: number; strideWidth: number; strideLength: number; liftHeight: number }) ?? { pushAngleDeg: 0, strideWidth: 0.22, strideLength: 0.5, liftHeight: 0.1 };
    const lead: Side = input.frontFoot ?? (stanceName === "goofy" ? "R" : "L");
    const grindState = input.state === "grind_soul" || input.state === "grind_royale" || input.state === "grind_soap";
    if (grindState && input.railPoint && input.railDir) {
      const dir = normalize(input.railDir);
      const up = UP;
      const across = normalize(cross(up, dir));
      for (const side of ["L", "R"] as Side[]) {
        const isLead = side === lead;
        const along = isLead ? 0.17 * s : -0.17 * s;
        let toe = across;
        if (input.state === "grind_soul" && !isLead) toe = normalize(add(dir, across)); // soul foot turned 45°
        if (side === "L") toe = scale(toe, -1);
        const plateOffset = gearId === "grind_shoes" ? 0.05 * s : 0.0;
        const contact = add(add(input.railPoint, scale(dir, along)), scale(toe, -plateOffset));
        feet[side] = footAt(add(contact, scale(up, lift)), up, toe, 1, scale(dir, 0));
        feet[side].pole = add(feet[side].position, add(scale(dir, isLead ? 0.6 : -0.2), scale(up, 0.5)));
      }
      bodyYawDeg = lead === "L" ? -90 : 90;
      rootPose = { position: add(input.railPoint, scale(up, lift)), rotation: alignToSurface(up, dir) };
      const mid = scale(add(feet.L.position, feet.R.position), 0.5);
      hipsTarget = add(mid, scale(up, hipsAboveAnkle * (0.86 - 0.2 * crouch)));
    } else {
      const n = input.state === "wallride" && input.wallNormal ? normalize(input.wallNormal) : groundN;
      const base = input.gearWorld;
      const fwd = normalize(sub(qRotate(base.rotation, [0, 0, -1]), scale(n, dot(qRotate(base.rotation, [0, 0, -1]), n))));
      const right = normalize(cross(fwd, n));
      const striding = input.state === "stride" || input.state === "walk" || input.state === "run";
      const carve = clamp(input.carve ?? 0, -1, 1);
      for (const side of ["L", "R"] as Side[]) {
        const sgn = side === "L" ? -1 : 1;
        const ph = phase + (side === "L" ? 0 : Math.PI);
        let x = sgn * strideCfg.strideWidth * 0.5 * s;
        let z = 0;
        let y = 0;
        let toe = fwd;
        if (striding) {
          const push = Math.sin(ph);
          if (gearId === "inline_skates") {
            x += sgn * Math.max(0, push) * strideCfg.strideLength * 0.5 * Math.sin(strideCfg.pushAngleDeg * DEG) * s;
            z = -Math.cos(ph) * strideCfg.strideLength * 0.5 * s;
            toe = normalize(add(fwd, scale(right, sgn * Math.sin(strideCfg.pushAngleDeg * DEG) * 0.5)));
          } else {
            z = -Math.cos(ph) * strideCfg.strideLength * 0.5 * s;
          }
          y = Math.max(0, -push) * strideCfg.liftHeight * s;
        }
        if (input.state === "carve") {
          const inside = (carve > 0 && side === "R") || (carve < 0 && side === "L");
          z = inside ? -0.12 * s : 0.08 * s;
          x += -carve * 0.05 * s;
        }
        if (input.state === "heel_roll" && side !== lead) z = 0.25 * s;
        const contact = add(add(add(base.position, scale(right, x)), scale(fwd, -z)), scale(n, y + lift));
        feet[side] = footAt(contact, n, toe, input.state === "bail" ? 0 : 1);
        if (input.state === "heel_roll") feet[side].rotation = qMul(qAxisAngle(right, 18 * DEG), feet[side].rotation);
      }
      const leanQ = qAxisAngle(fwd, -carve * 25 * DEG);
      rootPose = { position: add(base.position, scale(n, lift)), rotation: qMul(leanQ, alignToSurface(n, fwd)) };
      const mid = scale(add(feet.L.position, feet.R.position), 0.5);
      const bend = (gearId === "inline_skates" ? 0.1 : 0.03) + 0.3 * crouch + (input.state === "carve" ? 0.08 : 0);
      hipsTarget = add(add(mid, scale(n, hipsAboveAnkle * (1 - bend))), scale(right, -carve * 0.08));
      if (input.state === "bail") { ragdoll = true; gearDetached = false; }
    }
  } else if (gearId === "motorcycle" || gearId === "ebike") {
    const steer = input.steerRad ?? 0;
    const forkPos = spec.gearRigs[gearId].bones.find((b) => b.name === "fork")!.t;
    const crankPos = spec.gearRigs[gearId].bones.find((b) => b.name === "crank")?.t;
    // rotate handlebar subtree around fork axis (Y) and pedals around crank (X)
    const ex = (name: string, t: Vec3): Vec3 => {
      if (name === "grip_l" || name === "grip_r") return qRotate(qAxisAngle(UP, -steer), t);
      if ((name === "pedal_l" || name === "pedal_r") && crankPos) return qRotate(qAxisAngle([1, 0, 0], phase), t);
      return t;
    };
    void forkPos;
    const seat = gearBoneWorld(spec, gearId, "seat", gearWorld);
    const pedalMode = gearId === "ebike" && (input.state === "pedal" || input.state === "stand_pedal" || input.state === "ride");
    const feetBones = pedalMode ? { L: "pedal_l", R: "pedal_r" } : { L: "peg_l", R: "peg_r" };
    for (const side of ["L", "R"] as Side[]) {
      const c = gearBoneWorld(spec, gearId, feetBones[side], gearWorld, ex);
      feet[side] = footAt(sub(c, scale(F.up, ankleH * 0.2)), F.up, F.fwd, input.state === "bail" ? 0 : 1, scale(F.right, side === "L" ? -0.25 : 0.25));
      feet[side].pole = add(feet[side].position, add(scale(F.fwd, 0.6), add(scale(F.up, 0.5), scale(F.right, side === "L" ? -0.25 : 0.25))));
      const g = gearBoneWorld(spec, gearId, side === "L" ? "grip_l" : "grip_r", gearWorld, ex);
      hands[side] = { position: g, rotation: alignToSurface(F.fwd, scale(F.up, -1)), weight: input.state === "bail" ? 0 : 1, pole: add(g, add(scale(F.right, side === "L" ? -0.4 : 0.4), add(scale(F.up, -0.2), scale(F.fwd, -0.3)))) };
    }
    const standing = input.state === "stand_pedal" || input.state === "wheelie";
    hipsTarget = add(seat, scale(F.up, standing ? 0.18 : 0.06 * s));
    hipsTarget = add(hipsTarget, scale(F.fwd, input.state === "wheelie" ? 0.08 : 0));
    rootPose = { position: gearWorld.position, rotation: gearWorld.rotation };
    if (input.state === "bail") { gearDetached = true; ragdoll = true; }
  } else if (gearId === "broomstaff") {
    const riding = !(input.state === "carry" || input.state === "back");
    if (riding) {
      const saddle = gearBoneWorld(spec, "broomstaff", "saddle", gearWorld);
      for (const side of ["L", "R"] as Side[]) {
        const fr = gearBoneWorld(spec, "broomstaff", side === "L" ? "footrest_l" : "footrest_r", gearWorld);
        feet[side] = footAt(sub(fr, scale(F.up, ankleH)), F.up, F.fwd, input.state === "bail" ? 0 : 1);
        feet[side].pole = add(feet[side].position, add(scale(F.fwd, 0.6), add(scale(F.up, 0.4), scale(F.right, side === "L" ? -0.2 : 0.2))));
        const g = gearBoneWorld(spec, "broomstaff", side === "L" ? "grip_front" : "grip_rear", gearWorld);
        hands[side] = { position: add(g, scale(F.right, side === "L" ? -0.02 : 0.02)), rotation: alignToSurface(F.fwd, scale(F.up, -1)), weight: input.state === "bail" ? 0 : 1, pole: add(g, add(scale(F.right, side === "L" ? -0.4 : 0.4), scale(F.up, -0.3))) };
      }
      hipsTarget = add(saddle, scale(F.up, 0.06 * s));
      // rider root hangs below the saddle so the feet reach the footrests
      rootPose = { position: sub(saddle, scale(F.up, bone(rig, "hips").restT[1] - 0.06 * s)), rotation: gearWorld.rotation };
      if (input.state === "dive") hipsTarget = add(hipsTarget, scale(F.fwd, 0.05));
      if (input.state === "bail") { gearDetached = true; ragdoll = true; }
    } else {
      const base = input.gearWorld;
      const fwd = qRotate(base.rotation, [0, 0, -1]);
      for (const side of ["L", "R"] as Side[]) {
        const contact = add(base.position, qRotate(base.rotation, [side === "L" ? -0.12 * s : 0.12 * s, 0, 0]));
        feet[side] = footAt(contact, groundN, fwd);
      }
      rootPose = base;
      hipsTarget = add(base.position, scale(groundN, bone(rig, "hips").restT[1] * 0.99));
    }
  } else {
    throw new Error(`unsupported gear ${gearId}`);
  }

  const pitchByGear: Record<string, number> = { skateboard: -8, cyber_board: -8, inline_skates: -12, grind_shoes: -4, motorcycle: -35, ebike: -30, broomstaff: -40 };
  let torsoPitchDeg = (pitchByGear[gearId] ?? 0) - 20 * crouch;
  if ((gearId === "broomstaff" && (input.state === "carry" || input.state === "back")) || ((isBoard) && (input.state === "carry" || input.state === "back"))) torsoPitchDeg = -2;
  if (input.state === "stand_pedal" || input.state === "wheelie") torsoPitchDeg = -20;
  return { feet, hands, hipsTarget, rootPose, bodyYawDeg, torsoPitchDeg, gearDetached, ragdoll, boardPose };
}

export interface ApplyReport { legs: Record<Side, IKResult | null>; arms: Partial<Record<Side, IKResult>> }

/** Drive the rig: root pose, hips target, body yaw, then 2-bone IK for legs (and arms if targets). */
export function applyStance(rig: Rig, out: StanceOutput, opts: { clampLimits?: boolean; softness?: number } = {}): ApplyReport {
  const root = bone(rig, "root");
  root.t = [...out.rootPose.position] as Vec3;
  root.q = [...out.rootPose.rotation] as Quat;
  updateWorld(rig);
  const hips = bone(rig, "hips");
  const inv = mInvertAffine(root.world);
  hips.t = mTransformPoint(inv, out.hipsTarget);
  const yaw = out.bodyYawDeg * DEG;
  hips.q = qFromEulerXYZ(0, yaw * 0.9, 0);
  bone(rig, "chest").q = qFromEulerXYZ(out.torsoPitchDeg * DEG, -yaw * 0.3, 0);
  bone(rig, "head").q = qFromEulerXYZ(-out.torsoPitchDeg * 0.6 * DEG, -yaw * 0.55, 0);
  updateWorld(rig);
  reachAssist(rig, out);
  const legs: Record<Side, IKResult | null> = { L: null, R: null };
  for (const side of ["L", "R"] as Side[]) {
    const f = out.feet[side];
    if (f.weight <= 0) continue;
    legs[side] = solveTwoBoneIK(rig, `thigh${side}`, `shin${side}`, `shoe${side}`, f.position, { pole: f.pole, weight: f.weight, endRotation: f.rotation, softness: opts.softness ?? 0, clampLimits: opts.clampLimits });
  }
  const arms: Partial<Record<Side, IKResult>> = {};
  for (const side of ["L", "R"] as Side[]) {
    const h = out.hands[side];
    if (!h || h.weight <= 0) continue;
    arms[side] = solveTwoBoneIK(rig, `arm${side}`, `forearm${side}`, `hand${side}`, h.position, { pole: h.pole, weight: h.weight, softness: opts.softness ?? 0, clampLimits: opts.clampLimits });
  }
  return { legs, arms };
}

/**
 * Reach assist: when a weighted hand target is out of reach, bend the chest toward it (within joint
 * limits) and then drop/shift the hips (e.g. grabs, wheelies); when a foot target is out of reach,
 * move the hips toward it (deep strides, pushes). Keeps IK from hyper-extending/snapping.
 */
export function reachAssist(rig: Rig, out: StanceOutput, maxHipShift = 0.4): { hipShift: number; chestDeg: number } {
  const hips = bone(rig, "hips");
  const root = bone(rig, "root");
  const chest = bone(rig, "chest");
  const startHips = worldPos(rig, "hips");
  let chestDeg = 0;
  const moveHips = (delta: Vec3) => {
    const w = add(worldPos(rig, "hips"), delta);
    hips.t = mTransformPoint(mInvertAffine(root.world), w);
    updateWorld(rig);
  };
  const limbLen = (a: string, b: string, c: string) => dist(worldPos(rig, a), worldPos(rig, b)) + dist(worldPos(rig, b), worldPos(rig, c));
  for (let it = 0; it < 64; it++) {
    let worst = 0; let worstSide: Side | null = null;
    for (const side of ["L", "R"] as Side[]) {
      const h = out.hands[side];
      if (!h || h.weight <= 0) continue;
      const d = dist(worldPos(rig, `arm${side}`), h.position) - 0.985 * limbLen(`arm${side}`, `forearm${side}`, `hand${side}`);
      if (d > worst) { worst = d; worstSide = side; }
    }
    if (!worstSide) break;
    const h = out.hands[worstSide]!;
    let progressed = false;
    for (const torso of [chest, hips]) {
      const c = mGetTranslation(torso.world);
      const sh = sub(worldPos(rig, `arm${worstSide}`), c);
      const tg = sub(h.position, c);
      const axis = cross(sh, tg);
      if (length(axis) < 1e-8) continue;
      const before = torso.q;
      const ang = Math.min(worst / Math.max(length(sh), 1e-3), 8 * DEG);
      applyWorldDelta(rig, torso, qAxisAngle(normalize(axis), ang));
      clampToLimits(torso);
      updateWorld(rig);
      const after = dist(worldPos(rig, `arm${worstSide}`), h.position) - 0.985 * limbLen(`arm${worstSide}`, `forearm${worstSide}`, `hand${worstSide}`);
      if (after < worst - 1e-4) { chestDeg += ang / DEG; progressed = true; break; }
      torso.q = before; updateWorld(rig);
    }
    if (progressed) continue;
    if (dist(worldPos(rig, "hips"), startHips) >= maxHipShift) break;
    moveHips(scale(normalize(sub(h.position, worldPos(rig, `arm${worstSide}`))), Math.min(worst + 1e-3, 0.05)));
  }
  for (let it = 0; it < 12; it++) {
    let worst = 0; let dirW: Vec3 = [0, 0, 0];
    for (const side of ["L", "R"] as Side[]) {
      const f = out.feet[side];
      if (f.weight <= 0) continue;
      const hip = worldPos(rig, `thigh${side}`);
      const d = dist(hip, f.position) - 0.99 * limbLen(`thigh${side}`, `shin${side}`, `shoe${side}`);
      if (d > worst) { worst = d; dirW = normalize(sub(f.position, hip)); }
    }
    if (worst <= 0 || dist(worldPos(rig, "hips"), startHips) >= maxHipShift) break;
    moveHips(scale(dirW, worst + 1e-3));
  }
  return { hipShift: dist(worldPos(rig, "hips"), startHips), chestDeg };
}

export { worldPos, mGetTranslation, mCompose };

// ---------------------------------------------------------------------------
// Clip contacts[] -> footPlanting IK bridge (WebDemo GLB rider integration)
// ---------------------------------------------------------------------------

/** Contact target types authored in rigging-motion/animation-clips.ts `contacts[]`. */
export type ClipContactTarget = "board" | "rail" | "wall" | "ground" | "pedal" | "peg";

/** Structural match for `FootContact` in rigging-motion/animation-clips.ts (zero circular deps). */
export interface ClipFootContact {
  foot: "L" | "R" | "board";
  start: number;
  end: number;
  target: ClipContactTarget;
  ik: boolean;
  ramp?: number;
}

/** Structural match for `ClipDef` in rigging-motion/animation-clips.ts. */
export interface ClipContactsLike {
  id?: string;
  state?: string;
  duration: number;
  loop?: boolean;
  contacts: readonly ClipFootContact[];
}

export interface ClipContactEval {
  weight: number;
  target: ClipContactTarget | null;
}

export interface ClipFootPlantingInput extends Omit<StanceInput, "state"> {
  clip: ClipContactsLike;
  clipTime: number;
  /** Optional explicit RideState override; inferred from clip.state/target when omitted. */
  state?: RideState;
  /** Smoothstep edge ramp (seconds) when a contact omits `ramp` (default 0.05 s, matching animation-clips.ts). */
  defaultRamp?: number;
  clampLimits?: boolean;
  softness?: number;
}

export interface ClipFootPlantingResult {
  weightL: number;
  weightR: number;
  targetL: ClipContactTarget | null;
  targetR: ClipContactTarget | null;
  stance: StanceOutput;
  legs: Record<Side, IKResult | null>;
  /** World-space positions of skate, board, and neon-trail VFX sockets after IK. */
  sockets: Record<string, Vec3>;
}

const smoothstep01 = (u: number): number => {
  const c = clamp(u, 0, 1);
  return c * c * (3 - 2 * c);
};

/**
 * Evaluate smooth [0, 1] IK planting weight for one foot at `time` (seconds) over a clip's `contacts[]`.
 * Mirrors `contactWeight()` in animation-clips.ts with smoothstep edge ramps and loop wrap-around.
 */
export function evalClipContactWeight(
  clip: ClipContactsLike,
  foot: Side,
  time: number,
  defaultRamp = 0.05,
): ClipContactEval {
  const dur = clip.duration > 1e-6 ? clip.duration : 1;
  const t = clip.loop ? ((time % dur) + dur) % dur : clamp(time, 0, dur);
  let bestW = 0;
  let bestTarget: ClipContactTarget | null = null;
  for (const c of clip.contacts) {
    if (!c.ik) continue;
    if (c.foot !== foot && c.foot !== "board") continue;
    const r = c.ramp ?? defaultRamp;
    const s = c.start;
    const e = c.end;
    const coversAll = s <= 0 && e >= dur;
    let w = 0;
    if (coversAll) {
      w = 1;
    } else if (r <= 1e-6) {
      w = t >= s && t <= e ? 1 : 0;
    } else {
      const wIn = s <= 0 ? 1 : smoothstep01((t - (s - r)) / (2 * r));
      const wOut = e >= dur ? 1 : 1 - smoothstep01((t - (e - r)) / (2 * r));
      w = Math.min(wIn, wOut);
    }
    if (w > bestW) {
      bestW = w;
      bestTarget = c.target;
    }
  }
  return { weight: bestW, target: bestW > 1e-4 ? bestTarget : null };
}

function inferRideStateFromClip(clip: ClipContactsLike, gear: GearRigId, target: ClipContactTarget | null): RideState {
  const st = (clip.state ?? clip.id ?? "").toLowerCase();
  if (st.includes("crash") || st.includes("bail")) return "bail";
  if (st.includes("wall")) return "wallride";
  if (st.includes("grind")) {
    if (gear === "inline_skates") return "grind_soul";
    if (gear === "grind_shoes") return "grind_soap";
    return st.includes("board") ? "grind_boardslide" : "grind_5050";
  }
  if (st.includes("manual")) return "manual";
  if (st.includes("land")) return "land";
  if (st.includes("jump") || st.includes("ollie")) return "ollie_pop";
  if (st.includes("fall") || st.includes("air") || st.includes("trick") || st.includes("flip")) return target === "board" ? "ride" : "air";
  if (st.includes("grab")) return "grab";
  if (st.includes("push") || st.includes("stride")) {
    if (gear === "inline_skates") return "stride";
    if (gear === "grind_shoes") return "run";
    return "push";
  }
  if (st.includes("carve")) return "carve";
  if (st.includes("wheelie")) return "wheelie";
  if (target === "pedal") return "pedal";
  return "ride";
}

/**
 * Layer canonical 2-bone `footPlanting` IK smoothly over a GLB rider's clip `contacts[]` windows.
 * Preserves upper-body clip animation while blending left/right leg IK weights across contact edges
 * so feet lock cleanly to the deck/blades/ground/rail/wall/pedals/pegs without popping into air/tricks.
 */
export function applyFootPlantingOverClipContacts(
  rig: Rig,
  spec: SkeletonSpec,
  input: ClipFootPlantingInput,
): ClipFootPlantingResult {
  const defaultRamp = input.defaultRamp ?? 0.05;
  const evalL = evalClipContactWeight(input.clip, "L", input.clipTime, defaultRamp);
  const evalR = evalClipContactWeight(input.clip, "R", input.clipTime, defaultRamp);
  const primaryTarget = evalL.target ?? evalR.target;
  const state = input.state ?? inferRideStateFromClip(input.clip, input.gear, primaryTarget);

  const stance = solveStance(spec, rig, {
    ...input,
    state,
  });

  const weightL = clamp(stance.feet.L.weight * evalL.weight, 0, 1);
  const weightR = clamp(stance.feet.R.weight * evalR.weight, 0, 1);
  stance.feet.L.weight = weightL;
  stance.feet.R.weight = weightR;

  updateWorld(rig);
  const legs: Record<Side, IKResult | null> = { L: null, R: null };
  for (const side of ["L", "R"] as Side[]) {
    const f = stance.feet[side];
    if (f.weight <= 1e-4) continue;
    legs[side] = solveTwoBoneIK(rig, `thigh${side}`, `shin${side}`, `shoe${side}`, f.position, {
      pole: f.pole,
      weight: f.weight,
      endRotation: f.rotation,
      softness: input.softness ?? 0.04,
      clampLimits: input.clampLimits ?? true,
    });
  }
  updateWorld(rig);

  // Extract world positions for skate, board, and neon-trail VFX sockets
  const socketNames = [
    "socket_board", "socket_blade_L", "socket_blade_R", "socket_grind_L", "socket_grind_R",
    "socket_vfx_hand_L", "socket_vfx_hand_R", "socket_vfx_aura",
  ];
  const sockets: Record<string, Vec3> = {};
  for (const name of socketNames) {
    const s = spec.sockets.find((x) => x.name === name);
    if (!s || !rig.byName.has(s.parent)) continue;
    const pBone = bone(rig, s.parent);
    sockets[name] = mTransformPoint(pBone.world, s.translation);
  }
  // Neon-trail rear-heel & board-tail positions (matching NEON_TRAIL_SOCKETS in meshy-rig-core.mjs)
  if (rig.byName.has("shoeL")) sockets.socket_trail_L = mTransformPoint(bone(rig, "shoeL").world, [0, -0.06, 0.08]);
  if (rig.byName.has("shoeR")) sockets.socket_trail_R = mTransformPoint(bone(rig, "shoeR").world, [0, -0.06, 0.08]);
  if (rig.byName.has("root")) sockets.socket_trail_board = mTransformPoint(bone(rig, "root").world, [0, 0.09, 0.36]);

  return {
    weightL,
    weightR,
    targetL: evalL.target,
    targetR: evalR.target,
    stance,
    legs,
    sockets,
  };
}

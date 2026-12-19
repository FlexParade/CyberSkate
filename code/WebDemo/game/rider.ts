import * as THREE from "three";
// Pod 4 motion runtime (Motion & Animation Fluidity Lead): clips + blend-curves.ts transition matrix
// (spring/cubic easing only, grind/jump 0.06 s, land 0.08 s, cruise/turn/manual 0.12-0.18 s) + procedural
// banking/weight/secondary layers. Resolved by the "@studio-rig" Vite alias (vite.config.ts), typed in
// studio-rig.d.ts.
import {
  MotionFluidityController,
  applyToRig,
  type GearKind,
  type MotionFrame,
} from "@studio-rig/motion-fluidity.ts";
import { getTransition } from "@studio-rig/blend-curves.ts";
import skeletonSpec from "@studio-rig/skeleton-spec.json";
import { CEL_STYLE, createCelMaterial, createInkOutlineMaterial } from "./celShading";
import type { Sim } from "./sim";
export type RiderRig = {
  root: THREE.Group;
  hips: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  forearmL: THREE.Group;
  forearmR: THREE.Group;
  thighL: THREE.Group;
  thighR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
  shoeL: THREE.Object3D;
  shoeR: THREE.Object3D;
  /** v1.3.1 hand bones (children of forearmL/forearmR; demo L = rider's right, see DEMO_TO_CANONICAL). */
  handL: THREE.Group;
  handR: THREE.Group;
  /**
   * Procedural-rider sockets (rig_manifest / skeleton-spec names) mounted under handL/handR so gear and
   * VFX attach cleanly when no GLB is bound: socket_spraycan_R + socket_vfx_hand_R under handL (rider's
   * right hand), socket_vfx_hand_L under handR (rider's left hand).
   */
  sockets: Record<string, THREE.Object3D>;
  board: THREE.Group;
  wheels: THREE.Object3D[];
  /** Pod 4 MotionFluidityController driving this rig (one per character; see setRiderMotionCharacter). */
  motion: MotionFluidityController;
  /** Last frame produced by poseRider (state, clip, events, bank, secondary, bike...). */
  frame: MotionFrame | null;
  /** Audio/VFX hook: called once per poseRider with the motion events fired this frame (non-empty only). */
  onMotionEvents: ((events: string[], frame: MotionFrame) => void) | null;
  /** M4 loadout (game/loadout.ts): Pod 4 gear profile (motorcycle/ebike/cyber_board/grind_shoes...) + top speed. */
  motionExtra?: { gear: GearKind; maxSpeed: number };
};
const THIGH_R = 0.075;
const THIGH_L = 0.22;
const SHIN_R = 0.06;
const SHIN_L = 0.22;
const ARM_R = 0.05;
const ARM_L = 0.2;
function lambert(color: number, emissive = 0x000000, intensity = 0) {
  return createCelMaterial({ color, emissive, emissiveIntensity: intensity, rimStrength: 0.4 });
}
const ink = createInkOutlineMaterial(CEL_STYLE.outline.character, CEL_STYLE.inkColor);
function inked(mesh: THREE.Mesh, _amount = 0.055) {
  const shell = new THREE.Mesh(mesh.geometry, ink);
  shell.name = "__ink_proc";
  shell.userData.__inkOutline = true;
  mesh.add(shell);
  return mesh;
}
function bone(parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
function capsule(radius: number, length: number) {
  return new THREE.CapsuleGeometry(radius, length, 3, 6);
}
function hang(parent: THREE.Object3D, radius: number, length: number, material: THREE.Material) {
  const total = length + radius * 2;
  const mesh = new THREE.Mesh(capsule(radius, length), material);
  mesh.position.y = -total * 0.5;
  parent.add(mesh);
  inked(mesh, 0.07);
  return total;
}
function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  outline = true,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  if (outline) inked(mesh, 0.045);
  return mesh;
}
export function createRider(): RiderRig {
  const skin = lambert(0xe4b08a);
  const jacket = lambert(0x1c2838);
  const jacketLit = lambert(0x12343c, 0x3df0ff, 0.85);
  const pants = lambert(0x24182c);
  const accent = lambert(0x5a1838, 0xff3d8a, 0.55);
  const hair = lambert(0x140c12);
  const shoeMat = lambert(0xd8fbff, 0x3df0ff, 0.25);
  const deckMat = lambert(0x141820, 0x3df0ff, 0.2);
  const metal = lambert(0x8aa0b5);
  const root = new THREE.Group();
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 20),
    new THREE.MeshBasicMaterial({ color: 0x05050a, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.025;
  blob.name = "shadow";
  root.add(blob);
  const hips = bone(root, 0, 0.9, 0);
  box(hips, 0.34, 0.16, 0.22, pants, 0, 0, 0);
  box(hips, 0.36, 0.045, 0.23, accent, 0, 0.02, 0.01, false);
  const chest = bone(hips, 0, 0.12, 0);
  box(chest, 0.46, 0.42, 0.24, jacket, 0, 0.2, 0);
  box(chest, 0.48, 0.06, 0.26, jacketLit, 0, 0.36, 0, false);
  box(chest, 0.1, 0.16, 0.02, jacketLit, 0, 0.18, 0.13, false);
  const head = bone(chest, 0, 0.44, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), skin);
  skull.position.y = 0.15;
  head.add(skull);
  inked(skull, 0.04);
  const hairMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), hair);
  hairMesh.scale.set(1.08, 0.88, 1.15);
  hairMesh.position.set(0, 0.22, -0.04);
  head.add(hairMesh);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 6, 14), jacketLit);
  band.rotation.y = Math.PI / 2;
  band.position.y = 0.2;
  head.add(band);
  const earGeo = new THREE.SphereGeometry(0.045, 8, 6);
  const earL = new THREE.Mesh(earGeo, jacketLit);
  earL.position.set(-0.155, 0.16, 0);
  const earR = new THREE.Mesh(earGeo, jacketLit);
  earR.position.set(0.155, 0.16, 0);
  head.add(earL, earR);
  box(head, 0.24, 0.07, 0.05, jacketLit, 0, 0.155, 0.15, false);
  const armL = bone(chest, -0.34, 0.3, 0.06);
  const armReach = hang(armL, ARM_R, ARM_L, jacketLit);
  const forearmL = bone(armL, 0, -armReach, 0);
  const foreReach = hang(forearmL, 0.042, 0.18, skin);
  const handGeo = new THREE.SphereGeometry(0.045, 8, 6);
  const handL = bone(forearmL, 0, -foreReach, 0);
  handL.name = "handL";
  handL.add(new THREE.Mesh(handGeo, skin));
  const armR = bone(chest, 0.34, 0.3, 0.06);
  hang(armR, ARM_R, ARM_L, jacketLit);
  const forearmR = bone(armR, 0, -armReach, 0);
  hang(forearmR, 0.042, 0.18, skin);
  const handR = bone(forearmR, 0, -foreReach, 0);
  handR.name = "handR";
  handR.add(new THREE.Mesh(handGeo, skin));
  // Canonical (-Z forward) socket offsets from skeleton-spec; the demo rig faces +Z so z is mirrored.
  const sockets: Record<string, THREE.Object3D> = {};
  const socket = (name: string, parent: THREE.Object3D, y: number, z: number) => {
    const s = bone(parent, 0, y, z);
    s.name = name;
    sockets[name] = s;
  };
  socket("socket_spraycan_R", handL, -0.07, 0.02);
  socket("socket_vfx_hand_R", handL, -0.05, 0);
  socket("socket_vfx_hand_L", handR, -0.05, 0);
  const thighL = bone(hips, -0.12, -0.02, 0.06);
  const thighReach = hang(thighL, THIGH_R, THIGH_L, pants);
  const shinL = bone(thighL, 0, -thighReach, 0);
  const shinReach = hang(shinL, SHIN_R, SHIN_L, pants);
  const shoeL = bone(shinL, 0, -shinReach, 0.02);
  box(shoeL, 0.12, 0.06, 0.26, shoeMat, 0, -0.02, 0.05);
  const thighR = bone(hips, 0.12, -0.02, -0.08);
  hang(thighR, THIGH_R, THIGH_L, pants);
  const shinR = bone(thighR, 0, -thighReach, 0);
  hang(shinR, SHIN_R, SHIN_L, pants);
  const shoeR = bone(shinR, 0, -shinReach, 0.02);
  box(shoeR, 0.12, 0.06, 0.26, shoeMat, 0, -0.02, 0.05);
  const board = bone(root, 0, 0.09, 0.06);
  box(board, 0.34, 0.05, 0.98, deckMat, 0, 0, 0);
  box(board, 0.36, 0.012, 1.02, jacketLit, 0, -0.02, 0, false);
  box(board, 0.22, 0.012, 0.46, accent, 0, 0.03, 0.02, false);
  const truckGeo = new THREE.BoxGeometry(0.2, 0.03, 0.06);
  const truckA = new THREE.Mesh(truckGeo, metal);
  truckA.position.set(0, -0.03, -0.24);
  const truckB = truckA.clone();
  truckB.position.z = 0.24;
  board.add(truckA, truckB);
  const wheelGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.04, 8);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = lambert(0xff3d8a, 0xff3d8a, 1.35);
  const wheels: THREE.Object3D[] = [];
  for (const z of [-0.24, 0.24]) {
    for (const x of [-0.11, 0.11]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(x, -0.055, z);
      board.add(wheel);
      wheels.push(wheel);
    }
  }
  return {
    root,
    hips,
    chest,
    head,
    armL,
    armR,
    forearmL,
    forearmR,
    thighL,
    thighR,
    shinL,
    shinR,
    shoeL,
    shoeR,
    handL,
    handR,
    sockets,
    board,
    wheels,
    motion: new MotionFluidityController(),
    frame: null,
    onMotionEvents: null,
  };
}

/**
 * Re-key the rider's Pod 4 motion controller (and its secondary-motion chains: coats, poncho, cape, skirt,
 * hair, ZENO's split-dyed locs, ...) to a roster character id. Call after a character switch.
 */
export function setRiderMotionCharacter(rig: RiderRig, characterId: string) {
  // Character swap must NOT reset the motion controller: the incoming rider keeps the live state, clip
  // phase, blend stack, springs and pose of the outgoing rider (zero T-pose / pose pop on switch).
  // Only the per-character secondary chains (coat/poncho/cape/skirt/hair/locs) are re-keyed.
  const m = rig.motion as MotionFluidityController & { setCharacter?: (id: string, spec?: unknown) => void };
  if (typeof m.setCharacter === "function") m.setCharacter(characterId, skeletonSpec);
  else if (!rig.frame) rig.motion = new MotionFluidityController({ characterId, skeletonSpec });
}

/**
 * Transition spec the rider will use between two motion states (blend-curves.ts matrix): final cross-fade
 * seconds, upper-body seconds, curve (cubic/spring only) and whether the duration is Game-Director locked
 * (0.06 s rail/jump snaps, 0.08 s landing compression).
 */
export function motionBlendSpec(from: string, to: string) {
  const r = getTransition(from, to);
  return { allowed: r.allowed, duration: r.duration, upperDuration: r.upperDuration, curve: r.curve, locked: r.locked };
}

/**
 * Pose the rider for this render frame. Signature unchanged; now returns the Pod 4 MotionFrame
 * (state/clip/events/bank/secondary/bike) so callers can route `frame.events` to audio/VFX and apply
 * `frame.secondary` to GLB hair/cloth chains. Blend timing, banking (into turns), weight transfer, landing
 * compression and board flips all come from motion-fluidity.ts + blend-curves.ts.
 */
export function poseRider(rig: RiderRig, sim: Sim, lean: number, dt: number): MotionFrame {
  const s = sim.session;
  const activeBalance = s?.manualBalance?.active
    ? s.manualBalance.value
    : s?.grindBalance?.active
      ? s.grindBalance.value
      : undefined;
  const spraying =
    Boolean(s?.graffiti?.activeSpot) &&
    ((s?.graffiti?.find(s.graffiti.activeSpot)?.progress ?? 0) > 0);
  const frame = rig.motion.update(
    MotionFluidityController.fromSim(sim, lean, dt, {
      balance: activeBalance,
      action: spraying ? "spray" : null,
      wheelie: sim.manual,
      braking: sim.braking || (sim.slip > 0.58 && sim.speed > 5),
      pedaling: sim.pushing && sim.speed < 12,
      groundTrickTimer: sim.groundTrickTimer,
      groundTrickName: sim.groundTrickName,
      ...rig.motionExtra,
    }),
  );
  const spin = sim.speed * dt * (sim.mode === "grind" ? 0.15 : 1.3);
  applyToRig(rig, frame, spin);
  const shadow = rig.root.getObjectByName("shadow");
  if (shadow) {
    shadow.visible = true;
    shadow.position.y = Math.max(-sim.y, -4) + 0.025;
  }
  rig.frame = frame;
  if (frame.events.length > 0 && rig.onMotionEvents) rig.onMotionEvents(frame.events, frame);
  return frame;
}

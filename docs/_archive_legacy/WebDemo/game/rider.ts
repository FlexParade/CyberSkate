import * as THREE from "three";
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
  board: THREE.Group;
  wheels: THREE.Object3D[];
  clip: string;
  clipTime: number;
  fromClip: string;
  fromTime: number;
  fromLive: boolean;
  fromPose: Pose;
  blend: number;
  blendDur: number;
  land: number;
  shown: Pose;
};

const THIGH_R = 0.075;
const THIGH_L = 0.22;
const SHIN_R = 0.06;
const SHIN_L = 0.22;
const ARM_R = 0.05;
const ARM_L = 0.2;

function lambert(color: number, emissive = 0x000000, intensity = 0) {
  return new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity: intensity });
}

const ink = new THREE.MeshBasicMaterial({ color: 0x07090f, side: THREE.BackSide });

function inked(mesh: THREE.Mesh, amount = 0.055) {
  const shell = new THREE.Mesh(mesh.geometry, ink);
  shell.scale.setScalar(1 + amount);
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
    new THREE.CircleGeometry(0.42, 14),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.02;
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
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), skin);
  handL.position.y = -foreReach;
  forearmL.add(handL);

  const armR = bone(chest, 0.34, 0.3, 0.06);
  hang(armR, ARM_R, ARM_L, jacketLit);
  const forearmR = bone(armR, 0, -armReach, 0);
  hang(forearmR, 0.042, 0.18, skin);
  const handR = handL.clone();
  forearmR.add(handR);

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
  const wheelMat = lambert(0xff3d8a, 0xff3d8a, 0.35);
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
    root, hips, chest, head, armL, armR, forearmL, forearmR,
    thighL, thighR, shinL, shinR, shoeL, shoeR, board, wheels,
    clip: "idle", clipTime: 0, fromClip: "idle", fromTime: 0,
    fromLive: false, fromPose: blankPose(), blend: 1, blendDur: 0.2,
    land: 0, shown: blankPose(),
  };
}

type Tri = [number, number, number];

type Pose = {
  hipY: number;
  hip: Tri; chest: Tri; head: Tri;
  armL: Tri; armR: Tri; foreL: Tri; foreR: Tri;
  thighL: Tri; thighR: Tri;
  shinL: number; shinR: number;
  board: Tri; boardY: number;
};

function tri(): Tri { return [0, 0, 0]; }

function blankPose(): Pose {
  return {
    hipY: 0.74, hip: tri(), chest: tri(), head: tri(),
    armL: tri(), armR: tri(), foreL: tri(), foreR: tri(),
    thighL: tri(), thighR: tri(), shinL: 1.1, shinR: 0.8,
    board: tri(), boardY: 0.09,
  };
}

const scratch = blankPose();

function put(
  hipY: number, hip: Tri, chest: Tri, head: Tri,
  armL: Tri, armR: Tri, foreL: Tri, foreR: Tri,
  thighL: Tri, thighR: Tri, shinL: number, shinR: number,
  board: Tri, boardY: number,
) {
  const p = scratch;
  p.hipY = hipY;
  p.hip[0] = hip[0]; p.hip[1] = hip[1]; p.hip[2] = hip[2];
  p.chest[0] = chest[0]; p.chest[1] = chest[1]; p.chest[2] = chest[2];
  p.head[0] = head[0]; p.head[1] = head[1]; p.head[2] = head[2];
  p.armL[0] = armL[0]; p.armL[1] = armL[1]; p.armL[2] = armL[2];
  p.armR[0] = armR[0]; p.armR[1] = armR[1]; p.armR[2] = armR[2];
  p.foreL[0] = foreL[0]; p.foreL[1] = foreL[1]; p.foreL[2] = foreL[2];
  p.foreR[0] = foreR[0]; p.foreR[1] = foreR[1]; p.foreR[2] = foreR[2];
  p.thighL[0] = thighL[0]; p.thighL[1] = thighL[1]; p.thighL[2] = thighL[2];
  p.thighR[0] = thighR[0]; p.thighR[1] = thighR[1]; p.thighR[2] = thighR[2];
  p.shinL = shinL; p.shinR = shinR;
  p.board[0] = board[0]; p.board[1] = board[1]; p.board[2] = board[2];
  p.boardY = boardY;
}

function copyPose(dst: Pose, src: Pose) {
  dst.hipY = src.hipY;
  dst.hip[0] = src.hip[0]; dst.hip[1] = src.hip[1]; dst.hip[2] = src.hip[2];
  dst.chest[0] = src.chest[0]; dst.chest[1] = src.chest[1]; dst.chest[2] = src.chest[2];
  dst.head[0] = src.head[0]; dst.head[1] = src.head[1]; dst.head[2] = src.head[2];
  dst.armL[0] = src.armL[0]; dst.armL[1] = src.armL[1]; dst.armL[2] = src.armL[2];
  dst.armR[0] = src.armR[0]; dst.armR[1] = src.armR[1]; dst.armR[2] = src.armR[2];
  dst.foreL[0] = src.foreL[0]; dst.foreL[1] = src.foreL[1]; dst.foreL[2] = src.foreL[2];
  dst.foreR[0] = src.foreR[0]; dst.foreR[1] = src.foreR[1]; dst.foreR[2] = src.foreR[2];
  dst.thighL[0] = src.thighL[0]; dst.thighL[1] = src.thighL[1]; dst.thighL[2] = src.thighL[2];
  dst.thighR[0] = src.thighR[0]; dst.thighR[1] = src.thighR[1]; dst.thighR[2] = src.thighR[2];
  dst.shinL = src.shinL; dst.shinR = src.shinR;
  dst.board[0] = src.board[0]; dst.board[1] = src.board[1]; dst.board[2] = src.board[2];
  dst.boardY = src.boardY;
}

function mixTri(out: Tri, a: Tri, b: Tri, w: number) {
  const u = 1 - w;
  out[0] = a[0] * u + b[0] * w;
  out[1] = a[1] * u + b[1] * w;
  out[2] = a[2] * u + b[2] * w;
}

function mixPose(dst: Pose, a: Pose, b: Pose, w: number) {
  const u = 1 - w;
  dst.hipY = a.hipY * u + b.hipY * w;
  mixTri(dst.hip, a.hip, b.hip, w);
  mixTri(dst.chest, a.chest, b.chest, w);
  mixTri(dst.head, a.head, b.head, w);
  mixTri(dst.armL, a.armL, b.armL, w);
  mixTri(dst.armR, a.armR, b.armR, w);
  mixTri(dst.foreL, a.foreL, b.foreL, w);
  mixTri(dst.foreR, a.foreR, b.foreR, w);
  mixTri(dst.thighL, a.thighL, b.thighL, w);
  mixTri(dst.thighR, a.thighR, b.thighR, w);
  dst.shinL = a.shinL * u + b.shinL * w;
  dst.shinR = a.shinR * u + b.shinR * w;
  mixTri(dst.board, a.board, b.board, w);
  dst.boardY = a.boardY * u + b.boardY * w;
}

function smoothBlend(weight: number) {
  const w = weight < 0 ? 0 : weight > 1 ? 1 : weight;
  return w * w * (3 - 2 * w);
}

function blendDuration(clip: string) {
  if (clip === "crash") return 0.08;
  if (clip === "trick" || clip === "jump") return 0.12;
  if (clip === "fall" || clip === "land") return 0.14;
  if (clip === "grind" || clip === "wall" || clip === "manual") return 0.18;
  return 0.22;
}

function clipPose(name: string, t: number, sim: Sim) {
  const wave = Math.sin(t);
  if (name === "push") {
    const kick = Math.max(0, Math.sin(t * 8));
    put(0.72, [-0.2, 0, 0], [0.16, 0, 0], [0.2, 0, 0],
      [-0.4, 0.15, -0.45], [-0.9 - kick * 0.4, -0.2, 0.35],
      [-0.7, 0, 0], [-0.4, 0, 0],
      [-0.95, 0, -0.16], [-0.3 + kick * 0.95, 0, 0.14],
      1.25, 0.85 - kick * 0.5, [0, 0, kick * 0.08], 0.09);
    return;
  }
  if (name === "stride") {
    const step = Math.sin(t * 9);
    put(0.78, [-0.08, 0, 0], [0.06, 0, step * 0.08], [0.12, 0, 0],
      [-0.7, 0.2, -0.4 - step * 0.3], [-0.7, -0.2, 0.4 + step * 0.3],
      [-0.5, 0, 0], [-0.5, 0, 0],
      [-0.7 + step * 0.55, 0, -0.05], [-0.7 - step * 0.55, 0, 0.05],
      1.05, 1.05, [0, 0, 0], 0.02);
    return;
  }
  if (name === "coast") {
    const bob = Math.sin(t * 6) * 0.02;
    put(0.7 + bob, [-0.18, 0, 0], [0.08, 0, 0], [0.16, 0, 0],
      [-0.55, 0.2, -0.62], [-0.5, -0.15, 0.58],
      [-0.85, 0, 0], [-0.8, 0, 0],
      [-0.95, 0, -0.18], [-0.4, 0, 0.16],
      1.22, 0.82, [0, 0, 0], 0.09);
    return;
  }
  if (name === "jump") {
    const open = Math.min(1, t * 7);
    put(0.82 + open * 0.08, [-0.35 + open * 0.25, 0, 0], [-0.1 + open * 0.2, 0, 0], [0.05, 0, 0],
      [-1.2 - open * 0.7, 0.15, -0.35], [-1.05 - open * 0.7, -0.1, 0.35],
      [-0.35, 0, 0], [-0.4, 0, 0],
      [-1.25 + open * 0.15, 0, 0.04], [-0.95, 0, -0.04],
      1.35, 1.15, [-0.35 + open * 0.15, 0, 0], 0.1);
    return;
  }
  if (name === "fall") {
    const flutter = Math.sin(t * 5) * 0.08;
    put(0.9, [0.05, 0, 0], [0.12, 0, flutter], [0.18, 0, 0],
      [-2.15, 0.25, -0.2], [-1.9, -0.2, 0.2],
      [-0.25, 0, 0], [-0.3, 0, 0],
      [-0.55, 0, 0.08], [-0.4, 0, -0.06],
      0.45, 0.35, [-0.15, 0, flutter], 0.12);
    return;
  }
  if (name === "trick") {
    const tuck = Math.sin(Math.min(1, t * 4) * Math.PI);
    const special = sim.pending.includes("360") || sim.pending.includes("LASER");
    put(0.92, [-0.2, 0, 0], [special ? -0.35 : 0.15, special ? 0.4 : 0, 0], [0.25, 0, 0],
      [special ? -2.6 : -1.5, 0.3, -0.15], [-2.35, -0.1, 0.2],
      [-0.9, 0, 0], [-0.3, 0, 0],
      [-1.35 - tuck * 0.2, 0, 0.12], [-1.15, 0, -0.1],
      1.65, 1.45, [-0.2, 0, 0], 0.16);
    return;
  }
  if (name === "grind") {
    const bob = Math.sin(t * 14) * 0.025;
    put(0.6 + bob, [0.18, 0, 0], [0.05, 0, 0], [0.12, 0.2, 0],
      [-0.35, 0.15, -0.85], [-0.3, -0.1, 0.85],
      [-0.4, 0, 0], [-0.35, 0, 0],
      [-0.85, 0, -0.05], [-0.4, 0, 0.08],
      1.15, 0.7, [0.05, 1.25, 0.08], 0.05);
    return;
  }
  if (name === "wall") {
    const side = sim.wallSide || 1;
    put(0.78, [0.1, 0, side * 0.7], [0.05, 0, side * -0.35], [0.1, side * -0.3, 0],
      [side > 0 ? -0.4 : -2.2, 0.1, -0.4], [side > 0 ? -2.2 : -0.4, -0.1, 0.4],
      [-0.5, 0, 0], [-0.5, 0, 0],
      [-0.7, 0, side * 0.15], [-0.9, 0, side * -0.1],
      1.2, 1.05, [0, 0.4, side * 0.45], 0.1);
    return;
  }
  if (name === "manual") {
    const sway = Math.sin(t * 4.5);
    put(0.76, [-0.05, 0, sway * 0.12], [0.12, 0, sway * -0.18], [0.2, 0, sway * -0.1],
      [-0.3, 0.2, -0.95], [-0.25, -0.15, 0.95],
      [-0.35, 0, 0], [-0.3, 0, 0],
      [-1.05, 0, -0.1], [-0.55, 0, 0.1],
      1.35, 0.7, [-0.55 + sway * 0.12, 0, 0], 0.1);
    return;
  }
  if (name === "land") {
    const k = Math.max(0, 1 - t / 0.32);
    put(0.58 + (1 - k) * 0.14, [-0.28 * (0.4 + k), 0, 0], [0.22 * k, 0, 0], [0.3, 0, 0],
      [-0.4, 0.1, -0.7], [-0.35, -0.1, 0.7],
      [-0.9, 0, 0], [-0.85, 0, 0],
      [-1.15 - k * 0.2, 0, -0.12], [-0.7 - k * 0.15, 0, 0.12],
      1.45 + k * 0.2, 1.05, [k * 0.15, 0, 0], 0.07);
    return;
  }
  if (name === "crash") {
    const flail = Math.sin(t * 16);
    put(0.32, [1.15, flail * 0.4, flail * 0.2], [0.4, 0, flail * 0.3], [0.4, flail, 0],
      [-0.2, 0.4, -1.2], [0.4, -0.3, 1.1],
      [-1.2, 0, 0], [-0.4, 0, 0],
      [-0.2, 0, 0.4], [0.6, 0, -0.3],
      0.4, 1.4, [flail * 0.8, t * 6, 0.6], 0.25);
    return;
  }
  const breathe = wave * 0.018;
  put(0.76 + breathe, [-0.06, 0, wave * 0.03], [0.08, wave * 0.05, 0], [0.16, wave * 0.08, 0],
    [-0.25, 0.1, -0.18], [-0.22, -0.08, 0.16],
    [-0.55, 0, 0], [-0.5, 0, 0],
    [-0.35, 0, -0.06], [-0.28, 0, 0.06],
    0.55, 0.45, [0, 0, 0], 0.09);
}

function pickClip(sim: Sim, rig: RiderRig) {
  if (sim.trickName === "BAIL" && sim.trickFlash > 0.05) return "crash";
  if (rig.land > 0 && sim.mode === "ground" && !sim.manual) return "land";
  if (sim.mode === "grind") return "grind";
  if (sim.mode === "wall") return "wall";
  if (sim.mode === "air") {
    if (sim.pending || (sim.flip > 0 && sim.flip < 1)) return "trick";
    if (sim.vy > 0.8) return "jump";
    return "fall";
  }
  if (sim.manual) return "manual";
  if (sim.gear === "blades" && sim.speed > 0.8) return "stride";
  if (sim.pushing) return "push";
  if (sim.speed > 0.8) return "coast";
  return "idle";
}

function plant(shoe: THREE.Object3D, thigh: Tri, shin: number) {
  shoe.rotation.set(-(thigh[0] + shin), 0, -thigh[2] * 0.6);
}

export function poseRider(rig: RiderRig, sim: Sim, lean: number, dt: number) {
  if (sim.fx === "land") rig.land = 0.32;
  if (sim.fx === "bail") rig.land = 0;
  if (rig.land > 0) rig.land = Math.max(0, rig.land - dt);

  const name = pickClip(sim, rig);
  if (name !== rig.clip) {
    if (rig.blend < 1) {
      copyPose(rig.fromPose, rig.shown);
      rig.fromLive = false;
    } else {
      rig.fromClip = rig.clip;
      rig.fromTime = rig.clipTime;
      rig.fromLive = true;
    }
    rig.clip = name;
    rig.clipTime = 0;
    rig.blend = 0;
    rig.blendDur = blendDuration(name);
  }
  rig.clipTime += dt;
  if (rig.blend < 1) {
    const dur = rig.blendDur > 0 ? rig.blendDur : 0.2;
    rig.blend = Math.min(1, rig.blend + dt / dur);
    if (rig.fromLive) {
      rig.fromTime += dt;
      clipPose(rig.fromClip, rig.fromTime, sim);
      copyPose(rig.fromPose, scratch);
    }
    clipPose(rig.clip, rig.clipTime, sim);
    mixPose(rig.shown, rig.fromPose, scratch, smoothBlend(rig.blend));
  } else {
    clipPose(rig.clip, rig.clipTime, sim);
    copyPose(rig.shown, scratch);
  }

  const shown = rig.shown;
  const bank = sim.mode === "wall" ? 0 : lean * 0.42;
  rig.hips.position.y = shown.hipY;
  rig.hips.rotation.set(shown.hip[0], shown.hip[1], shown.hip[2] + bank);
  rig.chest.rotation.set(shown.chest[0], shown.chest[1] + lean * -0.12, shown.chest[2] + bank * -0.25);
  rig.head.rotation.set(shown.head[0], shown.head[1] + lean * -0.2, shown.head[2] + bank * -0.1);
  rig.armL.rotation.set(shown.armL[0], shown.armL[1], shown.armL[2]);
  rig.armR.rotation.set(shown.armR[0], shown.armR[1], shown.armR[2]);
  rig.forearmL.rotation.set(shown.foreL[0], shown.foreL[1], shown.foreL[2]);
  rig.forearmR.rotation.set(shown.foreR[0], shown.foreR[1], shown.foreR[2]);
  rig.thighL.rotation.set(shown.thighL[0], shown.thighL[1], shown.thighL[2]);
  rig.thighR.rotation.set(shown.thighR[0], shown.thighR[1], shown.thighR[2]);
  rig.shinL.rotation.set(shown.shinL, 0, 0);
  rig.shinR.rotation.set(shown.shinR, 0, 0);
  plant(rig.shoeL, shown.thighL, shown.shinL);
  plant(rig.shoeR, shown.thighR, shown.shinR);

  const fade = smoothBlend(rig.blend);
  const crash = name === "crash" ? fade : rig.fromClip === "crash" && rig.blend < 1 ? 1 - fade : 0;
  rig.board.visible = sim.gear !== "blades";
  rig.board.position.set(Math.sin(rig.clipTime * 8) * 0.35 * crash, shown.boardY, 0.06 + 0.49 * crash);
  rig.board.rotation.set(shown.board[0], shown.board[1], shown.board[2]);
  if (sim.flip > 0 && sim.flip < 1) {
    const turn = sim.flip * Math.PI * 2;
    const trick = sim.pending;
    if (trick.includes("SHUVIT") || trick.includes("360")) rig.board.rotation.y += turn;
    if (trick.includes("HEEL") || trick.includes("LASER")) rig.board.rotation.z -= turn;
    else if (trick.includes("FLIP") || trick.includes("KICK")) rig.board.rotation.z += turn;
    rig.hips.rotation.x += Math.sin(sim.flip * Math.PI) * -0.3;
  }

  rig.root.rotation.x = Math.sin(rig.clipTime * 9) * 0.85 * crash;
  rig.root.rotation.z = Math.cos(rig.clipTime * 7) * 0.65 * crash;

  const spin = sim.speed * dt * (sim.mode === "grind" ? 0.15 : 1.3);
  for (const wheel of rig.wheels) wheel.rotation.x += spin;

  const shadow = rig.root.getObjectByName("shadow");
  if (shadow) shadow.visible = sim.mode === "ground" && name !== "crash";
}

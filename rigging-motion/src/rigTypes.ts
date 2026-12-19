// CyberSkate Pod 4 — strongly typed mirror of ../skeleton-spec.json
import type { Vec3, Quat, Mat4 } from "./math.ts";
export type { Vec3, Quat, Mat4 };

export type Side = "L" | "R";
export type BoneRegion = "root" | "torso" | "head" | "arm" | "hand" | "leg" | "foot" | "hair" | "cloth" | "accessory";

/** Locked core names (VISION_AND_SPECS §4 Pod 4). Index order 0..15 is frozen. */
export const CORE_BONES = [
  "root", "hips", "chest", "head",
  "armL", "forearmL", "handL", "armR", "forearmR", "handR",
  "thighL", "shinL", "shoeL", "thighR", "shinR", "shoeR",
] as const;
export type CoreBoneName = (typeof CORE_BONES)[number];

export const LOCKED_SOCKETS = [
  "socket_board", "socket_blade_L", "socket_blade_R", "socket_spraycan_R", "socket_hat", "socket_jacket", "socket_accessory_back",
  "socket_vehicle", "socket_broomstaff", "socket_grind_L", "socket_grind_R", "socket_vfx_hand_L", "socket_vfx_hand_R", "socket_vfx_aura",
] as const; // 14 mandatory (VISION_AND_SPECS v1.3.1)

export interface JointLimit {
  order: "XYZ";
  /** degrees, local Euler XYZ */
  x: [number, number];
  y: [number, number];
  z: [number, number];
  swingDeg?: number;
  twistDeg?: number;
  hinge?: "x" | "y" | "z";
}

export interface BoneSpec {
  index: number;
  name: string;
  parent: string | null;
  parentIndex: number;
  tier: "core" | "extended" | "secondary";
  translation: Vec3;
  rotation: Quat;
  scale: Vec3;
  length: number;
  deform: boolean;
  region: BoneRegion | string;
  side: Side | null;
  limits: JointLimit | null;
  driver?: { source: string; axis?: "x" | "y" | "z"; weight: number; mode?: string };
  helper?: string;
  spring?: SpringParams;
  chain?: string;
}

export interface IKChainSpec { name: string; root: string; mid: string; end: string; pole: Vec3; hinge: "x" | "y" | "z"; note?: string }

export interface SocketSpec {
  name: string;
  parent: string;
  translation: Vec3;
  rotation: Quat;
  locked?: boolean;
  use?: string;
}

export interface SpringParams {
  stiffness: number; // 0..1 pull back to rest
  damping: number;   // 0..1 velocity damping
  gravity: number;   // m/s^2 scale factor (x 9.81)
  drag: number;      // 0..1 inertia from parent motion
  maxAngleDeg: number;
  windInfluence: number;
}

export interface ChainDef {
  prefix: string;
  parent: string;
  start: Vec3;
  dir: Vec3;
  count: number;
  segmentLength: number;
  spring: SpringParams;
  colliders: string[];
}
export interface SecondaryChainTemplate { id: string; kind: "hair" | "cloth" | "accessory"; description: string; chains: ChainDef[] }

export interface Proportions { heightM: number; shoulderWidth: number; hipWidth: number; armLength: number; legLength: number; headScale: number }

export type GearClass = "inline_skates" | "skateboard" | "cyber_board" | "motorcycle" | "grind_shoes" | "broomstaff";
export type GearRigId = GearClass | "ebike";
export type CharacterId = "chrom" | "jinx" | "razor" | "vex" | "witch" | "kira" | "volt" | "blaze" | "talia" | "inferno" | "luna" | "zeno";

export interface CharacterProfile {
  id: CharacterId | string;
  name: string;
  archetype: string;
  glb: string;
  proportions: Proportions;
  secondaryChains: string[];
  gear: GearRigId[];
  vfxSockets: string[];
  notes: string;
}
export interface NpcVariant { id: string; basis: string; proportions: Proportions; secondaryChains: string[]; sockets: string[]; clips: string[]; notes: string }

export interface GearBoneSpec { name: string; parent: string | null; t: Vec3; flipPivot?: boolean; secondary?: boolean; driver?: { source: string; mode: string; weight: number } }
export interface GearRigSpec { glb: string; origin: string; variantOf?: string; bones: GearBoneSpec[]; contacts: Record<string, unknown>; optionalChains?: unknown[] }

export type StanceName = "regular" | "goofy" | "demo_forward";
export interface StanceDef { frontFoot: Side; feet: Record<Side, Vec3>; bodyYawDeg: number; footYawDeg: Record<Side, number>; note?: string }
export interface GearProfile {
  attach: string | string[];
  mode: "stand" | "stride" | "walk_run" | "seated" | "seated_pedal" | "straddle";
  rootLift?: number;
  inherits?: string;
  stances?: Record<StanceName, StanceDef>;
  hands?: Record<Side, string>;
  feet?: Record<Side, string>;
  altFeet?: Record<Side, string>;
  hipsTarget?: string;
  [k: string]: unknown;
}

export interface SkeletonSpec {
  $schema: string;
  version: string;
  coordinateSystem: { handedness: "right"; up: "+Y"; forward: "-Z"; characterLeft: "-X"; characterRight: "+X"; units: "meters"; quaternionOrder: string; eulerOrder: "XYZ" };
  baseProportions: { character: string; heightM: number; headTopOffset: number; ankleHeight: number; restPose: string; bindPose: string };
  skinning: { maxInfluences: 4; weightsNormalized: boolean; weightEpsilon: number; nonDeformBones: string[] };
  coreBoneCount: number;
  bones: BoneSpec[];
  ikChains: IKChainSpec[];
  sockets: SocketSpec[];
  secondaryChainTemplates: SecondaryChainTemplate[];
  characters: CharacterProfile[];
  npcVariants: NpcVariant[];
  gearClasses: GearClass[];
  gearVariants: Record<string, string>;
  equipmentTypeMap: Record<string, string | null>;
  gearRigs: Record<GearRigId, GearRigSpec>;
  gearProfiles: Record<GearRigId, GearProfile>;
  ragdoll: { handoff: string; bodies: { bone: string; shape: "capsule"; radius: number; length: number; axis: string }[] };
  demoMapping: { boneMap: Record<string, string>; eulerSign: [number, number, number]; note: string };
  aliases: Record<string, Record<string, string>>;
}

/** Runtime skeleton (engine-agnostic). Local TRS per bone, world matrices cached. */
export interface RigBone {
  name: string;
  index: number;
  parentIndex: number;
  tier: BoneSpec["tier"];
  restT: Vec3;
  restQ: Quat;
  restS: Vec3;
  t: Vec3;
  q: Quat;
  s: Vec3;
  length: number;
  limits: JointLimit | null;
  deform: boolean;
  spring?: SpringParams;
  chain?: string;
  /** secondary bones: rest tail vector in bone-local space (spring target direction) */
  tail?: Vec3;
  colliders?: string[];
  world: Mat4;
  inverseBind: Mat4;
}

export interface Rig {
  characterId: string;
  proportions: Proportions;
  bones: RigBone[];
  byName: Map<string, number>;
  sockets: SocketSpec[];
  /** uniform scale applied vs. Chrom base */
  uniformScale: number;
}

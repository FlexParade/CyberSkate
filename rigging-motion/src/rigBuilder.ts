// CyberSkate Pod 4 — canonical rig builder, per-character proportions, secondary chains,
// spec validator, glTF/GLB skeleton inspector + binder, and an optional Three.js adapter.
// Zero runtime dependencies: pass the THREE namespace into toThreeSkeleton() if you want THREE.Bones.
import {
  type Vec3, type Quat, type Mat4,
  mCompose, mMul, mInvertAffine, mGetTranslation, mGetRotation, qNormalize, qMul, qConj, qRotate,
  normalize, scale as vscale, add, DEG, eulerXYZFromQuat, qFromEulerXYZ,
} from "./math.ts";
import {
  CORE_BONES, LOCKED_SOCKETS,
  type SkeletonSpec, type Rig, type RigBone, type Proportions, type CharacterProfile, type SocketSpec, type BoneSpec,
} from "./rigTypes.ts";

export interface BuildOptions {
  includeExtended?: boolean;  // forearmTwist/fingers/thumb/toe (default true)
  includeSecondary?: boolean; // hair/cloth chains of the character (default true)
  secondaryTemplates?: string[]; // override chain template ids
  maxSecondaryBones?: number; // LOD cap (mobile) — chains are dropped whole, last first
  id?: string; // label when building from explicit proportions (NPCs)
}

const BASE = { thighY: 0.02, thighX: 0.125, thigh: 0.385, shin: 0.355, ankle: 0.06, chest: 0.13, head: 0.46, armX: 0.355, armY: 0.31, armZ: -0.03, upper: 0.31, fore: 0.275 };

export function findCharacter(spec: SkeletonSpec, id: string): CharacterProfile | undefined {
  return spec.characters.find((c) => c.id === id);
}

/** Pure function: rest-pose local translations for the core bones under given proportions. */
export function proportionedCore(spec: SkeletonSpec, p: Proportions) {
  const H0 = spec.baseProportions.heightM;
  const headTop = spec.baseProportions.headTopOffset;
  const s = p.heightM / H0;
  const leg = s * p.legLength;
  const hipsY = s * BASE.thighY + leg * (BASE.thigh + BASE.shin) + s * BASE.ankle;
  const torso = (p.heightM - hipsY - headTop * s * p.headScale) / ((BASE.chest + BASE.head) * s);
  const T: Record<string, Vec3> = {
    root: [0, 0, 0],
    hips: [0, hipsY, 0],
    chest: [0, BASE.chest * s * torso, 0],
    head: [0, BASE.head * s * torso, 0],
    armL: [-BASE.armX * s * p.shoulderWidth, BASE.armY * s * torso, BASE.armZ * s],
    armR: [BASE.armX * s * p.shoulderWidth, BASE.armY * s * torso, BASE.armZ * s],
    forearmL: [0, -BASE.upper * s * p.armLength, 0], forearmR: [0, -BASE.upper * s * p.armLength, 0],
    handL: [0, -BASE.fore * s * p.armLength, 0], handR: [0, -BASE.fore * s * p.armLength, 0],
    thighL: [-BASE.thighX * s * p.hipWidth, -BASE.thighY * s, 0], thighR: [BASE.thighX * s * p.hipWidth, -BASE.thighY * s, 0],
    shinL: [0, -BASE.thigh * leg, 0], shinR: [0, -BASE.thigh * leg, 0],
    shoeL: [0, -BASE.shin * leg, 0], shoeR: [0, -BASE.shin * leg, 0],
  };
  return { T, s, torso, leg, hipsY, headTopY: hipsY + (BASE.chest + BASE.head) * s * torso + headTop * s * p.headScale };
}

function regionScale(name: string, parent: string | null, s: number, p: Proportions): number {
  if (parent === "head" || name === "head") return s * p.headScale;
  if (/^(forearm|hand|fingers|thumb)/.test(name) || /^(forearm|hand)/.test(parent ?? "")) return s * p.armLength;
  return s;
}

/** Build a runtime rig for a character id (or explicit proportions). */
export function buildRig(spec: SkeletonSpec, character: string | Proportions = "chrom", opts: BuildOptions = {}): Rig {
  const includeExtended = opts.includeExtended ?? true;
  const includeSecondary = opts.includeSecondary ?? true;
  const profile = typeof character === "string" ? findCharacter(spec, character) : undefined;
  if (typeof character === "string" && !profile) throw new Error(`Unknown character '${character}'`);
  const p: Proportions = profile ? profile.proportions : (character as Proportions);
  const { T, s } = proportionedCore(spec, p);

  const specs: BoneSpec[] = spec.bones.filter((b) => b.tier === "core" || includeExtended);
  const bones: RigBone[] = [];
  const byName = new Map<string, number>();
  const push = (b: Omit<RigBone, "index" | "world" | "inverseBind" | "t" | "q" | "s"> & { parentName: string | null }) => {
    const parentIndex = b.parentName == null ? -1 : byName.get(b.parentName) ?? -2;
    if (parentIndex === -2) throw new Error(`Parent '${b.parentName}' missing for '${b.name}'`);
    const index = bones.length;
    bones.push({ ...b, index, parentIndex, t: [...b.restT] as Vec3, q: [...b.restQ] as Quat, s: [...b.restS] as Vec3, world: [], inverseBind: [] });
    byName.set(b.name, index);
  };
  for (const b of specs) {
    const t = T[b.name] ?? vscale(b.translation, regionScale(b.name, b.parent, s, p));
    push({ name: b.name, parentName: b.parent, parentIndex: -1, tier: b.tier, restT: t, restQ: qNormalize(b.rotation), restS: [1, 1, 1], length: b.length * regionScale(b.name, b.parent, s, p), limits: b.limits, deform: b.deform });
  }

  if (includeSecondary && (profile || opts.secondaryTemplates)) {
    const ids = opts.secondaryTemplates ?? profile!.secondaryChains;
    let budget = opts.maxSecondaryBones ?? Infinity;
    for (const id of ids) {
      const tpl = spec.secondaryChainTemplates.find((t) => t.id === id);
      if (!tpl) throw new Error(`Unknown secondary chain template '${id}' for ${profile?.id ?? opts.id}`);
      for (const ch of tpl.chains) {
        if (ch.count > budget) continue;
        budget -= ch.count;
        const k = regionScale("", ch.parent, s, p);
        const dir = normalize(ch.dir);
        let parent = ch.parent;
        for (let i = 1; i <= ch.count; i++) {
          const name = `${ch.prefix}${String(i).padStart(2, "0")}`;
          const t = i === 1 ? vscale(ch.start, k) : vscale(dir, ch.segmentLength * k);
          push({ name, parentName: parent, parentIndex: -1, tier: "secondary", restT: t, restQ: [0, 0, 0, 1], restS: [1, 1, 1], length: ch.segmentLength * k, limits: { order: "XYZ", x: [-ch.spring.maxAngleDeg, ch.spring.maxAngleDeg], y: [-ch.spring.maxAngleDeg * 0.5, ch.spring.maxAngleDeg * 0.5], z: [-ch.spring.maxAngleDeg, ch.spring.maxAngleDeg], swingDeg: ch.spring.maxAngleDeg }, deform: true, spring: ch.spring, chain: ch.prefix, tail: vscale(dir, ch.segmentLength * k), colliders: ch.colliders });
          parent = name;
        }
      }
    }
  }

  const sockets: SocketSpec[] = spec.sockets.map((so) => ({ ...so, translation: vscale(so.translation, so.parent === "head" ? s * p.headScale : s) }));
  // saddle anchor follows the character's actual hip height (leg-length dependent), 0.06*s below hips pivot
  const broom = sockets.find((so) => so.name === "socket_broomstaff");
  if (broom) broom.translation = [0, T.hips[1] - 0.06 * s, 0];
  const rig: Rig = { characterId: profile?.id ?? opts.id ?? "custom", proportions: p, bones, byName, sockets, uniformScale: s };
  updateWorld(rig);
  for (const b of rig.bones) b.inverseBind = mInvertAffine(b.world);
  return rig;
}

/** Recompute world matrices (parents are guaranteed to precede children). */
export function updateWorld(rig: Rig, rootWorld?: Mat4): void {
  for (const b of rig.bones) {
    const local = mCompose(b.t, b.q, b.s);
    b.world = b.parentIndex < 0 ? (rootWorld ? mMul(rootWorld, local) : local) : mMul(rig.bones[b.parentIndex].world, local);
  }
}
export function resetPose(rig: Rig): void {
  for (const b of rig.bones) { b.t = [...b.restT] as Vec3; b.q = [...b.restQ] as Quat; b.s = [...b.restS] as Vec3; }
}
export const bone = (rig: Rig, name: string): RigBone => {
  const i = rig.byName.get(name);
  if (i == null) throw new Error(`No bone '${name}'`);
  return rig.bones[i];
};
export const worldPos = (rig: Rig, name: string): Vec3 => mGetTranslation(bone(rig, name).world);
export const worldQuat = (rig: Rig, name: string): Quat => mGetRotation(bone(rig, name).world);
export function parentWorldQuat(rig: Rig, b: RigBone): Quat {
  return b.parentIndex < 0 ? [0, 0, 0, 1] : mGetRotation(rig.bones[b.parentIndex].world);
}
/** Set a bone's local rotation from Euler XYZ radians. */
export function setEuler(rig: Rig, name: string, x: number, y: number, z: number): void {
  bone(rig, name).q = qFromEulerXYZ(x, y, z);
}
/** Socket world matrix. */
export function socketWorld(rig: Rig, socketName: string): Mat4 {
  const so = rig.sockets.find((x) => x.name === socketName);
  if (!so) throw new Error(`No socket '${socketName}'`);
  return mMul(bone(rig, so.parent).world, mCompose(so.translation, so.rotation));
}

/** Clamp a bone's local rotation to its joint limits (Euler XYZ). Returns true if it clamped. */
export function clampToLimits(b: RigBone): boolean {
  if (!b.limits) return false;
  const e = eulerXYZFromQuat(b.q);
  const L = b.limits;
  const c: Vec3 = [
    Math.min(Math.max(e[0], L.x[0] * DEG), L.x[1] * DEG),
    Math.min(Math.max(e[1], L.y[0] * DEG), L.y[1] * DEG),
    Math.min(Math.max(e[2], L.z[0] * DEG), L.z[1] * DEG),
  ];
  const changed = Math.abs(c[0] - e[0]) + Math.abs(c[1] - e[1]) + Math.abs(c[2] - e[2]) > 1e-6;
  if (changed) b.q = qFromEulerXYZ(c[0], c[1], c[2]);
  return changed;
}
export function withinLimits(b: RigBone, tolDeg = 0.5): boolean {
  if (!b.limits) return true;
  const e = eulerXYZFromQuat(b.q).map((v) => v / DEG);
  const L = b.limits;
  return e[0] >= L.x[0] - tolDeg && e[0] <= L.x[1] + tolDeg && e[1] >= L.y[0] - tolDeg && e[1] <= L.y[1] + tolDeg && e[2] >= L.z[0] - tolDeg && e[2] <= L.z[1] + tolDeg;
}

/** Convert a rider.ts (procedural WebDemo, +Z-facing) Euler pose value to canonical bone + Euler. */
export function demoToCanonical(spec: SkeletonSpec, demoBone: string, euler: Vec3): { bone: string; euler: Vec3 } {
  const name = spec.demoMapping.boneMap[demoBone] ?? demoBone;
  const sgn = spec.demoMapping.eulerSign;
  return { bone: name, euler: [euler[0] * sgn[0], euler[1] * sgn[1], euler[2] * sgn[2]] };
}

// ---------------------------------------------------------------------------------------
// Spec validation
// ---------------------------------------------------------------------------------------
export interface Issue { level: "error" | "warn"; msg: string }
export function validateSpec(spec: SkeletonSpec): Issue[] {
  const out: Issue[] = [];
  const err = (msg: string) => out.push({ level: "error", msg });
  const names = new Set<string>();
  spec.bones.forEach((b, i) => {
    if (names.has(b.name)) err(`duplicate bone ${b.name}`);
    names.add(b.name);
    if (b.index !== i) err(`bone ${b.name} index ${b.index} != ${i}`);
    if (b.parentIndex >= i) err(`bone ${b.name} parent after child (not topologically sorted)`);
    if (b.parent != null && spec.bones[b.parentIndex]?.name !== b.parent) err(`bone ${b.name} parentIndex mismatch`);
    const ql = Math.hypot(...b.rotation);
    if (Math.abs(ql - 1) > 1e-5) err(`bone ${b.name} rest quaternion not normalized (${ql})`);
    if (b.limits) for (const ax of ["x", "y", "z"] as const) if (b.limits[ax][0] > b.limits[ax][1]) err(`bone ${b.name} limit ${ax} min>max`);
    if (!(b.length > 0)) err(`bone ${b.name} non-positive length`);
  });
  CORE_BONES.forEach((n, i) => { if (spec.bones[i]?.name !== n) err(`core bone #${i} must be '${n}' (got '${spec.bones[i]?.name}')`); });
  const lockedParents: Record<string, string | null> = { root: null, hips: "root", chest: "hips", head: "chest", armL: "chest", forearmL: "armL", handL: "forearmL", armR: "chest", forearmR: "armR", handR: "forearmR", thighL: "hips", shinL: "thighL", shoeL: "shinL", thighR: "hips", shinR: "thighR", shoeR: "shinR" };
  for (const [n, par] of Object.entries(lockedParents)) if (spec.bones.find((b) => b.name === n)?.parent !== par) err(`locked parent of ${n} must be ${par}`);
  for (const so of spec.sockets) if (!names.has(so.parent)) err(`socket ${so.name} parent '${so.parent}' missing`);
  for (const ls of LOCKED_SOCKETS) if (!spec.sockets.some((s) => s.name === ls)) err(`locked socket ${ls} missing`);
  const lockedSocketParents: Record<string, string> = { socket_board: "root", socket_blade_L: "shoeL", socket_blade_R: "shoeR", socket_spraycan_R: "handR", socket_hat: "head", socket_jacket: "chest", socket_accessory_back: "chest", socket_vehicle: "root", socket_broomstaff: "root", socket_grind_L: "shoeL", socket_grind_R: "shoeR", socket_vfx_hand_L: "handL", socket_vfx_hand_R: "handR", socket_vfx_aura: "chest" };
  for (const [n, par] of Object.entries(lockedSocketParents)) if (spec.sockets.find((s) => s.name === n)?.parent !== par) err(`locked socket ${n} must parent to ${par}`);
  for (const t of spec.secondaryChainTemplates) for (const c of t.chains) {
    if (!names.has(c.parent)) err(`chain ${c.prefix} parent missing`);
    const sp = c.spring;
    if (!(sp.stiffness >= 0 && sp.stiffness <= 1 && sp.damping >= 0 && sp.damping <= 1 && sp.maxAngleDeg > 0 && sp.maxAngleDeg <= 90)) err(`chain ${c.prefix} spring params out of range`);
  }
  for (const c of spec.characters) {
    for (const id of c.secondaryChains) if (!spec.secondaryChainTemplates.some((t) => t.id === id)) err(`character ${c.id} uses unknown chain ${id}`);
    for (const g of c.gear) if (!spec.gearRigs[g]) err(`character ${c.id} uses unknown gear ${g}`);
  }
  for (const [g, r] of Object.entries(spec.gearRigs)) {
    const gn = new Set<string>();
    r.bones.forEach((b, i) => {
      if (gn.has(b.name)) err(`gear ${g} duplicate bone ${b.name}`);
      if (b.parent != null && !r.bones.slice(0, i).some((x) => x.name === b.parent)) err(`gear ${g} bone ${b.name} parent not before child`);
      gn.add(b.name);
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// glTF / GLB skeleton inspection + binding (for Pod 3 character GLBs)
// ---------------------------------------------------------------------------------------
export interface GltfLike {
  asset?: { version?: string };
  nodes?: { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[]; skin?: number; mesh?: number }[];
  skins?: { joints: number[]; inverseBindMatrices?: number; skeleton?: number; name?: string }[];
  accessors?: { count: number; type: string; componentType: number; bufferView?: number; byteOffset?: number }[];
  meshes?: { primitives: { attributes: Record<string, number> }[] }[];
  [k: string]: unknown;
}

/** Parse a .glb ArrayBuffer/Uint8Array into { json, bin }. */
export function parseGlb(data: ArrayBuffer | Uint8Array): { json: GltfLike; bin: Uint8Array | null } {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("not a GLB (bad magic)");
  if (dv.getUint32(4, true) !== 2) throw new Error("GLB version must be 2");
  if (dv.getUint32(8, true) !== u8.byteLength) throw new Error("GLB length header mismatch");
  let off = 12; let json: GltfLike | null = null; let bin: Uint8Array | null = null;
  while (off < u8.byteLength) {
    const len = dv.getUint32(off, true); const type = dv.getUint32(off + 4, true);
    const chunk = u8.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin = chunk;
    off += 8 + len;
  }
  if (!json) throw new Error("GLB missing JSON chunk");
  return { json, bin };
}

export function canonicalName(spec: SkeletonSpec, raw: string): string {
  if (spec.bones.some((b) => b.name === raw)) return raw;
  for (const table of Object.values(spec.aliases)) if (table[raw]) return table[raw];
  return raw;
}

export interface BindReport { ok: boolean; skinIndex: number; jointToRig: number[]; missingCore: string[]; parentMismatches: string[]; unknownJoints: string[]; issues: Issue[] }

/** Check a glTF skin against the canonical skeleton and build joint -> rig bone index mapping. */
export function inspectGltfSkeleton(spec: SkeletonSpec, rig: Rig, gltf: GltfLike, skinIndex = 0): BindReport {
  const issues: Issue[] = [];
  const nodes = gltf.nodes ?? [];
  const skin = gltf.skins?.[skinIndex];
  if (!skin) return { ok: false, skinIndex, jointToRig: [], missingCore: [...CORE_BONES], parentMismatches: [], unknownJoints: [], issues: [{ level: "error", msg: "no skin" }] };
  const parentOf = new Map<number, number>();
  nodes.forEach((n, i) => (n.children ?? []).forEach((c) => {
    if (parentOf.has(c)) issues.push({ level: "error", msg: `node ${c} has multiple parents` });
    parentOf.set(c, i);
  }));
  // cycle check
  nodes.forEach((_, i) => { let k = i, steps = 0; while (parentOf.has(k) && steps <= nodes.length) { k = parentOf.get(k)!; steps++; } if (steps > nodes.length) issues.push({ level: "error", msg: `cycle at node ${i}` }); });
  const jointNames = skin.joints.map((j) => canonicalName(spec, nodes[j]?.name ?? `#${j}`));
  const jointToRig = jointNames.map((n) => rig.byName.get(n) ?? -1);
  const unknownJoints = jointNames.filter((_, i) => jointToRig[i] < 0);
  const missingCore = CORE_BONES.filter((n) => (n === "root" ? !nodes.some((x) => canonicalName(spec, x.name ?? "") === "root") : !jointNames.includes(n)));
  const parentMismatches: string[] = [];
  skin.joints.forEach((j, i) => {
    const name = jointNames[i];
    const rb = rig.byName.get(name);
    if (rb == null) return;
    const expected = rig.bones[rb].parentIndex < 0 ? null : rig.bones[rig.bones[rb].parentIndex].name;
    const p = parentOf.get(j);
    const actual = p == null ? null : canonicalName(spec, nodes[p]?.name ?? "");
    if (expected !== null && actual !== expected) parentMismatches.push(`${name}: parent '${actual}' expected '${expected}'`);
  });
  if (skin.inverseBindMatrices == null) issues.push({ level: "error", msg: "skin.inverseBindMatrices missing" });
  else {
    const acc = gltf.accessors?.[skin.inverseBindMatrices];
    if (!acc || acc.count !== skin.joints.length || acc.type !== "MAT4") issues.push({ level: "error", msg: "inverseBindMatrices accessor count/type mismatch" });
  }
  if (skin.joints.length > 256) issues.push({ level: "warn", msg: ">256 joints: JOINTS_0 must be UNSIGNED_SHORT" });
  for (const m of gltf.meshes ?? []) for (const pr of m.primitives) {
    if (pr.attributes.JOINTS_1 != null || pr.attributes.WEIGHTS_1 != null) issues.push({ level: "error", msg: "JOINTS_1/WEIGHTS_1 present: max 4 influences per vertex" });
  }
  const ok = missingCore.length === 0 && parentMismatches.length === 0 && !issues.some((x) => x.level === "error");
  return { ok, skinIndex, jointToRig, missingCore, parentMismatches, unknownJoints, issues };
}

/** Validate skin weights (Float32 WEIGHTS_0 view): normalized within epsilon, max 4 influences. */
export function validateWeights(weights: Float32Array, eps = 1e-3): { ok: boolean; badVertices: number } {
  let bad = 0;
  for (let i = 0; i < weights.length; i += 4) {
    const s = weights[i] + weights[i + 1] + weights[i + 2] + weights[i + 3];
    if (Math.abs(s - 1) > eps || weights[i] < 0 || weights[i + 1] < 0 || weights[i + 2] < 0 || weights[i + 3] < 0) bad++;
  }
  return { ok: bad === 0, badVertices: bad };
}

// ---------------------------------------------------------------------------------------
// Three.js adapter (structural typing — no import of 'three')
// ---------------------------------------------------------------------------------------
export interface ThreeNS {
  Bone: new () => any;
  Skeleton: new (bones: any[], boneInverses?: any[]) => any;
  Matrix4: new () => { fromArray(a: ArrayLike<number>): any };
}
/** Build THREE.Bone hierarchy + THREE.Skeleton from a rig. Bone names are canonical. */
export function toThreeSkeleton(THREE: ThreeNS, rig: Rig): { root: any; bones: any[]; skeleton: any } {
  const bones = rig.bones.map((b) => {
    const o = new THREE.Bone();
    o.name = b.name;
    o.position.set(b.t[0], b.t[1], b.t[2]);
    o.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]);
    o.scale.set(b.s[0], b.s[1], b.s[2]);
    return o;
  });
  rig.bones.forEach((b, i) => { if (b.parentIndex >= 0) bones[b.parentIndex].add(bones[i]); });
  const inverses = rig.bones.map((b) => new THREE.Matrix4().fromArray(b.inverseBind));
  const skeleton = new THREE.Skeleton(bones, inverses);
  return { root: bones[0], bones, skeleton };
}
/** Copy runtime rig local TRS onto an existing THREE skeleton (e.g. from GLTFLoader) using a bind report. */
export function applyRigToThree(rig: Rig, threeBones: any[], jointToRig: number[]): void {
  threeBones.forEach((tb, j) => {
    const ri = jointToRig[j];
    if (ri == null || ri < 0) return;
    const b = rig.bones[ri];
    tb.position.set(b.t[0], b.t[1], b.t[2]);
    tb.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]);
  });
}
/** Result of rebasing a spec-built rig onto a GLB's authored bind pose. */
export interface RebaseReport {
  bones: number; sockets: number;
  maxBoneDeltaM: number; worstBone: string;
  maxSocketDeltaM: number; worstSocket: string;
  boneDeltas: Record<string, number>; socketDeltas: Record<string, number>;
}
function nodeLocal(n: { translation?: number[]; rotation?: number[]; matrix?: number[] }): { t: Vec3; q: Quat } {
  if (n.matrix && n.matrix.length === 16) return { t: mGetTranslation(n.matrix), q: qNormalize(mGetRotation(n.matrix)) };
  const t = (n.translation ?? [0, 0, 0]) as number[];
  const q = (n.rotation ?? [0, 0, 0, 1]) as number[];
  return { t: [t[0], t[1], t[2]], q: qNormalize([q[0], q[1], q[2], q[3]]) };
}
/**
 * Rebase a rig (built from the spec for this character) onto the bind pose actually authored in a
 * glTF/GLB: rest translations/rotations of every matching joint and socket node are taken from the
 * file, bone lengths / spring tails are re-derived, and world + inverse-bind matrices are rebuilt.
 * Joint limits, springs, colliders and socket metadata stay from the spec. Without this,
 * applyRigToThree() would push spec-proportion translations onto a mesh skinned against slightly
 * different (Pod 3-authored) joint positions and stretch it by the difference (P4-RIG-3 QA finding).
 * The C++ AnimationController::BindModel() already binds against the file's node TRS, so this
 * keeps the Three.js runtime in parity with C++.
 */
export function rebaseRigToGltf(spec: SkeletonSpec, rig: Rig, gltf: GltfLike): RebaseReport {
  const nodes = gltf.nodes ?? [];
  const parentOf = new Map<number, number>();
  nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parentOf.set(c, i)));
  const byName = new Map<string, number>();
  nodes.forEach((n, i) => { const cn = canonicalName(spec, n.name ?? ""); if (cn && !byName.has(cn)) byName.set(cn, i); });
  const rep: RebaseReport = { bones: 0, sockets: 0, maxBoneDeltaM: 0, worstBone: "", maxSocketDeltaM: 0, worstSocket: "", boneDeltas: {}, socketDeltas: {} };
  const oldT = new Map<number, Vec3>();
  for (const b of rig.bones) {
    const ni = byName.get(b.name);
    if (ni == null) continue;
    const pi = parentOf.get(ni);
    const pName = pi == null ? null : canonicalName(spec, nodes[pi].name ?? "");
    const expected = b.parentIndex < 0 ? null : rig.bones[b.parentIndex].name;
    if (expected !== null && pName !== expected) continue; // wrong parent: keep spec rest (reported by inspectGltfSkeleton)
    const { t, q } = nodeLocal(nodes[ni]);
    const d = Math.hypot(t[0] - b.restT[0], t[1] - b.restT[1], t[2] - b.restT[2]);
    rep.boneDeltas[b.name] = d;
    if (d > rep.maxBoneDeltaM) { rep.maxBoneDeltaM = d; rep.worstBone = b.name; }
    oldT.set(b.index, b.restT);
    b.restT = t; b.restQ = q; b.t = [...t] as Vec3; b.q = [...q] as Quat; b.s = [...b.restS] as Vec3;
    rep.bones++;
  }
  // re-derive lengths / spring tails from the rebased child offsets (ratio-preserving for core bones)
  const ratio = (i: number): number => {
    const o = oldT.get(i); const b = rig.bones[i];
    const r = o ? Math.hypot(...b.restT) / Math.max(1e-9, Math.hypot(...o)) : 1;
    return Number.isFinite(r) && r > 0 ? r : 1;
  };
  for (const b of rig.bones) {
    const kids = rig.bones.filter((c) => c.parentIndex === b.index);
    if (b.tier === "secondary") {
      const kid = kids.find((c) => c.chain != null && c.chain === b.chain);
      const L = kid ? Math.hypot(...kid.restT) : 0;
      if (kid && L > 1e-6) { b.length = L; if (b.tail) b.tail = [...kid.restT] as Vec3; }
      else { const r = ratio(b.index); b.length *= r; if (b.tail) b.tail = vscale(b.tail, r); }
      continue;
    }
    const kid = kids.find((c) => c.tier !== "secondary" && Math.abs(c.restT[0]) < 1e-6 && Math.abs(c.restT[2]) < 1e-6);
    b.length *= kid ? ratio(kid.index) : ratio(b.index);
  }
  for (const so of rig.sockets) {
    const ni = byName.get(so.name);
    if (ni == null) continue;
    const pi = parentOf.get(ni);
    if (pi == null || canonicalName(spec, nodes[pi].name ?? "") !== so.parent) continue;
    const { t, q } = nodeLocal(nodes[ni]);
    const d = Math.hypot(t[0] - so.translation[0], t[1] - so.translation[1], t[2] - so.translation[2]);
    rep.socketDeltas[so.name] = d;
    if (d > rep.maxSocketDeltaM) { rep.maxSocketDeltaM = d; rep.worstSocket = so.name; }
    so.translation = t; so.rotation = q;
    rep.sockets++;
  }
  updateWorld(rig);
  for (const b of rig.bones) b.inverseBind = mInvertAffine(b.world);
  return rep;
}
/** World-space rotate helper used by IK: rotate bone so that world-quat delta is applied. */
export function applyWorldDelta(rig: Rig, b: RigBone, delta: Quat): void {
  const pw = parentWorldQuat(rig, b);
  const w = qMul(delta, qMul(pw, b.q));
  b.q = qNormalize(qMul(qConj(pw), w));
}
export { qRotate, add };

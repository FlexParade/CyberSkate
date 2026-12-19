// CyberSkate Pod 4 — pure-Node glTF 2.0 binary writer.
// Emits: rigs/<character>_rig.glb (skinned proxy mesh + full skeleton + socket nodes) for all 11
// riders + 3 NPC variants, rigs/gear_<class>_rig.glb for every gear rig, rigs/<character>_rig.json,
// rigs/CanonicalSkeleton.h (C++ table for Game/Animation/Skeleton.h) and rig_manifest.json (rig section).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildRig } from "../src/rigBuilder.ts";
import { mTransformPoint, mCompose, mMul } from "../src/math.ts";

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "..");
const spec = JSON.parse(readFileSync(join(ROOT, "skeleton-spec.json"), "utf8"));
const OUT = join(ROOT, "rigs");
mkdirSync(OUT, { recursive: true });

class GlbBuilder {
  constructor() { this.chunks = []; this.byteLength = 0; this.json = { asset: { version: "2.0", generator: "CyberSkate Pod4 export-base-rig-glb.mjs" }, scenes: [{ nodes: [] }], scene: 0, nodes: [], meshes: [], buffers: [], bufferViews: [], accessors: [] }; }
  view(typed, target) {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad) { this.chunks.push(new Uint8Array(pad)); this.byteLength += pad; }
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    this.chunks.push(bytes);
    const bv = { buffer: 0, byteOffset: this.byteLength, byteLength: bytes.byteLength };
    if (target) bv.target = target;
    this.byteLength += bytes.byteLength;
    this.json.bufferViews.push(bv);
    return this.json.bufferViews.length - 1;
  }
  accessor(typed, componentType, type, count, target, minmax = false) {
    const acc = { bufferView: this.view(typed, target), componentType, count, type };
    if (minmax) {
      const n = { VEC3: 3, VEC4: 4, SCALAR: 1 }[type];
      const min = new Array(n).fill(Infinity), max = new Array(n).fill(-Infinity);
      for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) { const v = typed[i * n + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
      acc.min = min.map((v) => Math.fround(v)); acc.max = max.map((v) => Math.fround(v));
    }
    this.json.accessors.push(acc);
    return this.json.accessors.length - 1;
  }
  toGlb() {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad) { this.chunks.push(new Uint8Array(pad)); this.byteLength += pad; }
    this.json.buffers = [{ byteLength: this.byteLength }];
    if (!this.json.meshes.length) delete this.json.meshes;
    if (!this.json.accessors.length) { delete this.json.accessors; delete this.json.bufferViews; this.json.buffers = []; delete this.json.buffers; }
    let js = Buffer.from(JSON.stringify(this.json), "utf8");
    const jpad = (4 - (js.length % 4)) % 4;
    js = Buffer.concat([js, Buffer.alloc(jpad, 0x20)]);
    const bin = Buffer.concat(this.chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
    const hasBin = this.byteLength > 0;
    const total = 12 + 8 + js.length + (hasBin ? 8 + bin.length : 0);
    const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(total, 8);
    const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
    const parts = [header, jh, js];
    if (hasBin) { const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4); parts.push(bh, bin); }
    return Buffer.concat(parts);
  }
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;
// C++ float literal: always carries a decimal point or exponent ("0f" is not valid C++, "0.0f" is).
const cf = (v) => { const t = String(r6(v)); return (/[.e]/.test(t) ? t : t + ".0") + "f"; };
const isIdentQ = (q) => Math.abs(q[0]) < 1e-9 && Math.abs(q[1]) < 1e-9 && Math.abs(q[2]) < 1e-9;

// Box proxy between bone head (0) and tail vector in bone-local space, transformed to bind (world) space.
function boneBox(b, rig, half) {
  let tail;
  if (b.tail) tail = b.tail;
  else {
    const kids = rig.bones.filter((c) => c.parentIndex === b.index && c.tier !== "secondary" && !/Twist|thumb/.test(c.name));
    const main = kids.find((c) => /forearm|hand|shin|shoe|fingers|toe|head/.test(c.name)) ?? kids[0];
    if (b.name === "hips") tail = [0, rig.bones[rig.byName.get("chest")].restT[1], 0];
    else if (b.name === "chest") tail = [0, rig.bones[rig.byName.get("head")].restT[1], 0];
    else if (main) tail = main.restT;
    else if (b.name === "head") tail = [0, 0.3 * rig.uniformScale, 0];
    else if (/shoe/.test(b.name)) tail = [0, -0.04, -b.length];
    else if (/toe/.test(b.name)) tail = [0, 0, -b.length];
    else tail = [0, -b.length, 0];
  }
  const L = Math.hypot(...tail) || 0.01;
  const d = tail.map((v) => v / L);
  const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(d, ref)), v = cross(d, u);
  const corners = [];
  for (const t of [0, 1]) for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    corners.push([0, 1, 2].map((k) => tail[k] * t + u[k] * su * half + v[k] * sv * half));
  }
  return corners.map((p) => mTransformPoint(b.world, p));
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const BOX_IDX = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];

function exportCharacter(id, proportionsOrId, chains, opts = {}) {
  const rig = typeof proportionsOrId === "string" ? buildRig(spec, proportionsOrId, opts) : buildRig(spec, proportionsOrId, { secondaryTemplates: chains, id });
  const g = new GlbBuilder();
  const nodes = g.json.nodes;
  rig.bones.forEach((b) => {
    const n = { name: b.name, translation: b.restT.map(r6) };
    if (!isIdentQ(b.restQ)) n.rotation = b.restQ.map(r6);
    n.extras = { tier: b.tier, deform: b.deform, ...(b.limits ? { limitsDeg: b.limits } : {}), ...(b.spring ? { spring: b.spring } : {}) };
    nodes.push(n);
  });
  rig.bones.forEach((b, i) => { if (b.parentIndex >= 0) (nodes[b.parentIndex].children ??= []).push(i); });
  for (const so of rig.sockets) {
    const pi = rig.byName.get(so.parent);
    const n = { name: so.name, translation: so.translation.map(r6), extras: { socket: true, locked: !!so.locked } };
    if (!isIdentQ(so.rotation)) n.rotation = so.rotation;
    nodes.push(n);
    (nodes[pi].children ??= []).push(nodes.length - 1);
  }
  // skinned proxy mesh (rigid 1-bone weights + 2-bone blend at limb joints)
  const pos = [], joints = [], weights = [], idx = [];
  for (const b of rig.bones) {
    if (!b.deform) continue;
    const half = (b.name === "hips" ? 0.12 : b.name === "chest" ? 0.15 : b.name === "head" ? 0.1 : b.tier === "secondary" ? 0.02 : /hand|fingers|thumb|toe/.test(b.name) ? 0.025 : 0.045) * rig.uniformScale;
    const c = boneBox(b, rig, half);
    const base = pos.length / 3;
    c.forEach((p, k) => {
      pos.push(...p);
      const blendParent = k < 4 && b.parentIndex > 0 && rig.bones[b.parentIndex].deform && b.tier !== "secondary";
      if (blendParent) { joints.push(b.index, b.parentIndex, 0, 0); weights.push(0.7, 0.3, 0, 0); }
      else { joints.push(b.index, 0, 0, 0); weights.push(1, 0, 0, 0); }
    });
    BOX_IDX.forEach((v) => idx.push(base + v));
  }
  const vcount = pos.length / 3;
  const P = g.accessor(new Float32Array(pos), 5126, "VEC3", vcount, 34962, true);
  const big = rig.bones.length > 255;
  const J = g.accessor(big ? new Uint16Array(joints) : new Uint8Array(joints), big ? 5123 : 5121, "VEC4", vcount, 34962);
  const W = g.accessor(new Float32Array(weights), 5126, "VEC4", vcount, 34962);
  const I = g.accessor(new Uint16Array(idx), 5123, "SCALAR", idx.length, 34963);
  const ibm = new Float32Array(rig.bones.length * 16);
  rig.bones.forEach((b, i) => ibm.set(b.inverseBind, i * 16));
  const IBM = g.accessor(ibm, 5126, "MAT4", rig.bones.length);
  g.json.meshes.push({ name: `${id}_proxy`, primitives: [{ attributes: { POSITION: P, JOINTS_0: J, WEIGHTS_0: W }, indices: I, mode: 4 }] });
  g.json.skins = [{ name: `${id}_skin`, joints: rig.bones.map((_, i) => i), inverseBindMatrices: IBM, skeleton: 0 }];
  nodes.push({ name: `${id}_proxy_mesh`, mesh: 0, skin: 0 });
  g.json.scenes[0].nodes = [0, nodes.length - 1];
  g.json.extras = { cyberskate: { character: id, specVersion: spec.version, forward: "-Z", up: "+Y", units: "m", proportions: rig.proportions, boneCount: rig.bones.length } };
  const fname = id === "rider-rig-base" ? "rider-rig-base" : `${id}_rig`;
  const file = join(OUT, `${fname}.glb`);
  writeFileSync(file, g.toGlb());
  writeFileSync(join(OUT, `${fname}.json`), JSON.stringify({
    character: id, specVersion: spec.version, coordinateSystem: spec.coordinateSystem, proportions: rig.proportions, uniformScale: rig.uniformScale,
    bones: rig.bones.map((b) => ({ index: b.index, name: b.name, parentIndex: b.parentIndex, tier: b.tier, translation: b.restT.map(r6), rotation: b.restQ.map(r6), length: r6(b.length), spring: b.spring ?? undefined })),
    sockets: rig.sockets.map((s) => ({ name: s.name, parent: s.parent, translation: s.translation.map(r6), rotation: s.rotation })),
  }, null, 1));
  return { id, file: `rigs/${fname}.glb`, json: `rigs/${fname}.json`, bones: rig.bones.length, secondaryBones: rig.bones.filter((b) => b.tier === "secondary").length, vertices: vcount, heightM: rig.proportions.heightM };
}

function exportGear(gid) {
  const gr = spec.gearRigs[gid];
  const g = new GlbBuilder();
  const nodes = g.json.nodes;
  gr.bones.forEach((b) => nodes.push({ name: b.name, translation: b.t, extras: { gearBone: true, ...(b.secondary ? { secondary: true } : {}), ...(b.driver ? { driver: b.driver } : {}) } }));
  gr.bones.forEach((b, i) => { if (b.parent) (nodes[gr.bones.findIndex((x) => x.name === b.parent)].children ??= []).push(i); });
  // tiny marker cube mesh shared by every node (visual debug in three.js editor)
  const s = 0.015;
  const cube = [];
  for (const z of [-s, s]) for (const [x, y] of [[-s, -s], [s, -s], [s, s], [-s, s]]) cube.push(x, y, z);
  const P = g.accessor(new Float32Array(cube), 5126, "VEC3", 8, 34962, true);
  const I = g.accessor(new Uint16Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]), 5123, "SCALAR", 36, 34963);
  g.json.meshes.push({ name: "marker", primitives: [{ attributes: { POSITION: P }, indices: I }] });
  nodes.forEach((n) => { n.mesh = 0; });
  const roots = gr.bones.map((b, i) => (b.parent ? -1 : i)).filter((i) => i >= 0);
  g.json.scenes[0].nodes = roots;
  g.json.extras = { cyberskate: { gear: gid, variantOf: gr.variantOf ?? null, origin: gr.origin, contacts: gr.contacts, profile: spec.gearProfiles[gid] } };
  const file = join(OUT, `gear_${gid}_rig.glb`);
  writeFileSync(file, g.toGlb());
  return { id: gid, file: `rigs/gear_${gid}_rig.glb`, bones: gr.bones.length, roots: roots.length };
}

const chars = spec.characters.map((c) => exportCharacter(c.id, c.id));
const npcs = spec.npcVariants.map((n) => exportCharacter(n.id, n.proportions, n.secondaryChains));
const gears = Object.keys(spec.gearRigs).map(exportGear);
const baseRig = exportCharacter("rider-rig-base", "chrom", null, { includeSecondary: false });

// C++ header for Full Code pod (Game/Animation/Skeleton.h compatible Bone{name,parent})
const base = buildRig(spec, "chrom", { includeSecondary: false });
let h = `// AUTO-GENERATED by rigging-motion/scripts/export-base-rig-glb.mjs — do not edit by hand.\n// CyberSkate canonical skeleton (spec ${spec.version}). Y-up, -Z forward, meters, quaternion xyzw.\n#pragma once\n#include <array>\nnamespace CyberSkate { namespace Rig {\nstruct BoneDef { const char* name; int parent; float t[3]; float q[4]; };\nstruct SocketDef { const char* name; int bone; float t[3]; float q[4]; };\n`;
h += `constexpr int kCoreBoneCount = ${spec.coreBoneCount};\nconstexpr int kBoneCount = ${base.bones.length};\ninline constexpr std::array<BoneDef, ${base.bones.length}> kBones = {{\n`;
h += base.bones.map((b) => `  {"${b.name}", ${b.parentIndex}, {${b.restT.map((v) => cf(v)).join(", ")}}, {${b.restQ.map((v) => cf(v)).join(", ")}}},`).join("\n") + "\n}};\n";
h += `inline constexpr std::array<SocketDef, ${base.sockets.length}> kSockets = {{\n` + base.sockets.map((s) => `  {"${s.name}", ${base.byName.get(s.parent)}, {${s.translation.map((v) => cf(v)).join(", ")}}, {${s.rotation.map((v) => cf(v)).join(", ")}}},`).join("\n") + "\n}};\n";
const mandatory = spec.sockets.filter((s) => s.locked).map((s) => s.name);
if (mandatory.length !== 14) throw new Error(`expected 14 mandatory (locked) sockets, got ${mandatory.length}`);
h += `// 14 mandatory sockets (VISION_AND_SPECS v1.3.1): 7 OutfitSlot originals + 7 roster sockets (v1.1).\nconstexpr int kMandatorySocketCount = ${mandatory.length};\ninline constexpr std::array<const char*, ${mandatory.length}> kMandatorySockets = {{ ${mandatory.map((n) => `"${n}"`).join(", ")} }};\n`;
h += `constexpr bool NameEq(const char* a, const char* b) { while (*a && *a == *b) { ++a; ++b; } return *a == *b; }\n`;
h += `/** Canonical bone index for a joint/node name, or -1. */\nconstexpr int FindBoneIndex(const char* name) { for (int i = 0; i < kBoneCount; ++i) if (NameEq(kBones[i].name, name)) return i; return -1; }\n`;
h += `/** Index into kSockets for a socket name, or -1. */\nconstexpr int FindSocketIndex(const char* name) { for (int i = 0; i < (int)kSockets.size(); ++i) if (NameEq(kSockets[i].name, name)) return i; return -1; }\n`;
const aliasPairs = Object.values(spec.aliases ?? {}).flatMap((tbl) => (tbl && typeof tbl === "object" ? Object.entries(tbl) : [])).filter(([a, c]) => typeof c === "string" && base.byName.has(c));
h += `struct BoneAlias { const char* alias; const char* bone; };\nconstexpr int kBoneAliasCount = ${aliasPairs.length};\ninline constexpr std::array<BoneAlias, ${aliasPairs.length}> kBoneAliases = {{\n` + aliasPairs.map(([a, c]) => `  {"${a}", "${c}"},`).join("\n") + "\n}};\n";
h += `/** FindBoneIndex, then DCC aliases (mixamo / blender / snake_case) from skeleton-spec.json. */\nconstexpr int ResolveBoneIndex(const char* name) { const int i = FindBoneIndex(name); if (i >= 0) return i; for (const auto& a : kBoneAliases) if (NameEq(a.alias, name)) return FindBoneIndex(a.bone); return -1; }\n`;
h += `enum class BoneId : int { ${base.bones.map((b, i) => `${b.name[0].toUpperCase() + b.name.slice(1)} = ${i}`).join(", ")} };\n} }\n`;
writeFileSync(join(OUT, "CanonicalSkeleton.h"), h);

// rig_manifest.json — merge, never clobber sections owned by Motion & Animation Fluidity Lead
const manPath = join(ROOT, "rig_manifest.json");
const existing = existsSync(manPath) ? JSON.parse(readFileSync(manPath, "utf8")) : {};
const manifest = {
  ...existing,
  $schema: existing.$schema ?? "cyberskate.rig_manifest/1.0",
  coordinateSystem: spec.coordinateSystem,
  rigging: {
    owner: "Rigging & Skeleton Lead (Pod 4)",
    spec: "rigging-motion/skeleton-spec.json",
    docs: "rigging-motion/RIG_SPEC.md",
    runtime: ["src/rigTypes.ts", "src/math.ts", "src/rigBuilder.ts", "src/ikSolver.ts", "src/footPlanting.ts", "src/socketManager.ts", "src/secondaryMotion.ts"].map((f) => `rigging-motion/${f}`),
    cppHeader: "rigging-motion/rigs/CanonicalSkeleton.h",
    coreBones: spec.bones.filter((b) => b.tier === "core").map((b) => ({ id: b.index, name: b.name, parent: b.parent })),
    extendedBones: spec.bones.filter((b) => b.tier === "extended").map((b) => ({ id: b.index, name: b.name, parent: b.parent })),
    sockets: spec.sockets.map((s) => ({ name: s.name, parent: s.parent, translation: s.translation, rotation: s.rotation, locked: !!s.locked })),
    characters: chars.map((c) => ({ ...c, glb: `rigging-motion/${c.file}`, json: `rigging-motion/${c.json}` })),
    npcs: npcs.map((c) => ({ ...c, glb: `rigging-motion/${c.file}`, json: `rigging-motion/${c.json}` })),
    baseRig: { ...baseRig, glb: `rigging-motion/${baseRig.file}`, note: "Chrom proportions, core 16 + extended 8, no secondary chains — the canonical rig Pod 3 skins against" },
    gearRigs: gears.map((g) => ({ ...g, glb: `rigging-motion/${g.file}` })),
    gearClasses: spec.gearClasses,
    updated: new Date().toISOString(),
  },
};
if (!("clips" in manifest)) manifest.clips = { owner: "Motion & Animation Fluidity Lead (Pod 4)", status: "pending — owned by Motion & Animation Fluidity Lead", items: [] };
if (!("blendMatrix" in manifest)) manifest.blendMatrix = { owner: "Motion & Animation Fluidity Lead (Pod 4)", status: "pending", transitions: [] };
writeFileSync(manPath, JSON.stringify(manifest, null, 2) + "\n");

console.log(JSON.stringify({ characters: chars.map((c) => `${c.id}:${c.bones}b/${c.secondaryBones}sec/${c.heightM}m`), npcs: npcs.map((c) => `${c.id}:${c.bones}`), gears: gears.map((g) => `${g.id}:${g.bones}`) }, null, 1));

// CyberSkate - Pod 3 NPC & Rival Crew runtime (owner: 3D Environment & Prop Modeler).
//
//   import * as Npc from "../models/npcs/three/index.js";
//   const loader = new GLTFLoader();
//   const cop   = await Npc.loadNpcAsset("npc_police_patrol", loader);            // .glb, procedural fallback
//   const squad = await Npc.createRivalSquad("volt_vandals", { gltfLoader: loader }); // 1 leader + 3 members
//   const crowd = await Npc.createInstancedCrowd({ gltfLoader: loader, count: 120 }); // far-crowd InstancedMeshes
//
// Conventions: 1 unit = 1 m, +Y up, characters face -Z, origin = ground between soles. Skeleton = locked
// 16-bone `cyberskate_humanoid_16` (RIG_SPEC.md), rest = Pod 4 A-pose. Canonical GLBs face -Z, so drive them
// with rotation.y = sim.yaw (no +PI; see RIG_SPEC §1).
import * as THREE from "three";
import { SKELETON_ID, CORE_BONES, PALETTE_SLOTS, NPC_RIGS, NPC_FACTIONS, NPC_ROSTER } from "./npc_data.js";

export { SKELETON_ID, CORE_BONES, PALETTE_SLOTS, NPC_RIGS, NPC_FACTIONS, NPC_ROSTER };
export const DEFAULT_GLB_BASE = new URL("../glb/", import.meta.url).href;
export const DEFAULT_TEXTURE_BASE = new URL("../textures/", import.meta.url).href;
export const FACTION_IDS = Object.keys(NPC_FACTIONS);
export const CIVILIAN_IDS = NPC_ROSTER.filter((e) => e.role === "civilian").map((e) => e.id);
export const NPC_IDS = NPC_ROSTER.map((e) => e.id);

const BY_ID = new Map();
for (const e of NPC_ROSTER) BY_ID.set(e.id, e);

/** Ids: `npc_civilian_a|b|c`, `npc_police_patrol`, `npc_crew_<faction>_member|leader`. `entry.pairsWith` names the
 *  3D Character & Gear Modeler's hero-detail mesh for the same role (models/npcs/<pairsWith>.glb), if any. */
export function getNpcEntry(id) {
  const e = BY_ID.get(id);
  if (!e) throw new Error(`[npcs] unknown NPC id "${id}"`);
  return e;
}

export function npcGlbUrl(id, lod = 0, base = DEFAULT_GLB_BASE) {
  const e = getNpcEntry(id);
  const l = e.lods.find((x) => x.level === lod) || e.lods[0];
  return new URL(l.file, base).href;
}

// ------------------------------------------------------------------ materials / palette hooks
const _toonRamp = (() => {
  const d = new Uint8Array([90, 90, 90, 255, 180, 180, 180, 255, 255, 255, 255, 255]); // 3-band cel ramp
  const t = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const _matCache = new Map();

/** Swap GLTF PBR materials for shared cel-shaded materials (one body + one neon per NPC id). */
export function applyNpcCelMaterials(root, id, { toon = true } = {}) {
  const e = getNpcEntry(id);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const neon = o.material && (o.material.name || "").endsWith("_neon");
    const key = `${e.id}:${neon ? "neon" : "body"}:${toon}`;
    let m = _matCache.get(key);
    if (!m) {
      m = neon
        ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })
        : toon ? new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: _toonRamp }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
      m.name = `${e.id}_${neon ? "neon" : "body"}`;
      m.userData.hook = `cyberskate.npc.palette.${e.faction}` + (neon ? ".emissive" : "");
      _matCache.set(key, m);
    }
    o.material = m;
    o.castShadow = !neon;
  });
  return root;
}

/** Pod 2 colorway hook: palette PNG (64x64, 4x4 slot grid) mapped via TEXCOORD_0. Replaces vertex colours. */
export function applyPaletteTexture(root, texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.flipY = false;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.map = texture; o.material.vertexColors = false; o.material.needsUpdate = true;
  });
  return root;
}

// ------------------------------------------------------------------ skeleton helpers
function buildBones(rigId) {
  const rig = NPC_RIGS[rigId];
  const bones = rig.bones.map((b) => {
    const bone = new THREE.Bone(); bone.name = b.name;
    bone.position.fromArray(b.t); bone.quaternion.fromArray(b.q); return bone;
  });
  rig.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
  const byName = Object.fromEntries(bones.map((b) => [b.name, b]));
  for (const s of rig.sockets) {
    const o = new THREE.Object3D(); o.name = s.name; o.position.fromArray(s.t); o.userData.socket = true;
    if (byName[s.parent]) byName[s.parent].add(o);
  }
  return bones;
}

/** SkeletonUtils.clone equivalent: clones bones, shares geometry + material buffers (GPU memory shared). */
export function cloneSkinned(source) {
  const clone = source.clone(true);
  const srcMeshes = [], dstMeshes = [];
  source.traverse((o) => o.isSkinnedMesh && srcMeshes.push(o));
  clone.traverse((o) => o.isSkinnedMesh && dstMeshes.push(o));
  const bonesByName = new Map();
  clone.traverse((o) => o.isBone && bonesByName.set(o.name, o));
  srcMeshes.forEach((src, i) => {
    const dst = dstMeshes[i];
    const bones = src.skeleton.bones.map((b) => bonesByName.get(b.name));
    dst.bind(new THREE.Skeleton(bones, src.skeleton.boneInverses), src.bindMatrix);
  });
  return clone;
}

export function findSocket(root, name) { return root.getObjectByName(name) || null; }

// ------------------------------------------------------------------ procedural fallback (same rig & palette)
function hex(c) { return new THREE.Color(c); }

/** Procedural 16-bone skinned stand-in (rigid-weighted primitives in palette colours). */
export function buildProceduralNpc(id) {
  const e = getNpcEntry(id);
  const rig = NPC_RIGS[e.rig];
  const bones = buildBones(e.rig);
  const root = bones[0];
  root.updateMatrixWorld(true);
  const idx = Object.fromEntries(CORE_BONES.map((n, i) => [n, i]));
  const s = rig.heightM / 1.75;
  const P = e.palette;
  // [bone, geometry, local offset, colour slot]
  const parts = [
    ["hips", new THREE.CylinderGeometry(0.16 * s, 0.15 * s, 0.24 * s, 8), [0, 0.02 * s, 0], "secondary"],
    ["chest", new THREE.CylinderGeometry(0.2 * s, 0.18 * s, 0.4 * s, 8), [0, 0.18 * s, 0], "primary"],
    ["head", new THREE.SphereGeometry(0.13 * s, 8, 6), [0, 0.19 * s, 0], "skin"],
  ];
  for (const side of ["L", "R"]) {
    parts.push([`arm${side}`, new THREE.CylinderGeometry(0.065 * s, 0.055 * s, 0.31 * s, 6), [0, -0.155 * s, 0], "primary"]);
    parts.push([`forearm${side}`, new THREE.CylinderGeometry(0.055 * s, 0.045 * s, 0.275 * s, 6), [0, -0.1375 * s, 0], "primary"]);
    parts.push([`hand${side}`, new THREE.SphereGeometry(0.05 * s, 6, 4), [0, -0.055 * s, 0], "strap"]);
    parts.push([`thigh${side}`, new THREE.CylinderGeometry(0.1 * s, 0.085 * s, 0.385 * s, 8), [0, -0.19 * s, 0], "secondary"]);
    parts.push([`shin${side}`, new THREE.CylinderGeometry(0.085 * s, 0.085 * s, 0.33 * s, 8), [0, -0.165 * s, 0], "secondary"]);
    parts.push([`shoe${side}`, new THREE.BoxGeometry(0.13 * s, 0.11 * s, 0.29 * s), [0, -0.005 * s, -0.065 * s], "boots"]);
  }
  const geos = [];
  for (const [bn, g, off, slot] of parts) {
    const bone = bones[idx[bn]];
    g.translate(off[0], off[1], off[2]);
    g.applyMatrix4(bone.matrixWorld);
    const n = g.attributes.position.count;
    const ji = new Uint16Array(n * 4), jw = new Float32Array(n * 4), col = new Float32Array(n * 3);
    const c = hex(P[slot]);
    for (let i = 0; i < n; i++) { ji[i * 4] = idx[bn]; jw[i * 4] = 1; col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(ji, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(jw, 4));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geos.push(g.index ? g.toNonIndexed() : g);
  }
  const merged = mergeNonIndexed(geos);
  const mesh = new THREE.SkinnedMesh(merged, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: _toonRamp }));
  mesh.name = `${e.id}_procedural`;
  const group = new THREE.Group(); group.name = e.id;
  group.add(root); group.add(mesh);
  mesh.bind(new THREE.Skeleton(bones));
  group.userData = { npcId: e.id, source: "procedural", faction: e.faction, role: e.role, skeleton: SKELETON_ID };
  return group;
}

function mergeNonIndexed(geos) {
  const names = ["position", "normal", "uv", "color", "skinIndex", "skinWeight"];
  const out = new THREE.BufferGeometry();
  for (const nm of names) {
    const first = geos[0].attributes[nm]; if (!first) continue;
    const total = geos.reduce((s, g) => s + g.attributes[nm].array.length, 0);
    const arr = new first.array.constructor(total);
    let o = 0; for (const g of geos) { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; }
    out.setAttribute(nm, new first.constructor(arr, first.itemSize));
  }
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

// ------------------------------------------------------------------ loading
const _gltfCache = new Map();
function loadGltf(url, loader) {
  if (!_gltfCache.has(url)) _gltfCache.set(url, new Promise((res, rej) => loader.load(url, res, undefined, rej)));
  return _gltfCache.get(url);
}

/**
 * Load an NPC as a skinned, posable Object3D (bones + sockets). Template GLTFs are cached and every call
 * returns a skeleton clone that shares geometry/material buffers.
 * @returns {Promise<THREE.Object3D>} with userData { npcId, source: "glb"|"procedural", lod, faction, role }
 */
export async function loadNpcAsset(id, gltfLoader, { lod = 0, baseUrl = DEFAULT_GLB_BASE, toon = true, fallback = true } = {}) {
  const e = getNpcEntry(id);
  if (!gltfLoader) { if (fallback) return buildProceduralNpc(e.id); throw new Error("[npcs] gltfLoader required"); }
  try {
    const gltf = await loadGltf(npcGlbUrl(e.id, lod, baseUrl), gltfLoader);
    if (!gltf.scene.userData.__celApplied) { applyNpcCelMaterials(gltf.scene, e.id, { toon }); gltf.scene.userData.__celApplied = true; }
    const obj = cloneSkinned(gltf.scene);
    obj.name = e.id;
    obj.userData = { npcId: e.id, source: "glb", lod, faction: e.faction, role: e.role, skeleton: SKELETON_ID, instancingGroup: e.instancingGroup };
    return obj;
  } catch (err) {
    if (!fallback) throw err;
    console.warn(`[npcs] ${e.id} GLB unavailable (${err && err.message}); using procedural fallback`);
    return buildProceduralNpc(e.id);
  }
}

/** Rest-pose static geometry per material, for GPU instancing (far LOD crowds). */
async function staticParts(id, gltfLoader, lod, baseUrl) {
  const obj = await loadNpcAsset(id, gltfLoader, { lod, baseUrl });
  obj.updateMatrixWorld(true);
  const parts = [];
  obj.traverse((o) => { if (o.isMesh) parts.push({ geometry: o.geometry, material: o.material }); });
  return parts;
}

/**
 * Far-crowd batching: one THREE.InstancedMesh per (civilian variant x material) in rest pose (LOD1 by default),
 * so 100s of distant pedestrians cost <= 6 draw calls. Near NPCs should use loadNpcAsset() (skinned clones).
 * @returns {Promise<THREE.Group>} group.userData.instances = [{ id, mesh(es), index }]
 */
export async function createInstancedCrowd({ gltfLoader, ids = CIVILIAN_IDS, count = 60, lod = 1, area = [40, 40], seed = 1337, baseUrl = DEFAULT_GLB_BASE } = {}) {
  let r = seed >>> 0; const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
  const group = new THREE.Group(); group.name = "npc_instanced_crowd";
  const per = ids.map((_, i) => Math.floor(count / ids.length) + (i < count % ids.length ? 1 : 0));
  const dummy = new THREE.Object3D(); const tint = new THREE.Color();
  const instances = [];
  for (let k = 0; k < ids.length; k++) {
    const parts = await staticParts(ids[k], gltfLoader, lod, baseUrl);
    const meshes = parts.map((p) => {
      const im = new THREE.InstancedMesh(p.geometry, p.material, per[k]);
      im.name = `${getNpcEntry(ids[k]).instancingGroup}_lod${lod}_${p.material.name || "mat"}`;
      im.frustumCulled = false; group.add(im); return im;
    });
    for (let i = 0; i < per[k]; i++) {
      dummy.position.set((rnd() - 0.5) * area[0], 0, (rnd() - 0.5) * area[1]);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      const sc = 0.94 + rnd() * 0.1; dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
      tint.setHSL(rnd(), 0.15, 0.85 + rnd() * 0.15);
      for (const im of meshes) { im.setMatrixAt(i, dummy.matrix); if (!im.material.isMeshBasicMaterial) im.setColorAt(i, tint); }
      instances.push({ id: ids[k], index: i, meshes });
    }
    for (const im of meshes) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  }
  group.userData = { instances, lod, draws: group.children.length };
  return group;
}

/** VISION v1.5 §2E squad: 1 unique leader + 3 identical members (shared geometry/material buffers). */
export const SQUAD_FORMATION = [
  { slot: "leader", offset: [0, 0, 0] },
  { slot: "member", offset: [-1.4, 0, 1.6] },
  { slot: "member", offset: [1.4, 0, 1.6] },
  { slot: "member", offset: [0, 0, 2.8] },
];

/**
 * Build a 4-skater rival squad facing -Z. Members are skinned clones of one cached GLB (shared buffers,
 * individually animatable); pass { memberInstancedLod: 1 } to get an InstancedMesh batch instead (far view).
 */
export async function createRivalSquad(factionId, { gltfLoader, lod = 0, baseUrl = DEFAULT_GLB_BASE, memberInstancedLod = null } = {}) {
  if (!NPC_FACTIONS[factionId]) throw new Error(`[npcs] unknown faction "${factionId}" (expected ${FACTION_IDS.join(", ")})`);
  const squad = new THREE.Group(); squad.name = `rival_squad_${factionId}`;
  const leaderId = `npc_crew_${factionId}_leader`, memberId = `npc_crew_${factionId}_member`;
  const members = [];
  const leader = await loadNpcAsset(leaderId, gltfLoader, { lod, baseUrl });
  leader.position.fromArray(SQUAD_FORMATION[0].offset); squad.add(leader);
  const memberSlots = SQUAD_FORMATION.filter((f) => f.slot === "member");
  if (memberInstancedLod !== null) {
    const parts = await staticParts(memberId, gltfLoader, memberInstancedLod, baseUrl);
    const d = new THREE.Object3D();
    for (const p of parts) {
      const im = new THREE.InstancedMesh(p.geometry, p.material, memberSlots.length);
      im.name = `${memberId}_instanced_lod${memberInstancedLod}`;
      memberSlots.forEach((f, i) => { d.position.fromArray(f.offset); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
      im.instanceMatrix.needsUpdate = true; squad.add(im); members.push(im);
    }
  } else {
    for (const f of memberSlots) {
      const m = await loadNpcAsset(memberId, gltfLoader, { lod, baseUrl });
      m.position.fromArray(f.offset); squad.add(m); members.push(m);
    }
  }
  squad.userData = { faction: factionId, factionName: NPC_FACTIONS[factionId].name, leader, members, squadSize: 4, gear: NPC_FACTIONS[factionId].gear };
  return squad;
}

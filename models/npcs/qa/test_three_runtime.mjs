// Three.js r170 runtime check for models/npcs/three/index.js (run with a node_modules resolving "three").
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as Npc from "../three/index.js";
globalThis.self = globalThis;
const gl = new GLTFLoader();
const loader = { load(url, onLoad, _p, onErr) {
  try { const b = fs.readFileSync(fileURLToPath(url)); gl.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), "", onLoad, onErr); } catch (e) { onErr(e); } } };
let fails = 0; const fail = (m) => { fails++; console.log("FAIL", m); };
const man = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url)));
for (const m of man.models) for (const l of m.lods) {
  const o = await Npc.loadNpcAsset(m.id, loader, { lod: l.level, fallback: false });
  let sk = 0, tris = 0, bones = null;
  o.traverse((x) => { if (x.isSkinnedMesh) { sk++; tris += x.geometry.index.count / 3; bones = x.skeleton.bones.map((b) => b.name); } });
  if (!sk) fail(`${m.id} no SkinnedMesh`);
  if (tris !== l.tri_count) fail(`${m.id} lod${l.level} tris ${tris} != ${l.tri_count}`);
  if (JSON.stringify(bones) !== JSON.stringify(Npc.CORE_BONES)) fail(`${m.id} bones mismatch`);
  o.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(o);
  if (Math.abs(bb.min.y) > 1e-3) fail(`${m.id} min.y ${bb.min.y}`);
  for (const s of l.sockets) if (!Npc.findSocket(o, s)) fail(`${m.id} missing socket ${s}`);
}
if (Npc.getNpcEntry("npc_crew_iron_tide_member").pairsWith !== "npc_rival_iron_tide_member") fail("pairsWith");
for (const f of Npc.FACTION_IDS) {
  const sq = await Npc.createRivalSquad(f, { gltfLoader: loader });
  if (sq.userData.members.length !== 3) fail(`${f} squad members`);
  const g = new Set(); sq.userData.members.forEach((mm) => mm.traverse((x) => x.isSkinnedMesh && g.add(x.geometry.uuid)));
  if (g.size > 2) fail(`${f} members don't share geometry (${g.size})`);
  // pose one member independently -> must not move another
  const b0 = sq.userData.members[0].getObjectByName("armR"), b1 = sq.userData.members[1].getObjectByName("armR");
  b0.rotation.x = 1; if (b1.rotation.x !== 0) fail(`${f} skeletons shared`);
  const sqi = await Npc.createRivalSquad(f, { gltfLoader: loader, memberInstancedLod: 1 });
  if (!sqi.userData.members.every((im) => im.isInstancedMesh && im.count === 3)) fail(`${f} instanced members`);
}
const crowd = await Npc.createInstancedCrowd({ gltfLoader: loader, count: 120 });
const inst = crowd.children.reduce((s, c) => s + c.count, 0);
console.log("crowd draws", crowd.children.length, "instances(sum over material batches)", inst);
const proc = Npc.buildProceduralNpc("npc_police_patrol"); let ps = 0; proc.traverse((x) => x.isSkinnedMesh && ps++);
if (!ps) fail("procedural fallback");
const fb = await Npc.loadNpcAsset("npc_civilian_a", loader, { baseUrl: "file:///nonexistent/" });
if (fb.userData.source !== "procedural") fail("fallback path");
console.log(fails ? `FAILS ${fails}` : "THREE RUNTIME OK: all NPC GLBs load as SkinnedMesh (r" + THREE.REVISION + "), squads x4, crowd, pairsWith, fallback");

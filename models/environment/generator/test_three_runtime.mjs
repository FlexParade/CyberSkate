import fs from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as Env from "../three/index.js";
// Node has no image decoding: stub texture loads (geometry/material/extras are what we validate here)
globalThis.self = globalThis;
THREE.TextureLoader.prototype.load = function (url, onLoad) { const t = new THREE.Texture(); setTimeout(() => onLoad && onLoad(t)); return t; };
const man = JSON.parse(fs.readFileSync("/workspace/CyberSkate/models/environment/manifest.json"));
const GLB = "/workspace/CyberSkate/models/environment/";
let fails = 0; const fail = (m) => { fails++; console.log("FAIL", m); };
const tris = (geoMap) => [...geoMap.values()].reduce((s, g) => s + g.index.count / 3, 0);
for (const a of man.assets) {
  if (!Env.ENVIRONMENT_BUILDERS[a.id]) fail(`no builder ${a.id}`);
  for (const l of a.lod_levels) {
    const g = Env.buildGeometriesFromRecipe(a.id, { lod: l.level });
    if (tris(g) !== l.tri_count) fail(`${a.id} lod${l.level} tris ${tris(g)} != ${l.tri_count}`);
    if (l.level === 0 && g.size !== a.gpu_instancing.materialCount) fail(`${a.id} material count ${g.size} != ${a.gpu_instancing.materialCount}`);
  }
  const grp = Env.buildEnvironmentAsset(a.id);
  const bb = new THREE.Box3().setFromObject(grp);
  const d = Math.max(...[0,1,2].map(k => Math.abs(bb.min.getComponent(k) - a.bbox.min[k]) + Math.abs(bb.max.getComponent(k) - a.bbox.max[k])));
  if (d > 2e-3) fail(`${a.id} bbox diff ${d}`);
}
console.log("procedural vs manifest checked:", man.assets.length, "assets");
const loader = new GLTFLoader();
let parsed = 0, glbTris = 0;
for (const a of man.assets) for (const l of a.lod_levels) {
  const buf = fs.readFileSync(GLB + l.path.replace("environment/", ""));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new Promise((res, rej) => loader.parse(ab, "", res, rej)).catch(e => { fail(`${l.path} parse ${e.message}`); return null; });
  if (!gltf) continue;
  let t = 0; gltf.scene.traverse(o => { if (o.isMesh) t += o.geometry.index.count / 3; });
  if (t !== l.tri_count) fail(`${l.path} loader tris ${t} != ${l.tri_count}`);
  if (l.level === 0) { let has = false; gltf.scene.traverse(o => { if (o.userData.cyberskate) has = true; }); if (!has) fail(`${a.id} missing extras`); glbTris += t; }
  parsed++;
}
console.log("GLTFLoader parsed:", parsed, "files; LOD0 tris", glbTris);
// loadEnvironmentAsset fallback path (no loader) + fake failing loader
const fb = await Env.loadEnvironmentAsset("prop_dumpster", { loadAsync: async () => { throw new Error("404"); } }, { onFallback: () => {} });
if (fb.userData.cyberskate.source !== "procedural") fail("fallback");
const ok = await Env.loadEnvironmentAsset("rail_neon_plaza", { loadAsync: async () => new Promise((res, rej) => { const b = fs.readFileSync(GLB + "glb/rail_neon_plaza.glb"); loader.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), "", res, rej); }) });
if (ok.userData.cyberskate.source !== "glb") fail("glb path");
// presets
for (const [name, fn] of Object.entries({ downtown: Env.buildDowntownPreset, harbor: Env.buildHarborPreset, industrial: Env.buildIndustrialPreset, rooftops: Env.buildRooftopsPreset, nightmarket: Env.buildNightMarketPreset })) {
  const p = fn(); const meta = Env.collectGameplayMetadata(p);
  let draws = 0; p.traverse(o => { if (o.isMesh) draws++; });
  console.log(`preset ${name}: children=${p.children.length} meshes=${draws} grind=${meta.grindSplines.length} ramps=${meta.rampSurfaces.length} walls=${meta.wallRidePlanes.length} decals=${meta.decalZones.length}`);
  if (name === "downtown") {
    const r1 = meta.grindSplines.find(g => g.assetId === "rail_neon_plaza");
    console.log("  RAILS[1] ->", r1.points.map(p => p.map(v => +v.toFixed(3))));
    const r2 = meta.grindSplines.find(g => g.assetId === "rail_straight_tall");
    console.log("  RAILS[2] ->", r2.points.map(p => p.map(v => +v.toFixed(3))));
    const r0 = meta.grindSplines.filter(g => g.assetId === "rail_straight_flat").map(g => g.points.map(p => p.map(v => +v.toFixed(2))));
    console.log("  RAILS[0] ->", JSON.stringify(r0));
    const k = meta.rampSurfaces.filter(g => g.assetId === "ramp_kicker_launch").map(r => r.samples.map(s => s.p.map(v => +v.toFixed(2))));
    console.log("  RAMPS ->", JSON.stringify(k));
    const w = meta.wallRidePlanes.filter(g => g.assetId === "wallride_holo_billboard").map(r => [r.center.map(v => +v.toFixed(2)), r.normal]);
    console.log("  WALLS ->", JSON.stringify(w));
  }
}
const lodObj = Env.buildLODFromRecipe("downtown_tower_a"); console.log("THREE.LOD levels", lodObj.levels.map(l => l.distance));
const mat = Env.getMaterial("kit_emissive_atlas"); console.log("atlas mat", mat.name, mat.emissiveMap.image.width);
console.log(fails ? `${fails} FAILURES` : "ALL JS RUNTIME TESTS PASSED");

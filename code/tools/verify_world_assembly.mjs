#!/usr/bin/env node
// CyberSkate - Pod 3 (3D Environment & Prop Modeler) - World-Scale Assembly & Draw-Call Verification (VISION_AND_SPECS v1.3 §2D).
//
//   node code/tools/verify_world_assembly.mjs [--json docs/world_assembly_qa_report.json] [--budget 150] [--tol 0.02] [--quiet]
//
// Headless (no GPU). Checks, from models/model_manifest.json (pods pod3-environment / pod3-props-unique / pod3-npcs):
//   1. Manifest + LOD integrity   (pure-Node GLB parser: glTF 2.0 header/chunks, tri_count, lod_levels, instancing_group, occluder)
//   2. Bottom-centre Y=0 ground alignment (GLB bbox min.y within tolerance; intentional elevated assets are listed, not hidden)
//   3. Tiered rail heights 0.46 / 1.05 / 3.2 m  (Downtown preset world-space grind splines vs code/WebDemo/game/sim.ts RAILS)
//   4. 4-district assembly + draw-call budget (<= 150): env presets (raw + instanced) + models/props pickups/pads/rail caps +
//      models/npcs rival squad (skinned) + 120 instanced crowd; plus active-streaming worst case (1 active + 1 adjacent LOD1).
// Three.js is resolved from CyberSkate/node_modules, code/WebDemo/node_modules or /workspace/pod3-env-test/node_modules.
// Exit code 0 = all hard checks pass (warnings allowed), 1 = at least one failure.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register } from "node:module";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const MODELS = path.join(ROOT, "models");
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const BUDGET = Number(arg("--budget", 150));
const TOL = Number(arg("--tol", 0.02));
const REPORT = path.resolve(arg("--json", path.join(ROOT, "docs/world_assembly_qa_report.json")));
const QUIET = argv.includes("--quiet");
const log = (...a) => { if (!QUIET) console.log(...a); };

// ---------------------------------------------------------------- resolve three
const THREE_CANDIDATES = [path.join(ROOT, "node_modules/three"), path.join(ROOT, "code/WebDemo/node_modules/three"), "/workspace/pod3-env-test/node_modules/three"];
const THREE_DIR = THREE_CANDIDATES.find((d) => fs.existsSync(path.join(d, "build/three.module.js")));
if (!THREE_DIR) { console.error("three.js not found in: " + THREE_CANDIDATES.join(", ")); process.exit(2); }
const THREE_VERSION = JSON.parse(fs.readFileSync(path.join(THREE_DIR, "package.json"), "utf8")).version;
const hookSrc = `
const root = ${JSON.stringify(pathToFileURL(THREE_DIR).href + "/")};
export async function resolve(spec, ctx, next) {
  if (spec === "three") return { url: root + "build/three.module.js", shortCircuit: true };
  if (spec.startsWith("three/addons/")) return { url: root + "examples/jsm/" + spec.slice(13), shortCircuit: true };
  if (spec.startsWith("three/examples/")) return { url: root + spec.slice(6), shortCircuit: true };
  return next(spec, ctx);
}`;
register("data:text/javascript;base64," + Buffer.from(hookSrc).toString("base64"));

// ---------------------------------------------------------------- report plumbing
const report = { schema: "cyberskate.world_assembly_qa/1", generated: new Date().toISOString(), generatedLocal: new Date().toLocaleString("en-US", { timeZone: "America/New_York" }) + " ET",
  tool: "code/tools/verify_world_assembly.mjs", three: THREE_VERSION, threeDir: THREE_DIR, budget: { drawCalls: BUDGET, groundTolM: TOL },
  checks: {}, failures: [], warnings: [] };
const fail = (m) => { report.failures.push(m); };
const warn = (m) => { report.warnings.push(m); };
const rd = (n, k = 4) => Math.round(n * 10 ** k) / 10 ** k;

// ---------------------------------------------------------------- pure-Node GLB reader
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
function m4(t, r, s) { // compose TRS -> column-major 4x4
  const [x, y, z, w] = r, [sx, sy, sz] = s;
  const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  return [(1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0, (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0, (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0, t[0], t[1], t[2], 1];
}
function mul(a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function tp(m, p) { return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; }

export function readGlb(file) {
  const out = { file, ok: false, errors: [] };
  let buf;
  try { buf = fs.readFileSync(file); } catch (e) { out.errors.push("missing file"); return out; }
  out.bytes = buf.length;
  if (buf.length < 20) { out.errors.push("file too small"); return out; }
  if (buf.readUInt32LE(0) !== 0x46546c67) out.errors.push("bad magic (not glTF)");
  if (buf.readUInt32LE(4) !== 2) out.errors.push(`glTF version ${buf.readUInt32LE(4)} != 2`);
  if (buf.readUInt32LE(8) !== buf.length) out.errors.push(`header length ${buf.readUInt32LE(8)} != file size ${buf.length}`);
  let off = 12, json = null, bin = null;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4); const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString("utf8")); else if (type === 0x004e4942 && !bin) bin = data;
    off += 8 + len + 0;
  }
  if (!json) { out.errors.push("no JSON chunk"); return out; }
  if (!json.asset || json.asset.version !== "2.0") out.errors.push("asset.version != 2.0");
  const acc = (i) => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], T = COMP[a.componentType];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const base = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
    return { a, n, T, base, stride };
  };
  const readAcc = (i) => { // -> flat typed array copy
    const { a, n, T, base, stride } = acc(i); const arr = new T(a.count * n); const dv = new DataView(bin.buffer, bin.byteOffset);
    const get = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType];
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) arr[k * n + c] = dv[get](base + k * stride + c * T.BYTES_PER_ELEMENT, true);
    return arr;
  };
  let tris = 0, verts = 0, prims = 0; const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; const usedMats = new Set();
  const nodes = json.nodes || [];
  const local = (n) => n.matrix ? n.matrix : m4(n.translation || [0, 0, 0], n.rotation || [0, 0, 0, 1], n.scale || [1, 1, 1]);
  const visit = (ni, parent) => {
    const n = nodes[ni]; const skinned = n.skin !== undefined;
    const W = skinned ? IDENT : mul(parent, local(n)); // skinned meshes ignore their node transform (glTF spec)
    if (n.mesh !== undefined) for (const p of json.meshes[n.mesh].primitives) {
      prims++; if (p.material !== undefined) usedMats.add(p.material);
      const pa = json.accessors[p.attributes.POSITION]; verts += pa.count;
      const mode = p.mode ?? 4;
      if (mode === 4) tris += (p.indices !== undefined ? json.accessors[p.indices].count : pa.count) / 3;
      let lo = pa.min, hi = pa.max;
      if (!lo || !hi) { const a = readAcc(p.attributes.POSITION); lo = [Infinity, Infinity, Infinity]; hi = [-Infinity, -Infinity, -Infinity]; for (let k = 0; k < a.length; k += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], a[k + c]); hi[c] = Math.max(hi[c], a[k + c]); } }
      for (let c = 0; c < 8; c++) { const q = tp(W, [c & 1 ? hi[0] : lo[0], c & 2 ? hi[1] : lo[1], c & 4 ? hi[2] : lo[2]]); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); } }
    }
    for (const c of n.children || []) visit(c, W);
  };
  const sc = json.scenes?.[json.scene ?? 0]; if (!sc) out.errors.push("no scene");
  for (const r of sc?.nodes || []) visit(r, IDENT);
  Object.assign(out, { tris, verts, primitives: prims, materials: (json.materials || []).length, materialsUsed: usedMats.size, skinned: !!json.skins?.length, hasImages: !!json.images?.length,
    bboxMin: mn.map((v) => rd(v)), bboxMax: mx.map((v) => rd(v)), json });
  if (!(tris > 0)) out.errors.push("zero triangles");
  out.ok = out.errors.length === 0;
  return out;
}
const glbCache = new Map();
const glb = (rel) => { if (!glbCache.has(rel)) glbCache.set(rel, readGlb(path.join(MODELS, rel))); return glbCache.get(rel); };

// =================================================================================================================
// 1 + 2. Manifest, LOD, ground alignment
// =================================================================================================================
const manifest = JSON.parse(fs.readFileSync(path.join(MODELS, "model_manifest.json"), "utf8"));
const PODS = ["pod3-environment", "pod3-props-unique", "pod3-npcs"];
const entries = manifest.assets.filter((a) => PODS.includes(a.pod));
const ids = manifest.assets.map((a) => a.id); const dupIds = ids.filter((x, i) => ids.indexOf(x) !== i);
if (dupIds.length) fail(`duplicate asset ids in model_manifest.json: ${[...new Set(dupIds)].join(", ")}`);
const glbsAll = manifest.assets.flatMap((a) => (a.lod_levels || []).map((l) => l.glb || l.path)).filter(Boolean);
const dupGlb = glbsAll.filter((x, i) => glbsAll.indexOf(x) !== i);
if (dupGlb.length) fail(`GLB path claimed twice in model_manifest.json: ${[...new Set(dupGlb)].join(", ")}`);

const ELEVATED = { // intentionally not resting on Y=0 (spec'd above-ground or placed with a Y offset in the preset)
  downtown_skybridge_segment: "spans between towers at +16 m (preset y=16)",
  downtown_monorail_segment: "elevated track, deck/rail at ~9 m",
  industrial_catwalk_overpass: "overpass deck above street",
  rooftop_cable_bridge: "cable bridge between roofs",
  prop_neon_sign_frame: "hanging/standing sign frame (floating panel)",
  spray_can_pickup: "hover halo pickup (bob animation)", spray_can_pickup_gold: "hover pickup", spray_can_pickup_magenta: "hover pickup",
  harbor_dock_pier: "pier sits below quay level (preset y=-0.9)",
  prop_harbor_cleat_post: "mounted on seawall top (preset y=1.13)",
};
const lodReport = [], groundReport = [], lodFailures = [];
const counts = { entries: entries.length, glbFiles: 0, glbValid: 0, lod0: 0, lod1: 0, lod2: 0, triMismatch: 0, missingOccluder: 0, groundPass: 0, groundElevated: 0, groundFail: 0 };
for (const e of entries) {
  const row = { id: e.id, pod: e.pod, lods: [], issues: [] };
  const lv = e.lod_levels || [];
  if (!lv.length) row.issues.push("no lod_levels");
  const lod0Path = lv.find((l) => l.level === 0);
  if (!lod0Path) row.issues.push("LOD0 not declared");
  if (lod0Path && (e.path || e.glb) !== (lod0Path.glb || lod0Path.path)) row.issues.push(`top-level path ${e.path} != LOD0 path ${lod0Path.path}`);
  const lvls = lv.map((l) => l.level); if (lvls.some((l, i) => l !== i)) row.issues.push(`lod levels not contiguous from 0: [${lvls}]`);
  if (!e.lod_levels || e.lod_levels.length < 2) row.issues.push("LOD1 not declared");
  if (typeof e.instancing_group !== "string" || !e.instancing_group) row.issues.push("missing instancing_group");
  if (typeof e.tri_count !== "number") row.issues.push("missing tri_count");
  if ("occluder" in e) { if (typeof e.occluder !== "boolean") row.issues.push("occluder not boolean"); if (e.pod === "pod3-npcs" && e.occluder !== false) row.issues.push("npc occluder must be false"); }
  else counts.missingOccluder++;
  let prevTris = Infinity, lod0Min = null;
  for (const l of lv) {
    const rel = l.glb || l.path; const g = glb(rel); counts.glbFiles++;
    const li = { level: l.level, path: rel, bytes: g.bytes ?? 0, ok: g.ok, manifestTris: l.tri_count, glbTris: g.tris, minY: g.bboxMin?.[1] };
    if (!g.ok) row.issues.push(`LOD${l.level} ${rel}: ${g.errors.join("; ")}`); else counts.glbValid++;
    if (g.ok) {
      if (!(g.bytes > 0)) row.issues.push(`LOD${l.level} empty file`);
      if (g.tris !== l.tri_count) { counts.triMismatch++; row.issues.push(`LOD${l.level} tri_count manifest ${l.tri_count} != GLB ${g.tris}`); }
      if (l.level === 0 && e.tri_count !== g.tris) row.issues.push(`top-level tri_count ${e.tri_count} != LOD0 GLB ${g.tris}`);
      if (g.tris > prevTris) row.issues.push(`LOD${l.level} has more tris (${g.tris}) than previous LOD (${prevTris})`);
      prevTris = g.tris;
      if (e.material_count !== undefined && l.level === 0 && g.materials > 0 && e.pod !== "pod3-environment" && g.materialsUsed > 2) row.issues.push(`instanced asset uses ${g.materialsUsed} materials (>2)`);
      counts["lod" + l.level] = (counts["lod" + l.level] || 0) + 1;
      if (l.level === 0) lod0Min = g.bboxMin[1];
      else if (lod0Min !== null && Math.abs(g.bboxMin[1] - lod0Min) > 0.05) row.issues.push(`LOD${l.level} min.y ${g.bboxMin[1]} drifts from LOD0 ${lod0Min} (pivot mismatch)`);
      if (e.budget && l.level === 0 && e.budget.lod0_max && g.tris > e.budget.lod0_max) row.issues.push(`LOD0 tris ${g.tris} > budget ${e.budget.lod0_max}`);
      if (e.budget && l.level === 1 && e.budget.lod1_max && g.tris > e.budget.lod1_max) row.issues.push(`LOD1 tris ${g.tris} > budget ${e.budget.lod1_max}`);
    }
    row.lods.push(li);
  }
  // ground alignment (LOD0 GLB bbox)
  const g0 = glb(lod0Path ? lod0Path.glb || lod0Path.path : e.path);
  if (g0.ok) {
    const minY = g0.bboxMin[1]; const gr = { id: e.id, pod: e.pod, minY, maxY: g0.bboxMax[1], sizeM: g0.bboxMax.map((v, i) => rd(v - g0.bboxMin[i], 3)) };
    if (Math.abs(minY) <= TOL) { gr.status = "PASS"; counts.groundPass++; }
    else if (ELEVATED[e.id]) { gr.status = "ELEVATED_EXPECTED"; gr.note = ELEVATED[e.id]; counts.groundElevated++; }
    else { gr.status = "FAIL"; counts.groundFail++; fail(`ground alignment: ${e.id} LOD0 min.y=${minY} (|min.y| > ${TOL} and not a declared elevated asset)`); }
    if (gr.status === "ELEVATED_EXPECTED" && Math.abs(minY) <= TOL) gr.note += " (min.y at 0)";
    groundReport.push(gr);
    const mb = e.bbox?.min?.[1]; if (typeof mb === "number" && Math.abs(mb - minY) > 0.02) row.issues.push(`manifest bbox.min.y ${mb} != GLB min.y ${minY}`);
  }
  if (row.issues.length) for (const i of row.issues) fail(`${e.id}: ${i}`);
  lodReport.push({ id: e.id, pod: e.pod, instancing_group: e.instancing_group, tri_count: e.tri_count, occluder: e.occluder ?? null, lodCount: lv.length, ok: row.issues.length === 0, lods: row.lods, issues: row.issues });
}
// cross-check each pod's own manifest
const crossRows = [];
for (const [pod, rel] of [["pod3-environment", "environment/manifest.json"], ["pod3-props-unique", "props/manifest.json"], ["pod3-npcs", "npcs/manifest.json"]]) {
  const f = path.join(MODELS, rel); if (!fs.existsSync(f)) { warn(`pod manifest missing: ${rel}`); continue; }
  const pm = JSON.parse(fs.readFileSync(f, "utf8")); const list = pm.assets || pm.models || pm.props || [];
  const idSet = new Set(list.map((x) => x.id)); const mine = entries.filter((a) => a.pod === pod);
  const missing = mine.filter((a) => !idSet.has(a.id)).map((a) => a.id); const extra = [...idSet].filter((x) => !mine.some((a) => a.id === x));
  crossRows.push({ pod, podManifest: rel, entriesInModelManifest: mine.length, entriesInPodManifest: list.length, missingFromPodManifest: missing, notInModelManifest: extra });
  if (missing.length) fail(`${pod}: ${missing.join(",")} in model_manifest.json but not ${rel}`);
  if (extra.length) warn(`${pod}: ${extra.join(",")} in ${rel} but not merged into model_manifest.json`);
}
if (counts.missingOccluder) warn(`${counts.missingOccluder} pod3-environment/props entries have no explicit "occluder" field (only pod3-npcs sets occluder:false); consumers should default to false.`);
report.checks.manifestAndLod = { pods: PODS, counts, crossManifest: crossRows, ok: lodReport.every((r) => r.ok), assets: lodReport };
report.checks.groundAlignment = { toleranceM: TOL, pass: counts.groundPass, elevatedExpected: counts.groundElevated, fail: counts.groundFail, assets: groundReport };
log(`[1] manifest/LOD: ${entries.length} assets, ${counts.glbFiles} GLBs (${counts.glbValid} valid) LOD0=${counts.lod0} LOD1=${counts.lod1} LOD2=${counts.lod2}  tri mismatches=${counts.triMismatch}`);
log(`[2] ground Y=0: pass=${counts.groundPass} elevated-expected=${counts.groundElevated} fail=${counts.groundFail}`);

// =================================================================================================================
// load three + runtime kits
// =================================================================================================================
const THREE = await import("three");
const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
const Env = await import(pathToFileURL(path.join(MODELS, "environment/three/index.js")).href);
const Npc = await import(pathToFileURL(path.join(MODELS, "npcs/three/index.js")).href);
const PropsMod = await import(pathToFileURL(path.join(MODELS, "props/CyberSkateProps.js")).href);
globalThis.THREE = THREE;
report.runtime = { environmentAssets: Env.ASSET_IDS.length, npcRoster: Npc.NPC_IDS.length, propIds: PropsMod.PROP_IDS.length };

// Node-friendly GLTFLoader (no DOM): reads file:// URLs / absolute paths and parses. NPC + prop GLBs carry no images, so this is exact.
class NodeGLTFLoader extends GLTFLoader {
  load(url, onLoad, onProgress, onError) {
    try {
      const p = String(url).startsWith("file:") ? fileURLToPath(url) : String(url);
      const b = fs.readFileSync(p); const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      this.parse(ab, path.dirname(p) + "/", onLoad, onError || (() => {}));
    } catch (e) { (onError || (() => {}))(e); }
  }
}
const loader = new NodeGLTFLoader();
const noFallback = (what) => { const w = console.warn; let hit = null; console.warn = (...a) => { if (String(a[0]).includes("fallback") || String(a[0]).includes("failed")) hit = a.join(" "); w(...a); }; return { done: () => { console.warn = w; if (hit) fail(`${what}: GLB load fell back to procedural: ${hit}`); } }; };

// =================================================================================================================
// 3. Tiered rail heights
// =================================================================================================================
const TIERS = { low: 0.46, mid: 1.05, hero: 3.2 };
{
  const simSrc = fs.readFileSync(path.join(ROOT, "code/WebDemo/game/sim.ts"), "utf8");
  const simRails = [...simSrc.matchAll(/\{\s*ax:\s*(-?[\d.]+),\s*ay:\s*(-?[\d.]+),\s*az:\s*(-?[\d.]+),\s*bx:\s*(-?[\d.]+),\s*by:\s*(-?[\d.]+),\s*bz:\s*(-?[\d.]+)\s*\}/g)].map((m) => m.slice(1).map(Number));
  const root = Env.buildDowntownPreset({ instanced: true }); const meta = Env.collectGameplayMetadata(root);
  const rows = []; const tierOf = (y) => (Math.abs(y - TIERS.low) < 0.011 ? "low_0.46" : Math.abs(y - TIERS.mid) < 0.011 ? "mid_1.05" : Math.abs(y - TIERS.hero) < 0.011 ? "hero_3.2" : null);
  const segs = meta.grindSplines.map((s) => ({ asset: s.assetId, name: s.name, pts: s.points }));
  const distToPoly = (p) => { let best = Infinity; for (const s of segs) for (let i = 0; i + 1 < s.pts.length; i++) { const a = s.pts[i], b = s.pts[i + 1]; const ab = b.map((v, k) => v - a[k]), ap = p.map((v, k) => v - a[k]); const L = ab.reduce((q, v) => q + v * v, 0) || 1e-9; const t = Math.max(0, Math.min(1, ap.reduce((q, v, k) => q + v * ab[k], 0) / L)); best = Math.min(best, Math.hypot(...p.map((v, k) => v - (a[k] + t * ab[k])))); } return best; };
  simRails.forEach((r, i) => {
    const A = [r[0], r[1], r[2]], B = [r[3], r[4], r[5]]; const n = Math.max(2, Math.ceil(Math.hypot(B[0] - A[0], B[2] - A[2]) / 0.5)); let worst = 0;
    for (let k = 0; k <= n; k++) { const p = A.map((v, c) => v + (B[c] - v) * (k / n)); worst = Math.max(worst, distToPoly(p)); }
    const row = { simRail: `RAILS[${i}]`, heightM: r[1], tier: tierOf(r[1]), maxDeviationM: rd(worst), covered: worst <= 0.05 };
    rows.push(row);
    if (!row.tier) fail(`sim.ts RAILS[${i}] height ${r[1]} is not on a tier`); if (!row.covered) fail(`Downtown preset grind splines do not cover sim.ts RAILS[${i}] (max deviation ${rd(worst)} m)`);
  });
  if (simRails.length !== 3) fail(`expected 3 sim.ts RAILS, parsed ${simRails.length}`);
  // every rail asset's metadata (manifest + recipes)
  const railAssets = []; const offTier = [];
  for (const e of manifest.assets.filter((a) => a.pod === "pod3-environment")) {
    const env = JSON.parse(fs.readFileSync(path.join(MODELS, "environment/manifest.json"), "utf8")).assets.find((a) => a.id === e.id);
    for (const s of env?.grindSplines || []) {
      const ys = s.points.map((p) => p[1]); const flat = Math.max(...ys) - Math.min(...ys) < 1e-3; const y = rd(Math.min(...ys), 3);
      const t = flat ? tierOf(y) : null; const core = ["rail_straight_flat", "rail_straight_tall", "rail_neon_plaza"].includes(e.id);
      railAssets.push({ asset: e.id, spline: s.name, kind: s.kind, flat, minY: y, maxY: rd(Math.max(...ys), 3), tier: t, core });
      if (core && !t) fail(`${e.id} spline ${s.name} height ${y} is not a Game Director tier (0.46/1.05/3.2)`);
      if (!core && !t) offTier.push(`${e.id}${flat ? ` y=${y}` : ` y=${y}..${rd(Math.max(...ys), 3)}`}`);
    }
  }
  const dt = new Map(); for (const s of meta.grindSplines) { const ys = s.points.map((p) => p[1]); const k = `${s.assetId}@${rd(Math.min(...ys), 3)}`; dt.set(k, (dt.get(k) || 0) + 1); }
  const expect = { rail_straight_flat: TIERS.low, rail_straight_tall: TIERS.mid, rail_neon_plaza: TIERS.hero };
  for (const [a, y] of Object.entries(expect)) if (!dt.has(`${a}@${y}`)) fail(`Downtown preset missing ${a} at ${y} m`);
  if (offTier.length) warn(`non-core grindables off the 3 tiers (allowed, not part of WebDemo sim.ts rails): ${offTier.join("; ")}`);
  // prop rail caps (models/props) declare railHeightM
  const caps = Object.entries(PropsMod.PROP_DEFS).filter(([, d]) => d.category === "rail_cap").map(([id, d]) => ({ id, railHeightM: d.gameplay.railHeightM, tier: tierOf(d.gameplay.railHeightM) }));
  const bad = caps.filter((c) => !c.tier);
  if (bad.length) warn(`models/props rail caps declare railHeightM=${bad.map((c) => c.railHeightM).join("/")} (pre-tier 0.55 m metadata): ${bad.map((c) => c.id).join(", ")} - cap should snap to the host rail tier (0.46 / 1.05 / 3.2); needs follow-up from props owner / Full Code`);
  report.checks.tieredRailHeights = { tiersM: TIERS, source: "code/WebDemo/game/sim.ts RAILS + Downtown preset collectGameplayMetadata() world-space grind splines", simRails: rows,
    downtownPresetSplinesByAssetAndHeight: Object.fromEntries(dt), allRailAssetSplines: railAssets, offTierNonCore: offTier, propRailCaps: caps, ok: rows.every((r) => r.tier && r.covered) };
  log(`[3] rail tiers: ${rows.map((r) => `${r.simRail}=${r.heightM}m ${r.tier} covered=${r.covered}`).join(" | ")}`);
}

// =================================================================================================================
// 4. District assembly + draw calls
// =================================================================================================================
const DISTRICTS = {
  "Neon Downtown": { key: "downtown", layout: Env.DOWNTOWN_LAYOUT, faction: "neon_phantoms", adjacent: ["Harbor", "Rooftops"] },
  Harbor: { key: "harbor", layout: Env.HARBOR_LAYOUT, faction: "iron_tide", adjacent: ["Neon Downtown", "Industrial"] },
  Industrial: { key: "industrial", layout: Env.INDUSTRIAL_LAYOUT, faction: "volt_vandals", adjacent: ["Harbor", "Rooftops"] },
  Rooftops: { key: "rooftops", layout: Env.ROOFTOPS_LAYOUT, faction: "sky_reapers", adjacent: ["Neon Downtown", "Industrial"] },
};
const R = (x, z, r = 0) => ({ position: [x, 0, z], rotationY: r });
const PROP_LAYOUT = { // models/props gameplay pickups / pads / rail caps (positions in metres; counts are representative per-district density)
  "Neon Downtown": { spray_can_pickup: [R(-8, -4), R(-8, -12), R(0, -26), R(18, 8), R(18, -2), R(-16, 14)], spray_can_pickup_magenta: [R(11, 6), R(11, -6)], spray_can_pickup_gold: [R(0, -34)],
    boost_pad: [R(0, -8), R(0, 8), R(-8, -26), R(18, 20)], jump_pad: [R(-16, 2), R(24, -20)], rail_cap_entry: [R(-8, -5.5), R(18, -6.5), R(-8, -30)], rail_cap_exit: [R(-8, -24.5), R(18, 16.5), R(8, -30)], street_cone: [R(-2, 12), R(0, 12), R(2, 12), R(-12, 6), R(14, 18), R(14, 20)] },
  Harbor: { spray_can_pickup: [R(-4, -2), R(10, 4), R(16, -6), R(-12, 14)], spray_can_pickup_magenta: [R(2, -24)], spray_can_pickup_gold: [R(22, -44)], boost_pad: [R(0, 0), R(6, -20), R(6, -36)], jump_pad: [R(14, -4)], rail_cap_entry: [R(6, -27)], rail_cap_exit: [R(6, -33)], street_cone: [R(-6, 18), R(-4, 18), R(-2, 18), R(0, 18)] },
  Industrial: { spray_can_pickup: [R(-6, 4), R(6, -6), R(0, -14)], spray_can_pickup_gold: [R(16, -18)], boost_pad: [R(0, 8), R(0, -10)], jump_pad: [R(-10, -2)], rail_cap_entry: [R(16, -10)], rail_cap_exit: [R(16, -18)], street_cone: [R(8, 8), R(10, 8)] },
  Rooftops: { spray_can_pickup: [R(-2, 0), R(2, 0), R(0, 12)], spray_can_pickup_magenta: [R(10, 6)], spray_can_pickup_gold: [R(0, -14)], boost_pad: [R(0, 0)], jump_pad: [R(-6, 10), R(6, 10)], rail_cap_entry: [R(-6, 2)], rail_cap_exit: [R(6, 2)], rooftop_antenna_cluster: [R(-12, 8), R(12, 8), R(-14, -6), R(14, -6)], street_cone: [R(4, 14)] },
};
const propsKit = PropsMod.create({ THREE, GLTFLoader: NodeGLTFLoader, basePath: MODELS + "/", deferInitialUpdate: false });

/** Draw calls for a scene graph: 1 per (mesh primitive x material); InstancedMesh counts once per material; LOD -> active level only. */
function drawStats(root, { lod = 0 } = {}) {
  const s = { drawCalls: 0, instanced: 0, unique: 0, skinned: 0, instancedMeshes: 0, uniqueMeshes: 0, skinnedMeshes: 0, trianglesRendered: 0, materials: new Set(), geometries: new Set() };
  const walk = (o) => {
    if (!o.visible) return;
    if (o.isLOD) { const lv = o.levels[Math.min(lod, o.levels.length - 1)]; if (lv) walk(lv.object); return; }
    if (o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material]; const g = o.geometry; const idx = g.index ? g.index.count : g.attributes.position.count; const tri = idx / 3;
      const n = o.isInstancedMesh ? o.count : 1;
      if (n > 0) {
        const groups = Array.isArray(o.material) && g.groups.length ? g.groups.length : mats.length;
        s.drawCalls += groups; s.trianglesRendered += tri * n;
        if (o.isInstancedMesh) { s.instanced += groups; s.instancedMeshes++; } else if (o.isSkinnedMesh) { s.skinned += groups; s.skinnedMeshes++; } else { s.unique += groups; s.uniqueMeshes++; }
        mats.forEach((m) => s.materials.add(m.uuid)); s.geometries.add(g.uuid);
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root); s.materials = s.materials.size; s.geometries = s.geometries.size; s.trianglesRendered = Math.round(s.trianglesRendered); return s;
}
const strip = (s) => ({ drawCalls: s.drawCalls, instanced: s.instanced, unique: s.unique, skinned: s.skinned, instancedMeshes: s.instancedMeshes, uniqueMeshes: s.uniqueMeshes, skinnedMeshes: s.skinnedMeshes, trianglesRendered: s.trianglesRendered, materials: s.materials });

// LOD-aware env preset (for the adjacent/streamed district): same instancing rules as buildPreset, but geometry from `lod`.
function buildEnvLod(layout, lod) {
  const root = new THREE.Group(); const cnt = {}; for (const p of layout) cnt[p.id] = (cnt[p.id] || 0) + 1; const done = new Set();
  for (const p of layout) {
    const r = Env.ASSET_RECIPES[p.id]; const L = Math.min(lod, Env.lodCount(p.id) - 1);
    if (r.atlas && cnt[p.id] > 1) { if (done.has(p.id)) continue; done.add(p.id); root.add(Env.buildInstancedFromRecipe(p.id, layout.filter((q) => q.id === p.id), { lod: L })); continue; }
    const o = Env.buildFromRecipe(p.id, { lod: L }); o.position.set(...(p.position || [0, 0, 0])); o.rotation.y = p.rotationY || 0; root.add(o);
  }
  return root;
}
async function buildProps(dName, lod) {
  const g = new THREE.Group(); g.name = `props_${dName}`;
  for (const [id, tf] of Object.entries(PROP_LAYOUT[dName])) {
    const r = await propsKit.createInstanced(id, tf);
    if (lod === 1) { r.levels[0].forEach((im) => { im.count = 0; }); r.levels[1].forEach((im) => { im.count = tf.length; im.instanceMatrix.needsUpdate = true; }); }
    g.add(r.group);
  }
  return g;
}

const warnHook = noFallback("props/npcs");
const crowd = await Npc.createInstancedCrowd({ gltfLoader: loader, count: 120, lod: 1 });
const squads = {}; for (const [d, c] of Object.entries(DISTRICTS)) squads[d] = await Npc.createRivalSquad(c.faction, { gltfLoader: loader, lod: 0 });
const squadInst = await Npc.createRivalSquad("iron_tide", { gltfLoader: loader, lod: 0, memberInstancedLod: 0 });
warnHook.done();
const crowdS = drawStats(crowd);
const crowdCount = crowd.userData.instances.length;
if (crowdCount !== 120) fail(`crowd instance count ${crowdCount} != 120`);
for (const [d, sq] of Object.entries(squads)) { if (sq.userData.squadSize !== 4 || sq.userData.members.length !== 3) fail(`${d} squad is not 1 leader + 3 members`); }

const perDistrict = {}, active = {};
for (const [name, cfg] of Object.entries(DISTRICTS)) {
  const rawRoot = Env.buildPreset(cfg.layout, `${cfg.key}_raw`, { instanced: false });
  const instRoot = Env.buildPreset(cfg.layout, `${cfg.key}_instanced`, { instanced: true });
  const lodRoot = Env.buildPreset(cfg.layout, `${cfg.key}_lod`, { instanced: false, lod: true });
  const envRaw = drawStats(rawRoot), envInst = drawStats(instRoot);
  const props = drawStats(await buildProps(name, 0)); const squad = drawStats(squads[name]);
  const squadAlt = drawStats(squadInst);
  const entry = { assets: cfg.layout.length, uniqueAssetIds: new Set(cfg.layout.map((p) => p.id)).size,
    environmentRaw: strip(envRaw), environmentInstanced: strip(envInst), environmentLodObjectsLod0: strip(drawStats(lodRoot, { lod: 0 })),
    propsInstanced: strip(props), npcCrowdInstanced120: strip(crowdS), rivalSquadSkinned: { faction: cfg.faction, ...strip(squad) }, rivalSquadMembersGpuInstancedAlt: strip(squadAlt) };
  entry.breakdown = { environmentInstanced: envInst.instanced, environmentUnique: envInst.unique, propsInstanced: props.instanced + props.unique, npcCrowdInstanced: crowdS.instanced, rivalSquadSkinned: squad.skinned + squad.unique };
  entry.rawTotal = envRaw.drawCalls + props.drawCalls + crowdS.drawCalls + squad.drawCalls;           // env un-instanced (every placement its own mesh)
  entry.instancedTotal = envInst.drawCalls + props.drawCalls + crowdS.drawCalls + squad.drawCalls;    // production path: useInstancing / instancing_group
  entry.withinBudget = entry.instancedTotal <= BUDGET; entry.rawWithinBudget = entry.rawTotal <= BUDGET;
  entry.trianglesRenderedInstanced = envInst.trianglesRendered + props.trianglesRendered + crowdS.trianglesRendered + squad.trianglesRendered;
  perDistrict[name] = entry;
  if (!entry.withinBudget) fail(`${name}: instanced draw calls ${entry.instancedTotal} > ${BUDGET}`);
  if (!entry.rawWithinBudget) warn(`${name}: un-instanced environment would be ${entry.rawTotal} draw calls (> ${BUDGET}); instanced preset = ${entry.instancedTotal}`);
}
// active streaming: 1 active district (LOD0 env + props + squad + crowd) + 1 adjacent district (LOD1 env + LOD1 props, no NPCs)
const adjCache = {};
for (const name of Object.keys(DISTRICTS)) adjCache[name] = { env: drawStats(buildEnvLod(DISTRICTS[name].layout, 1)), props: drawStats(await buildProps(name, 1)) };
const streaming = [];
for (const a of Object.keys(DISTRICTS)) for (const b of DISTRICTS[a].adjacent) {
  const A = perDistrict[a]; const B = adjCache[b];
  const total = A.instancedTotal + B.env.drawCalls + B.props.drawCalls;
  streaming.push({ active: a, adjacentLod1: b, activeDrawCalls: A.instancedTotal, adjacentEnvLod1: B.env.drawCalls, adjacentPropsLod1: B.props.drawCalls, adjacentTotal: B.env.drawCalls + B.props.drawCalls, total, withinBudget: total <= BUDGET,
    breakdown: { environmentInstanced: A.breakdown.environmentInstanced + B.env.instanced, environmentUnique: A.breakdown.environmentUnique + B.env.unique, propsInstanced: A.breakdown.propsInstanced + B.props.drawCalls, npcCrowdInstanced: A.breakdown.npcCrowdInstanced, rivalSquadSkinned: A.breakdown.rivalSquadSkinned } });
}
const worst = streaming.reduce((m, s) => (s.total > m.total ? s : m), streaming[0]);
for (const s of streaming) if (!s.withinBudget) fail(`streaming ${s.active}+${s.adjacentLod1}(LOD1): ${s.total} draw calls > ${BUDGET}`);
// worst-case with LOD2 silhouettes for adjacent env
const lod2Check = Object.fromEntries(Object.keys(DISTRICTS).map((n) => [n, drawStats(buildEnvLod(DISTRICTS[n].layout, 2)).drawCalls]));
const maxInst = Math.max(...Object.values(perDistrict).map((d) => d.instancedTotal)), maxRaw = Math.max(...Object.values(perDistrict).map((d) => d.rawTotal));
report.checks.drawCallBudget = { budget: BUDGET, countingRule: "1 draw per (InstancedMesh x material) + 1 per (mesh primitive x material); THREE.LOD counted at active level only; main colour pass (shadow/outline passes not counted)",
  assembly: { environment: "models/environment/three/index.js buildPreset()", props: "models/props/CyberSkateProps.js createInstanced() (GLB-backed)", npcs: "models/npcs/three/index.js createRivalSquad() (GLB-backed skinned) + createInstancedCrowd({count:120, lod:1})",
    streamingModel: "active district @LOD0 (env + props + 4-skater squad + 120 crowd) + 1 adjacent district @LOD1 (env + props, no NPCs)" },
  propLayout: Object.fromEntries(Object.entries(PROP_LAYOUT).map(([d, p]) => [d, Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.length]))])),
  perDistrict, streaming, worstStreaming: worst, adjacentLod2EnvDrawCalls: lod2Check,
  summary: { maxPerDistrictInstanced: maxInst, maxPerDistrictRaw: maxRaw, worstStreamingTotal: worst.total, worstStreamingPair: `${worst.active} + ${worst.adjacentLod1}(LOD1)`, allDistrictsWithinBudget: Object.values(perDistrict).every((d) => d.withinBudget), allStreamingWithinBudget: streaming.every((s) => s.withinBudget) } };
log("[4] draw calls (budget " + BUDGET + ")");
for (const [n, d] of Object.entries(perDistrict)) log(`   ${n.padEnd(14)} raw=${String(d.rawTotal).padStart(3)}  instanced=${String(d.instancedTotal).padStart(3)}  [envInst ${d.breakdown.environmentInstanced} envUnique ${d.breakdown.environmentUnique} props ${d.breakdown.propsInstanced} crowd ${d.breakdown.npcCrowdInstanced} squad ${d.breakdown.rivalSquadSkinned}]`);
log(`   worst streaming: ${worst.active} + ${worst.adjacentLod1}(LOD1) = ${worst.total}`);

// ---------------------------------------------------------------- finish
report.summary = { pass: report.failures.length === 0, failures: report.failures.length, warnings: report.warnings.length, assets: entries.length, glbFiles: counts.glbFiles, glbValid: counts.glbValid,
  lod0: counts.lod0, lod1: counts.lod1, lod2: counts.lod2, groundPass: counts.groundPass, groundElevatedExpected: counts.groundElevated, groundFail: counts.groundFail,
  maxDistrictDrawCallsInstanced: maxInst, maxDistrictDrawCallsRaw: maxRaw, worstStreamingDrawCalls: worst.total, budget: BUDGET };
fs.mkdirSync(path.dirname(REPORT), { recursive: true });
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
log(`\n${report.summary.pass ? "PASS" : "FAIL"}  failures=${report.failures.length} warnings=${report.warnings.length}  report -> ${path.relative(ROOT, REPORT)}`);
for (const f of report.failures) log("  FAIL: " + f);
for (const w of report.warnings) log("  warn: " + w);
process.exit(report.failures.length ? 1 : 0);

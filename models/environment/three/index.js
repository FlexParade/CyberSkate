// CyberSkate - Pod 3 (3D Environment & Prop Modeler) - unified environment kit entry point.
//
//   import * as Env from "../models/environment/three/index.js";
//   const loader = new GLTFLoader();
//   const tower = await Env.loadEnvironmentAsset("downtown_tower_a", loader);   // .glb, procedural fallback
//   scene.add(Env.buildDowntownPreset());                                       // WebDemo-aligned layout
//   const meta = Env.collectGameplayMetadata(scene);                            // world-space rails/ramps/walls
//
// Conventions: 1 unit = 1 m, +Y up, pivot at base centre, ramps ascend toward -Z at rotationY = 0 (sim.ts heading 0).
import * as THREE from "three";
import { ASSET_RECIPES, ASSET_IDS, KIT_GRIDS, ATLAS_LAYOUT, GENERATOR_VERSION } from "./recipes.js";
import { buildFromRecipe, buildLODFromRecipe, buildInstancedFromRecipe, buildGeometriesFromRecipe, lodCount } from "./builder.js";
import { applyMaterialHooks } from "./materials.js";
import { DOWNTOWN_BUILDERS } from "./downtown.js";
import { HARBOR_BUILDERS } from "./harbor.js";
import { INDUSTRIAL_BUILDERS } from "./industrial.js";
import { ROOFTOPS_BUILDERS } from "./rooftops.js";
import { NIGHTMARKET_BUILDERS } from "./nightmarket.js";
import { SKATEABLE_BUILDERS } from "./skateable.js";
import { PROPS_BUILDERS } from "./props.js";

export * from "./materials.js";
export * from "./downtown.js";
export * from "./harbor.js";
export * from "./industrial.js";
export * from "./rooftops.js";
export * from "./nightmarket.js";
export * from "./skateable.js";
export * from "./props.js";
export { buildFromRecipe, buildLODFromRecipe, buildInstancedFromRecipe, buildGeometriesFromRecipe, lodCount };
export { ASSET_RECIPES, ASSET_IDS, KIT_GRIDS, ATLAS_LAYOUT, GENERATOR_VERSION };

export const ENVIRONMENT_BUILDERS = {
  ...DOWNTOWN_BUILDERS, ...HARBOR_BUILDERS, ...INDUSTRIAL_BUILDERS, ...ROOFTOPS_BUILDERS,
  ...NIGHTMARKET_BUILDERS, ...SKATEABLE_BUILDERS, ...PROPS_BUILDERS,
};

export const DEFAULT_GLB_BASE = new URL("../glb/", import.meta.url).href;

/** Asset metadata (bbox, instancing group, snap grid, gameplay metadata) without building geometry. */
export function getAssetInfo(id) {
  const r = ASSET_RECIPES[id];
  if (!r) throw new Error(`[cyberskate/env] unknown asset id "${id}"`);
  return { id, title: r.title, district: r.district, category: r.category, atlas: r.atlas, bbox: r.bbox, lodLevels: lodCount(id),
           lodSwitchM: r.lodSwitchM, instancingGroup: r.cyberskate.instancingGroup, snapGridM: r.cyberskate.snapGridM, cyberskate: r.cyberskate };
}

/** Procedural build (sync). opts: { lod, castShadow, receiveShadow, materialFor } */
export function buildEnvironmentAsset(id, opts = {}) {
  const fn = ENVIRONMENT_BUILDERS[id];
  if (!fn) throw new Error(`[cyberskate/env] unknown asset id "${id}"`);
  return fn(opts);
}

/**
 * Load <basePath>/<id>[_lodN].glb with the caller's GLTFLoader; falls back to the procedural builder when the
 * loader is missing or the request/parse fails. The returned object always carries userData.cyberskate.
 */
export async function loadEnvironmentAsset(id, gltfLoader, { basePath = DEFAULT_GLB_BASE, lod = 0, fallback = true, shareMaterials = false, onFallback } = {}) {
  const recipe = ASSET_RECIPES[id];
  if (!recipe) throw new Error(`[cyberskate/env] unknown asset id "${id}"`);
  if (gltfLoader && typeof gltfLoader.loadAsync === "function") {
    try {
      const gltf = await gltfLoader.loadAsync(`${basePath}${id}${lod ? `_lod${lod}` : ""}.glb`);
      const root = gltf.scene;
      root.name = id;
      root.traverse((o) => { if (o !== root) delete o.userData.cyberskate; if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
      applyMaterialHooks(root, { shareMaterials });
      root.userData.cyberskate = { ...structuredClone(recipe.cyberskate), title: recipe.title, bbox: recipe.bbox, source: "glb", lod };
      return root;
    } catch (err) {
      if (!fallback) throw err;
      (onFallback || ((e) => console.warn(`[cyberskate/env] ${id}: GLB load failed, using procedural fallback`, e)))(err);
    }
  }
  return buildFromRecipe(id, { lod });
}

function place(obj, { position = [0, 0, 0], rotationY = 0, scale = 1 } = {}) {
  obj.position.set(...position);
  obj.rotation.y = rotationY;
  Array.isArray(scale) ? obj.scale.set(...scale) : obj.scale.setScalar(scale);
  return obj;
}

// ---------------------------------------------------------------------------------------------------------
// District layouts (positions in metres). DOWNTOWN reproduces WebDemo sim.ts RAILS / RAMPS / WALLS exactly.
// ---------------------------------------------------------------------------------------------------------
const H = Math.PI / 2;
export const DOWNTOWN_LAYOUT = [
  { id: "ramp_kicker_launch", position: [0, 0, -20] },                                              // RAMPS[0]
  { id: "ramp_kicker_launch", position: [-16, 0, 8], rotationY: H, scale: [6 / 7, 2.2 / 3.2, 10 / 12] }, // RAMPS[1]
  { id: "rail_straight_flat", position: [-8, 0, -9] },                                              // RAILS[0] (3 tiles)
  { id: "rail_straight_flat", position: [-8, 0, -15] },
  { id: "rail_straight_flat", position: [-8, 0, -21] },
  { id: "rail_neon_plaza", position: [0, 0, -30] },                                                 // RAILS[1]
  { id: "rail_straight_tall", position: [18, 0, 5] },                                               // RAILS[2]
  { id: "wallride_holo_billboard", position: [11, 0, 0] },                                          // WALLS[0]
  { id: "downtown_tower_a", position: [-18, 0, -50] },
  { id: "downtown_tower_b", position: [18, 0, -50] },
  { id: "downtown_skybridge_segment", position: [-6, 16, -50], rotationY: H },
  { id: "downtown_skybridge_segment", position: [6, 16, -50], rotationY: H },
  { id: "downtown_midrise_plaza", position: [-34, 0, 16], rotationY: H },
  { id: "downtown_monorail_segment", position: [32, 0, -20] },
  { id: "downtown_monorail_segment", position: [32, 0, 0] },
  { id: "downtown_monorail_segment", position: [32, 0, 20] },
  { id: "downtown_street_tile", position: [-16, 0, 32], rotationY: H },
  { id: "downtown_street_tile", position: [0, 0, 32], rotationY: H },
  { id: "downtown_street_tile", position: [16, 0, 32], rotationY: H },
  { id: "downtown_neon_arch", position: [0, 0, 26], rotationY: 0 },
  { id: "downtown_plaza_stairs_ledge", position: [-22, 0, -14] },
  { id: "ramp_funbox_rail", position: [6, 0, 14] },
  { id: "ramp_quarter_pipe", position: [24, 0, -26] },
  { id: "wallride_concrete_bank", position: [-26, 0, -30] },
  { id: "rail_curved_arc", position: [-24, 0, 4] },
  { id: "prop_vending_machine_pair", position: [-12, 0, 20], rotationY: Math.PI },
  { id: "prop_vertical_neon_sign", position: [-14.5, 0, 20] },
  { id: "prop_holo_kiosk", position: [9, 0, 22], rotationY: Math.PI },
  { id: "prop_grind_bench", position: [-4, 0, 18] },
  { id: "prop_bollard_set", position: [0, 0, 22] },
  { id: "prop_jersey_barrier", position: [14, 0, -12], rotationY: H },
  { id: "prop_dumpster", position: [-20, 0, 24] },
  { id: "prop_neon_sign_frame", position: [22, 0, 12], rotationY: -H },
  ...[-30, -18, -6, 6, 18].map((z) => ({ id: "prop_neon_streetlight", position: [-6, 0, z], rotationY: H })),
  ...[-30, -18, -6, 6, 18].map((z) => ({ id: "prop_neon_streetlight", position: [6, 0, z], rotationY: -H })),
];

export const HARBOR_LAYOUT = [
  { id: "harbor_container_skate_stack", position: [0, 0, -8] },
  { id: "harbor_container_quarter_pipe", position: [18, 0, -10], rotationY: 0 },
  { id: "harbor_container_40ft", position: [-16, 0, -14] },
  { id: "harbor_container_40ft", position: [-16, 0, -11.5] },
  { id: "harbor_container_40ft", position: [-16, 2.591, -12.75] },
  { id: "harbor_container_20ft", position: [-22, 0, 4], rotationY: 0.2 },
  { id: "harbor_container_20ft", position: [12, 0, 8], rotationY: H },
  { id: "wallride_container_panel", position: [-8, 0, 10] },
  { id: "harbor_gantry_crane", position: [-2, 0, -34], rotationY: Math.PI },
  { id: "harbor_warehouse_facade", position: [-34, 0, 0], rotationY: H },
  ...[-12, -4, 4, 12].map((x) => ({ id: "harbor_seawall_barrier", position: [x, 0, -44] })),
  ...[-14, -6, 2, 10].map((x) => ({ id: "prop_harbor_cleat_post", position: [x, 1.13, -44.3] })),
  { id: "harbor_dock_pier", position: [24, -0.9, -50] },
  { id: "harbor_pier_flatbar", position: [6, 0, -30], rotationY: H },
  { id: "harbor_pier07_sign", position: [20, 0, -38] },
  { id: "harbor_cargo_crates", position: [8, 0, 16] },
  { id: "prop_jersey_barrier", position: [-4, 0, 20] },
  { id: "prop_jersey_barrier", position: [-1, 0, 20] },
  { id: "industrial_floodlight_tower", position: [28, 0, 10] },
];

export const INDUSTRIAL_LAYOUT = [
  { id: "industrial_halfpipe_bowl", position: [0, 0, 0] },
  { id: "industrial_pipeline_rail", position: [16, 0, -14] },
  { id: "industrial_catwalk_overpass", position: [0, 0, -22] },
  { id: "industrial_floodlight_tower", position: [-12, 0, 10] },
  { id: "industrial_floodlight_tower", position: [12, 0, 10] },
  { id: "harbor_container_40ft", position: [-18, 0, -10], rotationY: H },
  { id: "prop_vent_unit", position: [8, 0, 12] },
  { id: "prop_dumpster", position: [-8, 0, 14] },
  { id: "prop_jersey_barrier", position: [4, 0, -14], rotationY: 0.1 },
];

export const ROOFTOPS_LAYOUT = [
  { id: "rooftop_neon_vert_ramp", position: [0, 0, -8] },
  { id: "rooftop_steel_kicker", position: [-6, 0, 6] },
  { id: "rooftop_steel_kicker", position: [6, 0, 6] },
  { id: "rooftop_cable_bridge", position: [16, 0, 0] },
  { id: "rooftop_water_tower", position: [-14, 0, 2] },
  { id: "prop_vent_unit", position: [8, 0, 14] },
  { id: "prop_neon_sign_frame", position: [-8, 0, 16] },
];

export const NIGHTMARKET_LAYOUT = [
  { id: "nightmarket_lantern_arch", position: [0, 0, 12] },
  ...[-8, -4, 0, 4].map((z) => ({ id: "nightmarket_stall_module", position: [-4, 0, z], rotationY: H })),
  ...[-8, -4, 0, 4].map((z) => ({ id: "nightmarket_stall_module", position: [4, 0, z], rotationY: -H })),
  { id: "nightmarket_lantern_arch", position: [0, 0, -12], rotationY: Math.PI },
  { id: "prop_vending_machine_pair", position: [-6.5, 0, 9], rotationY: H },
];

export const DISTRICT_LAYOUTS = { downtown: DOWNTOWN_LAYOUT, harbor: HARBOR_LAYOUT, industrial: INDUSTRIAL_LAYOUT, rooftops: ROOFTOPS_LAYOUT, nightmarket: NIGHTMARKET_LAYOUT };

/**
 * Build a layout procedurally (sync). opts.instanced = true -> repeated atlas assets become InstancedMeshes
 * (one draw call per material per asset), opts.lod = true -> THREE.LOD objects for non-instanced assets.
 */
export function buildPreset(layout, name = "preset", { instanced = true, lod = false } = {}) {
  const root = new THREE.Group();
  root.name = name;
  const counts = {};
  for (const p of layout) counts[p.id] = (counts[p.id] || 0) + 1;
  const done = new Set();
  for (const p of layout) {
    const r = ASSET_RECIPES[p.id];
    if (instanced && r.atlas && counts[p.id] > 1) {
      if (done.has(p.id)) continue;
      done.add(p.id);
      const placements = layout.filter((q) => q.id === p.id);
      const inst = buildInstancedFromRecipe(p.id, placements);
      inst.userData.cyberskatePlacements = placements.map((q) => ({ ...q }));
      root.add(inst);
      // invisible metadata carriers so collectGameplayMetadata sees every instance
      for (const q of placements) {
        const carrier = place(new THREE.Object3D(), q);
        carrier.name = `${p.id}:meta`;
        carrier.userData.cyberskate = structuredClone(r.cyberskate);
        root.add(carrier);
      }
      continue;
    }
    const obj = lod ? buildLODFromRecipe(p.id) : buildFromRecipe(p.id);
    root.add(place(obj, p));
  }
  return root;
}

export const buildDowntownPreset = (opts) => buildPreset(DOWNTOWN_LAYOUT, "preset_downtown", opts);
export const buildHarborPreset = (opts) => buildPreset(HARBOR_LAYOUT, "preset_harbor", opts);
export const buildIndustrialPreset = (opts) => buildPreset(INDUSTRIAL_LAYOUT, "preset_industrial", opts);
export const buildRooftopsPreset = (opts) => buildPreset(ROOFTOPS_LAYOUT, "preset_rooftops", opts);
export const buildNightMarketPreset = (opts) => buildPreset(NIGHTMARKET_LAYOUT, "preset_nightmarket", opts);

/** Async preset using GLBs (with procedural fallback per asset). */
export async function loadPreset(layout, gltfLoader, opts = {}) {
  const root = new THREE.Group();
  root.name = opts.name || "preset";
  const cache = new Map();
  for (const p of layout) {
    if (!cache.has(p.id)) cache.set(p.id, await loadEnvironmentAsset(p.id, gltfLoader, opts));
    const src = cache.get(p.id);
    const obj = src.clone(true);
    obj.userData.cyberskate = structuredClone(src.userData.cyberskate);
    root.add(place(obj, p));
  }
  return root;
}

/** Snap a world position to a district kit grid (KIT_GRIDS). */
export function snapToGrid(position, gridM) {
  return position.map((v, i) => (i === 1 ? v : Math.round(v / gridM) * gridM));
}

/**
 * Collect world-space gameplay metadata from every object carrying userData.cyberskate.
 * Points / centres are transformed by matrixWorld, normals / tangents / directions by the normal matrix.
 */
export function collectGameplayMetadata(root) {
  root.updateMatrixWorld(true);
  const out = { grindSplines: [], rampSurfaces: [], wallRidePlanes: [], colliders: [], decalZones: [] };
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  const P = (p, m) => v.set(p[0], p[1], p[2]).applyMatrix4(m).toArray();
  const D = (d) => v.set(d[0], d[1], d[2]).applyMatrix3(nm).normalize().toArray();
  const xf = (o, m) => {
    if (Array.isArray(o)) return o.map((x) => xf(x, m));
    if (!o || typeof o !== "object") return o;
    const r = {};
    for (const [k, val] of Object.entries(o)) {
      if (k === "points") r[k] = val.map((p) => P(p, m));
      else if (k === "center" || k === "p") r[k] = P(val, m);
      else if (["normal", "n", "tangent", "up", "ascendDir"].includes(k)) r[k] = D(val);
      else r[k] = xf(val, m);
    }
    return r;
  };
  const visit = (obj) => {
    const cs = obj.userData && obj.userData.cyberskate;
    if (cs) {
      nm.getNormalMatrix(obj.matrixWorld);
      const m = obj.matrixWorld;
      for (const key of Object.keys(out)) {
        for (const item of cs[key] || []) out[key].push({ ...xf(item, m), assetId: cs.assetId, instance: obj.uuid, matrixWorld: m.toArray() });
      }
      return; // do not descend: GLB children are geometry only
    }
    for (const c of obj.children) visit(c);
  };
  visit(root);
  return out;
}

// CyberSkate - Pod 3 (3D Environment & Prop Modeler): Night Market modular kit builders.
// Each builder returns a THREE.Group (metres, Y-up, pivot at base centre) whose geometry matches
// models/environment/glb/<id>.glb (pass { lod: 1|2 } for <id>_lod1/_lod2.glb), with userData.cyberskate metadata.
import { buildFromRecipe } from "./builder.js";

/** Night-Market modular food stall (4 x 3 m snap module) with canopy, lanterns, signage | LOD tris 516/340 | inst_nightmarket_atlas | snap 4 m | bbox 4.20 x 3.35 x 3.55 m */
export const buildNightmarketStallModule = (opts) => buildFromRecipe("nightmarket_stall_module", opts);
/** Night-Market lantern gateway arch (8 m snap) with hanging lanterns and neon sign | LOD tris 856/442/138 | inst_nightmarket_atlas | snap 8 m | bbox 8.40 x 6.05 x 0.80 m */
export const buildNightmarketLanternArch = (opts) => buildFromRecipe("nightmarket_lantern_arch", opts);

export const NIGHTMARKET_BUILDERS = {
  nightmarket_stall_module: buildNightmarketStallModule,
  nightmarket_lantern_arch: buildNightmarketLanternArch,
};
export const NIGHTMARKET_ASSET_IDS = Object.keys(NIGHTMARKET_BUILDERS);

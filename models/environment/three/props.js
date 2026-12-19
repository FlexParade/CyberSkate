// CyberSkate - Pod 3 (3D Environment & Prop Modeler): Street props builders.
// Each builder returns a THREE.Group (metres, Y-up, pivot at base centre) whose geometry matches
// models/environment/glb/<id>.glb (pass { lod: 1|2 } for <id>_lod1/_lod2.glb), with userData.cyberskate metadata.
import { buildFromRecipe } from "./builder.js";

/** Neon streetlamp (6 m) | LOD tris 184/110 | inst_props_atlas | snap 1 m | bbox 0.50 x 6.07 x 2.30 m */
export const buildPropNeonStreetlight = (opts) => buildFromRecipe("prop_neon_streetlight", opts);
/** Holo info kiosk with canopy | LOD tris 96/84 | inst_props_atlas | snap 1 m | bbox 1.50 x 3.15 x 1.12 m */
export const buildPropHoloKiosk = (opts) => buildFromRecipe("prop_holo_kiosk", opts);
/** Concrete grind bench with steel edges | LOD tris 76/44 | inst_props_atlas | snap 1 m | bbox 2.40 x 0.47 x 0.59 m */
export const buildPropGrindBench = (opts) => buildFromRecipe("prop_grind_bench", opts);
/** Hazard-striped jersey barrier (3 m) | LOD tris 172/28 | inst_props_atlas | snap 1 m | bbox 3.00 x 0.81 x 0.64 m */
export const buildPropJerseyBarrier = (opts) => buildFromRecipe("prop_jersey_barrier", opts);
/** Set of 4 LED bollards | LOD tris 624/336 | inst_props_atlas | snap 1 m | bbox 4.55 x 0.92 x 0.35 m */
export const buildPropBollardSet = (opts) => buildFromRecipe("prop_bollard_set", opts);
/** Street dumpster | LOD tris 208/128 | inst_props_atlas | snap 1 m | bbox 1.94 x 1.41 x 1.13 m */
export const buildPropDumpster = (opts) => buildFromRecipe("prop_dumpster", opts);
/** Rooftop / alley HVAC vent unit | LOD tris 364/236 | inst_props_atlas | snap 1 m | bbox 2.10 x 1.47 x 1.50 m */
export const buildPropVentUnit = (opts) => buildFromRecipe("prop_vent_unit", opts);
/** Free-standing neon sign frame | LOD tris 148/92 | inst_props_atlas | snap 1 m | bbox 3.55 x 3.40 x 0.35 m */
export const buildPropNeonSignFrame = (opts) => buildFromRecipe("prop_neon_sign_frame", opts);
/** Vertical Japanese/English neon blade sign | LOD tris 176/112 | inst_props_atlas | snap 1 m | bbox 0.94 x 7.12 x 0.60 m */
export const buildPropVerticalNeonSign = (opts) => buildFromRecipe("prop_vertical_neon_sign", opts);
/** Side-by-side cyan & magenta glowing vending machines | LOD tris 120/96 | inst_props_atlas | snap 1 m | bbox 2.04 x 1.91 x 0.82 m */
export const buildPropVendingMachinePair = (opts) => buildFromRecipe("prop_vending_machine_pair", opts);
/** Mooring cleat / bollard post | LOD tris 220/116 | inst_props_atlas | snap 1 m | bbox 0.70 x 0.63 x 0.60 m */
export const buildPropHarborCleatPost = (opts) => buildFromRecipe("prop_harbor_cleat_post", opts);

export const PROPS_BUILDERS = {
  prop_neon_streetlight: buildPropNeonStreetlight,
  prop_holo_kiosk: buildPropHoloKiosk,
  prop_grind_bench: buildPropGrindBench,
  prop_jersey_barrier: buildPropJerseyBarrier,
  prop_bollard_set: buildPropBollardSet,
  prop_dumpster: buildPropDumpster,
  prop_vent_unit: buildPropVentUnit,
  prop_neon_sign_frame: buildPropNeonSignFrame,
  prop_vertical_neon_sign: buildPropVerticalNeonSign,
  prop_vending_machine_pair: buildPropVendingMachinePair,
  prop_harbor_cleat_post: buildPropHarborCleatPost,
};
export const PROPS_ASSET_IDS = Object.keys(PROPS_BUILDERS);

// CyberSkate - Pod 3 (3D Environment & Prop Modeler): Industrial Zone builders.
// Each builder returns a THREE.Group (metres, Y-up, pivot at base centre) whose geometry matches
// models/environment/glb/<id>.glb (pass { lod: 1|2 } for <id>_lod1/_lod2.glb), with userData.cyberskate metadata.
import { buildFromRecipe } from "./builder.js";

/** Sweeping curved ribbed steel pipeline grind rail with hazard collars | LOD tris 1268/502 | skate_industrial_skateables | snap 2 m | bbox 19.00 x 1.45 x 7.38 m */
export const buildIndustrialPipelineRail = (opts) => buildFromRecipe("industrial_pipeline_rail", opts);
/** Concrete half-pipe bowl with hazard-striped deck barriers and graffiti zones | LOD tris 844/148 | skate_industrial_skateables | snap 4 m | bbox 10.00 x 3.96 x 14.75 m */
export const buildIndustrialHalfpipeBowl = (opts) => buildFromRecipe("industrial_halfpipe_bowl", opts);
/** Steel truss floodlight tower with cyan/amber heads | LOD tris 824/348 | inst_props_atlas | snap 1 m | bbox 2.80 x 15.20 x 2.20 m */
export const buildIndustrialFloodlightTower = (opts) => buildFromRecipe("industrial_floodlight_tower", opts);
/** Elevated steel catwalk overpass with chain-link railings and steam vent unit | LOD tris 1400/856/228 | static_industrial_structures | snap 8 m | bbox 16.06 x 9.44 x 2.00 m */
export const buildIndustrialCatwalkOverpass = (opts) => buildFromRecipe("industrial_catwalk_overpass", opts);

export const INDUSTRIAL_BUILDERS = {
  industrial_pipeline_rail: buildIndustrialPipelineRail,
  industrial_halfpipe_bowl: buildIndustrialHalfpipeBowl,
  industrial_floodlight_tower: buildIndustrialFloodlightTower,
  industrial_catwalk_overpass: buildIndustrialCatwalkOverpass,
};
export const INDUSTRIAL_ASSET_IDS = Object.keys(INDUSTRIAL_BUILDERS);

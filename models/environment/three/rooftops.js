// CyberSkate - Pod 3 (3D Environment & Prop Modeler): Rooftops District builders.
// Each builder returns a THREE.Group (metres, Y-up, pivot at base centre) whose geometry matches
// models/environment/glb/<id>.glb (pass { lod: 1|2 } for <id>_lod1/_lod2.glb), with userData.cyberskate metadata.
import { buildFromRecipe } from "./builder.js";

/** Massive rooftop vert ramp with cyan/magenta/amber neon edge tubes and giant graffiti wall | LOD tris 936/348 | skate_rooftops_skateables | snap 4 m | bbox 14.00 x 8.90 x 12.10 m */
export const buildRooftopNeonVertRamp = (opts) => buildFromRecipe("rooftop_neon_vert_ramp", opts);
/** Angled steel-framed rooftop launch kicker with hazard-striped base | LOD tris 328/216 | skate_rooftops_skateables | snap 2 m | bbox 2.54 x 1.03 x 3.10 m */
export const buildRooftopSteelKicker = (opts) => buildFromRecipe("rooftop_steel_kicker", opts);
/** Rooftop-to-rooftop narrow skybridge with twin tensioned grind cables | LOD tris 1368/552 | skate_rooftops_skateables | snap 2 m | bbox 1.65 x 3.03 x 18.00 m */
export const buildRooftopCableBridge = (opts) => buildFromRecipe("rooftop_cable_bridge", opts);
/** Cylindrical rooftop water tower on steel stilts with graffiti tank panel + HVAC housing | LOD tris 1372/350 | inst_props_atlas | snap 1 m | bbox 7.50 x 10.61 x 7.50 m */
export const buildRooftopWaterTower = (opts) => buildFromRecipe("rooftop_water_tower", opts);

export const ROOFTOPS_BUILDERS = {
  rooftop_neon_vert_ramp: buildRooftopNeonVertRamp,
  rooftop_steel_kicker: buildRooftopSteelKicker,
  rooftop_cable_bridge: buildRooftopCableBridge,
  rooftop_water_tower: buildRooftopWaterTower,
};
export const ROOFTOPS_ASSET_IDS = Object.keys(ROOFTOPS_BUILDERS);

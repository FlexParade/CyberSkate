// CyberSkate - Pod 3 (3D Environment & Prop Modeler): Skateable gameplay geometry (rails, ramps, wall-rides) builders.
// Each builder returns a THREE.Group (metres, Y-up, pivot at base centre) whose geometry matches
// models/environment/glb/<id>.glb (pass { lod: 1|2 } for <id>_lod1/_lod2.glb), with userData.cyberskate metadata.
import { buildFromRecipe } from "./builder.js";

/** 6 m flat rail @0.46 m (tile x3 = WebDemo RAILS[0]) | LOD tris 180/108 | inst_rails_atlas | snap 2 m | bbox 0.25 x 0.52 x 6.00 m */
export const buildRailStraightFlat = (opts) => buildFromRecipe("rail_straight_flat", opts);
/** 22 m flat rail @1.05 m (= WebDemo RAILS[2]) | LOD tris 312/120 | inst_rails_atlas | snap 2 m | bbox 0.30 x 1.11 x 22.00 m */
export const buildRailStraightTall = (opts) => buildFromRecipe("rail_straight_tall", opts);
/** Kinked down-rail (flat-down-flat), slope matches plaza stairs | LOD tris 316/188 | inst_rails_atlas | snap 2 m | bbox 0.22 x 2.03 x 4.50 m */
export const buildRailStairKinked = (opts) => buildFromRecipe("rail_stair_kinked", opts);
/** 90 deg curved rail, R=6 m @0.55 m | LOD tris 584/316 | inst_rails_atlas | snap 2 m | bbox 6.08 x 0.60 x 6.08 m */
export const buildRailCurvedArc = (opts) => buildFromRecipe("rail_curved_arc", opts);
/** 16 m elevated hero neon rail @3.2 m (= WebDemo RAILS[1], kicker-fed) | LOD tris 232/188 | inst_rails_atlas | snap 2 m | bbox 16.00 x 3.27 x 1.00 m */
export const buildRailNeonPlaza = (opts) => buildFromRecipe("rail_neon_plaza", opts);
/** Quarter pipe H=2.4 R=2.7 W=6 with deck and coping | LOD tris 476/164 | skate_shared_ramps | snap 2 m | bbox 6.07 x 2.46 x 4.48 m */
export const buildRampQuarterPipe = (opts) => buildFromRecipe("ramp_quarter_pipe", opts);
/** Launch kicker L=12 W=7 H=3.2 (= WebDemo RAMPS[0]) | LOD tris 116/68 | skate_shared_ramps | snap 2 m | bbox 7.14 x 3.25 x 12.05 m */
export const buildRampKickerLaunch = (opts) => buildFromRecipe("ramp_kicker_launch", opts);
/** Concrete funbox/bank with curved steel pipe rail | LOD tris 488/262 | skate_shared_ramps | snap 2 m | bbox 4.04 x 1.29 x 6.55 m */
export const buildRampFunboxRail = (opts) => buildFromRecipe("ramp_funbox_rail", opts);
/** Spine transfer: back-to-back quarter pipes H=1.8 R=2.2 | LOD tris 880/276 | skate_shared_ramps | snap 2 m | bbox 6.07 x 1.87 x 4.53 m */
export const buildRampSpineTransfer = (opts) => buildFromRecipe("ramp_spine_transfer", opts);
/** Half-pipe section H=3 R=3.4 W=8, 4 m flat | LOD tris 436/244 | skate_shared_ramps | snap 2 m | bbox 8.00 x 4.05 x 14.75 m */
export const buildRampHalfPipeSection = (opts) => buildFromRecipe("ramp_half_pipe_section", opts);
/** 22 x 4.2 m holo billboard wall-ride wall (= WebDemo WALLS[0]) | LOD tris 96/96 | skate_shared_wallrides | snap 2 m | bbox 0.62 x 4.28 x 22.00 m */
export const buildWallrideHoloBillboard = (opts) => buildFromRecipe("wallride_holo_billboard", opts);
/** Tall curved concrete graffiti wall-ride bank (4.5 m) | LOD tris 68/52 | skate_shared_wallrides | snap 2 m | bbox 10.00 x 4.54 x 2.50 m */
export const buildWallrideConcreteBank = (opts) => buildFromRecipe("wallride_concrete_bank", opts);
/** Freestanding corrugated container wall-ride panel (12.19 m) | LOD tris 1164/96 | inst_containers_atlas | snap 2 m | bbox 2.00 x 2.59 x 12.19 m */
export const buildWallrideContainerPanel = (opts) => buildFromRecipe("wallride_container_panel", opts);

export const SKATEABLE_BUILDERS = {
  rail_straight_flat: buildRailStraightFlat,
  rail_straight_tall: buildRailStraightTall,
  rail_stair_kinked: buildRailStairKinked,
  rail_curved_arc: buildRailCurvedArc,
  rail_neon_plaza: buildRailNeonPlaza,
  ramp_quarter_pipe: buildRampQuarterPipe,
  ramp_kicker_launch: buildRampKickerLaunch,
  ramp_funbox_rail: buildRampFunboxRail,
  ramp_spine_transfer: buildRampSpineTransfer,
  ramp_half_pipe_section: buildRampHalfPipeSection,
  wallride_holo_billboard: buildWallrideHoloBillboard,
  wallride_concrete_bank: buildWallrideConcreteBank,
  wallride_container_panel: buildWallrideContainerPanel,
};
export const SKATEABLE_ASSET_IDS = Object.keys(SKATEABLE_BUILDERS);

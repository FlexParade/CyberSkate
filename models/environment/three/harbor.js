// CyberSkate - Pod 3 (3D Environment & Prop Modeler): Harbor District builders.
// Each builder returns a THREE.Group (metres, Y-up, pivot at base centre) whose geometry matches
// models/environment/glb/<id>.glb (pass { lod: 1|2 } for <id>_lod1/_lod2.glb), with userData.cyberskate metadata.
import { buildFromRecipe } from "./builder.js";

/** 20 ft ISO container (teal) with large graffiti panels | LOD tris 732/204/60 | inst_containers_atlas | snap 2 m | bbox 6.10 x 2.59 x 2.44 m */
export const buildHarborContainer20ft = (opts) => buildFromRecipe("harbor_container_20ft", opts);
/** 40 ft ISO container (red) with large graffiti panels | LOD tris 1260/204/108 | inst_containers_atlas | snap 2 m | bbox 12.24 x 2.59 x 2.44 m */
export const buildHarborContainer40ft = (opts) => buildFromRecipe("harbor_container_40ft", opts);
/** Container skate stack (red/teal/yellow) with launch ramp | LOD tris 3324/652/212 | static_harbor_structures | snap 4 m | bbox 12.24 x 5.19 x 10.55 m */
export const buildHarborContainerSkateStack = (opts) => buildFromRecipe("harbor_container_skate_stack", opts);
/** Timber pier deck on pilings with edge railing, bull rail and cleats | LOD tris 2388/900/36 | static_harbor_structures | snap 4 m | bbox 8.00 x 3.50 x 20.08 m */
export const buildHarborDockPier = (opts) => buildFromRecipe("harbor_dock_pier", opts);
/** Warehouse facade with roll-up doors, loading-dock ledge and neon sign | LOD tris 1488/720/216 | static_harbor_buildings | snap 8 m | bbox 24.12 x 10.00 x 3.12 m */
export const buildHarborWarehouseFacade = (opts) => buildFromRecipe("harbor_warehouse_facade", opts);
/** Tall yellow ship-to-shore gantry crane | LOD tris 656/328/216 | static_harbor_structures | snap 8 m | bbox 17.60 x 29.60 x 40.00 m */
export const buildHarborGantryCrane = (opts) => buildFromRecipe("harbor_gantry_crane", opts);
/** Black/yellow hazard-striped concrete seawall barrier with steel coping | LOD tris 204/188 | inst_streets_atlas | snap 4 m | bbox 8.00 x 1.13 x 1.32 m */
export const buildHarborSeawallBarrier = (opts) => buildFromRecipe("harbor_seawall_barrier", opts);
/** Cargo crate & barrel cluster | LOD tris 380/268 | inst_props_atlas | snap 1 m | bbox 4.78 x 2.20 x 2.51 m */
export const buildHarborCargoCrates = (opts) => buildFromRecipe("harbor_cargo_crates", opts);
/** Container-backed quarter-pipe (teal steel face flush against red 40 ft container) | LOD tris 1384/256 | skate_harbor_skateables | snap 2 m | bbox 12.24 x 2.64 x 5.51 m */
export const buildHarborContainerQuarterPipe = (opts) => buildFromRecipe("harbor_container_quarter_pipe", opts);
/** Yellow low flat-bar pier grind rail | LOD tris 84/48 | skate_harbor_skateables | snap 2 m | bbox 0.35 x 0.35 x 8.00 m */
export const buildHarborPierFlatbar = (opts) => buildFromRecipe("harbor_pier_flatbar", opts);
/** Pier 07 glowing sign post | LOD tris 228/144 | inst_props_atlas | snap 1 m | bbox 2.44 x 4.40 x 0.80 m */
export const buildHarborPier07Sign = (opts) => buildFromRecipe("harbor_pier07_sign", opts);

export const HARBOR_BUILDERS = {
  harbor_container_20ft: buildHarborContainer20ft,
  harbor_container_40ft: buildHarborContainer40ft,
  harbor_container_skate_stack: buildHarborContainerSkateStack,
  harbor_dock_pier: buildHarborDockPier,
  harbor_warehouse_facade: buildHarborWarehouseFacade,
  harbor_gantry_crane: buildHarborGantryCrane,
  harbor_seawall_barrier: buildHarborSeawallBarrier,
  harbor_cargo_crates: buildHarborCargoCrates,
  harbor_container_quarter_pipe: buildHarborContainerQuarterPipe,
  harbor_pier_flatbar: buildHarborPierFlatbar,
  harbor_pier07_sign: buildHarborPier07Sign,
};
export const HARBOR_ASSET_IDS = Object.keys(HARBOR_BUILDERS);

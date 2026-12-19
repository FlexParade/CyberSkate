// CyberSkate - Pod 3 (3D Environment & Prop Modeler): Neon Downtown builders.
// Each builder returns a THREE.Group (metres, Y-up, pivot at base centre) whose geometry matches
// models/environment/glb/<id>.glb (pass { lod: 1|2 } for <id>_lod1/_lod2.glb), with userData.cyberskate metadata.
import { buildFromRecipe } from "./builder.js";

/** Neon Downtown tower A (podium + shaft + crown, billboard mount) | LOD tris 844/652/276 | static_downtown_buildings | snap 16 m | bbox 16.22 x 57.13 x 16.22 m */
export const buildDowntownTowerA = (opts) => buildFromRecipe("downtown_tower_a", opts);
/** Neon Downtown twin-shaft tower B with rooftop billboard | LOD tris 820/724/276 | static_downtown_buildings | snap 16 m | bbox 22.08 x 59.13 x 16.08 m */
export const buildDowntownTowerB = (opts) => buildFromRecipe("downtown_tower_b", opts);
/** Mid-rise with storefront, awning, forecourt ledges | LOD tris 396/372/276 | static_downtown_buildings | snap 8 m | bbox 22.24 x 22.40 x 24.12 m */
export const buildDowntownMidrisePlaza = (opts) => buildFromRecipe("downtown_midrise_plaza", opts);
/** 16x16 m modular street tile (road along Z, sidewalks, curbs) | LOD tris 220/188 | inst_streets_atlas | snap 16 m | bbox 16.00 x 0.21 x 16.00 m */
export const buildDowntownStreetTile = (opts) => buildFromRecipe("downtown_street_tile", opts);
/** 6-stair set with twin metal handrails and hubba ledges | LOD tris 572/332 | skate_downtown_skateables | snap 2 m | bbox 7.01 x 2.02 x 6.00 m */
export const buildDowntownPlazaStairsLedge = (opts) => buildFromRecipe("downtown_plaza_stairs_ledge", opts);
/** 12 m enclosed skybridge segment with grindable side rails | LOD tris 308/268/252 | static_downtown_structures | snap 4 m | bbox 4.30 x 3.52 x 12.00 m */
export const buildDowntownSkybridgeSegment = (opts) => buildFromRecipe("downtown_skybridge_segment", opts);
/** Street gateway arch with neon tubes and hanging holo sign | LOD tris 1068/594/300 | static_downtown_structures | snap 4 m | bbox 11.60 x 11.52 x 1.60 m */
export const buildDowntownNeonArch = (opts) => buildFromRecipe("downtown_neon_arch", opts);
/** Elevated monorail guideway on concrete T-pillars with cyan neon underside trim | LOD tris 168/144/120 | static_downtown_structures | snap 4 m | bbox 3.20 x 9.30 x 20.00 m */
export const buildDowntownMonorailSegment = (opts) => buildFromRecipe("downtown_monorail_segment", opts);

export const DOWNTOWN_BUILDERS = {
  downtown_tower_a: buildDowntownTowerA,
  downtown_tower_b: buildDowntownTowerB,
  downtown_midrise_plaza: buildDowntownMidrisePlaza,
  downtown_street_tile: buildDowntownStreetTile,
  downtown_plaza_stairs_ledge: buildDowntownPlazaStairsLedge,
  downtown_skybridge_segment: buildDowntownSkybridgeSegment,
  downtown_neon_arch: buildDowntownNeonArch,
  downtown_monorail_segment: buildDowntownMonorailSegment,
};
export const DOWNTOWN_ASSET_IDS = Object.keys(DOWNTOWN_BUILDERS);

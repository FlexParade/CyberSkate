# CyberSkate — Environment & Prop Models Spec (Pod 3)

Owner: **3D Environment & Prop Modeler** (Pod 3 · 3D Models). Generator `models/environment/generator/build_environment_models.py` v1.2.0. Spec basis: `CyberSkate-full-source.txt` (WebDemo `sim.ts`/`boot.ts`, `Game/Physics/*`, `Game/World/ZoneType.h`, `Game/Demo/*`), the official district concept art in `assets/concepts/env_*.jpg`, and `VISION_AND_SPECS.md` v1.3 §2D.

**Totals:** 53 assets · 120 validated `.glb` files (LOD0 + LOD1 + LOD2 where required) · 33,972 LOD0 triangles · all valid: **True** · budget violations: **0**

Regenerate everything (GLBs, manifests, atlas PNGs, `three/recipes.js`): `python3 models/environment/generator/build_environment_models.py` (pure Python 3 stdlib, ~1 s).

## 1. Files

| Path | Purpose |
|---|---|
| `models/environment/glb/<id>.glb` | LOD0 binary glTF 2.0 (gameplay metadata in node `extras.cyberskate`) |
| `models/environment/glb/<id>_lod1.glb / _lod2.glb` | Reduced LOD / silhouette LOD (same pivot as LOD0) |
| `models/environment/manifest.json` | Full environment metadata: bbox, tri counts, LODs, materials/hooks, decal zones, grind splines, ramp surfaces, wall-ride planes, colliders, validation |
| `models/model_manifest.json` | Studio-wide model manifest (v1.3 §2D fields `tri_count`, `lod_levels`, `instancing_group`, `snap_grid_m`); other pods' entries preserved |
| `models/environment/textures/kit_*_atlas*.png` | 256 px GPU-instancing trim/emissive atlas (8×8 swatches) — replace with painted sheets, same rects |
| `models/environment/three/*.js` | Three.js ES modules (see §6) |
| `models/environment/generator/test_three_runtime.mjs` | Node runtime test: procedural == GLB tri counts/bboxes, GLTFLoader parse of all files, presets, WebDemo alignment |

## 2. Scale & coordinate conventions

- **1 unit = 1 metre**, right-handed, **+Y up** (glTF/Three.js native). No unit conversion needed in `GLTFLoader`.
- **Pivot = base centre**: LOD0 bbox min Y = 0 and bbox centred on X/Z (validator enforces this). LOD1/LOD2 reuse the LOD0 pivot exactly.
- **Forward / ramp direction**: at `rotationY = 0` every ramp ascends toward **−Z**, matching `sim.ts` `onRamp` with `heading = 0` (`u = (−sin h, −cos h)`). Rotate assets by the sim `heading` directly.
- **Rails/walls along Z** by default (like `RAILS[0]`, `RAILS[2]`, `WALLS[0]`); `rail_neon_plaza` runs along X (like `RAILS[1]`).
- **UV0**: palette assets use planar world-metre UVs (1.0 UV = 1 m → set texture `repeat` in metres). Atlas assets use swatch-centre UVs into the kit atlas.
- **Ground** = Y 0. Street tile road surface Y 0.05, sidewalk/curb top Y 0.20.

### Clearance benchmarks (match sim.ts / rider)

| Item | Value |
|---|---|
| Rider standing height (incl. board) | ~1.85 m; keep ≥ 2.6 m overhead clearance under skybridges/catwalks/arches (arch 10 m clear span, 6 m to arch springline) |
| Board deck height above ground | ~0.10 m |
| Flat rail / ledge heights | 0.30 (pier flat-bar) · 0.45–0.50 (bench, hubba, ledges) · 0.46 (`RAILS[0]`) · 0.55 (curved) · 0.81 (jersey) · 1.05 (`RAILS[2]`) · 1.10 (seawall) · 3.20 (`RAILS[1]`) |
| Rail radius | 0.06 m (= `boot.ts` railGeo), 0.045–0.07 elsewhere; grind spline = rail **centreline**, `contactOffsetY` = radius |
| Grind snap radius / speed | 1.35 m / 14 m·s⁻¹ (`PHYSICS.grindRadius`, `grindSpeed`) |
| Wall-ride detect distance / min speed | 2.0 m (`WallRideDetector`) / 6 m·s⁻¹ |
| Ramp heights | kicker 3.2 (12 m long, 14.9°) · QP 2.4 (R 2.7) · spine 1.8 · half-pipe/bowl 3.0 · container QP 2.591 · rooftop vert 4.5 (R 3.6 + 0.9 m vert) · rooftop kicker 1.0 |
| Container (ISO) | 20 ft 6.058 × 2.591 × 2.438 m · 40 ft 12.192 × 2.591 × 2.438 m |

### WebDemo alignment (exact, verified by `collectGameplayMetadata` on `buildDowntownPreset()`)

| sim.ts | Asset | Placement |
|---|---|---|
| `RAILS[0]` | `rail_straight_flat` | 3 tiles at x=-8, z=-9/-15/-21 (rail y=0.46, z -6..-24) |
| `RAILS[1]` | `rail_neon_plaza` | x=0,z=-30 (rail along X -8..8, y=3.2), fed by RAMPS[0] |
| `RAILS[2]` | `rail_straight_tall` | x=18, z=5 (rail along Z -6..16, y=1.05) |
| `RAMPS[0]` | `ramp_kicker_launch` | x=0,z=-20, rotationY=0 (ascends toward -Z to 3.2 m) |
| `RAMPS[1]` | `ramp_kicker_launch` | x=-16,z=8, rotationY=PI/2, scale=(6/7, 2.2/3.2, 10/12) |
| `WALLS[0]` | `wallride_holo_billboard` | x=11,z=0, rotationY=0 (22 m along Z, 4.2 m tall) |

## 3. v1.3 §2D performance rules

| Budget class | Categories | LOD0 max | LOD1 max | LOD2 | Switch distances (m) |
|---|---|---|---|---|---|
| `street_prop` | prop, street | 2,000 | 400 | — | [0, 25, None] |
| `modular_building` | building, structure | 6,000 | 1,000 | ≤ 300 (silhouette) | [0, 60, 160] |
| `rail_ramp` | rail, ramp, wallride, skateable | 1,500 | 600 | — | [0, 35, None] |

- LODs are produced by the generator re-running each builder with a detail filter (drop primitives below a fraction of the asset diagonal, divide tube/curve segment counts; container corrugation removed) and stepping until the budget is met. Ramp/stair extrusions are always kept so the ridable shape is identical at every LOD. Gameplay metadata lives on LOD0 only.
- **GPU instancing**: every repeated prop/rail/street piece, the containers, the container wall panel and the Night-Market arch collapse to **≤ 2 materials** — `kit_trim_atlas` (opaque PBR) + `kit_emissive_atlas` (neon/holo) — via a 256 px 8×8 swatch atlas embedded in the GLB. `instancing_group` tags every asset (`inst_*_atlas` = instancing/batching candidates; `static_*`/`skate_*` = unique static meshes). `buildInstancedFromRecipe()` / `buildPreset({instanced:true})` emit one `InstancedMesh` per material.
- **Snap-aligned kit**: each asset has `snap_grid_m` + `footprint_cells`; district grids (`kitGrids`):

| District | Grid values |
|---|---|
| downtown | `block_m`=16, `street_tile_m`=16, `building_snap_m`=8, `tower_snap_m`=16, `prop_snap_m`=1, `skate_snap_m`=2 |
| harbor | `block_m`=16, `structure_snap_m`=4, `container_row_pitch_m`=2.5, `container_stack_height_m`=2.591, `prop_snap_m`=1 |
| industrial | `block_m`=16, `structure_snap_m`=8, `skate_snap_m`=4, `prop_snap_m`=1 |
| rooftops | `roof_slab_m`=8, `skate_snap_m`=4, `prop_snap_m`=1, `bridge_span_m`=18 |
| nightmarket | `stall_module_m`=4, `arch_span_m`=8, `aisle_width_m`=4 |
| shared | `rail_ramp_snap_m`=2, `prop_snap_m`=1 |

## 4. Asset catalog

### Neon Downtown (10 assets, 4,692 LOD0 tris)

| id | category | glb | tris LOD0/1/2 | bbox W×H×D (m) | snap | instancing_group | materials (GLB) | gameplay | decal slots |
|---|---|---|---|---|---|---|---|---|---|
| `downtown_tower_a` | building | `glb/downtown_tower_a.glb` | 844/652/276 | 16.22×57.13×16.22 | 16 | `static_downtown_buildings` | concrete_dark, glass_dark, neon_magenta, building_shell, neon_cyan, metal_steel, rubber, metal_dark, holo_screen, holo_magenta | — | billboard_screen, graffiti |
| `downtown_tower_b` | building | `glb/downtown_tower_b.glb` | 820/724/276 | 22.08×59.13×16.08 | 16 | `static_downtown_buildings` | concrete_dark, glass_dark, building_shell, neon_cyan, neon_magenta, metal_steel, metal_dark, holo_screen, rubber | — | billboard_screen, graffiti |
| `downtown_midrise_plaza` | building | `glb/downtown_midrise_plaza.glb` | 396/372/276 | 22.24×22.40×24.12 | 8 | `static_downtown_buildings` | building_shell, glass_dark, neon_magenta, metal_dark, neon_cyan, metal_steel, holo_magenta, sidewalk, concrete, metal_coping | 2 grind | billboard_screen, graffiti |
| `downtown_street_tile` | street | `glb/downtown_street_tile.glb` | 220/188 | 16.00×0.21×16.00 | 16 | `inst_streets_atlas` | kit_emissive_atlas, kit_trim_atlas | 2 grind | road_marking |
| `downtown_plaza_stairs_ledge` | skateable | `glb/downtown_plaza_stairs_ledge.glb` | 572/332 | 7.01×2.02×6.00 | 2 | `skate_downtown_skateables` | concrete, metal_coping, metal_rail, metal_steel | 4 grind, 1 ramp | graffiti |
| `downtown_skybridge_segment` | structure | `glb/downtown_skybridge_segment.glb` | 308/268/252 | 4.30×3.52×12.00 | 4 | `static_downtown_structures` | metal_dark, glass_dark, metal_rail, metal_steel, neon_cyan, neon_magenta | 2 grind | signage |
| `downtown_neon_arch` | structure | `glb/downtown_neon_arch.glb` | 1068/594/300 | 11.60×11.52×1.60 | 4 | `static_downtown_structures` | concrete_dark, neon_cyan, concrete, neon_magenta, metal_steel, metal_dark, holo_screen | — | signage |
| `downtown_monorail_segment` | structure | `glb/downtown_monorail_segment.glb` | 168/144/120 | 3.20×9.30×20.00 | 4 | `static_downtown_structures` | concrete, concrete_dark, neon_cyan, metal_steel | 2 grind | graffiti |
| `prop_vertical_neon_sign` | prop | `glb/prop_vertical_neon_sign.glb` | 176/112 | 0.94×7.12×0.60 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | signage_text_vertical |
| `prop_vending_machine_pair` | prop | `glb/prop_vending_machine_pair.glb` | 120/96 | 2.04×1.91×0.82 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | vending_art |

### Harbor District (12 assets, 12,348 LOD0 tris)

| id | category | glb | tris LOD0/1/2 | bbox W×H×D (m) | snap | instancing_group | materials (GLB) | gameplay | decal slots |
|---|---|---|---|---|---|---|---|---|---|
| `harbor_container_20ft` | structure | `glb/harbor_container_20ft.glb` | 732/204/60 | 6.10×2.59×2.44 | 2 | `inst_containers_atlas` | kit_trim_atlas | 2 grind, 2 wall | graffiti_large |
| `harbor_container_40ft` | structure | `glb/harbor_container_40ft.glb` | 1260/204/108 | 12.24×2.59×2.44 | 2 | `inst_containers_atlas` | kit_trim_atlas | 2 grind, 2 wall | graffiti_large |
| `harbor_container_skate_stack` | structure | `glb/harbor_container_skate_stack.glb` | 3324/652/212 | 12.24×5.19×10.55 | 4 | `static_harbor_structures` | container_red, metal_dark, metal_steel, container_teal, container_yellow, ramp_deck, neon_magenta | 6 grind, 1 ramp, 6 wall | graffiti_large |
| `harbor_dock_pier` | structure | `glb/harbor_dock_pier.glb` | 2388/900/36 | 8.00×3.50×20.08 | 4 | `static_harbor_structures` | wood, metal_steel, hazard_yellow, metal_dark, neon_cyan | 2 grind | road_marking |
| `harbor_warehouse_facade` | building | `glb/harbor_warehouse_facade.glb` | 1488/720/216 | 24.12×10.00×3.12 | 8 | `static_harbor_buildings` | concrete_dark, concrete, steel_plate, metal_dark, metal_coping, hazard_yellow, hazard_black, glass_dark, neon_cyan, holo_magenta, neon_magenta, metal_steel | 1 grind, 1 wall | billboard_screen, graffiti_large |
| `harbor_gantry_crane` | structure | `glb/harbor_gantry_crane.glb` | 656/328/216 | 17.60×29.60×40.00 | 8 | `static_harbor_structures` | hazard_yellow, metal_dark, hazard_black, metal_steel, glass_dark, neon_magenta | — | signage |
| `harbor_seawall_barrier` | street | `glb/harbor_seawall_barrier.glb` | 204/188 | 8.00×1.13×1.32 | 4 | `inst_streets_atlas` | kit_trim_atlas | 1 grind, 1 wall | graffiti |
| `harbor_cargo_crates` | prop | `glb/harbor_cargo_crates.glb` | 380/268 | 4.78×2.20×2.51 | 1 | `inst_props_atlas` | kit_trim_atlas | 1 grind | stencil |
| `harbor_container_quarter_pipe` | skateable | `glb/harbor_container_quarter_pipe.glb` | 1384/256 | 12.24×2.64×5.51 | 2 | `skate_harbor_skateables` | container_red, metal_dark, metal_steel, ramp_steel_teal, metal_coping, neon_cyan | 3 grind, 1 ramp | graffiti_large |
| `harbor_pier_flatbar` | skateable | `glb/harbor_pier_flatbar.glb` | 84/48 | 0.35×0.35×8.00 | 2 | `skate_harbor_skateables` | hazard_yellow, metal_dark | 1 grind | — |
| `harbor_pier07_sign` | prop | `glb/harbor_pier07_sign.glb` | 228/144 | 2.44×4.40×0.80 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | signage_text |
| `prop_harbor_cleat_post` | prop | `glb/prop_harbor_cleat_post.glb` | 220/116 | 0.70×0.63×0.60 | 1 | `inst_props_atlas` | kit_trim_atlas | — | — |

### Industrial Zone (4 assets, 4,336 LOD0 tris)

| id | category | glb | tris LOD0/1/2 | bbox W×H×D (m) | snap | instancing_group | materials (GLB) | gameplay | decal slots |
|---|---|---|---|---|---|---|---|---|---|
| `industrial_pipeline_rail` | skateable | `glb/industrial_pipeline_rail.glb` | 1268/502 | 19.00×1.45×7.38 | 2 | `skate_industrial_skateables` | metal_steel, metal_dark, hazard_yellow, hazard_black, concrete_dark, steel_plate | 1 grind | — |
| `industrial_halfpipe_bowl` | skateable | `glb/industrial_halfpipe_bowl.glb` | 844/148 | 10.00×3.96×14.75 | 4 | `skate_industrial_skateables` | concrete_bowl, metal_coping, concrete, hazard_yellow, hazard_black | 2 grind, 3 ramp | graffiti, graffiti_large |
| `industrial_floodlight_tower` | prop | `glb/industrial_floodlight_tower.glb` | 824/348 | 2.80×15.20×2.20 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | stencil |
| `industrial_catwalk_overpass` | structure | `glb/industrial_catwalk_overpass.glb` | 1400/856/228 | 16.06×9.44×2.00 | 8 | `static_industrial_structures` | steel_plate, metal_dark, hazard_yellow, metal_steel, hazard_black, chainlink, neon_cyan, neon_amber, steam | 2 grind | signage |

### Rooftops District (4 assets, 4,004 LOD0 tris)

| id | category | glb | tris LOD0/1/2 | bbox W×H×D (m) | snap | instancing_group | materials (GLB) | gameplay | decal slots |
|---|---|---|---|---|---|---|---|---|---|
| `rooftop_neon_vert_ramp` | skateable | `glb/rooftop_neon_vert_ramp.glb` | 936/348 | 14.00×8.90×12.10 | 4 | `skate_rooftops_skateables` | concrete_dark, ramp_deck, neon_cyan, neon_magenta, neon_amber, concrete, metal_steel | 1 grind, 1 ramp | graffiti_giant |
| `rooftop_steel_kicker` | skateable | `glb/rooftop_steel_kicker.glb` | 328/216 | 2.54×1.03×3.10 | 2 | `skate_rooftops_skateables` | steel_plate, hazard_yellow, hazard_black, metal_dark, neon_amber, metal_coping | 1 ramp | — |
| `rooftop_cable_bridge` | skateable | `glb/rooftop_cable_bridge.glb` | 1368/552 | 1.65×3.03×18.00 | 2 | `skate_rooftops_skateables` | steel_plate, wood, neon_cyan, metal_dark, neon_magenta, metal_rail, metal_steel | 2 grind | road_marking |
| `rooftop_water_tower` | prop | `glb/rooftop_water_tower.glb` | 1372/350 | 7.50×10.61×7.50 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | graffiti_large |

### Night Market (v1.3 §2D modular kit) (2 assets, 1,372 LOD0 tris)

| id | category | glb | tris LOD0/1/2 | bbox W×H×D (m) | snap | instancing_group | materials (GLB) | gameplay | decal slots |
|---|---|---|---|---|---|---|---|---|---|
| `nightmarket_stall_module` | prop | `glb/nightmarket_stall_module.glb` | 516/340 | 4.20×3.35×3.55 | 4 | `inst_nightmarket_atlas` | kit_emissive_atlas, kit_trim_atlas | 1 grind | signage_text, vending_art |
| `nightmarket_lantern_arch` | structure | `glb/nightmarket_lantern_arch.glb` | 856/442/138 | 8.40×6.05×0.80 | 8 | `inst_nightmarket_atlas` | kit_emissive_atlas, kit_trim_atlas | — | signage_text |

### Shared skateable kit & street props (21 assets, 7,220 LOD0 tris)

| id | category | glb | tris LOD0/1/2 | bbox W×H×D (m) | snap | instancing_group | materials (GLB) | gameplay | decal slots |
|---|---|---|---|---|---|---|---|---|---|
| `rail_straight_flat` | rail | `glb/rail_straight_flat.glb` | 180/108 | 0.25×0.52×6.00 | 2 | `inst_rails_atlas` | kit_emissive_atlas, kit_trim_atlas | 1 grind | — |
| `rail_straight_tall` | rail | `glb/rail_straight_tall.glb` | 312/120 | 0.30×1.11×22.00 | 2 | `inst_rails_atlas` | kit_emissive_atlas, kit_trim_atlas | 1 grind | — |
| `rail_stair_kinked` | rail | `glb/rail_stair_kinked.glb` | 316/188 | 0.22×2.03×4.50 | 2 | `inst_rails_atlas` | kit_emissive_atlas, kit_trim_atlas | 1 grind | — |
| `rail_curved_arc` | rail | `glb/rail_curved_arc.glb` | 584/316 | 6.08×0.60×6.08 | 2 | `inst_rails_atlas` | kit_emissive_atlas, kit_trim_atlas | 1 grind | — |
| `rail_neon_plaza` | rail | `glb/rail_neon_plaza.glb` | 232/188 | 16.00×3.27×1.00 | 2 | `inst_rails_atlas` | kit_emissive_atlas, kit_trim_atlas | 1 grind | — |
| `ramp_quarter_pipe` | ramp | `glb/ramp_quarter_pipe.glb` | 476/164 | 6.07×2.46×4.48 | 2 | `skate_shared_ramps` | ramp_deck, metal_coping, neon_magenta | 1 grind, 1 ramp | graffiti |
| `ramp_kicker_launch` | ramp | `glb/ramp_kicker_launch.glb` | 116/68 | 7.14×3.20×12.00 | 2 | `skate_shared_ramps` | ramp_deck, neon_magenta, metal_coping | 1 ramp | graffiti |
| `ramp_funbox_rail` | ramp | `glb/ramp_funbox_rail.glb` | 488/262 | 4.04×1.29×6.55 | 2 | `skate_shared_ramps` | concrete, metal_coping, metal_steel, metal_dark, neon_cyan | 1 grind, 3 ramp | graffiti |
| `ramp_spine_transfer` | ramp | `glb/ramp_spine_transfer.glb` | 880/276 | 6.07×1.87×4.53 | 2 | `skate_shared_ramps` | ramp_deck, metal_coping, neon_cyan | 1 grind, 2 ramp | — |
| `ramp_half_pipe_section` | ramp | `glb/ramp_half_pipe_section.glb` | 436/244 | 8.00×4.05×14.75 | 2 | `skate_shared_ramps` | ramp_deck, metal_coping, metal_steel, neon_cyan | 2 grind, 3 ramp | — |
| `wallride_holo_billboard` | wallride | `glb/wallride_holo_billboard.glb` | 96/96 | 0.62×4.28×22.00 | 2 | `skate_shared_wallrides` | wall_panel, holo_screen, concrete_dark, neon_cyan, metal_coping | 1 grind, 2 wall | billboard_screen, graffiti_large |
| `wallride_concrete_bank` | wallride | `glb/wallride_concrete_bank.glb` | 68/52 | 10.00×4.54×2.50 | 2 | `skate_shared_wallrides` | concrete, metal_coping, neon_magenta | 1 grind, 1 ramp, 1 wall | graffiti_large |
| `wallride_container_panel` | wallride | `glb/wallride_container_panel.glb` | 1164/96 | 2.00×2.59×12.19 | 2 | `inst_containers_atlas` | kit_trim_atlas | 1 grind, 2 wall | graffiti_large |
| `prop_neon_streetlight` | prop | `glb/prop_neon_streetlight.glb` | 184/110 | 0.50×6.07×2.30 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | — |
| `prop_holo_kiosk` | prop | `glb/prop_holo_kiosk.glb` | 96/84 | 1.50×3.15×1.12 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | ui_screen |
| `prop_grind_bench` | prop | `glb/prop_grind_bench.glb` | 76/44 | 2.40×0.47×0.59 | 1 | `inst_props_atlas` | kit_trim_atlas | 2 grind | graffiti |
| `prop_jersey_barrier` | prop | `glb/prop_jersey_barrier.glb` | 172/28 | 3.00×0.81×0.64 | 1 | `inst_props_atlas` | kit_trim_atlas | 1 grind | — |
| `prop_bollard_set` | prop | `glb/prop_bollard_set.glb` | 624/336 | 4.55×0.92×0.35 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | — |
| `prop_dumpster` | prop | `glb/prop_dumpster.glb` | 208/128 | 1.94×1.41×1.13 | 1 | `inst_props_atlas` | kit_trim_atlas | 1 grind | graffiti |
| `prop_vent_unit` | prop | `glb/prop_vent_unit.glb` | 364/236 | 2.10×1.47×1.50 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | — |
| `prop_neon_sign_frame` | prop | `glb/prop_neon_sign_frame.glb` | 148/92 | 3.55×3.40×0.35 | 1 | `inst_props_atlas` | kit_emissive_atlas, kit_trim_atlas | — | signage_text |

## 5. Gameplay metadata schema (Full Code Pod)

Present in `manifest.json` → `assets[i]`, in each LOD0 GLB node `extras.cyberskate` (→ `object.userData.cyberskate`), and on every procedural group. All coordinates are **asset-local metres** (pivot frame); `collectGameplayMetadata(root)` returns them in world space with `assetId`, `instance` and `matrixWorld`.

```jsonc
"grindSplines": [{ "name": "rail", "kind": "rail|ledge|coping|pipe|cable|flatbar",
  "points": [[x,y,z], ...],          // polyline; rails = centreline, ledges/copings = top edge
  "radius": 0.06, "contactOffsetY": 0.06, "length": 6.0,
  "snapRadius": 1.35, "grindSpeed": 14, "closed": false, "interpolation": "linear|polyline" }],
"rampSurfaces": [{ "name": "kicker_surface", "type": "linear|kicker|quarterPipe|vert|bank|stairs|flat",
  "width": 7, "height": 3.2, "length": 12, "radius": 2.7, "slopeDeg": 14.93,
  "ascendDir": [0,0,-1], "copingSpline": "coping",
  "samples": [{ "p": [x,y,z], "n": [nx,ny,nz] }, ...] }],   // centreline profile + surface normals (x = 0 plane)
"wallRidePlanes": [{ "name": "holo_face", "center": [x,y,z], "normal": [-1,0,0], "tangent": [0,0,1], "up": [0,1,0],
  "width": 22, "height": 4.2, "detectDistance": 2.0, "minSpeed": 6, "maxEntryAngleDeg": 65, "inclineDeg": 0 }],
"colliders": [
  { "type": "box", "colliderType": "Static", "center": [x,y,z], "size": [w,h,d], "yaw": 0 },
  { "type": "prism", "colliderType": "Static", "axis": "x", "xRange": [x0,x1], "profileZY": [[z,y], ...] }, // exact ramp/stair solids
  { "type": "capsuleChain", "colliderType": "GrindRail|Static", "spline": "rail" | "points": [...], "radius": 0.06 },
  { "type": "rampSurface", "surface": "kicker_surface" },
  { "type": "plane", "colliderType": "WallRideSurface", "surface": "holo_face" } ],
"decalZones": [{ "name": "starter_graffiti_wall", "slot": "graffiti_large", "center": [x,y,z], "normal": [1,0,0],
  "size": [w,h], "allowGraffiti": true, "hook": "cyberskate.decal.graffiti_large", "graffitiLocationId": "STARTER_WALL" }]
```

`colliderType` values mirror `Game/Physics/ColliderType.h` (`Static, Dynamic, Trigger, GrindRail, WallRideSurface`). `graffitiLocationId` ties to `GraffitiLocation.id` (`STARTER_WALL` in `DemoScene::SetupGraffiti`).

## 6. Three.js modules (`models/environment/three/`)

- **`index.js`** — Unified exports; `loadEnvironmentAsset(id, gltfLoader, {lod, basePath, fallback})` (GLB → procedural fallback), `buildEnvironmentAsset`, `buildDowntownPreset / buildHarborPreset / buildIndustrialPreset / buildRooftopsPreset / buildNightMarketPreset`, `loadPreset`, `*_LAYOUT`, `collectGameplayMetadata`, `snapToGrid`, `getAssetInfo`
- **`builder.js`** — Recipe interpreter (same box/tube/extrude maths as the generator → identical tri counts/bboxes), `buildLODFromRecipe` (THREE.LOD), `buildInstancedFromRecipe` (InstancedMesh per material)
- **`materials.js`** — Shared cyberpunk PBR factory + Assets Pod hooks: `registerTextureSet`, `setEmissiveOverride`, `registerDecalSlot`, `onMaterialCreated`, `applyMaterialHooks`, `createDecalMesh`, atlas materials
- **`downtown.js · harbor.js · industrial.js · rooftops.js · nightmarket.js · skateable.js · props.js`** — One `build<PascalId>(opts)` per asset + `<DISTRICT>_BUILDERS` maps
- **`recipes.js`** — AUTO-GENERATED primitive recipes (LOD0/1/2), palette, atlas layout, kit grids — do not edit

All modules pass `node --check`; runtime verified with three r170 (`test_three_runtime.mjs`, needs `three` resolvable).

## 7. Assets Pod (Pod 2) hooks

- **Material hooks** `cyberskate.mat.<name>` for 34 palette materials (+ `kit_trim_atlas`, `kit_emissive_atlas`); texture slots `map, normalMap, roughnessMap, metalnessMap, aoMap, emissiveMap`. GLB material names equal palette names, so `applyMaterialHooks(gltf.scene)` binds your textures to loaded GLBs as well.
- **Decal slots** (`cyberskate.decal.<slot>`): `billboard_screen`, `graffiti`, `graffiti_giant`, `graffiti_large`, `road_marking`, `signage`, `signage_text`, `signage_text_vertical`, `stencil`, `ui_screen`, `vending_art`. Each zone gives centre, normal and size (m) — build with `createDecalMesh(zone, texture)`.
- **Atlas**: replace `textures/kit_trim_atlas_basecolor.png`, `kit_trim_atlas_metal_rough.png` (G = roughness, B = metalness) and `kit_emissive_atlas_emissive.png` keeping the 32 px swatch rects listed in `manifest.json → atlas.swatches`, or call `registerTextureSet('kit_trim_atlas', {...})` at runtime.

## 8. Handoffs

- **3D Character & Gear Modeler**: use the same conventions (metres, +Y, base-centre pivot, −Z forward) and append your entries to `models/model_manifest.json → assets[]` with `pod` ≠ `pod3-environment` — the environment generator preserves them. Rider clearance assumptions are in §2.
- **Full Code Pod**: drop-in via `index.js`; presets reproduce `sim.ts` RAILS/RAMPS/WALLS exactly; use `collectGameplayMetadata` to feed grind/ramp/wall systems; use `lod_levels` + `instancing_group` for the 60 FPS city build.
- **Rigging & Motion**: grind `kind`, rail radius, ramp `type`/`radius` and wall `inclineDeg` define the contact cases for grind/wall-ride/transition clips.

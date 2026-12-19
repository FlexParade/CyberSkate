# models/props dedup audit (Dec 11, 2026) - 3D Environment & Prop Modeler

Audited the Audio Director's 11 prop overflow assets against the 53-asset `models/environment/` kit.

## KEPT (9 unique gameplay/skyline props, `pod: "pod3-props-unique"`)
| id | category | LOD0 / LOD1 tris | instancing_group | snap | glb |
|---|---|---|---|---|---|
| spray_can_pickup | pickup | 1104 / 332 | inst_props_pickups | 0.5 | props/glb/spray_can_pickup.glb |
| spray_can_pickup_magenta | pickup | 1104 / 332 | inst_props_pickups | 0.5 | props/glb/spray_can_pickup_magenta.glb |
| spray_can_pickup_gold | pickup | 1104 / 332 | inst_props_pickups | 0.5 | props/glb/spray_can_pickup_gold.glb |
| boost_pad | gameplay_pad | 248 / 104 | inst_props_pads | 1 | props/glb/boost_pad.glb |
| jump_pad | gameplay_pad | 128 / 68 | inst_props_pads | 1 | props/glb/jump_pad.glb |
| rail_cap_entry | rail_cap | 412 / 176 | inst_props_railcaps | 0.5 | props/glb/rail_cap_entry.glb |
| rail_cap_exit | rail_cap | 412 / 176 | inst_props_railcaps | 0.5 | props/glb/rail_cap_exit.glb |
| street_cone | street_furniture | 252 / 88 | inst_props_street | 1 | props/glb/street_cone.glb |
| rooftop_antenna_cluster | rooftop | 644 / 296 | inst_props_rooftop | 1 | props/glb/rooftop_antenna_cluster.glb |

Why kept: pickups/pads/rail caps are gameplay triggers with no environment equivalent. `jump_pad` is a 2x2.4 m trigger pad, not the 12 m world kicker `ramp_kicker_launch`. Cone and antenna cluster have no env counterpart (env has no cones or antennas).

## DEDUPLICATED (2, GLBs removed from `props/glb/`, archived in `props/archive_deduplicated/` - do NOT load)
| old id | replaced by (environment) | note |
|---|---|---|
| street_barricade | prop_jersey_barrier (`environment/glb/prop_jersey_barrier.glb`, `_lod1`) | hazard-striped barrier, grindable |
| rooftop_ac_unit | prop_vent_unit (`environment/glb/prop_vent_unit.glb`, `_lod1`) | rooftop/alley HVAC unit |

Old IDs resolve via `deduplicated_to_environment` in `props/manifest.json` and `model_manifest.json`.

## Notes
- `props/generate_props.py` no longer builds the 2 dropped IDs and emits `pod3-props-unique` + the alias table.
- `props/validate_props.py`: independent check (glTF 2.0 header, finite POSITION/NORMAL, tri counts match manifest, v1.3 2D budgets, <=2 materials, pivot minY=0, extras) - PASS 9 assets / 18 GLBs.
- Manifest `three_builder` was `props/CyberSkateProps.js`, which does not exist; set to null (load via GLTFLoader).

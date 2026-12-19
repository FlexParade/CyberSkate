# CyberSkate — Character & Gear Models Spec (Pod 3: 3D Character & Gear Modeler)

Generated Dec 11, 2026 (EST). Source of truth for the rig: `rigging-motion/skeleton-spec.json` (v1.0.0, 24 bones, 34 sockets, 23 secondary-chain templates) + `rigging-motion/RIG_SPEC.md`. Looks come from `docs/CHARACTER_ROSTER_SPECS.md` and `docs/VISION_AND_SPECS.md` §2B / §3 / Pod 3.

**Status:** 52 GLBs generated, **52/52 PASS** in `models/scripts/validate_models.py`. All are registered in `models/model_manifest.json` (pod `pod3-character-gear`, merged; environment, props and rival-crew entries are untouched). The full detail per file is in `models/character_gear_manifest.json`.

## 1. Conventions (match the locked contract)
- Right-handed, **Y-up, −Z forward, metres**. The character's left is −X.
- Characters are in the bind/rest **A-pose** (arms 40° down via the spec's armL/armR rest quaternions), legs straight, feet flat. The origin is (0,0,0) at bottom-centre, with the soles on Y=0.
- Materials are PBR metallicRoughness with `emissiveFactor` and `KHR_materials_emissive_strength` for neon. Each material's `extras` carries `baseColorHex`, `emissiveHex`, `inkOutline: #07090F` and `outlineScale: 1.055`, which Pod 1's inverted-hull outline uses. Cloth panels (coats, poncho, cape, skirt, hat) are `doubleSided`.
- UV0 is present on every primitive. All primitives are triangles with outward normals.

## 2. File inventory (`/workspace/CyberSkate/models/`)
| Group | Files | Tris (LOD0) | Budget |
|---|---|---|---|
| Hero rider | `rider.glb` (Chrom base rig, VISION hero outfit: slate cyber-jacket + cyan lit trim, plum cargo, magenta accents, glowing sneakers) | 8,371 | ≤12k ✅ |
| Roster (12) | `characters/` `jinx` `razor` `vex` `witch` `kira` `volt` `blaze` `talia` `chrom` `inferno` `luna` `zeno` `.glb` | 8,194 – 11,488 | ≤12k ✅ |
| NPCs (3) | `npcs/npc_police_enforcer.glb` (amber visor helmet, tactical vest, badge/radio/baton), `npc_rival_skater.glb` (plum/magenta crew, amber beanie), `npc_pedestrian.glb` (= spec `npc_civilian`) | 4,514 – 5,940 | ≤6k ✅ |
| Core boards | `gear/skateboard_street.glb`, `gear/skateboard_cyber_neon.glb` | 2.5k – 2.7k | ≤3k ✅ |
| Signature boards | `gear/board_razor_spiked` · `board_witch_broom` (boardBristles chain) · `board_kira_katakana` (キラ) · `board_volt_circuit` · `board_blaze_lightning` · `board_talia_storm` · `board_inferno_flame` · `board_zeno_lightning` | 2.5k – 2.8k | ≤3k ✅ |
| Cyber-boards | `gear/board_vex_hover.glb` (hover, wheel nodes kept with no mesh, cyan edge thrusters, chevrons, spikes), `gear/board_chrom_hover.glb` (multi-wheel, wheel_1..4) | 1.9k / 2.9k | ≤3k ✅ |
| Blades / shoes | `gear/inline_blade_left.glb`, `gear/inline_blade_right.glb`, `gear/grind_shoes_talia.glb`, plus per-rider pairs in `gear/skates/inline_skates_<id>.glb` (jinx, witch, kira, volt, blaze, talia, chrom, inferno, luna, zeno) | 2,388 per skate | ≤3k per skate ✅ |
| Broomstaff | `gear/broomstaff_witch.glb` | 2,100 | ✅ |
| Bikes | `gear/cyberbike_volt` · `cyberbike_talia` · `cyberbike_chrom` · `cyberbike_inferno` (fiery rims) · `ebike_blaze` (BMX) | 5.2k – 5.6k | ≤8k (internal) ✅ |
| Outfits | `outfits/outfit_cyber_jacket.glb`, `outfit_street_hoodie.glb`, `outfit_cyber_sneakers.glb` (skinned), `outfit_visor_helmet.glb`, `outfit_neon_backpack.glb` (rigid) | 1.3k – 2.1k | ✅ |

Total size: 10.5 MB. Visual QA renders are in `models/previews/*.png` (front, ¾, side and back views, plus a skinning pose test).

## 3. Skeleton alignment (`skeleton-spec.json`)
Each skinned GLB has **the exact 24 spec bones** as named nodes. That is 16 core: `root → hips → chest → head`, `chest → armL/R → forearmL/R → handL/R`, `hips → thighL/R → shinL/R → shoeL/R`. It is also 8 extended: `forearmTwistL/R`, `fingersL/R`, `thumbL/R`, `toeL/R`. Each bone keeps the spec's parent, its rest rotation (armL `[0,0,-0.34202,0.939693]`, armR `[0,0,0.34202,0.939693]`) and its translation.
- **Chrom / rider joint heights (1.75 m):** hips 0.82, chest 0.95, head 1.41, shoulders (±0.355, 1.26, −0.03), hands (±0.731, 0.812, −0.03), ankles (shoeL/R) (±0.125, 0.06, 0), toes z −0.12. The head top is 1.75 (headTopOffset 0.34).
- **Per-character proportions** are taken from each `characters[].proportions` entry in the spec, which now includes Zeno. The scaling is: legLength scales thigh/shin/shoe Y and hips height; armLength scales forearm, hand and leaf bones; shoulderWidth scales armL/R X; hipWidth scales thighL/R X. Everything is then uniformly scaled to `heightM`. So every rider has ankles at 0.06·s and `socket_blade_L/R` exactly on Y=0. The same math lives in `models/scripts/rig_spec.py`, and the validator uses it to check every translation to 1e-5 m.
- **Sockets:** all **34** spec sockets are present as child nodes, with the spec parent and local translation. Head-parented sockets scale by headScale. Examples: `socket_board` (root, z −0.06), `socket_blade_L/R` (shoe, −0.06 Y, −0.05 Z), `socket_hat`, `socket_face`, `socket_headphones`, `socket_vfx_*`, `socket_seat`, `socket_vehicle`, `socket_broomstaff`, `socket_grind_L/R`, and the police badge/radio/baton.
- **Secondary chains:** joints are built from `secondaryChainTemplates` for each character's `secondaryChains`, named `<prefix>01..NN` (for example `hairTail01`, `coatBackL01`, `hairLocLA01`). They are included in the skin joint list. Hair, coat, cape, poncho, skirt, hood, cat-ear, hat-tip and strap geometry is weighted to those joints, so spring/cloth sim drives them directly. Joint counts: Jinx 38, Razor 35, Vex 38, Witch 47, Kira 36, Volt 41, Blaze 47, Talia 32, Chrom 41, Inferno 48, Luna 44, Zeno 46, rider 26, NPCs 24/26/24.
- **Skinning:** JOINTS_0 (UNSIGNED_BYTE) and WEIGHTS_0 (FLOAT) with at most 4 influences, normalised. Weights are distance-to-bone-segment and limited to anatomically valid candidates per part. `root` stays non-deforming. `inverseBindMatrices` are the inverse of the rest globals (checked to 1e-4). `skin.skeleton = root`. The skinned mesh node is a scene-root sibling of `root`, following glTF best practice.
- **Gear rigs:** node trees are copied 1:1 from `gearRigs` (names, parents and translations are validated). Meshes hang on the bone that drives them: wheels on `wheel_*`, deck on `deck`, cuffs on `skate_*_cuff`, bristles on `bristles_0N` or `boardBristles0N`.
  - Skateboard: origin is the deck-centre bottom at wheel contact, Y=0. The deck top is 0.115. Wheel geometry radius is **0.035** so wheels touch Y=0 at the spec node height (see note to Pod 4).
  - Cyber-board: the deck top is 0.225, wheels have r 0.05 on wheel_1..4, and Vex has `hover:true`.
  - Inline skates: the boot root is at the sole (attach to `socket_blade_L/R`), and the wheel bottom is at **Y = −0.111** (soleLift).
  - Grind shoes: the sole bottom is at −0.015.
  - Motorcycle: wheels have r 0.33 and the seat node sits at 0.82.
  - E-bike: tyre outer radius equals axle height (front 0.31, rear 0.29).
  - Broomstaff: the staff centre is at Y=0 and the footrests are at −0.42.

## 4. Integration notes
**Full Code (Pod 1):**
- `Game/Game.cpp` loads `Assets/rider.glb` from the run directory. `build_characters.py` creates the symlinks `code/Assets/rider.glb → models/rider.glb` and `code/Assets/characters → models/characters`. The skeleton-spec `glb` paths (`Assets/characters/<id>.glb`) resolve through that link.
- Three.js: load with `GLTFLoader`. Because the GLBs face −Z, `boot.ts` should use `rotation.y = sim.yaw`, with no +π (see `skeleton-spec.demoMapping`). Find bones with `getObjectByName('handR')` and sockets with `getObjectByName('socket_board')`.
- To attach gear, parent the gear's root node (`board_root`, `skate_l_root`, `gshoe_r_root`, `bike_root`, `broom_root`) to the socket Object3D. For bikes and broom, align `seat` or `saddle` to `socket_seat`.
- When a rider wears inline skates or grind shoes, raise the root by `gearProfiles.*.rootLift` and optionally hide the body shoe primitive (the materials are named `<id>_shoes` / `<id>_sole`).
- Skinned outfits (`outfit_cyber_jacket`, `outfit_street_hoodie`, `outfit_cyber_sneakers`) carry the same 24-bone skeleton (Chrom proportions). Rebind them to the target character with `skinnedMesh.bind(characterSkeleton)` by bone name.
- Rigid outfits have an `attach_<socket>` root node. Parent it to that socket: helmet → `socket_hat`, backpack → `socket_accessory_back`.
- Emissive neon needs `KHR_materials_emissive_strength` (Three r150+). Bloom picks it up automatically.

**Rigging & Motion (Pod 4):**
- Bones, sockets and chains are exactly as in `skeleton-spec.json`; rebuild after any spec change with `python3 models/scripts/build_characters.py && python3 models/scripts/build_gear.py && python3 models/scripts/validate_models.py` (about 3 s).
- `models/scripts/pose_test.py out.png <glb...>` renders an LBS-posed smoke test (`models/previews/pose_test.png`).

## 5. Pipeline (`models/scripts/`, Python 3 + numpy only)
| File | Role |
|---|---|
| `mesh_prims.py` | Sculpted primitives: lathe, beveled box, tapered tube/capsule, sphere, cone, torus, wheel, ear-clipped extrusions (bolts, stars, glyphs), lofts (kicktail deck, torso), open cloth shells. Includes winding/normal orientation. |
| `glb_builder.py` | Pure-Python glTF 2.0 GLB writer: PBR + emissive, multi-material meshes, node trees and skins, 4-byte aligned chunks. |
| `rig_spec.py` | Skeleton-spec reader: proportions, FK, sockets, chains, IBMs and skin weights. |
| `body_parts.py`, `hair_parts.py`, `outfit_parts.py` | Anatomy, hair and headwear, garments and accessories. |
| `roster.py` | Palettes and outfit recipes for 12 riders, the rider and 3 NPCs. |
| `build_characters.py`, `build_gear.py` | Generators. |
| `gear_parts.py`, `gear_vehicles.py` | Gear rigs. |
| `validate_models.py` | Validator, plus the manifest writer and merger. |
| `preview.py` | Software-rasterised PNG previews. |
| `pose_test.py` | Skinning smoke test. |

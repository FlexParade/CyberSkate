# CyberSkate — NPC & Rival Crew Models Spec (Pod 3 overflow)

**Owner:** 3D Environment & Prop Modeler (`153c8254-1c61-42f3-a16a-659c09825b6f`). The Executive Producer routed this work here so the 3D Character & Gear Modeler can stay on riders and gear.
**Built against:** `VISION_AND_SPECS.md` v1.5 (§1 JSRF/BRC north star, §2D 60 FPS optimisation, §2E rival squads, §3 conventions, §4 Pod 3 budgets), `rigging-motion/RIG_SPEC.md` + `skeleton-spec.json` + `rigs/npc_*_rig.json`, `TECH_INTERFACE_SPECS.md` §3.2, `assets/asset_manifest.json → factions` (Pod 2 official colourways), `assets/concepts/rival_*.jpg`.
**Status:** 12 models × (LOD0 + LOD1) = **24 GLBs**. All pass the in-house validator and the **Khronos glTF-Validator (0 errors, 0 warnings)**, load as `SkinnedMesh` in Three.js r170, and have 0 budget violations.

## 1. Scope and how this kit relates to the Character Modeler's NPCs
The 3D Character & Gear Modeler also delivered hero-detail NPC meshes into `models/npcs/*.glb` (`npc_rival_<faction>_<role>`, `npc_police_enforcer`, `npc_pedestrian`, `npc_rival_skater`). Those meshes have LOD0 only, 3–15 materials, and 24 bones. **This kit is the runtime crowd/squad tier.** It is built for §2D/§2E: ≤ 2 materials, LOD0 + LOD1, the core-16 skin, and palette-swap hooks. To avoid any id or file collision it uses its own ids:

| This kit (pod `pod3-npcs`, `models/npcs/glb/`) | Pairs with (Character Modeler, `models/npcs/`) |
|---|---|
| `npc_civilian_a/b/c` | (`npc_pedestrian`) |
| `npc_police_patrol` | `npc_police_enforcer` |
| `npc_crew_<faction>_member` / `_leader` | `npc_rival_<faction>_member` / `_leader` |

Every manifest entry has a `pairs_with` field. **Decision needed from the Game Director / Executive Producer:** which tier is canonical for near-range squads. Our recommendation: use the hero meshes for cutscenes and close-ups, and this kit for in-world crowds and squads. The §2E rule "3 identical members = shared single mesh + material, GPU-instanced" is met here (2 materials), while the hero members use 3–4 materials.

## 2. Roster

| id | role | faction | LOD0 tris / budget | LOD1 tris / budget | bones | mats | instancing_group | top Y (m) |
|---|---|---|---|---|---|---|---|---|
| `npc_civilian_a` | civilian (street commuter: hoodie, backpack, glowing headphones) | civilian | 1,572 / 3,500 | 659 / 1,000 | 16 | 2 | `npc_crowd_civilian_a` | 1.750 |
| `npc_civilian_b` | civilian (cyber-tech worker: trench, high collar, cyan visor, satchel) | civilian | 1,470 / 3,500 | 597 / 1,000 | 16 | 2 | `npc_crowd_civilian_b` | 1.750 |
| `npc_civilian_c` | civilian (night-market local: oversized coat, beanie, chunky sneakers) | civilian | 1,544 / 3,500 | 615 / 1,000 | 16 | 1 | `npc_crowd_civilian_c` | 1.794 |
| `npc_police_patrol` | police enforcer (visor helmet, armoured pads, chest plate, tactical belt, wrist guards, amber/red warning neon) | police | 2,036 / 3,500 | 819 / 1,000 | 16 | 2 | `npc_police_patrol` | 1.895 |
| `npc_crew_iron_tide_member` | rival member (hood + gas mask, hazard jacket, knee pads) | iron_tide | 1,888 / 3,500 | 801 / 1,000 | 16 | 2 | `npc_crew_iron_tide_member` | 1.785 |
| `npc_crew_iron_tide_leader` | rival leader (red spiked hair, teal-eyed mask, huge collar, pauldrons, bare arms + gauntlets) | iron_tide | 2,104 / 4,500 | 929 / 1,200 | 16 | 2 | — (unique) | 1.849 |
| `npc_crew_neon_phantoms_member` | rival member (black dome helmet, cyan visor, hoodie, cyan seams) | neon_phantoms | 1,628 / 3,500 | 675 / 1,000 | 16 | 2 | `npc_crew_neon_phantoms_member` | 1.786 |
| `npc_crew_neon_phantoms_leader` | rival leader (magenta oni mask + horns, ponytail, long coat tails, magenta chest glyph) | neon_phantoms | 1,542 / 4,500 | 679 / 1,200 | 16 | 2 | — (unique) | 1.860 |
| `npc_crew_sky_reapers_member` | rival member (white helmet, gold crown fins, violet visor, cropped white jacket) | sky_reapers | 1,632 / 3,500 | 681 / 1,000 | 16 | 2 | `npc_crew_sky_reapers_member` | 1.864 |
| `npc_crew_sky_reapers_leader` | rival leader (big crown fins, violet holo wings, white pauldrons) | sky_reapers | 1,912 / 4,500 | 813 / 1,200 | 16 | 2 | — (unique) | 1.909 |
| `npc_crew_volt_vandals_member` | rival member (orange visor helmet, antennae, lime mohawk, lime knee pads) | volt_vandals | 1,848 / 3,500 | 763 / 1,000 | 16 | 2 | `npc_crew_volt_vandals_member` | 1.937 |
| `npc_crew_volt_vandals_leader` | rival leader (orange puffer, battery backpack with lime cells, tall mohawk) | volt_vandals | 2,036 / 4,500 | 821 / 1,200 | 16 | 2 | — (unique) | 1.937 |

Body heights are the Pod 4 rig profiles: civilian 1.72 m, police 1.84 m, rival 1.76 m. A "top Y" above that is headgear (helmets, fins, antennae, mohawks). A full squad of 1 leader + 3 members at LOD0 is ≤ ~7.8k tris, and at LOD1 it is ≤ ~3.4k tris.

**Budget compliance:** VISION §4 caps NPCs at ≤ 6k. §2E sets ≤ 4k for members and ≤ 6k for leaders. This task used tighter limits: instanced crowd/members LOD0 ≤ 3.5k / LOD1 ≤ 1k, leaders LOD0 ≤ 4.5k / LOD1 ≤ 1.2k. There are **0 violations**.

## 3. Conventions and skin (16-bone rig verification)
- Right-handed, +Y up, **−Z forward**, 1 unit = 1 m. Origin is the ground between the soles, and `bbox.min.y = 0` is verified to < 1e-4 m. Bodies are centred on X.
- **Skeleton `cyberskate_humanoid_16`:** joints `root, hips, chest, head, armL, forearmL, handL, armR, forearmR, handR, thighL, shinL, shoeL, thighR, shinR, shoeR`. Order, names and parents are exactly as in RIG_SPEC §2.
- **Bind pose** is the Pod 4 A-pose (arms ±40°). Joint TRS is copied verbatim from `rigs/npc_civilian_rig.json`, `npc_police_enforcer_rig.json` and `npc_rival_skater_rig.json` (checked to 1e-6). `inverseBindMatrices` are checked to be the exact inverse of each bind world matrix (1e-4). `skin.skeleton = root`.
- `JOINTS_0` is UNSIGNED_BYTE and `WEIGHTS_0` is FLOAT. There are ≤ 4 influences, the weights sum to 1 ± 1e-3, none are negative, and `root` gets no weight (non-deform). Body volumes use distance-to-bone-segment weights over neighbouring bones, so joints blend smoothly. Hard accessories (helmets, masks, packs, pads) are rigid on their bone.
- Socket empties from the Pod 4 rig are child nodes of the joints:
  - Civilians: `socket_hat`, `socket_accessory_back`, `socket_headphones`, `socket_face`.
  - Police: `socket_face`, `socket_hat`, `socket_police_badge`, `socket_police_radio`, `socket_baton`, `socket_wrist_L`, `socket_grip_L/R`.
  - Crew: `socket_board`, `socket_board_carry`, `socket_board_back`, `socket_blade_L/R`, `socket_grind_L/R`, `socket_spraycan_R`, `socket_hat`, `socket_face`. Leaders also get `socket_accessory_back`, `socket_vfx_aura`, `socket_vfx_hand_L/R`.
- The skinned mesh node sits at the scene root. A software-skinned test pose (raised arm, bent elbow, lifted knee, chest twist) shows clean deformation in `models/npcs/qa/preview_contact_sheet.png`, and the rest pose re-skins with 0 drift.

## 4. Materials, palette and colourway swap hooks (Pod 2)
- At most 2 materials. `<id>_body` is cel/toon, with hook `cyberskate.npc.palette.<faction>[.member|.leader]`. `<id>_neon` is `KHR_materials_unlit`, double-sided, and carries a bloom hint.
- `COLOR_0` (linear) holds the default colourway, so the models render correctly with no textures.
- **Palette UV hook:** `TEXCOORD_0` points every face at the centre of one cell of a **4×4 palette grid**. Slot `i` maps to uv `((i%4+0.5)/4, (i//4+0.5)/4)`. The 16 slots are `skin, hair, primary, secondary, accent_a, accent_b, trim, boots, sole, lens, metal, strap, emissive_a, emissive_b, white, ink`.
- Reference 64×64 palettes are in `models/npcs/textures/pal_<id>.png`. **To recolour a faction, Pod 2 only has to repaint a 64×64 PNG**, and runtime applies it with `applyPaletteTexture(obj, tex)` (nearest filter, `flipY=false`). No re-export is needed.
- Faction colourways are taken from Pod 2's official `asset_manifest.json → factions.*.palette` and match the concept sheets:
  - Iron Tide: `#F4C40F / #9E1B24 / #1A2E5A / #00E5CC`
  - Neon Phantoms: `#14161A / #00D8FF / #FF0084 / #F8FAFC`
  - Sky Reapers: `#5B2BE0 / #F8FAFC / #D4AF37 / #17154A`
  - Volt Vandals: `#B8FF00 / #FF5E00 / #6D7278 / #17191C`
- Ink outline: use the inverted hull `#07090F` at +5% (VISION §3). The hint is in the material extras.

## 5. Instancing groups and LOD
- `model_manifest.json` entries carry `instancing_group`, `lod_levels` (LOD0 to 35 m, LOD1 to 90 m; both `path/glb`, `tri_count/triangles`, `switch_distance_m/max_distance` keys), `occluder: false`, `skeleton`, `faction`, `role`, `squad_instances`, `pairs_with`, `bbox`, `sockets` and `palette_texture`.
- Each crowd variant and each faction's member mesh has its own group (one batch per LOD tier). Leaders are `null` (unique).
- **Skinned instancing note for Pod 1:** Three.js r170 has no instanced `SkinnedMesh`. The runtime therefore uses:
  - (a) **skinned clones that share geometry and material buffers** for near NPCs and squads. Each clone can be animated on its own; this was tested.
  - (b) **`THREE.InstancedMesh` in rest pose at LOD1** for far crowds. 120 pedestrians cost 4 draw calls.
  - For animated far crowds, VAT (vertex animation textures) baked from Pod 4 `npc_walk`/`npc_idle` is the next step.

## 6. Runtime: `models/npcs/three/index.js` (ES module, `node --check` ✓, tested in Three.js r170)
- `loadNpcAsset(id, gltfLoader, {lod, baseUrl, toon, fallback})` returns a skinned Object3D (bones + sockets) cloned from a cached GLTF. It applies shared cel materials. If the GLB is missing, `buildProceduralNpc(id)` gives a procedural 16-bone skinned stand-in with the same rig and palette.
- `createInstancedCrowd({gltfLoader, ids, count, lod, area, seed})` builds far-crowd InstancedMeshes with per-instance tint.
- `createRivalSquad(factionId, {gltfLoader, lod, memberInstancedLod})` builds 1 leader + 3 members in a V formation facing −Z (`SQUAD_FORMATION`). Pass `memberInstancedLod: 1` to batch the members as an InstancedMesh.
- Also exported: `applyNpcCelMaterials`, `applyPaletteTexture`, `cloneSkinned` (equivalent to SkeletonUtils.clone), `findSocket`, `NPC_ROSTER`, `NPC_RIGS`, `NPC_FACTIONS`, `FACTION_IDS`, `CORE_BONES`.
- `three/npc_data.js` is generated; do not hand-edit it. Drive canonical GLBs with `rotation.y = sim.yaw` (no +PI, RIG_SPEC §1).

## 7. Files and commands
```
models/npcs/generator/build_npc_models.py          pure-stdlib generator + validator (writes glb/, textures/, manifest.json, three/npc_data.js)
models/npcs/generator/merge_into_model_manifest.py flock(/tmp/cyberskate_manifest.lock) + atomic os.replace merge into models/model_manifest.json (pod3-npcs only)
models/npcs/glb/*.glb                              24 GLBs (12 × LOD0/LOD1)
models/npcs/textures/pal_<id>.png                  12 palette PNGs
models/npcs/manifest.json                          cyberskate.npc.manifest/1 (bbox, sockets, verts, validation per LOD)
models/npcs/three/index.js, npc_data.js            Three.js runtime
models/npcs/qa/khronos_validate.mjs → khronos_validation.json; render_preview.py → preview_contact_sheet(_lod1).png; test_three_runtime.mjs
```
To rebuild:
```
python3 models/npcs/generator/build_npc_models.py
python3 models/npcs/generator/merge_into_model_manifest.py
```
QA: `node models/npcs/qa/khronos_validate.mjs`. `test_three_runtime.mjs` needs a `node_modules` that resolves `three`; for example, temporarily symlink `rigging-motion/node_modules` into `models/npcs/`.

## 8. Handoffs and open items
- **Rigging & Motion (Pod 4):**
  - These meshes skin against your `npc_*_rig` profiles exactly.
  - Rival leaders reuse `npc_rival_skater` because no leader profile exists. If you add one, we will re-skin.
  - `npc_idle/npc_walk/npc_panic_run/police_chase_run` clips apply directly. Please consider VAT bakes for far crowds.
- **Assets (Pod 2):**
  - Palette PNGs are the colourway swap surface.
  - The faction hexes already match `asset_manifest.json`.
  - Pre-existing issue, not from this kit: `asset_manifest.json factions.*.squad.leader` holds bare file names (`npc_rival_<f>_leader.glb`), which `validate_studio_manifests.py` flags as broken. They should be `models/npcs/npc_rival_<f>_leader.glb`.
- **Full Code (Pod 1):**
  - Read `pod3-npcs` entries from `model_manifest.json`, and spawn squads via `createRivalSquad`.
  - C++ `ModelLoader` still needs skin, JOINTS_0/WEIGHTS_0 and IBM parsing (RIG_SPEC §7).
  - TECH_INTERFACE_SPECS §3.1 asks for "identity local rotations at rest" for rider GLBs, but RIG_SPEC binds in the A-pose (arm quaternions ±40°). These NPCs follow RIG_SPEC. Please reconcile the two in the binder.
  - `code/tools/merge_npc_into_model_manifest.py` (Audio Director) would append duplicate `npc_crowd_*` entries under `pod3-npcs-environment` for the same GLBs. Since `pod3-npcs` entries now exist, please don't run it, or retire it.
- **Executive Producer / Game Director:** decide on hero tier vs crowd tier (§1).

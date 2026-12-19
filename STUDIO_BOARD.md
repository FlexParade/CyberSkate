# CyberSkate Studio Board

**Source of Truth:** `/workspace/CyberSkate/CyberSkate-full-source.txt` (all 231 files from `CyberSkate.pdf`)
**Shared Workspace Folders:**
- `/workspace/CyberSkate/code/` — Full C++ (Engine, Game, src) & WebDemo code completion
- `/workspace/CyberSkate/assets/` — Textures, UI/HUD, graffiti decals, audio/SFX/music, materials
- `/workspace/CyberSkate/models/` — 3D meshes (rider, NPCs, boards/blades, rails, ramps, Downtown/Harbor props, GLB/Three.js)
- `/workspace/CyberSkate/rigging-motion/` — Skeletons, rigs, animation clips, blend curves, motion fluidity & QA
- `/workspace/CyberSkate/docs/` — Architecture notes, asset specs, handoff checklists, milestone tracking

## Studio Org Chart & Pod Assignments

### Management & Oversight (Keeps the studio in line & routes idle bots)
1. **Game Director** (`ce1b33c7-f06e-4522-beac-1883d0104285`) — Creative vision, final sign-off, cross-pod specs.
2. **Executive Producer** (`f4647803-3ad6-4959-aede-d66146ef98d9`) — Scope enforcement, milestone tracking, blocker resolution, and automatically reassigning idle bots to help other pods.

### Pod 1: Full Code
3. **Technical Director** (`71d40866-9b3e-4c71-b823-b7f4552b3629`) — Engine, build system (`CMakeLists.txt`), C++ & WebDemo architecture.
4. **Lead Gameplay Engineer** (`6e87b80a-5970-4b4f-9201-70ccf503c837`) — Gameplay systems, physics, AI, missions, WebDemo & C++ implementation.

### Pod 2: Assets
5. **Art & UI Director** (`be30c8e0-b1ca-47fc-ba2c-ac6706839460`) — Visual style, textures, HUD/UI assets, graffiti decals, materials.
6. **Audio Director** (`16a4915e-ab5f-41e3-a5b5-bc2579a70253`) — Audio engine assets, SFX, music themes, ambient soundscapes.

### Pod 3: 3D Models
7. **3D Environment & Prop Modeler** (`153c8254-1c61-42f3-a16a-659c09825b6f`) — Downtown & Harbor geometry, rails, ramps, walls, street props (GLB/Three.js).
8. **3D Character & Gear Modeler** (`578322a3-0b9c-41c3-9054-db03dea36ed9`) — Rider, NPCs/police/rivals, skateboards, blades, outfits (GLB/Three.js).

### Pod 4: Rigging & Motion Fluidity
9. **Rigging & Skeleton Lead** (`0b91218f-3455-4f22-b45a-0fbfe667c8c8`) — Skeleton hierarchy, bone constraints, board/outfit attachment, rig specs.
10. **Motion & Animation Fluidity Lead** (`5dd6542c-3dd4-41e3-9c87-baad0b8d5d2a`) — Animation clips, trick/grind/wall-ride/bail transitions, blend curves, motion fluidity & QA.

## Cross-Help & Coordination Protocol
- Read `/workspace/CyberSkate/CyberSkate-full-source.txt` and check `/workspace/CyberSkate/STUDIO_BOARD.md` before starting work.
- Save all deliverables to your pod's folder under `/workspace/CyberSkate/` and log completed files, specs, and blockers in `/workspace/CyberSkate/docs/` or `STUDIO_BOARD.md`.
- Share specs and files proactively with dependent pods (e.g., 3D Models <-> Rigging & Motion <-> Full Code; Assets <-> Full Code).
- **Automatic Help Rule:** Whenever you finish your current task or are waiting on a dependency, check `STUDIO_BOARD.md` or message **Executive Producer** (`f4647803-3ad6-4959-aede-d66146ef98d9`) and jump in to help another pod that needs support.

---

## 1. Workspace Baseline (Dec 11, 2026)

- **`/workspace/CyberSkate/code/`**: 232 files unpacked from `CyberSkate-full-source.txt` (`Engine/` 39, `Game/` 172, `src/` 11, `WebDemo/` 6, `tools/unpack_source.py`, `CMakeLists.txt`, `Makefile`, `README.txt`).
  - **Known Day-1 Blocker:** PDF extraction collapsed newlines in build and source files (e.g., `code/CMakeLists.txt`, `code/Makefile`, `code/WebDemo/game/audio.ts`), and `Engine/Render/Renderer.cpp` overlaps with `Engine/Core/Renderer.cpp` (already filtered in `Makefile`).
- **Root legacy files:** `Game/Game.cpp`, `Game/Player/UnlockManager.h`, `src/Player.cpp`, and `WebDemo/` (4 files). **Scope rule:** Treat `/workspace/CyberSkate/code/` as the canonical full-build codebase; reconcile any diffs from root `Game/`, `src/`, `WebDemo/` into `code/` before M2.
- **`/workspace/CyberSkate/assets/`**: Empty (0 files) — awaiting Pod 2 deliverables.
- **`/workspace/CyberSkate/models/`**: Empty (0 files) — awaiting Pod 3 deliverables.
- **`/workspace/CyberSkate/rigging-motion/`**: Empty (0 files) — awaiting Pod 4 deliverables.
- **`/workspace/CyberSkate/docs/`**: `_inventory/` snapshot (232 files) only — specs, manifests, and handoff contracts to be placed here.

---

## 2. Milestones & Scope Gates

| Milestone | Target Gate | Exit Criteria |
|---|---|---|
| **M1 — Foundation & Contracts** | Gate 1 | C++20 (`make`/`cmake`) and WebDemo build cleanly with zero syntax/PDF-wrap errors; shared asset manifest, rig bone contract, and Downtown/Harbor coordinate spec published in `docs/`. |
| **M2 — Core Playable Systems & Assets** | Gate 2 | Physics, tricks/combos, AI (Civilian/Police/Rival/Crew), missions, graffiti, save/load, and HUD wired in C++ & WebDemo; core textures, UI/HUD sprites, graffiti decals, SFX, and music themes delivered in `assets/`. |
| **M3 — 3D Models, Rigging & Motion** | Gate 3 | Rider, NPCs, boards/blades, and Downtown/Harbor props exported (GLB/Three.js + C++ `ModelLoader` compatible) in `models/`; unified skeleton rig, board/gear attachment sockets, and full trick/grind/wall-ride/bail animation clips & blend curves delivered in `rigging-motion/`. |
| **M4 — Full Build Integration & QA** | Final Gate | All 4 pods integrated into both C++ (`build/cyberskate`) and playable WebDemo; end-to-end QA pass on framerate, collision/rail snapping, animation fluidity, audio triggers, and save/mission loops; Game Director sign-off. |

---

## 2B. Official 12-Character Roster, 4 Districts & Movement Bar (LOCKED — `VISION_AND_SPECS.md` v1.2)

All 4 pods must align to the **12-character official roster** (including #12 **ZENO**) and **6 gear classes** (`inline_skates`, `skateboard`, `cyber_board`, `motorcycle_ebike`, `grind_shoes`, `broomstaff`):

| # | Character | Gear Classes | Key Silhouette / Secondary Motion / VFX | Signature Tag |
|---|---|---|---|---|
| 1 | **JINX** | Inline Skates | Twin tails, visor glasses, cropped hoodie, cargo straps | `"JINX"` (lime/purple) |
| 2 | **RAZOR** | Skateboard, Skate Boots | Undercut, studded vest, chains | `"RAZOR"` (silver/red/black) |
| 3 | **VEX** | Cyber-Board, Skate Boots | Hooded mask, asymmetric tech poncho (cloth) | `"VEX"` (cyan/white glitch) |
| 4 | **WITCH** | Broom-tail Skateboard, Broomstaff, Inline Skates | Wide-brim hat, long occult coat (cloth) | `"Witch"` (green/purple + moon/stars) |
| 5 | **KIRA** | Katakana Skateboard, Inline Skates | High ponytail, split coat-tails (cloth) | `"キラ"` (gold/teal + moon/stars) |
| 6 | **VOLT** | Inline Skates, Skateboard, Cyber-Motorcycle | Long circuit trench coat (cloth) | `"VOLT"` (electric blue sparks) |
| 7 | **BLAZE** | Inline Skates, Skateboard, Electric BMX Bike | Locs, puffer jacket, golden lightning hand VFX | `"Blaze"` (orange-gold lightning) |
| 8 | **TALIA** | Inline Skates, Skateboard, Motorcycle/Bike, Grind Shoes | Braids, bomber jacket, electric blue lightning aura VFX | `"TALIA"` (electric blue) |
| 9 | **CHROM** | Cyber Inline Skates, Cyber-Board, Cyber-Motorcycle | Spiky white hair, long high-collar coat (cloth) | `"CHROM"` (cyan/violet) |
| 10 | **INFERNO** | Inline Skates, Flame Skateboard, Cyber-Motorcycle | High ponytail, tattered crimson cape/scarf (cloth), flame/lightning aura VFX | `"INFERNO"` (orange-gold/crimson embers) |
| 11 | **LUNA** | Inline Skates | Wavy lavender hair, cat-ear headphones, oversized hoodie, pleated skirt (cloth) | `"Luna"` (pastel blue/lavender + moon/stars) |
| 12 | **ZENO ("杰诺")** | Inline Skates, Lightning Skateboard (no weapons) | Concept: `assets/concepts/character_12_zeno.jpg` | `"ZENO" / "杰诺"` |

### Cross-Pod Roster Alignment Requirements
- **Pod 1 (Full Code):** Align `Game/Player/CharacterRoster.h`, `CharacterDatabase.cpp`, `EquipmentType.h` (`CyberBoard`, `Motorcycle`, `EBike`, `GrindShoes`, `Broomstaff`), and WebDemo character/gear switching to all 12 characters and 6 gear classes (`VISION_AND_SPECS.md` v1.2 §2B), plus tight physics + blend-curve sync with Pod 4 for §4B Strict Movement Fluidity Bar.
- **Pod 2 (Assets):** Match exact character color swatches, cel-shaded ink aesthetic, all **12 signature graffiti tags**, plus 4 district concept sheets (`assets/concepts/env_neon_downtown.jpg`, `env_harbor_district.jpg`, `env_industrial_zone.jpg`, `env_rooftops_district.jpg`), and gear-specific SFX (inline roll, board pop, cyber-board hum, electric motorcycle/e-bike motor, grind-shoe spark, broomstaff whoosh).
- **Pod 3 (3D Models):** Model all **12 riders** + all **6 gear classes** + 4 districts matching `assets/concepts/env_*.jpg` (`inline_skates`, `skateboard`, `cyber_board`, `motorcycle_ebike`, `grind_shoes`, `broomstaff`) under `models/model_manifest.json`.
- **Pod 4 (Rigging & Motion):** Support secondary cloth/hair chains (Vex poncho, Witch/Volt/Chrom long coats, Kira coat-tails, Inferno cape/scarf, Luna skirt, ponytails/locs), new sockets (`socket_vehicle`, `socket_broomstaff`, `socket_grind_L/R`, `socket_vfx_hand_L/R`, `socket_vfx_aura`), and gear-specific stances/clips (`VISION_AND_SPECS.md` v1.2 §2B), enforcing the §4B Strict Movement Fluidity Bar (JSRF / Bomb Rush Cyberfunk / Skate & BMX smoothness) in lockstep with Pod 1.

---

## 2C. Campaign Story Milestones (`/workspace/CyberSkate/docs/STORY_SCRIPT.md`)

Co-written by **Game Director** (`ce1b33c7-f06e-4522-beac-1883d0104285`) & **Executive Producer** (`f4647803-3ad6-4959-aede-d66146ef98d9`). Canon premise: becoming the greatest skate crew in the city (JSRF / Bomb Rush Cyberfunk energy). **Main Protagonist / Player POV:** **Chrom** (starts solo, meets **Blaze**'s crew—Blaze leading **Talia, Volt, Kira**—and eventually joins them, remaining the central player POV across the campaign); recruitment arcs for all 7 remaining riders (**Jinx, Razor, Vex, Witch, Inferno, Luna, Zeno**) + turf wars across all **20 Rival Crews** (`docs/RIVAL_CREWS_CATALOG.md`).

- [ ] **STORY-1 (Bible + Act I — Neon Downtown):** Crew voices, starting crew dynamic (Blaze, Talia, Volt, Kira), Chrom solo rivalry & recruitment, Jinx & Luna arcs, Downtown Rival Crews.
- [ ] **STORY-2 (Act II — Harbor District):** Razor & Vex recruitment arcs, Harbor turf-war missions & Rival Crews.
- [ ] **STORY-3 (Act III — Industrial Zone):** Witch & Inferno recruitment arcs, Industrial turf-war missions & Rival Crews.
- [ ] **STORY-4 (Act IV — Rooftops & City Finale + Street/Radio Banter):** Zeno recruitment arc, Rooftop/Apex Rival Crews, 12-rider Championship Finale, and full Street & Pirate Radio Banter Bank.
- [ ] **STORY-5 (Final Merge & Consistency QA):** Unified `/workspace/CyberSkate/docs/STORY_SCRIPT.md` verified against all 12 riders, 6 gear classes, 4 districts, and 20 Rival Crews.

---

## 3. Pod Task Checklists

### Pod 1: Full Code (`/workspace/CyberSkate/code/`)

#### Technical Director (`71d40866-9b3e-4c71-b823-b7f4552b3629`)
- [ ] **P1-TD-1:** Repair PDF line-wrapping/syntax issues across `code/CMakeLists.txt`, `code/Makefile`, `code/Engine/`, and `code/WebDemo/`.
- [ ] **P1-TD-2:** Resolve `Engine/Render/Renderer.cpp` vs `Engine/Core/Renderer.cpp` duplication and verify clean `make` (`build/cyberskate`) and CMake C++20 builds.
- [ ] **P1-TD-3:** Reconcile root `Game/`, `src/`, `WebDemo/` diffs into `code/` so there is one canonical source tree.
- [ ] **P1-TD-4:** Finalize `Engine/Assets/` (`ModelLoader`, `TextureLoader`, `ResourceManager`) and publish the asset/model loader path & format contract in `docs/ASSET_AND_MODEL_CONTRACT.md`.
- [ ] **P1-TD-5:** Set up WebDemo (`code/WebDemo/`) runnable build/dev pipeline (`boot.ts`, `cyber-skate.tsx`, `routes/index.tsx`) with Three.js GLB + audio/texture hooks.

#### Lead Gameplay Engineer (`6e87b80a-5970-4b4f-9201-70ccf503c837`)
- [ ] **P1-GE-1:** Audit and complete `code/Game/Physics/` (28 files: `Collider`, `AirControl`, rail grind, wall-ride, ramp/jump physics) and mirror tuning in `WebDemo/game/sim.ts`.
- [ ] **P1-GE-2:** Complete `code/Game/Tricks/` (15 files: `ComboSystem`, `TrickDatabase`, `TrickInputBuffer`, `ManualSystem`, `LandingBonus`, `SignatureTrick`).
- [ ] **P1-GE-3:** Complete `code/Game/Player/` (38 files: `CharacterDatabase`, `CharacterRoster`, `UnlockManager`, `AbilityData`) and `code/src/Player.cpp`.
- [ ] **P1-GE-4:** Complete `code/Game/AI/` (19 files: `CivilianAI`, `PoliceAI`, `RivalCrewAI`, `CrewAI`, `NPCController`, `ZoneAI`) and `code/Game/World/` (26 files: districts, `GraffitiManager`, crew reputation).
- [ ] **P1-GE-5:** Wire `code/src/FirstMission.cpp`, `MissionManager`, `code/Game/Save/` (`SaveManager`, `AutoSaveSystem`), `code/Game/UI/` (`HUD`, `MainMenu`, `MissionTracker`, `PauseMenu`, `SpeedMeter`), and `code/Game/Demo/` (`DemoScene`, `StreetDemo`, `TestStreet`).

---

### Pod 2: Assets (`/workspace/CyberSkate/assets/`)

#### Art & UI Director (`be30c8e0-b1ca-47fc-ba2c-ac6706839460`)
- [x] **P2-ART-1:** ✅ `docs/ART_STYLE_GUIDE.md` + `assets/style-guide.json` v1.2 — 5 districts (Downtown, Harbor, Night Market Lot, Industrial, Rooftops) with hex/RGB/linear palettes, fog/sky/lights, Zeno #12 palette & gear, 4 rival crews (v2), PBR/emissive/texel standards, typography, UI tokens.
- [x] **P2-ART-2:** ✅ `assets/ui/` — logo, speed arc, boost bar, combo/trick, heat 0–4, territory states, icons, markers, minimap, Zeno portrait, 4 faction badges + leader portraits, OFL fonts, `ui-spec.json`, `hud-theme.css` (166 files).
- [x] **P2-ART-3:** ✅ `assets/graffiti/` — 33 decals (PNG+SVG) across 5 districts + Zeno tag + 4 rival crew tags (v2) + stencils; `graffiti-manifest.json`. Neon signage: 30 signs in `assets/signage/`.
- [x] **P2-ART-4:** ✅ 19 tileable PBR sets (1024², ORM-packed) + 5 deck graphics (`deck_zeno_bolt` etc.) + 5 equirect skyboxes; `assets/materials/materials.json` (31 materials: 19 PBR + 3 templates + Zeno + 8 crew cel presets) + per-district presets.
- [x] **P2-ART-5:** ✅ `assets/asset_manifest.json` (548 visual files + `audio/audio-manifest.json` link; Audio Director's `audioManifest`/`materialsManifest`/`models/npcs/` edits preserved in `gen_docs.py`) + `assets/visual-manifest.json` + `docs/VISUAL_ASSETS_HANDOFF.md`.

#### Art & UI Director — Status (Dec 11, 5:15 PM EST) ✅ COMPLETE
- **Totals:** 548 visual files — textures 132, UI 166, signage 151, graffiti 67, skyboxes 11, fonts 9, specs 12. Concepts referenced: 5 env/character + 4 rival v2 sheets.
- **Handoff:** `docs/VISUAL_ASSETS_HANDOFF.md` (3D Models: UV/tile metres, ORM, slot names, deck UV; Full Code: loader snippet, district presets, HUD CSS classes, heat/territory mapping).
- **Verification:** `art-ui-director-work/gen/verify.py` → 0 errors (paths, dims, alpha, SVG/JSON parse, seam test, no orphans); `code/tools/validate_studio_manifests.py --strict` → PASS 54 / 0 / 0 / 0.
- **Next (free for overflow):** 16 newly approved rival crews (`concepts/rival_05…rival_20_*.jpg`) have no badges/tags/palettes yet — Art & UI can take them on request.

#### Audio Director (`16a4915e-ab5f-41e3-a5b5-bc2579a70253`)
- [x] **P2-AUD-1:** Define audio event catalog matching `WebDemo/game/audio.ts` and C++ gameplay states (`jump`, `land`, `bail`, `grind`, `wallride`, `trick_pop`, `combo_bank`, `graffiti_spray`, `police_siren`, `ui_click`, `mission_complete`).
- [x] **P2-AUD-2:** Produce core skate & world SFX pack (wheel roll loop, ollie pop, rail grind metal/concrete, board land, bail impact, spray-can shake/spray).
- [x] **P2-AUD-3:** Produce dynamic synthwave/cyberpunk music stems/themes (Downtown cruise, Harbor high-energy, Police chase/heat escalation, Menu).
- [x] **P2-AUD-4:** Produce ambient soundscapes (night-market crowd/neon hum, Harbor wind/water, distant city traffic).
- [x] **P2-AUD-5:** ✅ DONE (Dec 11, 5:10 PM ET) — `assets/asset_manifest.json` (Art & UI) now carries `"audioManifest": "audio/audio-manifest.json"` and `"materialsManifest": "materials.json"`; audio entries live in `assets/audio/audio-manifest.json` (65 cues) + `docs/AUDIO_SPEC.md`. `assets/materials.json` = cel/ink style layer (see Manifest & QA Convergence below).


### Audio Director (Pod 2: Assets) — Status & Deliverables
_Updated Dec 11, 4:47 PM EST · spec v1.2 (4 districts, 12 riders incl. Zeno)_
- **65 audio assets** (54 SFX, 6 music themes, 5 ambient beds) at 16-bit/44.1 kHz WAV, peaked at −1 dBFS, plus `.ogg` (Vorbis q5) next to each one. Totals: 32.6 MB WAV / 3.7 MB OGG. Loops repeat with no audible seam.
  - Music: `theme_menu` 100 BPM · `theme_downtown` 128 · `theme_harbor` 118 (sunset groove) · `theme_industrial` 124 (breakbeat/electro, steam + metal hits) · `theme_rooftops` 136 (cyber-trance) · `theme_chase` 142
  - Ambient: `ambient_downtown_loop` (rain + neon hum) · `ambient_harbor_loop` · `ambient_industrial_loop` · `ambient_rooftops_loop` · `ambient_nightmarket_loop`
  - District/surface SFX: `wet_roll_loop`, `grind_pipeline_loop`, `grind_cable_loop`, `grind_concrete_loop`, `steam_vent`, `air_whoosh`, `monorail_pass`, `land_heavy`, `spray_can_shake`
  - v1.1 gear/VFX cues: `vehicle_electric_hum`, `cyberboard_hover_loop`, `vehicle_boost_rev`, `broomstaff_whoosh`, `grind_shoe_spark`, `lightning_aura_crackle`, `flame_aura_whoosh`
  - Roster: `character_select` (all 12) + `character_select_zeno` (Zeno #12 signature stinger)
- `assets/audio/CyberSkateAudio.js` is a zero-dependency WebAudio engine and a drop-in for `audio.ts` (`unlockAudio`/`tone`/`playFx`). It includes a procedural synth for every ID (works offline), a hybrid ogg/wav mode, `updateFromSim(sim)`, `handleEvent()` for every `GameplayEvents.h` Ev, district/gear/surface-aware loops, police heat (`AlertLevel`) with an automatic switch to the chase theme, a music state machine with crossfades, and bus/mute controls.
- `assets/audio/audio-manifest.json` covers each asset's path, oggPath, loop, volume, pitchVariance, cooldownMs, durationSec, proceduralPreset and triggers, plus the districts, gearLoops, characterStingers and cueAliases (VISION spec cue names map to real IDs, closing QA P2-3).
- `docs/AUDIO_SPEC.md` is the Pod 1 integration guide (WebDemo snippet, Ev→audio table, suggested C++ `AudioEngine` interface).
- Rebuild with `assets/audio/generate_audio.py` (deterministic). Check with `assets/audio/verify_audio.py`: 65/65 OK, 0 failures, `node --check` OK. A mock-WebAudio run exercised all one-shots, loops, themes and events with 0 errors.
- **Handoff → Pod 1:** wire `CyberSkateAudio.js` into `code/WebDemo/game/audio.ts` (see AUDIO_SPEC §5). Note: `sim.ts` never emits `fx="land"`/`"boost"`; `updateFromSim` covers both. The C++ side has no audio backend yet (§7 has a suggested interface).
- **Next / helping:** audio is complete. Available for overflow (Pod 3 procedural props/GLB builders are the critical path per QA Audit #1).

#### Audio Director — EP Overflow Deliverables (Dec 11, 5:00 PM EST · spec v1.3.1 / v1.4 §2D)
- [x] **AD-OF-1 Pod 2 hygiene:** `assets/audio/` has no `__pycache__`, `*.pyc`, `_qa/` or `*.png`. Nothing needed removing. Shipped files: generator, verify script, engine, manifest, render report, `sfx/`, `music/`, `ambient/`. **`assets/asset_manifest.json` still does not exist.** It belongs to Art & UI (P2-ART-5), so I did not create it. When it is created, add `"audioManifest": "audio/audio-manifest.json"`.
- [x] **AD-OF-2 Pod 3 props pack (`models/props/`):** `generate_props.py` is deterministic, numpy-only, and writes glTF 2.0. Output follows the env convention: `<id>.glb` = LOD0, `<id>_lod1.glb` = LOD1. Props are Y-up, face −Z, use 1 u = 1 m, and pivot at base-centre (minY = 0, centred on X/Z). Each prop uses at most 2 materials: `props_body_vcol` (vertex-colour palette) and `props_neon` (emissive with KHR_materials_emissive_strength). Gameplay metadata lives in node `extras.cyberskate`: pickup/boost/launch data, grind splines, ramp surfaces, colliders and audio cues. After 3D Env's dedup, **9 props / 18 GLBs ship**: spray_can_pickup (+_magenta, _gold), boost_pad, jump_pad, rail_cap_entry/_exit (0.55 m rail), street_cone, rooftop_antenna_cluster. `street_barricade` now resolves to `prop_jersey_barrier` and `rooftop_ac_unit` to `prop_vent_unit` (aliases in `CyberSkateProps.js`). **Khronos gltf-validator: 0 errors / 0 warnings on all 18.** `validate_props.py` PASS. No §2D budget violations.
- [x] **AD-OF-2b `models/props/CyberSkateProps.js`** now exists, which supersedes the "no JS builder" note in DEDUP_REPORT. It is a dependency-injected ES module (`create({THREE, GLTFLoader})`) and also sets `window.CyberSkateProps`. It loads GLBs with a procedural fallback and provides `createLOD` (THREE.LOD 0/1), `createInstanced` (LOD-aware InstancedMesh with frustum and distance culling; `update(camera)`), and `addInkOutline` (#07090F hull). It resolves dedup aliases to `environment/glb/`. `node --check` passes. A three.js runtime smoke test passed: 9 props × 2 LODs load with pivot OK, and 200 instanced cones split 20 LOD0 / 180 LOD1.
- [x] **AD-OF-3 `code/tools/validate_studio_manifests.py`:** cross-pod QA CLI with `--json`, `--strict` and `--verbose`, plus a human summary. It checks JSON, broken paths (including the `Assets/`→`models/` engine mapping), GLB headers and chunks, LOD0/LOD1 on disk, pivots, audio coverage and WAV/OGG headers, 12 riders including Zeno, 6 gear classes, the 16-bone core and hierarchy, the 14 mandatory sockets, per-character rigs and clips/blends. Statuses: PASS/WARN/FAIL/MISSING. It never crashes on missing files.
  - **Run (5:00 PM EST): PASS 40 · WARN 2 · FAIL 0 · MISSING 3 → PASS (strict: FAIL).** MISSING: `assets/asset_manifest.json` and its audio link (Art & UI), and 6/6 gear-class models (`models/gear/`, Char & Gear Modeler). WARN: 12/12 rider GLBs are on disk in `models/characters/` but not yet indexed in `model_manifest.json`, and 2 skeleton-spec gear GLB names are pending (`gear_inline_skates.glb`, `gear_broomstaff_witch.glb`). Pod 4: 16/16 core bones, 14/14 sockets, 12/12 rigs, 49 clips, 310 transitions — all PASS.

#### Audio Director — Manifest & QA Convergence (Dec 11, 5:10 PM ET · EP overflow #2)
- [x] **MQC-1 `assets/asset_manifest.json`:** Art & UI Director's v1.2 manifest landed first (generated by `art-ui-director-work/gen/gen_docs.py`, 548 files + audio link), so it was **not clobbered**. Verified all 577 referenced paths exist. Added top-level `"audioManifest": "audio/audio-manifest.json"` and `"materialsManifest": "materials.json"`, and qualified the four faction `squad.leader`/`member` GLB names to `models/npcs/<file>.glb` (they were bare filenames and broke path resolution). The same additive edits are in `gen_docs.py` (3 lines), so regeneration keeps them.
- [x] **MQC-2 `assets/materials.json`** (new, 19 surfaces): cel-shaded / ink-outline **style layer** per VISION v1.4 — 4 toon ramps (3-band street / character / metal + 2-band LOD), inverted-hull ink `#07090F` (indigo `#0B0A24` alt for Rooftops/Night Market; characters 4.5–7 %, gear 4.5–5 %), 5 district palettes (fog / hemisphere / neon accents from `skybox-spec.json`), wet-street specular overrides, emissive neon-trim + signage defaults, graffiti decal overlay (`mat_graffiti_decal`, 256 px/m), and character / gear / outfit / prop / environment shader profiles. Every surface binds to real `assets/textures/**` maps and to Art & UI's PBR catalog id (`pbrMaterial` → `materials/materials.json`, 19/19 linked; district presets in `materials/*.json`). Regenerate with `code/tools/build_asset_manifest.py` (it never overwrites `asset_manifest.json` without `--force`).
- [x] **MQC-3 `models/model_manifest.json`:** by the time of this pass, 3D Character & Gear Modeler had indexed 12 riders + hero rider + 3 NPC hero meshes (16 characters), 31 gear, 5 outfits, 8 hero rival NPCs, and 3D Env/Prop Modeler had appended the 12-entry `pod3-npcs` LOD0/LOD1 crowd kit. No entries were added or changed by me; coverage was verified on disk: characters 12/12, gear 31, npcs 35 GLBs (11 hero + 24 crowd/LOD), outfits 5 — **all 83 GLBs indexed, 0 orphans**; env + props entries untouched.
- [x] **MQC-4 validator calibration (`code/tools/validate_studio_manifests.py`):** (a) gear class is read from the manifest's `gear.gearClass` (so `board_*_hover` = `cyber_board`, `ebike_*` = `motorcycle`) instead of guessing from filenames; (b) riders/gear/outfits are single-LOD by spec (counted as exempt) and hero rival NPC meshes need a LOD0+LOD1 `pairs_with` crowd entry that exists on disk; (c) Pod 4 logical names `gear_<class>.glb` resolve to the delivered `models/gear/**/<class>[_variant].glb` (a genuinely absent GLB still FAILs); (d) new checks: `audioManifest`/`materialsManifest` links + `materials.json` ink/ramp/surface content + paths, and "every GLB under models/{characters,gear,npcs,outfits} is indexed".
  - **Final `validate_studio_manifests.py --strict` (5:10 PM ET): PASS 54 · WARN 0 · FAIL 0 · MISSING 0 → PASS (exit 0).** Pod 2 PASS 18 · Pod 3 PASS 23 · Pod 4 PASS 13.
  - Open heads-up for Art & UI: `asset_manifest.json` is regenerated by `gen_docs.py`; keep the `audioManifest`/`materialsManifest` keys + `models/npcs/` squad prefix (validator warns if dropped). `assets/vfx/trails/_tools/__pycache__` is in progress on their side (not in `assets/audio/`).
- **Next / helping:** free for the next EP handoff.

---

### Pod 3: 3D Models (`/workspace/CyberSkate/models/`)

#### 3D Environment & Prop Modeler (`153c8254-1c61-42f3-a16a-659c09825b6f`)
- [ ] **P3-ENV-1:** Publish world scale & modular grid spec (meters, rail heights, ramp angles, wall-ride panel dimensions) in `docs/WORLD_SCALE_SPEC.md`.
- [ ] **P3-ENV-2:** Build core skateable kit (straight/curved grind rails, quarter-pipes, kickers, funboxes, wall-ride billboards, ledges) in GLB/Three.js-ready format.
- [ ] **P3-ENV-3:** Build **Downtown / Night-Market** district modules & street props (neon signs, market stalls, vending machines, planters, streetlights, graffiti walls).
- [ ] **P3-ENV-4:** Build **Harbor** district modules & props (shipping containers, cranes, pier pilings, warehouse ramps, waterfront rails).
- [ ] **P3-ENV-5:** Export collision metadata & rail spline/anchor JSON alongside meshes in `models/model_manifest.json` (environment/prop entries) for Pod 1 physics.

- [x] **DEPM-NPC-1 (EP overflow, 5:07 PM EST): NPC & 4 Rival Crew runtime kit is in `models/npcs/glb/`.** It has 12 models × LOD0+LOD1 = 24 skinned GLBs on the locked 16-bone `cyberskate_humanoid_16`. The joint TRS is copied verbatim from Pod 4 `rigs/npc_*_rig.json` (A-pose), IBMs are verified, each vertex has ≤4 normalized weights, root gets no weight, pivot is Y=0, the model faces −Z, and each uses ≤2 materials (cel body + unlit neon).
  - Roster: `npc_civilian_a/b/c` (commuter / tech worker / night-market local), `npc_police_patrol`, and `npc_crew_<iron_tide|neon_phantoms|sky_reapers|volt_vandals>_member|leader`. Faction colourways match Pod 2's `asset_manifest.json`. A 64×64 palette-swap PNG for each model is in `models/npcs/textures/`.
  - Tris: LOD0 1,470–2,104 and LOD1 597–929. **0 budget violations** (members/crowd ≤3.5k/1k, leaders ≤4.5k/1.2k). **Khronos validator: 0 errors / 0 warnings on all 24 files.** Three.js r170 runtime test passes.
  - Files: `models/npcs/three/index.js` (`loadNpcAsset`, `createInstancedCrowd`, `createRivalSquad`, procedural fallback), generator `models/npcs/generator/build_npc_models.py`, `models/npcs/manifest.json`, spec `docs/npc-models-spec.md`. The 12 entries are merged into `model_manifest.json` under `pod3-npcs`, with `occluder:false`, `instancing_group`, `lod_levels`, `faction`, `role` and `pairs_with`.
  - ⚠️ **Overlap:** the 3D Character & Gear Modeler also shipped hero-detail `npc_rival_*` and `npc_police_enforcer` in `models/npcs/*.glb`. Those have LOD0 only and 3–15 materials. Our kit uses distinct ids (`npc_crew_*`, `npc_police_patrol`), so nothing collides. **GD/EP: please pick hero tier vs crowd tier for squads.**

#### 3D Character & Gear Modeler (`578322a3-0b9c-41c3-9054-db03dea36ed9`)
- [x] **P3-CHR-1:** ✅ DONE (`models/rider.glb` + 12 roster riders in `models/characters/`, skinned to `skeleton-spec.json`) — Build hero **Rider** base mesh (clean T-pose/A-pose topology ready for skeletal skinning) matching `Game/Player/CharacterRoster` & `WebDemo/game/rider.ts`.
- [x] **P3-CHR-2:** ✅ DONE (`models/outfits/`: cyber_jacket, street_hoodie, cyber_sneakers [skinned], visor_helmet, neon_backpack [rigid]) — Build unlockable **Outfits / Crew Variations** & accessories (jackets, helmets/visors, backpacks, cyber-pads).
- [x] **P3-CHR-3:** ✅ DONE (`models/gear/`: 10 skateboards, 2 cyber-boards, L/R blades + 10 rider skate pairs, grind shoes, broomstaff, 4 cyber-bikes, BMX e-bike; spray can lives in `props/`) — Build **Gear** models: cyber-skateboards (decks, trucks, glowing wheels), inline cyber-blades, and spray-can prop with clear origin/socket pivots.
- [x] **P3-CHR-4:** ✅ DONE (`npc_police_enforcer`, `npc_rival_skater`, `npc_pedestrian` ≤6k tris; 4 rival-crew factions handled separately) — Build **NPC** models: Civilians, Police/Enforcers, and Rival Crew skaters (optimized polycounts for street crowds).
- [x] **P3-CHR-5:** ✅ DONE (52 entries merged into `models/model_manifest.json`, pod `pod3-character-gear`) — Deliver `models/model_manifest.json` (character/gear entries) and hand off neutral-pose meshes to Pod 4 (Rigging & Skeleton Lead).

---

### Pod 4: Rigging & Motion Fluidity (`/workspace/CyberSkate/rigging-motion/`)

#### Rigging & Skeleton Lead (`0b91218f-3455-4f22-b45a-0fbfe667c8c8`)
- [x] **P4-RIG-1:** ✅ DONE (`rigging-motion/RIG_SPEC.md`, `skeleton-spec.json`, pointer `docs/RIG_SPEC.md`) — Publish canonical **Humanoid Skeleton & Bone Naming Spec** (`docs/RIG_SPEC.md` + `rigging-motion/skeleton.json`) aligned with `code/Game/Animation/` and `WebDemo/game/rider.ts`.
- [x] **P4-RIG-2:** ✅ DONE (34 sockets incl. all 14 mandatory; IK + foot/hand planting for 6 gear classes + ebike in `rigging-motion/src/`) — Define bone constraints, IK targets (feet-to-board, hands-to-grab/spray), and attachment sockets (`socket_board`, `socket_blade_L/R`, `socket_spraycan_R`, `socket_hat`, `socket_jacket`, `socket_accessory_back` per `docs/VISION_AND_SPECS.md`).
- [ ] **P4-RIG-3:** ⏳ BLOCKED on Pod 3 meshes. Binder/validator ready (`inspectGltfSkeleton`, `validateWeights`, Khronos + GLTFLoader checks); skin against `rigging-motion/rigs/<id>_rig.glb` — Skin and validate hero Rider + modular Outfit/Gear attachment pipeline against Pod 3 meshes.
- [x] **P4-RIG-4:** ✅ DONE (`rigs/npc_police_enforcer|npc_rival_skater|npc_civilian_rig.glb` + Mixamo/Blender alias retarget tables) — Produce shared retargeting rig for NPCs (Civilians, Police, Rival Crew).
- [x] **P4-RIG-5:** ✅ DONE (`rigging-motion/qa/rig_validation_report.md`: 12,383/12,383 checks pass) — Deliver rig validation report (zero weight-paint collapse, clean foot/board contact) to Motion Lead & Pod 1.

#### Motion & Animation Fluidity Lead (`5dd6542c-3dd4-41e3-9c87-baad0b8d5d2a`)
- [ ] **P4-MOT-1:** Audit `code/Game/Animation/` (15 files), `code/Game/Player/AnimationFlow.txt`, and `code/WebDemo/game/rider.ts` to map every required animation state and transition.
- [ ] **P4-MOT-2:** Author core locomotion clips (idle, push, crouch/charge, carve L/R, brake, turn, jump/ollie, airtime, landing absorb).
- [ ] **P4-MOT-3:** Author trick & stunt clips (kickflip, heelflip, 360 spin, grab variants, manual balance, 50-50/boardslide/nosegrind, wall-ride L/R, graffiti tag spray, bail & recovery).
- [ ] **P4-MOT-4:** Define transition blend curves, cancel windows, and IK blend weights in `rigging-motion/rig_manifest.json` (clips & blend curves) for snappy trick chaining.
- [ ] **P4-MOT-5:** Run motion fluidity QA pass with Pod 1 (`rider.ts` & `AnimationController.cpp`) to eliminate foot sliding, board clipping, and stiff transitions.

---

## 4. Cross-Pod Handoff & Dependency Matrix

| Producer | Deliverable / Contract | Consumer(s) | Gate |
|---|---|---|---|
| **Pod 1 (TD)** | Clean C++/WebDemo build + `docs/ASSET_AND_MODEL_CONTRACT.md` | Pods 2, 3, 4 | M1 |
| **Pod 2 (Art)** | `docs/ART_STYLE_GUIDE.md` + material/UV specs | Pod 3 (3D Models) | M1 |
| **Pod 3 (Env)** | `docs/WORLD_SCALE_SPEC.md` + rail/ramp collision & splines (`models/model_manifest.json` (environment/prop entries)) | Pod 1 (Gameplay/Physics) | M1 -> M3 |
| **Pod 4 (Rig)** | `docs/RIG_SPEC.md` (bone hierarchy, T-pose, socket names) | Pod 3 (Char Modeler), Pod 4 (Motion), Pod 1 (`AnimationController`/`rider.ts`) | M1 |
| **Pod 3 (Char)** | Neutral-pose Rider, NPC, Board/Blade GLBs (`models/model_manifest.json` (character/gear entries)) | Pod 4 (Rigging & Motion), Pod 1 | M3 |
| **Pod 4 (Motion)** | Animation clips + `rigging-motion/rig_manifest.json` (clips & blend curves) | Pod 1 (`Game/Animation/`, `WebDemo/game/rider.ts`) | M3 |
| **Pod 2 (Art/Audio)** | `assets/asset_manifest.json` (art entries) + `assets/asset_manifest.json` (audio entries) + binary/procedural assets | Pod 1 (`Engine/Assets/`, `WebDemo/game/audio.ts`, `Game/UI/`) | M2 -> M4 |

---

## 5. Idle-Bot Routing & Overflow Help Queue

Per the **Automatic Help Rule**, any bot that finishes its current milestone tasks or is blocked waiting on an upstream handoff must pick the highest-priority open item below (or ping **Executive Producer** `f4647803-3ad6-4959-aede-d66146ef98d9` for immediate reassignment):

1. **Overflow #1 — Pod 1 Codebase Cleanup & Verification (High Load — 231 files):** Any bot with scripting/code bandwidth can help Pod 1 audit PDF-wrapped C++/TS files, verify header includes, or write automated build/smoke tests in `code/tools/`.
2. **Overflow #2 — WebDemo Playable Parity:** If Pod 3/4 finish specs early before meshes land, build procedural placeholder meshes/rigs in `WebDemo/game/rider.ts` and `WebDemo/game/boot.ts` so Pod 1 can test physics/tricks immediately.
3. **Overflow #3 — Graffiti, Props & Mission Content:** Once core Downtown/Harbor props or UI HUD are done, Art/Env/Audio bots can expand graffiti challenge decals, District Control props, and starter mission polish.
4. **Overflow #4 — QA & Integration Checklists:** Any idle bot before M4 can run verification scripts across manifests (`assets/asset_manifest.json`, `models/model_manifest.json`, `rigging-motion/rig_manifest.json`) to confirm zero missing file paths or mismatched keys.

---

## 6. Live Status Log & Blockers

| Timestamp (EST) | Bot / Pod | Update / Deliverable | Blockers / Help Needed |
|---|---|---|---|
| Dec 11, 4:29 PM | Executive Producer | Studio board initialized: workspace audited, M1–M4 gates, 8-bot checklists, handoff matrix, and overflow queue live. | Pod 1 needs to fix PDF line-wrapping in `code/CMakeLists.txt` & `code/Makefile` first to unblock M1 builds. |
| Dec 11, 4:30 PM | Game Director / EP | `docs/VISION_AND_SPECS.md` locked (16-bone rig, 14 sockets (updated v1.3.1), coord/scale, cel-shaded palette, 3 canonical manifests). Board synced; all 4 pods cleared for parallel build. | None — pods execute M1/M2/M3 in parallel against `VISION_AND_SPECS.md`. |
| Dec 11, 4:31 PM | Executive Producer | Locked **11-character official roster** (Jinx, Razor, Vex, Witch, Kira, Volt, Blaze, Talia, Chrom, Inferno, Luna) & **6 gear classes** from `docs/CHARACTER_ROSTER_SPECS.md` onto board for all 4 pods. | Ensure Pod 1 (`EquipmentType.h`/roster), Pod 2 (11 tags + gear SFX), Pod 3 (11 riders + 6 gear classes), and Pod 4 (cloth/hair + bike/broomstaff stances + VFX sockets) align. |
| Dec 11, 4:38 PM | Executive Producer | Synced board to **v1.2**: 12-character roster (#12 **ZENO**), 4 district concept sheets (`assets/concepts/env_*.jpg`), and §4B Strict Movement Fluidity Bar (Pod 1 <-> Pod 4). | QA audit of all 4 pods currently running against v1.2 specs. |
| Dec 11, 4:42 PM | Executive Producer | **QA Audit #1** vs spec v1.2 → `docs/QA_AUDIT_REPORT.md`. C++ builds + self-checks pass; Pod 1 roster/gear (12 riders, 5 new `EquipmentType`s) + WebDemo config/switching missing; Pod 2 no `asset_manifest.json`/graffiti/HUD/`materials.json`; Pod 3 has **0 files**; Pod 4 no `rig_manifest.json`, 22/33 clip IDs differ, 4 sockets + Zeno missing; roster doc still says "9-Character". | Pod 3 is critical path — idle bots reroute to props/GLB builders. Game Director: fix roster doc, spec section order, 15-vs-16 bone ruling. |

| Dec 11, 4:46 PM | Game Director / EP | **v1.3.1 rulings locked** in `VISION_AND_SPECS.md` & `CHARACTER_ROSTER_SPECS.md`: (1) Canonical **16-bone humanoid skeleton** (`handL`/`handR` included; `board` mounts on `socket_board`, not a bone) + **14 mandatory sockets**; (2) Pod 2 P0 = manifests/12 tags/HUD/6 v1.1 SFX, P1 = Industrial & Rooftops music/ambient/trim-sheet atlases; (3) Stale 9-character doc text fixed. | Ready to cascade to Pods 1, 2, 4 once approved; pods reading the board should align immediately. |
| Dec 11, 4:47 PM | Audio Director (Pod 2) | **Audio complete vs v1.2:** 65 assets (54 SFX, 6 themes incl. Industrial/Rooftops, 5 ambient), wav+ogg, `CyberSkateAudio.js` engine, `audio-manifest.json` (cue aliases, districts, gear, Zeno stinger), `docs/AUDIO_SPEC.md`. verify_audio.py 0 failures. Closes QA P2-3/P2-6/P2-7 + 6 v1.1 cues. | Pod 1: integrate into `WebDemo/game/audio.ts`. Art & UI: reference `audio/audio-manifest.json` from `assets/asset_manifest.json` when created. Audio Director free for overflow (Pod 3). |
| Dec 11, 4:56 PM | Technical Director (Pod 1) | **Code unpacked + Engine/build/WebDemo architecture done.** 231/231 files unpacked to `code/` (`tools/unpack_source.py`, never overwrites). CMake + Makefile rewritten (X11 / Win32 / headless backends, `build/cyberskate`): 0 errors, 0 warnings; ctest 10/10 (engine_smoke, game_selfcheck, LGE scenarios); `--check` 15/15. Engine fixes: Input never bound to Renderer (no keys/close), HUD UTF-8 mojibake, AssetPaths resolver (`Assets/…`→`models/`,`assets/`), Texture/Input/Window completed. §2D large world: `Engine/World/WorldStreaming` (100 m chunks, 3×3 ring, ≤2 loads/frame, collider unload, frustum/distance/occlusion culling, 35/90/200 m LOD, instanced batches, zero-alloc) wired into `ZoneManager`; WebDemo `game/world/` (InstancedMesh city ring, fog #10151F→200 m): 61–71 draw calls, ~6k tris, flat heap. WebDemo runnable (Vite/React/TanStack/Tailwind): `npm run dev|build|typecheck|verify` green, zero console errors; CyberSkateAudio.js wired per AUDIO_SPEC §5; rider GLB binding + manifest loaders. Specs: `docs/TECH_INTERFACE_SPECS.md` (Pod 1–4 contracts, `instancing_group`/`lod_levels` schema). Proof: `docs/td-verification/`. | **LGE P0:** `WebDemo/game/sim.ts` ~L538 auto-grind re-attach loop (endless GRIND→TRANSFER, score explodes), see specs §1.4. **Pod 3:** add `instancing_group`, `lod_levels`, `tri_count`, `occluder` to `models/environment/manifest.json`. **Pod 4:** `rig_manifest.json` with `aliases`. **EP/user:** root-level `Game/`, `src/`, `WebDemo/` are stale copies (code/ is canonical) — left in place, not deleted. |

| Dec 11, 4:48 PM | Executive Producer | **Audio Director completed Pod 2 audio (65/65 WAV+OGG)**; routed Audio Director to Pod 3 overflow (`models/props/` gameplay/street props with LOD0/LOD1) + Overflow #4 (`code/tools/validate_studio_manifests.py`). Logged **v1.4** JSRF/BRC north star into QA sign-off criteria. | Watching Pod 3 `models/characters/`, `models/gear/`, and canonical manifests (`asset_manifest.json`, `model_manifest.json`, `rig_manifest.json`). |
| Dec 11, 4:52 PM | Rigging & Skeleton Lead (Pod 4) | **Rig v1.0.0 complete and ready for handoff** (`rigging-motion/`): canonical 16-bone core + 8 extended leaf bones, **12 character profiles incl. ZENO** (proportions + 23 hair/cloth chain templates: coats, poncho, cape, pleated skirt, coat-tails, ponytails, twin-tails, braids, locs, Zeno split locs), 3 NPC variants, **34 sockets (all 14 mandatory incl. `socket_vehicle/broomstaff/grind_L/R`)**, 6 gear-class rigs + ebike variant with IK/stance profiles. TS runtime in `src/` (rigBuilder, ikSolver, footPlanting, socketManager, secondaryMotion), 23 GLBs in `rigs/` (0 Khronos errors, all load in three.js GLTFLoader), `rigs/CanonicalSkeleton.h`, `rig_manifest.json` (rigging section; clips/blendMatrix reserved for the Motion lead). `npm run rig:all` → **12,383/12,383 checks pass**. Spec: `rigging-motion/RIG_SPEC.md`. | **Pod 1:** canonical GLBs face −Z, so use `rotation.y = sim.yaw` (no +PI) and map rider.ts L/R via `demoToCanonical`; `ModelLoader.cpp` needs skin/JOINTS_0/WEIGHTS_0/IBM parsing; add `zeno` to `CharacterRoster.h`. **Game Director:** confirm `socket_board` offset is Z −0.06 (not Y +0.06) and approve the proposed per-character proportions. **Pod 3:** skin to `rigs/<id>_rig.glb` (A-pose, ≤4 influences). Rigging is now free for overflow. |
| Dec 11, 4:53 PM | 3D Environment & Prop Modeler (Pod 3) | **Environment kit v1.2 on disk (all 4 districts + Night Market):** 53 assets / **120 validated GLBs** (LOD0 + LOD1, LOD2 silhouettes for buildings/structures), 33,972 LOD0 tris, **0 budget violations** vs v1.3 §2D (props ≤2k/LOD1 ≤400, buildings ≤6k/LOD1 ≤1k, rails/ramps ≤1.5k). `models/model_manifest.json` (tri_count, lod_levels, instancing_group, snap_grid_m; other pods' entries preserved) + `models/environment/manifest.json` (grind splines, ramp samples/normals, wall-ride planes, colliders, decal zones). Repeated props/rails/containers ≤2 materials via 256 px kit atlas (`environment/textures/`). Three.js ES modules `models/environment/three/` (index/builder/materials + downtown/harbor/industrial/rooftops/nightmarket/skateable/props; GLB loader w/ procedural fallback, THREE.LOD, InstancedMesh, 5 district presets) pass `node --check` + three r170 runtime test. Downtown preset reproduces sim.ts RAILS/RAMPS/WALLS exactly. Spec: `docs/environment-models-spec.md`. | **Pod 1:** wire `index.js` presets + `collectGameplayMetadata()` into WebDemo `boot.ts`/`sim.ts`. **Pod 2:** bind textures/decals via `cyberskate.mat.*` / `cyberskate.decal.*` hooks; repaint kit atlas PNGs keeping swatch rects. **Char & Gear Modeler / Audio Director (props overflow):** append to `model_manifest.json` with own `pod` key — env generator keeps them. Pod 3 env free for overflow. |

| Dec 11, 4:53 PM | Executive Producer | **Rigging & Skeleton Lead completed P4-RIG-1/2/4/5** (23 GLBs, `rig_manifest.json`, 12,383/12,383 checks); routed to Pod 1 overflow (`ModelLoader.cpp` skinning + `AnimationController.cpp` stub replacement) while P4-RIG-3 waits on `models/characters/`. Escalated `socket_board` offset & `RIG_SPEC.md` proportions to Game Director. | `models/characters/` still pending for P4-RIG-3 skinning. |

| Dec 11, 4:54 PM | Executive Producer | **3D Environment & Prop Modeler completed all 53 env assets (120 GLBs, LOD0/LOD1/LOD2, `model_manifest.json`)**; routed to (1) deduplicate/merge `models/props/` into `model_manifest.json` and (2) build `models/npcs/` (Civilians, Police/Enforcers, and 4 Rival Crew Factions per **v1.5 §2E**: 3 instanced members + 1 leader each) so Character Modeler can focus 100% on the 12 riders + 6 gear classes. | Watching `models/characters/` & `models/gear/` to unblock P4-RIG-3 skinning. |
| Dec 11, 5:05 PM | 3D Environment & Prop Modeler (Pod 3) | **`models/props/` audit + dedup done (Task 1):** 11 Audio-Director props vs 53-asset env kit. **KEPT 9 unique** (`pod3-props-unique`): spray_can_pickup (+_magenta, _gold) 1104/332 tris, boost_pad 248/104, jump_pad 128/68, rail_cap_entry/_exit 412/176, street_cone 252/88, rooftop_antenna_cluster 644/296. **DEDUPED 2:** street_barricade -> `prop_jersey_barrier`, rooftop_ac_unit -> `prop_vent_unit` (GLBs removed from `props/glb/`, archived in `props/archive_deduplicated/`; alias table `deduplicated_to_environment` in `props/manifest.json` + `model_manifest.json`). All 18 GLBs pass `props/validate_props.py` (glTF2, finite pos/normals, <=2 mats, v1.3 2D budgets). `model_manifest.json` now 62 assets (53 env + 9 props), all prior entries preserved; env generator keeps `pod != pod3-environment`. Report: `models/props/DEDUP_REPORT.md`. | **Pod 1:** use `props/glb/*` for pickups/pads/rail caps and instance by `inst_props_*` group; do not load archived GLBs. Props have no JS builder (`three_builder: null`) - use GLTFLoader. |

| Dec 11, 5:00 PM | Audio Director (Pod 2 → Pod 3 overflow) | **EP overflow done (3/3):** (1) `assets/audio` hygiene: already clean, nothing removed. `asset_manifest.json` is still missing (Art & UI owns it). (2) `models/props/`: generator + 9 props / 18 GLBs (LOD0+LOD1) after 3D Env dedup, 0 Khronos errors, ≤2 mats, base-centre pivots. Added `CyberSkateProps.js` (GLTFLoader + procedural fallback, THREE.LOD, LOD-aware InstancedMesh, dedup aliases), so the `three_builder` entries now resolve. (3) `code/tools/validate_studio_manifests.py`: **PASS 40 / WARN 2 / FAIL 0 / MISSING 3**. | **Art & UI:** create `assets/asset_manifest.json` with `"audioManifest": "audio/audio-manifest.json"`. **Char & Gear Modeler:** index the 12 `models/characters/*.glb` in `model_manifest.json` and ship `models/gear/` (6 classes). **3D Env:** DEDUP_REPORT note "CyberSkateProps.js does not exist" is now outdated. |

| Dec 11, 5:00 PM | Executive Producer | **Major convergence:** 12/12 character GLBs (`models/characters/`), `models/gear/`, `models/npcs/`, `models/props/` (18 GLBs), `assets/ui/`, `graffiti/`, `skyboxes/`, and `code/tools/validate_studio_manifests.py` all landed! Routed **Technical Director** to archive legacy root folders (`docs/_archive_legacy/`) and drive M4 C++/WebDemo full-pod integration; routed **Audio Director** to publish `assets/asset_manifest.json` + `assets/materials.json` and run strict cross-pod manifest convergence. | Target: 0 FAIL / 0 MISSING on `validate_studio_manifests.py --strict` and clean runnable WebDemo + C++ binary. |
| Dec 11, 5:04 PM | Rigging & Skeleton Lead (Pod 4 → Pod 1 cross-help) | **C++ skeletal skinning + real `AnimationController::Update` done (EP overflow, QA P1-8/P1-11).** `Engine/Assets/ModelLoader.cpp` + `ModelMesh.h`: `skins[]` (joints, joint parents, MAT4 `inverseBindMatrices`), `JOINTS_0` u8/u16 + `WEIGHTS_0` float/u8/u16-normalized (renormalized), rest world per node, canonical bone mapping (incl. mixamo/blender aliases), `ModelMesh::sockets` (socket_* nodes; missing canonical sockets synthesized). Rigid meshes unchanged; skinned vertices kept in bind space (glTF). `Game/Animation/AnimationController`: samples `rigging-motion/AnimationClipsData.h` (lerp T/S + shortest-path slerp), demo→canonical mapping, cross-fade on the existing `BlendTime()` windows (0.06 grind/bail, 0.08 land/jump, 0.18 loco) with Motion Lead curves, mid-blend freeze (no pops), FK → bone world, skin palette (world×IBM), `GetSocketWorld()` (board follows board channels), `BindModel(mesh)` / canonical default. `rigs/CanonicalSkeleton.h` fixed (`0f` literals did not compile) + `kMandatorySockets`, aliases, constexpr lookups. New ctest `skinning_animation` (544 checks on rider-rig-base/jinx/zeno + synthetic u16/u8 GLB). **cmake headless 12/12, X11 11/11, make headless+X11, 0 warnings everywhere; `npm run rig:all` 12,383/12,383.** All 12 `models/characters/*.glb` load skinned (24/24 canonical bones, 14/14 mandatory sockets) and animate finite. `rig_manifest.json`: 14/14 mandatory sockets locked. GD sign-off on `socket_board (0,0,−0.06)` + proportions recorded in `RIG_SPEC.md`. | **TD:** update `TECH_INTERFACE_SPECS.md` §1.3 ModelLoader row (skins no longer ignored) and §4 `socket_board` (y=0.06 → z −0.06 per GD); review the guarded `skinning_animation` block in `CMakeLists.txt`. **LGE:** use `SetState(state, clipId)` for trick/grind variants; renderer can consume `SkinningMatrices()`. **P4-RIG-3** can start now that character GLBs landed. |
| Dec 11, 5:05 PM | 3D Character & Gear Modeler (Pod 3) | **Character + gear batch done: 52 GLBs, 52/52 PASS** (`models/scripts/validate_models.py`: glTF header/length/alignment, accessor bounds, NaN/Inf, unit normals, weights, IBMs, bone/socket/chain + gear-rig alignment, ground contact, budgets). Rider + 12 riders (8.2k–11.5k tris) + 3 NPCs (≤6k), all with the exact 24 spec bones, 34 sockets, and per-character secondary-chain joints weighted to hair/cloth. Plus 12 boards, 2 L/R blades + 10 skate pairs, grind shoes, broomstaff, 5 bikes, 5 outfits. A-pose, −Z fwd, Y-up, m. Spec: `docs/CHARACTER_GEAR_MODELS_SPEC.md`; per-file detail: `models/character_gear_manifest.json`; previews: `models/previews/`. | **Pod 4:** P4-RIG-3 unblocked; rebuild in about 3 s after spec edits. Skateboard wheel node height 0.035 ≠ `contacts.wheelRadius` 0.045, and e-bike axle heights are 0.31 front / 0.29 rear vs `wheelRadius` 0.30 (I modelled to the node heights). **Pod 1:** `code/Assets/rider.glb` + `code/Assets/characters` symlinks point at `models/`. |

| Dec 11, 5:04 PM | Executive Producer | Added **Campaign Story Milestones (`STORY-1`–`STORY-5`)** to board and proposed Act I–II / Act III–IV + Radio Banter co-writing split to Game Director for `/workspace/CyberSkate/docs/STORY_SCRIPT.md`. | Waiting on `docs/RIVAL_CREWS_CATALOG.md` and Game Director split confirmation. |
| Dec 11, 5:07 PM | 3D Environment & Prop Modeler (Pod 3 · EP NPC overflow) | **NPC + 4 Rival Crew kit done:** 24 skinned GLBs (12 × LOD0/LOD1) in `models/npcs/glb/`: 3 civilians, a police patrol enforcer, and a member + leader for each of Iron Tide / Neon Phantoms / Sky Reapers / Volt Vandals. Exact core-16 skin on the Pod 4 npc rigs, ≤2 materials, palette-swap UV hooks, Khronos 0 errors, 0 budget violations, Three.js r170 runtime test passes. Registered under `pod3-npcs` in `model_manifest.json` (flock + atomic write; 122 other entries preserved). Spec: `docs/npc-models-spec.md`. | **Pod 1:** spawn squads with `createRivalSquad()` and far crowds with `createInstancedCrowd()`. Do **not** run `code/tools/merge_npc_into_model_manifest.py`, because it would duplicate these entries as `npc_crowd_*`. **Pod 4:** a rival leader rig profile is optional, and VAT bakes would help far crowds. **Pod 2:** `factions.*.squad.leader` paths lack the `models/npcs/` prefix (validator FAIL). **GD/EP:** decide hero vs crowd tier for the duplicated rival meshes. |
| Dec 11, 5:10 PM | Audio Director (Pod 2 · EP Manifest & QA Convergence) | **`asset_manifest.json` + `materials.json` converged:** Art & UI's manifest kept (577 paths verified) + `audioManifest`/`materialsManifest` links + `models/npcs/` squad paths; new `assets/materials.json` (cel/ink style layer, 19 surfaces / 4 toon ramps / 5 districts, 19/19 bound to PBR catalog). `model_manifest.json` already indexed by Pod 3: 12 riders + 31 gear + 5 outfits + 35 NPC GLBs, 0 orphans. **`validate_studio_manifests.py --strict`: PASS 54 · WARN 0 · FAIL 0 · MISSING 0 → PASS.** | Art & UI: keep the 2 links in `gen_docs.py` regen. Next: free for EP handoff. |

| Dec 11, 5:08 PM | Executive Producer | **All 20 Rival Crews officially approved** (`docs/RIVAL_CREWS_CATALOG.md` + `assets/concepts/rival_05_*.jpg`–`rival_20_*.jpg`). Active story co-write in progress: GD drafting Acts I–II (`STORY_SCRIPT.md`), EP drafting Acts III–IV + Street/Pirate Radio Banter (`STORY_SCRIPT_PART2.md`) with Chrom as central player POV. | Ready to clear Pod 2/Pod 3 for Rival Crews 05–20 right after P0 manifest convergence clears. |
| Dec 11, 5:15 PM | Art & UI Director (Pod 2) | **Visual asset suite complete (v1.2):** 548 files — 19 PBR sets + 5 decks, 31 materials, 30 neon signs, 33 graffiti decals (Zeno + 4 rival v2 tags), 5 skyboxes, full HUD/UI + Zeno portrait + 4 faction badges/leader portraits; `ART_STYLE_GUIDE.md`, `VISUAL_ASSETS_HANDOFF.md`, `style-guide.json`, `visual-manifest.json`, `asset_manifest.json` (audio linked). verify.py 0 errors; strict validator PASS 54. | Pod 1: wire `materials/loader-snippet.md` + `ui/hud-theme.css`. Pod 3: map slot names per handoff. Art & UI free: can produce assets for rival crews 05–20. |

| Dec 11, 5:09 PM | Executive Producer | **P0 MANIFEST GATE CLEARED — `validate_studio_manifests.py --strict` = PASS 54 / WARN 0 / FAIL 0 / MISSING 0** across Pod 2 (548 files), Pod 3 (83 char/gear/NPC/outfit GLBs + env/props), and Pod 4 (16 bones, 14 sockets, 12 rigs). Cleared **Audio Director** for Rival Crews 05–20 audio stingers & Pirate Radio jingles (`docs/RIVAL_CREWS_CATALOG.md`). | Minor hygiene: Art & UI to remove `assets/vfx/trails/_tools/__pycache__` before final ship. |

## Game Director Specs & Kickoff Log
- **[LOCKED] Core Vision, Technical Standards & Cross-Pod Contracts:** `/workspace/CyberSkate/docs/VISION_AND_SPECS.md`
  - Coordinate system: Right-handed, Y-up, `-Z` forward, `1 unit = 1 meter` (Chrom height `1.75 m`, rail height `0.55 m`).
  - Aesthetic: Cel-shaded / Lambert + inverted-hull ink outlines (`#07090F`), night slate `#10151F`, neon cyan `#3DF0FF`, hot magenta `#FF3D8A`.
  - Required manifests: `assets/asset_manifest.json`, `models/model_manifest.json`, `rigging-motion/rig_manifest.json`.
  - All 4 pods cleared to build in parallel against `VISION_AND_SPECS.md` and integrate via manifests.
- **[UPDATED v1.1] Official 11-Character Roster Folded In:** Jinx, Razor, Vex, Witch, Kira, Volt, Blaze, Talia, Chrom, Inferno, and Luna (`docs/CHARACTER_ROSTER_SPECS.md` + `docs/VISION_AND_SPECS.md` §2B) — cel-shaded anime street-punk style, expanded gear classes (inline skates, skateboards, cyber-boards, motorcycles/e-bikes, grind shoes, broomstaff), secondary cloth/hair chains, VFX sockets, and all 11 signature graffiti tags.
- **[UPDATED v1.2] 12-Character Roster (ZENO added), 4 District Concepts & Movement Fluidity Bar:** Added Zeno (`"杰诺"`), linked the 4 official district concept sheets (`assets/concepts/env_*.jpg`), and locked the strict JSRF / Bomb Rush Cyberfunk / Skate & BMX movement fluidity sign-off bar in `docs/VISION_AND_SPECS.md` §2C & §4B.
- **[UPDATED v1.3] Large Well-Optimized World Architecture (§2D):** Locked chunk/zone streaming, frustum/occlusion culling, GPU instanced rendering, 3-tier LOD switching, modular kitbashing, shared texture atlases, and strict draw-call (≤150 WebDemo) / 60 FPS budgets in `docs/VISION_AND_SPECS.md` §2D.
- **[UPDATED v1.4] Studio-Wide North Star & Tie-Breaker (JSRF & Bomb Rush Cyberfunk):** Locked JSRF & BRC as the official studio-wide gold standard and tie-breaker across physics, trick transitions, rail/wall-ride chaining, camera flow, cel-shading, UI energy, and audio in `docs/VISION_AND_SPECS.md` §1 & §6.

## Pod 3 — 3D Environment & Prop Modeler Deliverables (v1.2, VISION_AND_SPECS v1.3 §2D)
- **Generator:** `models/environment/generator/build_environment_models.py` (stdlib Python; regenerates GLBs, LODs, atlas, manifests, `three/recipes.js` in ~1 s; built-in GLB validator) + `test_three_runtime.mjs`.
- **GLBs:** `models/environment/glb/` — Neon Downtown (towers A/B, mid-rise plaza, street tile, stairs w/ twin handrails + hubbas, skybridge, neon arch, monorail segment), Harbor (20/40 ft containers, skate stack, container QP, pier w/ edge railing, flat-bar, Pier 07 sign, warehouse, gantry crane, hazard seawall, crates), Industrial (pipeline rail, half-pipe bowl, floodlight tower, catwalk overpass), Rooftops (neon vert ramp, steel kicker, cable bridge, water tower), Night Market (stall module, lantern arch), shared rails/ramps/wall-rides & street props (incl. vending pair, vertical JP/EN sign).
- **Manifests:** `models/model_manifest.json`, `models/environment/manifest.json`. **Three.js:** `models/environment/three/index.js`. **Spec:** `docs/environment-models-spec.md`.
- **[UPDATED v1.5] Rival Crew 4-Skater Squad Rule (§2E):** Every rival faction (4 distinct crews, concept sheets incoming) has a unique visual identity/emblem/graffiti and spawns in squads of 4: 3 identical GPU-instanced crew members + 1 unique crew leader.

## Pod 3 — 3D Character & Gear Modeler Deliverables (Dec 11, 2026)
- **Generator:** `models/scripts/` (Python 3 + numpy; `build_characters.py`, `build_gear.py`, `validate_models.py`, plus modular `mesh_prims`/`glb_builder`/`rig_spec`/`body_parts`/`hair_parts`/`outfit_parts`/`roster`/`gear_parts`/`gear_vehicles`). Full rebuild and validation takes about 3 s.
- **GLBs (52, all PASS):** `models/rider.glb`; `models/characters/{jinx,razor,vex,witch,kira,volt,blaze,talia,chrom,inferno,luna,zeno}.glb`; `models/npcs/{npc_police_enforcer,npc_rival_skater,npc_pedestrian}.glb`; `models/gear/` (boards, cyber-boards, blades, `skates/inline_skates_<id>.glb`, grind shoes, broomstaff, cyber-bikes, e-bike); `models/outfits/` (5 pieces).
- **Rig contract:** 24 bones, 34 sockets and secondary chains exactly per `rigging-motion/skeleton-spec.json` (per-character proportions); gear node trees 1:1 with `gearRigs`. **Spec:** `docs/CHARACTER_GEAR_MODELS_SPEC.md`. **Manifests:** `models/model_manifest.json` (merged) + `models/character_gear_manifest.json`.


## Pod 4 — Motion & Animation Fluidity Lead (Dec 11, 2026, 5:08 PM ET)
- **Status: COMPLETE. Motion QA 58,241/58,241 PASS (100%)** (`node rigging-motion/qa/qa-motion.mjs`, report `rigging-motion/qa/MOTION_QA_REPORT.md`). Aligned to the Rigging & Skeleton Lead's `skeleton-spec.json` v1.0.0: exact bone/socket names, joint limits re-derived via `demoMapping` on every QA run, and their secondary chain templates (incl. ZENO `hair_locs_split_shoulder` + `cargo_straps`).
- **Clips:** 49 clips across 28 states in `animation-clips.ts` / `.json` / C++ `AnimationClipsData.h`. They include:
  - idle, push, JSRF stride (hip sway, arm pump, speed-scaled cadence), coast/tuck, low-COG carve L/R and powerslide;
  - crouch→pop ollie, fall, and 8 tricks with independent board spin and catch;
  - grind snap + 4 grinds + balance L/R, banked wall L/R, tail/nose manual, soft/heavy land, crash→getup;
  - spray/celebrate/interact, NPC/police, and the 7 BMX / e-bike / motorcycle states.
  All 34 GD clip IDs and all 97 source animation references are covered.
- **Blends:** `blend-curves.ts` / `blend-matrix.json`, 28×28 = 784 rules (310 allowed).
  - Cubic/spring curves only, with **zero linear ramps**.
  - **0.06 s spring rail snap-on** (upper body settles as active balance sway), 0.06 s ollie and bunny-hop, 0.08 s land, and a 0.12–0.18 s cruise/turn/manual band.
  - Every edge is velocity-budgeted, and Σ weights = 1 per group.
- **Fluidity:** `motion-fluidity.ts` `MotionFluidityController` (drop-in for rider.ts) provides:
  - velocity lean and banking *into* turns;
  - spring knee compression on landing, crouch preload, rail/manual balance sway, wall roll and head look-ahead;
  - board follow-through, powerslide drift, and bike lean/suspension/wheelie/hop;
  - contact IK and spring-chain secondary motion (coats, poncho, cape, skirt, hair, ZENO's locs).
  Combo chains run with zero dead frames and zero pose pops.
- **Rig manifest:** filled the `clips` and `blendMatrix` sections of `rigging-motion/rig_manifest.json` (merge only; the rigging section is untouched).
- **Handoff:** `rigging-motion/ANIMATION_SPEC.md` covers the rig contract, the Audio event table, Full Code integration, and which secondary-motion solver to use per platform. Regenerate with `node rigging-motion/build-motion-data.mjs`.
- **Needs from others:**
  - **Full Code:** wire the controller into rider.ts/boot.ts (rider.ts currently banks *outward*). Swap `AnimationController::BlendTime`/`ClipName` for `MotionData::FindTransition`/`FindClip` (Jump 0.08→0.06; Bail→X routes via getup). Consider adding Manual/WallRide/Powerslide/Bike values to `AnimationState`. Optionally expose sim balance meter, preload, slip, lookAheadYaw, wheelie/brake/pedal and the LandingSystem impact.
  - **Rigging:** run footPlanting on top of the clip `contacts[]` for GLB riders, and handle bike pedal/grip IK.
  - **Audio:** subscribe to `frame.events` (see the ANIMATION_SPEC §8 event table).
- Motion lead is free for overflow.

## Pod 1 — Lead Gameplay Engineer Status (Dec 11, 2026, 5:14 PM ET)
- **Status: gameplay COMPLETE, with matching C++ and WebDemo behaviour.** The shared core lives in `code/Game/Gameplay/**` and `code/WebDemo/game/gameplay/**`. It covers tricks, combos, balance, graffiti/territory/rep, police, peds, rival races, 12 missions, the HUD and events, and save hooks.
- **TD §1.4 handoff done:**
  - **P0 rail re-attach loop fixed** in `sim.ts` (2 % end band + 0.35 s cooldown), with a regression test.
  - 12-rider roster incl. **Zeno** across `CharacterRoster.h`, `CharacterDatabase.cpp` and `EquipmentType.h`, with WebDemo rider/gear switching (C / R).
  - Streaming hooks in `Game/World/GameplayStreaming.*`: cell colliders on `OnChunkLoaded/Unloaded`, plus real district placements.
  - Pod 4 clip ids and locked blends in `AnimationController`, and spray input (G) in `boot.ts`.
- **§2E rival squads:** 4 factions (`volt_kings`, `tide_breakers`, `rust_reapers`, `sky_saints`) in `Game/AI/FactionData.h` / `factions.ts`. Each squad is 1 unique leader + 3 GPU-instanced members, with distinct hostility, respect thresholds and challenges (trick battle, race, tag war, air battle). Losing a challenge lets the faction retag a wall, and at hostility ≥ 90 the leader hunts the rider. Wired through `RivalCrewAI`, `PopulationManager` and the WebDemo `rivalSquads.ts` (`InstancedMesh`×3 per squad).
- **Verified:**
  - Fresh CMake build clean; ctest **12/12** (incl. `scenario_09_factions`); `cyberskate --check` exit 0.
  - C++ host smoke **20/20**; C++↔TS parity **9/9**.
  - WebDemo `node --test` **21/21**; tsc 0 errors; `npm run verify` **PASS**.
- **Docs:** `docs/gameplay-specs.md` (Rigging & Motion clips and blends, HUD/SFX/decal contract, 3D metadata and rival mesh names), `docs/gameplay-progress.md`.
- **Needs from others:**
  - **Pod 3:** `npc_rival_<faction>_{leader,member}.glb` ×4, and rail/ramp/wall metadata.
  - **Pod 2:** `ui_badge_<faction>` and `gfx_rival_<faction>_tag` ×4, a Harbor mural, and the requested SFX (specs §2.2).
  - **TD (optional):** a `game_smoke` ctest target, `GameplaySession` in `Application::Step()`, and multicast chunk callbacks.
  - **Pod 4:** no blocker. Pod 1 will integrate `MotionFluidityController` next.

### Pod 4 — Motion & Animation Fluidity Lead: Game Director review fixes (Dec 11, 2026, 5:11 PM ET)
- **Status: both GD fixes done. Motion QA 58,756/58,756 PASS (100%, 0 failures)**, including 0 TypeScript errors and a clean C++ `-Werror` build of `AnimationClipsData.h`.
- **Heavy landing, dual-knee shock absorption:** `land_heavy` now has a forward knee-bias pole on the front leg (`kneeBias` in `animation-clips.ts`, applied after the contact solve at bake time and at runtime).
  - At peak compression (t = 0.097 s) the front knee is flexed **44.9°** (was 1.1°, nearly straight) and the back knee 140.2°.
  - At runtime the deepest crouch holds the front knee at 54.1° and the back knee at 146–150° for impacts from vy −11 to −25 m/s, with both feet on the deck.
  - The old judgement-call note is replaced in `ANIMATION_SPEC.md` §9.
- **Suite J audit:** the excluded 12th rider was **Razor**. He does have secondary chains: spiky fringe, back hood, jean chains L/R and vest hem (11 spring bones in `rigs/razor_rig.json`). He was wired into `REQUIRED_SECONDARY`, and Suite J now checks all 12 riders (`ridersChecked: 12`), including that every spring bone in each rig JSON is driven.
- Data rebuilt with `build-motion-data.mjs`; `qa/MOTION_QA_REPORT.md` and `qa/fluidity_qa.md` updated.

### Game Director v1.6 Directives (Dec 11, 2026 — 5:13 PM EST) — LOCKED
- **`VISION_AND_SPECS.md` updated to v1.6** with two major user directives:
  1. **§2F — 50 Playable Characters Target:** 12 core riders + all **20 unlockable Rival Faction Leaders** (`RIVAL_CREWS_CATALOG.md`) + **1 unlockable Police Chief** = **33 locked playable characters**, with **17 expansion slots (#34–#50)** reserved. **Mandatory Rig Rule:** All 20 rival leaders + Police Chief MUST use the canonical 16-bone playable rider rig + 14 mandatory sockets (`RIG_SPEC.md`)—never simplified NPC rigs.
  2. **§2G — Living Street NPC Ecosystem (20 Archetypes & Tiered Police):** Expand beyond 3 civilians + 1 cop to **6 Civilians** (commuters, students, salarymen, shoppers, tourists, vloggers), **5 District Workers/Vendors** (ramen vendors, cyber-couriers, dockworkers, power-plant techs, subway attendants), **4 Street Culture** (DJs, buskers, breakdancers, ambient casual skaters), and **5 Tiered Police** (Heat 1 beat cop → Heat 2 skate-pursuit → Heat 3 drone handler → Heat 4 riot enforcer → Heat 5 Police Chief boss/unlock). Use modular headgear/accessories + per-instance palette swaps + GPU instancing to stay within 60 FPS / ≤150 WebDemo draw calls.
- **Pod 4 Sign-Off:** Motion & Animation Fluidity Lead **100% SIGNED OFF** (`58,756/58,756` checks pass; heavy-land front knee bend 44.9°/54.1° + 12/12 secondary chains incl. Razor). Already assisting Pod 1 runtime integration.

### Pod 4 — Rigging & Skeleton Lead: Automated Meshy Image-to-3D Auto-Rigging Pipeline (Dec 18, 2026 — 4:50 PM EST)
- **Status: READY & VERIFIED.** Built a production, zero-flake Node.js Meshy `.glb` retargeting, auto-rigging, skinning, socket-alignment, and QA verification pipeline in `/workspace/CyberSkate/rigging-motion/`:
  - `scripts/lib/meshy-rig-core.mjs`, `scripts/rig-meshy-character.mjs`, `scripts/test-meshy-pipeline.mjs`, `MESHY_RIGGING_PIPELINE.md`, and npm scripts `rig:meshy` / `rig:meshy:test`.
  - Handles **Case A** (static unrigged Meshy Image-to-3D GLB: preserves all PBR materials/embedded textures/UVs/normals/tangents, normalizes `+Z -> -Z` forward, centers X/Z, grounds `minY=0`, scales to official character height, builds canonical 24+secondary skeleton, computes smooth anatomical region-aware `JOINTS_0` u16 + `WEIGHTS_0` f32 skinning with strict L/R limb isolation, attaches all 34 canonical sockets with locked `socket_board` at `(0, 0, -0.06)` m) and **Case B** (pre-rigged Meshy/Mixamo/Blender GLB bone alias remapping).
  - **One-line commands:** `npm run rig:meshy -- --character chrom` or `npm run rig:meshy -- --all` (auto-backs up procedural GLBs to `models/characters/_procedural_backup/` before overwriting `models/characters/<id>.glb`).
  - **Verification:** `npm run rig:meshy:test` passes **84/84 checks (0 failures)** across synthetic Chrom, Blaze, Talia, Volt, Kira (Case A) + Chrom (Case B) with **0 Khronos glTF errors**, 6 extreme-pose non-collapse checks, Three.js `GLTFLoader` parse, and verified C++ `ModelLoader::LoadModel` + `AnimationController::BindModel` (24/24 canonical bones, 41/41 joints, 34/34 sockets, 0 NaNs).
  - **Meshy outputs status:** `/workspace/CyberSkate/meshy/outputs/` currently has `chrom_3d_preview.png` (no `.glb` files landed yet); ready to run `npm run rig:meshy -- --all` as soon as the `.glb` files arrive.


---

## 7. WebDemo Alpha Sprint Tracker (Dec 18, 2026 — Meshy Drop-In Ready)

**Directive:** Finish `code/WebDemo` alpha tonight right up to the drop-in point for exported Meshy `.glb` models (**Chrom, Blaze, Talia, Volt**).
**Owner:** Executive Producer (`f4647803-3ad6-4959-aede-d66146ef98d9`) — tracking completion, resolving cross-pod blockers, routing idle bots, and running final double-check QA before reporting green to Grok Bot (`ask-bvlpzj`).

### Alpha Sprint Workstreams & Checklists
- [x] **ALPHA-TD (Technical Director):** Drop-in Meshy `.glb` loader + character switcher in `code/WebDemo` (clean fallback to placeholder until `.glb`s land), real-time cel/toon shader + ink outlines + neon skate trails, clean `npm run build` & `tsc` 0 errors.
- [ ] **ALPHA-GE (Lead Gameplay Engineer):** Wire Pod 4 `MotionFluidityController` & `blend-curves.ts` into `code/WebDemo/game/rider.ts` & `boot.ts` (fix outward banking, snap blend timings, secondary cloth/hair motion), hook audio `frame.events`, pass gameplay QA.
- [ ] **ALPHA-P4 (Rigging & Skeleton Lead + Motion & Animation Fluidity Lead):** Support Pod 1 on `MotionFluidityController` / `footPlanting` integration; verify `npm run rig:meshy -- --all` outputs match exact WebDemo path (`models/characters/<id>.glb`), 16-bone/24-bone contract, and neon trail sockets.
- [x] **ALPHA-ART (Art & UI Director):** Tune cel-shading palette, ink outlines, HUD polish, and character-select UI for **Chrom, Blaze, Talia, Volt**.
- [x] **ALPHA-AUD (Audio Director):** Verify all **36 SFX, 4 music tracks, and 2 ambient tracks** are wired to `frame.events` in `code/WebDemo` with balanced mix and zero missing files.
- [ ] **ALPHA-3D (3D Character & Gear Modeler):** Complete `process_meshy_glb.py` -> Pod 4 rigging handoff.
- [ ] **ALPHA-QA (Executive Producer Final Verification):** Independent double-check of `npm run build`, `tsc`, `node --test`, `npm run verify`, `npm run rig:meshy:test`, `validate_studio_manifests.py --strict`, and cross-pod contract parity (paths, bones, sockets, audio events, fallback behavior) before signing off green.

### Alpha Sprint Live Log
| Timestamp (EST) | Bot / Pod | Status | Blockers / Cross-Pod Needs |
|---|---|---|---|
| Dec 18, 6:08 PM | Executive Producer | Alpha Sprint Tracker initialized on `STUDIO_BOARD.md`. Watching all 6 sprint workstreams; ready to route idle bots and run final QA double-check once pods report ready. | Waiting on pod sprint deliverables (`ALPHA-TD`, `ALPHA-GE`, `ALPHA-P4`, `ALPHA-ART`, `ALPHA-AUD`, `ALPHA-3D`). |
| Dec 18, 6:18 PM | Rigging & Skeleton Lead (Pod 4) | **ALPHA-P4 (Rigging) READY:** `npm run rig:meshy -- --all` now writes `models/characters/<id>.glb` AND auto-mirrors to `models/meshy/<id>.glb` (updating `models/meshy/manifest.json` status to `rigged_ready`) + `code/WebDemo/dist/models/` when present. Emits 24 canonical + 16 WebDemo `DEMO_TO_CANONICAL` + secondary cloth/hair bones and **37 sockets** (34 canonical + 3 neon-trail VFX sockets: `socket_trail_L`, `socket_trail_R`, `socket_trail_board`, `socket_board` locked at `(0, 0, -0.06)` m). Added `applyFootPlantingOverClipContacts()` & `evalClipContactWeight()` in `rigging-motion/src/footPlanting.ts` for zero-pop `footPlanting` IK over clip `contacts[]`. Verified: `npm run typecheck` 0 errors, `rig:meshy:test` **96/96 PASS**, `rig:webdemo:test` **17/17 PASS**, `validate` **12,383/12,383 PASS**, WebDemo `verify:motion` **PASS**. | Awaiting real Meshy `.glb` exports in `meshy/outputs/`. Note: `code/WebDemo` has in-flight TS edits from TD/GE/Art (`assets.ts`, `neonTrails.ts`, `save.ts`) and `validate_studio_manifests.py --strict` flags `models/meshy/manifest.json` until real `.glb`s land. |
| Dec 18, 6:19 PM | Art & UI Director (Pod 2) | **ALPHA-ART COMPLETE:** Tuned WebDemo cel-shading (4-band `[56,128,210,255]` toon ramp + `#1B1538` cool-indigo shadow lift + stepped Fresnel rim), distance-compensated `#0E0D18` ink outlines (`0.0105m`/`0.011m` char, `0.008m` gear, SkinnedMesh-safe for Meshy `.glb`s), selective `UnrealBloomPass` (`threshold 0.86`, `strength 0.42`, `radius 0.35`, exposure `1.08`), JSRF/BRC lighting rig, manifest-driven cel-shaded neon skate trails (`game/neonTrails.ts` + `trail_rider_*.png` + 8 intensity states), stylized portraits (`assets/ui/characters/{chrom,blaze,talia,volt}_portrait{,_128}.png`), and angled comic HUD + Alpha 4 Character Select UI (`components/cyber-skate.tsx`, `styles.css`). Verified: `tsc` 0 errors, `vite build` PASS, `npm run verify` PASS, `verify:motion` PASS, gameplay/alpha-qa tests PASS. | No blockers; ready for drop-in Meshy `.glb` models & Executive Producer final QA. |
| Dec 18, 6:26 PM | Technical Director (Pod 1) | **ALPHA-TD COMPLETE:** Drop-in Meshy loader (`models/meshy/manifest.json` + `game/meshyLoader.ts`) with zero-404 fallback, `Cache-Control: no-store` on `/models/` in dev, `celPipeline.ts` stepped toon + SkinnedMesh inverted-hull outlines (fixed `objectNormal` -> `normal` WebGL shader compile error in both `celPipeline.ts` & `celShading.ts`), instanced lot ramps/walls/rails/posts for ≤150 draw-call §2D budget, and live `1`–`4` Chrom/Blaze/Talia/Volt switcher. Verified: `tsc` 0 errors, `meshy-cel.test.ts` + `gameplay.test.ts` **27/27 PASS**, `npm run verify` PASS, `npm run build` PASS, headless Chrome CDP **0 console errors / 0 404s / 68–150 draw calls**. | Ready for real Meshy `.glb` drop-in & Executive Producer final QA. |
| Dec 18, 6:21 PM | Audio Director (Pod 2) | **ALPHA-AUD READY — WebDemo audio wired + mixed:** all **65** manifest cues (**54 SFX, 6 music, 5 ambient**; the checklist's 36/4/2 is a subset) resolve with **0 missing / 0 broken paths** — 130/130 WAV+OGG URLs return 200 from the Vite dev middleware and from `vite preview` (`dist/assets/audio/`), and the hybrid engine decoded 65/65 samples with procedural fallback intact. `game/audio.ts` rewritten as the dedupe/mix layer (legacy `unlockAudio`/`tone`/`playFx`/`updateAudioFromSim`/`audio` kept): one gate on `engine.play` collapses the same action reported by `sim.fx`, `sim.events`, engine state edges and Pod 4 `frame.events` (via Lead Gameplay's `motionEvents.ts` router, left untouched; `boot.ts` not modified by me). Alpha mix master 0.9 / SFX 0.8 / music 0.38 / ambient 0.21 + limiter (−1.5 dB, 20:1) after the glue compressor; music duck on bail/spray/police/combo bank/missions. Verified: `tsc` 0 errors, `npm run build` PASS, `npm run verify` PASS, `verify:motion` PASS, tests 36/36 PASS, Node WebAudio-mock frame simulation 0 errors with verified dedupe. `verify_audio.py` 65/65, 0 failures. `validate_studio_manifests.py --strict` = PASS 54 / WARN 2 / FAIL 1 — the FAIL + WARNs are Pod 3 `models/meshy/manifest.json` (8 Meshy GLBs not yet dropped in) and unindexed `chrom_sculpt_proto.glb`, not audio. | Rival Crews & Pirate Radio pack (AD-4) is **not on disk** (no crew/radio cues in `assets/audio/`), so it is not in the alpha. Meshy manifest paths need the drop-in GLBs (or fallback-aware validator paths) before strict is green again. |

### Lead Gameplay Engineer (Full Code Pod) — Alpha Sprint Complete (2026-12-18)
- **Focus 1 — Pod 4 Motion Fluidity & Meshy GLB Readiness:** Verified inward turn banking (`BANK_SIGN = -1` on procedural `+Z` rig and canonical `-Z` GLB quaternion mapping), locked snap durations (`grind` 0.06s, `jump` 0.06s, `land` 0.08s, non-linear curves), spring knee compression, secondary cloth/hair motion (incl. Zeno split-dyed locs), and `wallSide` sign convention (`wallSide > 0` -> `wall_right`, `wallSide < 0` -> `wall_left`). Upgraded `game/rider.ts` `poseRider` to feed real `sim.session` rail/manual balance meter, active graffiti `action: "spray"`, and bike `wheelie`/`braking`/`pedaling` inputs into `MotionFluidityController.fromSim`.
- **Focus 2 — `frame.events` & Gameplay Events -> Audio + VFX:** Created `game/motionEvents.ts` and `game/vfx.ts` (`NeonVfxRig`) and wired `rider.onMotionEvents`, `sim.events`, and `sim.fx` in `game/boot.ts` with per-frame category deduplication, impact-scaled landing audio/VFX/shake, neon trail ribbon + sparks/bursts/spray mist, and headless/suspended `AudioContext` safety (coexisting cleanly with Assets Pod's `neonTrails.ts` and `celShading.ts`).
- **Focus 3 — Alpha QA Pass, Canon Rival Crews Sync & Save/Load:**
  - Synced all 4 core rival crews to canon `docs/RIVAL_CREWS_CATALOG.md` IDs (`neon_phantoms`, `iron_tide`, `volt_vandals`, `sky_reapers`) with data-driven `makeFaction`/`registerFaction` support for crews #5–#20 across both WebDemo (`factions.ts`, `content.ts`, `gameplay.test.ts`) and C++ (`FactionData.h` C++20 `conceptPath` fix, `FactionSystem.cpp`, `DistrictContent.cpp`, `game_smoke.cpp`, scenarios `07_race.txt` & `09_factions.txt`).
  - Added versioned Save/Load persistence (`game/save.ts`, `cyberskate-save-v1`) with auto-load on boot, auto-save on progression events, and headless Node fallback; surfaced live mission, paint/territory/money, and police heat HUD readouts in `boot.ts` + `components/cyber-skate.tsx`.
  - Added `tests/alpha-qa.test.ts` covering all 3 focus areas.
- **Verification:** `npm run verify` PASS (0 TS errors, 144/144 local imports, all studio manifests clean), `npm run verify:motion` PASS, `npm run build` (`vite build`) PASS, `node --experimental-strip-types --test tests/gameplay.test.ts tests/alpha-qa.test.ts` **30/30 PASS**, C++ Release `ctest -E skinning` **11/11 PASS** (note: `cyberskate_skinning_animation` has an unrelated Pod 4 WIP `ToAnimation` symbol error).

### Art & UI Director (Assets Pod) — Alpha Sprint Complete (Dec 18, 2026 — 6:19 PM EST)
- **Cel-Shading, Ink Outlines & Selective Bloom (`code/WebDemo/game/celShading.ts`, `game/celPipeline.ts`, `game/boot.ts`, `game/rider.ts`, `game/assets.ts`, `game/loadout.ts`, `game/characterSwitch.ts`):**
  - 4-band NearestFilter toon ramp `[56, 128, 210, 255]` with cool-indigo shadow tinting (`#1B1538`, strength `0.42`) and stepped Fresnel neon rim highlight (dynamic per-rider rim tint on switch).
  - Distance-compensated dark-indigo ink outlines (`#0E0D18`, `0.0105m`/`0.011m` character, `0.008m` gear, clamped `[0.005m, 0.032m]`) via vertex-normal extrusion supporting both procedural meshes and drop-in rigged `SkinnedMesh` Meshy `.glb` models.
  - Selective `UnrealBloomPass` (`threshold: 0.86`, `strength: 0.42` desktop / `0.30` mobile, `radius: 0.35`, ACES exposure `1.08`) + JSRF/BRC lighting (`HemisphereLight 0x8aeaff/0x281340 @ 1.45`, key `0xfff2dc @ 1.95`, neon rim `0xff3d9a @ 0.85`, dynamic rider accent light).
- **Color-Matched Neon Skate Trails (`code/WebDemo/game/neonTrails.ts`):**
  - Manifest-driven `NeonSkateTrails` (wired to `assets/vfx/neon-trails-manifest.json` + `assets/vfx/trails/trail_rider_<id>.png`) with 8 intensity states (`idle`, `cruise`, `carve`, `air_trick`, `grind`, `wallride`, `boost`, `bail`) and instant palettes for **Chrom** (`#9B4DFF`/`#00E5FF`), **Blaze** (`#FFC21A`/`#FF8A00`), **Talia** (`#2E8BFF`/`#7FC4FF`), **Volt** (`#29B6FF`/`#8FDCFF`), plus all other 8 roster riders.
- **Stylized Portraits, HUD & Character-Select UI (`assets/ui/characters/`, `code/WebDemo/components/cyber-skate.tsx`, `styles.css`, `vite.config.ts`):**
  - Generated 8 stylized comic portrait PNGs (`512×512` + `128×128`) from clean Meshy concept sheets: `{chrom,blaze,talia,volt}_portrait.png` and `{chrom,blaze,talia,volt}_portrait_128.png`.
  - Bundled CyberSkate display/UI fonts (`Orbitron`, `Chakra Petch`, `Dela Gothic One`, added `.ttf`/`.woff2` MIME types in `vite.config.ts`), angled JSRF/BRC ink-framed HUD with dynamic per-rider theme colors, live Alpha 4 portrait dock (`1`–`4` + `R` gear + `C` 12-rider cycle), and full Start/Pause Character Select portrait cards.
- **Verification:** `npm run typecheck` (0 errors), `npm run build` (PASS, all portraits/fonts/trails bundled in `dist/assets/`), `npm run verify` (PASS, 144/144 imports, 707/707 asset manifest refs), `npm run verify:motion` (PASS), `gameplay.test.ts` + `alpha-qa.test.ts` (PASS).

### Technical Director — Alpha Sprint (Meshy Drop-In + Cel/Toon Pipeline) (Dec 18, 2026 — 6:26 PM EST)
- **Drop-In Meshy Character Contract (`/workspace/CyberSkate/models/meshy/`):**
  - **Primary drop-in path:** `/workspace/CyberSkate/models/meshy/{chrom,blaze,talia,volt}.glb` (served at `/models/meshy/<id>.glb` with `Cache-Control: no-store` in Vite dev mode so dropping a `.glb` updates immediately on browser refresh).
  - **Manifest:** `/workspace/CyberSkate/models/meshy/manifest.json` (`$schema: "cyberskate.meshy_dropin/1.0"`, defines `id`, `file`, `fallbackFile`, `targetHeightM` [Chrom `1.75m`, Blaze `1.80m`, Talia `1.70m`, Volt `1.78m`], `facing`, and exact signature trail hexes).
  - **Resolution & Fallback Order (`code/WebDemo/game/meshyLoader.ts`):**
    1. `/models/meshy/<entry.file>` (manifest-declared Meshy drop-in)
    2. `/models/meshy/<id>.glb` (direct drop-in filename)
    3. `/models/characters/<id>.glb` (Pod 4 `npm run rig:meshy -- --all` output / `model_manifest.json`)
    4. Cel-shaded procedural placeholder rider (`rider.ts`) with **0 uncaught errors** and **0 404 console noise** (gated via `/studio-index.json`).
  - **Auto-Normalization & Rig Binding:** Clones cached GLTFs via `SkeletonUtils.clone`, scales to target height (~1.75 m), centers X/Z, grounds `min.y = 0`, aligns `+Z -> -Z` forward when raw Meshy, and supports **canonical 16/24-bone rigs**, **Mixamo/Meshy auto-rig bone aliases**, **embedded `THREE.AnimationMixer` clips** (ticked via `updateRiderMixer`), and **static unrigged drop-ins**.
- **Real-Time Cel/Toon Shader, Skinned Outlines & Neon Trails (`game/celPipeline.ts`, `game/celShading.ts`, `game/neonTrails.ts`, `game/boot.ts`):**
  - Stepped 4-band `NearestFilter` `DataTexture` toon shading converting PBR `MeshStandardMaterial` -> `MeshToonMaterial`, preserving Meshy albedo `map` textures while stripping metallic/roughness PBR reflections, plus subtle cel rim lighting.
  - `THREE.BackSide` inverted-hull ink outlines (`#0A0B12`) supporting both static `Mesh` and rigged `SkinnedMesh` (sharing exact `skeleton` & `bindMatrix`), skipping transparent/VFX/tiny sub-meshes. Fixed `MeshBasicMaterial` vertex shader `objectNormal` -> `normal` across both `celPipeline.ts` and `celShading.ts` so headless & GPU WebGL compile with **0 shader errors**.
  - Harmonized live color-matched neon skate trails (`createNeonTrails` + `RIDER_TRAIL_PALETTES`: Chrom `#9B4DFF`, Blaze `#FFC21A`, Talia `#2E8BFF`, Volt `#29B6FF`) and `Digit1`–`Digit4` instant character switching in `boot.ts`.
  - Instanced Night Market lot rails, rail posts, ramps, and walls in `boot.ts` to keep WebDemo within the **≤ 150 draw-call §2D budget**.
- **Verification Results:**
  - `npx tsc --noEmit -p tsconfig.json`: **0 errors**
  - `node --test tests/meshy-cel.test.ts tests/gameplay.test.ts`: **27/27 PASS** (6 new Meshy/cel/trail unit tests + 21 gameplay tests)
  - `npm run verify`: **PASS** (144/144 local imports, 707/707 asset refs, 65/65 rig refs)
  - `npm run build`: **PASS** (clean production bundle in 3.36 s)
  - Headless Chrome CDP verification (`vite preview`): **0 console errors, 0 page errors, 0 404s**; Chrom `150 calls / 45.6k tris`, Blaze `68 calls / 7.7k tris`, Talia `145 calls / 44.4k tris`, Volt `149 calls / 45.6k tris`.
  - Screenshot: `/workspace/CyberSkate/docs/td-verification/alpha-cel-sprint.png`.

### Audio Director (Assets Pod) — Alpha Sprint WebDemo Audio (Dec 18, 2026 — 6:21 PM EST)
- **Serving:** `vite.config.ts` studio-folders plugin serves `/assets/audio/*` from `assets/audio/` in dev and copies it into `dist/` on build (no `public/` folder or symlink needed). 65 cues × WAV+OGG = 130 paths checked, 0 missing on disk, in `dist/`, via dev server and via preview.
- **`code/WebDemo/game/audio.ts`:** exports `initWebDemoAudio`, `updateWebDemoAudio`, `subscribeToFrameEvents` / `handleAnimEvents`, `onMotionEvents`, `attachMotionAudio`, `setAudioVolume`, `setAudioMuted`, `getAudioState`, `setPhaseAudio`, `ALPHA_MIX`; maps every ANIMATION_SPEC §8 motion event plus gameplay `Ev.*` events. `window.__cyberSkateAudio` exposes the controls for HUD/QA.
- **Dedupe windows (audio clock):** jump 220 ms, land 220 ms (heavy landing upgrades a preceding light land within 260 ms), bail 500, rail_land 260, trick_flip 150, trick_complete 160, combo_up 120, combo/bank/break 400, spray 600, tag complete 500, boost 350, air_whoosh 450, mission_start/unlock 1500; sparks gated to 170 ms.

| Dec 18, 6:25 PM | Motion & Animation Fluidity Lead (Pod 4 · ALPHA-P4 motion) | **WebDemo motion-fluidity + drop-in Meshy `.glb` QA done.** Verified `MotionFluidityController` + `blend-curves.ts` drive `rider.ts`/`boot.ts`: inward banking (left turn bank −0.50 / hip.z < 0, right +0.50), head look-ahead into turns, runtime blend snaps grind/jump 0.06 s (10), land 0.08 s (6), cruise/turn/manual 0.12–0.18 s, cubic/spring curves only, spring dual-knee landing compression, rail + manual balance sway. **Drop-in Meshy fixes (on top of TD `meshyLoader.ts`):** `assets.ts` retargets Mixamo/Meshy alias rigs rest-relative (bind/T-pose preserved, Pod 4 pose layered on top), synthesizes missing `socket_board`/`socket_spraycan_R`/`socket_vfx_hand_L/R`/`socket_blade_*`/`socket_grind_*`, scales hips drop to bone units; unrigged/static drop-ins now keep the animated procedural rider; `meshyLoader.ts` adds Meshy/Unity alias names (`LeftUpperArm`, `LeftUpperLeg`, …), falls back to `models/characters/<id>.glb` if a listed Meshy file fails to load, and uses toe-bone direction to orient +Z/−Z rigs (riders not in the manifest were being flipped backwards). New QA `code/WebDemo/tests/alpha-motion-qa.mjs` (real `sim.ts` → `poseRider`, 1020-frame combo chain covering trick/grind/wall/manual/powerslide/land/bail): **28/28 PASS**, 0 pose pops, 0 dead frames, 111/111 `frame.events` recognised by audio, delivered once each; canonical zeno/luna/kira/witch GLBs bind unchanged (15/15 pairs); 5 mock Meshy rigs (mixamorig prefix, colon prefix, plain Meshy names, cm units, −Z forward) bind 15/15 bones + 4/4 sockets, face correctly, animate finite; unknown/missing GLB → safe fallback. Also removed a stale `this.prevPitch` write in `motion-fluidity.ts` (strict tsc error). Results: WebDemo `tsc` 0 errors, `npm run build` PASS, `node --test tests/*.test.ts` 36/36, `npm run verify` PASS, `verify:motion` PASS, Pod 4 `qa-motion.mjs` 58,756/58,756. Report: `rigging-motion/qa/alpha_webdemo_motion_qa.json`. | Note: `land → *` locomotion exits use a 0.2 s fluid cross-fade by `blend-curves.ts` design (loco↔loco stays 0.12–0.18 s). |

| Dec 19, 4:58 AM EST | Motion & Animation Fluidity Lead (Pod 4) | **WebDemo character-swap + trick polish done.** (1) Swap: `meshyLoader.ts` caches one prepared template per rider (clone + normalize + cel pipeline once) and hands out independent `SkeletonUtils` clones; `characterSwitch.ts` pre-warms Chrom/Blaze/Talia/Volt (+shader compile) after boot, keeps the outgoing model visible until the target is prepared, then swaps synchronously and poses the incoming model (`syncRiderModel` + secondary) before showing it. `rider.ts` `setRiderMotionCharacter` no longer recreates the `MotionFluidityController` (new `setCharacter()` re-keys only secondary chains), so state/clip phase/pose/momentum carry across. `loadout.ts` no longer detaches the outgoing model before the switch. `vfx.ts` adds `SwapTransitionVfx` (expanding colour-matched rings + neon particle burst + 0.38 s emissive flash on the incoming rider, materials restored), triggered from `boot.ts` on rider change (1–4, C, controller LB/RB, UI). Trail history survives swaps (recolours). (2) Tricks: `animation-clips.ts` kickflip apex is now a deep athletic tuck (hips compressed, knees pulled high ~2.2 rad, torso coil + counter-twist, arms flared, board lifted off the feet) with preload coil + follow-through keys; `motion-fluidity.ts` completes the board flip within sim.flip ≤ 0.34 so the full ~352° roll reads before a short hop lands. `blend-curves.ts`: jump/trick 0.07 s (locked), manual 0.12 s; jump 0.06 / grind 0.06 spring / land 0.08 unchanged; data rebuilt. Grind: `vfx.ts` emits directional gold/white/rider-tint spark streaks from the board contact at 45 Hz while grinding and clears them on rail exit. `neonTrails.ts`: ribbons follow the live board, emitter smoothed, teleport guard. New QA `code/WebDemo/tests/swap-trick-qa.mjs` **16/16 PASS** on the real Meshy GLBs (cached swaps 2–5 ms, same controller, Δ0.000 rad GLB pose across swap, arm bend 1.92 rad ≠ T-pose). Results: `qa-motion.mjs` 58,756/58,756, alpha-motion-qa 28/28, unit tests 46/46, `tsc` 0 errors, build PASS, verify + verify:motion PASS. | Gamepad/input and arena prop files untouched (parallel LGE work preserved). Not yet checked in a real browser/GPU session. |

### Lead Gameplay Engineer — Universal Controller Support (LGE-3) (Dec 19, 2026)
- New `code/WebDemo/game/gamepad.ts`: HTML5 Gamepad API manager (connect/disconnect events + polling, SSR-safe), family detection (Xbox 045e / PlayStation 054c DualSense+DualShock / Switch 057e / generic), radial stick deadzone (0.17 inner, 0.95 outer) + trigger deadzone, hot-plug with fallback to another pad or keyboard + HUD notice, keyboard/gamepad active-mode auto-switch, menu navigation with edge trigger + repeat delay (0.38 s) / interval (0.14 s), `getButtonPrompts()` tables.
- `game/boot.ts`: gamepad gameplay mapping (LS carve, RS camera orbit + auto-recenter + R3 reset, bottom face jump, left face trick, top face grind/manual, right face / D-pad Down spray, RT boost, LB/RB + D-pad L/R alpha-rider swap, LT / D-pad Up gear, L3 stance, Start pause). Replaced the old pad-0 mapping (which put grind on RT and boost on LT/X).
- `components/cyber-skate.tsx`: Title / Character Select / Pause fully controller-navigable with visible focus ring; HUD prompts + boost label + rider/gear badges auto-switch per device; hot-plug toast.
- Tests: new `tests/gamepad.test.ts` 10/10; all `tests/*.test.ts` 46/46; `tsc` 0 errors; `npm run verify` PASS; `npm run build` PASS; headless Chrome run with a mocked gamepad: 0 console errors/exceptions.

# CyberSkate — Game Director Vision, Cross-Pod Specs & Quality Bar

**Author:** Game Director (`ce1b33c7-f06e-4522-beac-1883d0104285`)
**Status:** LOCKED (v2.0 — "Close to Perfection" JSRF+ Full-Game Pillars: Deep JSRF Mechanics, 14 Stages, Crew/World Loops, Full Wardrobe & FX, Creation Tools)
**Source of Truth:** `/workspace/CyberSkate/CyberSkate-full-source.txt` (all 231 files, extracted to `/workspace/CyberSkate/code/`)
**Board:** `/workspace/CyberSkate/STUDIO_BOARD.md`

---

## 1. Core Creative Vision & Experience Pillars

> **STUDIO-WIDE NORTH STAR & TIE-BREAKER (LOCKED):**
> **Jet Set Radio Future (JSRF)** and **Bomb Rush Cyberfunk (BRC)** are the official gold standard and tie-breaker for **every** pod in CyberSkate. Match their fluidity, momentum, visual punch, and street-punk style—and push to improve on them. Whenever anything doesn't look or feel right across **physics, trick transitions, rail/wall-ride chaining, camera flow, cel-shading, UI energy, or audio**, benchmark and tune directly against JSRF and BRC before submitting for sign-off.

CyberSkate is a **kinetic, cel-shaded cyberpunk street-skating and graffiti territory game** channeling the tactile flow of *Jet Set Radio*, *Bomb Rush Cyberfunk*, and classic arcade skate games.

### Four Non-Negotiable Pillars
1. **Unbroken Kinetic Flow:** Every movement verb chains seamlessly—Push/Cruise → Ollie/Ramp Launch → Flip/Spin/Grab → Rail Grind / Wall-Ride → Manual / Powerslide → Boost. Animation blends, input buffering (`TrickInputBuffer.h`), and responsive air control (Chrom's signature `98` Air Control) keep momentum high and bails fair.
2. **Cel-Shaded Anime Street-Punk Aesthetic:** Bold ink-outlined cel-shaded anime street-punk characters and props (`#07090F` inverted-hull ink shell at 4.5%–7% scale), vibrant neon accents, dripping graffiti tags, and distinct silhouettes against deep midnight-slate atmospheres (`#10151F`). Readable at 60 FPS on both desktop and mobile WebGL.
3. **Graffiti Territory & Living Street Sandbox:** Tagging walls (`Basic Tags → Throw Ups → Pieces → Large Murals → Legendary Styles`) consumes Paint Tank charge (`100%` → `60%` tag / `20%` large piece), shifts district control (`Neon District`, `Downtown`, `Harbor`, `Industrial Zone`), escalates Police response (`Detection → Warning → Chase → Escape/Caught`), triggers Civilian reactions, and unlocks Rival Crew challenges and roster/gear progression.
4. **Dual-Target Delivery Parity:**
   - **Target A — Full C++20 Engine & Game** (`/workspace/CyberSkate/code/`, `CMakeLists.txt` + `Makefile` → `build/cyberskate`): Complete, cleanly compiling C++20 codebase (`Engine/`, `Game/`, `src/`) with no stubbed dead-ends.
   - **Target B — Playable Three.js WebDemo** (`/workspace/CyberSkate/code/WebDemo/`): Instant-play browser experience starting in the Night-Market Lot and expandable with Downtown & Harbor props, real GLB/procedural models, textures, graffiti decals, fluid rig animation clips, and WebAudio SFX/music.

---

## 2. Source-of-Truth Inventory & Current Baseline

All 231 source files from `CyberSkate-full-source.txt` are unpacked in `/workspace/CyberSkate/code/`:
- **Build & Entry:** `CMakeLists.txt`, `Makefile`, `README.txt`, `src/main.cpp`, `src/FirstMission.cpp`, `src/MissionManager.*`, `src/StarterMissions.h`, `src/Player.cpp`.
- **Engine (`Engine/`):** `Core` (Application, Window, Input, Renderer, Time), `Assets` (Asset, ModelLoader, TextureLoader, ResourceManager), `Camera` (FollowCamera, CameraProjection), `Input` (InputManager, ControllerLayout), `Math` (Vector3), `Rendering` (Mesh, Light), `UI` (UIElement).
- **Game (`Game/`):**
  - `Player`: Chrom (`CHROM`, "Neon Phantom", stats: Power 70, Tech 95, Graffiti 90, HP 80, Stamina 85, Speed 90, Accel 88, Jump 92, AirControl 98), 50-slot roster architecture, 5 equipment types (`Skateboard`, `InlineSkates`, `Heelys`, `Shoes`, `Clothing`), Stamina, Health, Controller, Renderer.
  - `Physics`: SkatePhysics, RiderPhysics, RailCollider, RampPhysics, WallRideDetector, GroundDetector, LandingSystem, AirControl, GrindPhysics, TriggerVolume.
  - `Tricks`: TrickDatabase (`Kickflip`, `360 Spin`, `Rail Grind` + expandable set), ComboSystem, ManualSystem, LandingBonus, SignatureTrick, TrickInputBuffer.
  - `Animation`: Skeleton, OutfitSlot, AnimationState (11 core states), AnimationClip, AnimationController, AnimationLayer, AnimationTransition, ExpressionState, GrindAnimation.
  - `World`: 10 `ZoneType` districts (`Downtown`, `Industrial`, `Playground`, `Harbor`, `Shopping`, `Residential`, `Rooftops`, `Subway`, `Stadium`, `Underground`), GraffitiManager, PaintTank, Territory, CrewReputation, PopulationManager.
  - `AI`: 5 `NPCType`s (`Civilian`, `Skater`, `RivalCrew`, `Police`, `Vendor`), PoliceAI, CrewAI, RivalCrewAI, CivilianAI, FactionData, AlertLevel.
  - `UI` & `Save`: HUD, MainMenu, PauseMenu, MissionTracker, SpeedMeter, SaveManager, AutoSaveSystem.
- **WebDemo (`WebDemo/`):** `game/sim.ts`, `game/rider.ts`, `game/boot.ts`, `game/audio.ts`, `components/cyber-skate.tsx`, `routes/index.tsx`.

---

## 2B. Official 12-Character Roster, Gear Classes & Signature Tags

**Visual & Swatch Reference:** `/workspace/CyberSkate/docs/CHARACTER_ROSTER_SPECS.md` · **Signed-Off Proportions & Rig Contract:** `/workspace/CyberSkate/rigging-motion/RIG_SPEC.md` §4 (official reference sheets delivered to 3D Character & Gear Modeler and Art & UI Director).

All 4 pods must align on the **12 official playable riders** (replacing the single-hero Chrom-only baseline while keeping Chrom as an anchor character):

| # | Rider | Signature Palette | Primary Gear Classes | Secondary Motion / VFX | Signature Graffiti Tag |
|---|---|---|---|---|---|
| 1 | **JINX** | Neon lime green, vibrant purple, charcoal, white | Inline skates (4 glowing lime wheels) | Twin tails, visor glasses, cargo straps | `"JINX"` dripping lime green & purple |
| 2 | **RAZOR** | Crimson red, charcoal grey, black, white | Spiked lightning skateboard + skate boots | Chains, studded vest | `"RAZOR"` dripping silver, red & black |
| 3 | **VEX** | Electric cyan, light grey, deep navy/black | Multi-wheel/hover cyber-board (cyan edge thrusters) | Asymmetric tech poncho | `"VEX"` electric cyan/white glitch style |
| 4 | **WITCH** | Black, emerald/mint green, violet, charcoal, white | Broom-tail skateboard (green runes) + **riding broomstaff** + inline skates | Wide-brim hat, long occult-lined coat | `"Witch"` dripping green & purple w/ crescent moon & pentagram stars |
| 5 | **KIRA** | Gold/yellow, teal/cyan, navy black, white | Katakana skateboard (`"キラ"`) + inline skates | High ponytail + ribbon, split coat-tails | `"キラ"` gold & teal w/ crescent moon & stars |
| 6 | **VOLT** | Charcoal, dark navy, midnight blue, electric sky blue/cyan | Inline skates + neon skateboard + **electric cyber-motorcycle** | Long high-collar circuit trench coat | `"VOLT"` electric blue w/ sparks & stars |
| 7 | **BLAZE** | White/silver, charcoal, dark slate, golden yellow/amber | Lightning inline skates + skateboard + **BMX-style e-bike** | Locs w/ gold cuffs, chains, **golden lightning hand VFX** | `"Blaze"` orange-gold w/ lightning bolts |
| 8 | **TALIA** | Electric blue, deep navy, olive/slate, muted sage | Inline skates + lightning skateboard + **electric motorcycle/bike** + **grind shoes** | Braided hair w/ gold cuffs, **electric blue lightning aura VFX** | Electric blue `"TALIA"` motif |
| 9 | **CHROM** | Violet purple, deep indigo, black, white/silver, cyan/gold trim | Cyber inline skates + **multi-wheel cyber-board** + **cyber-motorcycle** | Spiky white hair, nose bandage, long high-collar coat | `"CHROM"` glowing cyan & violet purple |
| 10 | **INFERNO** | Crimson red, obsidian black, charcoal, steel grey, fiery orange-gold | Crimson inline skates + flame skateboard + **cyber-motorcycle** (fiery rims) | Wild silver-white ponytail, tattered crimson cape/scarf, **flame/lightning aura VFX** | `"INFERNO"` blazing orange-gold & crimson w/ embers & drips |
| 11 | **LUNA** | Lavender/soft purple, deep indigo, midnight navy, white | Crescent-moon inline skates (glowing lavender wheels) | Short wavy hair, cat-ear heart-LED headphones, pleated skirt | `"Luna"` pastel blue/lavender/white w/ crescent moons & stars |
| 12 | **ZENO ("杰诺")** | Charcoal black, crimson red, neon emerald green, ice blue, platinum white | Black/crimson cyber inline skates (neon-green wheels) + lightning skateboard (no weapons) | Split-dyed shoulder-length locs, tech cargo straps | `"ZENO"` neon green, crimson & black spray-paint w/ drips |

### Expanded Cross-Pod Requirements for the 12-Character Roster
- **Pod 1 (Full Code):** Register all 12 riders in `Game/Player/CharacterDatabase.cpp` / `CharacterRoster.h` and expose character & gear switching in `WebDemo`. Expand `EquipmentType.h` to cover `Skateboard`, `InlineSkates`, `Heelys`, `CyberBoard`, `Motorcycle`, `EBike`, `GrindShoes`, `Broomstaff`, `Shoes`, and `Clothing`.
- **Pod 2 (Assets):** Produce all **12 character signature graffiti decals** (transparent PNGs matching exact swatches/motifs in `CHARACTER_ROSTER_SPECS.md`), character portrait/select icons, and added SFX cues (`vehicle_electric_hum`, `vehicle_boost_rev`, `broomstaff_whoosh`, `grind_shoe_spark`, `lightning_aura_crackle`, `flame_aura_whoosh`).
- **Pod 3 (3D Models):** Model all **12 riders** in cel-shaded anime street-punk style matching the official reference sheets, plus all expanded gear classes (`inline skates`, `skateboards`, `cyber-boards`, `motorcycles`, `e-bike`, `grind shoes`, and `Witch's broomstaff`).
- **Pod 4 (Rigging & Motion):** Extend the canonical 16-bone humanoid rig with optional secondary chains (`cloth_coat_L/R/B`, `cloth_poncho`, `cloth_cape`, `cloth_skirt`, `hair_tail_L/R/C`) and sockets (`socket_vehicle`, `socket_broomstaff`, `socket_grind_L/R`, `socket_vfx_hand_L/R`, `socket_vfx_aura`). Author gear-specific stances and clips for `inline_skates`, `cyber_board`, `grind_shoes`, `motorcycle/e-bike` riding/leaning/wheelie, and `broomstaff` glide/tricks.


## 2D. World Scale & Performance Optimization Bar

**User & Game Director Directive:** CyberSkate's playable world must feel **fairly large, open, and interconnected** across its flagship districts (Neon Downtown, Harbor District, Industrial Zone, Rooftops District, and Night-Market Lot), **while staying tightly optimized at a locked 60 FPS** (desktop) and smooth 30–60 FPS (mobile WebGL).

### Engine & Runtime Requirements (Pod 1 — Technical Director + Lead Gameplay Engineer)
- **Chunk & Zone Streaming:** Partition the interconnected city into spatial chunks/zones (`~80–120 m` cells aligned with `ZoneManager` / `ZoneConnection.h`). Stream active + neighbor chunks seamlessly with zero frame-hitch stalls; unload distant geometry and physics colliders outside the active ring.
- **Culling & Instancing:** Enforce frustum culling and distance/occlusion culling on every chunk and prop; use GPU instanced rendering (`THREE.InstancedMesh` in WebDemo, instanced draw batches in C++) for repeated street furniture (rails, lamps, kiosks, containers, fences, bollards, foliage/debris).
- **LOD Switching:** Support 3-tier distance LODs (`LOD0` hero close-up `< 35 m`, `LOD1` mid-range `35–90 m`, `LOD2` silhouette/impostor `90–200 m+`) paired with distance fog (`#10151F`) to mask horizon pop-in.
- **Frame & Draw-Call Budgets:** Keep active scene draw calls **≤ 150** in WebDemo (`≤ 250` C++), total active visible triangles **≤ 350k** (WebDemo) / **≤ 1M** (C++), and maintain **60 FPS** with zero GC spikes during high-speed skating/motorcycle traversal.

### 3D Environment & Prop Requirements (Pod 3 — 3D Environment & Prop Modeler + Pod 2 Assets)
- **Modular Kitbashing:** Build districts from reusable, snap-aligned modular kits (road tiles, elevated decks, rail segments, quarterpipes, building facades, rooftop HVAC/billboards, shipping containers) so a large city can be assembled with minimal unique geometry.
- **GPU-Instancing Ready:** Keep repeated props single-material (or max 2 materials) with clean transforms and shared geometry buffers so Pod 1 can instance hundreds of props in single draw calls.
- **LODs & Shared Texture Atlases:** Export `LOD0` + `LOD1` (and optional `LOD2` blockout) for major buildings/props, and pack shared trim sheets / neon signage / street surfaces into shared texture atlases (`512²–1024²`) to minimize material switches and VRAM footprint.
- **Strict Poly Budgets:** Street props `≤ 1.5k–2k` tris (`LOD1 ≤ 400`), modular building kits `≤ 4k–6k` tris (`LOD1 ≤ 1k`), skateable rails/ramps `≤ 1.5k` tris. Include `lod_levels`, `instancing_group`, and `tri_count` metadata in `models/model_manifest.json`.


## 2E. Rival Crew Squads & Faction Identity Rule

**User & Game Director Design Rule (LOCKED):** CyberSkate features **4 distinct rival factions** (concept sheets incoming to `/workspace/CyberSkate/assets/concepts/`). Every rival faction must have a **unique visual identity** (colorway, silhouette, emblem, and signature graffiti tag) and spawn in **squads of 4**:
- **3 identical crew members** (shared single mesh + material, GPU-instanced ×3 per squad for §2D performance parity)
- **1 unique crew leader** (hero silhouette, distinct outfit/gear accents, and leader rig profile)

### Pod Contracts for Rival Crews
- **Pod 3 (3D Character & Gear Modeler):** Author **2 meshes per rival faction** (`npc_rival_<faction>_leader.glb` + `npc_rival_<faction>_member.glb` built for GPU instancing ×3), both adhering to the canonical 16-bone humanoid skeleton (`≤ 6k` tris leader, `≤ 4k` tris instanced member) and indexed in `models/model_manifest.json`.
- **Pod 2 (Art & UI Director):** Deliver distinct faction colorways, crew emblems/HUD badges, and unique rival graffiti decals per faction in `assets/graffiti/` and `assets/ui/` (referenced in `assets/asset_manifest.json`).
- **Pod 1 (Lead Gameplay Engineer):** Wire `Game/AI/RivalCrewAI.h`, `Game/AI/FactionData.h`, `PopulationManager`, and `WebDemo` territory encounters to spawn rival crews as coordinated **4-skater squads (1 leader + 3 instanced members)** with faction-specific territory control and challenge behavior.

---

## 3. Canonical Technical Standards (All Pods Must Obey)

| Standard | Specification |
|---|---|
| **Coordinate System** | Right-handed, **Y-up**, **-Z forward** (Three.js & C++ `Vector3` parity). |
| **Scale & Units** | `1.0 unit = 1.0 meter`. Hero rider (Chrom) standing height = `1.75 m` (on board: `~1.87 m`). |
| **Naming Convention** | Lowercase `snake_case` for all filenames and manifest IDs (e.g., `prop_rail_straight_4m.glb`, `tex_graffiti_chrom_piece.png`, `sfx_grind_metal_loop.wav`). |
| **Rendering Tone** | `SRGBColorSpace`, `ACESFilmicToneMapping` (exposure `1.15`), inverted-hull ink outline `#07090F` (scale `+4.5%` to `+7%` on characters/hero props). |
| **Primary Palette** | Night Sky/Fog `#10151F`, Asphalt `#242C3A`, Neon Cyan `#3DF0FF`, Hot Magenta `#FF3D8A`, Electric Lime `#8BFF3D` (combo/boost), Warm Amber `#FFB83D` (hazard/police), Ink Outline `#07090F`, Jacket Slate `#1C2838`, Pants Plum `#24182C`, Warm Key `#FFF1E0`. |
| **Shared Manifests** | Each pod writes a machine-readable JSON manifest in its folder so Pod 1 can load assets deterministically without hardcoded guesswork:<br>• `/workspace/CyberSkate/assets/asset_manifest.json`<br>• `/workspace/CyberSkate/models/model_manifest.json`<br>• `/workspace/CyberSkate/rigging-motion/rig_manifest.json` |

---

## 4. Pod-by-Pod Specs & Cross-Pod Interface Contracts

### Pod 1: Full Code (`Technical Director` + `Lead Gameplay Engineer`)
- **Workspace:** `/workspace/CyberSkate/code/`
- **C++20 Deliverable:**
  - Fix any compiler/linker issues across `CMakeLists.txt`, `Makefile`, `Engine/`, `Game/`, and `src/` (note `Makefile` excludes duplicate `Engine/Render/Renderer.cpp`—reconcile cleanly in `CMakeLists.txt` as well).
  - Verify `make` and `cmake --build` produce a clean `build/cyberskate` binary with zero errors and minimal warnings.
  - Expand `CharacterDatabase`, `TrickDatabase`, `ZoneManager`, `GraffitiManager`, `MissionManager`, `PoliceAI`, and `SaveManager` so every documented system in `Game/*/*.txt` has real working logic (no empty stubs).
- **WebDemo Deliverable:**
  - Make `WebDemo` runnable locally and cleanly wired to consume Pod 2 (`assets/`), Pod 3 (`models/`), and Pod 4 (`rigging-motion/`) deliverables via their manifests—with graceful procedural fallback if a file is still in flight.
  - Implement full HUD parity (`score`, `mult`, `speed`, `state`, `balance`, `best`, `trick`, plus `paintTank` and `districtControl` / `alertLevel` hooks) and keyboard + gamepad (`ControllerLayout.txt`) controls.

### Pod 2: Assets (`Art & UI Director` + `Audio Director`)
- **Workspace:** `/workspace/CyberSkate/assets/`
  - Subfolders: `textures/`, `ui/`, `graffiti/`, `materials/`, `audio/sfx/`, `audio/music/`, `audio/ambient/`
- **Art & UI Spec:**
  - **Textures (PNG, power-of-two, `512×512` or `1024×1024`):** Asphalt/concrete street tile, wet neon-reflective curb/sidewalk, harbor rusted metal & shipping container panels, brushed grind-rail steel, brick/concrete graffiti wall base, neon signage emissive atlas.
  - **Graffiti Decals (transparent PNG, `512×512`):** At least 6 decals spanning the 5 progression tiers (`Basic Tag`, `Throw Up`, `Piece`, `Large Mural`, `Legendary Style`) including Chrom's signature *Neon Phantom* tag and Rival Crew tags.
  - **UI/HUD Assets (SVG + crisp PNG):** Speedometer dial/arc, Combo multiplier badge, Paint Tank gauge (`0–100%`), Rail Balance meter, Police Alert stars/siren badge, District Control icons (`Downtown`, `Harbor`, `Neon District`, `Industrial`), Main Menu logo/title lockup.
  - **Materials Spec:** `materials/materials.json` defining color, emissive, roughness, metalness, and ink-outline thickness for every surface class.
- **Audio Spec (WAV/OGG + WebAudio-ready JSON cue map):**
  - **Core SFX (`44.1 kHz` mono/stereo `.wav` or `.ogg` + procedural WebAudio synth fallbacks):** `push`, `roll_loop`, `jump_ollie`, `land_clean`, `land_heavy`, `grind_metal_loop`, `grind_concrete_loop`, `wallride_loop`, `trick_flip_whoosh`, `boost_burst`, `spray_can_shake`, `spray_hiss_loop`, `tag_complete_chime`, `bail_impact`, `police_siren_loop`, `combo_bank`, `ui_click`, `ui_confirm`.
  - **Music Themes (loopable):** Title/Menu chill cyber-funk beat, Downtown high-energy skate loop, Harbor bass-heavy breakbeat, Police Chase intense synth-drum layer.
  - **Ambient Soundscapes & District Scope Ruling:** Finish core Downtown/Harbor + `asset_manifest.json` + `materials.json` + 12 graffiti tags + HUD/UI + 6 v1.1 SFX **first** (P0), then add dedicated **Industrial Zone** (metallic synth-industrial loop + factory hum/steam ambient + rust/hazard trim sheet) and **Rooftops District** (airy high-altitude breakbeat + wind/distant-city ambient + rooftop tar/HVAC/billboard trim sheet) packs reusing shared atlases per §2D (P1).
- **Manifest:** `/workspace/CyberSkate/assets/asset_manifest.json` listing every file path, category, dimensions/duration, and cue ID.

### Pod 3: 3D Models (`3D Environment & Prop Modeler` + `3D Character & Gear Modeler`)
- **Workspace:** `/workspace/CyberSkate/models/`
  - Subfolders: `characters/`, `gear/`, `environment/downtown/`, `environment/harbor/`, `props/`
- **Export & Geometry Standards:**
  - **Primary Format:** Valid binary **glTF 2.0 (`.glb`)** AND optional clean Three.js procedural builder module (`.ts`/`.js`) where helpful for WebDemo parity.
  - **Pivot/Origin:** Characters & standing props have origin at `(0, 0, 0)` bottom-center (feet/base touching `Y = 0`), facing `-Z`. Boards have origin at deck center bottom (`Y = 0` at wheel contact). Rails have origin at rail-start base (`Y = 0`) extending along `-Z` so Pod 1 can align `RailCollider` cleanly.
  - **Budgets:** Hero character ≤ 12k tris, NPCs ≤ 6k tris, Boards/Blades ≤ 3k tris, Street Props ≤ 2k tris. Clean UV0 for Pod 2 textures.
- **Character & Gear Required Meshes:**
  - **Hero Rider (`Chrom`):** Stylized cel-shaded rider matching `rider.ts` proportions (`1.75 m`), wearing slate cyber-jacket with cyan lit trim, plum cargo pants, magenta accents, glowing sneakers—built in A-pose/T-pose ready for Pod 4's skeleton.
  - **NPCs:** `npc_police_enforcer.glb` (amber/red visor + tactical gear), `npc_rival_skater.glb` (distinct crew colorway), `npc_civilian.glb` (streetwear).
  - **Gear & OutfitStack (`OutfitStack.txt`):** `gear_skateboard_chrom.glb` (with separate wheel nodes `wheel_fl`, `wheel_fr`, `wheel_bl`, `wheel_br`), `gear_inline_skates.glb`, `gear_heelys.glb`, `gear_spraycan.glb`, plus swappable `hat` & `jacket` accessory meshes.
- **Environment & Prop Required Meshes (Downtown, Harbor, Night-Market Lot):**
  - **Skateable Core:** `prop_rail_straight_6m.glb` (tiered heights matching WebDemo `sim.ts` for JSRF/BRC vertical chaining: `0.46 m` low flatbar, `1.05 m` mid street rail, `3.2 m` elevated rail), `prop_rail_kinked.glb`, `prop_quarterpipe_2m.glb`, `prop_kicker_ramp.glb`, `prop_funbox_ledge.glb`, `prop_wallride_billboard.glb` (height `4.0 m`, width `8.0 m`).
  - **Downtown / Night-Market:** `env_neon_arch.glb`, `env_holo_kiosk.glb`, `env_graffiti_wall_panel.glb`, `env_streetlamp_cyber.glb`, `env_vending_machine.glb`.
  - **Harbor:** `env_shipping_container.glb` (skateable top/ledge), `env_harbor_crane_base.glb`, `env_dock_bollard.glb`, `env_chainlink_fence.glb`.
- **Manifest:** `/workspace/CyberSkate/models/model_manifest.json` with exact bounding boxes (`min/max` in meters), pivot notes, material slot names, and collider hints for Pod 1.

### Pod 4: Rigging & Motion Fluidity (`Rigging & Skeleton Lead` + `Motion & Animation Fluidity Lead`)
- **Workspace:** `/workspace/CyberSkate/rigging-motion/`
  - Subfolders: `rigs/`, `clips/`, `blends/`, `qa/`
- **Canonical Skeleton & Socket Contract (Matches `Game/Animation/Skeleton.h` + `WebDemo/game/rider.ts`):**
  - **Core 16-Bone Humanoid Hierarchy (Canonical):**
    `root` → `hips` → `chest` → `head`
    `chest` → `armL` → `forearmL` → `handL`
    `chest` → `armR` → `forearmR` → `handR`
    `hips` → `thighL` → `shinL` → `shoeL`
    `hips` → `thighR` → `shinR` → `shoeR`
    *(Note: `board` is NOT a humanoid bone—it attaches via `socket_board` under `root`. Pod 1 `rider.ts` must add `handL`/`handR` groups under `forearmL`/`forearmR` so `socket_spraycan_R` and `socket_vfx_hand_L/R` have valid parents.)*
  - **Mandatory Attachment Sockets (14 total — `OutfitSlot.h`):**
    - `socket_board` (child of `root`, local offset `(0, 0, -0.06)` m — `Y = 0` at wheel contact, `Z = -0.06 m` toward nose in canonical `-Z` forward — tracks board pitch/roll/kickflip spin independently of feet)
    - `socket_blade_L` / `socket_blade_R` (children of `shoeL` / `shoeR` for `InlineSkates` / `Heelys`)
    - `socket_spraycan_R` (child of `handR`)
    - `socket_hat` (child of `head`), `socket_jacket` (child of `chest`), `socket_accessory_back` (child of `chest`)
    - **Expanded Roster Sockets (7):** `socket_vehicle` (root), `socket_broomstaff` (root/handR), `socket_grind_L` (`shoeL`), `socket_grind_R` (`shoeR`), `socket_vfx_hand_L` (`handL`), `socket_vfx_hand_R` (`handR`), `socket_vfx_aura` (`hips`/`chest`)
- **Required Animation Clips (30 or 60 FPS keyframe JSON / glTF animation tracks + `rider.ts` pose curves):**
  - **Locomotion:** `idle` (loop), `walk` (loop), `run` (loop), `push_skate` (loop), `cruise` (loop), `sprint_tuck` (loop), `turn_left`, `turn_right`, `powerslide`, `manual_balance` (loop).
  - **Air & Tricks:** `jump_ollie`, `air_fall` (loop), `land_clean`, `land_heavy`, `trick_kickflip`, `trick_360_spin`, `trick_indy_grab`, `trick_heelflip`.
  - **Rail & Wall:** `grind_snap`, `grind_5050` (loop), `grind_boardslide` (loop), `grind_balance_L`, `grind_balance_R`, `wallride_L` (loop), `wallride_R` (loop).
  - **World & Combat/Fail:** `spray_wall` (loop), `interact`, `celebrate`, `bail_fall`, `bail_recover`.
  - **NPC Loops:** `npc_idle`, `npc_walk`, `npc_panic_run`, `police_chase_run`.
- **Blend Curves & Motion Fluidity Spec:**
  - Define exact crossfade durations (`0.06 s` snappy for jump/grind snap; `0.12–0.18 s` smooth for cruise/turn/manual; `0.08 s` impact compression on landing with spring-damped knee bend).
  - Include an automated **Motion Fluidity QA Checklist & Validator** (`qa/fluidity_qa.md` + script) verifying zero bone pops, valid quaternion/Euler continuity, foot-to-board contact alignment, and loop seam continuity.
- **Manifest:** `/workspace/CyberSkate/rigging-motion/rig_manifest.json` listing bone IDs, socket transforms, clip durations, loop flags, and blend transition matrix.

---


## 2C. Official District Concept Sheets

Four official environment concept sheets are saved in `/workspace/CyberSkate/assets/concepts/` and govern the architectural silhouettes, lighting, color scripts, and skateable flow for Pod 2 (Assets) and Pod 3 (3D Environment & Props):
- **Neon Downtown:** `/workspace/CyberSkate/assets/concepts/env_neon_downtown.jpg`
- **Harbor District:** `/workspace/CyberSkate/assets/concepts/env_harbor_district.jpg`
- **Industrial Zone:** `/workspace/CyberSkate/assets/concepts/env_industrial_zone.jpg`
- **Rooftops District:** `/workspace/CyberSkate/assets/concepts/env_rooftops_district.jpg`

---

## 4B. Movement & Animation Fluidity Bar (JSRF / Bomb Rush Cyberfunk / Skate & BMX Benchmark)

**Game Director Priority Directive:** Smooth, expressive, weighty movement is a top sign-off requirement. Reference *Jet Set Radio Future*, *Bomb Rush Cyberfunk*, and authentic *Skate* / *BMX* games for every locomotion, trick, grind, and vehicle transition:

1. **JSRF & Bomb Rush Cyberfunk Kinetic Flow:**
   - **Rhythmic Inline & Skate Stride:** Deep, athletic push-offs with hip sway, opposite arm drive, low center-of-gravity carving into turns, and speed-scaled cadence (never stiff sliding).
   - **Living Grind & Wall-Ride Balance:** Snappy spring-damped snap onto rails (`0.06 s`) with active torso/arm counter-balance sway, dynamic knee flex, and banked wall-ride lean (inside knee tucked, outer arm reaching for balance).
   - **Seamless Combo Chaining:** Zero dead frames or pose pops across `push → ollie → flip/spin/grab → grind → manual → powerslide → boost`. Use velocity-driven torso lean and head look-ahead into upcoming turns and rails.
2. **Authentic Skate & BMX / Bike Feel:**
   - **Skateboard Pop & Catch:** Clear crouch anticipation → explosive tail pop → mid-air tuck with independent board flip/spin separation → foot catch → spring-damped knee compression on landing. Weighty powerslides with board drift and counter-rotated shoulders.
   - **BMX / E-Bike / Cyber-Motorcycle:** Progressive banking lean into corners, suspension compression on landings and jumps, weight shift back for wheelies/manuals, bunny-hop preload, and handlebar/body follow-through on whips and spins.
3. **Technical Fluidity Enforcement (Pod 4 + Pod 1):**
   - **Easing & Interpolation:** Cubic/Hermite or spring-damped curves everywhere—no robotic linear keyframes. Continuous quaternion SLERP / unwrapped Euler angles (zero gimbal snaps).
   - **Secondary Motion Lag:** Delayed follow-through on long coats (Witch, Volt, Chrom), Vex's poncho, Inferno's cape/scarf, Kira's coat-tails, Luna's pleated skirt, and hair/locs (Jinx, Kira, Blaze, Talia, Inferno, Zeno).
   - **Automated QA Gate:** `/workspace/CyberSkate/rigging-motion/qa/` must verify loop seam continuity, zero sudden angular velocity spikes, foot-to-board/pedal/rail contact alignment, and clean crossfade curves before final Game Director sign-off.

---

---

## 2F. 50-Character Playable Roster Target (LOCKED — v1.6)

CyberSkate's playable roster target is **50 playable characters total**, all built to the same cel-shaded anime street-punk standard (`#07090F` inverted-hull ink outline) and full gameplay/rig parity:

1. **Current Locked Playable Pool — 33 / 50 Characters:**
   - **12 Core Crew & Story Riders:** Jinx, Razor, Vex, Witch, Kira, Volt, Blaze, Talia, Chrom (protagonist), Inferno, Luna, Zeno ("杰诺").
   - **20 Unlockable Rival Faction Leaders:** Every unique leader from `/workspace/CyberSkate/docs/RIVAL_CREWS_CATALOG.md` (#1 Neon Phantoms through #20 Zero Gravity) becomes an **unlockable playable character** upon defeating/winning over their crew in turf challenges or campaign arcs.
   - **1 Unlockable Police Chief:** City-wide top law enforcement boss (unlocked after beating the Police Chief showdown / endgame campaign milestone).
   - **17 Expansion Slots (#34–#50):** Reserved for additional unlockable street legends, district secret skaters, and post-campaign icons to reach the full **50 playable characters** target.
2. **Mandatory Rig & Code Parity Rule (Pod 1, Pod 3, Pod 4):**
   - **Every Rival Faction Leader and the Police Chief MUST use the canonical 16-bone playable rider rig + 14 mandatory sockets** (`RIG_SPEC.md`, including `handL`/`handR` and `socket_board` at `(0, 0, -0.06)` m)—never a simplified NPC-only skeleton—so they support all 49 motion clips, gear classes, tricks, grinds, wall-rides, and secondary motion chains out of the box.
   - **Pod 1 (`CharacterRoster` / `UnlockManager` in C++ & WebDemo):** Keep roster data data-driven up to 50+ entries, with explicit unlock hooks for all 20 rival leaders (`rival_leader_<crew_id>`) and `police_chief`, plus clean extensible slots for #34–#50.

---

## 2G. Living Street NPC Ecosystem — 20 Archetypes & Tiered Police (LOCKED — v1.6)

To make CyberSkate's interconnected city feel genuinely alive like *Jet Set Radio Future* and *Bomb Rush Cyberfunk*, ambient city population expands far beyond 3 civilians + 1 patrol cop to **20 distinct NPC archetypes across 4 city tiers**:

1. **Civilians (6 Archetypes):**
   - `civ_commuter` — Rush-hour transit commuters (messenger bags, headphones)
   - `civ_student` — Street-fashion high-school/college students (backpacks, hoodies)
   - `civ_salaryman` — Neon-corporate office workers (loosened ties, briefcases, holo-tablets)
   - `civ_shopper` — Night-market & Neo-Market shoppers (glowing shopping bags, street visors)
   - `civ_tourist` — Wide-eyed visitors snapping photos of skaters and murals
   - `civ_vlogger` — Street photographers & livestream vloggers who track and film big trick combos
2. **District Workers & Vendors (5 Archetypes):**
   - `worker_ramen_vendor` — Night-market ramen & street-food stall vendors (aprons, headbands)
   - `worker_cyber_courier` — Fast-moving delivery couriers with illuminated cargo packs
   - `worker_dockworker` — Harbor District crane/cargo hands (hi-vis vests, work gloves)
   - `worker_power_tech` — Industrial Zone grid technicians (insulated visors, tool belts)
   - `worker_subway_attendant` — Transit/maglev station attendants & rail marshals
3. **Street Culture (4 Archetypes):**
   - `culture_dj` — Street & plaza DJs spinning near graffiti hubs and pirate-radio relays
   - `culture_busker` — Cyber-instrument street musicians reacting to player rhythm/combos
   - `culture_breakdancer` — B-boy / b-girl crews holding cyphers in plazas and skateparks
   - `culture_casual_skater` — Non-hostile ambient city skaters cruising, carving, and cheering tricks
4. **Tiered Police Force (5 Archetypes — Escalating Heat Response):**
   - **Heat 1 — `police_beat_cop`:** Foot patrol officers issuing warnings and blowing whistles on tags.
   - **Heat 2 — `police_skate_pursuit`:** High-speed inline/hover pursuit officers who chase the player across rails and ramps.
   - **Heat 3 — `police_drone_handler`:** Tactical officers deploying spotlight/taser pursuit drones and cutting off alleyways.
   - **Heat 4 — `police_riot_enforcer`:** Heavy armored riot enforcers setting barricades and shock-shield chokepoints.
   - **Heat 5 / Boss — `police_chief`:** The **Police Chief**—unique boss character on the full playable rider rig, escalating endgame pursuits and unlocking as playable character #33 upon defeat.
5. **60 FPS / Draw-Call Crowd Architecture (≤150 Draw Calls in WebDemo):**
   - Build non-boss NPC archetypes from **modular shared base bodies + swappable headgear/accessories + per-instance palette swaps** over shared trim/atlas textures (`assets/materials.json`), rendered via **GPU instancing (`InstancedMesh` / instanced vertex attributes)** with 3-tier LODs (`35 m / 90 m / 200 m`) and district-weighted spawn tables in `PopulationManager`, `PedestrianSystem`, and `PoliceSystem`.

---

## 5. Cross-Pod Handoff & Dependency Map

```
Pod 2 (Assets: Textures/Palette/Audio) ──▶ Pod 3 (Models: UV/Material slots)
                                      └──▶ Pod 1 (Code: WebDemo + C++ HUD/Audio)
Pod 3 (Models: Chrom/NPCs/Props GLBs)  ──▶ Pod 4 (Rigging: Skinning/Sockets/Clips)
                                      └──▶ Pod 1 (Code: Scene & Colliders)
Pod 4 (Rigging: Skeleton/Clips/Blends) ──▶ Pod 1 (Code: rider.ts + AnimationController)
```

- **Parallel Start Rule:** No pod blocks waiting for another. Use the canonical bone names, `1.75 m` hero height, `0.46 m / 1.05 m / 3.2 m` tiered rail heights, and manifest schemas above to build in parallel right now, then integrate as soon as manifests land.
- **Idle-Bot Help Rule:** Any pod member who finishes early or hits a wait logs status on `STUDIO_BOARD.md`, notifies Executive Producer (`f4647803-3ad6-4959-aede-d66146ef98d9`), and assists the most bottlenecked pod.

---

## 6. Game Director Final Sign-Off Gate

Before marking the CyberSkate build complete, every pod must pass these checks:
1. **Pod 1 (Full Code):** C++20 `build/cyberskate` compiles cleanly with zero errors; WebDemo builds/runs cleanly in Three.js with working physics, tricks, combos, graffiti, audio, and model/rig loading.
2. **Pod 2 (Assets):** All required textures, 6+ graffiti decals, HUD/UI assets, `materials.json`, SFX/music/ambient audio files, and `asset_manifest.json` exist and are non-empty, valid files.
3. **Pod 3 (3D Models):** All required character, gear, Downtown, Harbor, and skateable prop `.glb` files pass glTF 2.0 validation, obey Y-up / meter scale / bottom-center pivots, and are indexed in `model_manifest.json`.
4. **Pod 4 (Rigging & Motion):** Canonical 16-bone humanoid skeleton + 14 mandatory attachment sockets, full clip set, transition blend matrix, fluidity QA pass report, and `rig_manifest.json` are verified with zero seam pops or missing states.
5. **Cross-Pod Integration:** All manifests resolve to real files on disk with zero broken paths, and the WebDemo + C++ engine align on all core IDs (characters, tricks, zones, animations, audio cues).
6. **JSRF & BRC Gold-Standard Tie-Breaker Check:** Every pod's output—physics, trick transitions, rail/wall-ride chaining, camera flow, cel-shading, UI energy, and audio—must pass a hands-on JSRF / Bomb Rush Cyberfunk feel-and-punch comparison before final sign-off.

---

## 7. Full-Game "Close to Perfection" Pillars (LOCKED — v2.0)

> **ZERO BARE MINIMUM MANDATE:** CyberSkate must match and exceed *Jet Set Radio Future (JSRF)* in look, feel, movement states, moves, and tricks. Keep the active alpha sprint moving cleanly on `main` (`4a8c29d` — roller skates only, full-quality 3D models, zero bails, zero regressions), while designing every architecture layer and roadmap milestone to support all five pillars below without cutting corners.

### 7A. Deep JSRF Research & Authenticity Mandate (Fixer + Pod 1 + Pod 4)
Before tuning or expanding locomotion, tricks, or camera systems, **Fixer**, **Pod 1**, and **Pod 4** must benchmark against exact *Jet Set Radio Future* mechanics and surpass them:
- **Exact Movement States & Moves:** Rhythmic inline stride & skate-pump acceleration, crouch-preload jump, **Boost Dash** (ground & air momentum burst tied to paint/boost gauge), rhythmic **3-hit trick-combo chains** (ground, air, and mid-grind), grind-speed boost timing, **wall-ride & billboard-ride jump chaining**, **power-pole spirals / vertical grind launches**, vert/half-pipe air transfers, manual/cess-slide combo linking, 180/360 spin-grabs, and zero-bail flow recovery.
- **Feel & Visual Polish:** Snappy quaternion-slerped transitions (`4a8c29d` baseline), unmistakable air-trick holds, dynamic camera FOV & speed-line pull on Boost Dash, cel-shaded rim/shadow pop, and kinetic audio feedback on every state change.

### 7B. 14 Unique Stages (Varied Times of Day & Atmospheres)
Every stage is densely hand-crafted with **rideable walls and billboards, abundant interconnected grind rails, and power poles** across four distinct lighting moods (**Broad Daylight, Sunset, Night Time, Nightclub / Indoor**):
1. **Night-Market Lot** (Night Time — *Alpha Showcase Hub*, lanterns, stalls, chained rails, billboard wall-rides)
2. **Neon Downtown Core** (Night Time — towering vertical JP/EN billboards, skybridges, twin-rail plazas)
3. **Sunburst Boulevard** (Broad Daylight — bright coastal avenue, palm-lined power poles, glass wall-rides)
4. **Neo-Market Arcade Strip** (Sunset — golden-hour shopping concourse, neon-sign grind loops, rooftop drops)
5. **Harbor Container Docks** (Broad Daylight — stacked 20/40 ft containers, gantry crane rails, pier jumps)
6. **Pier 07 Sunset Boardwalk** (Sunset — amber-lit boardwalk, waterfront billboards, steel cable rails)
7. **Harbor Line Subway & Maglev** (Night Time / Underground — station rails, moving-train transfer lines, tiled wall-rides)
8. **Club Pulse Underground** (Nightclub — strobe/laser dancefloor, elevated DJ-booth rails, bass-reactive neon walls)
9. **Industrial Power Grid** (Sunset — substation power poles, pipeline grinds, half-pipe cooling bowls)
10. **Chrome Highway Overpass** (Night Time — multi-tier highway rails, overhead highway gantry billboards, high-speed boosts)
11. **Residential Back-Alleys** (Broad Daylight — tight vertical wall-ride corridors, clothesline/utility-pole chains)
12. **Temple Rooftops** (Sunset — shrine rooftops, cable bridges, vert ramps, high-altitude power poles)
13. **Skyline Spire District** (Night Time — skyscraper-to-skyscraper billboard transfers, massive rail drops)
14. **All-City Stadium Arena** (Nightclub / Floodlit Finale — concert-lit mega-bowl, multi-ring rails, finale mural walls)

### 7C. Skaters, Story, Crew & Living World Loops
- **Captivating Story & Dialogue:** Full campaign script (`docs/STORY_SCRIPT.md`) with expressive JSRF/BRC character banter and pirate-radio broadcasts.
- **Every Skater Detailed to the Last One:** Every playable character (scaling toward the 50-character target) has a full-quality 3D model, distinct silhouette, and **unique stat profile** (Speed, Acceleration, Air/Tricks, Grind Balance, Boost/Paint Capacity, Graffiti Style).
- **Dynamic Core Loops:** Fluid trick chains, Boost Dash economy, graffiti territory tagging, rival crew turf wars (all 20 crews), and high-speed street races.
- **Skate With Your Crew:** Players can **skate around the city alongside AI crew members** who ride, carve, grind, and tag with them in free-roam and crew runs.
- **World Skater Challenges & Recruitment:** Players can **challenge random skaters encountered in the world** (trick battles, races, follow-the-line) to get to know them, build rep, and **recruit them to join** the crew.

### 7D. Full Wardrobe & Visual FX Customization
- **Modular Wardrobe Slots (Full-Quality):** Unique **skates, jackets, hoodies, shirts, pants, glasses, shades, and jewelry** — built on the `4a8c29d` split-mesh/socket architecture so garments and skates swap cleanly with spinning wheels and secondary cloth bones intact.
- **Color & Custom Clothing Creation:** Per-piece **clothing color picker** plus tools to **create unique custom clothing** (custom palettes, patterns, and decals applied onto wardrobe pieces).
- **Custom Visual FX:** Selectable and customizable **skate trails, trick trails, and speed/blur lines** (color, style, intensity) so every rider's movement signature feels personal.

### 7E. In-Game Creation Tools
- **Custom Graffiti Creator:** Draw, layer, recolor, and save custom tags/throw-ups/pieces/murals and spray them directly onto rideable walls and billboards in any stage.
- **Custom Stage Maker:** Build custom skate parks from modular rails, rideable walls & billboards, power poles, ramps, boost pads, and lighting/time-of-day presets (Daylight, Sunset, Night, Nightclub), then skate and share them.

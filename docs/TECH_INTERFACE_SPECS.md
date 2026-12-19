# CyberSkate — Technical Interface Specs (Technical Director, Pod 1)

**Owner:** Technical Director (`71d40866-9b3e-4c71-b823-b7f4552b3629`) · **Status:** v1.0, Dec 11 2026, 4:55 PM EST
**Aligns with:** `docs/VISION_AND_SPECS.md` (v1.3 incl. §2D), `docs/CHARACTER_ROSTER_SPECS.md`, `docs/AUDIO_SPEC.md`
**Code:** `/workspace/CyberSkate/code/` · build guide `code/BUILD.md` · proof screenshots `docs/td-verification/`

Global rules (all pods): right-handed, **Y-up, −Z forward, 1 unit = 1 m**, lowercase `snake_case` ids and file names,
no Draco/meshopt compression in GLBs (the C++ loader reads plain binary glTF 2.0).

---

## 1. Pod 1 — Lead Gameplay Engineer (ownership split, APIs, build)

### 1.1 Ownership
| Area | Owner |
|---|---|
| `CMakeLists.txt`, `Makefile`, `BUILD.md`, `README.txt`, `tools/`, `tests/EngineSmokeTest.cpp` | TD |
| `Engine/**` (Core, Assets, Camera, Input, Math, Rendering, UI, **World**) | TD |
| `src/main.cpp`; `Engine/Core/Application.*` glue | TD (LGE may add gameplay calls in `Step()`) |
| `WebDemo/` scaffolding: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `main.tsx`, `routes/__root.tsx`, `styles.css`, `scripts/verify-webdemo.mjs`, `game/assets.ts`, `game/audio.ts`, `game/world/**` | TD |
| `Game/**` (incl. LGE's `Game/Gameplay/**`), `src/Mission*`, `src/FirstMission.cpp`, `src/Player.cpp`, `tests/gameplay/**` | LGE |
| `WebDemo/game/sim.ts`, `rider.ts`, `game/gameplay/**`, `components/cyber-skate.tsx`, gameplay parts of `boot.ts` | LGE |

### 1.2 Build / targets
```
cmake -S code -B code/build -DCMAKE_BUILD_TYPE=Release [-DCYBERSKATE_HEADLESS=ON]
cmake --build code/build -j && ctest --test-dir code/build --output-on-failure   # -> code/build/cyberskate
make -C code [HEADLESS=1] && make -C code check                                  # -> code/build/cyberskate
```
* Targets: `cyberskate_core` (static lib, alias `CyberSkate::core`, all `Engine/Game/src` .cpp except `src/main.cpp` and legacy `Engine/Render/Renderer.cpp`), `CyberSkate` (exe `cyberskate`), `cyberskate_engine_smoke`, `cyberskate_scenario_runner` (auto when `tests/gameplay/scenario_runner.cpp` exists; every `tests/gameplay/scenarios/*.txt` becomes a ctest).
* New `.cpp` files are picked up automatically (GLOB_RECURSE + CONFIGURE_DEPENDS). Do not edit CMake to add files.
* Backends: X11 (auto when libX11 found), Win32 GDI, headless (`CYBERSKATE_HEADLESS=ON` or no X11; `CYBERSKATE_HEADLESS_FRAMES` ends interactive headless runs).
* Defines exported by `cyberskate_core`: `CYBERSKATE_ASSET_ROOT` (studio root), `CYBERSKATE_SOURCE_DIR`, `CYBERSKATE_HEADLESS`.

### 1.3 Engine public headers
| Header | API |
|---|---|
| `Engine/Core/Application.h` | `Initialize() / Run() / Shutdown() / Report()`, `--check` self test (15 checks). `Step()` now also calls `StreamWorld(dt)`. |
| `Engine/Core/Renderer.h` | `Open/Close/Pump/IsDown(Key)/DrawStreet(DemoFrame, mission, objective, hud)`; HUD text is ASCII-transliterated (█→#, ░→-). |
| `Engine/Core/Input.h` | `Bind(Renderer*)` (now called by Application — keyboard/close events were previously never routed), `UseScript`, `SetState`, `State()`. |
| `Engine/Input/InputManager.h` | action map: `SetButton/SetAxis` (backend) → `Update()` → `Pressed` (edge) / `Held` / `GetAxis` (clamped −1..1). |
| `Engine/Assets/AssetPaths.h` | `ResolveAssetPath("Assets/characters/chrom.glb")` → `<root>/models/characters/chrom.glb` (meshes), else `<root>/assets/…`, `<root>/rigging-motion/…`. Root: `$CYBERSKATE_ASSET_ROOT` → CMake define → `..` → `.`. |
| `Engine/Assets/ModelLoader.h` | `LoadModel(path)` → `ModelMesh{nodes(name,parent,TRS), parts(vertices pos/normal/color, indices), vertexCount, triangleCount}`. Binary GLB only; POSITION (+NORMAL), indices, `baseColorFactor`; node hierarchy baked to world space; skins/animations ignored (C++ animation comes from Pod 4 data headers). |
| `Engine/Assets/TextureLoader.h` | `LoadTexture(path)` → `Width()/Height()/Format()` for PNG / WebP / JPEG. |
| `Engine/World/WorldStreaming.h` | **§2D large world** — see §6. `WorldStreamer`, `Frustum`, `LodDistances`, `InstanceBatch`, `WorldFrameStats`. Owned by `ZoneManager::Streaming()`; `ZoneManager::UpdateStreaming(focus, velocity)`. |
| `Engine/Core/Window.h`, `Engine/UI/UIElement.h`, `Engine/Camera/*` | unchanged contracts (Window stores size/title). |

### 1.4 Gameplay work handed to LGE (P0 first)
1. **P0 WebDemo bug — `WebDemo/game/sim.ts` ~L538 auto-grind re-attach loop.** After a rail end-transfer (`railT>=1`), auto-grind (`wantGrind = … sim.speed > 5`) immediately re-attaches to the same rail end → endless `GRIND → TRANSFER` chain, score explodes within 2 s of play (reproduced in headless Chrome, `docs/td-verification/webdemo-play.png`). Fix: ignore `closestRail` hits with `t<=0.02||t>=0.98` unless `grind` is held, and/or a ~0.35 s re-attach cooldown for the rail just left.
2. QA items in `docs/QA_AUDIT_REPORT.md`: P1-1 `Game/Player/EquipmentType.h` (add `CyberBoard, Motorcycle, EBike, GrindShoes, Broomstaff`), P1-2/P1-3 `CharacterDatabase.cpp` + `CharacterRoster.h` (12 riders incl. `zeno`; keep `Assets/characters/<id>.glb` — the engine resolves it to `models/characters/<id>.glb`), P1-4 per-rider gear/tag/palette, P1-6 WebDemo rider/gear switching, P1-8 `AnimationController::Update` / `SkatePhysics` real logic, P1-11 Pod 4 blend durations.
3. Placeholder bodies still in `Game/`: `Game/Physics/Collider.cpp` (`CheckCollision`), `Game/AI/NPCController.cpp` (`Update`), `Game/Player/PlayerInputController.cpp` (jump/grind TODOs), `Game/Tricks/TrickManager.cpp` (`PerformTrick`), `Game/Animation/AnimationController.cpp`.
4. Streaming hooks for gameplay: register collider creation/destruction in `world.Streaming().OnChunkLoaded/OnChunkUnloaded` (Physics colliders per cell), and feed real district placements (`ZoneManager` zones → `AddInstance`) instead of `Application::SetupWorldProps()` demo furniture.
5. Pod 4 generated C++ data (`AnimationClipsData.h`): place at `Game/Animation/AnimationClipsData.h` (already on the include path).

---

## 2. Pod 2 — Assets (Art & UI, Audio)

### 2.1 Folders, formats, URLs
| Kind | Disk | WebDemo URL | Format / size |
|---|---|---|---|
| Textures / trim sheets | `assets/textures/<district>/` | `/assets/textures/…` | PNG or WebP, power-of-two 512²/1024², sRGB; normal maps linear PNG |
| Graffiti decals | `assets/graffiti/tex_graffiti_<id>.png` | `/assets/graffiti/…` | transparent PNG 512², premultiplied-safe edges |
| UI / HUD | `assets/ui/` | `/assets/ui/…` | SVG + PNG @1x/@2x |
| Materials | `assets/materials/materials.json` | `/assets/materials/materials.json` | color/emissive/roughness/metalness/outline |
| Audio | `assets/audio/{sfx,music,ambient}/` + `audio-manifest.json` | `/assets/audio/…` | WAV 44.1 kHz 16-bit + OGG (OGG preferred on web) |
| Asset manifest | `assets/asset_manifest.json` | `/assets/asset_manifest.json` | `{ "version":1, "entries":[{ "id","path","category","width","height","duration" }] }`, `path` relative to `assets/` |

The dev server (`vite.config.ts` `studioFolders`) serves `/assets`, `/models`, `/rigging-motion` straight from the studio folders and publishes `/studio-index.json` (list of delivered files) so loaders never probe missing files; `npm run build` copies them into `dist/`.

### 2.2 Audio (wired)
* **Engine:** `assets/audio/CyberSkateAudio.js` is imported by `WebDemo/game/audio.ts` via the Vite alias `@studio-audio`, created with `{ mode: "hybrid", baseUrl: "/assets/audio/" }`, exactly per **`docs/AUDIO_SPEC.md` §5** (`autoUnlock()`, `unlock()` → `setZone("nightmarket")` + `setMusic("downtown")`, `playFx(sim.fx)`, and `updateFromSim(sim, { handleFx:false })` once per fixed step in `boot.ts`). Typings: `WebDemo/studio-audio.d.ts`.
* Cue ids / aliases / gameplay events: `docs/AUDIO_SPEC.md` §5–§6 (`audio-manifest.json` `assets[]`, `cueAliases`, `fxAliases`, `EVENT_MAP` ↔ `Game/Gameplay/GameplayEvents.h`) are authoritative; `game/assets.ts` `loadAudioCue()` reads the same manifest for any other consumer.
* C++: a future `Engine/Audio/AudioEngine` must mirror `EVENT_MAP`; no C++ audio backend exists today.

### 2.3 HUD hooks
WebDemo `HudNodes` (boot.ts): `score, mult, speed, state, balance, balanceFill, best, trick` (+ planned `paintTank, districtControl, alertLevel`). C++ HUD is text (`HUD::Summary()`); meters may use █/░ (auto-transliterated). Art: deliver HUD icons as SVG so CSS can tint them with the `styles.css` tokens (`--color-primary #3DF0FF`, `--color-accent #FF3D8A`, `--color-boost #8BFF3D`, `--color-hazard #FFB83D`, `--color-bg #10151F`).

---

## 3. Pod 3 — 3D Models (Environment & Props, Character & Gear)

### 3.1 Paths & conventions
| Kind | Path | Loader |
|---|---|---|
| Riders | `models/characters/<rider_id>.glb` (`chrom, talia, inferno, witch, blaze, volt, kira, luna, vex, razor, jinx, zeno`) | WebDemo `attachRiderModel(rig, id)`; C++ `ModelLoader` via `Assets/characters/<id>.glb` |
| Gear | `models/gear/gear_<class>_<rider|generic>.glb` (wheels `wheel_fl/fr/bl/br`) | sockets (§4) |
| Environment / props | `models/environment/glb/<id>.glb` (current Pod 3 layout) | `game/world` instancing + `loadModel(id)` |
| Manifest | `models/model_manifest.json` **or** current `models/environment/manifest.json` (`cyberskate.environment.manifest/1`) — loaders read both, model_manifest first | |

* Y-up, metres, facing **−Z**, pivot bottom-centre (`bbox.min.y = 0`), rails start at origin and extend along −Z, boards origin at deck centre / wheel contact.
* Node names: `snake_case`; mesh-per-material; ≤ 2 materials for instanceable props (≤ 4 parts accepted by the instancer, more → not instanced).
* Rider GLB: node names must match §4 bones; rest pose = procedural `rider.ts` rest (standing, arms down) with **identity local rotations at rest**, because the binder copies `rider.ts` bone quaternions 1:1 onto same-named GLB nodes each frame. Proof with a test rig: `docs/td-verification/webdemo-glb-rider-binding.png`.

### 3.2 Manifest contract for instancing & LOD (aligns with §6)
Add to every environment/prop entry (existing fields such as `id, glb, triangles, bbox, colliders, grindSplines` stay):
```json
{
  "id": "prop_neon_streetlight",
  "glb": "glb/prop_neon_streetlight.glb",
  "instancing_group": "street_lamp",
  "tri_count": 620,
  "lod_levels": [
    { "level": 0, "glb": "glb/prop_neon_streetlight.glb",      "max_distance": 35,  "triangles": 620 },
    { "level": 1, "glb": "glb/prop_neon_streetlight_lod1.glb", "max_distance": 90,  "triangles": 160 },
    { "level": 2, "glb": "glb/prop_neon_streetlight_lod2.glb", "max_distance": 200, "triangles": 24, "impostor": false }
  ],
  "occluder": false
}
```
* `instancing_group` (string|null): one of `street_lamp, bollard, kiosk, container, rail, fence, vending, crate, foliage, debris, building_block` (new groups allowed; snake_case). All entries in a group share one instanced batch per LOD tier. `null` = unique mesh (drawn individually).
* `lod_levels`: tiers 0/1/2 with the fixed engine distances **35 / 90 / 200 m**; `glb` paths are relative to the manifest's folder; missing tier → engine uses the next lower tier (LOD2 falls back to a procedural silhouette in WebDemo). `triangles` per tier feeds the triangle budget.
* `tri_count` = LOD0 triangles (same as today's `triangles`). Budgets: street props ≤ 1.5–2k (LOD1 ≤ 400), building kits ≤ 4–6k (LOD1 ≤ 1k), rails/ramps ≤ 1.5k.
* `occluder: true` for buildings/large walls (used for coarse occlusion of props behind them).
* Until these fields exist, WebDemo maps `street_lamp→prop_neon_streetlight`, `container→harbor_container_40ft`, `rail→rail_straight_flat` (LOD0 = GLB, LOD1/2 procedural).

---

## 4. Pod 4 — Rigging & Motion

* **Skeleton (root + 15 bones), names exactly as `WebDemo/game/rider.ts` `RiderRig` and `game/assets.ts` `RIDER_BONES`:**
  `root → hips → chest → head`; `chest → armL → forearmL → handL`; `chest → armR → forearmR → handR`; `hips → thighL → shinL → shoeL`; `hips → thighR → shinR → shoeR`. (`handL/R` are GLB-only; rider.ts has none yet.)
* **Sockets:** `socket_board` (child of `root`, y = 0.06 m; WebDemo re-parents the gameplay board here), `socket_blade_L/R` (shoes), `socket_spraycan_R` (handR), `socket_hat` (head), `socket_jacket`, `socket_accessory_back` (chest) + v1.1 extras `socket_vehicle, socket_broomstaff, socket_grind_L/R, socket_vfx_hand_L/R, socket_vfx_aura`.
* **Root motion:** none — clips are **in place**; `sim.ts` owns root translation/yaw. Vertical body bob uses the `hipY` channel, board motion the `board`/`boardY`/`boardOff` channels (`rigging-motion/animation-clips.ts` Pose superset).
* **Runtime clip ids (rider.ts `pickClip`) and loops:** `idle`(loop) `push`(loop) `coast`(loop) `stride`(loop, blades) `manual`(loop) `jump` `fall`(loop) `trick` `land` `grind`(loop, enter via `grind_snap`) `wall`(loop) `crash`. Spec/Pod 4 ids map onto these via `rig_manifest.json` `"aliases": { "<spec_id>": "<clip_id>" }` (e.g. `push_skate→push`, `cruise→coast`, `air_fall→fall`, `land_clean→land_soft`, `wallride_L→wall_left`, `bail_fall→crash_tumble`).
* **C++ states:** `Game/Animation/AnimationState.h` (`Idle, Walk, Run, Skate, Jump, Fall, Land, Grind, Trick, Spray, Bail`).
* `rig_manifest.json` schema: `{ "version":1, "bones":[{ "name","parent" }], "sockets":[{ "name","parent","offset":[x,y,z] }], "clips":[{ "id","duration","loop","fps" }], "aliases":{}, "transitions":[{ "from","to","seconds" }] }`.

---

## 5. WebDemo architecture
`index.html → main.tsx` (TanStack Router, generated `routeTree.gen.ts`) `→ routes/index.tsx → components/cyber-skate.tsx →` lazy `game/boot.ts mountGame()` (renderer, scene, loop) using `sim.ts` (physics/tricks), `rider.ts` (procedural rig), `assets.ts` (manifests, GLB/texture/audio loaders, rider GLB binding), `audio.ts` (CyberSkateAudio), `world/` (streaming + culling + LOD + instancing). Commands: `npm run dev | build | typecheck | verify`.

---

## 6. Large world: streaming, culling, instancing, LOD (VISION_AND_SPECS §2D)

| Setting | C++ `Engine/World/WorldStreaming.h` | WebDemo `game/world/config.ts` |
|---|---|---|
| Cell size | `StreamingSettings::cellSize = 100` m | `WORLD.cellSize = 100` |
| Active set | 3×3 ring (`loadRing=1`) + look-ahead cell (`velocity × 1.5 s`) | same |
| Unload | Chebyshev distance > 2 cells (hysteresis), ≤ 4 unloads/frame, `OnChunkUnloaded` releases colliders/GPU slots | `ChunkStreamer.onUnload` |
| Hitch budget | ≤ 2 chunk loads per frame (`maxLoadsPerFrame`) | same |
| Culling | chunk AABB vs frustum → per-instance distance → sphere vs frustum → coarse occlusion (ray vs ≤ 16 nearby `occluder` boxes) | same order (THREE.Frustum, Ray) |
| LOD | `LodDistances{35, 90, 200}`, cull > 200 m (distance minus bounding radius) | `WORLD.lod`, fog `#10151F` 38→200 m, camera far 210 m |
| Instancing | `InstanceBatch{prototype, lod, first, count}` per visible prototype×tier; draw calls = `parts` per batch (non-instanced prototypes: per instance) | one `THREE.InstancedMesh` per kind×tier×part, fixed capacity, `DynamicDrawUsage`, `frustumCulled=false` |
| Budgets | 250 draw calls / 1M tris (`WorldBudgets`, `WorldFrameStats::withinBudget`) | 150 / 350k (`stats.withinBudget`, from `renderer.info`) |
| Zero GC | all scratch reserved in `Finalize()`; `ScratchCapacity()` constant (tested) | SoA typed arrays + pre-allocated Matrix4/Quaternion/Sphere/Box3/Ray; no per-frame allocation |
| Integration | `ZoneManager::Streaming()`, `UpdateStreaming()`; `Application::StreamWorld()` each step | `mountWorld(scene)` in `boot.ts`, `city.update(camera, sim.x, sim.z, sim.vx, sim.vz, renderer.info)` per frame; debug handle `window.__cyberskateWorld` |

**Verified (Dec 11, 4:55 PM EST):**
* C++ `engine_smoke`: 16,400-instance 2×2 km city, 60 s traversal at 30 m/s → ≤ 12 resident chunks, ≤ 2 loads/frame, ≤ 23 draw calls, ≤ 9.7k tris, worst update+cull 0.05–0.3 ms, zero scratch growth, LOD0/1/2 all exercised, frustum/distance/occlusion culling asserted.
* WebDemo (headless Chrome/SwiftShader, playing): 61–71 draw calls (incl. rider + lot), 5–6k visible tris, 15 resident chunks, heap flat 20–23 MB, zero console errors; streamer traversal over 1.2 km: ≤ 2 loads/frame, ≤ 13 resident of 169 chunks, 48 unloads. The GPU cannot be timed in headless CI, so 60 FPS still needs a check on real hardware.
* The C++ software renderers (X11/GDI/headless) do not draw props yet: `InstanceBatch` is the draw list that a GPU backend (GL/Vulkan, instanced draws) will consume.

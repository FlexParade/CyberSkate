# CyberSkate — Gameplay Progress (Lead Gameplay Engineer, Pod 1)

**Last update:** Fri Dec 11, 2026, 5:12 PM ET. **Status:** gameplay systems complete in C++ and WebDemo, with matching behaviour. All verification is green.

## Delivered
1. **Shared gameplay core.** C++ `Game/Gameplay/*` and TS `WebDemo/game/gameplay/*` cover: tricks (30), combos, manual and grind balance, graffiti and territory, rep tiers, police heat, chase and busts, pedestrians, rival races and retags, 12 missions (DT_01–06, HB_01–06), the event bus and the HUD state.
2. **Rider physics integration.** The C++ `Game` host drives `GameplaySession` from `Player`/`RiderPhysics` and syncs save, autosave and population. WebDemo `sim.ts` hands combos, landings, missions and bails to the session.
3. **P0 fix (TECH §1.4.1).** `sim.ts` auto-grind no longer re-attaches to the rail end it just left. It ignores rail hits within `RAIL_END_EPS=0.02` of either end unless grind is held, and applies a 0.35 s per-rail re-attach cooldown. Regression test: before the fix it fails with "re-attached 86 times"; it now passes.
4. **§2E rival factions.** 4 factions in `Game/AI/FactionData.h` / `factions.ts`, plus a new `FactionSystem` in both languages. Squads are 1 leader + 3 instanced members and have encounters, 4 challenge types, hostility, respect and hunt/knockdown. Also: `RivalCrewAI` (squad brain), `PopulationManager` squad spawns and instancing counts, `Game` event wiring, and the WebDemo `rivalSquads.ts` (leader mesh + `InstancedMesh`×3) plus a HUD challenge line.
5. **Roster (QA P1-1…P1-4, P1-6).**
   - `EquipmentType` gains CyberBoard, Motorcycle, EBike, GrindShoes and Broomstaff, plus a gear-class map.
   - `CharacterRoster.h` now has 12 riders incl. **Zeno**, with gear, tag, palette and archetype. `CharacterDatabase` loads all 12; lookup is case-insensitive, so `CHROM` still works.
   - WebDemo: `roster.ts` + `characterSwitch.ts`. **C** cycles riders and swaps in the studio GLB, falling back to a palette tint. **R** cycles only the gear that rider owns.
6. **Streaming hooks (TECH §1.4.4).** `Game/World/GameplayStreaming.*` adds district placements (tag spots, paint shops, checkpoints, 6 squad leaders + 18 instanced members) to `ZoneManager::Streaming()`. It creates colliders on `OnChunkLoaded` and releases them on `OnChunkUnloaded`. `Game::Update` streams around the rider.
7. **Animation alignment.** `AnimationController` clip ids now use Pod 4 ids (`idle, push, coast, jump, fall, land_soft, grind_snap, spray, crash_tumble`). Locked blends: 0.06 s rail snap, 0.08 s land.
8. **Spray in the WebDemo.** **G** (gamepad LB) is passed to `step(..., spray)`.

## Files (created ★ / updated ✎) under `code/`
- ★ `Game/Gameplay/{GameplayTypes.h, GameplayEvents.h, TrickCatalog.*, ComboEngine.*, BalanceMeter.*, DistrictContent.*, GraffitiSystem.*, PoliceSystem.*, PedestrianSystem.*, RivalSystem.*, FactionSystem.*, MissionSystem.*, GameplaySession.*}`
- ★ `Game/World/GameplayStreaming.{h,cpp}`, `Game/AI/{CivilianAI,RivalCrewAI,ZoneAI}.cpp`, `Game/Tricks/{ManualSystem,TrickInputBuffer}.cpp`
- ✎ `Game/AI/{FactionData.h, RivalCrewAI.h, PoliceAI.*, NPCController.*, CivilianAI.h, ZoneAI.h}`, `Game/World/{PopulationManager.*, GraffitiManager.*}`, `Game/Player/{EquipmentType.h, CharacterRoster.h, CharacterData.h, CharacterDatabase.*, PlayerInputController.*}`, `Game/Physics/{Collider.h, Collider.cpp}`, `Game/Animation/AnimationController.*`, `Game/Tricks/{ComboSystem.*, TrickManager.*, TrickDatabase.cpp}`, `Game/{Game.h, Game.cpp}`, `src/MissionManager.*`
- ★ `WebDemo/game/gameplay/*.ts` (13 modules incl. `factions.ts`), `WebDemo/game/{roster.ts, rivalSquads.ts, characterSwitch.ts}`; ✎ `WebDemo/game/{sim.ts, boot.ts}` (gameplay parts only)
- ★ Tests: `tests/gameplay/scenario_runner.cpp`, `tests/gameplay/scenarios/01…09*.txt` (new `09_factions.txt`), `tests/gameplay/game_smoke.cpp`, `WebDemo/tests/{gameplay.test.ts, scenarioRunner.ts}`
- Not touched (TD-owned): `Engine/**`, `CMakeLists.txt`, `Makefile`, `BUILD.md`, `code/build/`, WebDemo scaffolding, `assets.ts`, `audio.ts`, `game/world/**`.

## Verification (Dec 11, 5:05–5:10 PM ET)
| Check | Command | Result |
|---|---|---|
| Fresh CMake Release build (TD targets `cyberskate_core`, `CyberSkate`, `cyberskate_engine_smoke`, `cyberskate_scenario_runner`, + `cyberskate_roster_parity`, `cyberskate_skinning_animation`) | `cmake -S code -B <dir> && cmake --build <dir> -j` | builds clean, 0 warnings |
| ctest | `ctest --test-dir <dir>` | **12/12 pass** (incl. auto-registered `scenario_09_factions`) |
| Engine self-check | `<dir>/cyberskate --check` | exit 0 |
| C++ host smoke (Game + squads + roster + streaming) | `tests/gameplay/game_smoke.cpp` linked to `libcyberskate_core.a` | **20/20 checks pass** (DT_01 completes; 2 squads = 2 leaders + 6 instanced; Zeno; colliders 18 loaded → released on Downtown→Harbor) |
| C++ ↔ TS parity | `/workspace/lead-gameplay/parity.sh` | **9/9 scenarios byte-identical** |
| WebDemo gameplay suite | `CYBERSKATE_SCENARIO_RUNNER=… node --test tests/gameplay.test.ts` | **21/21 pass** (P0 rail exit, 4 factions, 1+3 squads, squad layer InstancedMesh×3, Zeno roster, parity) |
| TypeScript | `npx tsc --noEmit` | 0 errors |
| Prettier / Vite build / TD verifier | `npx prettier --check …`, `npx vite build`, `npm run verify` | clean / built / **PASS** |

## Dependencies & open items
- **TD:** (a) optionally add `tests/gameplay/game_smoke.cpp` as a ctest target (needs X11 or headless link like engine_smoke). (b) `Application` (the `--check` runtime) still uses the legacy `ComboSystem`; adopting `GameplaySession` + `GameplayStreaming` in `Step()` would put the full gameplay into the engine runtime. (c) `WorldStreamer` keeps a single `OnChunkLoaded`/`OnChunkUnloaded` callback, so if the engine also needs one, please make these multicast.
- **Pod 3:** 8 rival meshes (`npc_rival_<faction>_{leader,member}.glb`). Rail/ramp/wall metadata per gameplay-specs §3.1.
- **Pod 2:** faction badges `ui_badge_<faction>`, decals `gfx_rival_<faction>_tag`, a Harbor mural, and the requested SFX (balance_warn, paint_empty/refill, ped_scream, crowd_cheer, mission_failed, timer_tick, rival_retag, rival_hunt_alert, faction taunts).
- **Pod 4:** wire `MotionFluidityController` into `rider.ts`, and replace `AnimationController::BlendTime/ClipName` with `AnimationClipsData.h` (both Pod 1, next). Trick additive clips are listed in specs §1.2.
- Known gap: there is no bike/motorcycle or broomstaff physics yet (those riders fall back to board physics). C++ street and WebDemo lot geometry differ, so gameplay content is kept within x ±16, z −38…14 in both.

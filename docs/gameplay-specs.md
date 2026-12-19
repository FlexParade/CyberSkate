# CyberSkate — Gameplay Specs (Lead Gameplay Engineer, Pod 1)

**Updated:** Fri Dec 11, 2026, 5:10 PM ET. **Sources:** `VISION_AND_SPECS.md` v1.5 (§2D, §2E), `TECH_INTERFACE_SPECS.md` §1.4, `CHARACTER_ROSTER_SPECS.md`, `RIG_SPEC.md`, `rigging-motion/skeleton-spec.json`, `assets/graffiti/graffiti-manifest.json`, `assets/audio/sfx/`.
**Code of record:** C++ `code/Game/Gameplay/**` and TypeScript mirror `code/WebDemo/game/gameplay/**`. The two are kept 1:1 and checked by `tests/gameplay/scenarios/*.txt`, whose C++ and TS traces must match byte for byte.

IDs in this document (events, clip ids, decal ids, faction ids, model paths) are the contract with the other pods. If you need one changed, tell Pod 1. Do not rename on your side only.

---

## 0. Architecture (all pods)

| Layer | C++ | WebDemo |
|---|---|---|
| Shared deterministic gameplay core | `Game/Gameplay/` — `GameplaySession`, `TrickCatalog`, `ComboEngine`, `BalanceMeter`, `GraffitiSystem`, `PoliceSystem`, `PedestrianSystem`, `RivalSystem`, **`FactionSystem`**, `MissionSystem`, `DistrictContent`, `GameplayEvents` | `game/gameplay/*.ts`, same names, camelCase |
| Rider physics host | `Game/Player/*`, `Game/Physics/RiderPhysics` (street z 12…−280) | `game/sim.ts` (lot ±42 m, rails/ramps/walls) |
| Faction data | `Game/AI/FactionData.h` | `game/gameplay/factions.ts` (`FACTIONS`) |
| Roster | `Game/Player/CharacterRoster.h`, `CharacterDatabase.cpp`, `EquipmentType.h` | `game/roster.ts`, `game/characterSwitch.ts` |
| Rendering hooks | `Game/World/PopulationManager` (squad spawns), `Game/World/GameplayStreaming` (placements + colliders) | `game/rivalSquads.ts` (leader mesh + `InstancedMesh`×3), `boot.ts` |

Every frame the host sends `RiderSnapshot{pos, speed, mode}` and `GameplayInput{steer, spray}`. It then drains `GameplayEvent{time, type, id, value}` and reads the `HudState`. Rider modes are `ground | air | grind | wall | manual | bail`.

---

## 1. Rigging & Motion Pod (Pod 4)

### 1.1 State machine → base clips (Pod 4 clip ids, `rigging-motion/animation-clips.ts`)
| `AnimationState` (C++) / sim mode | Base clip | Enter blend (s) |
|---|---|---|
| Idle | `idle` | 0.18 |
| Walk / Run | `walk` / `push` (stride on blades: `stride`) | 0.18 |
| Skate (cruise) | `coast` (`coast_tuck` at boost, `powerslide` when slip > 0.45) | 0.18 |
| Jump | `jump` (pop) | 0.08 |
| Fall | `fall` | 0.18 |
| Land | `land_soft` (`land_heavy` when landing speed > 14 m/s or drop > 2 m) | **0.08 locked** |
| Grind | `grind_snap` → grind loop | **0.06 locked** |
| Trick (air) | `jump` + additive trick layer (`TrickDef.clip`, §1.2) | 0.10 |
| Wall ride | `wallride_loop` (banked wall L/R) | 0.12 |
| Manual | `manual_tail` / `manual_nose` | 0.12 |
| Spray | `spray` | 0.20 |
| Bail | `crash_tumble` → `crash_getup` | 0.06 in, 0.35 out |
| Mission / challenge won | `celebrate` | 0.18 |

The C++ source is `Game/Animation/AnimationController.cpp` (`BlendTime`, `ClipName`). The locked values (0.06 snap, 0.08 land) match Pod 4's `blend-curves.ts`. Planned next step: replace this table with `MotionData::FindTransition`/`FindClip` from `AnimationClipsData.h`.

### 1.2 Trick catalog → additive clip ids (`TrickCatalog.cpp` / `tricks.ts`)
| id | display | category | base | diff | clip | gear |
|---|---|---|---|---|---|---|
| ollie / nollie / transfer | OLLIE / NOLLIE / TRANSFER | special | 100/120/150 | 1.0/1.0/1.2 | `trick_ollie` / `trick_nollie` / `trick_transfer` | any / board / any |
| kickflip, heelflip, shuvit, 360_flip, laser_flip, impossible | … | flip | 200, 260, 180, 480, 480, 420 | 1.0 | `flip_kickflip`, `flip_heelflip`, `flip_shuvit`, `flip_360flip`, `flip_laserflip`, `flip_impossible` | board |
| indy, melon, stalefish, method, japan, mute_grab | … | grab | 220, 240, 300, 320, 350, 260 | 1.0 | `grab_indy`, `grab_melon`, `grab_stalefish`, `grab_method`, `grab_japan`, `grab_mute` | any/any/board/board/any/blades |
| spin_180…spin_720 | 180 / 360 / 540 / 720 | spin | 300, 750, 1100, 1500 | 1.0 | `spin_180` … `spin_720` (procedural yaw ok) | any |
| grind_5050, boardslide, crooked, smith | GRIND … | grind | 250, 280, 320, 340 | 1.5–1.7 | `grind_5050`, `grind_boardslide`, `grind_crooked`, `grind_smith` | board |
| soul, royale, makio | … | grind | 260, 300, 340 | 1.5–1.7 | `grind_soul`, `grind_royale`, `grind_makio` | blades |
| manual, nose_manual | MANUAL / NOSE MANUAL | manual | 120, 160 | 1.0/1.1 | `manual_balance` (=`manual_tail`), `manual_nose` | any / board |
| wallride, wallie | WALL / WALLIE | wallride | 400, 300 | 2.0/1.5 | `wallride_loop`, `wallride_wallie` | any |

How tricks are selected from input: the steer axis at the press picks the trick, with a 0.35 threshold (left / neutral / right → flip, grab, grind and manual variants). Spins snap to 180/360/540/720 when within ±30°; anything else is a sloppy landing and a bail.

### 1.3 Attachment, IK and contact hooks
- Sockets come from the canonical rig (`skeleton-spec.json`): the board goes on `socket_board` (root, −0.06 z). Blades go on `socket_blade_L/R` (shoes), and the spray can goes on `socket_spraycan_R` (handR). Hat, jacket and back accessories use their sockets as specified.
- **Foot planting:** while `mode=ground|manual`, plant `shoeL/shoeR` on the board deck (board gear) or the ground (blades). The push foot lifts on the `push_foot_lift` contact.
- **Rail contact:** while `mode=grind`, sim/RiderPhysics snaps the root to the rail line (`railPoint(t)`). IK should keep the board's (or the blade H-block's) contact point on that line. `GRIND_START`/`GRIND_END` bracket the window, and `HudState.balance` (−1…1) drives the balance sway.
- **Manual balance** uses the same `balance` value. A `BALANCE_WARN` event fires at |v| ≥ 0.7, and a bail fires at |v| ≥ 1.
- **Wall ride:** the root is offset 0.42 m from the wall plane, on the side given by `wallSide`. Bank toward the wall.
- **Rival squads (§2E):** a leader gets its own rig profile, and the 3 members share one rig/mesh instanced ×3. The squad state (`patrol | challenge | cooldown | hunt`) maps to clips as follows: patrol → `coast`/`push`, challenge → `celebrate` taunt on start, then `coast`; hunt → `push` at 9–11 m/s; knockdown → the rider plays `crash_tumble`.

---

## 2. Assets Pod (Pod 2: Art & UI, Audio)

### 2.1 HUD state (`GameplaySession::Hud()` / `session.hud()`)
`score, comboPot, multiplier (1–10), comboTimer (0–5 s bank window), comboLine, balance (−1..1), balancing, paint (0–100 %), sprayProgress (0–1), sprayTarget (spot id), heat (0–5), rep, repTier (Low/Medium/High/Legend at 0/500/1500/4000), money, mission (HUD line), missionTime, district, territory (0–1)`. For rival challenges (§2E) it also has `rivalFaction, rivalChallenge (trick_battle|race|tag_war|air_battle), rivalProgress, rivalTarget, rivalTime`.
The WebDemo draws the rival line in the trick slot when no combo is showing. It still needs faction badge art (§2.3).

### 2.2 Events → SFX / music (files in `assets/audio/sfx/`)
| Event | id / value | SFX (existing file) | Notes |
|---|---|---|---|
| `TRICK` | trick name / points | `trick_flip` (flip), `air_whoosh` (spin/grab) | |
| `COMBO_START` / `COMBO_EXTEND` | — / multiplier | `combo_up` | music intensity layer = multiplier |
| `COMBO_BANKED` | line / points | `combo_bank` | |
| `COMBO_LOST`, `BAIL` | — | `combo_break` + `bail` | |
| `AIR_START` / `LAND` | — / speed | `jump` / `land` (`land_heavy` > 14 m/s) | |
| `GRIND_START` / `GRIND_END` | — / speed | `rail_land` + loop `grind_loop` (blades: `grind_shoe_spark`) | stop the loop on END |
| `WALLRIDE_START/END` | | loop `wallride_loop` | |
| `MANUAL_START/END`, `BALANCE_WARN` | | *(request)* `balance_warn` | |
| `SPRAY_START` / `SPRAY_PROGRESS` / `SPRAY_CANCEL` / `SPRAY_COMPLETE` | spot id | `spray_can_shake` → loop `graffiti_spray_loop` → `graffiti_tag_complete` | |
| `DECAL_PLACE` | decal id / aspect | — | the projection trigger (§2.3) |
| `PAINT_EMPTY` / `PAINT_REFILL` | | *(request)* `paint_empty`, `paint_refill` | |
| `TERRITORY_CHANGED/CAPTURED/LOST` | district / control | `territory_captured` | |
| `REP_TIER_UP`, `MISSION_UNLOCKED`, `DISTRICT_UNLOCKED` | | `unlock` | |
| `RIVAL_RETAG` | spot id | *(request)* `rival_retag` | |
| `CRIME`, `HEAT_UP`, `HEAT_DOWN` | reason / level | `police_suspicious` (1) / `police_alert` (≥2) | music: chase layer while heat ≥ 1 |
| `CHASE_START` / `CHASE_ESCAPED` / `BUSTED` | | loop `police_siren_loop` / `police_escape` / `police_caught` | |
| `PED_PANIC` / `PED_HIT` / `PED_CHEER` | ped id | *(request)* `ped_scream` / `land_heavy` / `crowd_cheer` | |
| `MISSION_START`, `OBJECTIVE_PROGRESS`, `OBJECTIVE_COMPLETE`, `CHECKPOINT`, `MISSION_COMPLETE`, `MISSION_FAILED`, `TIMER_WARNING` | mission id | `mission_start`, —, `objective_complete`, `objective_complete`, `mission_complete`, *(request)* `mission_failed`, *(request)* `timer_tick` | |
| `RIVAL_RACE_START`, `RACE_CHECKPOINT`, `RIVAL_DEFEATED`, `RIVAL_WON` | rival id | `mission_start`, `objective_complete`, `mission_complete`, `combo_break` | |
| **§2E** `SQUAD_SPAWN` / `SQUAD_DESPAWN` | faction / 4 | — | |
| `FACTION_ENCOUNTER`, `FACTION_OBSERVE`, `FACTION_RESPECT` | faction / hostility or rep | *(request)* per-faction taunt `vo_<faction>_taunt` | |
| `FACTION_CHALLENGE` / `FACTION_PROGRESS` | faction / target, progress | `mission_start` / `combo_up` | music: faction stinger |
| `FACTION_CHALLENGE_WON` / `FACTION_CHALLENGE_LOST` | faction / reward money, new hostility | `mission_complete` / `combo_break` | |
| `FACTION_HOSTILITY`, `FACTION_HUNT`, `FACTION_KNOCKDOWN` | faction / hostility | —, *(request)* `rival_hunt_alert`, `bail` | |

### 2.3 Graffiti decals (projection: `graffiti-manifest.json` → 256 px/m, polygonOffset, radial reveal driven by `sprayProgress`)
| Size class | Spray time | Paint | Rep / $ / style | Footprint target (px, aspect) |
|---|---|---|---|---|
| tag | 1.2 s | 15 % | 25 / $50 / 10 | 1024×512 (2:1) |
| throwup | 2.0 s | 30 % | 60 / $100 / 25 | 2048×1024 (2:1) |
| piece | 3.5 s | 50 % | 120 / $200 / 50 | 4096×1024 (4:1) |
| mural | 6.0 s | 80 % | 250 / $400 / 100 | 4096×2048 (2:1) |
Art is fitted into the footprint ("contain") and keeps its own aspect ratio. Each spot is mapped to a decal Art has already delivered:
`DT_WALL_01→gfx_chrom_tag`, `DT_WALL_02→gfx_boost`, `DT_ALLEY_01→gfx_no_rules`, `DT_BILLBOARD_01→gfx_skate_or_die_downtown`, `DT_POLICE_HQ→gfx_take_back_the_block_mural`, `HB_CONTAINER_01→gfx_no_limits_harbor`, `HB_CONTAINER_02→gfx_sk8_or_die`, `HB_CRANE_01→gfx_harbour_district`, `HB_WAREHOUSE_01→gfx_wildstyle_orange_lime` (placeholder: **please deliver a Harbor mural**), `HB_CUSTOMS_01→gfx_rebirth`.
**§2E requests:** per-faction decals `gfx_rival_<faction>_tag` and HUD badges `ui_badge_<faction>` for `volt_kings, tide_breakers, rust_reapers, sky_saints`, in the colorways listed in §4. Rider tags come from `roster.ts`; Zeno's is `zeno_tag` (delivered).

---

## 3. 3D Models Pod (Pod 3: Environment & Props, Character & Gear)

### 3.1 Gameplay metadata (district-local metres, +Y up, −Z forward; city offset from `DistrictOrigin`: Downtown (0,0,0), Harbor (0,0,−320), Industrial (320,0,−320), Rooftops (320,0,0))
- **Tag spots** (trigger radius 2.5 m, or 3.0 m for piece/mural). The decal plane faces the open street.
  `DT_WALL_01 tag (10.4,1.2,−4)`, `DT_WALL_02 throwup (10.4,1.6,6)`, `DT_ALLEY_01 tag (−14,1.2,−12) volt_kings`, `DT_BILLBOARD_01 piece (−12,3,−30)`, `DT_POLICE_HQ mural (14,2,−36) restricted`, `HB_CONTAINER_01 throwup (−10,1.4,−8) tide_breakers`, `HB_CONTAINER_02 tag (−10,1.2,4)`, `HB_CRANE_01 piece (6,4,−28)`, `HB_WAREHOUSE_01 mural (14,2.5,−14) tide_breakers`, `HB_CUSTOMS_01 piece (0,2,−38) restricted`.
- **Paint shops** (refill radius 3 m): `DT_PAINT_SHOP (−6,0,8)`, `HB_PAINT_SHOP (8,0,8)`.
- **Checkpoint routes** (radius 4 m): `DT_PLAZA (0,−10)(−12,−24)(10,−34)(12,0)`, `HB_RUN (−8,−6)(−12,−30)(10,−36)(14,−4)(0,6)`.
- **Ped routes:** DT_PED_01…04, HB_PED_01…03 (`DistrictContent.cpp`). Keep them walkable and free of props.
- **WebDemo lot** (`sim.ts`): rails `(-8,0.46,-6)→(-8,0.46,-24)`, `(-8,3.2,-30)→(8,3.2,-30)`, `(18,1.05,-6)→(18,1.05,16)`; ramps `(0,−20) h0 12×7×3.2`, `(−16,8) h90° 10×6×2.2`; wall `(11,0) yaw0 22 m × 4.2 m`.
  **Rail metadata to export:** `rail_start`/`rail_end` empties (or a 2-point polyline) and a `grind_radius` of 0.6. Rail ends must have ≥ 0.02 t of run-out: the P0 fix ignores auto-grind hits inside 2 % of either end unless grind is held, and blocks re-attaching to the rail just left for 0.35 s.
  **Ramps:** a `ramp_heading`, length, width and height. **Wallride surfaces:** a plane with length and height, `wallride=true`.
- **Streaming prototypes** (`Game/World/GameplayStreaming.cpp`): `gameplay_tag_spot`, `gameplay_paint_shop` (instancing_group `paint_shop`), `gameplay_checkpoint` (`checkpoint_ring`), `npc_rival_leader`, `npc_rival_member` (`rival_member`). Colliders are created per ~100 m cell on `OnChunkLoaded` and released on `OnChunkUnloaded`.

### 3.2 Rival faction meshes (§2E; 16-bone canonical humanoid)
| Faction | Leader mesh (unique, ≤ 6k tris) | Member mesh (instanced ×3, ≤ 4k tris) | instancing_group |
|---|---|---|---|
| volt_kings | `models/characters/npc_rival_volt_kings_leader.glb` | `…/npc_rival_volt_kings_member.glb` | `rival_volt_kings_member` |
| tide_breakers | `…/npc_rival_tide_breakers_leader.glb` | `…/npc_rival_tide_breakers_member.glb` | `rival_tide_breakers_member` |
| rust_reapers | `…/npc_rival_rust_reapers_leader.glb` | `…/npc_rival_rust_reapers_member.glb` | `rival_rust_reapers_member` |
| sky_saints | `…/npc_rival_sky_saints_leader.glb` | `…/npc_rival_sky_saints_member.glb` | `rival_sky_saints_member` |
Code refers to them as `Assets/characters/<file>` (the engine resolves that to `models/characters/`). Members must use one material (two at most) so that one `InstancedMesh` draws all 3. Until the meshes exist, the WebDemo draws placeholder capsules in the faction colours.

### 3.3 Rider / gear conventions
- 12 riders: `chrom, talia, inferno, witch, blaze, volt, kira, luna, vex, razor, jinx, zeno`. Meshes are `Assets/characters/<id>.glb`. Gear classes follow `skeleton-spec.json` (Zeno: `inline_skates`, `skateboard`).
- `EquipmentType` → gear class: Skateboard→skateboard, InlineSkates→inline_skates, Heelys/Shoes/GrindShoes→grind_shoes, CyberBoard→cyber_board, Motorcycle→motorcycle, EBike→ebike, Broomstaff→broomstaff.
- WebDemo physics gears: `board` (skateboard, cyber_board) and `blades` (inline_skates, grind_shoes). Bikes and the broomstaff are listed but use the board physics until Pod 1 adds bike physics. The board hangs on `socket_board`, and the procedural board stays gameplay-driven.

---

## 4. Rival crew squads (§2E) — gameplay hooks

| Faction | Home / contested | Colors | Leader | Base hostility | Challenge (target, time) | Reward ($ / rep) | Respect at rep | Patrol / hunt speed |
|---|---|---|---|---|---|---|---|---|
| `volt_kings` Volt Kings | Downtown / — | #b84dff / #f2ff3d | VOLT | 40 | trick_battle (2500 pts, 30 s) | 300 / 150 | 1500 | 4.0 / 9.0 |
| `tide_breakers` Tide Breakers | Harbor / — | #1a8cff / #e8f4ff | TIDE | 55 | race on HB route (beat racer, 60 s) | 400 / 200 | 1500 | 4.5 / 10.0 |
| `rust_reapers` Rust Reapers | Industrial / Harbor | #ff7a1a / #3a3a3a | REAPER | 75 | tag_war (1 tag, 40 s) | 350 / 180 | 2500 | 3.5 / 9.5 |
| `sky_saints` Sky Saints | Rooftops / Downtown | #ff3dd2 / #f0f0f0 | HALO | 30 | air_battle (3 landings, 25 s) | 250 / 120 | 1000 | 5.0 / 11.0 |

- **Spawning:** `FactionSystem::SetDistrict` spawns one squad for each faction whose home or contested district is the current one (Downtown: volt_kings + sky_saints; Harbor: tide_breakers + rust_reapers), and emits `SQUAD_SPAWN [faction] 4`. Each squad is `members[0]` = the leader (`instanceIndex −1`, `leaderModel`) plus `members[1..3]` (`instanceIndex 0..2`, shared `memberModel`). Members hold wedge formation slots (−1.4, +1.4), (+1.4, +1.4), (0, +2.8) in leader space (right, back).
- **Behaviour:**
  - The squad patrols its loop.
  - When the rider comes within 8 m, no story mission is running and the 20 s cooldown has passed, it emits `FACTION_ENCOUNTER`. What happens next:
    - rep ≥ respectRep → `FACTION_RESPECT`;
    - hostility < 25, or another challenge is already running → `FACTION_OBSERVE`;
    - otherwise → `FACTION_CHALLENGE`.
  - **Win:** money and rep are paid out and hostility drops by 30.
  - **Loss:** hostility rises by 15, and the faction retags one of the player's walls in that district (`RIVAL_RETAG`).
  - Tagging in the squad's district adds +5 hostility, and capturing the territory adds +10.
  - At hostility ≥ 90 the leader **hunts** the rider. Contact within 1.2 m while grounded emits `FACTION_KNOCKDOWN`, requests a bail and lowers hostility by 20.
  - A story mission that starts during a non-race challenge forfeits that challenge.
- **C++ hosts:** `Game` forwards `SQUAD_SPAWN/DESPAWN`, `FACTION_HOSTILITY` and `REP_TIER_UP` to `PopulationManager` (`SpawnRivalSquad`, `GetRivalLeaderCount`, `GetInstancedRivalMembers`, `GetRivalInstanceBatches`). `RivalCrewAI(FactionData)` maps hostility and rep to a mood: observe < 25 ≤ challenge < 60 ≤ defend < 90 ≤ chase, and respect once rep ≥ respectRep.
- **WebDemo:** `mountRivalSquads(scene)` draws one leader group and one `THREE.InstancedMesh` (count 3, `DynamicDrawUsage`) per squad, plus a challenge ring that pulses during challenge or hunt. That is 2 draw calls per squad, within the §2D budget. Debug handle: `window.__cyberskateSquads.stats()`.

## 5. Controls (WebDemo)
WASD/arrows to ride, Space jump, E grind/manual, F trick, Shift boost. New in this pass: **G spray** (gamepad LB), **C cycle rider** (12, incl. Zeno), and **R cycle the rider's own gear**. Q switches stance.

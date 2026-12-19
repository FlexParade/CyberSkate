# CyberSkate — Audio Spec & Integration Guide

**Owner:** Audio Director (Pod 2: Assets) · **For:** Full Code pod (Technical Director, Lead Gameplay Engineer)
**Source of truth:** `/workspace/CyberSkate/CyberSkate-full-source.txt` · event contract `code/Game/Gameplay/GameplayEvents.h`
**Last updated:** 2026-12-11 (EST)

## 1. What's in `assets/audio/`

| path | what |
|---|---|
| `assets/audio/sfx/*.wav/.ogg` | 54 SFX (one-shots + seamless loops) |
| `assets/audio/music/*.wav/.ogg` | 6 seamless 8-bar music themes (stereo) |
| `assets/audio/ambient/*.wav/.ogg` | 5 seamless 12 s district ambient beds (stereo) |
| `assets/audio/audio-manifest.json` | machine-readable manifest: id, path, oggPath, category/bus, loop, volume, pitchVariance, cooldownMs, durationSec, frames, sampleRate, channels, proceduralPreset, triggers, districts, cueAliases, characterStingers |
| `assets/audio/CyberSkateAudio.js` | zero-dependency WebAudio engine (procedural synth for every id + hybrid sample playback) |
| `assets/audio/generate_audio.py` | deterministic numpy renderer for all files (+ manifest); `python3 generate_audio.py` |
| `assets/audio/verify_audio.py` | QA: headers, duration, RMS, clipping, manifest paths, JS syntax, JS id coverage |

**Format:** 16-bit PCM WAV, 44.1 kHz, peak-normalised to −1 dBFS (no clipped samples). SFX mono (siren + monorail stereo), music/ambient stereo.
**Web build:** every file also has an `.ogg` (Vorbis q5) — 3.7 MB total vs 32.6 MB WAV. Ship `.ogg` to the browser (the engine auto-picks ogg when `canPlayType` allows, else wav); C++ can use the `.wav`.
**Loops:** rendered circularly (integer-cycle oscillators, circular FFT filtering, wrapped note/reverb tails) → sample-accurate seamless loops; set `loop=true`, no crossfade needed. Music loops are exactly 8 bars (32 beats).

## 2. Districts (4 core + WebDemo start lot)

| district | music | ambient | default roll | default rail | prop SFX |
|---|---|---|---|---|---|
| **Neon Downtown** (`downtown`) | `theme_downtown` | `ambient_downtown_loop` | `wet_roll_loop` | `grind_loop` | `monorail_pass` |
| **Harbor District** (`harbor`) | `theme_harbor` | `ambient_harbor_loop` | `board_roll_loop` | `grind_loop` | — |
| **Industrial Zone** (`industrial`) | `theme_industrial` | `ambient_industrial_loop` | `board_roll_loop` | `grind_pipeline_loop` | `steam_vent` |
| **Rooftops District** (`rooftops`) | `theme_rooftops` | `ambient_rooftops_loop` | `board_roll_loop` | `grind_cable_loop` | `air_whoosh` |
| **Night-Market Lot (WebDemo start)** (`nightmarket`) | `theme_downtown` | `ambient_nightmarket_loop` | `board_roll_loop` | `grind_loop` | — |

Musical direction: Downtown 128 BPM A-minor neon synthwave / cyber-pop (four-on-floor, sidechained pads, up-down arp, hook lead) + rain-slicked ambient with monorail pass-bys; Harbor 118 BPM laid-back sunset breakbeat (Fmaj7–Em7–Dm7–Cmaj7, swing, foghorn & crane chains); Industrial 124 BPM gritty broken electro (A-minor/Phrygian, square bass, metallic resonance hits, steam bursts); Rooftops 136 BPM uplifting cyber-trance (D-major lift, 3-octave up-down arp, soaring lead, blimp & high-altitude wind); Chase 142 BPM E-minor pursuit; Menu 100 BPM C-minor atmospheric.

## 3. Sound IDs (65 total)

### SFX
| id | file (wav / ogg) | loop | dur s | ch | vol | pitch± | cooldown ms | trigger hooks |
|---|---|---|---|---|---|---|---|---|
| `jump` | `sfx/jump.wav` / `sfx/jump.ogg` |  | 0.450 | 1 | 0.9 | 0.06 | 80 | WebDemo sim.ts sim.fx="jump" -> boot.ts playFx(sim.fx); C++ StreetDemo::Jumped() / Application::Step checkJump |
| `land` | `sfx/land.wav` / `sfx/land.ogg` |  | 0.700 | 1 | 0.95 | 0.05 | 90 | WebDemo audio.ts playFx("land") (sim mode air->ground edge); C++ Player::ConsumeLanded() / demo.Landed() / LandingSystem |
| `grind_loop` | `sfx/grind_loop.wav` / `sfx/grind_loop.ogg` | yes | 2.000 | 1 | 0.75 | 0.0 | 0 | WebDemo sim.mode==="grind" (sim.fx="spark" each frame); C++ Player::ConsumeGrind() start; RiderPhysics grind state; GrindPhysics.h |
| `rail_land` | `sfx/rail_land.wav` / `sfx/rail_land.ogg` |  | 0.600 | 1 | 0.85 | 0.05 | 120 | WebDemo sim.mode enters "grind"/"wall"; C++ Player::ConsumeGrind() / RailCollider contact |
| `rail_spark` | `sfx/rail_spark.wav` / `sfx/rail_spark.ogg` |  | 0.350 | 1 | 0.5 | 0.12 | 140 | WebDemo sim.fx==="spark" (optional, rate-limited by cooldown); C++ GrindPhysics sparks / particle burst |
| `wallride_loop` | `sfx/wallride_loop.wav` / `sfx/wallride_loop.ogg` | yes | 2.000 | 1 | 0.7 | 0.0 | 0 | WebDemo sim.mode==="wall"; C++ Player::ConsumeWall() / WallRideDetector |
| `bail` | `sfx/bail.wav` / `sfx/bail.ogg` |  | 1.500 | 1 | 1.0 | 0.04 | 400 | WebDemo sim.ts bailCombo() sets sim.fx="bail"; C++ PlayerHealth damage / PlayerState crash ("crash"/"fall" clips) |
| `boost` | `sfx/boost.wav` / `sfx/boost.ogg` |  | 1.400 | 1 | 0.9 | 0.03 | 300 | WebDemo sim.boosting rising edge (audio.ts playFx("boost")); C++ StaminaSystem boost / PHYSICS.boostSpeed |
| `graffiti_spray` | `sfx/graffiti_spray.wav` / `sfx/graffiti_spray.ogg` |  | 1.900 | 1 | 0.8 | 0.03 | 500 | C++ SprayFlow: Hold Spray -> Aim -> Confirm Tag -> Graffiti Placed (one-shot full tag); GraffitiManager / SprayTool.h |
| `graffiti_spray_loop` | `sfx/graffiti_spray_loop.wav` / `sfx/graffiti_spray_loop.ogg` | yes | 2.000 | 1 | 0.6 | 0.0 | 0 | C++ SprayTool while spray button held (PaintTank drains) |
| `graffiti_tag_complete` | `sfx/graffiti_tag_complete.wav` / `sfx/graffiti_tag_complete.ogg` |  | 1.400 | 1 | 0.8 | 0.0 | 300 | C++ GraffitiManager tag placed (GraffitiState -> PlayerOwned); Mission objective "Spray the wall" |
| `police_siren_loop` | `sfx/police_siren_loop.wav` / `sfx/police_siren_loop.ogg` | yes | 4.000 | 2 | 0.6 | 0.0 | 0 | C++ PoliceAI::BeginChase() / AlertLevel >= Wanted; PoliceResponse.txt: Chase Begins |
| `police_alert` | `sfx/police_alert.wav` / `sfx/police_alert.ogg` |  | 1.700 | 1 | 0.9 | 0.0 | 1500 | C++ PoliceAI::DetectPlayer()/IncreaseAlert() -> Wanted; Player::TaggedRestrictedArea() |
| `police_suspicious` | `sfx/police_suspicious.wav` / `sfx/police_suspicious.ogg` |  | 0.600 | 1 | 0.7 | 0.0 | 1500 | C++ AlertLevel::Suspicious (PoliceResponse.txt: Warning) |
| `police_escape` | `sfx/police_escape.wav` / `sfx/police_escape.ogg` |  | 2.200 | 1 | 0.85 | 0.0 | 2000 | C++ PoliceAI::EndChase() escape branch (PoliceResponse.txt: Escape -> Reward); Mission "Escape Police" |
| `police_caught` | `sfx/police_caught.wav` / `sfx/police_caught.ogg` |  | 1.600 | 1 | 0.9 | 0.0 | 2000 | C++ PoliceResponse.txt: Caught -> Penalty |
| `trick_flip` | `sfx/trick_flip.wav` / `sfx/trick_flip.ogg` |  | 0.400 | 1 | 0.7 | 0.08 | 60 | WebDemo sim.pending set (OLLIE/KICKFLIP/HEELFLIP/SHUVIT/LASER FLIP); C++ TrickManager / TrickInputBuffer |
| `trick_complete` | `sfx/trick_complete.wav` / `sfx/trick_complete.ogg` |  | 0.600 | 1 | 0.7 | 0.0 | 60 | WebDemo linkTrick() (trickCount++); C++ ComboSystem::AddTrick() |
| `combo_up` | `sfx/combo_up.wav` / `sfx/combo_up.ogg` |  | 0.280 | 1 | 0.6 | 0.0 | 40 | WebDemo linkTrick() multiplier++ (pitch = 2^(mult/12)); C++ ComboSystem::GetMultiplier() increase / HUD::SetCombo |
| `combo_bank` | `sfx/combo_bank.wav` / `sfx/combo_bank.ogg` |  | 1.100 | 1 | 0.8 | 0.0 | 300 | WebDemo endCombo() (comboTimer expired, combo banked); C++ ComboSystem::Reset() after landing |
| `combo_break` | `sfx/combo_break.wav` / `sfx/combo_break.ogg` |  | 0.700 | 1 | 0.75 | 0.0 | 300 | WebDemo bailCombo() (trickName "BAIL") |
| `board_roll_loop` | `sfx/board_roll_loop.wav` / `sfx/board_roll_loop.ogg` | yes | 2.000 | 1 | 0.55 | 0.0 | 0 | WebDemo sim.mode==="ground" && gear==="board", gain/rate from sim.speed; C++ Player::GetSpeed() |
| `blades_roll_loop` | `sfx/blades_roll_loop.wav` / `sfx/blades_roll_loop.ogg` | yes | 2.000 | 1 | 0.5 | 0.0 | 0 | WebDemo sim.mode==="ground" && gear==="blades" |
| `push` | `sfx/push.wav` / `sfx/push.ogg` |  | 0.400 | 1 | 0.6 | 0.1 | 250 | WebDemo sim.pushing rising edge; C++ PlayerMovement push |
| `gear_switch` | `sfx/gear_switch.wav` / `sfx/gear_switch.ogg` |  | 0.500 | 1 | 0.7 | 0.0 | 200 | WebDemo ControlState.gear change (board <-> blades); C++ EquipmentSlots / EquipmentType |
| `ui_click` | `sfx/ui_click.wav` / `sfx/ui_click.ogg` |  | 0.060 | 1 | 0.5 | 0.02 | 30 | C++ MainMenu / PauseMenu button press; WebDemo UI buttons |
| `ui_hover` | `sfx/ui_hover.wav` / `sfx/ui_hover.ogg` |  | 0.080 | 1 | 0.3 | 0.02 | 30 | Menu focus change |
| `ui_confirm` | `sfx/ui_confirm.wav` / `sfx/ui_confirm.ogg` |  | 0.350 | 1 | 0.6 | 0.0 | 60 | C++ MainMenu::StartGame() / OpenSettings confirm; WebDemo begin() |
| `ui_back` | `sfx/ui_back.wav` / `sfx/ui_back.ogg` |  | 0.300 | 1 | 0.55 | 0.0 | 60 | Settings/Pause back |
| `pause_open` | `sfx/pause_open.wav` / `sfx/pause_open.ogg` |  | 0.450 | 1 | 0.6 | 0.0 | 150 | C++ PauseMenu::Open(); WebDemo Pause button |
| `pause_close` | `sfx/pause_close.wav` / `sfx/pause_close.ogg` |  | 0.450 | 1 | 0.6 | 0.0 | 150 | C++ PauseMenu::Close(); WebDemo Play button |
| `mission_start` | `sfx/mission_start.wav` / `sfx/mission_start.ogg` |  | 1.300 | 1 | 0.8 | 0.0 | 1000 | C++ MissionManager start (e.g. "First Run", "Welcome To Neon District") |
| `objective_complete` | `sfx/objective_complete.wav` / `sfx/objective_complete.ogg` |  | 0.900 | 1 | 0.8 | 0.0 | 300 | C++ Application::CompleteNamed("Move forward"|"Jump the ramp"|"Grind the rail"|...) |
| `mission_complete` | `sfx/mission_complete.wav` / `sfx/mission_complete.ogg` |  | 2.800 | 1 | 0.9 | 0.0 | 2000 | C++ MissionManager mission complete / Application rewarded=true ("Reach the finish line") |
| `unlock` | `sfx/unlock.wav` / `sfx/unlock.ogg` |  | 1.600 | 1 | 0.8 | 0.0 | 1000 | C++ UnlockManager (UnlockFlow.txt) e.g. reward "New Graffiti Style"; CharacterUnlockData |
| `territory_captured` | `sfx/territory_captured.wav` / `sfx/territory_captured.ogg` |  | 2.400 | 1 | 0.9 | 0.0 | 2000 | C++ Territory / DistrictControl / CrewReputation ("Take Back The Block") |
| `land_heavy` | `sfx/land_heavy.wav` / `sfx/land_heavy.ogg` |  | 1.000 | 1 | 1.0 | 0.04 | 150 | LAND event with value (landing height) >= 2.5 m; C++ Player::LandingHeight() / LandingBonus |
| `grind_concrete_loop` | `sfx/grind_concrete_loop.wav` / `sfx/grind_concrete_loop.ogg` | yes | 2.000 | 1 | 0.7 | 0.0 | 0 | GRIND_START on ledge/curb (surface="concrete") |
| `grind_pipeline_loop` | `sfx/grind_pipeline_loop.wav` / `sfx/grind_pipeline_loop.ogg` | yes | 2.000 | 1 | 0.75 | 0.0 | 0 | GRIND_START on Industrial overhead pipeline rails (surface="pipeline") |
| `grind_cable_loop` | `sfx/grind_cable_loop.wav` / `sfx/grind_cable_loop.ogg` | yes | 2.000 | 1 | 0.65 | 0.0 | 0 | GRIND_START on Rooftops suspension cable rails (surface="cable") |
| `wet_roll_loop` | `sfx/wet_roll_loop.wav` / `sfx/wet_roll_loop.ogg` | yes | 2.000 | 1 | 0.55 | 0.0 | 0 | Rolling in Neon Downtown rain-slicked streets (zone downtown, surface="wet") |
| `steam_vent` | `sfx/steam_vent.wav` / `sfx/steam_vent.ogg` |  | 2.200 | 1 | 0.75 | 0.08 | 800 | Industrial Zone steam-vent props (TriggerVolume) / ambient engine random scheduler |
| `air_whoosh` | `sfx/air_whoosh.wav` / `sfx/air_whoosh.ogg` |  | 1.300 | 1 | 0.7 | 0.06 | 400 | AIR_START with big air (Rooftops neon mega-ramps) / airtime > 0.8 s |
| `spray_can_shake` | `sfx/spray_can_shake.wav` / `sfx/spray_can_shake.ogg` |  | 0.700 | 1 | 0.7 | 0.05 | 300 | SPRAY_START (before hiss loop) - SprayFlow "Hold Spray Button" |
| `monorail_pass` | `sfx/monorail_pass.wav` / `sfx/monorail_pass.ogg` |  | 4.000 | 2 | 0.6 | 0.03 | 8000 | Neon Downtown overhead monorail (ambient engine random scheduler, stereo pass-by) |
| `vehicle_electric_hum` | `sfx/vehicle_electric_hum.wav` / `sfx/vehicle_electric_hum.ogg` | yes | 2.000 | 1 | 0.55 | 0.0 | 0 | gear motorcycle_ebike (Volt, Blaze, Talia, Chrom, Inferno) rolling loop, rate = speed |
| `cyberboard_hover_loop` | `sfx/cyberboard_hover_loop.wav` / `sfx/cyberboard_hover_loop.ogg` | yes | 2.000 | 1 | 0.5 | 0.0 | 0 | gear cyber_board (Vex, Chrom) rolling/hover loop, rate = speed |
| `vehicle_boost_rev` | `sfx/vehicle_boost_rev.wav` / `sfx/vehicle_boost_rev.ogg` |  | 1.500 | 1 | 0.9 | 0.03 | 300 | boost while on motorcycle_ebike / cyber_board |
| `broomstaff_whoosh` | `sfx/broomstaff_whoosh.wav` / `sfx/broomstaff_whoosh.ogg` |  | 0.900 | 1 | 0.7 | 0.06 | 200 | gear broomstaff (Witch) jump / air glide |
| `grind_shoe_spark` | `sfx/grind_shoe_spark.wav` / `sfx/grind_shoe_spark.ogg` |  | 0.450 | 1 | 0.6 | 0.1 | 150 | GRIND_START with gear grind_shoes (Talia) |
| `lightning_aura_crackle` | `sfx/lightning_aura_crackle.wav` / `sfx/lightning_aura_crackle.ogg` |  | 1.200 | 1 | 0.6 | 0.08 | 400 | VFX socket lightning aura (Blaze, Talia, Inferno, Zeno) activation / signature trick |
| `flame_aura_whoosh` | `sfx/flame_aura_whoosh.wav` / `sfx/flame_aura_whoosh.ogg` |  | 1.300 | 1 | 0.65 | 0.06 | 400 | VFX socket flame aura (Inferno) activation / signature trick |
| `character_select` | `sfx/character_select.wav` / `sfx/character_select.ogg` |  | 0.800 | 1 | 0.75 | 0.0 | 100 | C++ CharacterSelect / CharacterRoster: cycle/select any of the 12 riders |
| `character_select_zeno` | `sfx/character_select_zeno.wav` / `sfx/character_select_zeno.ogg` |  | 2.000 | 1 | 0.9 | 0.0 | 500 | C++ CharacterSelect select "Zeno" (roster #12) signature stinger |

### Music
| id | file (wav / ogg) | loop | dur s | ch | vol | pitch± | cooldown ms | trigger hooks |
|---|---|---|---|---|---|---|---|---|
| `theme_downtown` | `music/theme_downtown.wav` / `music/theme_downtown.ogg` | yes | 15.000 | 2 | 0.7 | 0.0 | 0 | C++ ZoneManager ZoneType::Downtown / WebDemo phase "play" |
| `theme_harbor` | `music/theme_harbor.wav` / `music/theme_harbor.ogg` | yes | 16.271 | 2 | 0.7 | 0.0 | 0 | C++ ZoneManager ZoneType::Harbor |
| `theme_industrial` | `music/theme_industrial.wav` / `music/theme_industrial.ogg` | yes | 15.484 | 2 | 0.7 | 0.0 | 0 | C++ ZoneManager ZoneType::Industrial / GameplayEvents DISTRICT_ENTER id="industrial" |
| `theme_rooftops` | `music/theme_rooftops.wav` / `music/theme_rooftops.ogg` | yes | 14.118 | 2 | 0.7 | 0.0 | 0 | C++ ZoneManager ZoneType::Rooftops / GameplayEvents DISTRICT_ENTER id="rooftops" |
| `theme_chase` | `music/theme_chase.wav` / `music/theme_chase.ogg` | yes | 13.521 | 2 | 0.7 | 0.0 | 0 | C++ PoliceAI::BeginChase() / AlertLevel >= Pursuit (auto crossfade) |
| `theme_menu` | `music/theme_menu.wav` / `music/theme_menu.ogg` | yes | 19.200 | 2 | 0.7 | 0.0 | 0 | C++ MainMenu::Show() / WebDemo phase "menu" |

### Ambient
| id | file (wav / ogg) | loop | dur s | ch | vol | pitch± | cooldown ms | trigger hooks |
|---|---|---|---|---|---|---|---|---|
| `ambient_downtown_loop` | `ambient/ambient_downtown_loop.wav` / `ambient/ambient_downtown_loop.ogg` | yes | 12.000 | 2 | 0.5 | 0.0 | 0 | C++ ZoneType::Downtown |
| `ambient_harbor_loop` | `ambient/ambient_harbor_loop.wav` / `ambient/ambient_harbor_loop.ogg` | yes | 12.000 | 2 | 0.55 | 0.0 | 0 | C++ ZoneType::Harbor (Harbor District: sunset dockyards, Pier 07, cranes) |
| `ambient_industrial_loop` | `ambient/ambient_industrial_loop.wav` / `ambient/ambient_industrial_loop.ogg` | yes | 12.000 | 2 | 0.55 | 0.0 | 0 | C++ ZoneType::Industrial (Industrial Zone: Power Plant B7-02, steam vents) |
| `ambient_rooftops_loop` | `ambient/ambient_rooftops_loop.wav` / `ambient/ambient_rooftops_loop.ogg` | yes | 12.000 | 2 | 0.5 | 0.0 | 0 | C++ ZoneType::Rooftops (Rooftops District: skyline wind, blimp) |
| `ambient_nightmarket_loop` | `ambient/ambient_nightmarket_loop.wav` / `ambient/ambient_nightmarket_loop.ogg` | yes | 12.000 | 2 | 0.5 | 0.0 | 0 | WebDemo start area (Night-Market Lot, VISION_AND_SPECS.md) / ZoneType::Shopping |

**Cue aliases** (names from `docs/VISION_AND_SPECS.md` → canonical id, resolved automatically by `play()`): `roll_loop`→`board_roll_loop`, `jump_ollie`→`jump`, `land_clean`→`land`, `land_heavy`→`land_heavy`, `grind_metal_loop`→`grind_loop`, `grind_concrete_loop`→`grind_concrete_loop`, `trick_flip_whoosh`→`trick_flip`, `boost_burst`→`boost`, `spray_can_shake`→`spray_can_shake`, `spray_hiss_loop`→`graffiti_spray_loop`, `tag_complete_chime`→`graffiti_tag_complete`, `bail_impact`→`bail`.

**Roster (12 riders incl. Zeno):** every rider uses `character_select`; **Zeno (#12)** has a signature stinger `character_select_zeno` (crimson/neon-green lightning crackle → heavy detuned stab + ice-blue chime, matching his palette). `selectCharacter(name)` picks automatically; add other riders to `CHARACTER_STINGERS` later if Art/Design want per-rider stingers.

**Gear classes (v1.1):** rolling loop follows gear — `skateboard`→`board_roll_loop`, `inline_skates`→`blades_roll_loop`, `grind_shoes`→`blades_roll_loop`, `cyber_board`→`cyberboard_hover_loop`, `motorcycle_ebike`→`vehicle_electric_hum`, `broomstaff`→`cyberboard_hover_loop` (WebDemo `sim.gear` `board`/`blades` also accepted). Boost on `cyber_board`/`motorcycle_ebike` plays `vehicle_boost_rev` (`playBoost()`); `grind_shoes` grinds add `grind_shoe_spark`; `broomstaff` takeoff plays `broomstaff_whoosh`; `playAura('lightning'|'flame')` → `lightning_aura_crackle` / `flame_aura_whoosh` for VFX-socket auras.

## 4. Bus mix (defaults)

| bus | level | contents |
|---|---|---|
| master | 0.90 | → DynamicsCompressor (−10 dB thr, 4:1) → destination |
| sfx | 0.85 | all gameplay/UI SFX, rider loops, siren |
| music | 0.55 | themes (ducked to 35 % while paused) |
| ambient | 0.45 | district beds + monorail |

Per-asset `volume` from the manifest multiplies on top. Shared convolution reverb send for chimes/siren/music synths.

## 5. WebDemo integration (`CyberSkateAudio.js`)

The WebDemo serves `/assets/...` from this folder (see `code/WebDemo/game/assets.ts`), so use `baseUrl: "/assets/audio/"`.

```ts
// code/WebDemo/game/audio.ts  — drop-in replacement keeping the same exports
import CyberSkateAudio from "/assets/audio/CyberSkateAudio.js"; // or copy the file into game/
const audio = CyberSkateAudio.create({ mode: "hybrid", baseUrl: "/assets/audio/" }); // "procedural" = no fetches
audio.autoUnlock();                       // resumes AudioContext on first pointer/key/touch
export const unlockAudio = () => audio.unlock().then(() => { audio.setZone("nightmarket"); audio.setMusic("downtown"); });
export const playFx = (k: string) => audio.playFx(k);   // sim.fx: "jump" | "bail" | "spark" (+ land/boost)
export const tone = audio.tone.bind(audio);
export { audio };
// boot.ts, once per fixed step after step(sim, ...):
audio.updateFromSim(sim, { handleFx: false });  // handleFx:false because boot.ts already calls playFx(sim.fx)
```

`updateFromSim(sim)` derives everything from Sim state edges (no sim.ts changes needed): `mode` ground/air/grind/wall → roll / grind / wall-ride loops (speed-modulated by `sim.speed`), air→ground → `land` or `land_heavy` (airtime > 1.1 s), airtime > 0.8 s → `air_whoosh`, `boosting` rising edge → `boost`, `gear` change → `gear_switch`, `pending` set → `trick_flip`, `trickCount++` → `trick_complete` + `combo_up` (pitch rises with multiplier), combo end → `combo_bank` or `combo_break` (BAIL).

Note from the source: `sim.ts` only ever sets `sim.fx` to `jump`, `bail`, `spark` — `audio.ts` handles `land`/`boost` but nothing emits them, so `updateFromSim` covers those via state edges.

### API
| call | purpose |
|---|---|
| `create(opts)` / `window.CyberSkateAudio` | opts: `mode` `procedural`/`hybrid`/`samples`, `baseUrl`, `manifestUrl`, `preferOgg`, `autoChase`, `crossfadeSec`, `busLevels` |
| `autoUnlock(el?)`, `unlock()` | autoplay-policy unlock; hybrid mode then loads manifest + decodes samples (falls back to synth per id on any failure) |
| `play(id, {volume, rate, pan, force})` | one-shot with cooldown + pitch variance; accepts cue aliases |
| `playFx(kind)` / `tone(f, d, type, g)` | audio.ts-compatible |
| `playBoost()`, `playAura(kind)` | gear-aware boost; lightning/flame aura |
| `setRollSpeed(speed, gear, normalized?)`, `setRollSurface("wet"/"dry"/null)` | board/blades/wet roll loop; speed in world units (maxSpeed 22) |
| `startGrind(speed, surface?)`, `setGrindSpeed`, `stopGrind` | surface `metal`/`concrete`/`pipeline`/`cable` or district default |
| `startWallRide(speed)`, `setWallRideSpeed`, `stopWallRide` | |
| `startSpray()`, `stopSpray(completed)` | hiss loop; completed → `graffiti_tag_complete` |
| `setPoliceHeat(0..4 or AlertLevel name)` | None/Suspicious/Wanted/Pursuit/Citywide: suspicious blip, alert sting, siren loop gain/rate; ≥ Pursuit auto-crossfades to `chase`, < Wanted returns to district theme |
| `policeEscaped()`, `policeCaught()` | |
| `setMusic(menu/downtown/harbor/industrial/rooftops/chase/null, fade?)` | crossfading state machine |
| `setZone(district)` | ambient + music + surface defaults + prop scheduler (accepts `ZoneType` names) |
| `selectCharacter(name)` | roster stinger (Zeno signature) |
| `handleEvent(type, id, value)` / `handleEvents(list)` | consumes `GameplayEvents.h` events directly (see §6) |
| `setBusVolume(bus, v)`, `setMuted(bool)`, `setPaused(bool)` | mix control |

## 6. GameplayEvents.h → audio (C++ and WebDemo)

`CyberSkateAudio.EVENT_MAP` implements this table; a C++ `AudioEngine` should mirror it.

| Ev:: | audio |
|---|---|
| AIR_START (value = airtime/ramp height) | `jump` (+ `air_whoosh` if value ≥ 0.8 or id="big") |
| LAND (value = landing height, `Player::LandingHeight()`) | `land`, `land_heavy` if ≥ 2.5 |
| GRIND_START (id = surface) / GRIND_END | `rail_land` + surface grind loop / stop |
| WALLRIDE_START / WALLRIDE_END | `rail_land`(low) + `wallride_loop` / stop |
| TRICK · COMBO_EXTEND(value = multiplier) · COMBO_BANKED · COMBO_LOST · BAIL | `trick_complete` · `combo_up` (pitch) · `combo_bank` · `combo_break` · `bail` |
| SPRAY_START / SPRAY_CANCEL / SPRAY_COMPLETE / DECAL_PLACE | `spray_can_shake` → `graffiti_spray_loop` / stop / stop + `graffiti_tag_complete` |
| PAINT_EMPTY / PAINT_REFILL | `combo_break`(×1.4) / `ui_confirm` |
| TERRITORY_CAPTURED / TERRITORY_LOST / REP_TIER_UP / RIVAL_RETAG | `territory_captured` / `combo_break`(×0.7) / `unlock` / `police_suspicious`(×0.8) |
| CRIME / HEAT_UP / HEAT_DOWN (value = AlertLevel) | `police_suspicious` / `setPoliceHeat(value)` |
| CHASE_START / CHASE_ESCAPED / BUSTED | heat ≥ 3 (siren + chase music) / `police_escape` / `police_caught` |
| MISSION_START / OBJECTIVE_COMPLETE / CHECKPOINT / MISSION_COMPLETE / MISSION_FAILED / MISSION_UNLOCKED | `mission_start` / `objective_complete` / `objective_complete` / `mission_complete` / `police_caught` / `unlock` |
| RIVAL_RACE_START / RACE_CHECKPOINT / RIVAL_DEFEATED / RIVAL_WON | `mission_start` / `objective_complete` / `mission_complete` / `combo_break` |
| DISTRICT_ENTER (id = district) / DISTRICT_UNLOCKED | `setZone(id)` / `unlock` |
| BALANCE_WARN / TIMER_WARNING / PED_HIT | `ui_hover`(×0.6) / `ui_click`(×0.8) / `land`(×0.8) |

UI (no event yet): `ui_click`, `ui_hover`, `ui_confirm`, `ui_back` on `MainMenu`; `pause_open`/`pause_close` on `PauseMenu::Open/Close`; `theme_menu` on `MainMenu::Show()`.

## 7. C++ `AudioEngine` (suggested — Full Code pod owns the code)

The source has no C++ audio backend yet (only `AssetType::Audio`). Suggested minimal interface (miniaudio single-header is a good zero-install backend; SDL_mixer/OpenAL also fine):

```cpp
// Engine/Audio/AudioEngine.h (suggested)
namespace CyberSkate {
class AudioEngine {
public:
    bool Initialize(const std::string& manifest = ResolveAssetPath("Assets/audio/audio-manifest.json"));
    void Play(const std::string& id, float volume = 1.f, float pitch = 1.f);   // honours cooldownMs / pitchVariance
    int  StartLoop(const std::string& id, float volume = 1.f, float pitch = 1.f);
    void SetLoop(int handle, float volume, float pitch);
    void StopLoop(int handle, float fadeSec = 0.15f);
    void SetMusic(const std::string& state, float fadeSec = 1.6f);              // menu|downtown|harbor|industrial|rooftops|chase
    void SetZone(ZoneType zone);                                                // ambient + music + surface defaults
    void SetPoliceHeat(AlertLevel level);
    void SetBusVolume(const std::string& bus, float v); void SetMuted(bool m);
    void HandleEvents(const std::vector<Gameplay::GameplayEvent>& events);     // same table as section 6
    void Update(float dt);                                                      // crossfades, loop param smoothing
};
}
```
Paths in the manifest are relative to `assets/audio/`; `ResolveAssetPath("Assets/audio/sfx/jump.wav")` resolves them via `AssetPaths.h`. Hook points in today's code: `Application::Step` (`demo.Jumped()`, `demo.Landed()`, `demo.Grinded()`, `CompleteNamed(...)`), `Player::ConsumeLanded/ConsumeGrind/ConsumeWall/TaggedRestrictedArea`, `PoliceAI::DetectPlayer/BeginChase/EndChase/IncreaseAlert`, `ComboSystem::AddTrick/Reset`, `MainMenu`, `PauseMenu`, `ZoneManager`, `CharacterSelect`.

## 8. Regenerate / verify
```bash
cd /workspace/CyberSkate/assets/audio
python3 generate_audio.py          # renders all wav+ogg, rewrites audio-manifest.json (deterministic)
python3 generate_audio.py --only theme_rooftops,steam_vent
python3 verify_audio.py            # exit 0 = all assets valid, manifest paths exist, JS syntax OK
```

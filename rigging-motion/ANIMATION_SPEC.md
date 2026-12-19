# CyberSkate — Animation & Motion Fluidity Spec (Pod 4 handoff)

**Owner:** Motion & Animation Fluidity Lead (Rigging & Motion Pod)
**Partners:** the Rigging & Skeleton Lead (rig contract), Full Code (Lead Gameplay Engineer and Technical Director: `rider.ts`, `boot.ts`, `AnimationController`) and the Audio Director (events).
**Sources:** `CyberSkate-full-source.txt` (Game/Animation/*, Game/Player/*, Game/Tricks/*, WebDemo/game/{rider,sim,boot}.ts), `docs/VISION_AND_SPECS.md` v1.2 §4 / §4B, and the Rigging lead's `skeleton-spec.json`, `RIG_SPEC.md` and `rig_manifest.json`.
**QA:** run `node rigging-motion/qa/qa-motion.mjs` (or the root shim `qa-motion.mjs`). Results go to `qa/MOTION_QA_REPORT.md` and `qa/motion_qa_results.json`. The release gate is 100% pass.

---

## 1. Files

| File | What it is | Consumer |
|---|---|---|
| `animation-clips.ts` | 49 authored clips (28 motion states). Baked at 30 Hz, contact-solved and limit-clamped. Also holds the Catmull-Rom sampler, the source-coverage map and the GD clip-ID aliases. | Web demo / TS runtime |
| `animation-clips.json` | The baked clip library (channels, joint limits, bone map, keys, events, contacts, board flips). | Tools, engine import |
| `AnimationClipsData.h` | C++ `CyberSkate::MotionData` with clip keys, events, contacts, a 28×28 transition table, `EvaluateCurve`, `SampleClip`, `FindClip`, `FindTransition` and `ToAnimationClip`. It builds `-Wall -Wextra -Werror` against `code/Game/Animation`. | C++ `AnimationController` |
| `blend-curves.ts` | Easing curves (cubic or spring only), the velocity-budgeted transition matrix, priorities and cancel windows, the 2-group `BlendStack`, and phase-sync / pose-match helpers. | TS runtime |
| `blend-matrix.json` | The full 784-rule matrix (310 allowed), curve samples, budgets and priorities. | Tools, C++ |
| `motion-fluidity.ts` | `MotionFluidityController`: a drop-in rider animator that runs state selection, blending and 11 procedural layers, then contact IK, limits, board spin and secondary motion. | `rider.ts` / `boot.ts` |
| `rig-fk.ts` | Demo-rig forward kinematics plus the foot/board/ground contact solver. | Internal |
| `secondary-motion.ts` | A lightweight angle-space spring-chain driver that reads the Rigging lead's `secondaryChainTemplates`. | Demo rig, C++ port, mobile |
| `build-motion-data.mjs` | Regenerates the JSON files, the C++ header and the `rig_manifest.json` → `clips` / `blendMatrix` sections. It merges only those two keys. | CI |
| `qa/qa-motion.mjs`, `qa/MOTION_QA_REPORT.md`, `qa/fluidity_qa.md` | The automated QA runner, its report and the checklist. | Everyone |

Regenerate the data with `node rigging-motion/build-motion-data.mjs`, then run the QA. This needs Node ≥ 22.6, which strips the TS types. Every `.ts` file uses erasable syntax only.

## 2. Rig contract (for the Rigging & Skeleton Lead)

- **Bone names come from `skeleton-spec.json` exactly.** The clip channels follow the `rider.ts` Pose layout, and `BONE_MAP` maps each channel to its canonical bone: root, hips, chest, head, armL/R, forearmL/R, handL/R, thighL/R, shinL/R and shoeL/R. `board` maps to `socket_board`. QA checks every BONE_MAP entry against `skeleton-spec.bones/sockets` and against `demoMapping.boneMap`.
- **Space.** Clips are authored in demo-rig space: the rig faces +Z, angles are Euler XYZ in radians, and positions are in metres. To convert to canonical space (−Z forward), apply `(x, y, z) → (−x, y, −z)` with `eulerSign [-1, 1, -1]` and swap L and R, exactly as in `skeleton-spec.demoMapping`.
- **Joint limits** (`JOINT_LIMITS`) are derived from `skeleton-spec` bone limits (degrees, canonical space) through `demoMapping`. QA re-derives them on every run and fails if either side drifts. Two of the limits are props, not joints, and stay Pod-4-owned: board roll ±1.6 rad (covers the under-arm board carry) and `boardY`.
- **Channels** (40 total): hipY, hip/chest/head/armL/armR/foreL/foreR/thighL/thighR (xyz), shinL, shinR, board (xyz), boardY, rootRot (xyz, used for tumble, wall roll and bike lean) and boardOff (xyz, used for board detach and carry).
- **Contacts.** Every clip declares foot windows with targets board, ground, rail, wall, pedal, grip, peg or seat. Clip keys are solved so that feet sit within 2 cm of the deck, ground or blade height; the worst clip gap is 0.8 cm. At runtime the same solver runs after the procedural layers, and its correction passes through a stiff critically damped filter (ω 75) so contact hand-offs never pop. For GLB characters, please run your `footPlanting` / `ikSolver` on top, using `contacts[]` as the pin windows. Bike pedal, grip, peg and seat IK is yours: the clips only provide the body pose and contact windows, and the gear profiles in `skeleton-spec.gearProfiles` are the source of truth.
- **Board sockets.** `boardAttach` is one of `feet`, `handR`, `free`, `detached` or `bike`, so the socket manager knows when to parent the board to the feet, the right hand or the world, or to hide it.
- **Board flips.** Board spin is a separate, post-limit additive channel (`frame.boardSpin`). It is not baked into the body, which keeps the board flip independent of the rider's tuck. Spin is applied around the board's local axes and finishes at the `catch` event (1/2.8 s, the sim flip rate).

## 3. Clips and states

States are idle, walk, run, push, stride, coast, carve, powerslide, jump, fall, trick, grind, wall, manual, land, crash, getup, spray, celebrate, interact, npc, and bike_ride / bike_pedal / bike_wheelie / bike_brake / bike_bunnyhop / bike_air / bike_land.

Clips (duration in s; `→` is the automatic follow-on clip; `loop` means looping):
idle 3.0 loop · walk 1.0 loop · run 0.66 loop · push 0.8 loop · stride 0.7 loop (JSRF deep stride: hip sway, contralateral arm pump, cadence scaled 0.75–1.5× by speed) · coast 1.05 loop · coast_tuck 1.2 loop (boost) · turn_left / turn_right 1.0 loop (low-COG carve) · powerslide 0.6 loop (hips yaw with the board, shoulders counter-rotate) · jump 0.42 → fall (true crouch → pop) · fall 1.2 loop · trick_{kickflip, heelflip, shuvit, 360flip, laserflip, grab, spin360, special} 0.5 → fall (mid-air tuck, feet ≥ 12 cm off the flipping board, catch at 0.357 s) · grind_snap 0.18 → grind_5050 · grind_{5050, boardslide, nosegrind, lipslide} 0.9 loop · grind_balance_L/R 0.9 loop · wall_left / wall_right 0.8 loop (banked, inside knee tucked, outer arm reaching) · manual_tail / manual_nose 1.4 loop · land_soft 0.32 / land_heavy 0.55 (knee compression → recover) · crash_tumble 0.7 → crash_getup 0.45 · spray 1.2 loop · celebrate 1.2 · interact 0.8 · npc_idle, npc_walk, npc_panic_run, police_chase_run · bike_ride 1.2, bike_pedal 0.8, bike_wheelie 1.0, bike_brake 0.6 (all loop), bike_bunnyhop 0.5 → bike_air, bike_air 1.0 loop, bike_land 0.4 → bike_ride.

`SPEC_CLIP_IDS` maps every GD §4 clip ID (`push_skate`, `cruise`, `sprint_tuck`, `jump_ollie`, `air_fall`, `land_clean`, `wallride_L`, `bail_fall`, `bail_recover`, …) to a clip. QA parses VISION_AND_SPECS and fails if any ID is unresolved. `trickClipFor(name)` maps the sim trick strings (KICKFLIP, HEELFLIP, SHUVIT, 360 FLIP, LASER FLIP, OLLIE, spin and grab names) to clips.

**Source coverage.** QA parses `CyberSkate-full-source.txt` and requires every value of AnimationState, PlayerState, MovementState, TrickType and ExpressionState, every CharacterAnimations entry, every rider.ts `pickClip` return, every sim.ts trick name, every TrickDatabase entry and every GrindFlow / GrindAnimation step to map to a clip or a named procedural layer (220/220 pass).

## 4. Blends (blend-curves.ts / blend-matrix.json)

- **Curves:** smoothstep, smootherstep, sCurve (cosine), cubicHermite (m0 1.6, a fast-out impact curve), easeOutExpo (k = 4) and criticalSpring (ω 6). There are **no linear ramps**. QA scans `blend-curves.ts` and `blend-matrix.json` for the word "linear", and checks every curve for endpoints, monotonicity and non-linearity.
- **Locked GD timings:**
  - Rail snap-on into grind is **0.06 s** with a critically damped spring and an inertial snapshot. Entry is `grind_snap`; a powerslide enters `grind_boardslide` directly. `rail_lock` fires at 0.06 s.
  - The ollie snap into jump is 0.06 s, and so is the bike bunny-hop.
  - Landing (land and bike_land) is **0.08 s** on the cubicHermite impact curve.
  - In a locked snap the lower body and board snap at the locked time, while the upper body settles on a critical spring over max(0.12 s, the velocity budget). That delayed settle is the active torso and arm balance sway; there is never a pop.
- **Band:** cruise ↔ turn ↔ manual transitions take 0.12–0.18 s (coast→carve 0.14, coast→manual 0.16, manual→carve 0.16). Loops in this band are phase-synced so foot phase is preserved; manual entries are pose-matched.
- **Every other edge** gets the smallest duration ≥ its authored base that keeps per-channel velocity under its class budget, measured as max curve slope × worst pose Δ over the reachable source window. The budgets are snap 60 rad/s / 9 m/s, impact 45 / 6, responsive 30 / 4 and fluid 18 / 3.2.
- **Priorities and interrupts:** a higher-priority target (crash > land > grind/wall > jump > trick > …) interrupts immediately. Anything else waits for the source's cancel window, and a physics mode change always forces the transition. Crash always routes through `getup`.
- **BlendStack:** up to 4 layers in two channel groups (lower body + board, upper body). Weights sum to 1 per group on every frame, and when the stack overflows the oldest layers collapse into a snapshot. QA simulates every allowed edge × source clip × 4 phases (2,788 blends, 48k frames) to check weights and velocity spikes; the worst case reaches 97.5% of budget.

## 5. Procedural fluidity (`MotionFluidityController`)

The layers are applied in this order, after the clip blend:
1. Velocity lean, driven by speed and filtered acceleration.
2. **Centripetal banking into the turn**, `atan(v·ω/g)` × 0.55 (capped at 0.5 rad), with a low-COG drop and knee bend while carving.
3. **Spring-damped landing knee compression.** The impulse comes from the impact vy and saturates; landings with |vy|/14 > 0.75 pick `land_heavy`.
4. Landing prep: legs extend as the ground approaches.
5. **Crouch-to-pop preload** (`preload` input).
6. Balance sway for grind, manual and wheelie, driven by the meter with a phase-continuous oscillation and counter-arms.
7. **Wall-ride roll** that scales with speed.
8. **Head and torso look-ahead** from yawRate and `lookAheadYaw`.
9. Board follow-through lag.
10. **Powerslide drift blend** driven by `slip`.
11. **Bike / BMX / motorcycle:** frame lean `atan(v·ω/g)` capped at 50°, rider lean follow ×1.1, counter-torso 8° (all from `skeleton-spec.gearProfiles`), front and rear suspension compression, handlebar yaw, wheelie weight shift and bunny-hop preload.

All springs are semi-implicit and sub-stepped at ≤ 1/240 s, so results match at 30, 60 and 144 fps and through a 0.1 s hitch. NaN, negative or huge `dt` and garbage inputs produce finite, in-limit poses.

## 6. Secondary motion — which solver on which platform

Both solvers read **the same `skeleton-spec.json → secondaryChainTemplates`** and the per-character `secondaryChains`. They emit the same bone names (`<prefix><NN>`, e.g. `hairLocLA01..03`, `strapL01..02`). **Run exactly one of them per character instance, never both on the same bones.**

| Platform / case | Use | Why |
|---|---|---|
| Web demo with the procedural `createRider` box rig (no GLB) | `rigging-motion/secondary-motion.ts`, driven automatically by `MotionFluidityController` (`frame.secondary`) | No world-space skinned bones exist; an angle-space 2-DOF spring per segment with top-down lag is cheap and deterministic. |
| Web or desktop with GLB characters (`rigs/*.glb`) | Rigging's `src/secondaryMotion.ts` (Verlet + colliders), stepped **after** the animation pose and foot IK. Pass `secondaryMotion: false` (or ignore `frame.secondary`). | Real world-space tails, body colliders, wind and length preservation. |
| Mobile, low-end, or many crowd/NPC instances | `secondary-motion.ts`, or Rigging's solver with `buildRig(spec, id, { maxSecondaryBones })` LOD | Both are O(segments); the angle driver has no collision and is the cheapest option. |
| C++ engine | Port `secondary-motion.ts` (≈150 lines, no allocations) as the baseline. Port Rigging's Verlet solver for hero characters when colliders matter. | Identical template parameters, so the look matches between tiers. |

The selection rule for Full Code is: `hasSkinnedRig ? RigSecondary(src/secondaryMotion.ts) : MotionSecondary(secondary-motion.ts)`. Both are driven from the same inputs (root acceleration from speed×yawRate, vertical acceleration from vy, forward acceleration, and parent pitch/roll). Cutscene and teleport should call `reset()` on whichever solver is active.

The chains QA covers all **12 riders**: Razor's spiky fringe, hood, jean chains (chainL/R) and vest hem; the Witch, Volt and Chrom long coats, the Vex asymmetric poncho, the Inferno tattered cape and high ponytail, the Kira split coat-tails and ponytail, the Luna pleated skirt, the Jinx twin-tails, Blaze's locs, Talia's braids, and **ZENO's split-dyed locs `hair_locs_split_shoulder`** (hairLocLA/LB/LC platinum and hairLocRA/RB/RC black-red, 3 × 0.085 m each) plus `cargo_straps`. For each, QA checks that the chain names exist in `rigs/<char>_rig.json`, that the tip lags the root, that the chain stays inside maxAngle, that it settles, and that it stays finite under NaN or extreme input.

## 7. Integration — Full Code

### Web demo (`rider.ts` / `boot.ts`)
```ts
import { MotionFluidityController, applyToRig } from "../../rigging-motion/motion-fluidity.ts";
const motion = new MotionFluidityController({ characterId: "zeno", skeletonSpec }); // spec optional
// per frame, after sim.step():
const frame = motion.update(MotionFluidityController.fromSim(sim, lean, dt, { /* optional: balance, preload, lookAheadYaw, slip, wheelie, braking, pedaling, boosting */ }));
applyToRig(rider, frame);            // replaces rider.ts pickClip + smoothstep blend + pose()
for (const e of frame.events) audio.trigger(e);  // see §8
```
- `applyToRig` writes body Eulers, hipY, board pose + `boardSpin`, rootRot, board visibility and secondary bones. `rider.ts`'s `pickClip` and its 0.32 s land timer become redundant.
- **Bug to fix in rider.ts:** it banks *outward* (`hip.z += lean*0.42`) and counter-turns the head. The controller banks into the turn (BANK_SIGN = −1) and looks into the turn, and QA verifies both with FK.
- `wallSide` keeps rider.ts semantics (`> 0` → `wall_right`, right arm reaching). Please confirm with sim which side that is relative to the rider.

### C++ (`code/Game/Animation`)
- Include `AnimationClipsData.h`. `AnimationController::BlendTime(from, to)` should look up `MotionData::FindTransition(stateName(from), stateName(to))->blendTime` (plus `upperBlendTime` for the upper-body group) instead of its hand-coded table. The current table differs: Jump is 0.08 → **0.06**, Bail 0.06 → spring snapshot 0.10, Bail → x 0.35 → via getup (0.12–0.14), and Trick 0.10 → 0.06–0.12 per source.
- Replace the stub `ClipName` with `MotionData::FindClip` / `SPEC_CLIP_IDS`. `ToAnimationClip()` fills the existing `AnimationClip {name, duration, looping}`.
- `EvaluateCurve(CurveType, x)` mirrors the TS curves exactly (QA compares them).
- **Enum gap:** `AnimationState` has no Manual, WallRide, Powerslide or Bike values; `AnimationMap` currently folds WallRide and Manual into Trick. The clips carry a `cppState` fallback (wall/manual → Trick, bike → Skate/Jump/Fall/Land). Adding `Manual, WallRide, Powerslide, BikeRide, BikeAir` to `AnimationState.h` is recommended; the header uses string state names, so nothing else breaks.

### Sim inputs the controller can use but sim.ts does not yet expose
These are optional; the controller falls back to synthetic values without them:
- a grind/manual **balance meter** (−1..1). Without it, sway is driven by a synthetic oscillator.
- a jump/hop **preload** (button hold).
- **slip** (powerslide).
- **lookAheadYaw** (direction to the next rail).
- `wheelie`, `braking` and `pedaling` for bikes.
- `manualVariant` (nose/tail).
- the impact velocity from `LandingSystem` (it is currently unused).

## 8. Events for Audio (`frame.events`, plus `enter:<clipId>` on each clip change)

| Event | Clip @ time (s) |
|---|---|
| `footstep_L` / `footstep_R` | walk, run, npc_* loops |
| `push_foot_plant` / `push_foot_lift` | push @0.12 / @0.52 |
| `blade_push_L` / `blade_push_R` | stride @0.175 / @0.525 |
| `slide_scrape` | powerslide @0 (loop) |
| `pop_anticipation`, `pop`, `pop_apex` | jump @0 / @0.07 / @0.17 |
| `trick_flick`, `pop_apex`, `catch` | trick_* @0.03 / @0.18 / @0.357 |
| `grab_start` / `grab_release`, `signature_pose` | trick_grab @0.12 / @0.40, trick_special @0.20 |
| `air_drift` | fall @0 |
| `rail_lock` | grind_snap @0.06 (exactly 0.06 s after snap-on) |
| `grind_loop_scrape` | grind loops @0, @0.45 |
| `wall_drive_pump` | wall_left/right @0 (loop) |
| `land_impact` / `land_impact_heavy`, `land_compress_max`, `land_recover` | land_soft / land_heavy |
| `bail_impact`, `board_detach`, `body_ground_hit`, `slide_stop` | crash_tumble @0 / 0.05 / 0.40 / 0.65 |
| `board_grab`, `getup_ready` | crash_getup @0.22 / @0.43 |
| `spray_hiss_start`, `spray_shake`, `celebrate_peak`, `interact_contact` | spray, celebrate, interact |
| `pedal_down_L/R`, `wheelie_balance`, `brake_skid` | bike loops |
| `hop_preload`, `hop_pop`, `hop_tuck` | bike_bunnyhop @0 / 0.12 / 0.30 |
| `bike_land_impact`, `suspension_bottom_out`, `bike_land_recover` | bike_land @0 / 0.08 / 0.36 |

Events on looping clips fire once per loop crossing, and events at t = 0 fire on entry. `frame.playbackRate` lets audio match footstep and blade cadence.

## 9. Known limits and next steps
- **Heavy landing: dual-knee shock-absorption crouch** (GD change request, implemented). `land_heavy` carries a forward **knee-bias pole** (`kneeBias.L`: 33° at touchdown → **45° at peak compression, t = 0.1 s** → 36° → 30°). It is applied after the contact solve, both at bake time and at runtime. At peak compression the clip has the front (L) knee at **44.9°** flex and the back (R) knee at 140.2°, so both knees absorb the impact and the rider drops into a low, springy crouch with the feet still on the deck.
  - At runtime, `MotionFluidityController` also keeps the biased knee inside [bias, bias + 10°]. At the deepest crouch the front knee is 54.1° and the back knee 146–150° across impact speeds vy −11…−25 m/s.
  - For GLB characters, the Rigging lead's foot IK should respect the same minimum front-knee flexion on `land_heavy` (read `kneeBias` from `animation-clips.json`).
- Bike pedal and grip hand/foot IK targets are not in the clips; they come from `gearProfiles` via Rigging IK.
- NPC clips are humanoid-generic: they reuse the rider channel layout and BONE_MAP.

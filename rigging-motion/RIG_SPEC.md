# CyberSkate — Rig Spec (Pod 4 · Rigging & Skeleton Lead)

**Status:** v1.0.0 · ready for handoff · validated (`npm run rig:all` → 12,383 / 12,383 checks pass, 0 Khronos glTF errors).
**Machine-readable source of truth:** `rigging-motion/skeleton-spec.json` (made by `scripts/build-spec.mjs`, so edit the generator and don't hand-edit the JSON).
**For:** 3D Character & Gear Modeler (skinning/export), Motion & Animation Fluidity Lead (clips/blends), Full Code pod (WebDemo `rider.ts`/`boot.ts`, C++ `Game/Animation/*`).
**Built against:** `docs/VISION_AND_SPECS.md` §3–4 (LOCKED), `docs/CHARACTER_ROSTER_SPECS.md` (12 riders including Zeno #12, 6 gear classes), `WebDemo/game/rider.ts`, `Game/Animation/Skeleton.h`, `OutfitSlot.h`, `OutfitStack.txt`, `Game/Player/EquipmentType.h`, `CharacterRoster.h`, `Game/Physics/RiderPhysics.h`, `Engine/Assets/ModelLoader.cpp`.

---

## 1. Coordinate system & scale contract

| Item | Value |
|---|---|
| Handedness / up / forward | Right-handed, **+Y up, −Z forward** (locked). Characters face −Z. |
| Character left / right | Anatomical **left = −X**, right = +X (this follows from facing −Z). |
| Units | 1 unit = 1 m. Chrom (base) = 1.75 m to the top of the hair. On a skateboard that is about 1.865 m (deck top 0.115 m). |
| Origin | Character root `(0,0,0)` = ground between the soles. Board origin = deck centre at wheel contact (Y=0). Bike origin = between the wheel contacts. |
| Rotations | Quaternions are `[x,y,z,w]` (glTF / Three.js / `ModelLoader.cpp`). Euler order is **XYZ** (THREE default). Spec limits are in **degrees**. |
| Rest = bind pose | **A-pose**: arms 40° out from straight down (`armL` rotZ −40°, `armR` rotZ +40°), legs straight, feet flat, facing −Z. |
| Canonical sign guide | Thigh/arm **+X = flex forward**, shin **−X = knee bend**, forearm **+X = elbow flex**. L abduction = −Z, R abduction = +Z. Chest/hips **−X = lean forward**. |

### rider.ts (WebDemo) compatibility — action for the Full Code pod
`rider.ts` builds its procedural rig facing **+Z** and then turns it with `root.rotation.y = sim.yaw + PI`. Canonical GLBs face **−Z**, so:
- When you load canonical GLBs, use `rotation.y = sim.yaw` (**drop the +PI**). If you keep it, the rider faces backwards.
- The PI turn swaps sides. `rider.ts` `armL/thighL/…` sit at local −X, which is the anatomical **right** once facing −Z. Use `demoToCanonical()` (in `rigBuilder.ts`), or the table `skeleton-spec.json → demoMapping`: swap L↔R and use Euler `(x,y,z) → (−x, y, −z)`. This mapping is tested.
- `rider.ts` puts the board at local `(0, 0.09, 0.06)`. The 0.06 offset is along **Z** (toward the nose), not Y. See §5 for `socket_board`.

## 2. Bone hierarchy & naming

**Tier 1, the core (LOCKED, ids 0–15, order frozen).** This is `root` plus the 15 bones from VISION_AND_SPECS:
```
root (0, non-deform, sim-driven)
└─ hips (1)
   ├─ chest (2)
   │  ├─ head (3)
   │  ├─ armL (4) ─ forearmL (5) ─ handL (6)
   │  └─ armR (7) ─ forearmR (8) ─ handR (9)
   ├─ thighL (10) ─ shinL (11) ─ shoeL (12)
   └─ thighR (13) ─ shinR (14) ─ shoeR (15)
```
Chrom rest local translations (m): hips (0,0.82,0) · chest (0,0.13,0) · head (0,0.46,0) · armL (−0.355,0.31,−0.03) · forearm (0,−0.31,0) · hand (0,−0.275,0) · thighL (−0.125,−0.02,0) · shin (0,−0.385,0) · shoe (0,−0.355,0). The ankle sits at 0.06 m.

**Tier 2, extended (ids 16–23).** These are additive leaf bones. They **never re-parent a core bone**, so the locked 15-bone contract still holds:
`forearmTwistL/R` (forearm midpoint, driven at 0.5 × hand twist) · `fingersL/R` · `thumbL/R` · `toeL/R`.

**Tier 3, secondary.** These are per-character spring chains (§4), named `<prefix><NN>` (for example `hairTail01..04`, `coatBackL01..04`). Their parents are `head`, `chest` or `hips`.

**Naming:** body bones are camelCase with an `L/R` suffix (locked). Sockets use `socket_*`. Gear bones are snake_case and match the Pod 3 node names (`wheel_fl`, `truck_f`, …).
**Name aliases** (Mixamo, Blender rigify-style, snake_case) are in `skeleton-spec.json → aliases`. The GLB binder applies them automatically.

## 3. Joint constraints (local Euler XYZ, degrees, canonical frame)

| Bone | X | Y | Z | Swing / twist | Notes |
|---|---|---|---|---|---|
| hips | −70…70 | −90…90 | −60…60 | 75 / 90 | spins/flips rotate `root`, not hips |
| chest | −45…60 | −60…60 | −40…40 | 60 / 60 | |
| head | −50…60 | −80…80 | −40…40 | 60 / 80 | |
| armL / armR | −60…170 | −90…90 | −150…30 / −30…150 | 160 / 90 | covers the A-pose rest (±40°) |
| forearm | 0…150 (hinge) | −80…80 (pronation) | ±5 | — | elbow never hyper-extends |
| forearmTwist | 0 | ±60 | 0 | twist only | |
| hand | −70…80 | ±25 | ±35 | 80 / 25 | |
| thighL / thighR | −45…125 | ±45 | −60…30 / −30…60 | 125 / 45 | |
| shin | **−150…0 (hinge)** | ±5 | ±5 | — | the IK solver keeps knees a clean hinge (0.000° off-axis in tests) |
| shoe | −50…45 | ±25 | ±30 | 50 / 25 | |
| toe | −30…60 (hinge) | 0 | 0 | | |
| secondary bones | ±maxAngle | ±maxAngle/2 | ±maxAngle | maxAngle | taken from the chain's spring params |

**Safe ranges per move set** (these are inside the limits above; Motion lead, please keep clips within them):
- **Tricks / grabs:** thigh flex up to 110°, knee up to −135°. For tucks the chest goes to −45° and hips to −30°. Reach-assist does this automatically.
- **Grinds (50-50 / boardslide / soul / royale):** hips yaw ±90° (body sideways to the rail), knee −20…−70°, chest counter-yaw ≤30%.
- **Wall-rides:** hips Z ±45°, the board's up axis matches the wall normal, the inside arm goes up to 150° abduction.
- **Bails:** any pose inside the limits. Ragdoll capsules are in `skeleton-spec.json → ragdoll`.

**IK chains & poles:** `legL/R` thigh→shin→shoe, pole forward (−Z). `armL/R` arm→forearm→hand, pole back and out (+Z, ±X).

## 4. Characters (12) — proportion profiles & secondary chains

The roster doc gives no numbers, so these proportions are **Rigging-proposed archetype values**. ✅ Game Director signed off on the 12-character proportions (Dec 11, 2026); Modeler sign-off is tracked on STUDIO_BOARD. Multipliers are applied after uniform height scaling. The torso is re-solved so that head-top = height exactly (validated to under 1 mm).

| Character | Archetype | Height m | Shoulder / hip / arm / leg / head | Bones (secondary) | Secondary chains | Gear | VFX/outfit sockets |
|---|---|---|---|---|---|---|---|
| Chrom | hero_balanced | 1.75 | 1 / 1 / 1 / 1 / 1 | 41 (17) | hair_spiky_fringe, coat_long | inline_skates, cyber_board, motorcycle | — |
| Jinx | petite_agile | 1.6 | 0.92 / 0.98 / 0.98 / 1.02 / 1.06 | 38 (14) | hair_twintails, hair_spiky_fringe, hood_back, puffer_hood_drawstrings | inline_skates | socket_face |
| Razor | athletic_broad | 1.8 | 1.08 / 1 / 1.02 / 1 / 0.98 | 35 (11) | hair_spiky_fringe, hood_back, chains_wallet, vest_hem | skateboard, grind_shoes | — |
| Vex | lanky_masked | 1.78 | 1 / 0.96 / 1.05 / 1.04 / 0.97 | 38 (14) | hood_back, poncho_asymmetric | cyber_board | socket_face, socket_vfx_eyes |
| Witch | slender_longlegged | 1.7 | 0.94 / 1.02 / 0.98 / 1.05 / 1 | 47 (23) | hair_long_back, hat_witch_tip, hood_back, coat_long | skateboard, inline_skates, broomstaff | — |
| Kira | athletic_compact | 1.66 | 0.94 / 1 / 0.98 / 1.04 / 1.03 | 36 (12) | hair_ponytail_high, coat_tails_split | skateboard, inline_skates | — |
| Volt | tall_lean | 1.82 | 1.02 / 0.98 / 1.03 / 1.03 / 0.97 | 41 (17) | hair_spiky_fringe, coat_long | inline_skates, skateboard, motorcycle | socket_vfx_hand_L, socket_vfx_hand_R |
| Blaze | broad_power | 1.8 | 1.1 / 1.02 / 1.02 / 0.98 / 0.98 | 47 (23) | hair_locs, hood_back, chains_necklace, puffer_hood_drawstrings | inline_skates, skateboard, ebike | socket_vfx_hand_L, socket_vfx_hand_R |
| Talia | athletic_balanced | 1.7 | 0.96 / 1.02 / 1 / 1.02 / 1 | 32 (8) | hair_braids | inline_skates, skateboard, motorcycle, ebike, grind_shoes | socket_vfx_aura, socket_wrist_L |
| Inferno | athletic_armored | 1.78 | 1.06 / 1 / 1.02 / 1.01 / 0.99 | 48 (24) | hair_ponytail_high, hair_wild_mane, cape_tattered, vest_hem | inline_skates, skateboard, motorcycle | socket_vfx_aura, socket_vfx_eyes, socket_vfx_hand_L, socket_vfx_hand_R |
| Luna | petite_youthful | 1.58 | 0.9 / 0.98 / 0.96 / 0.98 / 1.08 | 44 (20) | hair_short_wavy, headphone_ears, hood_back, hoodie_oversized_hem, skirt_pleated | inline_skates | socket_headphones |
| Zeno (杰诺) | muscular_athletic | 1.83 | 1.12 / 1.02 / 1.03 / 1 / 0.97 | 46 (22) | hair_locs_split_shoulder, cargo_straps | inline_skates, skateboard | socket_vfx_eyes |

**NPC variants:** `npc_police_enforcer` (1.84 m, broad, sockets for badge/radio/baton/visor, no cloth sim), `npc_rival_skater` (1.76 m, hood chain, shares the rider gear profiles), `npc_civilian` (1.72 m, core + extended).

**Secondary chain templates (23)** are in `skeleton-spec.json → secondaryChainTemplates`. Each has stiffness, damping, gravity, drag, maxAngleDeg, windInfluence and body colliders:
- Hair: ponytail (Kira, Inferno), twin-tails (Jinx), spiky fringe (Razor, Volt, Chrom, Jinx), locs ×5 (Blaze), **split shoulder-length locs, 6 locs × 3 bones (Zeno)**. The L set is platinum-white and the R set black-red, so the material split follows bone sets `hairLocL*` and `hairLocR*`. Also braids ×2 (Talia), long back hair (Witch), wild mane (Inferno), short bangs (Luna).
- Cloth: **long coat** with 4 back + 3 front + collar chains (Witch, Volt, Chrom), **split coat-tails** (Kira), **asymmetric poncho** with a long left drape (Vex), **tattered cape + scarf** (Inferno), **pleated skirt**, a ring of 6 chains (Luna), hood, vest hem, oversized hoodie hem.
- Accessories: witch-hat tip, cat-ear headphones, jean chains (Razor), neck chains (Blaze), drawstrings, **cargo straps (Zeno)**.
- Runtime: two modules work together here. The Motion & Animation Fluidity Lead's `rigging-motion/secondary-motion.ts` is the clip-level 2-DOF lag driver and reads the same templates. Rigging's `src/secondaryMotion.ts` is the rig-level world-space solver: it uses Verlet tails with stiffness to rest, damping, gravity, wind, length preservation, the swing limit applied last, and sphere colliders on hips/chest/head/thighs/shins. For mobile LOD, use `buildRig(spec, id, { maxSecondaryBones })`.

## 5. Sockets (34 total; 14 mandatory per VISION_AND_SPECS v1.3.1)

**Mandatory 14.** These are the 7 originals (`OutfitSlot.h`) plus the 7 roster sockets added in v1.1:

| Socket | Parent | Local T (Chrom, m) | Use |
|---|---|---|---|
| socket_board | root | (0, 0, −0.06) | board_root snaps here. ⚠ VISION_AND_SPECS writes "Y-offset 0.06". In rider.ts that 0.06 is the **Z** offset toward the nose, and the board origin is at wheel contact (Y=0), so Y=0 is correct. ✅ **Signed off by Game Director (Dec 11, 2026): `(0, 0, −0.06)` m.** |
| socket_blade_L / _R | shoeL / shoeR | (0, −0.06, −0.05) | at the sole centre: inline skates, grind shoes, heelys |
| socket_spraycan_R | handR | (0, −0.07, −0.02) | spray can |
| socket_hat | head | (0, 0.30, 0) | hats, helmets, witch hat brim |
| socket_jacket | chest | (0, 0.20, 0) | rigid jacket parts |
| socket_accessory_back | chest | (0, 0.22, 0.16) | backpack, tank |
| socket_vehicle | root | (0, 0, 0) | bike_root anchor for motorcycle/ebike. While seated, the rider root equals the bike root, and the hips go to the seat via socket_seat |
| socket_broomstaff | root | (0, hipsY − 0.06·s, 0) | broom saddle anchor while riding (straddle). It follows each character's real hip height. Carry/holster use socket_broom_carry/back |
| socket_grind_L / _R | shoeL / shoeR | (0, −0.06, −0.03) | grind contact (soap plate / soul / H-block), aligned to the rail by footPlanting |
| socket_vfx_hand_L / _R | handL / handR | (0, −0.05, 0) | lightning-hand VFX (Blaze, Volt, Inferno) |
| socket_vfx_aura | chest | (0, 0.15, 0) | aura VFX (Talia, Inferno) |

**Extended (20):** socket_spraycan_L, socket_grip_L/R (palm: grabs, handlebars, broom), socket_board_carry (handR), socket_board_back, socket_broom_back, socket_broom_carry, socket_face (visor/mask), socket_headphones, socket_vfx_eyes, socket_wrist_L (Talia watch), socket_hip_L/R (spray holster), socket_knee_L/R (Chrom/Inferno guards), socket_seat (bike seat / broom saddle), socket_camera_target, socket_police_badge, socket_police_radio, socket_baton.
Socket translations scale with the character (head sockets also scale with headScale).

**Item state machines** (`src/socketManager.ts`, with smoothstep blends like rider.ts):
- skateboard / cyber_board: `ride` (socket_board) ↔ `grab_L/grab_R` (grip) ↔ `carry` ↔ `back` ↔ `detached` (bail; handed to physics with a velocity) → `recover()`.
- broomstaff: `ride` (socket_broomstaff; the rider follows the broom through socket_seat ↔ saddle) ↔ `carry` (socket_broom_carry) ↔ `back` (socket_broom_back).
- motorcycle / ebike: `ride` (socket_vehicle; the rider follows the vehicle; `riderRootFromVehicle(seatWorld)`) ↔ `parked` / `detached`.
- inline skates / grind shoes: `worn` on socket_blade_L/R. spraycan: `spray` / `spray_L` / `holster`. Hats, visors, headphones, watch, police gear: `worn`.

**Stance:** regular puts the left foot at the nose (−Z) and the rider faces +X (toe edge +X). Goofy is the mirror. `demo_forward` reproduces rider.ts, where the rider faces along the board.

## 6. Gear rigs & IK/stance profiles (6 classes + ebike variant)

All gear faces −Z. The rigs are in `skeleton-spec.json → gearRigs`, the IK/stance profiles in `gearProfiles`, and the debug GLBs in `rigs/gear_*_rig.glb`.

| Class | Bones | Rider attach | Feet | Hands | Notes |
|---|---|---|---|---|---|
| skateboard | board_root, deck, deck_nose/tail, truck_f/b, wheel_fl/fr/bl/br | socket_board, rootLift 0.115 | deck targets by stance (regular/goofy/demo_forward), ollie pop (tail pitch around truck_b, front foot slides 13 cm), push (back foot strokes the ground) | grabs: indy/melon/nose/tail | Witch's broom-tail board adds an optional `boardBristles` chain |
| cyber_board | + thruster_fl/fr/bl/br, fin_l/r, wheel_1..4 | socket_board, rootLift 0.225 | as skateboard, plus hover bob | grabs | Chrom multi-wheel / Vex hover |
| inline_skates | skate_{l,r}_root/boot/cuff/frame/wheel_1..4/soulplate | socket_blade_L/R, soleLift 0.111 | stride (push angle 40°), carve, soul/royale grinds, wall-ride | — | cuff copies shin rotation at 0.6 |
| grind_shoes | gshoe_{l,r}_root/plate/heelwheel | socket_blade_L/R, soleLift 0.015 | walk/run, **soap grind: plate ⟂ rail, plate centre on the rail top**, heel_roll (heelys) | — | |
| motorcycle | bike_root, frame, fork, handlebar, grip_l/r, wheel_front, swingarm, wheel_rear, seat, peg_l/r, kickstand | socket_seat ↔ seat | footpegs | **handlebar grips (steer rotates the grips)** | lean ×1.1, chest −35° |
| ebike (variant) | + crank, pedal_l/r | socket_seat ↔ seat | **pedals (crank phase)** / pegs | grips | Blaze, Talia; stand_pedal / wheelie |
| broomstaff | broom_root, staff, staff_tip, grip_front, grip_rear, saddle, footrest_l/r, bristles_root, bristles_01..03 | socket_seat ↔ saddle (straddle) | footrests | **two-hand grip: L→grip_front, R→grip_rear** | carry/back sockets; bristle spring chain |

**Foot-planting runtime** (`src/footPlanting.ts`):
- `solveStance(spec, rig, input)` returns world ankle and wrist targets with surface-aligned rotations, knee/elbow poles, the hips target, the root pose, body yaw, torso pitch, gearDetached and ragdoll.
- It covers deck pitch/roll/height conformity (`conformBoard` from 4 wheel samples; tested on a 20° ramp), ramp normals, rail grinds (`boardOnRail`: 50-50 trucks on the rail line, boardslide ⟂), wall-ride (board up = wall normal), ollie crouch/pop compression, inline stride/carve, bike lean/steer/pedal, broom straddle, and **bail → `gearDetached` + `ragdoll` with IK weights 0**.
- `applyStance(rig, out)` places root and hips, applies body yaw and torso pitch, runs **reach-assist** (chest then hips lean, then a hip shift of 0.4 m at most, so hands and feet never hyper-extend), and finally runs the 2-bone IK.

**IK runtime** (`src/ikSolver.ts`):
- Analytical 2-bone with a pole vector and **hinge alignment**, so knees and elbows bend only on their hinge axis.
- Soft-IK zone, optional stretch (`maxStretch`), joint-limit clamping, end-effector orientation, `TargetSmoother` (half-life damping) and IK weight blending.

## 7. GLB / glTF 2.0, Three.js & C++ skinning contract (for the 3D Character & Gear Modeler)

1. Export **glTF 2.0 binary (.glb)**, Y-up, meters, character facing −Z, origin at the ground between the soles. Apply all transforms (scale = 1 on the armature and mesh).
2. **Bone names must match the spec exactly** (core 16 are required; extended and secondary are optional but use the spec names). Alias tables cover Mixamo and Blender rigs, but canonical names are preferred.
3. Hierarchy and parents must match §2. Rest/bind = the A-pose in `rigs/<id>_rig.glb`. **Skin against `rigs/<id>_rig.glb`** (or `rigs/rider-rig-base.glb` for Chrom base). It holds the exact joint TRS, the inverseBindMatrices and the socket nodes.
4. **At most 4 influences per vertex** (`JOINTS_0` + `WEIGHTS_0` only; `JOINTS_1` is rejected). Weights normalised to 1 ± 1e-3, none negative. `JOINTS_0` is UNSIGNED_BYTE up to 256 joints. `skin.inverseBindMatrices` is required, and `skin.skeleton` = `root`.
5. The skinned mesh node sits at the scene root (not under a bone). Socket empties (`socket_*`) are optional in your GLB; the runtime can add them from the spec.
6. Gear GLBs use the snake_case node names from §6, a −Z nose, and the origins listed. Wheels and other spinning parts are separate nodes.
7. Budgets (VISION): hero ≤ 12k tris, NPC ≤ 6k, boards/blades ≤ 3k.
8. **Validation:** put your GLB in `models/characters/`. Then the binder `inspectGltfSkeleton(spec, buildRig(spec, id), parseGlb(bytes).json)` reports missing core bones, parent mismatches, bad inverseBindMatrices and >4 influences, and `validateWeights()` checks normalisation. Rigging will also run the Khronos validator plus a Three.js GLTFLoader load (the same path as `scripts/validate-rig.mjs`).

**Three.js:**
- `GLTFLoader` → `SkinnedMesh.skeleton`. Then `inspectGltfSkeleton` → `jointToRig` → `applyRigToThree(rig, skinned.skeleton.bones, jointToRig)` each frame after IK.
- Or build bones directly with `toThreeSkeleton(THREE, rig)`.
- All modules are dependency-free TypeScript (erasable syntax; they run in Node 24 and Vite). The tests check that the Three.js world matrices match the runtime rig to 1e-5 m.

**C++:**
- `rigs/CanonicalSkeleton.h` provides `kBones` (name, parent, T, Q), `kSockets`, `kMandatorySockets` (the 14), `kBoneAliases` (mixamo/blender/snake), `constexpr FindBoneIndex / ResolveBoneIndex / FindSocketIndex` and `enum BoneId`, compatible with `Game/Animation/Skeleton.h` `Bone{name,parent}` and `OutfitSlot{name,boneID}`.
- `code/Engine/Assets/ModelLoader.cpp` (done, Dec 11): parses `skins[]` (joints, `jointParents`, `inverseBindMatrices` MAT4), `JOINTS_0` (u8/u16) + `WEIGHTS_0` (float, u8/u16 normalized; renormalized to sum 1) into `ModelPart::skinning`, rest `ModelNode::world`, `canonicalBone` per node, and `ModelMesh::sockets` (socket_* nodes / `extras.socket`; canonical sockets missing from a skinned GLB are synthesized from `kSockets`). Skinned vertices stay in bind space (the mesh node's transform is ignored, per glTF). Rigid meshes are unchanged.
- `code/Game/Animation/AnimationController` (done, Dec 11): samples `AnimationClipsData.h` clips (key-pair lerp + shortest-path slerp), demo→canonical mapping (L↔R swap, Euler (−x, y, −z)), cross-fades with `BlendTime()` windows and the Motion Lead's transition curves, FK → `BoneWorldMatrices()`, `SkinningMatrices()` (world × IBM), `GetSocketWorld(name)` (socket_board also carries the board channels). `BindModel(mesh)` drives any loaded skin; default is the canonical 24-bone table. Test: `ctest -R skinning_animation`.

## 8. Files & commands

```
rigging-motion/
  skeleton-spec.json            canonical spec (generated)
  RIG_SPEC.md                   this document
  rig_manifest.json             rigging section (merges; clips/blendMatrix sections reserved for the Motion lead)
  package.json / tsconfig.json  npm run rig:all = build:spec → export:glb → typecheck → validate
  src/math.ts rigTypes.ts rigBuilder.ts ikSolver.ts footPlanting.ts socketManager.ts secondaryMotion.ts
  scripts/build-spec.mjs export-base-rig-glb.mjs validate-rig.mjs
  rigs/rider-rig-base.glb, rigs/<12 riders>_rig.glb/.json, rigs/npc_*_rig.glb/.json, rigs/gear_<7>_rig.glb, rigs/CanonicalSkeleton.h
  qa/rig_validation_report.json / .md
```
Run it with: `cd rigging-motion && npm install && npm run rig:all`.

# CyberSkate Godot / Unity Skeleton Contract v3.0.0

**Locked baseline:** `origin/main` **4a8c29d**. The machine-readable contract is [GODOT_SKELETON_CONTRACT.json](GODOT_SKELETON_CONTRACT.json), including exact local and world rest transforms for Chrom, Blaze, Talia and Volt.

Chrom, Blaze, Talia and Volt are protected heroes. The rigging CLI refuses to process them or write to their filenames unless `--allow-overwrite-locked` is explicitly supplied. New characters start with Kira. The December 19 contract is archived under `archive/`.

## Coordinates and scene structure

- glTF 2.0, meters, right-handed, **+Y up**, **−Z forward**, ground **Y=0**. Quaternions are stored as x, y, z, w.
- Meshy sources normally face +Z and are rotated 180° around Y.
- The shipped rig places **Left\*** bones on **+X** and **Right\*** bones on **−X**. Preserve this convention; it differs from the December 19 rig.
- Scene: `<id>_rigged` → `Armature` → `Hips`, plus `<id>_rigged` → `<id>_mesh`. One mesh and one skin.
- **65 deform bones:** 27 core + 8 coat + 30 fingers. All four heroes have the same names, parents and skin order. Rest positions and rotations differ by character.
- Reference GLBs contain 68 nodes. New GLBs add 31 non-deforming wardrobe/VFX sockets, for 99 nodes. Godot 4.3 imports these sockets as additional Skeleton3D entries; they carry no skin weights. Unity glTFast keeps them as child transforms.
- The reference skeleton has no hair bones. Hair follows the head.

## Deform hierarchy

```text
Armature
└─ Hips
   ├─ Spine → Spine1 → Spine2
   │  ├─ Neck → Head → HeadTop_End
   │  ├─ LeftShoulder → LeftArm → LeftForeArm → LeftHand → LeftHandEnd
   │  └─ RightShoulder → RightArm → RightForeArm → RightHand → RightHandEnd
   ├─ LeftUpLeg → LeftLeg → LeftFoot → LeftToeBase → LeftToe_End
   ├─ RightUpLeg → RightLeg → RightFoot → RightToeBase → RightToe_End
   ├─ coatFrontL01 → coatFrontL02
   ├─ coatFrontR01 → coatFrontR02
   ├─ coatBackL01 → coatBackL02
   └─ coatBackR01 → coatBackR02

LeftHand  → finger{Thumb,Index,Middle,Ring,Pinky}L01 → …02 → …03
RightHand → finger{Thumb,Index,Middle,Ring,Pinky}R01 → …02 → …03
```

## Axes and animation

- Limbs extend primarily along **local −Y** and bend around **local X**. Rest rotations are not identity. New characters fit joint positions to the mesh and copy the selected template's world rest orientations for core and coat bones (default: Chrom).
- Godot composes `rest_rots[bone] * Quaternion.from_euler(...)`. Unity composes the rest rotation with its local delta.
- Godot remaps torso pitch from pose X to local Z for hips, spine, chest and head. Coat bones use local X for pitch and local Z for roll.
- Fingers close on grabs with **negative local X in Godot** and **positive local X in Unity**. Godot multipliers for the three phalanges are 0.55, 0.90 and 1.05; thumb multipliers are 0.65, 0.95 and 0.95.
- New finger bones point along local −Y and are oriented so negative X curls toward the palm.
- `skater_animator.gd::_apply_cloth()` is the sole Godot coat driver. Unity uses `SkatePose.cs`. Do not attach a second coat-motion script.

## Split meshes and wheels

| Primitive | Role | Skinning |
|---|---|---|
| 0 | body | Torso, head, arms, individual fingers and legs |
| 1 | jacket | Coat bones, with upper-jacket blending to hips/spine |
| 2 | skates | Same-side Foot, ToeBase and Toe_End |

Each generated primitive records its role in `extras.cyberskateRole`. Multiple source materials can produce more than one primitive per role; primitives remain ordered body, jacket, skates. All input triangles and embedded materials and textures are preserved. Incompatible boundary triangles duplicate corners to avoid stretched connections between coat, arms and legs. Ankle transition triangles remain in the body primitive so the replaceable skate primitive contains only foot weights.

Generated weights use at most four normalized influences per vertex. Verification rejects coat/leg, arm/coat/hip and cross-finger mixing. The original hero meshes contain some residual mixing and remain unchanged.

**Wheels are created at runtime**, not stored as GLB nodes. Godot `skater_controller.gd` creates `LeftFootSkate` and `RightFootSkate` BoneAttachment3D nodes. Each foot gets two wheels at foot-local **(0, −0.055, 0.042)** and **(0, 0.018, 0.042)**. Radius is 0.034 m and width is 0.020 m. Godot initializes wheel rotation Z to π/2 and spins with `wheel.rotate_x(speed / 0.034 * delta)`. Unity `SkatePose.cs` creates corresponding `Wheel` cylinders under the same feet and spins them around local X. Do not embed duplicate wheels. Alpha characters use roller skates only.

## Modular wardrobe and VFX — VISION_AND_SPECS §7D

Sockets are additive and do not change the locked 65-bone skin. At rest, sockets align with character axes (+Y up, −Z forward), except sockets defined by `boneLocalOffset`, which inherit the parent bone's axes.

- **Godot:** create a `BoneAttachment3D` under the Skeleton3D and set `bone_name` to the desired socket.
- **Unity:** find the named socket transform in the glTFast-loaded character and parent the item to it.
- **Existing heroes:** create runtime attachments on the parent bones listed below, using the offsets in the JSON. Do not rewrite hero GLBs.
- Bind replacement garments by bone name to the same 65-bone skeleton and author them against the character's fitted rest pose. Jacket and hoodie hems use coat bones; sleeves use arm bones; pants use hips and legs. Keep each garment separate with its own materials for colors, palettes, patterns and decals.
- When replacing skates, retain the existing runtime wheel attachments.
- Skate trails use `socket_trail_L` and `socket_trail_R`; trick trails use `socket_vfx_hand_L`, `socket_vfx_hand_R` and `socket_vfx_aura`; speed/blur lines use `socket_vfx_back`; grind sparks use `socket_vfx_grind_L` and `socket_vfx_grind_R`. Custom effects expose color, style and intensity.
- The contract provides attachment points. Wardrobe selection and VFX customization UI are implemented by the consuming game systems.

### Wardrobe slots

| Slot | Binding | Sockets | Replacement |
|---|---|---|---|
| skates | skinned | `socket_skate_L`, `socket_skate_R` | skates |
| jackets | skinned | `socket_jacket` | jacket |
| hoodies | skinned | `socket_hoodie`, `socket_hoodie_hood` | jacket |
| shirts | skinned | `socket_shirt` | — |
| pants | skinned | `socket_pants` | — |
| glasses | rigid | `socket_glasses`, `socket_shades` | — |
| shades | rigid | `socket_shades` | — |
| jewelry | rigid | `socket_jewelry_neck`, `socket_jewelry_ear_L`, `socket_jewelry_ear_R`, `socket_wrist_L`, `socket_jewelry_ring_L`, `socket_wrist_R`, `socket_jewelry_ring_R` | — |

### Socket list

| Socket | Parent bone | Slot | Kind |
|---|---|---|---|
| `socket_skate_L` | `LeftFoot` | skates | wardrobe |
| `socket_blade_L` | `LeftFoot` | skates | wardrobe |
| `socket_grind_L` | `LeftFoot` | skates | wardrobe |
| `socket_skate_R` | `RightFoot` | skates | wardrobe |
| `socket_blade_R` | `RightFoot` | skates | wardrobe |
| `socket_grind_R` | `RightFoot` | skates | wardrobe |
| `socket_jacket` | `Spine2` | jackets | wardrobe |
| `socket_hoodie` | `Spine2` | hoodies | wardrobe |
| `socket_hoodie_hood` | `Neck` | hoodies | wardrobe |
| `socket_shirt` | `Spine1` | shirts | wardrobe |
| `socket_pants` | `Hips` | pants | wardrobe |
| `socket_glasses` | `Head` | glasses | wardrobe |
| `socket_shades` | `Head` | glasses | wardrobe |
| `socket_hat` | `Head` | headwear | wardrobe |
| `socket_jewelry_neck` | `Neck` | jewelry | wardrobe |
| `socket_jewelry_ear_L` | `Head` | jewelry | wardrobe |
| `socket_jewelry_ear_R` | `Head` | jewelry | wardrobe |
| `socket_wrist_L` | `LeftForeArm` | jewelry | wardrobe |
| `socket_jewelry_ring_L` | `fingerRingL01` | jewelry | wardrobe |
| `socket_vfx_hand_L` | `LeftHand` | trick_trails | vfx |
| `socket_trail_L` | `LeftFoot` | skate_trails | vfx |
| `socket_vfx_grind_L` | `LeftFoot` | grind_sparks | vfx |
| `socket_wrist_R` | `RightForeArm` | jewelry | wardrobe |
| `socket_jewelry_ring_R` | `fingerRingR01` | jewelry | wardrobe |
| `socket_vfx_hand_R` | `RightHand` | trick_trails | vfx |
| `socket_trail_R` | `RightFoot` | skate_trails | vfx |
| `socket_vfx_grind_R` | `RightFoot` | grind_sparks | vfx |
| `socket_vfx_aura` | `Hips` | trick_trails | vfx |
| `socket_vfx_back` | `Spine2` | speed_lines | vfx |
| `socket_spraycan_R` | `RightHand` | graffiti | prop |
| `socket_accessory_back` | `Spine2` | accessories | wardrobe |

## Engine compatibility

**Godot 4.3:** preserve exact bone names and import as Skeleton3D. Do not retarget or rename bones. `skater_animator.gd` detects this rig when `LeftUpLeg` exists and `thighL` does not. The JSON records the full animator aliases and SkeletonProfileHumanoid mapping.

**Unity:** glTFast loads `unity/Assets/StreamingAssets/characters/<id>.glb` at runtime. `SkatePose.cs` animates named transforms directly; no Unity Humanoid Avatar is required. Keep names unique, use at most four normalized weights, and match inverse bind matrices to the rest pose. Unity rescales riders to 1.75 m.

## Reference rest transforms

Local translations are in meters; rotations are local quaternions (x, y, z, w). The JSON stores full-precision values, world positions and world axes.

### Chrom

Source: `godot/assets/models/characters/chrom.glb` at 4a8c29d.

| # | Bone | Parent | Local translation | Local rotation |
|---:|---|---|---|---|
| 0 | Hips | Armature | -0.0155, 0.9363, 0.0245 | 0, 0, 0, 1 |
| 1 | Spine | Hips | -0.0047, 0.0908, 0.0128 | -0.0194, 0.9978, 0.0636, 0.0012 |
| 2 | Spine1 | Spine | -0.0, 0.1097, -0.0 | 0.0554, 0.0012, 0.0166, 0.9983 |
| 3 | Spine2 | Spine1 | -0.0, 0.1016, 0.0 | -0.0523, -0.0009, -0.0113, 0.9986 |
| 4 | Neck | Spine2 | 0.0, 0.2365, -0.0 | 0.0605, 0.0009, 0.0141, 0.9981 |
| 5 | Head | Neck | 0.0, 0.0183, 0.0 | 0, 0, 0, 1 |
| 6 | HeadTop_End | Head | 0.0, 0.234, 0.0 | 0.0, -1.0, 0.0, 0.0 |
| 7 | LeftShoulder | Spine2 | -0.0838, -0.1598, -0.0043 | 0.0141, -0.9981, -0.0605, 0.0009 |
| 8 | LeftArm | LeftShoulder | 0.0708, 0.0001, -0.0006 | -0.0676, 0.9975, 0.0217, -0.0015 |
| 9 | LeftForeArm | LeftArm | 0.0, -0.1739, 0.0 | 0.0799, -0.7147, 0.0827, 0.6899 |
| 10 | LeftHand | LeftForeArm | -0.0, -0.1751, 0.0 | 0.0157, -0.9736, 0.2167, 0.0706 |
| 11 | LeftHandEnd | LeftHand | 0.0, -0.2535, 0.0 | -0.5381, 0.4084, -0.5414, 0.5005 |
| 12 | RightShoulder | Spine2 | 0.0737, -0.1554, -0.0043 | 0.0141, -0.9981, -0.0605, 0.0009 |
| 13 | RightArm | RightShoulder | -0.0708, 0.0001, -0.0006 | 0.0676, 0.9975, 0.0217, 0.0015 |
| 14 | RightForeArm | RightArm | -0.0, -0.1739, 0.0 | -0.0799, -0.7147, 0.0827, -0.6899 |
| 15 | RightHand | RightForeArm | 0.0, -0.1751, -0.0 | 0.0157, 0.9736, -0.2167, 0.0706 |
| 16 | RightHandEnd | RightHand | 0.0, -0.2535, -0.0 | -0.5381, -0.4084, 0.5414, 0.5005 |
| 17 | LeftUpLeg | Hips | 0.0919, -0.0262, -0.0024 | -0.0644, 0.899, -0.1414, -0.4095 |
| 18 | LeftLeg | LeftUpLeg | 0.0, -0.4661, -0.0 | -0.3493, 0.0184, 0.0068, 0.9368 |
| 19 | LeftFoot | LeftLeg | 0.0, -0.3475, -0.0 | 0.5755, 0.1451, -0.1046, 0.798 |
| 20 | LeftToeBase | LeftFoot | -0.0, -0.1531, -0.0 | -0.6623, 0.2574, -0.6536, -0.2608 |
| 21 | LeftToe_End | LeftToeBase | 0.0, -0.1625, 0.0 | 0.009, 0.3086, -0.8337, -0.4579 |
| 22 | RightUpLeg | Hips | -0.0919, -0.0262, -0.0024 | 0.0644, 0.899, -0.1414, 0.4095 |
| 23 | RightLeg | RightUpLeg | 0.0, -0.4661, -0.0 | -0.3493, -0.0184, -0.0068, 0.9368 |
| 24 | RightFoot | RightLeg | -0.0, -0.3475, -0.0 | 0.5755, -0.1451, 0.1046, 0.798 |
| 25 | RightToeBase | RightFoot | 0.0, -0.1531, -0.0 | -0.6623, -0.2574, 0.6536, -0.2608 |
| 26 | RightToe_End | RightToeBase | -0.0, -0.1625, 0.0 | -0.009, 0.3086, -0.8337, 0.4579 |
| 27 | coatFrontL01 | Hips | 0.2148, -0.0127, 0.0825 | 0.0616, 0.8802, -0.1191, 0.4552 |
| 28 | coatFrontL02 | coatFrontL01 | 0.0, -0.3504, -0.0 | -0.0616, -0.8802, 0.1191, 0.4552 |
| 29 | coatFrontR01 | Hips | -0.0843, 0.0574, 0.0669 | 0.0434, 0.9099, -0.0986, 0.4006 |
| 30 | coatFrontR02 | coatFrontR01 | 0.0, -0.4058, -0.0 | -0.0434, -0.9099, 0.0986, 0.4006 |
| 31 | coatBackL01 | Hips | 0.11, 0.0343, -0.0668 | 0.1152, -0.7783, 0.1497, 0.5988 |
| 32 | coatBackL02 | coatBackL01 | 0.0, -0.3919, 0.0 | -0.1152, 0.7783, -0.1497, 0.5988 |
| 33 | coatBackR01 | Hips | -0.1467, -0.002, -0.1061 | 0.0087, 0.8955, -0.0175, 0.4447 |
| 34 | coatBackR02 | coatBackR01 | -0.0, -0.3045, 0.0 | -0.0087, -0.8955, 0.0175, 0.4447 |
| 35 | fingerThumbL01 | LeftHand | 0.0101, -0.033, 0.0026 | -0.3316, 0.5369, -0.1566, -0.7597 |
| 36 | fingerThumbL02 | fingerThumbL01 | -0.0, -0.018, -0.0 | 0, 0, 0, 1 |
| 37 | fingerThumbL03 | fingerThumbL02 | -0.0, -0.018, -0.0 | 0, 0, 0, 1 |
| 38 | fingerIndexL01 | LeftHand | 0.0058, -0.026, 0.0107 | 0.1341, 0.7735, -0.2899, -0.5474 |
| 39 | fingerIndexL02 | fingerIndexL01 | 0.0, -0.0248, 0.0 | 0, 0, 0, 1 |
| 40 | fingerIndexL03 | fingerIndexL02 | 0.0, -0.0248, 0.0 | 0, 0, 0, 1 |
| 41 | fingerMiddleL01 | LeftHand | 0.0022, -0.0202, 0.0173 | 0.172, 0.766, -0.3165, -0.5325 |
| 42 | fingerMiddleL02 | fingerMiddleL01 | -0.0, -0.0268, 0.0 | 0, 0, 0, 1 |
| 43 | fingerMiddleL03 | fingerMiddleL02 | -0.0, -0.0268, 0.0 | 0, 0, 0, 1 |
| 44 | fingerRingL01 | LeftHand | -0.0013, -0.0145, 0.0239 | 0.2096, 0.7566, -0.3424, -0.5162 |
| 45 | fingerRingL02 | fingerRingL01 | 0.0, -0.0238, -0.0 | 0, 0, 0, 1 |
| 46 | fingerRingL03 | fingerRingL02 | 0.0, -0.0238, -0.0 | 0, 0, 0, 1 |
| 47 | fingerPinkyL01 | LeftHand | -0.0048, -0.0087, 0.0305 | 0.2461, 0.7455, -0.367, -0.499 |
| 48 | fingerPinkyL02 | fingerPinkyL01 | 0.0, -0.0193, -0.0 | 0, 0, 0, 1 |
| 49 | fingerPinkyL03 | fingerPinkyL02 | 0.0, -0.0193, -0.0 | 0, 0, 0, 1 |
| 50 | fingerThumbR01 | RightHand | -0.0223, -0.0053, -0.0233 | 0.384, -0.4865, -0.6082, 0.4959 |
| 51 | fingerThumbR02 | fingerThumbR01 | 0.0, -0.018, -0.0 | 0, 0, 0, 1 |
| 52 | fingerThumbR03 | fingerThumbR02 | 0.0, -0.018, -0.0 | 0, 0, 0, 1 |
| 53 | fingerIndexR01 | RightHand | -0.021, -0.0102, -0.0137 | -0.1365, -0.5189, -0.4655, 0.7039 |
| 54 | fingerIndexR02 | fingerIndexR01 | 0.0, -0.0234, -0.0 | 0, 0, 0, 1 |
| 55 | fingerIndexR03 | fingerIndexR02 | -0.0, -0.0234, -0.0 | 0, 0, 0, 1 |
| 56 | fingerMiddleR01 | RightHand | -0.02, -0.0142, -0.0058 | -0.1619, -0.5115, -0.4302, 0.726 |
| 57 | fingerMiddleR02 | fingerMiddleR01 | -0.0, -0.0253, 0.0 | 0, 0, 0, 1 |
| 58 | fingerMiddleR03 | fingerMiddleR02 | 0.0, -0.0253, -0.0 | 0, 0, 0, 1 |
| 59 | fingerRingR01 | RightHand | -0.019, -0.0183, 0.0021 | -0.1869, -0.5029, -0.3938, 0.7464 |
| 60 | fingerRingR02 | fingerRingR01 | 0.0, -0.0225, -0.0 | 0, 0, 0, 1 |
| 61 | fingerRingR03 | fingerRingR02 | 0.0, -0.0225, -0.0 | 0, 0, 0, 1 |
| 62 | fingerPinkyR01 | RightHand | -0.0179, -0.0223, 0.01 | -0.2111, -0.4932, -0.3572, 0.7646 |
| 63 | fingerPinkyR02 | fingerPinkyR01 | 0.0, -0.0183, -0.0 | 0, 0, 0, 1 |
| 64 | fingerPinkyR03 | fingerPinkyR02 | 0.0, -0.0183, 0.0 | 0, 0, 0, 1 |

### Blaze

Source: `godot/assets/models/characters/blaze.glb` at 4a8c29d.

| # | Bone | Parent | Local translation | Local rotation |
|---:|---|---|---|---|
| 0 | Hips | Armature | -0.0306, 0.749, 0.0226 | 0, 0, 0, 1 |
| 1 | Spine | Hips | -0.0024, 0.1578, 0.0185 | 0.0119, 0.9821, 0.1881, -0.0023 |
| 2 | Spine1 | Spine | 0.0, 0.0373, 0.0 | 0.1046, -0.0056, 0.029, 0.9941 |
| 3 | Spine2 | Spine1 | -0.0, 0.0767, -0.0 | -0.1671, 0.046, 0.1819, 0.9679 |
| 4 | Neck | Spine2 | 0.0, 0.0074, 0.0 | 0.2491, -0.0575, -0.2176, 0.942 |
| 5 | Head | Neck | 0.0, 0.211, 0.0 | 0, 0, 0, 1 |
| 6 | HeadTop_End | Head | 0.0, 0.5629, 0.0 | 0.0, -1.0, 0.0, 0.0 |
| 7 | LeftShoulder | Spine2 | -0.0715, 0.0178, 0.0691 | -0.2176, -0.942, -0.2491, -0.0575 |
| 8 | LeftArm | LeftShoulder | 0.0727, 0.0146, -0.0615 | -0.8292, 0.5256, 0.1019, -0.1607 |
| 9 | LeftForeArm | LeftArm | 0.0, -0.0572, 0.0 | -0.081, -0.7374, -0.6646, 0.0898 |
| 10 | LeftHand | LeftForeArm | 0.0, -0.1546, 0.0 | 0.8628, 0.016, -0.0273, 0.5046 |
| 11 | LeftHandEnd | LeftHand | 0.0, -0.0609, 0.0 | -0.1515, -0.4625, -0.7125, 0.5054 |
| 12 | RightShoulder | Spine2 | 0.0828, -0.0575, 0.0691 | -0.2176, -0.942, -0.2491, -0.0575 |
| 13 | RightArm | RightShoulder | -0.0727, 0.0146, -0.0615 | 0.8292, 0.5256, 0.1019, 0.1607 |
| 14 | RightForeArm | RightArm | -0.0, -0.0572, 0.0 | -0.081, 0.7374, 0.6646, 0.0898 |
| 15 | RightHand | RightForeArm | 0.0, -0.1546, 0.0 | -0.8628, 0.016, -0.0273, -0.5046 |
| 16 | RightHandEnd | RightHand | 0.0, -0.0609, 0.0 | -0.1515, 0.4625, 0.7125, 0.5054 |
| 17 | LeftUpLeg | Hips | 0.0878, -0.021, 0.001 | 0.0535, -0.8398, 0.0842, 0.5336 |
| 18 | LeftLeg | LeftUpLeg | -0.0, -0.3646, 0.0 | 0.1844, 0.6817, 0.1838, -0.6838 |
| 19 | LeftFoot | LeftLeg | -0.0, -0.3363, 0.0 | -0.8604, -0.0021, 0.0035, -0.5096 |
| 20 | LeftToeBase | LeftFoot | 0.0, -0.1621, 0.0 | 0.2961, -0.3374, 0.1127, 0.8864 |
| 21 | LeftToe_End | LeftToeBase | 0.0, -0.18, 0.0 | -0.0245, 0.3142, -0.8182, -0.4808 |
| 22 | RightUpLeg | Hips | -0.1057, -0.021, 0.001 | 0.0535, 0.8398, -0.0842, 0.5336 |
| 23 | RightLeg | RightUpLeg | 0.0, -0.3646, -0.0 | -0.1844, 0.6817, 0.1838, 0.6838 |
| 24 | RightFoot | RightLeg | -0.0, -0.3363, -0.0 | -0.8604, 0.0021, -0.0035, -0.5096 |
| 25 | RightToeBase | RightFoot | -0.0, -0.1621, 0.0 | 0.2961, 0.3374, -0.1127, 0.8864 |
| 26 | RightToe_End | RightToeBase | -0.0, -0.18, 0.0 | 0.0245, 0.3142, -0.8182, 0.4808 |
| 27 | coatFrontL01 | Hips | 0.2215, 0.1706, 0.115 | 0.0242, 0.9646, 0.0956, -0.2445 |
| 28 | coatFrontL02 | coatFrontL01 | 0.0, -0.2788, 0.0 | -0.0242, -0.9646, -0.0956, -0.2445 |
| 29 | coatFrontR01 | Hips | -0.1343, 0.2101, 0.1164 | 0.0312, 0.9642, -0.1322, 0.2276 |
| 30 | coatFrontR02 | coatFrontR01 | 0.0, -0.1661, -0.0 | -0.0312, -0.9642, 0.1322, 0.2276 |
| 31 | coatBackL01 | Hips | 0.1248, 0.1694, -0.0632 | 0.0974, -0.8402, 0.1609, 0.5086 |
| 32 | coatBackL02 | coatBackL01 | -0.0, -0.2223, 0.0 | -0.0974, 0.8402, -0.1609, 0.5086 |
| 33 | coatBackR01 | Hips | -0.1806, 0.2321, -0.1611 | 0.02, 0.9753, -0.0995, 0.196 |
| 34 | coatBackR02 | coatBackR01 | 0.0, -0.3295, -0.0 | -0.02, -0.9753, 0.0995, 0.196 |
| 35 | fingerThumbL01 | LeftHand | 0.0422, -0.0121, -0.0121 | 0.4262, -0.4995, 0.1054, 0.7468 |
| 36 | fingerThumbL02 | fingerThumbL01 | 0.0, -0.0235, 0.0 | 0, 0, 0, 1 |
| 37 | fingerThumbL03 | fingerThumbL02 | 0.0, -0.0235, 0.0 | 0, 0, 0, 1 |
| 38 | fingerIndexL01 | LeftHand | 0.0373, -0.0054, 0.0006 | 0.2906, -0.4549, 0.6331, 0.5549 |
| 39 | fingerIndexL02 | fingerIndexL01 | 0.0, -0.0326, 0.0 | 0, 0, 0, 1 |
| 40 | fingerIndexL03 | fingerIndexL02 | 0.0, -0.0326, 0.0 | 0, 0, 0, 1 |
| 41 | fingerMiddleL01 | LeftHand | 0.0333, 0.0, 0.011 | 0.2679, -0.4686, 0.6596, 0.523 |
| 42 | fingerMiddleL02 | fingerMiddleL01 | 0.0, -0.0352, -0.0 | 0, 0, 0, 1 |
| 43 | fingerMiddleL03 | fingerMiddleL02 | 0.0, -0.0352, -0.0 | 0, 0, 0, 1 |
| 44 | fingerRingL01 | LeftHand | 0.0294, 0.0055, 0.0214 | 0.2444, -0.4813, 0.6846, 0.4898 |
| 45 | fingerRingL02 | fingerRingL01 | 0.0, -0.0313, 0.0 | 0, 0, 0, 1 |
| 46 | fingerRingL03 | fingerRingL02 | 0.0, -0.0313, 0.0 | 0, 0, 0, 1 |
| 47 | fingerPinkyL01 | LeftHand | 0.0254, 0.0109, 0.0319 | 0.2208, -0.4926, 0.7076, 0.456 |
| 48 | fingerPinkyL02 | fingerPinkyL01 | 0.0, -0.0254, 0.0 | 0, 0, 0, 1 |
| 49 | fingerPinkyL03 | fingerPinkyL02 | 0.0, -0.0254, 0.0 | 0, 0, 0, 1 |
| 50 | fingerThumbR01 | RightHand | 0.0126, 0.0223, 0.0203 | -0.3703, -0.4768, 0.7121, 0.3584 |
| 51 | fingerThumbR02 | fingerThumbR01 | 0.0, -0.018, -0.0 | 0, 0, 0, 1 |
| 52 | fingerThumbR03 | fingerThumbR02 | 0.0, -0.018, -0.0 | 0, 0, 0, 1 |
| 53 | fingerIndexR01 | RightHand | 0.0089, 0.0235, 0.0102 | -0.5655, 0.0152, 0.8118, 0.145 |
| 54 | fingerIndexR02 | fingerIndexR01 | 0.0, -0.0234, -0.0 | 0, 0, 0, 1 |
| 55 | fingerIndexR03 | fingerIndexR02 | 0.0, -0.0234, -0.0 | 0, 0, 0, 1 |
| 56 | fingerMiddleR01 | RightHand | 0.0058, 0.0245, 0.0019 | -0.5641, 0.0431, 0.8179, 0.1048 |
| 57 | fingerMiddleR02 | fingerMiddleR01 | -0.0, -0.0253, 0.0 | 0, 0, 0, 1 |
| 58 | fingerMiddleR03 | fingerMiddleR02 | -0.0, -0.0253, 0.0 | 0, 0, 0, 1 |
| 59 | fingerRingR01 | RightHand | 0.0027, 0.0255, -0.0064 | -0.5613, 0.0708, 0.8221, 0.0643 |
| 60 | fingerRingR02 | fingerRingR01 | -0.0, -0.0225, -0.0 | 0, 0, 0, 1 |
| 61 | fingerRingR03 | fingerRingR02 | -0.0, -0.0225, -0.0 | 0, 0, 0, 1 |
| 62 | fingerPinkyR01 | RightHand | -0.0003, 0.0265, -0.0147 | -0.5572, 0.098, 0.8242, 0.0243 |
| 63 | fingerPinkyR02 | fingerPinkyR01 | 0.0, -0.0183, 0.0 | 0, 0, 0, 1 |
| 64 | fingerPinkyR03 | fingerPinkyR02 | 0.0, -0.0183, 0.0 | 0, 0, 0, 1 |

### Talia

Source: `godot/assets/models/characters/talia.glb` at 4a8c29d.

| # | Bone | Parent | Local translation | Local rotation |
|---:|---|---|---|---|
| 0 | Hips | Armature | 0.0023, 0.9095, 0.0384 | 0, 0, 0, 1 |
| 1 | Spine | Hips | -0.0005, 0.0823, 0.0246 | -0.003, 0.9937, 0.1125, 0.0003 |
| 2 | Spine1 | Spine | 0.0, 0.1173, -0.0 | 0.0548, 0.0003, 0.0011, 0.9985 |
| 3 | Spine2 | Spine1 | 0.0, 0.2967, -0.0 | -0.1271, -0.001, -0.0043, 0.9919 |
| 4 | Neck | Spine2 | 0.0, 0.0606, -0.0 | 0.1843, 0.0011, 0.0061, 0.9829 |
| 5 | Head | Neck | 0.0, 0.1124, 0.0 | 0, 0, 0, 1 |
| 6 | HeadTop_End | Head | 0.0, 0.1218, 0.0 | 0.0, -1.0, 0.0, 0.0 |
| 7 | LeftShoulder | Spine2 | -0.0464, -0.0081, 0.0342 | 0.0061, -0.9829, -0.1843, 0.0011 |
| 8 | LeftArm | LeftShoulder | 0.0453, 0.0048, -0.031 | -0.0334, 0.9981, 0.0515, -0.0017 |
| 9 | LeftForeArm | LeftArm | -0.0, -0.2541, 0.0 | 0.0557, -0.7567, 0.065, 0.6481 |
| 10 | LeftHand | LeftForeArm | -0.0, -0.2714, 0.0 | 0.0801, 0.8187, -0.1179, 0.5562 |
| 11 | LeftHandEnd | LeftHand | 0.0, -0.3672, -0.0 | 0.6157, -0.7751, 0.1339, -0.0474 |
| 12 | RightShoulder | Spine2 | 0.0513, -0.0069, 0.0342 | 0.0061, -0.9829, -0.1843, 0.0011 |
| 13 | RightArm | RightShoulder | -0.0453, 0.0048, -0.031 | 0.0334, 0.9981, 0.0515, 0.0017 |
| 14 | RightForeArm | RightArm | 0.0, -0.2541, 0.0 | -0.0557, -0.7567, 0.065, -0.6481 |
| 15 | RightHand | RightForeArm | -0.0, -0.2714, 0.0 | -0.0801, 0.8187, -0.1179, -0.5562 |
| 16 | RightHandEnd | RightHand | -0.0, -0.3672, -0.0 | -0.6157, -0.7751, 0.1339, 0.0474 |
| 17 | LeftUpLeg | Hips | 0.0795, -0.0255, -0.003 | -0.0199, 0.96, -0.0708, -0.2703 |
| 18 | LeftLeg | LeftUpLeg | 0.0, -0.4271, 0.0 | -0.1289, -0.4764, -0.0709, 0.8668 |
| 19 | LeftFoot | LeftLeg | -0.0, -0.3563, -0.0 | 0.6715, 0.0435, -0.0395, 0.7386 |
| 20 | LeftToeBase | LeftFoot | 0.0, -0.1434, -0.0 | -0.3245, 0.3263, -0.1204, -0.8796 |
| 21 | LeftToe_End | LeftToeBase | 0.0, -0.1764, -0.0 | -0.0072, 0.4325, -0.7695, -0.4698 |
| 22 | RightUpLeg | Hips | -0.0888, -0.0255, -0.003 | 0.0199, 0.96, -0.0708, 0.2703 |
| 23 | RightLeg | RightUpLeg | 0.0, -0.4271, 0.0 | -0.1289, 0.4764, 0.0709, 0.8668 |
| 24 | RightFoot | RightLeg | 0.0, -0.3563, -0.0 | 0.6715, -0.0435, 0.0395, 0.7386 |
| 25 | RightToeBase | RightFoot | -0.0, -0.1434, -0.0 | -0.3245, -0.3263, 0.1204, -0.8796 |
| 26 | RightToe_End | RightToeBase | 0.0, -0.1764, -0.0 | 0.0072, 0.4325, -0.7695, 0.4698 |
| 27 | coatFrontL01 | Hips | 0.1937, 0.089, 0.1093 | -0.0036, 0.9949, -0.0928, -0.0391 |
| 28 | coatFrontL02 | coatFrontL01 | -0.0, -0.3359, 0.0 | 0.0036, -0.9949, 0.0928, -0.0391 |
| 29 | coatFrontR01 | Hips | -0.1033, 0.0909, 0.09 | 0.0312, 0.9642, -0.1322, 0.2276 |
| 30 | coatFrontR02 | coatFrontR01 | 0.0, -0.1661, 0.0 | -0.0312, -0.9642, 0.1322, 0.2276 |
| 31 | coatBackL01 | Hips | 0.0842, 0.0908, -0.0908 | 0.0596, 0.7298, -0.0641, 0.678 |
| 32 | coatBackL02 | coatBackL01 | -0.0, -0.3016, 0.0 | -0.0596, -0.7298, 0.0641, 0.678 |
| 33 | coatBackR01 | Hips | -0.1769, 0.0887, -0.1409 | 0.0553, -0.7677, 0.0668, 0.635 |
| 34 | coatBackR02 | coatBackR01 | -0.0, -0.3196, -0.0 | -0.0553, 0.7677, -0.0668, 0.635 |
| 35 | fingerThumbL01 | LeftHand | -0.0164, 0.0019, -0.0282 | 0.626, 0.6847, 0.3713, -0.0386 |
| 36 | fingerThumbL02 | fingerThumbL01 | 0.0, -0.018, -0.0 | -0.0, 0.0, 0.0, 1.0 |
| 37 | fingerThumbL03 | fingerThumbL02 | 0.0, -0.018, 0.0 | 0.0, -0.0, 0.0, 1.0 |
| 38 | fingerIndexL01 | LeftHand | -0.0067, -0.0026, -0.0261 | 0.148, 0.7604, 0.6078, 0.1746 |
| 39 | fingerIndexL02 | fingerIndexL01 | 0.0, -0.0234, -0.0 | 0.0, 0.0, 0.0, 1.0 |
| 40 | fingerIndexL03 | fingerIndexL02 | 0.0, -0.0234, -0.0 | 0.0, 0.0, 0.0, 1.0 |
| 41 | fingerMiddleL01 | LeftHand | 0.0013, -0.0062, -0.0244 | 0.1104, 0.7667, 0.5985, 0.2044 |
| 42 | fingerMiddleL02 | fingerMiddleL01 | -0.0, -0.0253, -0.0 | 0.0, 0.0, -0.0, 1.0 |
| 43 | fingerMiddleL03 | fingerMiddleL02 | -0.0, -0.0253, -0.0 | 0.0, 0.0, 0.0, 1.0 |
| 44 | fingerRingL01 | LeftHand | 0.0092, -0.0099, -0.0227 | 0.0724, 0.7713, 0.5877, 0.2336 |
| 45 | fingerRingL02 | fingerRingL01 | 0.0, -0.0225, -0.0 | 0.0, -0.0, 0.0, 1.0 |
| 46 | fingerRingL03 | fingerRingL02 | 0.0, -0.0225, -0.0 | 0.0, -0.0, 0.0, 1.0 |
| 47 | fingerPinkyL01 | LeftHand | 0.0171, -0.0136, -0.021 | 0.0349, 0.7739, 0.5756, 0.2619 |
| 48 | fingerPinkyL02 | fingerPinkyL01 | -0.0, -0.0183, -0.0 | 0.0, 0.0, 0.0, 1.0 |
| 49 | fingerPinkyL03 | fingerPinkyL02 | -0.0, -0.0183, -0.0 | 0.0, 0.0, 0.0, 1.0 |
| 50 | fingerThumbR01 | RightHand | -0.036, -0.0598, 0.0263 | 0.4602, 0.7657, -0.428, 0.1365 |
| 51 | fingerThumbR02 | fingerThumbR01 | -0.0, -0.03, 0.0 | -0.0, -0.0, 0.0, 1.0 |
| 52 | fingerThumbR03 | fingerThumbR02 | -0.0, -0.03, 0.0 | 0.0, 0.0, 0.0, 1.0 |
| 53 | fingerIndexR01 | RightHand | -0.0171, -0.061, 0.0221 | 0.0701, 0.9809, -0.1475, -0.1053 |
| 54 | fingerIndexR02 | fingerIndexR01 | -0.0, -0.0416, 0.0 | 0.0, -0.0, 0.0, 1.0 |
| 55 | fingerIndexR03 | fingerIndexR02 | -0.0, -0.0416, 0.0 | 0.0, 0.0, 0.0, 1.0 |
| 56 | fingerMiddleR01 | RightHand | -0.0017, -0.0621, 0.0187 | 0.0217, 0.9832, -0.1422, -0.1125 |
| 57 | fingerMiddleR02 | fingerMiddleR01 | -0.0, -0.0449, 0.0 | -0.0, 0.0, 0.0, 1.0 |
| 58 | fingerMiddleR03 | fingerMiddleR02 | -0.0, -0.0449, 0.0 | 0.0, -0.0, 0.0, 1.0 |
| 59 | fingerRingR01 | RightHand | 0.0137, -0.0631, 0.0152 | -0.0269, 0.9831, -0.1365, -0.1193 |
| 60 | fingerRingR02 | fingerRingR01 | 0.0, -0.0399, -0.0 | -0.0, -0.0, 0.0, 1.0 |
| 61 | fingerRingR03 | fingerRingR02 | 0.0, -0.0399, -0.0 | 0.0, 0.0, 0.0, 1.0 |
| 62 | fingerPinkyR01 | RightHand | 0.0291, -0.0641, 0.0118 | -0.0745, 0.9806, -0.1305, -0.1258 |
| 63 | fingerPinkyR02 | fingerPinkyR01 | 0.0, -0.0324, 0.0 | 0.0, 0.0, 0.0, 1.0 |
| 64 | fingerPinkyR03 | fingerPinkyR02 | 0.0, -0.0324, 0.0 | 0.0, 0.0, 0.0, 1.0 |

### Volt

Source: `godot/assets/models/characters/volt.glb` at 4a8c29d.

| # | Bone | Parent | Local translation | Local rotation |
|---:|---|---|---|---|
| 0 | Hips | Armature | -0.0362, 0.7734, 0.1289 | 0, 0, 0, 1 |
| 1 | Spine | Hips | -0.0017, 0.3049, -0.0377 | 0.039, 0.99, -0.1353, 0.0053 |
| 2 | Spine1 | Spine | -0.0, 0.1094, 0.0 | -0.1191, 0.005, -0.0366, 0.9922 |
| 3 | Spine2 | Spine1 | -0.0, 0.1065, 0.0 | 0.1282, -0.0026, 0.0149, 0.9916 |
| 4 | Neck | Spine2 | 0.0, 0.2452, 0.0 | -0.1445, 0.0025, -0.0174, 0.9894 |
| 5 | Head | Neck | 0.0, 0.0483, 0.0 | 0, 0, 0, 1 |
| 6 | HeadTop_End | Head | 0.0, 0.2311, 0.0 | 0.0, -1.0, -0.0, 0.0 |
| 7 | LeftShoulder | Spine2 | -0.0697, -0.1135, 0.0414 | -0.0174, -0.9894, 0.1445, 0.0025 |
| 8 | LeftArm | LeftShoulder | 0.0658, -0.0058, -0.0284 | -0.0823, 0.9966, -0.0099, 0.0008 |
| 9 | LeftForeArm | LeftArm | 0.0, -0.3141, 0.0 | 0.092, -0.6797, 0.0865, 0.7226 |
| 10 | LeftHand | LeftForeArm | 0.0, -0.3185, 0.0 | 0.017, -0.9804, 0.0984, 0.1697 |
| 11 | LeftHandEnd | LeftHand | -0.0, -0.5358, 0.0 | -0.3892, 0.3945, -0.5564, 0.6191 |
| 12 | RightShoulder | Spine2 | 0.0766, -0.1187, 0.0414 | -0.0174, -0.9894, 0.1445, 0.0025 |
| 13 | RightArm | RightShoulder | -0.0658, -0.0058, -0.0284 | 0.0823, 0.9966, -0.0099, -0.0008 |
| 14 | RightForeArm | RightArm | -0.0, -0.3141, 0.0 | -0.092, -0.6797, 0.0865, -0.7226 |
| 15 | RightHand | RightForeArm | -0.0, -0.3185, 0.0 | 0.017, 0.9804, -0.0984, 0.1697 |
| 16 | RightHandEnd | RightHand | 0.0, -0.5358, 0.0 | -0.3892, -0.3945, 0.5564, 0.6191 |
| 17 | LeftUpLeg | Hips | 0.0402, -0.0605, 0.0184 | -0.1513, 0.8235, 0.2587, 0.4816 |
| 18 | LeftLeg | LeftUpLeg | 0.0, -0.2663, 0.0 | 0.2407, -0.1129, 0.0282, 0.9636 |
| 19 | LeftFoot | LeftLeg | 0.0, -0.3094, 0.0 | 0.2447, 0.5948, -0.1967, 0.74 |
| 20 | LeftToeBase | LeftFoot | 0.0, -0.1049, 0.0 | -0.6162, 0.3019, -0.2765, -0.6728 |
| 21 | LeftToe_End | LeftToeBase | 0.0, -0.1309, 0.0 | 0.1429, 0.5287, -0.7534, -0.3639 |
| 22 | RightUpLeg | Hips | -0.0403, -0.0605, 0.0184 | 0.1513, 0.8235, 0.2587, -0.4816 |
| 23 | RightLeg | RightUpLeg | 0.0, -0.2663, 0.0 | -0.2407, -0.1129, 0.0282, -0.9636 |
| 24 | RightFoot | RightLeg | -0.0, -0.3094, 0.0 | -0.2447, 0.5948, -0.1967, -0.74 |
| 25 | RightToeBase | RightFoot | 0.0, -0.1049, 0.0 | -0.6162, -0.3019, 0.2765, -0.6728 |
| 26 | RightToe_End | RightToeBase | 0.0, -0.1309, 0.0 | -0.1429, 0.5287, -0.7534, 0.3639 |
| 27 | coatFrontL01 | Hips | 0.1803, 0.2167, 0.0372 | 0.032, 0.9483, -0.1014, 0.299 |
| 28 | coatFrontL02 | coatFrontL01 | 0.0, -0.4007, -0.0 | -0.032, -0.9483, 0.1014, 0.299 |
| 29 | coatFrontR01 | Hips | -0.0261, 0.1247, 0.0431 | 0.0851, 0.7893, -0.1124, 0.5976 |
| 30 | coatFrontR02 | coatFrontR01 | 0.0, -0.3391, -0.0 | -0.0851, -0.7893, 0.1124, 0.5976 |
| 31 | coatBackL01 | Hips | 0.1978, 0.1627, -0.1015 | 0.0836, -0.7119, 0.086, 0.6919 |
| 32 | coatBackL02 | coatBackL01 | -0.0, -0.2418, 0.0 | -0.0836, 0.7119, -0.086, 0.6919 |
| 33 | coatBackR01 | Hips | -0.1875, 0.1777, -0.2418 | -0.0032, 0.9961, -0.042, -0.077 |
| 34 | coatBackR02 | coatBackR01 | 0.0, -0.3286, -0.0 | 0.0032, -0.9961, 0.042, -0.077 |
| 35 | fingerThumbL01 | LeftHand | 0.0016, 0.0178, -0.0407 | 0.8702, -0.2285, -0.3722, 0.228 |
| 36 | fingerThumbL02 | fingerThumbL01 | -0.0, -0.0229, 0.0 | 0, 0, 0, 1 |
| 37 | fingerThumbL03 | fingerThumbL02 | -0.0, -0.0229, 0.0 | 0, 0, 0, 1 |
| 38 | fingerIndexL01 | LeftHand | 0.0025, 0.0036, -0.0365 | -0.4959, 0.5407, 0.4148, -0.5383 |
| 39 | fingerIndexL02 | fingerIndexL01 | -0.0, -0.0318, 0.0 | 0, 0, 0, 1 |
| 40 | fingerIndexL03 | fingerIndexL02 | -0.0, -0.0318, 0.0 | 0, 0, 0, 1 |
| 41 | fingerMiddleL01 | LeftHand | 0.0032, -0.008, -0.0332 | -0.4686, 0.5645, 0.3877, -0.558 |
| 42 | fingerMiddleL02 | fingerMiddleL01 | -0.0, -0.0344, 0.0 | 0, 0, 0, 1 |
| 43 | fingerMiddleL03 | fingerMiddleL02 | -0.0, -0.0344, 0.0 | 0, 0, 0, 1 |
| 44 | fingerRingL01 | LeftHand | 0.004, -0.0196, -0.0298 | -0.4402, 0.5869, 0.3597, -0.5765 |
| 45 | fingerRingL02 | fingerRingL01 | -0.0, -0.0305, -0.0 | 0, 0, 0, 1 |
| 46 | fingerRingL03 | fingerRingL02 | -0.0, -0.0305, -0.0 | 0, 0, 0, 1 |
| 47 | fingerPinkyL01 | LeftHand | 0.0047, -0.0312, -0.0265 | -0.4112, 0.6076, 0.3313, -0.5933 |
| 48 | fingerPinkyL02 | fingerPinkyL01 | -0.0, -0.0248, 0.0 | 0, 0, 0, 1 |
| 49 | fingerPinkyL03 | fingerPinkyL02 | -0.0, -0.0248, 0.0 | 0, 0, 0, 1 |
| 50 | fingerThumbR01 | RightHand | -0.0015, 0.0015, -0.0332 | -0.307, 0.392, 0.824, -0.2704 |
| 51 | fingerThumbR02 | fingerThumbR01 | 0.0, -0.018, 0.0 | 0, 0, 0, 1 |
| 52 | fingerThumbR03 | fingerThumbR02 | 0.0, -0.018, 0.0 | 0, 0, 0, 1 |
| 53 | fingerIndexR01 | RightHand | -0.0026, -0.0072, -0.0264 | 0.2868, -0.6256, -0.4087, 0.5994 |
| 54 | fingerIndexR02 | fingerIndexR01 | 0.0, -0.0238, -0.0 | 0, 0, 0, 1 |
| 55 | fingerIndexR03 | fingerIndexR02 | 0.0, -0.0238, 0.0 | 0, 0, 0, 1 |
| 56 | fingerMiddleR01 | RightHand | -0.0036, -0.0144, -0.021 | 0.2556, -0.639, -0.3787, 0.6188 |
| 57 | fingerMiddleR02 | fingerMiddleR01 | 0.0, -0.0257, 0.0 | 0, 0, 0, 1 |
| 58 | fingerMiddleR03 | fingerMiddleR02 | 0.0, -0.0257, 0.0 | 0, 0, 0, 1 |
| 59 | fingerRingR01 | RightHand | -0.0045, -0.0215, -0.0155 | 0.2238, -0.6509, -0.3477, 0.6367 |
| 60 | fingerRingR02 | fingerRingR01 | -0.0, -0.0228, 0.0 | 0, 0, 0, 1 |
| 61 | fingerRingR03 | fingerRingR02 | -0.0, -0.0228, 0.0 | 0, 0, 0, 1 |
| 62 | fingerPinkyR01 | RightHand | -0.0054, -0.0287, -0.01 | 0.1919, -0.6609, -0.3164, 0.6528 |
| 63 | fingerPinkyR02 | fingerPinkyR01 | 0.0, -0.0186, 0.0 | 0, 0, 0, 1 |
| 64 | fingerPinkyR03 | fingerPinkyR02 | 0.0, -0.0186, 0.0 | 0, 0, 0, 1 |

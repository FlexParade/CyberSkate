# CyberSkate Automated Meshy Image-to-3D Auto-Rigging Pipeline

**Owner:** Rigging & Skeleton Lead (Pod 4)  
**Location:** `/workspace/CyberSkate/rigging-motion/`  
**Supports:** All 12 canonical CyberSkate roster characters (`chrom`, `blaze`, `talia`, `volt`, `kira`, `jinx`, `razor`, `vex`, `witch`, `inferno`, `luna`, `zeno`) defined in `skeleton-spec.json`.

---

## Quick Start (One-Line Commands)

Run from `/workspace/CyberSkate/rigging-motion/`:

```bash
# Rig, skin, align sockets, and QA-verify a single landed Meshy GLB:
npm run rig:meshy -- --character chrom

# Batch-rig ALL landed Meshy GLBs in /workspace/CyberSkate/meshy/outputs/:
npm run rig:meshy -- --all

# Custom input/output paths:
npm run rig:meshy -- --character blaze --in /workspace/CyberSkate/meshy/outputs/blaze.glb --out /workspace/CyberSkate/models/characters/blaze.glb

# Run the automated end-to-end self-test (Chrom, Blaze, Talia, Volt, Kira + Case B pre-rigged):
npm run rig:meshy:test
```

---

## What the Pipeline Does Automatically

1. **Full Asset Preservation (glTF 2.0 Binary):**
   - Decodes all mesh primitives (including interleaved `byteStride` vertex buffers and `UNSIGNED_INT` indices for high-poly Meshy meshes > 65k verts).
   - Preserves every PBR material, embedded PNG/JPEG/WebP texture, sampler, `TEXCOORD_0`/`TEXCOORD_1`, `NORMAL`, `TANGENT`, and `COLOR_0` verbatim.
   - Auto-generates smooth normals if an input primitive lacks `NORMAL`.

2. **Automatic Geometry Normalization:**
   - Applies all source node transforms cleanly into vertex positions/normals.
   - Rotates Meshy's default **+Z forward** to CyberSkate's canonical **Y-up, -Z forward** (override with `--facing -z|+x|-x|auto`).
   - Centers pelvis/torso X & Z at `(0, 0)` and ground-aligns soles (`minY = 0.0`).
   - Uniformly scales to the character's official height from `skeleton-spec.json` (e.g., Chrom 1.75 m, Blaze 1.80 m, Talia 1.70 m, Volt 1.82 m, Kira 1.66 m; override with `--height <m>`).

3. **Dual-Mode Rigging & Skinning:**
   - **Case A — Static Unrigged Meshy GLB (default for Meshy Image-to-3D):**
     - Instantiates the character's exact canonical hierarchy from `skeleton-spec.json` (16 locked core bones + 8 extended leaf bones + that character's secondary hair/cloth spring chains) with exact `inverseBindMatrices`.
     - Gently fits `thighL/R` X separation symmetrically within safe canonical tolerances (disable with `--no-fit-joints`).
     - Computes smooth, anatomical region-aware capsule/segment weights (`JOINTS_0` u16 + `WEIGHTS_0` f32, max 4 influences, strictly normalized to sum `1.0`, zero unweighted or root-only vertices, strict L/R limb isolation so left/right legs and arms never cross-pull).
   - **Case B — Pre-Rigged Meshy / Mixamo / Blender GLB:**
     - Auto-detects existing `skins[]`, remaps Mixamo/Meshy/Blender/Unity/Unreal bone names to CyberSkate canonical bone names via alias table + fuzzy matcher, merges & renormalizes weights, and injects missing canonical/secondary bones + all 34 sockets. (Pass `--force-auto-skin` to discard existing weights and run Case A.)

4. **All 34 Canonical Sockets Attached:**
   - Attaches all 34 canonical sockets including all 14 mandatory v1.3.1 sockets:
     - `socket_board` locked at `(0, 0, -0.06)` m wheel-flush contact on `root` across all 12 characters.
     - `socket_blade_L/R`, `socket_grind_L/R`, `socket_vehicle`, `socket_broomstaff`, `socket_spraycan_R`, `socket_hat`, `socket_jacket`, `socket_accessory_back`, `socket_vfx_hand_L/R`, `socket_vfx_aura`, plus carry/grip/camera/police sockets.

5. **Safe Procedural Backup:**
   - Before overwriting `/workspace/CyberSkate/models/characters/<id>.glb`, automatically backs up the existing procedural GLB once to `/workspace/CyberSkate/models/characters/_procedural_backup/<id>.glb` (never clobbers an existing backup; disable with `--no-backup`).

6. **Automatic Post-Rig QA Verification:**
   - Runs **Khronos `gltf-validator`** (asserts `0` errors).
   - Audits 24/24 canonical bones, character secondary chains, 34/34 sockets (14/14 mandatory + locked `socket_board`), grounding (`|minY| <= 0.005 m`), height (`±1.5%`), and PBR texture preservation.
   - Verifies 100% normalized weights, 0 NaNs, 0 out-of-range joints, 0 root-only vertices.
   - Evaluates CPU linear-blend skinning across **6 extreme poses** (`crouch`, `kickflip`, `grind_50_50`, `wall_ride`, `inline_stride`, `bike_broom`) asserting 0 NaN matrices, 0 NaN vertices, and no bounding-box collapse.
   - Parses with **Three.js `GLTFLoader`** and runs the C++ `cyberskate_skinning_animation` binary if built.
   - Writes reports to `qa/meshy_rig_report.json` and `qa/meshy_rig_report.md`.

---

## CLI Options Reference

| Flag | Default | Description |
|---|---|---|
| `--character <id>` | — | Rig a single roster character (`chrom`, `blaze`, `talia`, `volt`, `kira`, etc.) |
| `--all` | `false` | Batch-rig every `<id>.glb` matching the 12 roster characters in `--meshy-dir` |
| `--meshy-dir <dir>` | `/workspace/CyberSkate/meshy/outputs` | Input directory scanned by `--all` and default `--character` |
| `--in <path>` | `<meshy-dir>/<id>.glb` | Explicit input GLB path |
| `--out <path>` | `/workspace/CyberSkate/models/characters/<id>.glb` | Explicit output GLB path |
| `--backup-dir <dir>` | `.../models/characters/_procedural_backup` | One-time backup location before overwriting output |
| `--no-backup` | `false` | Skip backing up existing output GLB |
| `--facing <axis>` | `+z` | Input forward axis: `+z` (Meshy default), `-z`, `+x`, `-x`, `auto` |
| `--height <meters>` | `skeleton-spec.json` | Override target height in meters |
| `--no-fit-joints` | `false` | Skip mesh-slice symmetric thighX refinement |
| `--force-auto-skin` | `false` | Force Case A anatomical skinning even on pre-rigged input GLBs |
| `--skip-verify` | `false` | Skip post-rig QA checks |
| `--report-dir <dir>` | `rigging-motion/qa` | Output directory for `meshy_rig_report.json/.md` |

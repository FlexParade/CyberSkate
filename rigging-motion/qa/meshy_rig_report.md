# CyberSkate Meshy Auto-Rigging QA Report

- **Generated:** 2026-12-19T09:29:32.834Z
- **Characters Processed:** 1
- **Overall Status:** PASS
- **C++ ModelLoader/AnimationController Check:** SKIPPED (binary not built)

| Character | Mode | Verts | Bones | Sockets | Mats/Tex | Height (m) | Khronos Errors | Checks | Status |
|---|---|---:|---:|---:|---|---:|---:|---:|---|
| chrom | case_a_static_autorrig | 312 | 41 (17 sec) | 37 | 1/1 | 1.75 | 0 | 16/16 | PASS |

## chrom
- Input: `/workspace/CyberSkate/rigging-motion/qa/_meshy_selftest_tmp/chrom_cli_in.glb`
- Output: `/workspace/CyberSkate/rigging-motion/qa/_meshy_selftest_tmp/chrom_cli_out.glb`
- [x] **khronos_gltf_validator**: 0 errors, 0 warnings
- [x] **core_bones_16**: missingCore=0
- [x] **canonical_bones_24**: nodes=79, skinJoints=41
- [x] **secondary_chains**: expected=17, missing=0
- [x] **sockets_34_all**: total=34, missing=0
- [x] **sockets_14_mandatory**: mandatory=14, missing=0
- [x] **socket_board_locked_offset**: translation=[0, 0, -0.06]
- [x] **webdemo_16_bone_contract**: required=16, missing=0
- [x] **sockets_neon_trails**: checked=10, missing=0
- [x] **ground_aligned_minY_0**: minY=0.0000m
- [x] **height_matches_spec**: actual=1.7500m, expected=1.7500m
- [x] **weights_normalized**: verts=312, badSum=0, nan=0
- [x] **joints_in_range_and_deform**: badJoints=0, rootOnly=0
- [x] **extreme_poses_no_nan_no_collapse**: poses=6, nanMats=0, nanVerts=0, collapsed=[]
- [x] **threejs_loader_and_skeleton**: skinnedMeshes=1, bones=41/41
- [x] **pbr_materials_textures_preserved**: materials=1, textures=1


# Rig Validation Report (Rigging & Skeleton Lead)

Generated: 2026-12-19T09:29:35.679Z · spec 1.0.0

**Total: 12383/12383 checks passed, 0 failed.**

| Suite | Pass | Fail | ms | Key metrics |
|---|---|---|---|---|
| spec: schema, locked contract, acyclic hierarchy | 5 | 0 | 1 | bones=24, sockets=34, chainTemplates=23, errors=0 |
| rigs: 12 characters + 3 NPC variants build, proportions & secondary chains | 2626 | 0 | 7 | characters=12, npcs=3 |
| ik: 2-bone convergence (legs/arms, stance/crouch/grab sweeps, all characters) | 3060 | 0 | 63 | solves=1056, worstErrorMm=0, worstKneeOffAxisDeg=0, clampChecks=24 |
| planting: 6 gear classes (+ebike) × states × stances × all characters | 5741 | 0 | 171 | cases=153, solves=914, worstFootErrorMm=0, worstHandErrorMm=0, kneeLimitViolations=0, gearStateCoverage=47, gearsCovered=skateboard/cyber_board/inline_skates/grind_shoes/ebike/motorcycle/broomstaff |
| secondary: hair/cloth spring chains stable, length-preserving, angle-limited, settle | 241 | 0 | 1887 |  |
| sockets: 14 mandatory + extended, state machines (board/broom/bike), blends, detach/recover | 557 | 0 | 6 | attachOps=53, lockedSockets=socket_board/socket_blade_L/socket_blade_R/socket_spraycan_R/socket_hat/socket_jacket/socket_accessory_back/socket_vehicle/socket_broomstaff/socket_grind_L/socket_grind_R/socket_vfx_hand_L/socket_vfx_hand_R/socket_vfx_aura |
| rider.ts mapping: +Z demo → -Z canonical | 2 | 0 | 0 |  |
| glb: glTF 2.0 validity (Khronos), skin binding, weights, three.js GLTFLoader/SkinnedMesh | 151 | 0 | 102 | files=23, khronosErrors=0, khronosWarnings=0 |

No failures.

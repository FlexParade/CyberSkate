# Fluidity QA checklist (Pod 4): automated by `qa/qa-motion.mjs`

Each item below is a check that the runner executes. See `MOTION_QA_REPORT.md` for the latest counts.

- [x] Every source animation reference is covered: AnimationState, PlayerState, MovementState, TrickType, ExpressionState, CharacterAnimations, rider.ts clips, sim tricks, TrickDatabase and GrindFlow (suite A).
- [x] Every GD §4 clip ID resolves; all brief clips and all 7 bike states exist (A).
- [x] Clip validity: durations, sorted keys, finite values, joint limits re-derived from `skeleton-spec.json`, no Euler wraps, intra-clip velocity budgets (B).
- [x] BONE_MAP uses the Rigging lead's exact bone and socket names (B).
- [x] Loop seams are C0 and C1 (C).
- [x] Zero linear ramps: cubic/spring curves only (D).
- [x] 0.06 s rail snap-on and ollie snap; 0.08 s landing; 0.12–0.18 s cruise/turn/manual band (D).
- [x] Σ blend weights = 1 per group every frame; no velocity spikes on any allowed edge; rapid-interrupt stress test (D).
- [x] Banking into turns, velocity lean, look-ahead, landing spring vs impact, frame-rate-independent springs, balance sway, wall roll, edge-case inputs (E).
- [x] Bike lean, suspension, wheelie weight shift, bunny-hop preload + pop for BMX, e-bike and motorcycle (F).
- [x] Crouch→pop, board-flip separation and catch, knee compression, powerslide, JSRF stride, low-COG carve, banked wall lean, rail_lock within 0.06 s, balance sway (G).
- [x] Foot contact ≤ 2 cm in clips and ≤ 2.5 cm at runtime (H).
- [x] Combo chains with zero dead frames and zero pose pops (I).
- [x] Secondary motion for coats, poncho, cape, skirt and hair, for all 12 riders (Razor added: fringe, hood, jean chains, vest hem), including ZENO's split-dyed locs; every rig spring bone driven; names match `rigs/*_rig.json` (J).
- [x] C++ header compiles and matches TS; strict tsc passes; rig_manifest sections are present (K).

**Manual (visual) review still recommended:** silhouettes of the JSRF stride, the powerslide and the heavy-landing crouch in the web demo.

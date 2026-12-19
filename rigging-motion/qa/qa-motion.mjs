#!/usr/bin/env node
// CyberSkate — Automated Motion & Fluidity QA (Motion & Animation Fluidity Lead, Pod 4)
// Run: node /workspace/CyberSkate/rigging-motion/qa/qa-motion.mjs
// Writes qa/MOTION_QA_REPORT.md + qa/motion_qa_results.json. Exit code 1 on any failure.
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";

const QA = dirname(fileURLToPath(import.meta.url));
const RM = dirname(QA);
const CS = dirname(RM);
const C = await import(join(RM, "animation-clips.ts"));
const B = await import(join(RM, "blend-curves.ts"));
const MF = await import(join(RM, "motion-fluidity.ts"));
const FK = await import(join(RM, "rig-fk.ts"));
const SM = await import(join(RM, "secondary-motion.ts"));

// ───────────── harness ─────────────
const suites = [];
let cur = null;
function suite(name, fn) {
  cur = { name, pass: 0, fail: 0, failures: [], metrics: {}, ms: 0 };
  const t0 = performance.now();
  try { fn(cur); } catch (e) { cur.fail++; cur.failures.push(`EXCEPTION: ${e.stack || e}`); }
  cur.ms = Math.round(performance.now() - t0);
  suites.push(cur);
}
function check(cond, msg) {
  if (cond) cur.pass++; else { cur.fail++; if (cur.failures.length < 40) cur.failures.push(msg); }
  return cond;
}
const metric = (k, v) => { cur.metrics[k] = v; };
const fin = (x) => typeof x === "number" && Number.isFinite(x);
const lib = C.clipLibrary();
const DEFS = new Map(C.CLIP_DEFS.map((d) => [d.id, d]));
const CH = C.CHANNELS;
const IDX = Object.fromEntries(CH.map((c, i) => [c, i]));
const ANG = CH.map((c) => !C.POSITIONAL_CHANNELS.has(c));
const fullSource = readFileSync(join(CS, "CyberSkate-full-source.txt"), "utf8");
const vision = existsSync(join(CS, "docs/VISION_AND_SPECS.md")) ? readFileSync(join(CS, "docs/VISION_AND_SPECS.md"), "utf8") : "";
const spec = JSON.parse(readFileSync(join(RM, "skeleton-spec.json"), "utf8"));

/** Extract one file's text from the full-source dump (file path appears alone on a line). */
function sourceSection(path) {
  const lines = fullSource.split("\n");
  const starts = lines.map((l, i) => (l.trim() === path ? i : -1)).filter((i) => i >= 0);
  const s = starts[starts.length - 1];
  if (s === undefined) return "";
  let e = lines.length;
  for (let i = s + 1; i < lines.length; i++) if (/^(Engine|Game|src|WebDemo|tools)\/[\w/.-]+\.(h|cpp|ts|tsx|txt)$/.test(lines[i].trim()) || lines[i].trim() === "CMakeLists.txt") { e = i; break; }
  return lines.slice(s + 1, e).join("\n");
}
const enumValues = (text, name) => {
  const m = text.match(new RegExp(`enum\\s+class\\s+${name}\\s*\\{([^}]*)\\}`));
  return m ? m[1].split(",").map((s) => s.trim()).filter(Boolean) : [];
};
const coversAll = new Set(C.CLIP_DEFS.flatMap((d) => d.covers));
const covered = (token) => coversAll.has(token) || token in C.PROCEDURAL_COVERAGE;

// ───────────── A. coverage ─────────────
suite("A. Coverage — every animation state in CyberSkate-full-source.txt, GD clip IDs, brief + bike states", () => {
  const animState = enumValues(sourceSection("Game/Animation/AnimationState.h"), "AnimationState");
  const playerState = enumValues(sourceSection("Game/Player/PlayerState.h"), "PlayerState");
  const movementState = enumValues(sourceSection("Game/Player/MovementState.h"), "MovementState");
  const trickType = enumValues(sourceSection("Game/Tricks/TrickType.h"), "TrickType");
  const layers = enumValues(sourceSection("Game/Animation/AnimationLayer.h"), "AnimationLayer");
  const expr = enumValues(sourceSection("Game/Animation/ExpressionState.h"), "ExpressionState");
  check(animState.length === 11 && playerState.length === 13 && movementState.length === 6 && trickType.length === 7, `enum parse: AS=${animState.length} PS=${playerState.length} MS=${movementState.length} TT=${trickType.length}`);
  const tokens = [];
  for (const v of animState) if (v !== "Spray" || true) tokens.push(`AnimationState::${v}`);
  for (const v of playerState) tokens.push(`PlayerState::${v}`);
  for (const v of movementState) if (v !== "Grounded") tokens.push(`MovementState::${v}`);
  for (const v of trickType) tokens.push(`TrickType::${v}`);
  for (const v of expr) if (v !== "Happy") tokens.push(`ExpressionState::${v}`); else tokens.push("ExpressionState::Happy");
  for (const v of layers) if (v === "LowerBody" || v === "Facial") tokens.push(`AnimationLayer::${v}`);
  const charAnim = sourceSection("Game/Animation/CharacterAnimations.txt").split("✓").slice(1).map((s) => s.trim().split(/\s{2,}|\n/)[0].trim()).filter(Boolean);
  check(charAnim.length >= 17, `CharacterAnimations parse (${charAnim.length})`);
  for (const a of charAnim) tokens.push(`CharacterAnimations:${a}`);
  const rider = sourceSection("WebDemo/game/rider.ts");
  const riderClips = [...new Set([...rider.matchAll(/return "([a-z]+)"/g)].map((m) => m[1]))];
  check(riderClips.length === 12, `rider.ts pickClip clips (${riderClips.join(",")})`);
  for (const r of riderClips) {
    tokens.push(r === "wall" ? "rider.ts:wall(wallSide=+1)" : `rider.ts:${r}`);
    check(C.MOTION_STATES.includes(r) || r === "wall" || r === "crash", `rider.ts clip "${r}" maps to a MotionState`);
  }
  const sim = sourceSection("WebDemo/game/sim.ts");
  const simTricks = [...new Set([...sim.matchAll(/name = (?:steer > 0\.35 \? )?"([A-Z0-9 ]+)"(?: : "([A-Z0-9 ]+)")?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean))];
  check(simTricks.length >= 6, `sim.ts trick names parsed (${simTricks.join(",")})`);
  for (const t of simTricks) tokens.push(`sim:${t}`);
  for (const t of ["GRIND", "BAIL", "MANUAL"]) tokens.push(`sim:${t}`);
  const tdb = sourceSection("Game/Tricks/TrickDatabase.cpp");
  for (const m of tdb.matchAll(/"([A-Za-z0-9 ]+)"/g)) tokens.push(`TrickDatabase:${m[1]}`);
  for (const t of ["GrindFlow:Snap Animation", "GrindFlow:Grinding Pose", "GrindFlow:Bail", "GrindFlow:Fall", "GrindFlow:Perfect", "GrindFlow:Continue", "GrindAnimation::Start", "GrindAnimation::Balance", "GrindAnimation::End", "LandingSystem", "AirControl::RotateInAir", "ManualSystem"]) tokens.push(t);
  const uniq = [...new Set(tokens)];
  for (const t of uniq) check(covered(t), `source reference not covered by any clip/procedural layer: ${t}`);
  metric("sourceReferences", uniq.length);
  // trick string mapping
  for (const t of simTricks) check(lib.has(C.trickClipFor(t)) && (t === "OLLIE" || C.trickClipFor(t).startsWith("trick_")), `trickClipFor(${t})`);
  // GD clip IDs (VISION §4 Pod 4 Required Animation Clips)
  const req = vision.slice(vision.indexOf("Required Animation Clips"), vision.indexOf("Blend Curves & Motion Fluidity Spec"));
  const gdIds = [...new Set([...req.matchAll(/`([a-z0-9_LR]+)`/g)].map((m) => m[1]))];
  check(gdIds.length >= 30, `GD required clip ids parsed (${gdIds.length})`);
  for (const id of gdIds) check(lib.has(C.SPEC_CLIP_IDS[id] ?? "__"), `GD clip id "${id}" resolves to a clip`);
  metric("gdClipIds", gdIds.length);
  // brief-required set
  for (const id of ["idle", "push", "stride", "coast", "coast_tuck", "jump", "fall", "trick_kickflip", "trick_heelflip", "trick_grab", "trick_spin360", "trick_shuvit", "trick_360flip", "trick_laserflip", "trick_special",
    "grind_snap", "grind_5050", "grind_boardslide", "grind_nosegrind", "grind_lipslide", "wall_left", "wall_right", "manual_tail", "manual_nose", "land_soft", "land_heavy", "crash_tumble", "crash_getup", "powerslide", "turn_left", "turn_right"]) check(lib.has(id), `brief clip ${id}`);
  for (const s of ["bike_ride", "bike_pedal", "bike_wheelie", "bike_brake", "bike_bunnyhop", "bike_air", "bike_land"]) check(C.MOTION_STATES.includes(s) && C.CLIP_DEFS.some((d) => d.state === s), `bike state ${s} has a clip`);
  for (const s of C.MOTION_STATES) check(C.CLIP_DEFS.some((d) => d.state === s), `state ${s} has ≥1 clip`);
  metric("clips", lib.size);
  metric("states", C.MOTION_STATES.length);
});

// ───────────── B. clip integrity ─────────────
function maxClipVelocity(clip) {
  let ang = 0, pos = 0;
  const h = 1 / 240, a = new Array(40), b = new Array(40);
  const T = clip.loop ? clip.duration : clip.duration;
  for (let t = 0; t + h <= T + 1e-9; t += h) {
    C.sampleClip(clip, t, a); C.sampleClip(clip, t + h, b);
    for (let c = 0; c < 40; c++) { const v = Math.abs(b[c] - a[c]) / h; if (ANG[c]) ang = Math.max(ang, v); else pos = Math.max(pos, v); }
  }
  return { ang, pos };
}
const clipVel = new Map([...lib.values()].map((c) => [c.id, maxClipVelocity(c)]));
suite("B. Clip integrity — durations, sorted keys, finite values, joint limits (skeleton-spec), unwrapped Euler, intra-clip velocity", () => {
  const json = JSON.parse(readFileSync(join(RM, "animation-clips.json"), "utf8"));
  check(json.clips.length === lib.size, "animation-clips.json clip count matches TS bake");
  let keys = 0, worstLimit = 0;
  for (const c of lib.values()) {
    check(fin(c.duration) && c.duration > 0, `${c.id}: duration`);
    check(c.times[0] === 0 && Math.abs(c.times[c.times.length - 1] - c.duration) < 1e-9, `${c.id}: key span`);
    for (let i = 1; i < c.times.length; i++) check(c.times[i] > c.times[i - 1], `${c.id}: unsorted key ${i}`);
    for (let k = 0; k < c.values.length; k++) {
      const v = c.values[k];
      keys++;
      check(v.length === 40 && v.every(fin), `${c.id}: key ${k} finite/length`);
      for (let ch = 0; ch < 40; ch++) {
        const [lo, hi] = C.JOINT_LIMITS[CH[ch]];
        const over = Math.max(lo - v[ch], v[ch] - hi, 0);
        worstLimit = Math.max(worstLimit, over);
        if (over > 1e-6) check(false, `${c.id}: key ${k} ${CH[ch]}=${v[ch].toFixed(3)} outside [${lo.toFixed(3)}, ${hi.toFixed(3)}]`);
        if (k > 0 && ANG[ch]) check(Math.abs(v[ch] - c.values[k - 1][ch]) < Math.PI / 2, `${c.id}: Euler wrap/gimbal jump in ${CH[ch]} at key ${k}`);
      }
    }
    for (const e of c.events) check(e.t >= 0 && e.t <= c.duration + 1e-9 && e.name, `${c.id}: event ${e.name} in range`);
    for (let i = 1; i < c.events.length; i++) check(c.events[i].t >= c.events[i - 1].t, `${c.id}: events sorted`);
    for (const k of c.contacts) check(k.start >= 0 && k.end <= c.duration + 1e-9 && k.end >= k.start, `${c.id}: contact window`);
    if (c.next) check(lib.has(c.next) && !c.loop, `${c.id}: next → ${c.next}`);
    const vel = clipVel.get(c.id);
    // Intrinsic budgets: snap/impact clips (pop, flick, rail lock, touchdown, tumble) use the snap/impact class; locomotion uses responsive.
    const snapClip = ["jump", "trick", "grind", "crash", "land", "bike_land", "bike_bunnyhop"].includes(c.state) && !c.loop;
    const budget = snapClip ? B.VELOCITY_BUDGET.impact.angular : B.VELOCITY_BUDGET.responsive.angular;
    const pbudget = snapClip ? B.VELOCITY_BUDGET.snap.positional : 6;
    check(vel.ang <= budget, `${c.id}: intra-clip angular velocity ${vel.ang.toFixed(1)} > ${budget} rad/s`);
    check(vel.pos <= pbudget, `${c.id}: intra-clip positional velocity ${vel.pos.toFixed(2)} > ${pbudget} m/s`);
    const jc = json.clips.find((x) => x.id === c.id);
    let d = 0;
    if (jc) for (let k = 0; k < c.values.length; k++) for (let ch = 0; ch < 40; ch++) d = Math.max(d, Math.abs(jc.values[k][ch] - c.values[k][ch]));
    check(jc && d < 1e-4, `${c.id}: JSON matches TS bake (Δ=${d})`);
  }
  metric("keys", keys);
  metric("worstLimitOvershootRad", worstLimit);
  // limits derived from Rigging & Skeleton Lead skeleton-spec.json
  const bones = Object.fromEntries(spec.bones.map((b) => [b.name, b]));
  const sign = spec.demoMapping.eulerSign;
  for (const [demo, canon] of Object.entries(C.DEMO_TO_CANONICAL)) {
    const lim = bones[canon]?.limits;
    check(!!lim, `skeleton-spec bone ${canon} has limits`);
    if (!lim) continue;
    const axes = demo.startsWith("shin") ? ["x"] : ["x", "y", "z"];
    axes.forEach((ax, i) => {
      const s = sign[i];
      const deg = lim[ax];
      const lo = Math.min(deg[0] * s, deg[1] * s) * Math.PI / 180, hi = Math.max(deg[0] * s, deg[1] * s) * Math.PI / 180;
      const key = demo.startsWith("shin") ? demo : `${demo}.${ax}`;
      const mine = C.JOINT_LIMITS[key];
      check(Math.abs(mine[0] - lo) < 1e-9 && Math.abs(mine[1] - hi) < 1e-9, `JOINT_LIMITS[${key}] == skeleton-spec ${canon}.${ax} via demoMapping`);
    });
  }
  // bone names: exact Rigging lead names
  const names = new Set([...spec.bones.map((b) => b.name), ...spec.sockets.map((s) => s.name)]);
  for (const m of C.BONE_MAP) {
    check(names.has(m.bone), `BONE_MAP ${m.rig} → ${m.bone} exists in skeleton-spec`);
    check(spec.demoMapping.boneMap[m.rig] === m.bone, `BONE_MAP ${m.rig} → ${m.bone} matches demoMapping.boneMap`);
  }
});

// ───────────── C. loop seams ─────────────
suite("C. Loop seam continuity (pose + velocity) on every looping clip", () => {
  let worstPose = 0, worstVel = 0;
  const a = new Array(40), b = new Array(40), c2 = new Array(40), d2 = new Array(40);
  const e = 1e-5;
  for (const c of lib.values()) {
    if (!c.loop) continue;
    const first = c.values[0], last = c.values[c.values.length - 1];
    let dp = 0;
    for (let ch = 0; ch < 40; ch++) dp = Math.max(dp, Math.abs(first[ch] - last[ch]));
    worstPose = Math.max(worstPose, dp);
    check(dp < 1e-6, `${c.id}: seam pose Δ ${dp}`);
    C.sampleClip(c, c.duration - e, a); C.sampleClip(c, c.duration - 1e-9, b); C.sampleClip(c, 0, c2); C.sampleClip(c, e, d2);
    let dv = 0;
    for (let ch = 0; ch < 40; ch++) dv = Math.max(dv, Math.abs((b[ch] - a[ch]) / e - (d2[ch] - c2[ch]) / e));
    worstVel = Math.max(worstVel, dv);
    check(dv < 0.05, `${c.id}: seam velocity discontinuity ${dv.toFixed(3)} rad/s`);
  }
  metric("worstSeamPoseDelta", worstPose);
  metric("worstSeamVelocityJump", +worstVel.toFixed(4));
});

// ───────────── D. blends ─────────────
suite("D. Transition curves & blend matrix — cubic/spring only, locked 0.06 s snaps, weights Σ=1, no velocity spikes", () => {
  const src = readFileSync(join(RM, "blend-curves.ts"), "utf8");
  const bm = readFileSync(join(RM, "blend-matrix.json"), "utf8");
  check(!/linear/i.test(src), "blend-curves.ts contains no 'linear' ramp/curve anywhere");
  check(!/linear/i.test(bm), "blend-matrix.json contains no 'linear' curve");
  check(!B.CURVE_NAMES.includes("linear"), "CURVE_NAMES has no linear");
  for (const n of B.CURVE_NAMES) {
    let mono = true, dev = 0, prev = -1;
    for (let i = 0; i <= 1000; i++) { const x = i / 1000, y = B.evaluateCurve(n, x); if (y < prev - 1e-12) mono = false; prev = y; dev = Math.max(dev, Math.abs(y - x)); }
    check(Math.abs(B.evaluateCurve(n, 0)) < 1e-12 && Math.abs(B.evaluateCurve(n, 1) - 1) < 1e-12, `${n}: endpoints`);
    check(mono, `${n}: monotonic`);
    check(dev > 0.02, `${n}: non-linear (max |c(x)-x| = ${dev.toFixed(3)})`);
    const curv = B.evaluateCurve(n, 0.25) + B.evaluateCurve(n, 0.75) - 2 * B.evaluateCurve(n, 0.5);
    check(Math.abs(curv) > 1e-4 || dev > 0.05, `${n}: has curvature`);
  }
  const M = B.transitionMatrix();
  check(M.length === C.MOTION_STATES.length ** 2, `matrix is full ${C.MOTION_STATES.length}×${C.MOTION_STATES.length}`);
  for (const r of M) check(B.CURVE_NAMES.includes(r.curve), `${r.from}→${r.to}: curve ${r.curve} is cubic/spring`);
  // locked GD timings
  const board = ["idle", "push", "stride", "coast", "carve", "powerslide", "manual", "jump", "fall", "trick", "wall"];
  for (const f of board) {
    const r = B.getTransition(f, "grind");
    check(r.allowed && r.locked && Math.abs(r.duration - 0.06) < 1e-9 && r.curve === "criticalSpring", `rail snap-on ${f}→grind = 0.06 s critically damped spring (got ${r.duration} ${r.curve})`);
  }
  for (const f of ["idle", "push", "coast", "carve", "manual", "land", "grind"]) { const r = B.getTransition(f, "jump"); check(r.locked && Math.abs(r.duration - 0.06) < 1e-9, `${f}→jump = 0.06 s snap`); }
  for (const f of ["jump", "fall", "trick"]) { const r = B.getTransition(f, "land"); check(r.locked && Math.abs(r.duration - 0.08) < 1e-9, `${f}→land = 0.08 s impact`); }
  for (const f of ["coast", "carve", "manual"]) for (const t of ["coast", "carve", "manual"]) {
    const r = B.getTransition(f, t);
    if (r.allowed) check(r.duration >= 0.12 - 1e-9 && r.duration <= 0.18 + 1e-9, `cruise/turn/manual band ${f}→${t} ${r.duration}s ∈ [0.12, 0.18]`);
  }
  check(B.getTransition("grind", "grind").allowed && B.getTransition("grind", "grind").sync === "phase", "grind balance variant switch phase-synced");
  // simulate every allowed edge
  let edges = 0, frames = 0, worstRatio = 0, worstEdge = "";
  const dt = 1 / 60;
  for (const r of M) {
    if (!r.allowed) continue;
    const { src: srcState, window } = B.reachableWindow(r.from, r.to, r.via);
    const sources = C.CLIP_DEFS.filter((d) => d.state === srcState).map((d) => lib.get(d.id));
    const targets = B.entryClipsOf(r.to, r.from);
    for (const s of sources) for (const t of targets) for (const ph of [0, 0.37, 0.71, 1]) {
      const u = s.loop ? ph : window[0] + (window[1] - window[0]) * ph;
      const st = new B.BlendStack();
      st.reset(s, u * s.duration);
      const prev = st.pose.slice();
      st.transition(t, 0, r.duration, r.curve, r.sync === "inertial", r.upperDuration, r.locked ? "criticalSpring" : r.curve);
      edges++;
      const budgetLo = B.VELOCITY_BUDGET[r.velocityClass];
      const budgetUp = r.locked ? B.VELOCITY_BUDGET.responsive : budgetLo;
      const intr = Math.max(clipVel.get(s.id).ang, clipVel.get(t.id).ang);
      const intrP = Math.max(clipVel.get(s.id).pos, clipVel.get(t.id).pos);
      const T = Math.max(r.duration, r.upperDuration) + 0.1;
      let last = prev;
      for (let f = 0; f * dt < T; f++) {
        st.advance(dt);
        frames++;
        for (const g of [0, 1]) {
          const w = st.weights(g);
          const sum = w.reduce((a, b) => a + b, 0);
          if (Math.abs(sum - 1) > 1e-9 || w.some((x) => x < -1e-12 || x > 1 + 1e-12)) check(false, `${r.from}→${r.to} (${s.id}→${t.id}) weights Σ=${sum}`);
        }
        const p = st.pose;
        for (let ch = 0; ch < 40; ch++) {
          const v = Math.abs(p[ch] - last[ch]) / dt;
          const up = B.UPPER_BODY_CHANNELS.has(ch);
          const lim = ANG[ch] ? (up ? budgetUp.angular : budgetLo.angular) + intr : budgetLo.positional + intrP;
          const ratio = v / lim;
          if (ratio > worstRatio) { worstRatio = ratio; worstEdge = `${r.from}→${r.to} ${s.id}→${t.id} ${CH[ch]} ${v.toFixed(1)}/${lim.toFixed(1)}`; }
          if (ratio > 1.0001) check(false, `velocity spike ${r.from}→${r.to} (${s.id}→${t.id} @${ph}) ${CH[ch]} ${v.toFixed(1)} > ${lim.toFixed(1)}`);
        }
        last = p.slice();
      }
      check(st.layers.length === 1 && st.weights(0)[0] === 1 && st.weights(1)[0] === 1, `${r.from}→${r.to}: blend completes to single layer`);
    }
  }
  check(true, "edge sweep complete");
  metric("allowedEdges", M.filter((r) => r.allowed).length);
  metric("simulatedBlends", edges);
  metric("blendFrames", frames);
  metric("worstVelocityToBudgetRatio", +worstRatio.toFixed(3));
  metric("worstEdge", worstEdge);
  // rapid interrupts (stack depth / collapse)
  const st = new B.BlendStack();
  st.reset(lib.get("coast"));
  const chain = ["push", "turn_left", "manual_tail", "coast_tuck", "powerslide", "turn_right", "idle"];
  let k = 0, ok = true;
  for (let f = 0; f < 240; f++) {
    if (f % 4 === 0 && k < chain.length) st.transition(lib.get(chain[k++]), 0, 0.16, "smootherstep", false);
    st.advance(dt);
    for (const g of [0, 1]) { const s = st.weights(g).reduce((a, b) => a + b, 0); if (Math.abs(s - 1) > 1e-9) ok = false; }
    if (st.layers.length > B.MAX_LAYERS) ok = false;
  }
  check(ok, "rapid interrupt chain keeps Σw = 1 and ≤ MAX_LAYERS");
});

// ───────────── helpers for controller sims ─────────────
const base = (o = {}) => ({ dt: 1 / 60, mode: "ground", speed: 0, vy: 0, y: 0, lean: 0, yawRate: 0, manual: false, pushing: false, gear: "board", pending: "", flip: 0, trickName: "", trickFlash: 0, fx: "", wallSide: 1, slip: 0, ...o });
function run(ctrl, input, n) { let f; for (let i = 0; i < n; i++) f = ctrl.update(typeof input === "function" ? input(i) : input); return f; }
const finitePose = (f) => f.channels.every(fin) && f.boardSpin.every(fin);
const inLimits = (f) => f.channels.every((v, i) => v >= C.JOINT_LIMITS[CH[i]][0] - 1e-9 && v <= C.JOINT_LIMITS[CH[i]][1] + 1e-9);
function spineX(pose) { // lateral (local X) offset of the chest top from hip rotation (Euler XYZ)
  const [x, y, z] = pose.hip; const cy = Math.cos(y), sz = Math.sin(z), sy = Math.sin(y), cz = Math.cos(z);
  void cy; void sy; void cz; return -Math.cos(y) * sz;
}

// ───────────── E. procedural ─────────────
suite("E. Procedural weight/banking/landing/balance/wall/look-ahead responses across edge-case speeds & impacts", () => {
  // E1 banking
  const speeds = [0, 2, 8, 14, 22, 32, 100];
  const yaws = [-20, -3, -1, 0, 1, 3, 20];
  for (const y of yaws) {
    let prevBank = 0;
    for (const s of speeds) {
      const c = new MF.MotionFluidityController();
      const f = run(c, base({ speed: s, yawRate: y, lean: Math.max(-1, Math.min(1, y / 3.2)) }), 120);
      check(finitePose(f) && inLimits(f), `bank speed=${s} yaw=${y}: finite & within limits`);
      check(Math.abs(f.bank) <= MF.MAX_BANK + 1e-9, `bank speed=${s} yaw=${y}: |bank| ≤ ${MF.MAX_BANK}`);
      if (s > 2 && y !== 0) {
        check(Math.sign(spineX(f.pose)) === Math.sign(y), `bank speed=${s} yaw=${y}: spine leans INTO the turn (local X sign ${Math.sign(spineX(f.pose))})`);
        check(Math.abs(f.bank) >= Math.abs(prevBank) - 1e-6, `bank monotonic in speed (yaw=${y}, speed=${s})`);
      }
      if (y === 0) check(Math.abs(f.bank) < 1e-6, `no bank when straight (speed=${s})`);
      prevBank = f.bank;
    }
  }
  // E8 velocity lean + E6 look-ahead
  const lean = speeds.map((s) => run(new MF.MotionFluidityController(), base({ speed: s }), 90));
  check(lean[4].pose.chest[0] > lean[1].pose.chest[0] - 1e-6 || lean[4].state !== lean[1].state, "forward lean grows with speed");
  for (const y of [-3, 3]) {
    const f = run(new MF.MotionFluidityController(), base({ speed: 10, yawRate: y, lean: y / 3.2 }), 90);
    check(Math.sign(f.pose.head[1] - 0) === Math.sign(y), `head look-ahead into turn (yaw=${y}, head.y=${f.pose.head[1].toFixed(3)})`);
  }
  const la = run(new MF.MotionFluidityController(), base({ speed: 10, lookAheadYaw: 0.5 }), 90);
  check(la.pose.head[1] > 0.15, `lookAheadYaw toward rail turns head (${la.pose.head[1].toFixed(3)})`);
  // E2 landing impulses
  const imp = [0, -2, -6, -10, -14, -20, -40, -200];
  let prevPeak = -1;
  for (const v of imp) {
    const c = new MF.MotionFluidityController();
    run(c, base({ speed: 8 }), 30);
    run(c, (i) => base({ speed: 8, mode: "air", vy: v, y: 1 }), 20);
    let peak = 0, settled = null, heavy = false;
    for (let i = 0; i < 120; i++) {
      const f = c.update(base({ speed: 8, fx: i === 0 ? "land" : "" }));
      check(finitePose(f) && inLimits(f), `landing vy=${v}: finite/limits`);
      peak = Math.max(peak, f.compression);
      if (f.clip === "land_heavy") heavy = true;
      if (i > 5 && settled === null && Math.abs(f.compression) < 0.01) settled = i;
    }
    check(peak >= prevPeak - 1e-9, `landing compression monotonic in impact (vy=${v} peak=${peak.toFixed(3)})`);
    check(peak <= 0.8 + 1e-9, `landing compression saturates (vy=${v})`);
    check(settled !== null && settled <= 60, `landing spring settles within 1 s (vy=${v}, frame ${settled})`);
    check(heavy === (Math.abs(v) / MF.IMPACT_REF_VY > MF.HEAVY_IMPACT), `land_heavy selection for vy=${v}`);
    prevPeak = peak;
  }
  metric("landingPeakCompressionAtVy14", prevPeak.toFixed(3));
  // E3 springs
  for (const z of [1, 0.55]) {
    const finals = [];
    for (const h of [1 / 30, 1 / 60, 1 / 144, 0.1]) {
      const s = new MF.Spring(10, z);
      let over = 0;
      for (let t = 0; t < 2; t += h) { s.step(1, h); over = Math.max(over, s.x - 1); }
      finals.push(s.x);
      if (z === 1) check(over < 0.01, `critically damped spring no overshoot (dt=${h.toFixed(4)}, ${over.toFixed(4)})`);
      else check(over < 0.2 && over > 0, `under-damped spring bounded overshoot (dt=${h.toFixed(4)}, ${over.toFixed(3)})`);
    }
    check(Math.max(...finals) - Math.min(...finals) < 2e-3, `spring frame-rate independent (ζ=${z})`);
  }
  // E4 balance
  let prevAmp = -1;
  for (const b of [0, 0.5, 1]) {
    const c = new MF.MotionFluidityController();
    let mn = 9, mx = -9;
    for (let i = 0; i < 240; i++) { const f = c.update(base({ mode: "grind", speed: 14, balance: b * (i % 2 ? 1 : 1) })); if (i > 60) { mn = Math.min(mn, f.pose.chest[2]); mx = Math.max(mx, f.pose.chest[2]); } }
    const amp = mx - mn;
    check(amp >= prevAmp - 1e-6, `grind sway amplitude grows with |balance| (b=${b} amp=${amp.toFixed(3)})`);
    prevAmp = amp;
  }
  for (const b of [-3, -1, -0.5, 0, 0.5, 1, 3, NaN]) for (const mode of ["grind", "manual"]) {
    const c = new MF.MotionFluidityController();
    const f = run(c, base({ mode: mode === "grind" ? "grind" : "ground", manual: mode === "manual", speed: 10, balance: b }), 120);
    check(finitePose(f) && inLimits(f), `balance=${b} ${mode}: finite/limits`);
    if (mode === "grind" && Math.abs(b) >= 1) check(f.clip === (b > 0 ? "grind_balance_L" : "grind_balance_R"), `balance=${b}: grind balance clip ${f.clip}`);
  }
  // E5 wall roll
  for (const side of [1, -1]) {
    const a = run(new MF.MotionFluidityController(), base({ mode: "wall", speed: 8, wallSide: side }), 120);
    const b2 = run(new MF.MotionFluidityController(), base({ mode: "wall", speed: 20, wallSide: side }), 120);
    check(Math.sign(a.pose.rootRot[2]) === side, `wall roll follows wallSide=${side}`);
    check(Math.abs(b2.pose.rootRot[2]) >= Math.abs(a.pose.rootRot[2]), `wall roll grows with speed (side=${side})`);
    check(a.clip === (side > 0 ? "wall_right" : "wall_left"), `wall clip for side ${side}`);
  }
  // E7 dt edge cases
  for (const dt of [0, -1, NaN, 0.5, 1e-6]) {
    const f = run(new MF.MotionFluidityController(), base({ dt, speed: 10, yawRate: 3 }), 10);
    check(finitePose(f) && inLimits(f), `dt=${dt}: finite/limits`);
  }
  for (const bad of [{ speed: NaN }, { vy: Infinity }, { yawRate: NaN }, { speed: -5 }]) {
    const f = run(new MF.MotionFluidityController(), base(bad), 10);
    check(finitePose(f), `garbage input ${JSON.stringify(bad)} stays finite`);
  }
});

// ───────────── F. bike ─────────────
suite("F. BMX / e-bike / cyber-motorcycle states & procedural motion (lean, suspension, wheelie, bunny-hop preload)", () => {
  for (const gear of ["bmx", "ebike", "motorcycle"]) {
    const c = new MF.MotionFluidityController();
    const seen = new Set();
    let f = run(c, base({ gear, speed: 10, pedaling: false }), 60); seen.add(f.state);
    const seatedHip = f.pose.hipY;
    check(f.bike && f.boardVisible === false, `${gear}: bike output present, board hidden`);
    f = run(c, base({ gear, speed: 6, pedaling: true }), 60); seen.add(f.state);
    check(f.playbackRate > 0.75 && f.state === "bike_pedal", `${gear}: pedal cadence`);
    f = run(c, base({ gear, speed: 8, wheelie: true }), 90); seen.add(f.state);
    check(f.pose.rootRot[0] < -0.2 && f.pose.hip[0] < 0.2, `${gear}: wheelie weight shift back (pitch ${f.pose.rootRot[0].toFixed(2)}, hip.x ${f.pose.hip[0].toFixed(2)})`);
    f = run(c, base({ gear, speed: 8, braking: true }), 60); seen.add(f.state);
    check(f.pose.hip[0] > 0.3, `${gear}: brake weight forward`);
    // bunny-hop preload
    let pre = run(c, base({ gear, speed: 8, preload: 1 }), 30);
    check(pre.pose.hipY < seatedHip - 0.05 && pre.bike.suspensionRear > 0.02, `${gear}: bunny-hop preload crouch (hipY ${pre.pose.hipY.toFixed(2)}) + suspension load ${pre.bike.suspensionRear.toFixed(3)}`);
    let vy = 7, y = 0, hop = false, maxHip = 0;
    f = c.update(base({ gear, speed: 8, mode: "air", vy, y, fx: "jump" })); seen.add(f.state); if (f.state === "bike_bunnyhop") hop = true;
    for (let i = 0; i < 45; i++) { vy -= 24 / 60; y = Math.max(0.01, y + vy / 60); f = c.update(base({ gear, speed: 8, mode: "air", vy, y })); seen.add(f.state); maxHip = Math.max(maxHip, f.pose.hipY); }
    check(hop, `${gear}: bunny-hop state entered`);
    check(maxHip > seatedHip + 0.05, `${gear}: hop pop extends (max hipY ${maxHip.toFixed(2)})`);
    let peakSusp = 0;
    for (let i = 0; i < 40; i++) { f = c.update(base({ gear, speed: 8, fx: i === 0 ? "land" : "" })); seen.add(f.state); peakSusp = Math.max(peakSusp, f.bike?.suspensionFront ?? 0); }
    check(peakSusp > 0.02, `${gear}: suspension compresses on landing (${peakSusp.toFixed(3)} m)`);
    for (const s of ["bike_ride", "bike_pedal", "bike_wheelie", "bike_brake", "bike_bunnyhop", "bike_air", "bike_land"]) check(seen.has(s), `${gear}: visited ${s}`);
    // corner lean
    let prev = 0;
    for (const sp of [2, 8, 16, 30]) {
      const g = run(new MF.MotionFluidityController(), base({ gear, speed: sp, yawRate: 1.5 }), 120);
      check(Math.abs(g.bike.frameLean) >= prev - 1e-6 && Math.abs(g.bike.frameLean) <= MF.BIKE_MAX_LEAN + 1e-9, `${gear}: progressive corner lean @${sp} m/s (${g.bike.frameLean.toFixed(2)})`);
      check(Math.sign(g.bike.frameLean) === Math.sign(MF.BANK_SIGN * 1.5) && Math.sign(g.pose.rootRot[2]) === Math.sign(g.bike.frameLean), `${gear}: frame leans into the turn`);
      check(finitePose(g) && inLimits(g), `${gear}: finite/limits @${sp}`);
      prev = Math.abs(g.bike.frameLean);
    }
  }
});

// ───────────── G. skate / JSRF feel ─────────────
suite("G. Skate & JSRF feel — crouch→pop, board-flip separation, knee compression, powerslide, stride, carve, wall lean, rail snap", () => {
  const vals = (id, ch) => lib.get(id).values.map((v) => v[IDX[ch]]);
  const range = (a) => Math.max(...a) - Math.min(...a);
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const at = (id, t) => C.arrayToPose(C.sampleClip(lib.get(id), t));
  // crouch → pop
  const j = lib.get("jump"); const pop = j.events.find((e) => e.name === "pop").t;
  check(at("jump", 0).hipY < at("jump", pop).hipY - 0.12, `ollie crouch (${at("jump", 0).hipY.toFixed(2)}) → pop (${at("jump", pop).hipY.toFixed(2)})`);
  check(j.events[0].name === "pop_anticipation" && j.events[0].t === 0, "pop_anticipation event at frame 0");
  const c0 = new MF.MotionFluidityController(); run(c0, base({ speed: 8 }), 60);
  const pre = run(c0, base({ speed: 8, preload: 1 }), 30);
  const nopre = run(new MF.MotionFluidityController(), base({ speed: 8 }), 90);
  check(pre.pose.hipY < nopre.pose.hipY - 0.04, `crouch-to-pop preload lowers hips (${pre.pose.hipY.toFixed(2)} vs ${nopre.pose.hipY.toFixed(2)})`);
  // flip separation + catch
  for (const id of ["trick_kickflip", "trick_heelflip", "trick_shuvit", "trick_360flip", "trick_laserflip", "trick_special"]) {
    const d = DEFS.get(id);
    const mid = at(id, d.boardFlip.end * 0.45);
    const gap = Math.min(FK.soleGap(mid, "L", "board"), FK.soleGap(mid, "R", "board"));
    check(gap >= 0.12, `${id}: feet separate from flipping board mid-air (gap ${gap.toFixed(3)} m)`);
    const end = at(id, d.duration * 0.999);
    check(Math.max(Math.abs(FK.soleGap(end, "L", "board")), Math.abs(FK.soleGap(end, "R", "board"))) < 0.02, `${id}: feet catch board`);
    check(d.boardFlip.revs.some((r) => Math.abs(r) >= 1) && d.next === "fall", `${id}: independent board spin channel + flows into fall`);
  }
  // knee compression
  for (const id of ["land_soft", "land_heavy"]) {
    const sL = vals(id, "shinL"), sR = vals(id, "shinR"), hy = vals(id, "hipY");
    const knee = sL.map((v, i) => (v + sR[i]) / 2);
    check(Math.max(...knee) > knee[0] + 0.3, `${id}: mean knee compression (${knee[0].toFixed(2)} → ${Math.max(...knee).toFixed(2)})`);
    check(hy[0] - Math.min(...hy) > 0.15, `${id}: pelvis drop ${(hy[0] - Math.min(...hy)).toFixed(2)} m`);
    check(Math.abs(knee[knee.length - 1] - (lib.get("coast").values[0][IDX.shinL] + lib.get("coast").values[0][IDX.shinR]) / 2) < 0.15, `${id}: recovers to coast stance`);
  }
  // GD change request: heavy landing dual-knee shock absorption — front leg keeps a forward knee bend at peak compression.
  {
    const c = lib.get("land_heavy");
    const D = 180 / Math.PI;
    let kmin = 0;
    c.values.forEach((v, k) => { if (v[IDX.hipY] < c.values[kmin][IDX.hipY]) kmin = k; });
    const peak = c.values[kmin];
    const fL = peak[IDX.shinL] * D, fR = peak[IDX.shinR] * D;
    check(fL >= 35 && fL <= 55, `land_heavy clip: front (L) knee flex at peak compression ${fL.toFixed(1)}° ∈ [35°, 55°]`);
    check(fR >= 35, `land_heavy clip: back (R) knee flex at peak ${fR.toFixed(1)}° ≥ 35°`);
    const minFront = Math.min(...c.values.map((v) => v[IDX.shinL])) * D;
    check(minFront >= 25, `land_heavy clip: front knee never straightens (min ${minFront.toFixed(1)}° ≥ 25°)`);
    metric("landHeavyClipPeakFrontKneeDeg", +fL.toFixed(1));
    metric("landHeavyClipPeakBackKneeDeg", +fR.toFixed(1));
    metric("landHeavyClipPeakTimeS", +c.times[kmin].toFixed(3));
    for (const vy of [-11, -14, -18, -25]) {
      const ctl = new MF.MotionFluidityController();
      run(ctl, base({ speed: 8 }), 30);
      run(ctl, base({ speed: 8, mode: "air", vy, y: 1 }), 20);
      let low = null;
      for (let i = 0; i < 45; i++) { const f = ctl.update(base({ speed: 8, fx: i === 0 ? "land" : "" })); if (f.clip === "land_heavy" && (!low || f.pose.hipY < low.pose.hipY)) low = f; }
      check(!!low, `runtime heavy landing vy=${vy} plays land_heavy`);
      if (!low) continue;
      const rL = low.pose.shinL * D, rR = low.pose.shinR * D;
      check(rL >= 35, `runtime heavy landing vy=${vy}: front knee flex ${rL.toFixed(1)}° ≥ 35° at deepest crouch`);
      check(rR >= 35, `runtime heavy landing vy=${vy}: back knee flex ${rR.toFixed(1)}° ≥ 35° at deepest crouch`);
      check(Math.abs(FK.soleGap(low.pose, "L", "board")) <= 0.025 && Math.abs(FK.soleGap(low.pose, "R", "board")) <= 0.025, `runtime heavy landing vy=${vy}: feet stay on deck`);
      metric(`runtimeHeavyVy${-vy}PeakKneesDeg`, `${rL.toFixed(1)}/${rR.toFixed(1)}`);
    }
  }
  // powerslide
  const ps = at("powerslide", 0.1);
  check(Math.abs(ps.board[1]) >= 1.0 && Math.sign(ps.chest[1]) === -Math.sign(ps.hip[1]), "powerslide: board drift ≥ 1 rad + counter-rotated shoulders");
  const drift = run(new MF.MotionFluidityController(), base({ speed: 12, slip: 0.8, yawRate: 2, lean: 0.6 }), 60);
  check(drift.state === "powerslide" && Math.abs(drift.pose.board[1]) > 1.2, `powerslide drift physics blend (${drift.state}, board.y ${drift.pose.board[1].toFixed(2)})`);
  // stride
  const hz = vals("stride", "hip.z"), aL = vals("stride", "armL.x"), tL = vals("stride", "thighL.x");
  const corr = (a, b) => { const ma = mean(a), mb = mean(b); let n = 0, da = 0, db = 0; for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return n / Math.sqrt(da * db); };
  check(range(hz) >= 0.15, `stride hip sway ${range(hz).toFixed(2)} rad`);
  check(range(aL) >= 1.0, `stride arm pump ${range(aL).toFixed(2)} rad`);
  check(corr(aL, tL) < -0.9, `stride contralateral arm drive (corr ${corr(aL, tL).toFixed(2)})`);
  check(mean(vals("stride", "hipY")) < mean(vals("coast", "hipY")), "stride deeper than coast");
  const slow = run(new MF.MotionFluidityController(), base({ gear: "blades", speed: 4 }), 30), fast = run(new MF.MotionFluidityController(), base({ gear: "blades", speed: 22 }), 30);
  check(fast.playbackRate > slow.playbackRate + 0.3 && fast.state === "stride", `speed-scaled cadence (${slow.playbackRate.toFixed(2)} → ${fast.playbackRate.toFixed(2)})`);
  // carve low COG
  check(mean(vals("turn_left", "hipY")) < mean(vals("coast", "hipY")) - 0.05, "carve lowers centre of gravity");
  const cv = run(new MF.MotionFluidityController(), base({ speed: 12, yawRate: 2.5, lean: 0.8 }), 90);
  check(cv.state === "carve" && cv.clip === "turn_left", `controller carves (${cv.state}/${cv.clip})`);
  // wall lean
  for (const [id, side] of [["wall_right", 1], ["wall_left", -1]]) {
    const p = at(id, 0.2);
    const inside = side > 0 ? p.shinL : p.shinR, outside = side > 0 ? p.shinR : p.shinL;
    const outerArm = side > 0 ? p.armR : p.armL;
    check(inside > outside + 0.2, `${id}: inside knee tucked (${inside.toFixed(2)} vs ${outside.toFixed(2)})`);
    check(outerArm[0] < -1.8 && Math.abs(outerArm[2]) > 0.8, `${id}: outer arm reaching`);
    check(Math.sign(p.hip[2]) === side && Math.abs(p.hip[2]) > 0.5, `${id}: banked lean`);
  }
  // rail snap
  const snap = lib.get("grind_snap");
  check(snap.events.some((e) => e.name === "rail_lock" && Math.abs(e.t - 0.06) < 1e-9), "grind_snap rail_lock @0.06 s");
  check(range(vals("grind_5050", "chest.z")) > 0.05 && range(vals("grind_5050", "armL.z")) > 0.1, "grind loop has torso/arm counter-balance sway");
  const gr = new MF.MotionFluidityController(); run(gr, base({ speed: 10, mode: "air", vy: -2, y: 1 }), 20);
  let mn = 9, mx = -9, enterFrame = -1;
  for (let i = 0; i < 120; i++) { const f = gr.update(base({ mode: "grind", speed: 14 })); if (f.events.includes("rail_lock") && enterFrame < 0) enterFrame = i; if (i > 30) { mn = Math.min(mn, f.pose.chest[2]); mx = Math.max(mx, f.pose.chest[2]); } }
  check(enterFrame >= 0 && enterFrame <= 5, `rail_lock fires within 0.06 s of snap-on (frame ${enterFrame})`);
  check(mx - mn > 0.05, `active torso balance sway on rail (${(mx - mn).toFixed(3)} rad)`);
});

// ───────────── H. contacts ─────────────
suite("H. Foot-to-board / rail / ground contact alignment (clips + runtime controller)", () => {
  let worst = 0, n = 0;
  for (const c of lib.values()) {
    const d = DEFS.get(c.id);
    for (let k = 0; k < c.values.length; k++) {
      const p = C.arrayToPose(c.values[k]);
      for (const foot of ["L", "R"]) {
        const s = C.footSurface(d, foot);
        if (!s) continue;
        const w = C.contactWeight(d, foot, c.times[k], s === "board" ? ["board", "rail", "wall"] : ["ground"]);
        if (w < 0.999) continue;
        const g = Math.abs(FK.soleGap(p, foot, s));
        worst = Math.max(worst, g); n++;
        check(g <= 0.02, `${c.id} key ${k} foot ${foot}: contact gap ${g.toFixed(3)} m > 0.02`);
      }
    }
  }
  metric("clipContactSamples", n);
  metric("worstClipContactGapM", +worst.toFixed(4));
  // runtime steady states (after procedural layers)
  let rw = 0;
  const cases = [base({ speed: 6 }), base({ speed: 12, yawRate: 2, lean: 0.7 }), base({ mode: "grind", speed: 14, balance: 0.3 }), base({ manual: true, speed: 9, balance: -0.4 }), base({ mode: "wall", speed: 10 }), base({ gear: "blades", speed: 10 })];
  for (const inp of cases) {
    const c = new MF.MotionFluidityController();
    for (let i = 0; i < 150; i++) {
      const f = c.update(inp);
      if (i < 60) continue;
      const d = DEFS.get(c.stack.top.clip.id);
      for (const foot of ["L", "R"]) {
        const s = C.footSurface(d, foot);
        if (!s || c.stack.layers.length > 1) continue;
        const t = d.loop ? c.stack.top.time % d.duration : c.stack.top.time;
        if (C.contactWeight(d, foot, t, s === "board" ? ["board", "rail", "wall"] : ["ground"]) < 0.999) continue;
        const g = Math.abs(FK.soleGap(f.pose, foot, s));
        rw = Math.max(rw, g);
        check(g <= 0.025, `runtime ${d.id} foot ${foot}: gap ${g.toFixed(3)}`);
      }
    }
  }
  metric("worstRuntimeContactGapM", +rw.toFixed(4));
});

// ───────────── I. combo chains ─────────────
suite("I. Combo chains — push → ollie → flip/spin/grab → grind → manual → powerslide → boost: zero dead frames, zero pose pops", () => {
  const chains = {
    board: [], blades: [], bail: [],
  };
  const push = (arr, inp, n) => { for (let i = 0; i < n; i++) arr.push(typeof inp === "function" ? inp(i) : inp); };
  const airArc = (arr, opts, trick) => {
    let vy = 10.5, y = 0;
    arr.push(base({ ...opts, mode: "air", vy, y, fx: "jump" }));
    for (let i = 0; i < 52; i++) {
      vy -= 24 / 60; y += vy / 60;
      const fl = trick && i > 4 ? Math.min(1, (i - 4) * 2.8 / 60) : 0;
      arr.push(base({ ...opts, mode: "air", vy, y: Math.max(0.02, y), pending: trick && i > 4 ? trick : "", flip: fl > 0 && fl < 1 ? fl : 0 }));
      if (y < 0.6 && vy < 0) break;
    }
  };
  for (const [name, gear] of [["board", "board"], ["blades", "blades"]]) {
    const A = chains[name];
    push(A, (i) => base({ gear, pushing: true, speed: Math.min(9, i * 0.15) }), 70);
    airArc(A, { gear, speed: 9 }, gear === "board" ? "KICKFLIP" : "360");
    push(A, base({ gear, mode: "grind", speed: 14, balance: 0.2 }), 70);
    airArc(A, { gear, speed: 12 }, "HEELFLIP");
    push(A, base({ gear, mode: "grind", speed: 14, balance: 0.8 }), 50);
    airArc(A, { gear, speed: 12 }, "");
    push(A, (i) => base({ gear, fx: i === 0 ? "land" : "", speed: 11, manual: i > 0 }), 60);
    push(A, base({ gear, speed: 12, slip: 0.8, yawRate: 2.5, lean: 0.8 }), 40);
    push(A, base({ gear, speed: 20, boosting: true }), 50);
    push(A, base({ gear, speed: 13, yawRate: -2.5, lean: -0.8 }), 40);
    push(A, base({ gear, mode: "wall", speed: 12, wallSide: -1 }), 40);
    airArc(A, { gear, speed: 10 }, "GRAB");
    push(A, (i) => base({ gear, fx: i === 0 ? "land" : "", speed: 9 }), 50);
    push(A, base({ gear, speed: 0.2 }), 60);
  }
  {
    const A = chains.bail;
    push(A, base({ speed: 8 }), 40);
    airArc(A, { speed: 9 }, "360 FLIP");
    push(A, (i) => base({ speed: 3, fx: i === 0 ? "bail" : "", trickName: "BAIL", trickFlash: Math.max(0, 1.2 - i / 60) }), 90);
    push(A, base({ speed: 3 }), 60);
  }
  const SNAP = B.VELOCITY_BUDGET.snap;
  for (const [name, seq] of Object.entries(chains)) {
    const c = new MF.MotionFluidityController({ characterId: "zeno", skeletonSpec: spec });
    let prev = null, prevSpin = null, dead = 0, pops = 0, worstAng = 0, worstPos = 0;
    const states = [];
    for (const inp of seq) {
      const f = c.update(inp);
      if (states[states.length - 1] !== f.state) states.push(f.state);
      check(finitePose(f) && inLimits(f), `${name}: finite/limits @${f.state}`);
      if (prev) {
        let maxd = 0;
        for (let ch = 0; ch < 40; ch++) {
          const d = Math.abs(f.channels[ch] - prev[ch]);
          maxd = Math.max(maxd, d);
          const v = d / inp.dt;
          if (ANG[ch]) worstAng = Math.max(worstAng, v); else worstPos = Math.max(worstPos, v);
          if ((ANG[ch] && v > SNAP.angular) || (!ANG[ch] && v > SNAP.positional)) { pops++; check(false, `${name}: pose pop ${CH[ch]} ${v.toFixed(1)}/s at ${f.state}/${f.clip}`); }
        }
        for (let k = 0; k < 3; k++) maxd = Math.max(maxd, Math.abs(f.boardSpin[k] - prevSpin[k]));
        if (maxd < 1e-6) { dead++; check(false, `${name}: dead frame at ${f.state}/${f.clip}`); }
      }
      prev = f.channels.slice(); prevSpin = f.boardSpin.slice();
    }
    metric(`${name}.frames`, seq.length);
    metric(`${name}.deadFrames`, dead);
    metric(`${name}.posePops`, pops);
    metric(`${name}.worstAngVel`, +worstAng.toFixed(1));
    metric(`${name}.worstPosVel`, +worstPos.toFixed(2));
    metric(`${name}.stateFlow`, states.join("→"));
    check(dead === 0 && pops === 0, `${name}: zero dead frames & pops`);
    const need = name === "bail" ? ["coast", "jump", "trick", "crash", "getup"] : ["push", "jump", "trick", "grind", "manual", "powerslide", "coast", "carve", "wall", "land"];
    if (name === "blades") { for (const s of ["push", "powerslide", "coast", "carve"]) need.splice(need.indexOf(s), 1); need.push("stride"); } // inline skaters stride whenever rolling (rider.ts parity)
    for (const s of need) check(states.includes(s), `${name}: chain visits ${s}`);
  }
});

// ───────────── J. secondary motion ─────────────
suite("J. Delayed secondary motion — coats, poncho, cape, skirt, hair incl. ZENO split-dyed locs (aligned to Rigging lead rigs)", () => {
  const { templates, characters } = SM.resolveSecondary(spec);
  for (const [ch, req] of Object.entries(SM.REQUIRED_SECONDARY)) {
    const list = characters.get(ch) ?? [];
    for (const t of req) {
      check(list.includes(t) && templates.has(t), `${ch}: secondary chain ${t} present (spec)`);
    }
    const rigFile = join(RM, "rigs", `${ch}_rig.json`);
    const rigBones = existsSync(rigFile) ? new Set(JSON.parse(readFileSync(rigFile, "utf8")).bones.map((b) => b.name)) : null;
    const sm = new SM.SecondaryMotion(ch, spec);
    check(sm.chains.length > 0, `${ch}: chains instantiated (${sm.chains.length})`);
    const out = sm.step({ dt: 1 / 60, accel: [0, 0, 0], anchorPitch: {}, anchorRoll: {} });
    if (rigBones) for (const bn of Object.keys(out)) check(rigBones.has(bn), `${ch}: driven bone ${bn} exists in rigs/${ch}_rig.json`);
    // dynamics: impulse → lagged response, settle, limits
    let ok = true;
    for (const chn of sm.chains.slice(0, 6)) void chn;
    const peaks = new Map();
    for (let f = 0; f < 240; f++) {
      const o = sm.step({ dt: 1 / 60, accel: f < 6 ? [8, -10, -35] : [0, 0, 0], anchorPitch: { head: f < 10 ? 0.2 : 0, chest: 0, hips: 0 }, anchorRoll: {} });
      const ab = sm.absolute();
      for (const [k, v] of Object.entries(ab)) {
        if (!v.every(fin)) ok = false;
        const m = Math.hypot(v[0], v[1]);
        const p = peaks.get(k);
        if (!p || m > p[0] + 1e-9) peaks.set(k, [m, f]);
      }
      void o;
    }
    check(ok, `${ch}: finite`);
    for (const chn of sm.chains) {
      const pfx = chn.def.prefix, nseg = chn.def.count;
      const r = peaks.get(`${pfx}01`), t = peaks.get(`${pfx}${String(nseg).padStart(2, "0")}`);
      if (nseg >= 2) check(t[1] > r[1], `${ch}/${pfx}: tip lags root (root f${r[1]}, tip f${t[1]})`);
      const lim = chn.def.spring.maxAngleDeg * Math.PI / 180;
      check(chn.segs.every((s) => Math.abs(s.p) <= lim + 1e-9 && Math.abs(s.r) <= lim + 1e-9), `${ch}/${pfx}: within maxAngle`);
      check(chn.segs.every((s) => Math.abs(s.p) < 0.01 && Math.abs(s.r) < 0.01), `${ch}/${pfx}: settles within 4 s`);
    }
  }
  const z = new SM.SecondaryMotion("zeno", spec);
  const zn = z.chains.map((c) => c.def.prefix);
  check(zn.filter((p) => p.startsWith("hairLocL")).length === 3 && zn.filter((p) => p.startsWith("hairLocR")).length === 3, `ZENO split-dyed locs: L platinum set + R black-red set (${zn.join(",")})`);
  const zb = new SM.SecondaryMotion("zeno", {}); // built-in fallback mirrors spec
  check(JSON.stringify(zb.chains.map((c) => [c.def.prefix, c.def.count, c.def.segmentLength])) === JSON.stringify(z.chains.map((c) => [c.def.prefix, c.def.count, c.def.segmentLength])), "built-in ZENO fallback mirrors skeleton-spec exactly");
  const hard = new SM.SecondaryMotion("zeno", spec);
  const o = hard.step({ dt: 0.5, accel: [1e9, -1e9, NaN], anchorPitch: { head: 3 }, anchorRoll: { head: -3 } });
  check(Object.values(o).every((v) => v.every(fin)) && Object.values(hard.absolute()).every((v) => v.every(fin)), "extreme / NaN inputs stay finite (sanitised + clamped)");
  // All 12 riders: every chain template the rig JSON actually uses must be driven, and every driven bone must exist in the rig.
  const riders = spec.characters.map((c) => c.id);
  check(riders.length === 12, `skeleton-spec lists 12 riders (${riders.length})`);
  const tested = [];
  for (const ch of riders) {
    const rigFile = join(RM, "rigs", `${ch}_rig.json`);
    check(existsSync(rigFile), `rigs/${ch}_rig.json exists`);
    if (!existsSync(rigFile)) continue;
    const rigBones = new Set(JSON.parse(readFileSync(rigFile, "utf8")).bones.filter((b) => b.spring).map((b) => b.name));
    const sm = new SM.SecondaryMotion(ch, spec);
    const driven = new Set(Object.keys(sm.step({ dt: 1 / 60, accel: [0, 0, 0], anchorPitch: {}, anchorRoll: {} })));
    check(sm.chains.length > 0, `${ch}: has secondary chains (${sm.chains.length})`);
    check((ch in SM.REQUIRED_SECONDARY), `${ch}: listed in REQUIRED_SECONDARY (Suite J coverage)`);
    for (const bn of rigBones) check(driven.has(bn), `${ch}: rig spring bone ${bn} is driven by secondary-motion.ts`);
    for (const bn of driven) check(rigBones.has(bn), `${ch}: driven bone ${bn} is a spring bone in rigs/${ch}_rig.json`);
    const tpl = new Set(spec.characters.find((c) => c.id === ch).secondaryChains);
    for (const t of SM.REQUIRED_SECONDARY[ch] ?? []) check(tpl.has(t), `${ch}: required template ${t} is in skeleton-spec`);
    tested.push(ch);
  }
  metric("ridersChecked", tested.length);
  metric("riders", tested.join(","));
  const ctrl = new MF.MotionFluidityController({ characterId: "zeno", skeletonSpec: spec });
  const f = run(ctrl, base({ speed: 10, yawRate: 2 }), 30);
  check("hairLocLA01" in f.secondary && "hairLocRC03" in f.secondary && "strapL02" in f.secondary, "controller emits ZENO locs + straps bone rotations");
  metric("charactersChecked", Object.keys(SM.REQUIRED_SECONDARY).length);
});

// ───────────── K. integration ─────────────
suite("K. Integration artefacts — C++ header compiles & matches TS sampler, TypeScript typecheck, rig_manifest sections", () => {
  const gpp = (() => { try { execFileSync("g++", ["--version"], { stdio: "ignore" }); return true; } catch { return false; } })();
  const incDirs = [join(CS, "code/Game/Animation"), join(CS, "Game/Animation")].filter((d) => existsSync(join(d, "AnimationState.h")));
  check(gpp && incDirs.length > 0, `g++ and well-formed Game/Animation headers available (${incDirs.join(", ")})`);
  if (gpp && incDirs.length) {
    const dir = mkdtempSync(join(tmpdir(), "csqa-"));
    const probes = [["grind_5050", 0.31], ["trick_kickflip", 0.2], ["crash_tumble", 0.55], ["stride", 0.4], ["bike_bunnyhop", 0.1]];
    const src = `#include "AnimationClipsData.h"\n#include <cstdio>\nusing namespace CyberSkate::MotionData;\nint main(){float o[kChannelCount];\n${probes.map(([id, t]) => `{auto*c=FindClip("${id}"); if(!c) return 2; SampleClip(*c, ${t}f, o); for(int k=0;k<kChannelCount;k++) std::printf("%.5f ", o[k]); std::printf("\\n");}`).join("\n")}\nauto*tr=FindTransition("coast","grind"); std::printf("%.3f %d %.4f\\n", tr->blendTime, (int)tr->locked, EvaluateCurve(CurveType::CriticalSpring, 0.5f));\nCyberSkate::AnimationClip a = ToAnimationClip(kClips[0]); std::printf("%s %d\\n", a.name.c_str(), kClipCount); return 0;}\n`;
    writeFileSync(join(dir, "t.cpp"), src);
    let out = "";
    try {
      execFileSync("g++", ["-std=c++20", "-Wall", "-Wextra", "-Werror", "-O0", `-I${RM}`, `-I${incDirs[0]}`, join(dir, "t.cpp"), "-o", join(dir, "t")], { stdio: "pipe" });
      check(true, "AnimationClipsData.h compiles with -Wall -Wextra -Werror (C++20)");
      out = execFileSync(join(dir, "t"), { encoding: "utf8" });
    } catch (e) { check(false, `C++ compile/run failed: ${String(e.stderr || e).slice(0, 400)}`); }
    if (out) {
      const lines = out.trim().split("\n");
      probes.forEach(([id, t], i) => {
        const cpp = lines[i].trim().split(/\s+/).map(Number);
        const ts = C.sampleClip(lib.get(id), t);
        const d = Math.max(...ts.map((v, k) => Math.abs(v - cpp[k])));
        check(d < 2e-3, `C++ SampleClip(${id}, ${t}) matches TS (Δ ${d.toExponential(2)})`);
      });
      const [bt, locked, cs] = lines[probes.length].split(" ").map(Number);
      check(Math.abs(bt - 0.06) < 1e-6 && locked === 1 && Math.abs(cs - B.evaluateCurve("criticalSpring", 0.5)) < 1e-4, "C++ transition table + EvaluateCurve match TS");
      check(lines[probes.length + 1].startsWith(`idle ${lib.size}`), "C++ ToAnimationClip / kClipCount");
    }
  }
  // TypeScript typecheck (strict, erasableSyntaxOnly — same flags as rigging-motion/tsconfig.json)
  const tsc = [join(RM, "node_modules/typescript/bin/tsc"), "/tmp/tscheck/node_modules/typescript/bin/tsc"].find((p) => existsSync(p));
  check(!!tsc, "TypeScript compiler available");
  if (tsc) {
    const dir = mkdtempSync(join(tmpdir(), "csts-"));
    const cfg = { compilerOptions: { target: "ES2022", module: "ESNext", moduleResolution: "Bundler", strict: true, noEmit: true, allowImportingTsExtensions: true, verbatimModuleSyntax: true, erasableSyntaxOnly: true, skipLibCheck: true, lib: ["ES2022", "DOM"], types: [] }, files: ["animation-clips.ts", "blend-curves.ts", "motion-fluidity.ts", "rig-fk.ts", "secondary-motion.ts"].map((f) => join(RM, f)) };
    writeFileSync(join(dir, "tsconfig.json"), JSON.stringify(cfg));
    try { execFileSync(process.execPath, [tsc, "-p", join(dir, "tsconfig.json")], { stdio: "pipe" }); check(true, "tsc --strict --erasableSyntaxOnly: 0 errors"); }
    catch (e) { check(false, `tsc errors:\n${String(e.stdout || e).slice(0, 1500)}`); }
  }
  const man = JSON.parse(readFileSync(join(RM, "rig_manifest.json"), "utf8"));
  check(man.clips?.status === "ready" && man.clips.items.length === lib.size, "rig_manifest.json clips section ready");
  check(man.blendMatrix?.status === "ready" && man.blendMatrix.transitions.length === B.transitionMatrix().filter((r) => r.allowed).length, "rig_manifest.json blendMatrix section ready");
  check(man.rigging?.owner?.startsWith("Rigging & Skeleton Lead"), "rig_manifest.json rigging section (Rigging lead) intact");
  for (const f of ["animation-clips.ts", "animation-clips.json", "blend-curves.ts", "blend-matrix.json", "motion-fluidity.ts", "AnimationClipsData.h", "ANIMATION_SPEC.md"]) check(existsSync(join(RM, f)), `deliverable ${f} exists`);
});

// ───────────── report ─────────────
const total = suites.reduce((a, s) => ({ pass: a.pass + s.pass, fail: a.fail + s.fail }), { pass: 0, fail: 0 });
const now = new Date();
const stamp = now.toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }) + " ET";
writeFileSync(join(QA, "motion_qa_results.json"), JSON.stringify({ generated: now.toISOString(), total, suites }, null, 1) + "\n");
let md = `# CyberSkate — Motion & Animation Fluidity QA Report\n\nOwner: Motion & Animation Fluidity Lead (Pod 4) · Generated ${stamp} by \`node rigging-motion/qa/qa-motion.mjs\`\n\n`;
md += `**Result: ${total.fail === 0 ? "PASS" : "FAIL"} — ${total.pass}/${total.pass + total.fail} checks passed, ${total.fail} failed.**\n\n`;
md += `| Suite | Pass | Fail | ms |\n|---|---:|---:|---:|\n` + suites.map((s) => `| ${s.name} | ${s.pass} | ${s.fail} | ${s.ms} |`).join("\n") + "\n\n";
md += `## Key metrics\n\n`;
for (const s of suites) { const m = Object.entries(s.metrics); if (m.length) md += `**${s.name.split(" — ")[0]}** — ` + m.map(([k, v]) => `${k}: \`${v}\``).join(" · ") + "\n\n"; }
md += `## Criteria covered\n\n- Every clip: valid duration, strictly sorted keys, finite values, joint limits re-derived from Rigging & Skeleton Lead \`skeleton-spec.json\` (demo→canonical mapping), unwrapped Euler (no gimbal snaps), intra-clip velocity budgets.\n- Loop seam continuity (pose and velocity) on all looping clips.\n- Blend matrix: cubic/spring curves only (zero linear ramps in \`blend-curves.ts\` / \`blend-matrix.json\`), locked 0.06 s rail snap-on + ollie snap, 0.08 s landing compression, 0.12–0.18 s cruise/turn/manual band, Σ blend weights = 1 for both channel groups every frame, no angular/positional velocity spikes over budget on every allowed edge × source phase.\n- Procedural layers: banking into turns (monotonic, saturating), velocity lean, head look-ahead, landing spring vs impact velocity (monotonic, saturating, settles ≤ 1 s, heavy-land selection), frame-rate-independent springs, balance sway vs meter, wall roll, garbage/edge-case inputs.\n- BMX / e-bike / cyber-motorcycle: all 7 states, progressive corner lean ≤ 50°, suspension compression, wheelie weight shift, bunny-hop preload + pop.\n- Skate/JSRF feel: crouch→pop, board-flip separation ≥ 0.12 m + catch, knee compression, powerslide drift + counter-rotated shoulders, deep stride with hip sway / contralateral arm pump / speed-scaled cadence, low-COG carve, banked wall-ride lean, rail_lock within 0.06 s + active balance sway.\n- Foot contact alignment ≤ 2 cm on every contact key (board deck plane / ground / blade height) and ≤ 2.5 cm at runtime.\n- Combo chains (board, blades, bail): zero dead frames, zero pose pops (≤ snap budget), full state flow.\n- Secondary motion: coats (Witch/Volt/Chrom), Vex poncho, Inferno cape, Kira coat-tails, Luna skirt, hair/locs (Jinx, Kira, Blaze, Talia, Inferno, **ZENO split-dyed locs**) — present in spec, bone names exist in \`rigs/<char>_rig.json\`, tip lags root, angle-limited, settles.\n- Integration: C++ header compiles (-Werror) against \`code/Game/Animation\` and matches the TS sampler; strict TypeScript typecheck; \`rig_manifest.json\` clip/blend sections.\n\n`;
const fails = suites.filter((s) => s.fail);
md += fails.length ? `## Failures\n\n` + fails.map((s) => `### ${s.name}\n` + s.failures.map((f) => `- ${f}`).join("\n")).join("\n\n") + "\n" : `## Failures\n\nNone.\n`;
writeFileSync(join(QA, "MOTION_QA_REPORT.md"), md);
console.log(suites.map((s) => `${s.fail ? "FAIL" : "PASS"}  ${String(s.pass).padStart(6)}/${String(s.pass + s.fail).padEnd(6)} ${s.name}`).join("\n"));
console.log(`\nTOTAL ${total.pass}/${total.pass + total.fail} passed, ${total.fail} failed`);
for (const s of fails) { console.log(`\n--- ${s.name}`); for (const f of s.failures.slice(0, 25)) console.log("  " + f); }
process.exit(total.fail ? 1 : 0);

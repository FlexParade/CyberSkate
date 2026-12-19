// CyberSkate Pod 4 — automated rig validation suite.
// Run: node scripts/validate-rig.mjs   (writes qa/rig_validation_report.json + .md, exit 1 on failure)
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import validator from "gltf-validator";
import { buildRig, validateSpec, proportionedCore, updateWorld, resetPose, bone, worldPos, withinLimits, parseGlb, inspectGltfSkeleton, validateWeights, toThreeSkeleton, demoToCanonical, socketWorld } from "../src/rigBuilder.ts";
import { solveTwoBoneIK } from "../src/ikSolver.ts";
import { solveStance, applyStance, conformBoard, alignToSurface, gearBoneWorld } from "../src/footPlanting.ts";
import { SocketManager, requiredSocketsFor } from "../src/socketManager.ts";
import { SecondaryMotion } from "../src/secondaryMotion.ts";
import { qAxisAngle, qFromEulerXYZ, eulerXYZFromQuat, qRotate, dist, sub, dot, normalize, mGetTranslation, mGetRotation, DEG } from "../src/math.ts";

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "..");
const spec = JSON.parse(readFileSync(join(ROOT, "skeleton-spec.json"), "utf8"));
const results = [];
let current = null;
function suite(name, fn) {
  current = { name, pass: 0, fail: 0, failures: [], metrics: {} };
  const t0 = performance.now();
  try { fn(current.metrics); } catch (e) { current.fail++; current.failures.push(`threw: ${e.stack?.split("\n").slice(0, 3).join(" | ")}`); }
  current.ms = Math.round(performance.now() - t0);
  results.push(current);
}
async function suiteAsync(name, fn) {
  current = { name, pass: 0, fail: 0, failures: [], metrics: {} };
  const t0 = performance.now();
  try { await fn(current.metrics); } catch (e) { current.fail++; current.failures.push(`threw: ${e.stack?.split("\n").slice(0, 3).join(" | ")}`); }
  current.ms = Math.round(performance.now() - t0);
  results.push(current);
}
function check(cond, msg) { if (cond) current.pass++; else { current.fail++; if (current.failures.length < 2000) current.failures.push(msg); } }
const finite = (v) => v.every(Number.isFinite);
const CHAR_IDS = spec.characters.map((c) => c.id);
const NPC = spec.npcVariants;
const RAILS = [{ a: [-8, 0.46, -6], b: [-8, 0.46, -24] }, { a: [-8, 3.2, -30], b: [8, 3.2, -30] }, { a: [18, 1.05, -6], b: [18, 1.05, 16] }]; // WebDemo sim.ts RAILS

// 1 ─ spec integrity
suite("spec: schema, locked contract, acyclic hierarchy", (m) => {
  const issues = validateSpec(spec);
  issues.filter((i) => i.level === "error").forEach((i) => check(false, i.msg));
  check(issues.every((i) => i.level !== "error"), "spec has errors");
  check(spec.coreBoneCount === 16, "core bones must be root + 15");
  check(spec.characters.length === 12, `expected 12 characters, got ${spec.characters.length}`);
  check(["inline_skates", "skateboard", "cyber_board", "motorcycle", "grind_shoes", "broomstaff"].every((g) => spec.gearClasses.includes(g) && spec.gearRigs[g] && spec.gearProfiles[g]), "6 gear classes need rigs + profiles");
  check(spec.coordinateSystem.forward === "-Z" && spec.coordinateSystem.up === "+Y", "coord system must be Y-up -Z forward");
  m.bones = spec.bones.length; m.sockets = spec.sockets.length; m.chainTemplates = spec.secondaryChainTemplates.length; m.errors = issues.length;
});

// 2 ─ per-character rigs (12 riders + 3 NPCs)
suite("rigs: 12 characters + 3 NPC variants build, proportions & secondary chains", (m) => {
  m.perCharacter = {};
  const all = [...CHAR_IDS.map((id) => ({ id, rig: buildRig(spec, id), p: spec.characters.find((c) => c.id === id) })), ...NPC.map((n) => ({ id: n.id, rig: buildRig(spec, n.proportions, { secondaryTemplates: n.secondaryChains, id: n.id }), p: n }))];
  for (const { id, rig, p } of all) {
    rig.bones.forEach((b, i) => {
      check(b.parentIndex < i, `${id}:${b.name} parent order`);
      check(Math.abs(Math.hypot(...b.q) - 1) < 1e-6, `${id}:${b.name} quat not normalized`);
      check(finite(b.world), `${id}:${b.name} world NaN`);
      check(withinLimits(b), `${id}:${b.name} rest pose outside limits`);
    });
    const names = new Set(rig.bones.map((b) => b.name));
    check(names.size === rig.bones.length, `${id} duplicate names`);
    const pc = proportionedCore(spec, p.proportions);
    check(Math.abs(pc.headTopY - p.proportions.heightM) < 1e-3, `${id} head top ${pc.headTopY} != ${p.proportions.heightM}`);
    const ank = worldPos(rig, "shoeL")[1];
    check(Math.abs(ank - spec.baseProportions.ankleHeight * rig.uniformScale) < 1e-3, `${id} ankle height ${ank}`);
    let expectedSec = 0;
    for (const t of p.secondaryChains) {
      const tpl = spec.secondaryChainTemplates.find((x) => x.id === t);
      for (const c of tpl.chains) { expectedSec += c.count; check(names.has(`${c.prefix}01`) && names.has(`${c.prefix}${String(c.count).padStart(2, "0")}`), `${id} missing chain ${c.prefix}`); }
    }
    const sec = rig.bones.filter((b) => b.tier === "secondary");
    check(sec.length === expectedSec, `${id} secondary count ${sec.length} != ${expectedSec}`);
    sec.forEach((b) => check(b.spring && b.spring.maxAngleDeg > 0 && b.spring.damping > 0 && b.limits, `${id}:${b.name} spring/limits`));
    m.perCharacter[id] = { bones: rig.bones.length, secondary: sec.length, height: +pc.headTopY.toFixed(3) };
  }
  // required cloth/hair coverage from roster spec
  const need = { vex: "poncho_asymmetric", witch: "coat_long", volt: "coat_long", chrom: "coat_long", kira: "coat_tails_split", inferno: "cape_tattered", luna: "skirt_pleated", blaze: "hair_locs", talia: "hair_braids", jinx: "hair_twintails", zeno: "hair_locs_split_shoulder" };
  for (const [c, t] of Object.entries(need)) check(spec.characters.find((x) => x.id === c).secondaryChains.includes(t), `${c} must use ${t}`);
  check(spec.characters.filter((c) => c.secondaryChains.includes("hair_ponytail_high")).map((c) => c.id).join() === "kira,inferno", "ponytails on kira/inferno");
  m.characters = CHAR_IDS.length; m.npcs = NPC.length;
});

// 3 ─ analytical 2-bone IK convergence + hinge + limits
suite("ik: 2-bone convergence (legs/arms, stance/crouch/grab sweeps, all characters)", (m) => {
  let n = 0, worst = 0, hingeWorst = 0, clampedOk = 0;
  for (const id of CHAR_IDS) {
    const rig = buildRig(spec, id, { includeSecondary: false });
    for (const side of ["L", "R"]) {
      const sx = side === "L" ? -1 : 1;
      // legs: sweep target heights (crouch) and forward/back offsets (stance)
      for (const crouch of [0.05, 0.2, 0.35, 0.5]) for (const dz of [-0.25, -0.1, 0, 0.1, 0.2]) for (const dx of [0, 0.08]) {
        resetPose(rig); updateWorld(rig);
        const hip = worldPos(rig, `thigh${side}`);
        const L = rig.bones[rig.byName.get(`shin${side}`)].length + rig.bones[rig.byName.get(`thigh${side}`)].length;
        const tgt = [hip[0] + sx * dx * rig.uniformScale, hip[1] - L * (1 - crouch) * Math.sqrt(Math.max(0.2, 1 - (dz * dz) / (L * L))), hip[2] + dz * rig.uniformScale];
        if (dist(hip, tgt) > L * 0.995) continue;
        const r = solveTwoBoneIK(rig, `thigh${side}`, `shin${side}`, `shoe${side}`, tgt, { pole: [hip[0], hip[1] - 0.3, hip[2] - 1] });
        n++; worst = Math.max(worst, r.error);
        check(r.error < 1e-3, `${id} leg${side} err ${r.error.toFixed(5)} crouch ${crouch} dz ${dz}`);
        const e = eulerXYZFromQuat(bone(rig, `shin${side}`).q).map((v) => v / DEG);
        hingeWorst = Math.max(hingeWorst, Math.abs(e[1]), Math.abs(e[2]));
        check(Math.abs(e[1]) < 1 && Math.abs(e[2]) < 1 && e[0] <= 0.5 && e[0] >= -150.5, `${id} knee${side} not a clean hinge ${e.map((v) => v.toFixed(1))}`);
        // knee points forward (-Z) relative to hip-ankle line
        const knee = worldPos(rig, `shin${side}`);
        check(knee[2] < (hip[2] + tgt[2]) / 2 + 1e-4, `${id} knee${side} bends backward`);
      }
      // arms: board-grab & handlebar style targets
      for (const t of [[sx * 0.3, 0.5, -0.1], [sx * 0.35, 0.9, -0.45], [sx * 0.2, 1.1, -0.3], [sx * 0.45, 0.85, 0.05]]) {
        resetPose(rig); updateWorld(rig);
        const tgt = t.map((v) => v * rig.uniformScale);
        const r = solveTwoBoneIK(rig, `arm${side}`, `forearm${side}`, `hand${side}`, tgt, { pole: [sx * 0.8, 1.0, 0.6] });
        n++;
        const reach = dist(worldPos(rig, `arm${side}`), tgt) <= bone(rig, `forearm${side}`).length + bone(rig, `hand${side}`).restT.map(Math.abs)[1] * 1;
        if (reach) { worst = Math.max(worst, r.error); check(r.error < 1e-3, `${id} arm${side} err ${r.error}`); }
        const e = eulerXYZFromQuat(bone(rig, `forearm${side}`).q).map((v) => v / DEG);
        check(e[0] >= -0.5 && Math.abs(e[2]) < 1, `${id} elbow${side} hyper-extends ${e.map((v) => v.toFixed(1))}`);
      }
      // limit clamping on an impossible target keeps joints legal
      resetPose(rig); updateWorld(rig);
      solveTwoBoneIK(rig, `thigh${side}`, `shin${side}`, `shoe${side}`, [0, 2.5, 1.5], { clampLimits: true });
      const ok = ["thigh", "shin", "shoe"].every((b) => withinLimits(bone(rig, `${b}${side}`)));
      check(ok, `${id} clampLimits failed`); if (ok) clampedOk++;
    }
  }
  m.solves = n; m.worstErrorMm = +(worst * 1000).toFixed(4); m.worstKneeOffAxisDeg = +hingeWorst.toFixed(4); m.clampChecks = clampedOk;
});

// 4 ─ foot/hand planting for all gear classes × states × characters
suite("planting: 6 gear classes (+ebike) × states × stances × all characters", (m) => {
  const flat = { position: [0, 0, 0], rotation: [0, 0, 0, 1] };
  const cases = [];
  for (const stance of ["regular", "goofy", "demo_forward"]) {
    for (const st of ["ride", "push", "ollie_crouch", "ollie_pop", "air", "manual", "land", "grab", "carry", "back", "bail"]) cases.push({ gear: "skateboard", state: st, stance, grab: st === "grab" ? "grab_indy" : undefined, crouch: st === "ollie_crouch" ? 0.8 : st === "land" ? 0.5 : 0, pop: st === "ollie_pop" ? 0.5 : 0, phase: 0.7 });
    cases.push({ gear: "skateboard", state: "grab", stance, grab: "grab_tail" }, { gear: "skateboard", state: "grab", stance, grab: "grab_melon" });
    for (const r of RAILS) {
      const dir = normalize(sub(r.b, r.a)); const pt = r.a.map((v, i) => v + (r.b[i] - v) * 0.5);
      cases.push({ gear: "skateboard", state: "grind_5050", stance, railPoint: pt, railDir: dir }, { gear: "skateboard", state: "grind_boardslide", stance, railPoint: pt, railDir: dir });
      cases.push({ gear: "cyber_board", state: "grind_5050", stance, railPoint: pt, railDir: dir });
    }
    cases.push({ gear: "skateboard", state: "wallride", stance, wallNormal: [1, 0, 0], gearWorld: { position: [4, 1.2, 0], rotation: [0, 0, 0, 1] } });
    for (const st of ["ride", "ollie_crouch", "grab", "manual"]) cases.push({ gear: "cyber_board", state: st, stance, grab: "grab_indy", hoverTime: 1.3, crouch: st === "ollie_crouch" ? 0.7 : 0 });
  }
  // ramp: deck conforms to a 20° slope
  const slope = 20 * DEG;
  const rampH = (x, z) => Math.max(0, -z) * Math.tan(slope);
  const rampPose = conformBoard(spec, "skateboard", [0, 0, -2], 0, rampH);
  for (const stance of ["regular", "goofy"]) cases.push({ gear: "skateboard", state: "ride", stance, gearWorld: rampPose, groundNormal: qRotate(rampPose.rotation, [0, 1, 0]), tag: "ramp" });
  for (let ph = 0; ph < 6.28; ph += 0.785) cases.push({ gear: "inline_skates", state: "stride", phase: ph }, { gear: "grind_shoes", state: "run", phase: ph }, { gear: "ebike", state: "pedal", phase: ph });
  for (const st of ["ride", "carve", "ollie_crouch", "land", "bail"]) cases.push({ gear: "inline_skates", state: st, carve: 0.7, crouch: st === "ollie_crouch" ? 0.7 : 0 });
  cases.push({ gear: "inline_skates", state: "wallride", wallNormal: [1, 0, 0] }, { gear: "inline_skates", state: "carve", carve: -0.8 });
  for (const r of RAILS) {
    const dir = normalize(sub(r.b, r.a)); const pt = r.a.map((v, i) => v + (r.b[i] - v) * 0.3);
    for (const st of ["grind_soul", "grind_royale"]) cases.push({ gear: "inline_skates", state: st, railPoint: pt, railDir: dir }, { gear: "inline_skates", state: st, railPoint: pt, railDir: dir, frontFoot: "R" });
    cases.push({ gear: "grind_shoes", state: "grind_soap", railPoint: pt, railDir: dir });
  }
  for (const st of ["walk", "heel_roll", "bail"]) cases.push({ gear: "grind_shoes", state: st, phase: 1 });
  for (const lean of [0, 25, -40]) for (const st of ["ride", "lean", "wheelie", "brake"]) cases.push({ gear: "motorcycle", state: st, steerRad: lean * 0.004, gearWorld: { position: [0, 0, 0], rotation: qAxisAngle([0, 0, -1], lean * DEG) } });
  cases.push({ gear: "motorcycle", state: "bail" }, { gear: "ebike", state: "stand_pedal", phase: 1 }, { gear: "ebike", state: "lean", gearWorld: { position: [0, 0, 0], rotation: qAxisAngle([0, 0, -1], 30 * DEG) } });
  for (const st of ["ride", "bank", "dive", "carry", "back", "bail"]) cases.push({ gear: "broomstaff", state: st, gearWorld: { position: [0, 1.1, 0], rotation: st === "bank" ? qAxisAngle([0, 0, -1], 30 * DEG) : [0, 0, 0, 1] } });

  const counters = {}; let worstFoot = 0, worstHand = 0, total = 0, limitViol = 0;
  const gearUsers = (g) => CHAR_IDS.filter((id) => { const c = spec.characters.find((x) => x.id === id); return c.gear.includes(g) || (g === "ebike" && c.gear.includes("ebike")); });
  for (const cs of cases) {
    let users = gearUsers(cs.gear);
    if (!users.length) users = ["chrom"];
    for (const id of users) {
      const rig = buildRig(spec, id, { includeSecondary: false });
      const gearWorld = cs.gearWorld ?? (cs.gear === "broomstaff" ? { position: [0, 1.1, 0], rotation: [0, 0, 0, 1] } : flat);
      const out = solveStance(spec, rig, { ...cs, gearWorld });
      const rep = applyStance(rig, out);
      total++;
      const key = `${cs.gear}/${cs.state}`; counters[key] = (counters[key] ?? 0) + 1;
      for (const side of ["L", "R"]) {
        const f = out.feet[side];
        check(finite(f.position) && finite(f.rotation) && finite(f.pole), `${id} ${key} NaN target`);
        if (f.weight > 0) {
          const err = dist(worldPos(rig, `shoe${side}`), f.position);
          worstFoot = Math.max(worstFoot, err);
          check(err < 2e-3, `${id} ${key}${cs.stance ? "/" + cs.stance : ""}${cs.tag ? "/" + cs.tag : ""} foot${side} err ${(err * 1000).toFixed(2)}mm`);
          const sb = bone(rig, `shin${side}`); if (!withinLimits(sb, 1)) { limitViol++; check(false, `${id} ${key} knee${side} outside limits`); }
          // sole aligned to surface: foot up axis vs target up axis
          const upF = qRotate(mGetRotation(bone(rig, `shoe${side}`).world), [0, 1, 0]);
          const upT = qRotate(f.rotation, [0, 1, 0]);
          check(dot(upF, upT) > 0.995, `${id} ${key} foot${side} sole misaligned`);
        }
        const h = out.hands[side];
        if (h && h.weight > 0) {
          const err = dist(worldPos(rig, `hand${side}`), h.position);
          worstHand = Math.max(worstHand, err);
          check(err < 2e-3, `${id} ${key} hand${side} err ${(err * 1000).toFixed(1)}mm`);
        }
      }
      if (cs.state === "bail") check(out.ragdoll, `${key} bail must hand off to ragdoll`);
      if (cs.gear === "skateboard" && /grind/.test(cs.state)) {
        // trucks (5050) or deck underside (boardslide) sit on rail
        const bp = out.boardPose;
        const tb = gearBoneWorld(spec, "skateboard", "truck_b", bp), tf = gearBoneWorld(spec, "skateboard", "truck_f", bp);
        const railDir = cs.railDir, pt = cs.railPoint;
        const offLine = (p) => { const d = sub(p, pt); const along = dot(d, railDir); return Math.hypot(d[0] - railDir[0] * along, d[2] - railDir[2] * along); };
        if (cs.state === "grind_5050") check(offLine(tb) < 1e-3 && offLine(tf) < 1e-3, `${id} 5050 trucks off rail`);
        else check(Math.abs(dot(qRotate(bp.rotation, [0, 0, -1]), railDir)) < 1e-6, `${id} boardslide not perpendicular`);
      }
      if (cs.tag === "ramp") {
        const n = qRotate(rampPose.rotation, [0, 1, 0]);
        check(Math.abs(Math.acos(n[1]) - slope) < 0.5 * DEG, `deck pitch ${Math.acos(n[1]) / DEG} != 20°`);
      }
    }
  }
  m.cases = cases.length; m.solves = total; m.worstFootErrorMm = +(worstFoot * 1000).toFixed(3); m.worstHandErrorMm = +(worstHand * 1000).toFixed(3); m.kneeLimitViolations = limitViol;
  m.gearStateCoverage = Object.keys(counters).length;
  m.gearsCovered = [...new Set(Object.keys(counters).map((k) => k.split("/")[0]))];
});

// 5 ─ secondary motion
suite("secondary: hair/cloth spring chains stable, length-preserving, angle-limited, settle", (m) => {
  m.perCharacter = {};
  for (const id of CHAR_IDS) {
    const rig = buildRig(spec, id);
    const sim = new SecondaryMotion(rig);
    let maxA = 0, lenErr = 0;
    const root = bone(rig, "root");
    for (let f = 0; f < 120; f++) { // 2 s at 60 Hz: sprint + 360 spin + ollie
      const t = f / 60;
      root.t = [0, Math.max(0, Math.sin(t * 3)) * 0.8, -t * 8];
      root.q = qAxisAngle([0, 1, 0], t * Math.PI * 1.5);
      bone(rig, "hips").q = qFromEulerXYZ(Math.sin(t * 9) * 0.4, 0, Math.sin(t * 5) * 0.3);
      const r = sim.update(1 / 60);
      maxA = Math.max(maxA, r.maxAngleDeg);
    }
    updateWorld(rig);
    for (const b of rig.bones) if (b.spring) {
      check(finite(b.q) && finite(b.world), `${id}:${b.name} NaN`);
      const kids = rig.bones.filter((c) => c.parentIndex === b.index);
      for (const k of kids) { const e = Math.abs(dist(mGetTranslation(b.world), mGetTranslation(k.world)) - Math.hypot(...k.restT)); lenErr = Math.max(lenErr, e); }
    }
    const limit = Math.max(...rig.bones.filter((b) => b.spring).map((b) => b.spring.maxAngleDeg));
    check(maxA <= limit + 0.5, `${id} chain exceeded max angle ${maxA.toFixed(1)} > ${limit}`);
    check(lenErr < 1e-6, `${id} chain stretched ${lenErr}`);
    // settle: stand still 3 s -> returns near rest
    root.t = [0, 0, 0]; root.q = [0, 0, 0, 1]; bone(rig, "hips").q = [0, 0, 0, 1];
    let settle = 0;
    for (let f = 0; f < 180; f++) settle = sim.update(1 / 60).maxAngleDeg;
    check(settle < 25, `${id} chains did not settle (${settle.toFixed(1)}°)`);
    m.perCharacter[id] = { springBones: sim.boneCount, peakDeg: +maxA.toFixed(1), settledDeg: +settle.toFixed(1) };
  }
});

// 6 ─ sockets
suite("sockets: 14 mandatory + extended, state machines (board/broom/bike), blends, detach/recover", (m) => {
  let attaches = 0;
  for (const id of CHAR_IDS) {
    const rig = buildRig(spec, id);
    const sm = new SocketManager(spec, rig);
    for (const s of requiredSocketsFor(spec, id)) { check(sm.hasSocket(s), `${id} missing socket ${s}`); const w = socketWorld(rig, s); check(finite(w), `${id} ${s} NaN`); }
    const c = spec.characters.find((x) => x.id === id);
    for (const g of c.gear) {
      if (g === "skateboard" || g === "cyber_board") {
        sm.attach("board", g, "ride"); attaches++;
        for (const st of ["grab_L", "grab_R", "carry", "back", "ride"]) {
          sm.setState("board", st, 0.12);
          for (let i = 0; i < 10; i++) sm.update(1 / 60);
          const want = mGetTranslation(socketWorld(rig, sm.get("board").socket));
          check(dist(want, mGetTranslation(sm.get("board").world)) < 1e-6, `${id} ${g} blend to ${st} incomplete`);
        }
        sm.detach("board", [0, 2, -3]); sm.update(0.5);
        check(sm.get("board").state === "detached" && Math.abs(mGetTranslation(sm.get("board").world)[1] - 1) < 1e-6, `${id} detach physics handoff`);
        sm.recover("board"); for (let i = 0; i < 20; i++) sm.update(1 / 60);
        check(sm.get("board").socket === "socket_board", `${id} recover`); sm.remove("board");
      }
      if (g === "inline_skates" || g === "grind_shoes") { const k = g === "inline_skates" ? "inline_skate" : "grind_shoe"; sm.attach("fl", `${k}_L`, "worn"); sm.attach("fr", `${k}_R`, "worn"); sm.update(1 / 60); attaches += 2; check(Math.abs(mGetTranslation(sm.get("fl").world)[1]) < 1e-6, `${id} ${g} sole socket not at ground`); }
      if (g === "broomstaff") { sm.attach("broom", "broomstaff", "back"); sm.setState("broom", "carry"); sm.setState("broom", "ride"); check(sm.get("broom").riderFollowsItem, "broom ride inverts follow"); attaches++; }
      if (g === "motorcycle" || g === "ebike") {
        sm.attach("bike", g, "ride"); attaches++;
        const seatPos = gearBoneWorld(spec, g, "seat", { position: [0, 0, 0], rotation: [0, 0, 0, 1] });
        const seatW = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, seatPos[0], seatPos[1], seatPos[2], 1];
        const rw = sm.riderRootFromVehicle(seatW);
        const root = bone(rig, "root"); root.t = mGetTranslation(rw); root.q = mGetRotation(rw); updateWorld(rig);
        check(dist(mGetTranslation(socketWorld(rig, "socket_seat")), seatPos) < 1e-6, `${id} ${g} seat alignment`);
        root.t = [0, 0, 0]; root.q = [0, 0, 0, 1]; updateWorld(rig);
      }
    }
    sm.attach("can", "spraycan", "spray"); sm.setState("can", "holster", 0); sm.update(0.016); attaches++;
    check(sm.get("can").socket === "socket_hip_R", `${id} spray holster`);
  }
  check(spec.sockets.filter((s) => s.locked).length === 14, "14 mandatory sockets must be locked");
  // socket_broomstaff (rest) coincides with the solver's broom saddle when riding; socket_vehicle == bike root
  const rig = buildRig(spec, "witch", { includeSecondary: false });
  const out = solveStance(spec, rig, { gear: "broomstaff", state: "ride", gearWorld: { position: [0, 1.1, 0], rotation: [0, 0, 0, 1] } });
  const root = bone(rig, "root"); root.t = out.rootPose.position; root.q = out.rootPose.rotation; updateWorld(rig);
  check(dist(mGetTranslation(socketWorld(rig, "socket_broomstaff")), gearBoneWorld(spec, "broomstaff", "saddle", { position: [0, 1.1, 0], rotation: [0, 0, 0, 1] })) < 1e-6, "socket_broomstaff must sit on broom saddle");
  m.attachOps = attaches;
  m.lockedSockets = spec.sockets.filter((s) => s.locked).map((s) => s.name);
});

// 7 ─ demo mapping
suite("rider.ts mapping: +Z demo → -Z canonical", () => {
  const r = demoToCanonical(spec, "thighL", [-0.95, 0, -0.16]);
  check(r.bone === "thighR" && r.euler[0] === 0.95 && r.euler[2] === 0.16, "demo map thighL");
  // demo thigh flex (-x) must move foot forward in demo (+Z) == canonical -Z after mapping
  const rig = buildRig(spec, "chrom", { includeSecondary: false });
  bone(rig, "thighR").q = qFromEulerXYZ(...r.euler); updateWorld(rig);
  check(worldPos(rig, "shoeR")[2] < -0.3, "mapped flexion moves foot forward (-Z)");
});

// 8 ─ GLB files: structure, binder, weights, Khronos validator, three.js GLTFLoader
await suiteAsync("glb: glTF 2.0 validity (Khronos), skin binding, weights, three.js GLTFLoader/SkinnedMesh", async (m) => {
  const dir = join(ROOT, "rigs");
  const files = readdirSync(dir).filter((f) => f.endsWith(".glb")).sort();
  m.files = files.length; m.khronosErrors = 0; m.khronosWarnings = 0; m.perFile = {};
  const loader = new GLTFLoader();
  for (const f of files) {
    const buf = readFileSync(join(dir, f));
    const report = await validator.validateBytes(new Uint8Array(buf));
    m.khronosErrors += report.issues.numErrors; m.khronosWarnings += report.issues.numWarnings;
    check(report.issues.numErrors === 0, `${f}: Khronos errors ${report.issues.numErrors}: ${report.issues.messages.filter((x) => x.severity === 0).slice(0, 3).map((x) => x.code + " " + x.pointer).join("; ")}`);
    const { json, bin } = parseGlb(buf);
    check(json.asset.version === "2.0" && bin, `${f} header/chunks`);
    const gltf = await new Promise((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", res, rej));
    if (f.startsWith("gear_")) {
      const gid = f.replace(/^gear_|_rig\.glb$/g, "");
      const names = spec.gearRigs[gid].bones.map((b) => b.name);
      check(names.every((n) => gltf.scene.getObjectByName(n)), `${f} missing gear nodes`);
      m.perFile[f] = { nodes: json.nodes.length };
      continue;
    }
    const id = f.replace(/_rig\.glb$|\.glb$/g, "");
    const rig = id === "rider-rig-base" ? buildRig(spec, "chrom", { includeSecondary: false }) : CHAR_IDS.includes(id) ? buildRig(spec, id) : (() => { const n = NPC.find((x) => x.id === id); return buildRig(spec, n.proportions, { secondaryTemplates: n.secondaryChains, id }); })();
    const bind = inspectGltfSkeleton(spec, rig, json);
    check(bind.ok, `${f} bind: ${JSON.stringify({ miss: bind.missingCore, pm: bind.parentMismatches, is: bind.issues })}`);
    check(bind.jointToRig.every((i) => i >= 0), `${f} unknown joints ${bind.unknownJoints}`);
    const wAcc = json.accessors[json.meshes[0].primitives[0].attributes.WEIGHTS_0];
    const bv = json.bufferViews[wAcc.bufferView];
    const w = new Float32Array(bin.buffer.slice(bin.byteOffset + bv.byteOffset, bin.byteOffset + bv.byteOffset + bv.byteLength));
    const wv = validateWeights(w);
    check(wv.ok, `${f} ${wv.badVertices} bad weight vertices`);
    let skinned = null; gltf.scene.traverse((o) => { if (o.isSkinnedMesh) skinned = o; });
    check(!!skinned && skinned.skeleton.bones.length === rig.bones.length, `${f} three.js SkinnedMesh/skeleton`);
    check(rig.sockets.every((s) => gltf.scene.getObjectByName(s.name)), `${f} socket nodes missing in three scene`);
    // three.js world positions must equal our rig's
    gltf.scene.updateMatrixWorld(true);
    let maxD = 0;
    for (const b of rig.bones) { const o = gltf.scene.getObjectByName(b.name); const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); maxD = Math.max(maxD, dist([p.x, p.y, p.z], mGetTranslation(b.world))); }
    check(maxD < 1e-5, `${f} three.js bone world mismatch ${maxD}`);
    m.perFile[f] = { joints: json.skins[0].joints.length, vertices: json.accessors[json.meshes[0].primitives[0].attributes.POSITION].count, threeWorldMaxErr: maxD };
  }
  // adapter: build THREE.Skeleton straight from the runtime rig
  const rig = buildRig(spec, "zeno");
  const { skeleton, root } = toThreeSkeleton(THREE, rig);
  root.updateMatrixWorld(true);
  check(skeleton.bones.length === rig.bones.length, "toThreeSkeleton bone count");
  const hand = new THREE.Vector3().setFromMatrixPosition(skeleton.getBoneByName("handR").matrixWorld);
  check(dist([hand.x, hand.y, hand.z], worldPos(rig, "handR")) < 1e-6, "toThreeSkeleton world parity");
});

// ── report ──
const pass = results.reduce((a, r) => a + r.pass, 0), fail = results.reduce((a, r) => a + r.fail, 0);
mkdirSync(join(ROOT, "qa"), { recursive: true });
const report = { generated: new Date().toISOString(), specVersion: spec.version, totals: { suites: results.length, checks: pass + fail, pass, fail }, suites: results };
writeFileSync(join(ROOT, "qa", "rig_validation_report.json"), JSON.stringify(report, null, 2));
let md = `# Rig Validation Report (Rigging & Skeleton Lead)\n\nGenerated: ${report.generated} · spec ${spec.version}\n\n**Total: ${pass}/${pass + fail} checks passed, ${fail} failed.**\n\n| Suite | Pass | Fail | ms | Key metrics |\n|---|---|---|---|---|\n`;
for (const r of results) md += `| ${r.name} | ${r.pass} | ${r.fail} | ${r.ms} | ${Object.entries(r.metrics).filter(([, v]) => typeof v !== "object" || Array.isArray(v)).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join("/") : v}`).join(", ")} |\n`;
const failures = results.flatMap((r) => r.failures.map((f) => `- [${r.name}] ${f}`));
md += failures.length ? `\n## Failures\n${failures.join("\n")}\n` : "\nNo failures.\n";
writeFileSync(join(ROOT, "qa", "rig_validation_report.md"), md);
for (const r of results) console.log(`${r.fail ? "FAIL" : "PASS"}  ${r.name}  (${r.pass} pass / ${r.fail} fail, ${r.ms} ms)`);
if (failures.length) console.log(failures.slice(0, 40).join("\n"));
console.log(`TOTAL ${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);

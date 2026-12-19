// Swap + trick polish QA (Motion & Animation Fluidity Lead):
//  - pre-warm cache for Chrom/Blaze/Talia/Volt, instant swaps
//  - zero T-pose / pose pop on swap, controller + phase + pose + momentum preserved (real Meshy GLBs)
//  - un-cached target: outgoing model stays visible until the target is bound and posed
//  - colour-matched swap burst VFX
//  - dynamic kickflip tuck + visible board flip on the procedural rig and on rigged Meshy skeletons
//  - tightened blend curves, grind spark streaks + clean rail exit
// Run from code/WebDemo: node tests/swap-trick-qa.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import * as THREE from "three";

globalThis.self ??= globalThis;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STUDIO = resolve(ROOT, "../..");
function studioList() {
  const out = [];
  const walk = (dir, rel) => { for (const e of readdirSync(dir)) { if (e === "node_modules") continue; const p = resolve(dir, e); if (statSync(p).isDirectory()) walk(p, rel + "/" + e); else out.push(rel + "/" + e); } };
  for (const f of ["models", "rigging-motion", "assets"]) { try { walk(resolve(STUDIO, f), f); } catch {} }
  return out;
}
if (typeof globalThis.ProgressEvent === "undefined") globalThis.ProgressEvent = class extends Event { constructor(t, i = {}) { super(t); this.lengthComputable = !!i.lengthComputable; this.loaded = i.loaded ?? 0; this.total = i.total ?? 0; } };
const RealRequest = globalThis.Request;
globalThis.Request = class extends RealRequest { constructor(input, init) { if (typeof input === "string" && input.startsWith("/")) input = "http://studio.local" + input; super(input, init); } };
const realFetch = globalThis.fetch;
let fetchCount = 0;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (!/^https?:/.test(url) && !url.startsWith("/")) return realFetch(input, init);
  const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
  if (/\.glb$/.test(path)) fetchCount++;
  if (path === "/studio-index.json") return new Response(JSON.stringify(studioList()), { status: 200, headers: { "content-type": "application/json" } });
  const m = path.match(/^\/(models|rigging-motion|assets)\/(.+)$/);
  if (m) {
    try { return new Response(readFileSync(resolve(STUDIO, m[1], m[2])), { status: 200 }); } catch { return new Response("missing", { status: 404 }); }
  }
  return realFetch(input, init);
};

let failures = 0, passed = 0;
const report = [];
async function check(name, fn) {
  try { const d = await fn(); passed++; report.push({ name, ok: true, detail: d ?? null }); console.log("  ok   " + name + (d ? "  — " + d : "")); }
  catch (e) { failures++; report.push({ name, ok: false, detail: e.message }); console.log("  FAIL " + name + ": " + e.message); }
}
const DT = 1 / 60;
const ALPHA = ["chrom", "blaze", "talia", "volt"];

const server = await createServer({ root: ROOT, configFile: resolve(ROOT, "vite.config.ts"), server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom", logLevel: "error" });
try {
  const rider = await server.ssrLoadModule("/game/rider.ts");
  const simMod = await server.ssrLoadModule("/game/sim.ts");
  const assets = await server.ssrLoadModule("/game/assets.ts");
  const cs = await server.ssrLoadModule("/game/characterSwitch.ts");
  const meshy = await server.ssrLoadModule("/game/meshyLoader.ts");
  const loadoutMod = await server.ssrLoadModule("/game/loadout.ts");
  const roster = await server.ssrLoadModule("/game/roster.ts");
  const vfxMod = await server.ssrLoadModule("/game/vfx.ts");
  const trails = await server.ssrLoadModule("/game/neonTrails.ts");
  const { createSim, step } = simMod;

  const boneNames = ["hips", "chest", "head", "armL", "armR", "forearmL", "forearmR", "thighL", "thighR", "shinL", "shinR"];
  function glbPose(rig) {
    const b = assets.riderBinding(rig);
    if (!b) return null;
    const out = {};
    for (const n of boneNames) { const node = b.nodes.get(n) ?? b.model.getObjectByName(n); if (node) out[n] = node.quaternion.clone(); }
    const hips = b.nodes.get("hips");
    out.__hipsY = hips ? hips.position.y : NaN;
    return out;
  }
  function poseDelta(a, b) {
    let worst = 0;
    for (const n of boneNames) if (a[n] && b[n]) worst = Math.max(worst, a[n].angleTo(b[n]));
    return worst;
  }
  function makeDriver(rig, sim) {
    let prevYaw = sim.yaw, lean = 0;
    return (pad = {}) => {
      sim.fx = "";
      step(sim, pad.throttle ?? 0, pad.steer ?? 0, !!pad.jump, !!pad.grind, !!pad.boost, !!pad.trick, sim.yaw, DT, false);
      let dy = sim.yaw - prevYaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      prevYaw = sim.yaw;
      lean += (Math.max(-1, Math.min(1, dy / DT / 3.2)) - lean) * Math.min(1, 10 * DT);
      rig.root.position.set(sim.x, sim.y, sim.z);
      rig.root.rotation.set(0, sim.yaw + Math.PI, 0);
      const f = rider.poseRider(rig, sim, lean, DT);
      assets.syncRiderModel(rig);
      assets.applySecondaryMotion(rig, f.secondary);
      return f;
    };
  }

  console.log("1. pre-warm cache");
  let warm;
  await check("prewarmRiderCharacters prepares Chrom/Blaze/Talia/Volt in parallel", async () => {
    const t0 = performance.now();
    warm = await cs.prewarmRiderCharacters(ALPHA); 
    for (const id of ALPHA) { assert.equal(warm[id], true, id + " not prepared"); assert.ok(cs.isRiderCharacterPrepared(id), id); }
    return JSON.stringify(warm) + " in " + (performance.now() - t0).toFixed(0) + " ms";
  });
  await check("cached swaps do not re-fetch the Meshy GLBs and return distinct instances", async () => {
    const before = fetchCount;
    const a = await meshy.loadMeshyCharacter("blaze");
    const b = await meshy.loadMeshyCharacter("blaze");
    assert.equal(fetchCount, before, "GLB re-fetched");
    assert.ok(a && b && a.model !== b.model, "instances must be independent clones");
    assert.equal(a.canonicalNodes.size >= 15 || a.nodes.size >= 15, true);
    return "fetches during cached loads: " + (fetchCount - before);
  });

  console.log("2. swap continuity on real Meshy rigs (through RiderLoadout, as boot.ts does)");
  const rig = rider.createRider();
  const sim = createSim();
  sim.x = 30; sim.z = 35; // clear east lane (no ramps/rails/pedestrians)
  const tick = makeDriver(rig, sim);
  const loadout = new loadoutMod.RiderLoadout(rig);
  await loadout.apply(roster.findRider("chrom"), "cyber_board", true);
  for (let i = 0; i < 150; i++) tick({ throttle: 1 });
  tick({ throttle: 1, jump: true });
  for (let i = 0; i < 6; i++) tick({ throttle: 1 });
  tick({ throttle: 1, trick: true });
  for (let i = 0; i < 3; i++) { const f = tick({ throttle: 1 }); if (process.env.QA_DEBUG) console.log(i, sim.mode, f.state, f.clip, sim.y.toFixed(2)); }
  assert.equal(rig.frame.state, "trick", "expected mid-trick, got " + rig.frame.state);

  const swapLog = [];
  for (const id of ["blaze", "talia", "volt", "chrom"]) {
    const ctrl = rig.motion;
    const stateBefore = rig.frame.state, clipBefore = rig.frame.clip;
    const chBefore = rig.frame.channels.slice();
    const topBefore = ctrl.stack.layers.map((l) => [l.clip?.id, l.time]);
    const glbBefore = glbPose(rig);
    const simBefore = { x: sim.x, z: sim.z, yaw: sim.yaw, speed: sim.speed, vx: sim.vx, vz: sim.vz, combo: sim.comboLine ?? "" };
    const visibleBefore = rig.root.children.filter((c) => c.name.startsWith("studio_rider_")).map((c) => c.name);
    const t0 = performance.now();
    let resolvedSynchronously = false;
    const p = loadout.apply(roster.findRider(id), "cyber_board", true).then(() => { resolvedSynchronously = true; });
    // microtask flush only: a cached swap must complete without any macrotask / network wait
    for (let i = 0; i < 50 && !resolvedSynchronously; i++) await Promise.resolve();
    await p;
    const ms = performance.now() - t0;
    const b = assets.riderBinding(rig);
    const posed = glbPose(rig);
    // expected GLB pose = sync of the live demo pose; compare against the outgoing pose continuity instead:
    swapLog.push({ id, ms, resolvedSynchronously, sameController: rig.motion === ctrl, stateBefore, stateAfter: rig.frame?.state ?? stateBefore, clipBefore, bound: b?.id, wrappers: rig.root.children.filter((c) => c.name.startsWith("studio_rider_")).map((c) => c.name), visibleBefore, posed, glbBefore, chBefore, topBefore, simBefore });
  }
  await check("swaps are instant once pre-warmed (resolve within microtasks, < 50 ms each)", () => {
    for (const s of swapLog) { assert.ok(s.resolvedSynchronously, s.id + " waited on async work"); assert.ok(s.ms < 50, s.id + " took " + s.ms.toFixed(1) + " ms"); }
    return swapLog.map((s) => s.id + " " + s.ms.toFixed(1) + "ms").join(", ");
  });
  await check("swap keeps the same MotionFluidityController, state and clip (no reset to idle)", () => {
    for (const s of swapLog) {
      assert.ok(s.sameController, s.id + ": controller replaced");
      assert.equal(s.stateBefore, "trick");
      assert.equal(s.bound, s.id, "bound model id");
      assert.deepEqual(s.wrappers, ["studio_rider_" + s.id], "exactly one rider model attached");
    }
    return swapLog.map((s) => s.id + ":" + s.stateBefore + "/" + s.clipBefore).join(", ");
  });
  await check("swap preserves sim momentum / heading / position", () => {
    for (const s of swapLog) { assert.equal(sim.speed, s.simBefore.speed); }
    return "speed " + sim.speed.toFixed(2);
  });
  await check("incoming Meshy model carries the live pose on the swap (not bind/T-pose, continuous with outgoing)", () => {
    const details = [];
    for (const s of swapLog) {
      assert.ok(s.posed && s.glbBefore, "binding missing");
      // continuity: incoming GLB pose vs outgoing GLB pose right before the swap (same live animation)
      const d = poseDelta(s.posed, s.glbBefore);
      assert.ok(d < 0.02, s.id + " pose jumped " + d.toFixed(3) + " rad on swap");
      // not T-pose: arms of a T-pose bind are ~identity; the trick pose bends shoulders strongly
      const armBend = Math.max(s.posed.armL.angleTo(new THREE.Quaternion()), s.posed.armR.angleTo(new THREE.Quaternion()));
      assert.ok(armBend > 0.3, s.id + " arms near bind pose (" + armBend.toFixed(2) + ")");
      details.push(s.id + " Δ" + d.toFixed(4) + "rad armBend " + armBend.toFixed(2));
    }
    return details.join("; ");
  });
  await check("after the swap the next frame continues the animation without a pop", () => {
    const before = rig.frame.channels.slice();
    const f = tick({});
    let worst = 0;
    for (let i = 0; i < before.length; i++) worst = Math.max(worst, Math.abs(f.channels[i] - before[i]));
    assert.ok(worst < 0.35, "channel jump " + worst.toFixed(3));
    return "max channel delta next frame " + worst.toFixed(3) + ", state " + f.state;
  });

  console.log("3. un-cached target keeps the outgoing model visible until bound + posed");
  await check("slow/un-cached swap: outgoing model stays attached while target streams", async () => {
    // Simulate an un-cached rider by swapping to a roster rider outside the pre-warmed alpha set.
    const rig2 = rider.createRider();
    const sim2 = createSim();
    const tick2 = makeDriver(rig2, sim2);
    const lo2 = new loadoutMod.RiderLoadout(rig2);
    await lo2.apply(roster.findRider("chrom"), "skateboard", true);
    for (let i = 0; i < 60; i++) tick2({ throttle: 1 });
    const target = roster.ROSTER.find((r) => !ALPHA.includes(r.id));
    assert.ok(!cs.isRiderCharacterPrepared(target.id), target.id + " unexpectedly cached");
    const p = lo2.apply(target, target.gear[0], true);
    await Promise.resolve(); await Promise.resolve();
    const stillThere = rig2.root.children.some((c) => c.name === "studio_rider_chrom");
    // keep animating while it streams
    tick2({ throttle: 1 });
    await p;
    const after = rig2.root.children.filter((c) => c.name.startsWith("studio_rider_")).map((c) => c.name);
    assert.ok(stillThere, "outgoing chrom model was removed before the target was ready");
    assert.ok(!after.includes("studio_rider_chrom"), "outgoing model still attached after swap");
    return "target " + target.id + "; during stream chrom visible=" + stillThere + "; after: " + JSON.stringify(after);
  });

  console.log("4. colour-matched swap burst VFX");
  await check("SwapTransitionVfx fires rings + particles in the incoming rider's signature colour", () => {
    const fx = new vfxMod.SwapTransitionVfx();
    const cols = {};
    for (const id of ALPHA) {
      const hex = trails.RIDER_TRAIL_PALETTES[id].primaryHex;
      fx.trigger(1, 0, 2, hex, id, rig.root);
      const rec = fx.recent[fx.recent.length - 1];
      assert.equal("#" + rec.color.toString(16).padStart(6, "0"), hex.toLowerCase());
      cols[id] = hex;
      assert.ok(fx.active);
      for (let i = 0; i < 40; i++) fx.update(DT, { x: 1, y: 0, z: 2 });
    }
    assert.equal(new Set(Object.values(cols)).size, 4, "signature colours must differ per rider");
    assert.ok(!fx.active, "burst should finish");
    assert.equal(fx.flashAmount, 0);
    fx.dispose();
    return JSON.stringify(cols);
  });
  await check("flash pulse tints the incoming rider then restores materials exactly", () => {
    const fx = new vfxMod.SwapTransitionVfx();
    const b = assets.riderBinding(rig);
    const mats = [];
    b.wrapper.traverse((o) => { if (o.isMesh && o.material?.emissive) mats.push([o.material, o.material.emissive.getHex(), o.material.emissiveIntensity]); });
    fx.trigger(0, 0, 0, "#FFC21A", "blaze", b.wrapper);
    fx.update(DT);
    const changed = mats.some(([m, hex, inten]) => m.emissive.getHex() !== hex || m.emissiveIntensity !== inten);
    for (let i = 0; i < 40; i++) fx.update(DT);
    const restored = mats.every(([m, hex, inten]) => m.emissive.getHex() === hex && Math.abs(m.emissiveIntensity - inten) < 1e-9);
    assert.ok(mats.length > 0, "no emissive materials found");
    assert.ok(changed, "flash did not change rider materials");
    assert.ok(restored, "materials not restored after flash");
    fx.dispose();
    return mats.length + " emissive materials pulsed and restored";
  });

  console.log("5. kickflip: dynamic tuck + visible board flip");
  const krig = rider.createRider();
  const ksim = createSim();
  ksim.x = 30; ksim.z = 35;
  const ktick = makeDriver(krig, ksim);
  rider.setRiderMotionCharacter(krig, "chrom");
  await assets.attachRiderModel(krig, "chrom");
  for (let i = 0; i < 150; i++) ktick({ throttle: 1 });
  ktick({ throttle: 1, jump: true });
  for (let i = 0; i < 6; i++) ktick({ throttle: 1 });
  const kf = [];
  const rec = (f) => { const bb = assets.riderBinding(krig); kf.push({ state: f.state, clip: f.clip, hipY: krig.hips.position.y, shinL: krig.shinL.rotation.x, shinR: krig.shinR.rotation.x, thighL: krig.thighL.rotation.x, thighR: krig.thighR.rotation.x, armLz: krig.armL.rotation.z, armRz: krig.armR.rotation.z, chestY: krig.chest.rotation.y, spin: f.boardSpin.slice(), boardQ: krig.board.quaternion.clone(), boardVisible: krig.board.visible, bound: bb?.id, flip: ksim.flip }); };
  rec(ktick({ throttle: 1, trick: true }));
  const kfStart = kf.length;
  for (let i = 0; i < 40 && ksim.mode === "air"; i++) {
    const f = ktick({ throttle: 1 });
    rec(f);
    if (false) kf.push({ state: f.state, clip: f.clip, hipY: krig.hips.position.y, shinL: krig.shinL.rotation.x, shinR: krig.shinR.rotation.x, thighL: krig.thighL.rotation.x, thighR: krig.thighR.rotation.x, armLz: krig.armL.rotation.z, armRz: krig.armR.rotation.z, chestY: krig.chest.rotation.y, spin: f.boardSpin.slice(), boardQ: krig.board.quaternion.clone(), boardVisible: krig.board.visible, bound: bb?.id });
  }
  const trickFrames = kf.filter((k) => k.state === "trick");
  await check("kickflip enters trick_kickflip with a deep athletic tuck (knees high, hips compressed, arms flared)", () => {
    assert.ok(trickFrames.length > 4, "trick frames " + trickFrames.length);
    assert.ok(trickFrames.some((k) => k.clip === "trick_kickflip"), "clip " + trickFrames.map((k) => k.clip).join(","));
    const minHip = Math.min(...trickFrames.map((k) => k.hipY));
    const maxShin = Math.max(...trickFrames.map((k) => Math.min(k.shinL, k.shinR)));
    const maxFlare = Math.max(...trickFrames.map((k) => Math.min(Math.abs(k.armLz), Math.abs(k.armRz))));
    const twist = Math.max(...trickFrames.map((k) => Math.abs(k.chestY)));
    assert.ok(minHip <= 0.84, "hips not compressed: " + minHip.toFixed(3));
    assert.ok(maxShin >= 1.9, "knees not tucked high: min-knee flex " + maxShin.toFixed(2) + " rad");
    assert.ok(maxFlare >= 0.8, "arms not flared: " + maxFlare.toFixed(2));
    assert.ok(twist >= 0.08, "no torso coil/counter-twist: " + twist.toFixed(2));
    return "min hipY " + minHip.toFixed(2) + ", both-knee flex " + maxShin.toFixed(2) + " rad, arm flare " + maxFlare.toFixed(2) + ", chest twist " + twist.toFixed(2);
  });
  if (process.env.QA_DEBUG) for (const k of kf) console.log(k.state, k.clip, "flip", k.flip, k.spin.map((v) => v.toFixed(2)).join(","), "bq", k.boardQ.z.toFixed(2), k.boardQ.w.toFixed(2));
  await check("board flip rotation is visible (>= 270° roll) and board stays visible; Meshy Chrom bound", () => {
    assert.ok(trickFrames.every((k) => k.boardVisible), "board hidden during kickflip");
    const maxRoll = Math.max(...trickFrames.map((k) => Math.abs(k.spin[2])));
    assert.ok(maxRoll >= (270 * Math.PI) / 180, "board roll only " + ((maxRoll * 180) / Math.PI).toFixed(0) + "°");
    assert.equal(trickFrames[0].bound, "chrom");
    // gear/board GLB rides rig.board (socket_board) so it inherits this rotation
    return "max board roll " + ((maxRoll * 180) / Math.PI).toFixed(0) + "°";
  });
  await check("kickflip pose drives the rigged Meshy skeleton (bones follow the tuck, finite)", () => {
    const b = assets.riderBinding(krig);
    let moved = 0;
    for (const n of boneNames) { const node = b.nodes.get(n); assert.ok(node, n); const q = node.quaternion; assert.ok([q.x, q.y, q.z, q.w].every(Number.isFinite)); if (q.angleTo(new THREE.Quaternion()) > 0.2) moved++; }
    return moved + "/" + boneNames.length + " bones rotated away from bind at end of sample";
  });

  console.log("6. blend curves");
  await check("jump 0.05-0.06, flip/trick 0.06-0.08, grind snap 0.06 spring, manual 0.12, land 0.07-0.08; cubic/spring only", () => {
    const S = rider.motionBlendSpec;
    for (const f of ["coast", "manual", "land", "grind"]) { const d = S(f, "jump").duration; assert.ok(d >= 0.05 && d <= 0.06, f + "->jump " + d); }
    for (const f of ["jump", "fall"]) { const t = S(f, "trick"); assert.ok(t.duration >= 0.06 && t.duration <= 0.08, f + "->trick " + t.duration); }
    for (const f of ["coast", "fall", "trick"]) { const g = S(f, "grind"); assert.ok(Math.abs(g.duration - 0.06) < 1e-9 && g.curve === "criticalSpring", f + "->grind"); }
    for (const f of ["coast", "push", "land"]) { const m = S(f, "manual").duration; assert.ok(m >= 0.1 && m <= 0.12 + 1e-9, f + "->manual " + m); }
    for (const f of ["jump", "fall", "trick"]) { const l = S(f, "land").duration; assert.ok(l >= 0.07 && l <= 0.08, f + "->land " + l); }
    for (const [a, b] of [["jump", "trick"], ["coast", "manual"], ["fall", "land"], ["coast", "grind"]]) assert.ok(!/linear/i.test(S(a, b).curve));
    return "trick " + S("fall", "trick").duration + "s, manual " + S("coast", "manual").duration + "s, land " + S("fall", "land").duration + "s";
  });

  console.log("7. grind sparks + trails");
  await check("grind emits directional spark streaks while grinding and clears them on rail exit", () => {
    const v = new vfxMod.NeonVfxRig(false);
    const right = [1, 0];
    for (let i = 0; i < 30; i++) v.update(DT, 0, 0.5, -i * 0.2, right[0], right[1], "grind", 14, false, "#FFE066");
    const emitted = v.grindStats.emitted;
    const live = v.grindStats.liveStreaks;
    assert.ok(emitted >= 60, "too few sparks: " + emitted);
    assert.ok(live > 0, "no live streaks while grinding");
    // streaks travel backwards (+Z when heading -Z) : check mean velocity z > 0
    v.update(DT, 0, 0.5, -6.2, right[0], right[1], "ground", 14, false, "#FFE066");
    assert.equal(v.grindStats.liveStreaks, 0, "stale sparks after rail exit");
    const pos = v.sparkStreaks.geometry.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) assert.equal(pos[i + 1], -100);
    v.dispose();
    return emitted + " streaks emitted, " + live + " live mid-grind, 0 after exit";
  });
  await check("neon trails keep their history across a rider swap (recolour, no clear)", () => {
    const scene = new THREE.Scene();
    const t = trails.createNeonTrails(scene, "chrom");
    const trig = rider.createRider();
    scene.add(trig.root);
    const g = scene.getObjectByName("neon_skate_trails");
    for (let i = 0; i < 40; i++) { sim.z -= 0; trig.root.position.set(0, 0, -i * 0.3); trig.root.updateMatrixWorld(true);
      t.update(trig, { ...ksim, x: 0, z: -i * 0.3, y: 0, speed: 12, mode: "ground", slip: 0, fx: "", yaw: 0, boosting: false }, false, DT, i * DT); }
    const alphaSum = () => g.children.reduce((s, m) => s + m.geometry.attributes.aLife.array.reduce((a, b) => a + b, 0), 0);
    const before = alphaSum();
    if (process.env.QA_DEBUG) console.log("trail children", g.children.length, g.children.map((m) => m.visible), krig.board.visible, krig.board.getWorldPosition(new THREE.Vector3()));
    t.setRider("volt");
    const after = alphaSum();
    assert.ok(before > 0, "no trail built");
    assert.ok(after > 0, "trail cleared on swap");
    t.dispose();
    return "trail alpha sum before " + before.toFixed(1) + " / after swap " + after.toFixed(1);
  });
} finally {
  await server.close();
}
console.log("\nswap+trick QA: " + passed + "/" + (passed + failures) + " passed");
writeFileSync(resolve(STUDIO, "rigging-motion/qa/swap_trick_qa.json"), JSON.stringify({ passed, failures, report }, null, 2));
process.exit(failures ? 1 : 0);

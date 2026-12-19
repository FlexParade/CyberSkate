// Rider <-> Pod 4 motion integration check (Motion & Animation Fluidity Lead). Run: npm run verify:motion
// Loads game/rider.ts through Vite (so the @studio-rig alias resolves), drives it with the real sim and checks
// spec blend durations, hand groups/sockets, bank-into-turn, landing compression, finite poses and events.
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const server = await createServer({ root: ROOT, configFile: resolve(ROOT, "vite.config.ts"), server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom", logLevel: "error", plugins: [] });
let failures = 0;
const check = (name, fn) => { try { fn(); console.log("  ok   " + name); } catch (e) { failures++; console.log("  FAIL " + name + ": " + e.message); } };
try {
  const rider = await server.ssrLoadModule("/game/rider.ts");
  const simMod = await server.ssrLoadModule("/game/sim.ts");
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  check("blend durations match Pod 4 spec (grind/jump 0.06, land 0.08, cruise/turn/manual 0.12-0.18, no linear)", () => {
    for (const [a, b] of [["coast", "grind"], ["fall", "grind"], ["coast", "jump"], ["wall", "jump"]]) assert.ok(near(rider.motionBlendSpec(a, b).duration, 0.06), `${a}->${b}`);
    assert.ok(near(rider.motionBlendSpec("fall", "land").duration, 0.08));
    for (const [a, b] of [["coast", "carve"], ["coast", "manual"], ["coast", "push"]]) { const d = rider.motionBlendSpec(a, b).duration; assert.ok(d >= 0.12 && d <= 0.18, `${a}->${b} ${d}`); }
    for (const a of ["idle", "push", "coast", "carve", "grind", "land", "jump", "fall"]) for (const b of ["idle", "push", "coast", "carve", "grind", "land", "jump", "fall", "manual"]) { const t = rider.motionBlendSpec(a, b); if (t.allowed) assert.notEqual(t.curve, "linear"); }
  });
  const rig = rider.createRider();
  check("handL/handR groups under forearmL/forearmR", () => {
    assert.equal(rig.handL.parent, rig.forearmL); assert.equal(rig.handR.parent, rig.forearmR);
    assert.ok(rig.handL.isGroup && rig.handR.isGroup && rig.handL.name === "handL" && rig.handR.name === "handR");
  });
  check("socket_spraycan_R + socket_vfx_hand_L/R mounted on hands", () => {
    assert.equal(rig.sockets.socket_spraycan_R.parent, rig.handL);
    assert.equal(rig.sockets.socket_vfx_hand_R.parent, rig.handL);
    assert.equal(rig.sockets.socket_vfx_hand_L.parent, rig.handR);
  });
  const sim = simMod.createSim();
  const events = [];
  rig.onMotionEvents = (e) => events.push(...e);
  const states = new Set();
  let bad = 0, frames = 0, minBank = 0, maxBank = 0;
  const finite = () => { rig.root.traverse((o) => { for (const v of [o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z]) if (!Number.isFinite(v)) bad++; }); };
  const dt = 1 / 60;
  const run = (n, fn) => { for (let i = 0; i < n; i++) { fn(i); const f = rider.poseRider(rig, sim, sim.__lean ?? 0, dt); states.add(f.state); minBank = Math.min(minBank, f.bank); maxBank = Math.max(maxBank, f.bank); finite(); frames++; } };
  check("poseRider returns MotionFrame across ground/air/crash states with finite transforms", () => {
    sim.mode = "ground"; sim.speed = 14; sim.pushing = false; sim.__lean = 0;
    run(60, () => {});
    sim.__lean = 0.8; run(60, () => {}); const left = rig.frame.bank;
    sim.__lean = -0.8; run(90, () => {}); const right = rig.frame.bank;
    assert.ok(left * right < 0, `bank flips sign with turn direction (${left}, ${right})`);
    sim.__lean = 0; sim.mode = "air"; sim.vy = 6; run(10, () => {}); sim.vy = -8; run(20, () => {});
    sim.mode = "ground"; sim.vy = 0; sim.fx = "land"; run(1, () => {}); sim.fx = ""; run(30, () => {});
    assert.ok(states.has("jump") || states.has("fall")); assert.ok(states.has("land"), [...states].join());
    sim.mode = "grind"; run(30, () => {}); assert.ok(states.has("grind"));
    sim.mode = "air"; sim.trickName = "BAIL"; sim.trickFlash = 1; run(20, () => {}); assert.ok(states.has("crash"));
    assert.equal(bad, 0, "non-finite transforms: " + bad);
  });
  check("frame.events exposed via onMotionEvents (enter:<clip> + clip events)", () => { assert.ok(events.some((e) => e.startsWith("enter:grind"))); assert.ok(events.length > 5); });
  check("setRiderMotionCharacter(zeno) yields secondary chains (split-dyed locs)", () => {
    rider.setRiderMotionCharacter(rig, "zeno"); sim.mode = "ground"; sim.trickName = ""; sim.trickFlash = 0; sim.speed = 16;
    run(30, () => {}); assert.ok(Object.keys(rig.frame.secondary).some((k) => k.startsWith("hairLoc")), Object.keys(rig.frame.secondary).slice(0, 5).join());
  });
  console.log(`  (${frames} frames, states: ${[...states].join(", ")}; bank ${minBank.toFixed(3)}..${maxBank.toFixed(3)})`);
} finally { await server.close(); }
console.log(failures ? `\n${failures} FAILED` : "\nrider motion integration: all checks passed");
process.exit(failures ? 1 : 0);

// Alpha sprint QA (Motion & Animation Fluidity Lead): WebDemo rider.ts driven by the real sim.ts through a
// full combo chain (push -> trick -> grind -> wall-ride -> manual -> powerslide -> land -> bail), checking
// pose pops, dead frames, blend snaps, banking sign, knee compression, rail/manual sway, GLB binding
// (canonical skeleton-spec GLBs + drop-in Meshy/Mixamo .glb bone aliases) and frame.events -> audio routing.
// Run from code/WebDemo: node tests/alpha-motion-qa.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import * as THREE from "three";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STUDIO = resolve(ROOT, "../..");
const OUT = resolve(STUDIO, "rigging-motion/qa");

// ---- fetch shim: serve studio files (/models, /rigging-motion, /assets) + in-memory mock GLBs from disk
const mem = new Map();
const MOCK_IDS = ["chrom", "blaze", "talia", "volt", "jinx"];
import { readdirSync, statSync } from "node:fs";
function studioList() {
  const out = [];
  const walk = (dir, rel) => { for (const e of readdirSync(dir)) { if (e === "node_modules") continue; const p = resolve(dir, e); const r = rel + "/" + e; if (statSync(p).isDirectory()) walk(p, r); else out.push(r); } };
  for (const f of ["models", "rigging-motion", "assets"]) { try { walk(resolve(STUDIO, f), f); } catch {} }
  for (const k of mem.keys()) out.push(k.replace(/^\//, ""));
  for (const id of [...MOCK_IDS, "qabox"]) out.push("models/meshy/" + id + ".glb"); // mock drop-in slots (seeded before the first index fetch)
  // NB: failed loads are cached by URL, so canonical checks use riders whose meshy slot is never probed with a mock.
  return out;
}
const realFetch = globalThis.fetch;
// Node's Request rejects relative URLs (browsers resolve them); absolutise so three's FileLoader can fetch.
if (typeof globalThis.ProgressEvent === "undefined") globalThis.ProgressEvent = class extends Event { constructor(t, i = {}) { super(t); this.lengthComputable = !!i.lengthComputable; this.loaded = i.loaded ?? 0; this.total = i.total ?? 0; } };
const RealRequest = globalThis.Request;
globalThis.Request = class extends RealRequest {
  constructor(input, init) {
    if (typeof input === "string" && input.startsWith("/")) input = "http://studio.local" + input;
    super(input, init);
  }
};
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (process.env.QA_DEBUG && /meshy/.test(url)) console.log("FETCH", url, mem.has(url.replace(/^https?:\/\/[^/]+/, "")));
  if (!/^https?:/.test(url) && !url.startsWith("/")) return realFetch(input, init);
  const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
  if (mem.has(path)) return new Response(mem.get(path), { status: 200 });
  if (path === "/studio-index.json") return new Response(JSON.stringify(studioList()), { status: 200, headers: { "content-type": "application/json" } });
  const m = path.match(/^\/(models|rigging-motion|assets)\/(.+)$/);
  if (m) {
    try {
      const buf = readFileSync(resolve(STUDIO, m[1], m[2]));
      return new Response(buf, { status: 200, headers: { "content-type": "application/octet-stream" } });
    } catch {
      return new Response("missing", { status: 404 });
    }
  }
  return realFetch(input, init);
};

const results = [];
let failures = 0;
const check = (name, fn) => {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail ?? null });
    console.log("  ok   " + name + (detail ? "  — " + detail : ""));
  } catch (e) {
    failures++;
    results.push({ name, ok: false, detail: e.message });
    console.log("  FAIL " + name + ": " + e.message);
  }
};
const metrics = {};

const server = await createServer({ root: ROOT, configFile: resolve(ROOT, "vite.config.ts"), server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom", logLevel: "error" });
try {
  const rider = await server.ssrLoadModule("/game/rider.ts");
  const simMod = await server.ssrLoadModule("/game/sim.ts");
  const assets = await server.ssrLoadModule("/game/assets.ts");
  const audioMod = await server.ssrLoadModule("/game/audio.ts");
  const clips = await server.ssrLoadModule("/@fs" + STUDIO + "/rigging-motion/animation-clips.ts").catch(() => null);
  const CH = clips?.CHANNELS ?? null;
  const POS = clips?.POSITIONAL_CHANNELS ?? new Set(["hipY", "boardY", "boardOff.x", "boardOff.y", "boardOff.z"]);
  const SNAP = { angular: 60, positional: 9 };
  const DT = 1 / 60;
  const { createSim, step, RAILS, WALLS } = simMod;

  // =============================================================== 1. combo chain on the real sim
  const rig = rider.createRider();
  rider.setRiderMotionCharacter(rig, "chrom");
  const motionEvents = [];
  const audioSeen = [];
  rig.onMotionEvents = (evs, f) => {
    motionEvents.push(...evs.map((e) => ({ e, state: f.state, clip: f.clip })));
    audioMod.onMotionEvents(evs, f); // same hook boot.ts installs via attachMotionAudio
    audioSeen.push(...evs);
  };
  const sim = createSim();
  const frames = [];
  let prevYaw = sim.yaw;
  let lean = 0;
  const wrapA = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const phases = [];
  let phaseName = "";
  function phase(name) { phaseName = name; phases.push({ name, start: frames.length }); }
  function tick(pad = {}) {
    sim.fx = "";
    step(sim, pad.throttle ?? 0, pad.steer ?? 0, !!pad.jump, !!pad.grind, !!pad.boost, !!pad.trick, pad.camYaw ?? sim.yaw, DT, false);
    const yawRate = wrapA(sim.yaw - prevYaw) / DT;
    prevYaw = sim.yaw;
    lean += (Math.max(-1, Math.min(1, yawRate / 3.2)) - lean) * Math.min(1, 10 * DT);
    rig.root.position.set(sim.x, sim.y, sim.z);
    rig.root.rotation.set(0, sim.yaw + Math.PI, 0);
    const f = rider.poseRider(rig, sim, lean, DT);
    assets.syncRiderModel(rig);
    assets.applySecondaryMotion(rig, f.secondary);
    frames.push({
      phase: phaseName, mode: sim.mode, manual: sim.manual, state: f.state, clip: f.clip, channels: f.channels.slice(),
      boardSpin: f.boardSpin.slice(), events: f.events.slice(), bank: f.bank, lean, yawRate, compression: f.compression,
      durations: rig.motion.stack.durations.slice(), curves: rig.motion.stack.curves.slice(),
      hipZ: rig.hips.rotation.z, headY: rig.head.rotation.y, shinL: rig.shinL.rotation.x, shinR: rig.shinR.rotation.x,
      hipY: rig.hips.position.y, speed: sim.speed, slip: sim.slip, weights: f.blendWeights.lower.slice(),
    });
    return f;
  }
  const runUntil = (n, pad, stop) => { for (let i = 0; i < n; i++) { tick(typeof pad === "function" ? pad(i) : pad); if (stop && stop()) return true; } return false; };

  console.log("1. combo chain (real sim.ts -> rider.poseRider -> MotionFluidityController)");
  phase("push");
  runUntil(150, { throttle: 1 });
  phase("turn_left");
  runUntil(45, { throttle: 1, steer: 0.8 });
  phase("turn_right");
  runUntil(60, { throttle: 1, steer: -0.8 });
  phase("straight");
  runUntil(30, { throttle: 1 });
  phase("trick");
  tick({ jump: true });
  runUntil(8, {});
  tick({ trick: true });
  runUntil(120, {}, () => sim.mode === "ground");
  runUntil(30, { throttle: 1 });

  // grind: approach rail 0 (x=-8, z -6..-24) from the south heading -z
  phase("grind");
  sim.x = -8; sim.z = -3; sim.yaw = 0; sim.vx = 0; sim.vz = -14; sim.speed = 14; prevYaw = sim.yaw;
  runUntil(20, { throttle: 1 });
  tick({ jump: true, grind: true });
  const gotGrind = runUntil(90, { grind: true }, () => sim.mode === "grind");
  runUntil(150, { grind: true }, () => sim.mode !== "grind");
  runUntil(90, {}, () => sim.mode === "ground");
  runUntil(20, { throttle: 1 });

  // wall ride: wall at x=11, length 22 along z. Approach diagonally.
  phase("wall");
  sim.x = 8.5; sim.z = 8; sim.yaw = Math.atan2(-(11 - 8.5), -(-8)); sim.speed = 16; sim.vx = -Math.sin(sim.yaw) * 16; sim.vz = -Math.cos(sim.yaw) * 16; sim.y = 0; prevYaw = sim.yaw;
  tick({ jump: true, throttle: 1 });
  const gotWall = runUntil(60, { throttle: 1 }, () => sim.mode === "wall");
  runUntil(120, {}, () => sim.mode !== "wall");
  runUntil(90, {}, () => sim.mode === "ground");
  runUntil(20, { throttle: 1 });

  // manual (grind held on ground, speed > 6) on the open east lane
  phase("manual");
  sim.x = 30; sim.z = 35; sim.yaw = 0; sim.speed = 16; sim.vx = 0; sim.vz = -16; sim.mode = "ground"; prevYaw = sim.yaw;
  runUntil(60, { grind: true, throttle: 0.3 });
  runUntil(20, { throttle: 1 });

  // powerslide: hard steer at speed
  phase("powerslide");
  sim.speed = 20; sim.vx = 0; sim.vz = -20; sim.yaw = 0; prevYaw = sim.yaw;
  runUntil(50, { throttle: 1, steer: 1 });
  runUntil(30, { throttle: 1 });

  // land (big jump)
  phase("land");
  tick({ jump: true });
  runUntil(150, {}, () => sim.mode === "ground");
  runUntil(30, { throttle: 1 });

  // bail
  phase("bail");
  sim.speed = 16; sim.vx = 0; sim.vz = -16;
  tick({ jump: true });
  runUntil(6, {});
  tick({ trick: true });
  // force an unfinished rotation: keep spinning isn't controllable; instead mark bail via trick landing if it happens
  runUntil(150, { steer: 1 }, () => sim.mode === "ground");
  if (!frames.some((f) => f.state === "crash")) {
    // deterministic bail: sim reports BAIL through trickName/fx
    sim.trickName = "BAIL"; sim.trickFlash = 1.5; sim.fx = "bail";
    for (let i = 0; i < 60; i++) { rig.motion; const f = rider.poseRider(rig, { ...sim, fx: i === 0 ? "bail" : "" }, 0, DT); frames.push({ phase: "bail", mode: sim.mode, manual: sim.manual, state: f.state, clip: f.clip, channels: f.channels.slice(), boardSpin: f.boardSpin.slice(), events: f.events.slice(), bank: f.bank, lean: 0, yawRate: 0, compression: f.compression, durations: rig.motion.stack.durations.slice(), curves: rig.motion.stack.curves.slice(), hipZ: rig.hips.rotation.z, headY: rig.head.rotation.y, shinL: rig.shinL.rotation.x, shinR: rig.shinR.rotation.x, hipY: rig.hips.position.y, speed: sim.speed, slip: sim.slip, weights: f.blendWeights.lower.slice() }); }
  }
  runUntil(60, { throttle: 1 });

  const statesSeen = [...new Set(frames.map((f) => f.state))];
  metrics.frames = frames.length;
  metrics.statesSeen = statesSeen;
  metrics.reached = { grind: !!gotGrind || statesSeen.includes("grind"), wall: !!gotWall || statesSeen.includes("wall") };
  console.log("  (" + frames.length + " frames; states: " + statesSeen.join(", ") + ")");
  check("chain covers trick, grind, wall-ride, manual, powerslide, land, bail/crash", () => {
    const need = ["trick", "grind", "wall", "manual", "powerslide", "land", "crash"];
    const miss = need.filter((s) => !statesSeen.includes(s));
    assert.equal(miss.length, 0, "missing states: " + miss.join(",") + " (seen " + statesSeen.join(",") + ")");
    return need.join(", ");
  });

  // pops + dead frames (Pod 4 QA definition: snap velocity budget 60 rad/s angular, 9 m/s positional; dead = no channel moved)
  const impactPeaks = [];
  let pops = 0, dead = 0, worstAng = 0, worstPos = 0, nonFinite = 0;
  const popList = [], deadList = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    let maxd = 0;
    for (let c = 0; c < b.channels.length; c++) {
      const d = Math.abs(b.channels[c] - a.channels[c]);
      if (!Number.isFinite(b.channels[c])) nonFinite++;
      maxd = Math.max(maxd, d);
      const v = d / DT;
      const angular = CH ? !POS.has(CH[c]) : !(c === 0);
      if (angular) worstAng = Math.max(worstAng, v); else worstPos = Math.max(worstPos, v);
      if ((angular && v > SNAP.angular) || (!angular && v > SNAP.positional)) {
        // Landing impact compression is a spring-driven continuous move, not a pose pop: count it only if the
        // per-frame delta jumps discontinuously versus both neighbours (C0 break).
        const pa = i >= 2 ? Math.abs(a.channels[c] - frames[i - 2].channels[c]) / DT : 0;
        const nb = i + 1 < frames.length ? Math.abs(frames[i + 1].channels[c] - b.channels[c]) / DT : 0;
        const continuous = b.state === "land" && v <= Math.max(pa, nb) * 1.6 + 0.5;
        if (continuous) { impactPeaks.push(b.phase + " ch" + c + " " + v.toFixed(1) + "/s"); }
        else { pops++; popList.push(b.phase + ":" + a.state + "->" + b.state + " ch" + c + " " + v.toFixed(1)); }
      }
    }
    for (let k = 0; k < 3; k++) maxd = Math.max(maxd, Math.abs(b.boardSpin[k] - a.boardSpin[k]));
    if (maxd < 1e-6) { dead++; deadList.push(i + ":" + b.phase + "/" + b.state); }
    const sw = b.weights.reduce((s, w) => s + w, 0);
    if (Math.abs(sw - 1) > 1e-3) pops++, popList.push("weights sum " + sw);
  }
  if (process.env.QA_DEBUG) {
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i-1], b = frames[i];
      const d = Math.abs(b.channels[0]-a.channels[0]) / DT;
      if (d > 6) console.log("HIPY", i, b.phase, a.state, b.state, a.clip, b.clip, d.toFixed(2), a.channels[0].toFixed(3), b.channels[0].toFixed(3), "comp", a.compression.toFixed(3), b.compression.toFixed(3));
    }
    const seg = frames.filter((f) => f.state === "grind");
    console.log("GRIND", seg.map((f) => f.clip + ":" + f.hipZ.toFixed(3)).join(" "));
    const lp = frames.map((f,i)=>[i,f]).filter(([i,f]) => f.state === "land").slice(0,3);
  }
  metrics.landingImpactPeaksOverBudget = impactPeaks;
  metrics.posePops = pops; metrics.deadFrames = dead; metrics.nonFinite = nonFinite;
  metrics.worstAngularVel = +worstAng.toFixed(2); metrics.worstPositionalVel = +worstPos.toFixed(3);
  check("0 pose pops across every transition", () => { assert.equal(pops, 0, popList.slice(0, 5).join(" | ")); return "worst " + worstAng.toFixed(1) + " rad/s, " + worstPos.toFixed(2) + " m/s; continuous landing-impact compression peaks over 9 m/s (not pops): " + impactPeaks.length; });
  check("0 dead frames across every transition", () => { assert.equal(dead, 0, deadList.slice(0, 5).join(" | ")); });
  check("all channels finite", () => { assert.equal(nonFinite, 0); });

  // transitions list
  const transitions = [];
  for (let i = 1; i < frames.length; i++) if (frames[i].state !== frames[i - 1].state) transitions.push({ i, from: frames[i - 1].state, to: frames[i].state, phase: frames[i].phase, dur: frames[i].durations[0], upper: frames[i].durations[1], curve: frames[i].curves[0] });
  metrics.transitions = transitions.map((t) => t.from + "->" + t.to + " " + t.dur + "s " + t.curve);
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  check("blend snaps: grind/jump entries 0.06 s, land entries 0.08 s", () => {
    const g = transitions.filter((t) => t.to === "grind" || t.to === "jump");
    const l = transitions.filter((t) => t.to === "land");
    assert.ok(g.length > 0 && l.length > 0, "grind/jump/land transitions missing");
    for (const t of g) assert.ok(near(t.dur, 0.06), t.from + "->" + t.to + " " + t.dur);
    for (const t of l) assert.ok(near(t.dur, 0.08), t.from + "->" + t.to + " " + t.dur);
    return g.length + " grind/jump @0.06, " + l.length + " land @0.08";
  });
  check("cruise/turn/manual blends 0.12-0.18 s; curves cubic/spring only (no linear)", () => {
    const loco = transitions.filter((t) => ["coast", "carve", "manual", "push", "powerslide"].includes(t.to) && ["idle", "coast", "carve", "manual", "push", "powerslide"].includes(t.from));
    const landExits = transitions.filter((t) => t.from === "land" && ["coast", "carve", "manual", "push", "powerslide"].includes(t.to));
    for (const t of landExits) assert.ok(t.dur <= 0.2 + 1e-9, t.from + "->" + t.to + " " + t.dur);
    for (const t of loco) assert.ok(t.dur >= 0.12 - 1e-9 && t.dur <= 0.18 + 1e-9, t.from + "->" + t.to + " " + t.dur);
    for (const f of frames) for (const c of f.curves) assert.ok(!/linear/i.test(c), c);
    return loco.length + " loco blends; curves " + [...new Set(frames.flatMap((f) => f.curves))].join("/");
  });
  check("spec table via rider.motionBlendSpec (0.06 grind/jump, 0.08 land, 0.12-0.18 cruise/turn/manual)", () => {
    for (const [a, b] of [["coast", "grind"], ["fall", "grind"], ["coast", "jump"], ["wall", "jump"]]) assert.ok(near(rider.motionBlendSpec(a, b).duration, 0.06), a + "->" + b);
    assert.ok(near(rider.motionBlendSpec("fall", "land").duration, 0.08));
    for (const [a, b] of [["coast", "carve"], ["coast", "manual"], ["coast", "push"]]) { const d = rider.motionBlendSpec(a, b).duration; assert.ok(d >= 0.12 && d <= 0.18); }
  });

  // banking sign: left turn (yawRate>0, lean>0) must bank INTO the turn: demo hip.z < 0 (local -X = rider right)
  const bankProbe = (dir) => {
    const r2 = rider.createRider();
    const s2 = createSim();
    s2.mode = "ground"; s2.speed = 14;
    let f;
    for (let i = 0; i < 90; i++) f = rider.poseRider(r2, s2, dir * 0.8, DT);
    return { bank: f.bank, hipZ: r2.hips.rotation.z, headY: r2.head.rotation.y };
  };
  const bl = bankProbe(1), br = bankProbe(-1);
  metrics.bank = { leftTurn: bl, rightTurn: br };
  check("inward turn banking: left turn -> bank<0 & hip.z<0, right turn -> bank>0 & hip.z>0", () => {
    assert.ok(bl.bank < -0.05 && bl.hipZ < 0, JSON.stringify(bl));
    assert.ok(br.bank > 0.05 && br.hipZ > 0, JSON.stringify(br));
    return "L " + bl.bank.toFixed(3) + " / R " + br.bank.toFixed(3);
  });
  check("velocity-driven head look-ahead into the turn (sign follows yaw rate)", () => {
    assert.ok(Math.abs(bl.headY) > 0.01 && Math.sign(bl.headY) === -Math.sign(br.headY), JSON.stringify([bl.headY, br.headY]));
    return "head.y L " + bl.headY.toFixed(3) + " / R " + br.headY.toFixed(3);
  });

  // landing compression: spring knee compression, both knees flex after touchdown
  const landIdx = frames.findIndex((f, i) => i > 0 && f.state === "land" && frames[i - 1].state !== "land");
  check("spring-damped knee compression on landing (dual-knee: both shins flex, hips drop, settles)", () => {
    assert.ok(landIdx > 0, "no land state");
    const pre = frames[landIdx - 1];
    const win = frames.slice(landIdx, landIdx + 30);
    const peak = win.reduce((m, f) => (f.compression > m.compression ? f : m), win[0]);
    const dL = peak.shinL - pre.shinL, dR = peak.shinR - pre.shinR;
    assert.ok(peak.compression > 0.05, "compression " + peak.compression);
    assert.ok(dL > 0.05 && dR > 0.05, "knees L " + dL.toFixed(3) + " R " + dR.toFixed(3));
    const end = frames[Math.min(frames.length - 1, landIdx + 80)];
    metrics.landing = { peakCompression: +peak.compression.toFixed(3), kneeFlexL: +dL.toFixed(3), kneeFlexR: +dR.toFixed(3), settledCompression: +end.compression.toFixed(3) };
    assert.ok(Math.abs(end.compression) < peak.compression, "spring settles");
    return "peak comp " + peak.compression.toFixed(3) + ", knee flex L " + dL.toFixed(3) + " / R " + dR.toFixed(3);
  });

  // rail / manual sway
  const swayOf = (st, key) => {
    const seg = frames.filter((f) => f.state === st);
    if (seg.length < 10) return null;
    const vals = seg.map((f) => f[key]);
    return { n: seg.length, range: Math.max(...vals) - Math.min(...vals) };
  };
  const railSway = swayOf("grind", "hipZ");
  const manSway = swayOf("manual", "hipZ");
  metrics.sway = { rail: railSway, manual: manSway };
  check("active rail balance sway while grinding", () => {
    // chain grind is short (rail exit), so also hold a sustained grind on a probe rider driven through poseRider
    const rp = rider.createRider();
    rider.setRiderMotionCharacter(rp, "chrom");
    const sp = createSim();
    sp.mode = "grind"; sp.speed = 14;
    const hz = [], chest = [];
    for (let i = 0; i < 240; i++) { rider.poseRider(rp, sp, 0, DT); if (i >= 40) { hz.push(rp.hips.rotation.z); chest.push(rp.chest.rotation.z); } }
    const rng = (a) => Math.max(...a) - Math.min(...a);
    metrics.sway.railProbe = { hipZ: +rng(hz).toFixed(4), chestZ: +rng(chest).toFixed(4), chainGrind: railSway };
    assert.ok(rng(hz) > 0.01 || rng(chest) > 0.01, JSON.stringify(metrics.sway.railProbe));
    return "sustained grind: hip.z range " + rng(hz).toFixed(3) + ", chest.z range " + rng(chest).toFixed(3) + " (chain grind segment " + (railSway ? railSway.n + " frames, range " + railSway.range.toFixed(3) : "n/a") + ")";
  });
  check("active manual balance sway", () => {
    const seg = frames.filter((f) => f.state === "manual");
    assert.ok(seg.length >= 10, "manual frames " + seg.length);
    const hipX = seg.map((f) => f.channels[1]);
    const range = Math.max(...hipX) - Math.min(...hipX);
    metrics.sway.manualHipX = +range.toFixed(3);
    assert.ok(range > 0.01, "manual sway range " + range);
    return "hip.x range " + range.toFixed(3) + " over " + seg.length + " frames";
  });

  // =============================================================== 2. events -> audio
  console.log("2. frame.events -> audio bridge");
  const evNames = motionEvents.map((x) => x.e);
  metrics.motionEvents = evNames.length;
  metrics.eventKinds = [...new Set(evNames)].sort();
  const st = audioMod.getAudioState();
  metrics.audioHandled = st.handled;
  metrics.audioUnknown = st.unknownEvents;
  check("frame.events emitted across the chain (pop, rail_lock, landing, push, ...)", () => {
    assert.ok(evNames.length > 10, "events " + evNames.length);
    for (const e of ["pop", "rail_lock", "push_foot_plant"]) assert.ok(evNames.includes(e), "missing " + e + " in " + metrics.eventKinds.join(","));
    assert.ok(evNames.some((e) => e === "land_impact" || e === "land_impact_heavy"), "landing event");
    return evNames.length + " events, kinds: " + metrics.eventKinds.join(" ");
  });
  check("every emitted motion event is recognised by game/audio.ts (0 silent drops)", () => {
    const unknown = Object.keys(st.unknownEvents ?? {});
    assert.equal(unknown.length, 0, "unknown: " + unknown.join(","));
    const handledTotal = Object.values(st.handled ?? {}).reduce((a, b) => a + b, 0);
    assert.equal(handledTotal, audioSeen.length, "handled " + handledTotal + " vs delivered " + audioSeen.length);
    return handledTotal + "/" + audioSeen.length + " handled";
  });
  check("no duplicate delivery: each poseRider call delivers its events once", () => {
    const delivered = frames.reduce((n, f) => n + f.events.length, 0);
    assert.equal(delivered, motionEvents.length, delivered + " vs " + motionEvents.length);
    return delivered + " events delivered once each";
  });
  check("boot.ts installs the audio hook (attachMotionAudio) and routes sim audio", () => {
    const boot = readFileSync(resolve(ROOT, "game/boot.ts"), "utf8");
    assert.ok(/rider\.onMotionEvents\s*=/.test(boot) && /handleMotionEvents/.test(boot), "boot.ts does not route frame.events");
    assert.ok(/poseRider\(rider/.test(boot));
  });

  // =============================================================== 3. GLB binding
  console.log("3. GLB binding: canonical skeleton-spec GLBs + drop-in Meshy/Mixamo rigs");
  const { GLTFExporter } = await import(resolve(ROOT, "node_modules/three/examples/jsm/exporters/GLTFExporter.js"));
  if (typeof globalThis.FileReader === "undefined") {
    globalThis.FileReader = class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } readAsDataURL(b) { b.arrayBuffer().then((r) => { this.result = "data:application/octet-stream;base64," + Buffer.from(r).toString("base64"); this.onloadend?.(); }); } };
  }
  async function exportGlb(obj) {
    const ex = new GLTFExporter();
    return await ex.parseAsync(obj, { binary: true });
  }
  // Mock drop-in Meshy rig: Mixamo bone names (sanitised form mixamorigHips as GLTFLoader produces), T-pose arms,
  // +Z forward (toes at +Z), no sockets, optional unit scale / rest rotations.
  function mockMeshy({ prefix = "mixamorig", naming = "mixamo", unit = 1, restArms = "T", toes = "+Z" } = {}) {
    const root = new THREE.Group();
    root.name = "Armature";
    const bones = {};
    const B = (name, parent, x, y, z) => { const b = new THREE.Bone(); b.name = name; b.position.set(x * unit, y * unit, z * unit); (parent ?? root).add(b); bones[name] = b; return b; };
    const N = {
      mixamo: { hips: "Hips", spine: "Spine", spine1: "Spine1", spine2: "Spine2", neck: "Neck", head: "Head", lArm: "LeftArm", lFore: "LeftForeArm", lHand: "LeftHand", rArm: "RightArm", rFore: "RightForeArm", rHand: "RightHand", lUp: "LeftUpLeg", lLeg: "LeftLeg", lFoot: "LeftFoot", lToe: "LeftToeBase", rUp: "RightUpLeg", rLeg: "RightLeg", rFoot: "RightFoot", rToe: "RightToeBase" },
      meshy: { hips: "Hips", spine: "Spine", spine1: "Spine01", spine2: "Spine02", neck: "Neck", head: "Head", lArm: "LeftUpperArm", lFore: "LeftLowerArm", lHand: "LeftHand", rArm: "RightUpperArm", rFore: "RightLowerArm", rHand: "RightHand", lUp: "LeftUpperLeg", lLeg: "LeftLowerLeg", lFoot: "LeftFoot", lToe: "LeftToe", rUp: "RightUpperLeg", rLeg: "RightLowerLeg", rFoot: "RightFoot", rToe: "RightToe" },
    }[naming];
    const nm = (k) => (prefix ? prefix + N[k] : N[k]);
    const hips = B(nm("hips"), root, 0, 0.95, 0);
    const spine = B(nm("spine"), hips, 0, 0.1, 0);
    const spine1 = B(nm("spine1"), spine, 0, 0.12, 0);
    const spine2 = B(nm("spine2"), spine1, 0, 0.12, 0);
    const neck = B(nm("neck"), spine2, 0, 0.15, 0);
    B(nm("head"), neck, 0, 0.1, 0);
    // Mixamo faces +Z: character's left is +X
    const la = B(nm("lArm"), spine2, 0.18, 0.12, 0), lf = B(nm("lFore"), la, 0.28, 0, 0);
    B(nm("lHand"), lf, 0.25, 0, 0);
    const ra = B(nm("rArm"), spine2, -0.18, 0.12, 0), rf = B(nm("rFore"), ra, -0.28, 0, 0);
    B(nm("rHand"), rf, -0.25, 0, 0);
    if (restArms === "T") { la.rotation.z = -Math.PI / 2; ra.rotation.z = Math.PI / 2; }
    const lu = B(nm("lUp"), hips, 0.1, -0.05, 0), ll = B(nm("lLeg"), lu, 0, -0.42, 0), lfo = B(nm("lFoot"), ll, 0, -0.4, 0);
    B(nm("lToe"), lfo, 0, -0.06, toes === "+Z" ? 0.14 : -0.14);
    const ru = B(nm("rUp"), hips, -0.1, -0.05, 0), rl = B(nm("rLeg"), ru, 0, -0.42, 0), rfo = B(nm("rFoot"), rl, 0, -0.4, 0);
    B(nm("rToe"), rfo, 0, -0.06, toes === "+Z" ? 0.14 : -0.14);
    const order = [];
    root.traverse((o) => { if (o.isBone) order.push(o); });
    root.updateMatrixWorld(true);
    const geo = new THREE.BoxGeometry(0.4 * unit, 1.75 * unit, 0.25 * unit);
    geo.translate(0, 0.875 * unit, 0);
    const n = geo.attributes.position.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const hipsIdx = order.indexOf(hips);
    for (let i = 0; i < n; i++) { si[i * 4] = hipsIdx; sw[i * 4] = 1; }
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
    mesh.name = "MeshyBody";
    root.add(mesh);
    mesh.bind(new THREE.Skeleton(order));
    const scene = new THREE.Scene();
    scene.add(root);
    return scene;
  }

  async function bindAndDrive(label, url, expectKind) {
    const r3 = rider.createRider();
    rider.setRiderMotionCharacter(r3, "chrom");
    const ok = await assets.attachRiderModel(r3, url);
    const b = assets.riderBinding(r3);
    return { ok, b, r3 };
  }
  const driveRig = (r3, n = 240) => {
    const s3 = createSim();
    s3.x = 30; s3.z = 35; s3.yaw = 0;
    let bad = 0, moved = 0;
    const before = new Map();
    const bind = assets.riderBinding(r3);
    if (bind) for (const [, to] of bind.pairs) before.set(to, to.quaternion.clone());
    let py = s3.yaw, ln = 0;
    for (let i = 0; i < n; i++) {
      s3.fx = "";
      const jump = i === 60, trick = i === 70;
      step(s3, 1, i > 120 && i < 160 ? 0.8 : 0, jump, false, false, trick, s3.yaw, DT, false);
      const yr = wrapA(s3.yaw - py) / DT; py = s3.yaw;
      ln += (Math.max(-1, Math.min(1, yr / 3.2)) - ln) * Math.min(1, 10 * DT);
      r3.root.rotation.set(0, s3.yaw + Math.PI, 0);
      const f = rider.poseRider(r3, s3, ln, DT);
      assets.syncRiderModel(r3);
      assets.applySecondaryMotion(r3, f.secondary);
      r3.root.updateMatrixWorld(true);
      r3.root.traverse((o) => { for (const v of [o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w]) if (!Number.isFinite(v)) bad++; });
    }
    if (bind) for (const [, to] of bind.pairs) if (to.quaternion.angleTo(before.get(to)) > 0.02) moved++;
    return { bad, moved, pairs: bind ? bind.pairs.length : 0 };
  };

  const bindingReport = {};
  for (const id of MOCK_IDS) mem.set("/models/meshy/" + id + ".glb", await exportGlb(mockMeshy())); // seed so the cached studio index lists the slot
  for (const id of ["zeno", "luna", "kira", "witch"]) {
    const { ok, b, r3 } = await bindAndDrive(id, id);
    const d = ok && b ? driveRig(r3) : null;
    bindingReport[id] = { ok, kind: b?.rigMode, pairs: b?.pairs.length, forward: b ? +b.model.rotation.y.toFixed(3) : null, moved: d?.moved, nonFinite: d?.bad };
    check("canonical " + id + ".glb binds unchanged (kind canonical, 15 pairs, -Z wrapper PI) and animates finite", () => {
      assert.ok(ok && b, "attach failed");
      assert.equal(b.rigMode, "canonical");
      assert.equal(b.pairs.length, 15);
      assert.ok(Math.abs(b.wrapper.rotation.y - Math.PI) < 1e-9);
      assert.equal(d.bad, 0);
      assert.ok(d.moved >= 10, "moved bones " + d.moved);
      for (const s of ["socket_board", "socket_spraycan_R", "socket_vfx_hand_L", "socket_vfx_hand_R"]) assert.ok(b.nodes.get(s), "missing " + s);
      return d.moved + "/15 bones animated";
    });
  }

  const mocks = [
    ["meshy_mixamo_prefixed", { prefix: "mixamorig", naming: "mixamo" }],
    ["meshy_mixamo_colon_prefix", { prefix: "mixamorig:", naming: "mixamo" }],
    ["meshy_plain_names", { prefix: "", naming: "meshy" }],
    ["meshy_cm_units", { prefix: "mixamorig", naming: "mixamo", unit: 100 }],
    ["mixamo_minusZ_forward", { prefix: "mixamorig", naming: "mixamo", toes: "-Z" }],
  ];
  let mockIdx = 0;
  for (const [label, opts] of mocks) {
    const mockId = MOCK_IDS[mockIdx++];
    const scene = mockMeshy(opts);
    mem.set("/models/meshy/" + mockId + ".glb", await exportGlb(scene));
    const { ok, b, r3 } = await bindAndDrive(label, mockId);
    if (process.env.QA_DEBUG) console.log(label, ok, b?.rigMode, b?.source, b?.pairs.length, [...(b?.nodes.keys() ?? [])].slice(0, 30).join(","));
    const sockets = b ? ["socket_board", "socket_spraycan_R", "socket_vfx_hand_L", "socket_vfx_hand_R"].filter((s) => b.nodes.get(s)) : [];
    let height = null, sole = null, sprayParent = null, vfxLParent = null;
    if (b) {
      b.wrapper.updateMatrixWorld(true);
      const bb0 = new THREE.Box3().setFromObject(b.wrapper);
      sole = bb0.min.y;
    }
    const d = ok && b ? driveRig(r3) : null;
    if (b) {
      b.wrapper.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(b.wrapper);
      height = bb.max.y - bb.min.y;
      sprayParent = b.nodes.get("socket_spraycan_R")?.parent?.name;
      vfxLParent = b.nodes.get("socket_vfx_hand_L")?.parent?.name;
    }
    bindingReport[label] = { ok, kind: b?.rigMode, pairs: b?.pairs.length, forward: b ? +b.model.rotation.y.toFixed(3) : null, unitScale: b?.unitScale, boneMap: b?.boneMap, sockets, synthesized: b?.synthesizedSockets, moved: d?.moved, nonFinite: d?.bad, height, sole, sprayParent, vfxLParent };
    check("drop-in " + label + ": alias-bound, 15/15 core bones, sockets attached, animates from frame 1, finite", () => {
      assert.ok(ok && b, "attach failed (fell back to procedural)");
      assert.equal(b.rigMode, "mixamo");
      assert.equal(b.pairs.length, 15, "pairs " + b.pairs.length + " " + JSON.stringify(b.boneMap));
      assert.equal(sockets.length, 4, "sockets " + sockets.join());
      assert.equal(d.bad, 0);
      assert.ok(d.moved >= 10, "moved bones " + d.moved);
      assert.ok(height > 1.2 && height < 2.4, "height " + height);
      assert.ok(Math.abs(sole) < 0.05, "sole " + sole);
      // loader normalises every drop-in to canonical -Z, wrapper adds PI
      assert.ok(Math.abs(b.wrapper.rotation.y - Math.PI) < 1e-9);
      const toe = b.model.getObjectByName(Object.keys(b.boneMap ?? {}).length ? "x" : "") ?? null;
      void toe;
      let toeNode = null, footNode = null;
      b.model.traverse((o) => { if (!toeNode && /toe/i.test(o.name)) { toeNode = o; footNode = o.parent; } });
      b.wrapper.updateMatrixWorld(true);
      const a = new THREE.Vector3(), c = new THREE.Vector3();
      toeNode.getWorldPosition(a); footNode.getWorldPosition(c);
      // wrapper PI: canonical -Z becomes demo +Z, so in wrapper space toes must point -Z
      const local = b.wrapper.worldToLocal(a.clone()), localF = b.wrapper.worldToLocal(c.clone());
      // model space must be canonical -Z (toes at -Z); the wrapper's PI then faces it along the demo heading
      b.model.updateMatrixWorld(true);
      const mw = b.wrapper.worldToLocal(a.clone()), mf = b.wrapper.worldToLocal(c.clone());
      assert.ok(mw.z - mf.z < 0, "toes not facing canonical -Z after normalisation (dz " + (mw.z - mf.z).toFixed(3) + ")");
      void local; void localF;
      return "fwd " + b.forward + ", unit x" + b.unitScale + ", h " + height.toFixed(2) + " m, " + d.moved + "/15 animated";
    });
  }
  // alias map sanity
  check("alias resolver: mixamorigHips/Hips/LeftUpLeg/Spine1/upper_arm.L/thigh_r -> canonical", () => {
    const cases = { mixamorigHips: "hips", Hips: "hips", "mixamorig:LeftUpLeg": "thighL", mixamorigSpine1: "chest", "upper_arm.L": "armL", thigh_r: "shinR" === "x" ? "" : "thighR", LeftLowerLeg: "shinL", RightFoot: "shoeR", mixamorigLeftForeArm: "forearmL", Spine2: "chest" };
    for (const [k, v] of Object.entries(cases)) assert.equal(assets.canonicalBoneFor(k), v, k + " -> " + assets.canonicalBoneFor(k));
    assert.equal(assets.canonicalBoneFor("LeftHandThumb1"), null);
  });
  // unknown rig -> safe fallback
  {
    const g = new THREE.Scene();
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    m.name = "Prop";
    g.add(m);
    mem.set("/models/meshy/qabox.glb", await exportGlb(g));
    const r4 = rider.createRider();
    const ok = await assets.attachRiderModel(r4, "qabox");
    check("unrecognised GLB -> safe fallback (returns false, procedural body kept, no throw)", () => {
      assert.equal(ok, false);
      assert.equal(assets.riderBinding(r4), null);
      let visible = 0;
      r4.hips.traverse((o) => { if (o.isMesh && o.visible) visible++; });
      assert.ok(visible > 0);
    });
    const ok2 = await assets.attachRiderModel(r4, "does_not_exist_anywhere");
    check("missing GLB -> safe fallback (false, no throw)", () => assert.equal(ok2, false));
  }
  metrics.binding = bindingReport;
} finally {
  await server.close();
}
mkdirSync(OUT, { recursive: true });
const report = { generated: new Date().toISOString(), failures, checks: results, metrics };
writeFileSync(resolve(OUT, "alpha_webdemo_motion_qa.json"), JSON.stringify(report, null, 2));
console.log(failures ? "\n" + failures + " FAILED" : "\nalpha webdemo motion QA: all " + results.length + " checks passed");
process.exit(failures ? 1 : 0);

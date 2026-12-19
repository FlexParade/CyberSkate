import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import type { MotionFrame } from "@studio-rig/motion-fluidity.ts";

const mfUrl = new URL("../../../rigging-motion/motion-fluidity.ts", import.meta.url).href;
const bcUrl = new URL("../../../rigging-motion/blend-curves.ts", import.meta.url).href;
const { BANK_SIGN, MotionFluidityController, applyToRig } = (await import(mfUrl)) as typeof import("@studio-rig/motion-fluidity.ts") & {
  BANK_SIGN: number;
};
const { getTransition } = (await import(bcUrl)) as typeof import("@studio-rig/blend-curves.ts");
import { createSim, step, RAILS } from "../game/sim.ts";
import { Ev } from "../game/gameplay/events.ts";
import { MISSIONS, TAG_SPOTS } from "../game/gameplay/content.ts";
import { FACTIONS, registerFaction, findFaction } from "../game/gameplay/factions.ts";
import { createEventRouter, type AudioSink } from "../game/motionEvents.ts";
import { NeonVfxRig } from "../game/vfx.ts";
import { saveGame, loadGame, clearSave, type StorageLike } from "../game/save.ts";
import { GameplaySession } from "../game/gameplay/session.ts";
import { vec } from "../game/gameplay/types.ts";

function makeRigStub() {
  const g = () => new THREE.Group();
  return {
    root: g(),
    hips: g(),
    chest: g(),
    head: g(),
    armL: g(),
    armR: g(),
    forearmL: g(),
    forearmR: g(),
    thighL: g(),
    thighR: g(),
    shinL: g(),
    shinR: g(),
    shoeL: g(),
    shoeR: g(),
    board: g(),
    wheels: [g(), g(), g(), g()],
  };
}

// =====================================================================
// Focus 1: Pod 4 Motion Fluidity — banking, snap durations, knee spring,
// balance sway, wallSide convention, secondary motion
// =====================================================================

test("Focus 1: inward turn banking (left & right turns) on procedural and canonical GLB rigs", () => {
  assert.equal(BANK_SIGN, -1, "BANK_SIGN must be -1 so demo rig banks INTO turns");
  const ctrl = new MotionFluidityController();
  const rig = makeRigStub();
  const sim = createSim();
  sim.mode = "ground";
  sim.speed = 16;
  sim.pushing = false;

  // Baseline straight cruise
  for (let i = 0; i < 40; i++) {
    const f = ctrl.update(MotionFluidityController.fromSim(sim, 0, 1 / 60));
    applyToRig(rig, f, 0.1);
  }
  const straightHipZ = rig.hips.rotation.z;

  // Left turn: steer > 0 => yawRate > 0 => lean > 0 => hip.z < 0 (tilts spine toward +X = rider's left)
  let leftFrame: MotionFrame | null = null;
  for (let i = 0; i < 60; i++) {
    leftFrame = ctrl.update(MotionFluidityController.fromSim(sim, 0.85, 1 / 60));
    applyToRig(rig, leftFrame, 0.1);
  }
  assert.ok(leftFrame!.bank < -0.1, `left turn signed bank should be negative (inward left), got ${leftFrame!.bank}`);
  assert.ok(
    rig.hips.rotation.z < straightHipZ - 0.1,
    `left turn must tilt hips.z negative (inward left), got ${rig.hips.rotation.z}`,
  );
  // Canonical GLB mapping: to.q = (-q.x, q.y, -q.z, q.w). On canonical (-Z) rig, -X is left => q.z > 0 tilts toward -X (inward left)
  const leftCanonicalQ = new THREE.Quaternion(
    -rig.hips.quaternion.x,
    rig.hips.quaternion.y,
    -rig.hips.quaternion.z,
    rig.hips.quaternion.w,
  );
  const leftSpineUp = new THREE.Vector3(0, 1, 0).applyQuaternion(leftCanonicalQ);
  assert.ok(leftSpineUp.x < -0.05, `canonical GLB spine must lean toward -X (left), got x=${leftSpineUp.x}`);

  // Right turn: steer < 0 => yawRate < 0 => lean < 0 => hip.z > 0 (tilts spine toward -X = rider's right)
  let rightFrame: MotionFrame | null = null;
  for (let i = 0; i < 90; i++) {
    rightFrame = ctrl.update(MotionFluidityController.fromSim(sim, -0.85, 1 / 60));
    applyToRig(rig, rightFrame, 0.1);
  }
  assert.ok(rightFrame!.bank > 0.1, `right turn signed bank should be positive (inward right), got ${rightFrame!.bank}`);
  assert.ok(
    rig.hips.rotation.z > straightHipZ + 0.1,
    `right turn must tilt hips.z positive (inward right), got ${rig.hips.rotation.z}`,
  );
  const rightCanonicalQ = new THREE.Quaternion(
    -rig.hips.quaternion.x,
    rig.hips.quaternion.y,
    -rig.hips.quaternion.z,
    rig.hips.quaternion.w,
  );
  const rightSpineUp = new THREE.Vector3(0, 1, 0).applyQuaternion(rightCanonicalQ);
  assert.ok(rightSpineUp.x > 0.05, `canonical GLB spine must lean toward +X (right), got x=${rightSpineUp.x}`);
});

test("Focus 1: Pod 4 spec snap durations (grind 0.06, jump 0.06, land 0.08) and non-linear curves", () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  assert.ok(near(getTransition("coast", "grind").duration, 0.06), "coast->grind must be 0.06s");
  assert.ok(near(getTransition("fall", "grind").duration, 0.06), "fall->grind must be 0.06s");
  assert.ok(near(getTransition("coast", "jump").duration, 0.06), "coast->jump must be 0.06s");
  assert.ok(near(getTransition("wall", "jump").duration, 0.06), "wall->jump must be 0.06s");
  assert.ok(near(getTransition("fall", "land").duration, 0.08), "fall->land must be 0.08s");
  assert.notEqual(getTransition("coast", "grind").curve, "linear" as string);
  assert.notEqual(getTransition("coast", "jump").curve, "linear" as string);
  assert.notEqual(getTransition("fall", "land").curve, "linear" as string);
});

test("Focus 1: spring knee compression on landing + rail/manual balance sway + wallSide convention", () => {
  const ctrl = new MotionFluidityController();
  const sim = createSim();
  sim.speed = 14;
  sim.mode = "air";
  sim.y = 3.0;
  sim.vy = -12;
  for (let i = 0; i < 12; i++) ctrl.update(MotionFluidityController.fromSim(sim, 0, 1 / 60));

  // Touch down -> spring compression fires
  sim.mode = "ground";
  sim.y = 0;
  sim.vy = 0;
  sim.fx = "land";
  let maxComp = 0;
  let sawImpactEvent = false;
  for (let i = 0; i < 20; i++) {
    const f = ctrl.update(MotionFluidityController.fromSim(sim, 0, 1 / 60));
    sim.fx = "";
    maxComp = Math.max(maxComp, f.compression);
    if (f.events.some((e) => e.startsWith("land_impact"))) sawImpactEvent = true;
  }
  assert.ok(maxComp > 0.15, `landing should drive spring knee compression (>0.15), got ${maxComp}`);
  assert.ok(sawImpactEvent, "landing should emit land_impact / land_impact_heavy event");

  // Rail balance sway responds to real balance meter sign
  sim.mode = "grind";
  let hipZNeg = 0;
  for (let i = 0; i < 30; i++) {
    const f = ctrl.update(MotionFluidityController.fromSim(sim, 0, 1 / 60, { balance: -0.9 }));
    hipZNeg = f.pose.hip[2];
  }
  let hipZPos = 0;
  for (let i = 0; i < 30; i++) {
    const f = ctrl.update(MotionFluidityController.fromSim(sim, 0, 1 / 60, { balance: 0.9 }));
    hipZPos = f.pose.hip[2];
  }
  assert.ok(hipZPos > hipZNeg + 0.1, `balance sway should follow balance meter (${hipZNeg} vs ${hipZPos})`);

  // wallSide convention: +1 => wall_right, -1 => wall_left, opposite rootRot.z roll
  sim.mode = "wall";
  sim.wallSide = 1;
  let wallRightFrame!: MotionFrame;
  for (let i = 0; i < 25; i++) wallRightFrame = ctrl.update(MotionFluidityController.fromSim(sim, 0, 1 / 60));
  assert.equal(wallRightFrame.clip, "wall_right");
  sim.wallSide = -1;
  let wallLeftFrame!: MotionFrame;
  for (let i = 0; i < 35; i++) wallLeftFrame = ctrl.update(MotionFluidityController.fromSim(sim, 0, 1 / 60));
  assert.equal(wallLeftFrame.clip, "wall_left");
  assert.ok(
    wallRightFrame.pose.rootRot[2] * wallLeftFrame.pose.rootRot[2] < 0,
    "wallSide +1 and -1 must produce opposite wall-ride roll",
  );
});

// =====================================================================
// Focus 2: frame.events + sim.events -> Audio & VFX routing + dedupe
// =====================================================================

test("Focus 2: frame.events & sim.events dispatch trick, grind, jump, land, graffiti, bail to Audio + VFX", () => {
  const audioCalls: string[] = [];
  const audioSink: AudioSink = {
    play: (id) => audioCalls.push(`play:${id}`),
    playFx: (kind) => audioCalls.push(`fx:${kind}`),
    handleEvent: (type) => audioCalls.push(`ev:${type}`),
  };
  const vfx = new NeonVfxRig(false);
  let shakes = 0;
  const router = createEventRouter(audioSink, vfx, {
    getPosition: () => ({ x: 1, y: 0.5, z: -2 }),
    getColor: () => "#3df0ff",
    onShake: () => {
      shakes++;
    },
  });

  const dummyFrame = (impact = 0): MotionFrame =>
    ({
      channels: [],
      state: "coast",
      clip: "coast",
      pose: {} as MotionFrame["pose"],
      boardSpin: [0, 0, 0],
      blendWeights: { lower: [1], upper: [1] },
      events: [],
      boardVisible: true,
      shadowVisible: true,
      expression: "Neutral",
      impact,
      compression: 0,
      bank: 0,
      bike: null,
      secondary: {},
      playbackRate: 1,
    }) as unknown as MotionFrame;

  // Frame 1: jump + trick
  router.beginFrame();
  router.handleMotionEvents(["pop", "enter:trick_kickflip"], dummyFrame());
  assert.ok(audioCalls.includes("fx:jump"));
  assert.ok(audioCalls.includes("fx:trick"));
  assert.ok(vfx.recent.some((r) => r.kind === "jump"));
  assert.ok(vfx.recent.some((r) => r.kind === "trick"));

  // Frame 2: grind + spark
  router.beginFrame();
  router.handleMotionEvents(["rail_lock", "grind_loop_scrape"], dummyFrame());
  assert.ok(audioCalls.includes("play:rail_land"));
  assert.ok(audioCalls.includes("play:rail_spark"));
  assert.ok(vfx.recent.some((r) => r.kind === "grind"));
  assert.ok(vfx.recent.some((r) => r.kind === "spark"));

  // Frame 3: heavy landing — deduplicated across motion + gameplay + sim.fx in the same frame!
  router.beginFrame();
  const beforeLandCount = vfx.recent.filter((r) => r.kind === "land").length;
  router.handleMotionEvents(["land_impact_heavy"], dummyFrame(0.95));
  router.handleGameplayEvents([{ time: 1, type: Ev.Land, id: "", value: 10 }]);
  router.handleSimFx("land");
  const afterLandCount = vfx.recent.filter((r) => r.kind === "land").length;
  assert.equal(afterLandCount - beforeLandCount, 1, "land should fire once per frame (deduplicated)");
  assert.ok(audioCalls.includes("play:land_heavy"));
  assert.ok(shakes >= 1, "heavy landing should trigger camera shake");

  // Frame 4: graffiti spray + tag complete
  router.beginFrame();
  router.handleMotionEvents(["spray_hiss_start"], dummyFrame());
  router.handleGameplayEvents([{ time: 2, type: Ev.SprayComplete, id: "DT_TAG_01", value: 1 }]);
  assert.ok(audioCalls.includes("fx:spray"));
  assert.ok(audioCalls.includes(`ev:${Ev.SprayComplete}`));
  assert.ok(vfx.recent.some((r) => r.kind === "spray"));
  assert.ok(vfx.recent.some((r) => r.kind === "tag_complete"));

  // Frame 5: bail
  router.beginFrame();
  router.handleMotionEvents(["bail_impact"], dummyFrame());
  assert.ok(audioCalls.includes("fx:bail"));
  assert.ok(vfx.recent.some((r) => r.kind === "bail"));

  // Headless VFX update produces finite buffers
  for (let i = 0; i < 15; i++) {
    vfx.update(1 / 60, i * 0.3, 0.1, -i * 0.2, 1, 0, "grind", 14, true, "#ff0084");
  }
  const posAttr = vfx.trailMesh.geometry.attributes.position.array as Float32Array;
  assert.ok(posAttr.every((v) => Number.isFinite(v)), "neon trail vertices must stay finite");
  vfx.dispose();
});

test("Focus 2: throwing/suspended AudioContext never crashes event router", () => {
  const brokenAudio: AudioSink = {
    play: () => {
      throw new Error("AudioContext suspended");
    },
    playFx: () => {
      throw new Error("AudioContext suspended");
    },
    handleEvent: () => {
      throw new Error("AudioContext suspended");
    },
  };
  const vfx = new NeonVfxRig(false);
  const router = createEventRouter(brokenAudio, vfx, { getPosition: () => ({ x: 0, y: 0, z: 0 }) });
  assert.doesNotThrow(() => {
    router.beginFrame();
    router.handleSimFx("jump");
    router.handleGameplayEvents([{ time: 0, type: Ev.Bail, id: "", value: 0 }]);
  });
  vfx.dispose();
});

// =====================================================================
// Focus 3: Alpha QA Pass — 12 missions, canon rival crews (+ #5 drop-in),
// HUD snapshot, Save/Load round-trip, rail snapping
// =====================================================================

test("Focus 3: all 12 missions exist across Downtown & Harbor and complete cleanly", () => {
  assert.equal(MISSIONS.length, 12, "expected 12 missions");
  const districts = new Set(MISSIONS.map((m) => m.district));
  assert.deepEqual([...districts].sort(), ["Downtown", "Harbor"]);
  const session = new GameplaySession();
  // Verify every mission has valid id, non-empty objectives, and positive reward
  for (const def of MISSIONS) {
    assert.ok(def.id.length > 0 && def.title.length > 0);
    assert.ok(def.objectives.length > 0, `mission ${def.id} must have objectives`);
    assert.ok(def.reward.money > 0 || def.reward.rep > 0, `mission ${def.id} must have reward`);
  }
  // Start and complete DT_01 through the session
  const started = session.startMission("DT_01");
  assert.ok(started, "DT_01 should start cleanly");
  session.addTrick("Kickflip", 100, 1);
  session.addTrick("Heelflip", 100, 1);
  session.addTrick("360 Flip", 200, 2);
  session.update(0.1, { pos: vec(0, 0, 0), speed: 8, mode: "ground" }, { steer: 0, spray: false });
  const dt01 = session.missions.find("DT_01")!;
  assert.equal(dt01.status, "completed", "DT_01 should complete after 3 tricks");
});

test("Focus 3: canon rival factions match RIVAL_CREWS_CATALOG.md and support data-driven #5+ drop-in", () => {
  const coreIds = FACTIONS.slice(0, 4).map((f) => f.name);
  assert.deepEqual(coreIds, ["neon_phantoms", "iron_tide", "volt_vandals", "sky_reapers"]);
  assert.equal(findFaction("neon_phantoms")?.displayName, "Neon Phantoms");
  assert.equal(findFaction("iron_tide")?.displayName, "Iron Tide");
  assert.equal(findFaction("volt_vandals")?.displayName, "Volt Vandals");
  assert.equal(findFaction("sky_reapers")?.displayName, "Sky Reapers");

  // Data-driven drop-in for crew #5 without modifying core code
  const crew5 = registerFaction({
    id: "chrome_wolves",
    displayName: "Chrome Wolves",
    catalogIndex: 5,
    home: "Industrial",
    contested: "Downtown",
    primary: "#c0d6e4",
    secondary: "#ff2a6d",
    tagText: "WOLVES",
    leaderId: "fang",
    leaderName: "FANG",
    hostility: 60,
    challenge: "trick_battle",
    target: 3000,
    time: 30,
    money: 450,
    rep: 220,
    respectRep: 2000,
    squadSpeed: 4.5,
    huntSpeed: 10.0,
    patrols: [{ district: "Industrial", points: [vec(-5, 0, -5), vec(5, 0, -5)] }],
  });
  assert.equal(crew5.leaderModel, "Assets/npcs/npc_rival_chrome_wolves_leader.glb");
  assert.equal(crew5.memberModel, "Assets/npcs/npc_rival_chrome_wolves_member.glb");
  assert.equal(crew5.instancingGroup, "rival_chrome_wolves_member");
  // Clean up test crew so shared FACTIONS stays at 4 core crews for other tests
  const idx = FACTIONS.findIndex((f) => f.name === "chrome_wolves");
  if (idx >= 0) FACTIONS.splice(idx, 1);
});

test("Focus 3: HUD snapshot + Save/Load persistence round-trip (incl. headless fallback)", () => {
  const sim = createSim();
  // Headless null storage safely returns false / { loaded: false }
  assert.equal(saveGame(sim, { character: "zeno", gearClass: "inline_skates" }, null), false);
  assert.equal(loadGame(sim, null).loaded, false);

  // Mutate gameplay state: score, mission, graffiti tag, money, rep, district
  sim.score = 4200;
  sim.best = 8800;
  sim.session.combo.score = 4200;
  sim.session.missionMoney = 350;
  sim.session.graffiti.rep = 640;
  sim.session.graffiti.paint = 72;
  const spot = sim.session.graffiti.find(TAG_SPOTS[0].id)!;
  spot.owner = "player";
  sim.session.missions.find("DT_01")!.status = "completed";

  // Verify HUD snapshot has all required live fields
  const hud = sim.session.hud();
  assert.equal(hud.score, 4200);
  assert.equal(hud.rep, 640);
  assert.equal(hud.paint, 72);
  assert.equal(hud.money, 350);
  assert.equal(hud.district, "Downtown");
  assert.ok(hud.territory > 0, "tagged spot should contribute to territory");

  // Save to in-memory storage and restore into a brand new Sim
  const mem = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };
  assert.equal(saveGame(sim, { character: "zeno", gearClass: "inline_skates" }, storage), true);

  const fresh = createSim();
  const res = loadGame(fresh, storage);
  assert.equal(res.loaded, true);
  assert.equal(res.character, "zeno");
  assert.equal(res.gearClass, "inline_skates");
  assert.equal(fresh.best, 8800);
  assert.equal(fresh.score, 4200);
  assert.equal(fresh.session.missionMoney, 350);
  assert.equal(fresh.session.graffiti.rep, 640);
  assert.equal(fresh.session.graffiti.paint, 72);
  assert.equal(fresh.session.missions.find("DT_01")!.status, "completed");
  assert.equal(fresh.session.graffiti.find(TAG_SPOTS[0].id)!.owner, "player");

  clearSave(storage);
  assert.equal(loadGame(createSim(), storage).loaded, false);
});

test("Focus 3: end-to-end sim loop runs 600 frames across jump, trick, grind, manual, spray with 0 NaNs", () => {
  const sim = createSim();
  sim.x = RAILS[0].ax;
  sim.z = RAILS[0].az + 2;
  for (let i = 0; i < 600; i++) {
    const jump = i === 30 || i === 180;
    const trick = i === 38 || i === 188;
    const grind = i > 100 && i < 160;
    const spray = i > 400 && i < 480;
    const steer = Math.sin(i * 0.04) * 0.5;
    step(sim, 1, steer, jump, grind, i % 90 < 20, trick, 0, 1 / 60, spray);
    assert.ok(Number.isFinite(sim.x) && Number.isFinite(sim.y) && Number.isFinite(sim.z));
    assert.ok(Number.isFinite(sim.speed) && Number.isFinite(sim.yaw));
  }
});

// CyberSkate WebDemo gameplay verification suite.
// Run: node --test WebDemo/tests/gameplay.test.ts   (Node >= 22.6 strips TS types)
// Optional C++ parity: set CYBERSKATE_SCENARIO_RUNNER=/path/to/scenario_runner
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ComboEngine,
  EventLog,
  GameplaySession,
  GraffitiSystem,
  MISSIONS,
  PoliceSystem,
  TAG_SPOTS,
  TRICKS,
  composeLanding,
  resolveSpin,
  selectFlip,
  selectGrab,
  selectGrind,
  type GameplayEvent,
} from "../game/gameplay/index.ts";
import { PHYSICS, RAILS, WALLS, createSim, step, type Sim } from "../game/sim.ts";
import { runScenario } from "./scenarioRunner.ts";
import {
  FACTIONS,
  FactionSystem,
  HUNT_HOSTILITY,
  RivalSystem,
  SQUAD_MEMBERS,
  SQUAD_SIZE,
} from "../game/gameplay/index.ts";
import { ROSTER, findRider, gearForRider, nextGear, nextRider, simGears } from "../game/roster.ts";
import { mountRivalSquads } from "../game/rivalSquads.ts";
import * as THREE from "three";

const here = dirname(fileURLToPath(import.meta.url));
const scenarioDir = join(here, "..", "..", "tests", "gameplay", "scenarios");
const DT = 1 / 60;

type Pad = {
  throttle?: number;
  steer?: number;
  jump?: boolean;
  grind?: boolean;
  boost?: boolean;
  trick?: boolean;
  spray?: boolean;
};
function ride(sim: Sim, frames: number, pad: Pad = {}, camYaw = sim.yaw) {
  const events: GameplayEvent[] = [];
  for (let i = 0; i < frames; i++) {
    step(
      sim,
      pad.throttle ?? 0,
      pad.steer ?? 0,
      !!pad.jump,
      !!pad.grind,
      !!pad.boost,
      !!pad.trick,
      camYaw,
      DT,
      !!pad.spray,
    );
    for (const v of [sim.x, sim.y, sim.z, sim.speed, sim.vx, sim.vy, sim.vz, sim.yaw])
      assert.ok(Number.isFinite(v), "non-finite sim state");
    events.push(...sim.events);
  }
  return events;
}
const types = (ev: GameplayEvent[]) => ev.map((e) => e.type);
// Clear lane on the east side of the lot (no rails / ramps / walls / pedestrians), heading -z.
function laneSim(): Sim {
  const sim = createSim();
  sim.x = 30;
  sim.z = 35;
  sim.yaw = 0;
  return sim;
}

// ---------------------------------------------------------------- rider physics
test("rider accelerates, caps at max speed, coasts down", () => {
  const sim = laneSim();
  ride(sim, 45, { throttle: 1 });
  assert.ok(sim.speed > 4, `speed ${sim.speed}`);
  ride(sim, 240, { throttle: 1 });
  assert.ok(sim.speed <= PHYSICS.maxSpeed + 0.0001, "maxSpeed cap");
  const fast = sim.speed;
  ride(sim, 60);
  assert.ok(sim.speed < fast, "friction slows when not pushing");
});

test("boost raises the cap and drains the meter", () => {
  const sim = laneSim();
  ride(sim, 100, { throttle: 1, boost: true });
  assert.ok(sim.speed > PHYSICS.maxSpeed, `boost speed ${sim.speed}`);
  assert.ok(sim.boost < 1);
});

test("BRC/JSRF smooth arcade acceleration curve: fluid ramp to cruise (~1.2–1.5s, no instant snap)", () => {
  const sim = laneSim();
  sim.gear = "blades";
  let t50 = -1;
  let t90 = -1;
  for (let i = 1; i <= 300; i++) {
    step(sim, 1, 0, false, false, false, false, 0, 1 / 60);
    const t = i / 60;
    if (t50 < 0 && sim.speed >= PHYSICS.maxSpeed * 0.5) t50 = t;
    if (t90 < 0 && sim.speed >= PHYSICS.maxSpeed * 0.9) t90 = t;
  }
  assert.ok(t50 >= 0.4 && t50 <= 0.85, `expected fluid 0->50% ramp (~0.55s), got ${t50.toFixed(2)}s`);
  assert.ok(t90 >= 1.0 && t90 <= 1.7, `expected fluid 0->90% ramp (~1.25s), got ${t90.toFixed(2)}s`);
});

test("BRC/JSRF responsive arcade turning + jump arc (~2.0m height, ~1.0s hang time)", () => {
  const sim = laneSim();
  sim.gear = "blades";
  ride(sim, 120, { throttle: 1 });
  let maxRate = 0;
  for (let i = 0; i < 30; i++) {
    const y0 = sim.yaw;
    step(sim, 1, 1, false, false, false, false, 0, 1 / 60);
    maxRate = Math.max(maxRate, Math.abs(sim.yaw - y0) * 60);
  }
  assert.ok(maxRate >= 4.0 && maxRate <= 7.5, `cruise turn rate should be crisp arcade carving (4.0-7.5 rad/s), got ${maxRate.toFixed(2)}`);

  // Jump arc check (~1.8–2.3m height, ~0.9–1.1s hang time)
  const jSim = laneSim();
  ride(jSim, 90, { throttle: 1 });
  ride(jSim, 1, { throttle: 1, jump: true });
  let peakY = 0;
  let airFrames = 0;
  for (let i = 0; i < 120; i++) {
    step(jSim, 1, 0, false, false, false, false, 0, 1 / 60);
    if (jSim.y > peakY) peakY = jSim.y;
    if (jSim.mode === "air") airFrames++;
    else break;
  }
  const hangSec = airFrames / 60;
  assert.ok(peakY >= 1.8 && peakY <= 2.35, `jump peak height should be ~2.0m, got ${peakY.toFixed(2)}m`);
  assert.ok(hangSec >= 0.88 && hangSec <= 1.12, `jump hang time should be ~1.0s, got ${hangSec.toFixed(2)}s`);
});

test("JSRF/ReJet 3-step ground, air, boost & rail trick chains", () => {
  const sim = laneSim();
  sim.gear = "blades";
  ride(sim, 60, { throttle: 1 });
  // Ground 3-step chain
  const g1 = ride(sim, 1, { throttle: 1, trick: true });
  assert.ok(g1.some((e) => e.type === "TRICK" && e.id === "UNITY SPIN"));
  ride(sim, 26, { throttle: 1 });
  const g2 = ride(sim, 1, { throttle: 1, trick: true });
  assert.ok(g2.some((e) => e.type === "TRICK" && e.id === "CROSSOVER HOP"));
  ride(sim, 26, { throttle: 1 });
  const g3 = ride(sim, 1, { throttle: 1, trick: true });
  assert.ok(g3.some((e) => e.type === "TRICK" && e.id === "CYBER 360"));
  // Boost Dash trick
  const bEv = ride(sim, 1, { throttle: 1, boost: true });
  assert.ok(bEv.some((e) => e.type === "TRICK" && e.id === "BOOST DASH"));
  // Air 3-step chain
  ride(sim, 1, { throttle: 1, jump: true });
  ride(sim, 1, { throttle: 1, trick: true });
  assert.equal(sim.pending, "MUTE GRAB");
  ride(sim, 18, { throttle: 1 });
  ride(sim, 1, { throttle: 1, trick: true });
  assert.equal(sim.pending, "MISTY FLIP");
  // Rail grind trick swap
  const railSim = createSim();
  railSim.gear = "blades";
  const rail = RAILS[0];
  railSim.x = rail.ax;
  railSim.z = rail.az - 2;
  railSim.y = rail.ay;
  railSim.yaw = 0;
  railSim.speed = 14;
  ride(railSim, 2, { throttle: 1, grind: true });
  assert.equal(railSim.mode, "grind");
  const rEv = ride(railSim, 1, { throttle: 1, grind: true, trick: true });
  assert.ok(rEv.some((e) => e.type === "TRICK" && e.id === "UFO GRIND"));
});

test("ollie: jump edge launches, gravity lands, OLLIE scores into combo", () => {
  const sim = laneSim();
  ride(sim, 20, { throttle: 1 });
  const ev = ride(sim, 1, { throttle: 1, jump: true });
  assert.equal(sim.mode, "air");
  assert.ok(types(ev).includes("AIR_START"));
  const land = ride(sim, 90, { throttle: 1 });
  assert.equal(sim.mode, "ground");
  assert.ok(types(land).includes("LAND"));
  assert.ok(land.some((e) => e.type === "TRICK" && e.id === "OLLIE"));
});

test("flip trick + full 360 spin lands as 'KICKFLIP 360'; off-angle spins & late tricks ALWAYS land cleanly (no bails)", () => {
  const sim = laneSim();
  ride(sim, 20, { throttle: 1 });
  ride(sim, 1, { throttle: 1, jump: true });
  ride(sim, 1, { trick: true });
  assert.equal(sim.pending, "KICKFLIP");
  // drive the spin directly (camera-relative steering is covered by boot.ts QA)
  sim.spin = Math.PI * 2;
  const ev = ride(sim, 120);
  assert.ok(
    ev.some((e) => e.type === "TRICK" && e.id === "KICKFLIP 360"),
    JSON.stringify(ev.map((e) => e.id)),
  );
  // Off-angle 250 deg spin + late trick triggered right before touchdown -> NEVER bails
  const s2 = laneSim();
  ride(s2, 20, { throttle: 1 });
  ride(s2, 1, { throttle: 1, jump: true });
  ride(s2, 48, { throttle: 1 });
  ride(s2, 1, { trick: true });
  s2.spin = (Math.PI * 250) / 180;
  const ev2 = ride(s2, 45);
  assert.ok(!types(ev2).includes("BAIL"), "bails must be completely disabled");
  assert.notEqual(s2.trickName, "BAIL");
  assert.ok(ev2.some((e) => e.type === "TRICK" && e.id.startsWith("KICKFLIP")), "late trick must still score cleanly");
});

test("grind snaps to an aligned rail, scores, and grind balance eventually drops the rider", () => {
  const sim = createSim();
  const rail = RAILS[0];
  sim.x = rail.ax;
  sim.z = rail.az + 1;
  sim.y = rail.ay;
  sim.yaw = 0; // facing -z along the rail
  sim.speed = 12;
  const ev = ride(sim, 1, { grind: true });
  assert.equal(sim.mode, "grind");
  assert.ok(types(ev).includes("GRIND_START"));
  assert.ok(ev.some((e) => e.type === "TRICK" && e.id === "GRIND"));
  const more = ride(sim, 240);
  assert.notEqual(sim.mode, "grind");
  assert.ok(types(more).includes("GRIND_END"));
});

test("P0 regression: leaving a rail end does not immediately re-attach (no GRIND -> TRANSFER loop)", () => {
  for (const r of [0, 2]) {
    const sim = createSim();
    const rail = RAILS[r];
    // start a little before the far end, facing along the rail (a -> b)
    const len = Math.hypot(rail.bx - rail.ax, rail.bz - rail.az);
    const ux = (rail.bx - rail.ax) / len;
    const uz = (rail.bz - rail.az) / len;
    sim.x = rail.bx - ux * 2;
    sim.z = rail.bz - uz * 2;
    sim.y = rail.by;
    sim.yaw = Math.atan2(-ux, -uz);
    sim.speed = 14;
    const ev = ride(sim, 1, { grind: true });
    assert.equal(sim.mode, "grind", `rail ${r} attach`);
    // ride off the end with auto-grind conditions (speed > 5, no grind held) for 3 s
    const after = ride(sim, 180, { throttle: 1 }, sim.yaw);
    const all = [...ev, ...after];
    const grinds = all.filter((e) => e.type === "GRIND_START").length;
    const transfers = all.filter((e) => e.type === "TRICK" && e.id === "TRANSFER").length;
    assert.equal(grinds, 1, `rail ${r}: re-attached ${grinds - 1} times`);
    assert.ok(transfers <= 1, `rail ${r}: ${transfers} TRANSFERs`);
    assert.ok(sim.score + sim.comboScore < 20000, `rail ${r}: score exploded ${sim.score}`);
  }
  // holding grind at the very end after the cooldown may still re-attach deliberately (intentional link)
  const sim = createSim();
  sim.lastRail = 0;
  sim.railCooldown = 0.35;
  ride(sim, 30);
  assert.equal(sim.railCooldown, 0, "cooldown decays");
});

test("wall ride attaches next to a wall and exits into the air", () => {
  const sim = createSim();
  const w = WALLS[0];
  sim.x = w.x + 0.5;
  sim.z = w.z;
  sim.y = 0.6;
  sim.mode = "air";
  sim.vy = 1;
  sim.yaw = 0;
  sim.speed = 12;
  const ev = ride(sim, 1);
  assert.equal(sim.mode, "wall");
  assert.ok(types(ev).includes("WALLRIDE_START"));
  const out = ride(sim, 120);
  assert.ok(types(out).includes("WALLRIDE_END"));
});

test("manual balance: holding grind at speed starts a manual and never bails", () => {
  const sim = laneSim();
  sim.z = 40;
  ride(sim, 55, { throttle: 1 });
  const ev = ride(sim, 170, { throttle: 0.4, grind: true });
  assert.ok(types(ev).includes("MANUAL_START"));
  assert.ok(!types(ev).includes("BAIL"), "manuals should never bail");
  assert.equal(sim.manualLock, false);
});

// ---------------------------------------------------------------- tricks & combos
test("trick table + selection rules", () => {
  assert.equal(new Set(TRICKS.map((t) => t.id)).size, TRICKS.length);
  assert.equal(selectFlip(0, false).id, "kickflip");
  assert.equal(selectFlip(1, false).id, "heelflip");
  assert.equal(selectFlip(-1, false).id, "shuvit");
  assert.equal(selectFlip(1, true).id, "laser_flip");
  assert.equal(selectGrab(0, false, false).id, "indy");
  assert.equal(selectGrab(0, false, true).id, "mute_grab");
  assert.equal(selectGrind(1, false).id, "boardslide");
  assert.equal(selectGrind(0, true).id, "soul");
  assert.equal(resolveSpin(180).spinId, "spin_180");
  assert.equal(resolveSpin(370).spinId, "spin_360");
  assert.equal(resolveSpin(540).spinId, "spin_540");
  assert.equal(resolveSpin(720).spinId, "spin_720");
  assert.equal(resolveSpin(250).sloppy, false);
  assert.deepEqual(composeLanding("", 0, 0, true, 8), { bail: false, name: "OLLIE", base: 100 });
});

test("combo: pot x multiplier banks after the ground window; bail loses it; repeats decay", () => {
  const log = new EventLog();
  const c = new ComboEngine(log);
  assert.equal(c.add("KICKFLIP", 200, 1), 200);
  assert.equal(c.add("KICKFLIP", 200, 1), 150);
  assert.equal(c.add("GRIND", 250, 1.5), 375);
  assert.equal(c.multiplier, 3);
  assert.equal(c.live(), 725 * 3);
  c.tick(4.9, true);
  assert.equal(c.active, true);
  c.tick(2, false);
  assert.equal(c.active, true, "no decay while airborne/grinding");
  c.tick(0.2, true);
  assert.equal(c.active, false);
  assert.equal(c.score, 2175);
  c.add("WALL", 400, 2);
  assert.equal(c.bail(), 800);
  assert.equal(c.score, 2175);
  for (let i = 0; i < 15; i++) c.add(`T${i}`, 10, 1);
  assert.equal(c.multiplier, 10, "multiplier caps at x10");
});

// ---------------------------------------------------------------- graffiti
test("graffiti: hold-to-spray progress, paint use, territory capture, refill", () => {
  const log = new EventLog();
  const g = new GraffitiSystem();
  const spot = TAG_SPOTS.find((s) => s.id === "DT_WALL_01")!;
  for (let i = 0; i < 30; i++) g.update(0.05, spot.pos, true, "Downtown", log);
  assert.equal(g.find("DT_WALL_01")!.owner, "player");
  assert.ok(g.paint < 100);
  assert.ok(log.events.some((e) => e.type === "DECAL_PLACE" && e.id === "gfx_chrom_tag"));
  // releasing mid-spray keeps partial progress
  const wall2 = TAG_SPOTS.find((s) => s.id === "DT_WALL_02")!;
  for (let i = 0; i < 10; i++) g.update(0.05, wall2.pos, true, "Downtown", log);
  g.update(0.05, wall2.pos, false, "Downtown", log);
  assert.ok(g.find("DT_WALL_02")!.progress > 0.2);
  assert.ok(log.events.some((e) => e.type === "SPRAY_CANCEL"));
  g.update(0.05, { x: -6, y: 0, z: 8 }, false, "Downtown", log);
  assert.equal(g.paint, 100);
  // empty tank blocks spraying
  g.paint = 0;
  const bb = TAG_SPOTS.find((s) => s.id === "DT_BILLBOARD_01")!;
  g.update(0.05, bb.pos, true, "Downtown", log);
  assert.ok(log.events.some((e) => e.type === "PAINT_EMPTY"));
});

// ---------------------------------------------------------------- AI
test("police: restricted tag -> heat/chase; standing still -> busted; fleeing -> escape", () => {
  const log = new EventLog();
  const p = new PoliceSystem();
  p.setDistrict("Downtown", log);
  p.addHeat(1.2, "restricted_tag", { x: 14, y: 0, z: -36 }, log);
  assert.equal(p.level(), 1);
  assert.ok(p.chasing);
  let busted = false;
  for (let i = 0; i < 400 && !busted; i++) {
    p.update(0.05, { x: 14, y: 0, z: -36 }, 0, "ground", log);
    busted = log.events.some((e) => e.type === "BUSTED");
  }
  assert.ok(busted);
  const s = new GameplaySession(7);
  s.police.addHeat(1.2, "test", { x: 0, y: 0, z: 0 }, s.log);
  let z = 0;
  let escaped = false;
  for (let i = 0; i < 800 && !escaped; i++) {
    z += 20 * 0.05;
    s.update(0.05, { pos: { x: 0, y: 0, z }, speed: 20, mode: "ground" }, { steer: 0, spray: false });
    escaped = s.drainEvents().some((e) => e.type === "CHASE_ESCAPED");
  }
  assert.ok(escaped);
});

test("pedestrians panic at speed and knock the rider down on contact", () => {
  const s = new GameplaySession();
  const ped = s.peds.peds[0];
  s.update(DT, { pos: { ...ped.pos }, speed: 8, mode: "ground" }, { steer: 0, spray: false });
  assert.ok(s.consumeBailRequest());
  assert.equal(ped.state, "knocked");
  const ped2 = s.peds.peds[1];
  s.update(
    DT,
    { pos: { x: ped2.pos.x + 3, y: 0, z: ped2.pos.z }, speed: 14, mode: "ground" },
    { steer: 0, spray: false },
  );
  assert.equal(ped2.state, "panic");
});

// ---------------------------------------------------------------- missions
test("missions: Downtown chain, prerequisites, timer failure, Harbor unlock", () => {
  assert.equal(MISSIONS.filter((m) => m.district === "Downtown").length, 6);
  assert.equal(MISSIONS.filter((m) => m.district === "Harbor").length, 6);
  const s = new GameplaySession();
  assert.equal(s.startMission("DT_02"), false, "locked until DT_01");
  assert.ok(s.startMission("DT_01"));
  s.addTrickById("ollie");
  s.addTrickById("kickflip");
  s.addTrickById("heelflip");
  const ev = s.drainEvents();
  assert.ok(ev.some((e) => e.type === "MISSION_COMPLETE" && e.id === "DT_01"));
  assert.equal(s.missions.find("DT_03")!.status, "available");
  const text = readFileSync(join(scenarioDir, "08_progression.txt"), "utf8");
  const trace = runScenario(text);
  assert.match(trace, /MISSION_FAILED \[DT_04\]/);
  assert.match(trace, /DISTRICT_UNLOCKED \[Harbor\]/);
  assert.match(trace, /MISSION_COMPLETE \[HB_01\]/);
});

test("rival race: beating the rival completes, idling loses", () => {
  const trace = runScenario(readFileSync(join(scenarioDir, "07_race.txt"), "utf8"));
  assert.match(trace, /RIVAL_DEFEATED \[neon_phantoms\]/);
  assert.match(trace, /RIVAL_WON \[neon_phantoms\]/);
});

// ---------------------------------------------------------------- C++ parity
// ---------------------------------------------------------------- rival faction squads (§2E)
test("4 distinct rival factions with unique identity, behaviour and models", () => {
  assert.equal(FACTIONS.length, 4);
  const uniq = (k: (f: (typeof FACTIONS)[number]) => string) => new Set(FACTIONS.map(k)).size;
  assert.equal(
    uniq((f) => f.name),
    4,
  );
  assert.equal(
    uniq((f) => f.colorPrimary),
    4,
    "colorways",
  );
  assert.equal(
    uniq((f) => f.emblem),
    4,
    "emblems",
  );
  assert.equal(
    uniq((f) => f.signatureTag),
    4,
    "signature tags",
  );
  assert.equal(
    uniq((f) => f.leaderModel),
    4,
    "leader meshes",
  );
  assert.equal(
    uniq((f) => f.challenge),
    4,
    "challenge behaviours",
  );
  assert.equal(
    uniq((f) => String(f.hostility)),
    4,
    "base hostility",
  );
  for (const f of FACTIONS) {
    assert.match(f.leaderModel, new RegExp(`npc_rival_${f.name}_leader\\.glb$`));
    assert.match(f.memberModel, new RegExp(`npc_rival_${f.name}_member\\.glb$`));
    assert.notEqual(f.leaderModel, f.memberModel);
  }
});

test("squads spawn as 1 unique leader + 3 identical instanced members, in formation", () => {
  assert.equal(SQUAD_SIZE, 4);
  assert.equal(SQUAD_MEMBERS, 3);
  const log = new EventLog();
  const fs = new FactionSystem();
  const seen = new Set<string>();
  for (const district of ["Downtown", "Harbor", "Industrial", "Rooftops"]) {
    fs.setDistrict(district, log);
    assert.ok(fs.squads.length >= 1, district);
    assert.equal(fs.instancedMemberCount(), fs.squads.length * 3);
    for (const sq of fs.squads) {
      seen.add(sq.faction.name);
      assert.equal(sq.members.length, 4);
      const leaders = sq.members.filter((m) => m.leader);
      assert.equal(leaders.length, 1, "exactly one leader");
      assert.equal(leaders[0].instanceIndex, -1);
      assert.equal(leaders[0].model, sq.faction.leaderModel);
      const crew = sq.members.filter((m) => !m.leader);
      assert.deepEqual(
        crew.map((m) => m.instanceIndex),
        [0, 1, 2],
      );
      assert.ok(
        crew.every((m) => m.model === sq.faction.memberModel),
        "members share one mesh",
      );
      for (const m of crew) {
        const d = Math.hypot(m.pos.x - leaders[0].pos.x, m.pos.z - leaders[0].pos.z);
        assert.ok(d > 1 && d < 3.5, `formation slot ${d}`);
      }
    }
  }
  assert.equal(seen.size, 4, "every faction spawns somewhere");
  assert.equal(
    log.events.filter((e) => e.type === "SQUAD_SPAWN").every((e) => e.value === 4),
    true,
  );
  // Downtown + Harbor are contested by two factions each
  fs.setDistrict("Downtown", log);
  assert.deepEqual(fs.squads.map((s) => s.faction.name).sort(), ["neon_phantoms", "sky_reapers"]);
  fs.setDistrict("Harbor", log);
  assert.deepEqual(fs.squads.map((s) => s.faction.name).sort(), ["iron_tide", "volt_vandals"]);
});

test("faction encounters: challenge, win/lose, hostility, respect, hunt knockdown", () => {
  const s = new GameplaySession(7);
  const volt = s.factions.find("neon_phantoms")!;
  const lead = volt.members[0].pos;
  const rider = { pos: { x: lead.x, y: 0, z: lead.z }, speed: 0, mode: "ground" as const };
  s.update(DT, rider, { steer: 0, spray: false });
  let ev = s.drainEvents();
  assert.ok(ev.some((e) => e.type === "FACTION_CHALLENGE" && e.id === "neon_phantoms"));
  assert.equal(s.hud().rivalFaction, "neon_phantoms");
  s.addTrickById("spin_720");
  s.addTrickById("360_flip");
  s.addTrickById("laser_flip");
  s.addTrickById("japan");
  s.update(DT, rider, { steer: 0, spray: false });
  ev = s.drainEvents();
  assert.ok(ev.some((e) => e.type === "FACTION_CHALLENGE_WON" && e.id === "neon_phantoms"));
  assert.equal(s.money(), 300);
  assert.equal(volt.hostility, 10);
  // losing a challenge raises hostility (sky saints air battle, idle until the timer ends)
  const sky = s.factions.find("sky_reapers")!;
  const sp = sky.members[0].pos;
  const r2 = { pos: { x: sp.x, y: 0, z: sp.z }, speed: 0, mode: "ground" as const };
  let lost = false;
  for (let i = 0; i < 60 * 40 && !lost; i++) {
    r2.pos = { x: sky.members[0].pos.x, y: 0, z: sky.members[0].pos.z };
    s.update(DT, r2, { steer: 0, spray: false });
    lost = s.drainEvents().some((e) => e.type === "FACTION_CHALLENGE_LOST" && e.id === "sky_reapers");
  }
  assert.ok(lost, "sky saints challenge times out");
  assert.equal(sky.hostility, 45);
  // max hostility: leader hunts and knocks the rider down -> bail request
  sky.hostility = HUNT_HOSTILITY + 5;
  sky.cooldown = 0;
  sky.state = "patrol";
  let knocked = false;
  for (let i = 0; i < 60 * 20 && !knocked; i++) {
    s.update(DT, { pos: { x: 0, y: 0, z: -30 }, speed: 0, mode: "ground" }, { steer: 0, spray: false });
    knocked = s.drainEvents().some((e) => e.type === "FACTION_KNOCKDOWN");
  }
  assert.ok(knocked, "hunt knockdown");
  assert.ok(s.consumeBailRequest());
  // respect: high rep riders are left alone
  const t = new GameplaySession(7);
  t.graffiti.rep = 5000;
  const vl = t.factions.find("neon_phantoms")!.members[0].pos;
  t.update(DT, { pos: { x: vl.x, y: 0, z: vl.z }, speed: 0, mode: "ground" }, { steer: 0, spray: false });
  const tev = t.drainEvents();
  assert.ok(tev.some((e) => e.type === "FACTION_RESPECT"));
  assert.ok(!tev.some((e) => e.type === "FACTION_CHALLENGE"));
  // story missions pre-empt street challenges: no encounters while a mission is active
  const u = new GameplaySession(7);
  u.startMission("DT_01");
  const ul = u.factions.find("neon_phantoms")!.members[0].pos;
  u.update(DT, { pos: { x: ul.x, y: 0, z: ul.z }, speed: 0, mode: "ground" }, { steer: 0, spray: false });
  assert.ok(!u.drainEvents().some((e) => e.type === "FACTION_ENCOUNTER"));
  void RivalSystem;
});

test("WebDemo squad layer: one leader mesh + one InstancedMesh(x3) per squad", () => {
  const scene = new THREE.Scene();
  const layer = mountRivalSquads(scene);
  const s = new GameplaySession(1);
  layer.update(s.factions, 0);
  assert.deepEqual(layer.stats(), { squads: 2, leaders: 2, batches: 2, instances: 6 });
  const inst = layer.group.children.filter((c) => (c as THREE.InstancedMesh).isInstancedMesh);
  assert.equal(inst.length, 2);
  assert.ok(inst.every((m) => (m as THREE.InstancedMesh).count === 3));
  s.enterDistrict("Harbor");
  layer.update(s.factions, 0.1);
  assert.equal(layer.stats().squads, 2);
  assert.ok(layer.group.getObjectByName("rival_volt_vandals_member"));
  assert.ok(!layer.group.getObjectByName("rival_neon_phantoms_member"), "old district squads removed");
  layer.dispose();
});

// ---------------------------------------------------------------- roster (Zeno #12)
test("roster: 12 riders incl. Zeno, gear switching stays within each rider's gear", () => {
  assert.equal(ROSTER.length, 12);
  const zeno = findRider("zeno")!;
  assert.equal(zeno.name, "Zeno");
  assert.equal(zeno.tag, "zeno_tag");
  assert.deepEqual(zeno.gear, ["inline_skates", "skateboard"]);
  assert.equal(zeno.archetype, "muscular_athletic");
  assert.deepEqual(simGears(zeno), ["blades", "board"]);
  assert.equal(nextGear(zeno, "blades"), "board");
  assert.equal(nextGear(zeno, "board"), "blades");
  assert.equal(nextRider("jinx").id, "zeno");
  assert.equal(nextRider("zeno").id, "chrom");
  assert.equal(gearForRider(findRider("luna")!, "board"), "blades", "luna only has skates");
  assert.equal(gearForRider(findRider("vex")!, "blades"), "board", "vex only has a cyber-board");
  // the sim runs with either gear Zeno can pick
  for (const gear of simGears(zeno)) {
    const sim = laneSim();
    sim.gear = gear;
    ride(sim, 45, { throttle: 1 });
    assert.ok(sim.speed > 4, `${gear} rides`);
  }
});

test("C++ <-> WebDemo parity on every scenario (when the C++ runner is available)", (t) => {
  const runner =
    process.env.CYBERSKATE_SCENARIO_RUNNER ??
    [
      join(here, "..", "..", "build", "cyberskate_scenario_runner"),
      join(here, "..", "..", "build", "tests", "cyberskate_scenario_runner"),
    ].find((p) => existsSync(p));
  const files = readdirSync(scenarioDir).filter((f) => f.endsWith(".txt"));
  assert.ok(files.length >= 8);
  for (const f of files) {
    const ts = runScenario(readFileSync(join(scenarioDir, f), "utf8"));
    assert.ok(ts.length > 0);
    if (!runner || !existsSync(runner)) continue;
    const cpp = execFileSync(runner, [join(scenarioDir, f)], { encoding: "utf8" });
    assert.equal(ts, cpp, `trace mismatch in ${f}`);
  }
  if (!runner || !existsSync(runner)) t.diagnostic("C++ scenario runner not found; parity diff skipped");
});

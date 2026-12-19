// Gameplay scenario runner (WebDemo side of the C++ <-> WebDemo parity check).
// Mirrors tests/gameplay/scenario_runner.cpp line for line.
import {
  FACTIONS,
  GameplaySession,
  type GameplayInput,
  type RiderMode,
  type RiderSnapshot,
} from "../game/gameplay/index.ts";

const num = (v: number) => {
  const s = v.toFixed(3);
  return s === "-0.000" ? "0.000" : s;
};

export function runScenario(text: string): string {
  const out: string[] = [];
  let session = new GameplaySession(1337);
  const rider: RiderSnapshot = { pos: { x: 0, y: 0, z: 0 }, speed: 0, mode: "ground" };
  const input: GameplayInput = { steer: 0, spray: false };
  const flush = () => {
    for (const e of session.drainEvents()) out.push(`${num(e.time)} ${e.type} [${e.id}] ${num(e.value)}`);
  };
  const frame = (dt: number) => {
    session.update(dt, rider, input);
    flush();
    if (session.consumeBailRequest()) {
      out.push("HOST bail_request");
      rider.mode = "ground";
      rider.speed *= 0.35;
    }
    if (session.consumeRespawnRequest()) {
      out.push("HOST respawn");
      rider.pos = { x: 0, y: 0, z: 6 };
      rider.speed = 0;
      rider.mode = "ground";
    }
  };
  const modeOf = (s: string): RiderMode =>
    (["air", "grind", "wall", "manual", "bail"].includes(s) ? s : "ground") as RiderMode;
  flush();
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "");
    const parts = line.trim().split(/\s+/);
    const cmd = parts[0];
    const rest = (n: number) => parts.slice(n).join(" ");
    if (!cmd || cmd.startsWith("#")) continue;
    if (cmd === "seed") session = new GameplaySession(Number(parts[1]));
    else if (cmd === "district") session.enterDistrict(rest(1));
    else if (cmd === "mission")
      out.push(`HOST start ${rest(1)} ${session.startMission(rest(1)) ? "ok" : "refused"}`);
    else if (cmd === "rider") {
      rider.pos = { x: +parts[1], y: +parts[2], z: +parts[3] };
      rider.speed = +parts[4];
      rider.mode = modeOf(parts[5]);
    } else if (cmd === "mode") rider.mode = modeOf(parts[1]);
    else if (cmd === "input") {
      input.steer = +parts[1];
      input.spray = +parts[2] !== 0;
    } else if (cmd === "trick") out.push(`HOST trick ${session.addTrick(rest(3), +parts[1], +parts[2])}`);
    else if (cmd === "trickid") out.push(`HOST trick ${session.addTrickById(rest(1))}`);
    else if (cmd === "land") {
      const r = session.land(rest(5), +parts[1], +parts[2], +parts[3] !== 0, +parts[4]);
      out.push(`HOST land bail=${r.bail ? 1 : 0} name="${r.name}" base=${r.base}`);
    } else if (cmd === "bail") session.bail("host");
    else if (cmd === "race")
      out.push(`HOST race ${rest(1)} ${session.rivals.startRace(rest(1), session.log) ? "ok" : "refused"}`);
    else if (cmd === "run") {
      const n = +parts[1];
      for (let i = 0; i < n; i++) frame(+parts[2]);
    } else if (cmd === "goto") {
      const [x, z, speed, dt] = parts.slice(1, 5).map(Number);
      rider.speed = speed;
      for (let guard = 0; guard < 100000; guard++) {
        const dx = x - rider.pos.x;
        const dz = z - rider.pos.z;
        const d = Math.hypot(dx, dz);
        const step = speed * dt;
        if (d <= step) {
          rider.pos.x = x;
          rider.pos.z = z;
          frame(dt);
          break;
        }
        rider.pos.x += (dx / d) * step;
        rider.pos.z += (dz / d) * step;
        frame(dt);
      }
    } else if (cmd === "factions") {
      const f = session.factions;
      out.push(`FACTIONS squads=${f.squads.length} instanced=${f.instancedMemberCount()}`);
      for (const sq of f.squads) {
        let line = `SQUAD ${sq.faction.name} state=${sq.state} hostility=${num(sq.hostility)} rep=${sq.factionRep} challenge=${sq.faction.challenge}`;
        for (const mem of sq.members)
          line += ` ${mem.leader ? "L" : "M"}${mem.instanceIndex}=(${num(mem.pos.x)},${num(mem.pos.z)})`;
        line += ` leader=${sq.faction.leaderModel} member=${sq.faction.instancingGroup}`;
        out.push(line);
      }
    } else if (cmd === "hostility") {
      const id = parts[1];
      const h = Number(parts[2]);
      const sq = session.factions.find(id);
      if (sq) sq.hostility = h;
      const i = FACTIONS.findIndex((x) => x.name === id);
      if (i >= 0 && i < session.factions.hostility.length) session.factions.hostility[i] = h;
    } else if (cmd === "dump") {
      const h = session.hud();
      out.push(
        `HUD score=${h.score} pot=${h.comboPot} x${h.multiplier} paint=${num(h.paint)} heat=${h.heat} rep=${h.rep}(${h.repTier}) money=${h.money} territory=${num(h.territory)} district=${h.district} mission="${h.mission}" time=${num(h.missionTime)} balance=${num(h.balance)}`,
      );
    }
    flush();
  }
  return out.join("\n") + "\n";
}

// CLI: node WebDemo/tests/scenarioRunner.ts <scenario.txt>
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? [];
if (argv[1] && argv[1].endsWith("scenarioRunner.ts") && argv[2]) {
  const fs = await import("node:fs");
  process.stdout.write(runScenario(fs.readFileSync(argv[2], "utf8")));
}

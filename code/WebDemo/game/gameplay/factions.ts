// Rival faction squads (VISION_AND_SPECS v1.5 §2E). Mirrors Game/AI/FactionData.h +
// Game/Gameplay/FactionSystem.* line for line: 4 factions, each spawned as a 4-skater squad =
// 1 unique leader + 3 identical GPU-instanced members, with faction hostility/rep/challenges.
import { Ev, type EventLog, type GameplayEvent } from "./events.ts";
import type { GraffitiSystem } from "./graffiti.ts";
import type { RivalSystem } from "./rivals.ts";
import { clamp, dist2D, vec, type GVec, type RiderSnapshot } from "./types.ts";

export type FactionChallenge = "trick_battle" | "race" | "tag_war" | "air_battle";
export type FactionPatrol = { district: string; points: GVec[] };
export type FactionData = {
  name: string;
  reputation: number;
  hostility: number;
  displayName: string;
  catalogIndex: number;
  homeDistrict: string;
  contestedDistrict: string;
  colorPrimary: string;
  colorSecondary: string;
  tagText: string;
  concept: string;
  emblem: string;
  badgePath: string;
  portraitPath: string;
  signatureTag: string;
  tagPath: string;
  leaderId: string;
  leaderName: string;
  leaderModel: string;
  memberModel: string;
  instancingGroup: string;
  challenge: FactionChallenge;
  challengeTarget: number;
  challengeTime: number;
  rewardMoney: number;
  rewardRep: number;
  respectRep: number;
  squadSpeed: number;
  huntSpeed: number;
  patrols: FactionPatrol[];
};

export type FactionRow = {
  id: string;
  displayName: string;
  catalogIndex: number;
  home: string;
  contested: string;
  primary: string;
  secondary: string;
  tagText: string;
  leaderId: string;
  leaderName: string;
  hostility: number;
  challenge: FactionChallenge;
  target: number;
  time: number;
  money: number;
  rep: number;
  respectRep: number;
  squadSpeed: number;
  huntSpeed: number;
  patrols: FactionPatrol[];
};

export const SQUAD_SIZE = 4;
export const SQUAD_MEMBERS = 3;
export const OBSERVE_HOSTILITY = 25;
export const HUNT_HOSTILITY = 90;

/** Convention-derived faction factory (mirrors Game/AI/FactionData.h MakeFaction). Crews #5-#20 drop in as one row. */
export function makeFaction(r: FactionRow): FactionData {
  return {
    name: r.id,
    reputation: 0,
    hostility: r.hostility,
    displayName: r.displayName,
    catalogIndex: r.catalogIndex,
    homeDistrict: r.home,
    contestedDistrict: r.contested,
    colorPrimary: r.primary,
    colorSecondary: r.secondary,
    tagText: r.tagText,
    concept: `assets/concepts/rival_${r.id}.jpg`,
    emblem: `crew_${r.id}_badge`,
    badgePath: `Assets/ui/crews/crew_${r.id}_badge.png`,
    portraitPath: `Assets/ui/crews/crew_${r.id}_leader_portrait.png`,
    signatureTag: `crew_tag_${r.id}`,
    tagPath: `Assets/graffiti/crews/crew_tag_${r.id}.png`,
    leaderId: r.leaderId,
    leaderName: r.leaderName,
    leaderModel: `Assets/npcs/npc_rival_${r.id}_leader.glb`,
    memberModel: `Assets/npcs/npc_rival_${r.id}_member.glb`,
    instancingGroup: `rival_${r.id}_member`,
    challenge: r.challenge,
    challengeTarget: r.target,
    challengeTime: r.time,
    rewardMoney: r.money,
    rewardRep: r.rep,
    respectRep: r.respectRep,
    squadSpeed: r.squadSpeed,
    huntSpeed: r.huntSpeed,
    patrols: r.patrols,
  };
}

// The 4 core crews (#1-#4) from docs/RIVAL_CREWS_CATALOG.md (mirrors Game/AI/FactionData.h RivalFactions()).
export const FACTIONS: FactionData[] = [
  makeFaction({
    id: "neon_phantoms",
    displayName: "Neon Phantoms",
    catalogIndex: 1,
    home: "Downtown",
    contested: "",
    primary: "#ff0084",
    secondary: "#00d8ff",
    tagText: "PHANTOMS",
    leaderId: "oni",
    leaderName: "ONI",
    hostility: 40,
    challenge: "trick_battle",
    target: 2500,
    time: 30,
    money: 300,
    rep: 150,
    respectRep: 1500,
    squadSpeed: 4.0,
    huntSpeed: 9.0,
    patrols: [{ district: "Downtown", points: [vec(-12, 0, -16), vec(-12, 0, -28), vec(-4, 0, -28), vec(-4, 0, -16)] }],
  }),
  makeFaction({
    id: "iron_tide",
    displayName: "Iron Tide",
    catalogIndex: 2,
    home: "Harbor",
    contested: "",
    primary: "#f4c40f",
    secondary: "#1a2e5a",
    tagText: "IRON TIDE",
    leaderId: "dockboss",
    leaderName: "DOCKBOSS",
    hostility: 55,
    challenge: "race",
    target: 1,
    time: 60,
    money: 400,
    rep: 200,
    respectRep: 1500,
    squadSpeed: 4.5,
    huntSpeed: 10.0,
    patrols: [{ district: "Harbor", points: [vec(-12, 0, -10), vec(-12, 0, -22), vec(-6, 0, -22), vec(-6, 0, -10)] }],
  }),
  makeFaction({
    id: "volt_vandals",
    displayName: "Volt Vandals",
    catalogIndex: 3,
    home: "Industrial",
    contested: "Harbor",
    primary: "#b8ff00",
    secondary: "#ff5e00",
    tagText: "VOLT",
    leaderId: "tesla",
    leaderName: "TESLA",
    hostility: 75,
    challenge: "tag_war",
    target: 1,
    time: 40,
    money: 350,
    rep: 180,
    respectRep: 2500,
    squadSpeed: 3.5,
    huntSpeed: 9.5,
    patrols: [
      { district: "Harbor", points: [vec(6, 0, -12), vec(12, 0, -24), vec(6, 0, -32), vec(2, 0, -22)] },
      { district: "Industrial", points: [vec(-10, 0, -10), vec(10, 0, -10), vec(10, 0, -30), vec(-10, 0, -30)] },
    ],
  }),
  makeFaction({
    id: "sky_reapers",
    displayName: "Sky Reapers",
    catalogIndex: 4,
    home: "Rooftops",
    contested: "Downtown",
    primary: "#5b2be0",
    secondary: "#d4af37",
    tagText: "SKY REAPERS",
    leaderId: "ace",
    leaderName: "ACE",
    hostility: 30,
    challenge: "air_battle",
    target: 3,
    time: 25,
    money: 250,
    rep: 120,
    respectRep: 1000,
    squadSpeed: 5.0,
    huntSpeed: 11.0,
    patrols: [
      { district: "Downtown", points: [vec(8, 0, -20), vec(14, 0, -30), vec(8, 0, -36), vec(2, 0, -30)] },
      { district: "Rooftops", points: [vec(-8, 0, -8), vec(8, 0, -8), vec(8, 0, -24), vec(-8, 0, -24)] },
    ],
  }),
];

/** Register an additional rival crew (#5-#20 from RIVAL_CREWS_CATALOG.md) at runtime or boot. */
export function registerFaction(row: FactionRow): FactionData {
  const existing = FACTIONS.find((f) => f.name === row.id);
  if (existing) return existing;
  const created = makeFaction(row);
  FACTIONS.push(created);
  return created;
}

export function findFaction(id: string): FactionData | null {
  return FACTIONS.find((f) => f.name === id) ?? null;
}

// x = leader-right, z = behind leader (wedge: two flanks + tail)
export const SQUAD_FORMATION: GVec[] = [vec(-1.4, 0, 1.4), vec(1.4, 0, 1.4), vec(0, 0, 2.8)];

export function squadPatrol(factionId: string, district: string): GVec[] {
  const f = findFaction(factionId);
  if (!f) return [];
  const p = f.patrols.find((pat) => pat.district === district);
  return p ? p.points.map((pt) => vec(pt.x, pt.y, pt.z)) : [];
}

export type SquadState = "patrol" | "challenge" | "cooldown" | "hunt";
export type SquadMember = {
  leader: boolean;
  instanceIndex: number; // -1 leader (unique mesh), 0..2 instanced member slot
  model: string;
  pos: GVec;
  dirX: number;
  dirZ: number;
};
export type RivalSquad = {
  faction: FactionData;
  district: string;
  state: SquadState;
  members: SquadMember[]; // [0] leader, [1..3] instanced members
  patrol: GVec[];
  patrolIndex: number;
  hostility: number;
  factionRep: number;
  cooldown: number;
  challengeTime: number;
  progress: number;
  wins: number;
  losses: number;
};

export class FactionSystem {
  squads: RivalSquad[] = [];
  hostility: number[] = [];
  reputation: number[] = [];
  pendingMoney = 0;
  pendingRep = 0;
  encounterRadius = 8.0;
  knockdownRadius = 1.2;
  encounterCooldown = 20.0;

  private factionIndex(f: FactionData) {
    const i = FACTIONS.indexOf(f);
    return i < 0 ? 0 : i;
  }
  setDistrict(district: string, log: EventLog) {
    if (this.hostility.length === 0)
      for (const f of FACTIONS) {
        this.hostility.push(f.hostility);
        this.reputation.push(0);
      }
    for (const s of this.squads) log.emit(Ev.SquadDespawn, s.faction.name, 0);
    this.squads = [];
    for (const f of FACTIONS) {
      if (f.homeDistrict !== district && f.contestedDistrict !== district) continue;
      const patrol = squadPatrol(f.name, district);
      if (patrol.length === 0) continue;
      const fi = this.factionIndex(f);
      const members: SquadMember[] = [];
      for (let m = 0; m < SQUAD_SIZE; m++)
        members.push({
          leader: m === 0,
          instanceIndex: m === 0 ? -1 : m - 1,
          model: m === 0 ? f.leaderModel : f.memberModel,
          pos: vec(0, 0, 0),
          dirX: 0,
          dirZ: -1,
        });
      const s: RivalSquad = {
        faction: f,
        district,
        state: "patrol",
        members,
        patrol,
        patrolIndex: 1,
        hostility: this.hostility[fi],
        factionRep: this.reputation[fi],
        cooldown: 0,
        challengeTime: 0,
        progress: 0,
        wins: 0,
        losses: 0,
      };
      members[0].pos = { ...patrol[0] };
      const dx = patrol[1].x - patrol[0].x;
      const dz = patrol[1].z - patrol[0].z;
      const len = Math.sqrt(dx * dx + dz * dz);
      members[0].dirX = dx / len;
      members[0].dirZ = dz / len;
      this.placeFormation(s);
      this.squads.push(s);
      log.emit(Ev.SquadSpawn, f.name, SQUAD_SIZE);
    }
  }
  find(factionId: string) {
    return this.squads.find((s) => s.faction.name === factionId);
  }
  active(): RivalSquad | undefined {
    return this.squads.find((s) => s.state === "challenge");
  }
  instancedMemberCount() {
    return this.squads.length * SQUAD_MEMBERS;
  }
  private placeFormation(s: RivalSquad) {
    const l = s.members[0];
    const rx = -l.dirZ;
    const rz = l.dirX;
    for (let m = 1; m < SQUAD_SIZE; m++) {
      const o = SQUAD_FORMATION[m - 1];
      const mem = s.members[m];
      mem.pos.x = l.pos.x + rx * o.x - l.dirX * o.z;
      mem.pos.y = l.pos.y;
      mem.pos.z = l.pos.z + rz * o.x - l.dirZ * o.z;
      mem.dirX = l.dirX;
      mem.dirZ = l.dirZ;
    }
  }
  private setHostility(s: RivalSquad, h: number, log: EventLog) {
    h = clamp(h, 0, 100);
    if (h === s.hostility) return;
    s.hostility = h;
    this.hostility[this.factionIndex(s.faction)] = h;
    log.emit(Ev.FactionHostility, s.faction.name, h);
  }
  private resolve(s: RivalSquad, won: boolean, graffiti: GraffitiSystem, log: EventLog) {
    const f = s.faction;
    s.state = "cooldown";
    s.cooldown = this.encounterCooldown;
    if (won) {
      s.wins++;
      s.factionRep += f.rewardRep;
      this.reputation[this.factionIndex(f)] = s.factionRep;
      this.pendingMoney += f.rewardMoney;
      this.pendingRep += f.rewardRep;
      log.emit(Ev.FactionWon, f.name, f.rewardMoney);
      this.setHostility(s, s.hostility - 30, log);
      return;
    }
    s.losses++;
    this.setHostility(s, s.hostility + 15, log);
    log.emit(Ev.FactionLost, f.name, s.hostility);
    for (const t of graffiti.spots)
      if (t.def.district === s.district && t.owner === graffiti.playerCrew && !t.def.restricted) {
        graffiti.rivalRetag(t.def.id, f.name, log);
        break;
      }
  }
  onEvent(e: GameplayEvent, graffiti: GraffitiSystem, _rivals: RivalSystem, log: EventLog) {
    for (const s of this.squads) {
      const f = s.faction;
      if (s.state === "challenge") {
        let add = 0;
        if (f.challenge === "trick_battle" && e.type === Ev.Trick) add = e.value;
        else if (f.challenge === "tag_war" && e.type === Ev.SprayComplete) add = 1;
        else if (f.challenge === "air_battle" && e.type === Ev.Land) add = 1;
        if (add > 0) {
          s.progress += add;
          log.emit(Ev.FactionProgress, f.name, s.progress);
          if (s.progress >= f.challengeTarget) this.resolve(s, true, graffiti, log);
        }
        if (f.challenge === "race" && e.id === f.name) {
          if (e.type === Ev.RivalDefeated) {
            s.progress = 1;
            this.resolve(s, true, graffiti, log);
          } else if (e.type === Ev.RivalWon) this.resolve(s, false, graffiti, log);
        }
        continue;
      }
      if (e.type === Ev.SprayComplete) {
        for (const t of graffiti.spots)
          if (t.def.id === e.id && t.def.district === s.district) this.setHostility(s, s.hostility + 5, log);
      } else if (e.type === Ev.TerritoryCaptured && e.id === s.district)
        this.setHostility(s, s.hostility + 10, log);
    }
  }
  update(
    dt: number,
    rider: RiderSnapshot,
    missionActive: boolean,
    playerRep: number,
    graffiti: GraffitiSystem,
    rivals: RivalSystem,
    log: EventLog,
  ): boolean {
    let knockdown = false;
    for (const s of this.squads) {
      const f = s.faction;
      const l = s.members[0];
      if (s.cooldown > 0) {
        s.cooldown -= dt;
        if (s.cooldown <= 0) {
          s.cooldown = 0;
          s.state = "patrol";
        }
      }
      if (s.state === "challenge") {
        s.challengeTime -= dt;
        if (missionActive && f.challenge !== "race") this.resolve(s, false, graffiti, log);
        else if (s.challengeTime <= 0) this.resolve(s, false, graffiti, log);
        else if (f.challenge === "race") {
          const r = rivals.find(f.name);
          if (r) {
            l.pos = { ...r.pos };
            this.placeFormation(s);
          }
        }
        continue;
      }
      const hunting = s.hostility >= HUNT_HOSTILITY && !missionActive && playerRep < f.respectRep;
      if (hunting && s.state !== "hunt" && s.state !== "cooldown") {
        s.state = "hunt";
        log.emit(Ev.FactionHunt, f.name, s.hostility);
      }
      if (s.state === "hunt" && !hunting) s.state = "patrol";
      const target = s.state === "hunt" ? rider.pos : s.patrol[s.patrolIndex];
      const speed = s.state === "hunt" ? f.huntSpeed : f.squadSpeed;
      const dx = target.x - l.pos.x;
      const dz = target.z - l.pos.z;
      const len = Math.sqrt(dx * dx + dz * dz);
      const step = speed * dt;
      if (len > 1e-9) {
        l.dirX = dx / len;
        l.dirZ = dz / len;
      }
      if (len <= step) {
        l.pos.x = target.x;
        l.pos.z = target.z;
        if (s.state !== "hunt") s.patrolIndex = (s.patrolIndex + 1) % s.patrol.length;
      } else {
        l.pos.x += l.dirX * step;
        l.pos.z += l.dirZ * step;
      }
      this.placeFormation(s);
      const d = dist2D(rider.pos, l.pos);
      if (s.state === "hunt") {
        const grounded = rider.mode === "ground" || rider.mode === "manual";
        if (d <= this.knockdownRadius && grounded) {
          log.emit(Ev.FactionKnockdown, f.name, s.hostility);
          this.setHostility(s, s.hostility - 20, log);
          s.state = "cooldown";
          s.cooldown = this.encounterCooldown;
          knockdown = true;
        }
        continue;
      }
      if (s.state !== "patrol" || missionActive || d > this.encounterRadius) continue;
      log.emit(Ev.FactionEncounter, f.name, s.hostility);
      s.state = "cooldown";
      s.cooldown = this.encounterCooldown;
      if (playerRep >= f.respectRep) {
        log.emit(Ev.FactionRespect, f.name, playerRep);
        continue;
      }
      if (s.hostility < OBSERVE_HOSTILITY || this.active() !== undefined) {
        log.emit(Ev.FactionObserve, f.name, s.hostility);
        continue;
      }
      if (f.challenge === "race" && !rivals.startRace(f.name, log)) {
        log.emit(Ev.FactionObserve, f.name, s.hostility);
        continue;
      }
      s.state = "challenge";
      s.cooldown = 0;
      s.challengeTime = f.challengeTime;
      s.progress = 0;
      log.emit(Ev.FactionChallenge, f.name, f.challengeTarget);
    }
    return knockdown;
  }
}

export const challengeName = (c: FactionChallenge) => c;

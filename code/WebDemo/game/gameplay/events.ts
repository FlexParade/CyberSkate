// Gameplay event bus. Event type strings are the cross-pod contract
// (HUD / audio / animation). Mirrors Game/Gameplay/GameplayEvents.h.
export const Ev = {
  Trick: "TRICK",
  ComboStart: "COMBO_START",
  ComboExtend: "COMBO_EXTEND",
  ComboBanked: "COMBO_BANKED",
  ComboLost: "COMBO_LOST",
  Bail: "BAIL",
  NewBest: "NEW_BEST",
  ManualStart: "MANUAL_START",
  ManualEnd: "MANUAL_END",
  GrindStart: "GRIND_START",
  GrindEnd: "GRIND_END",
  WallRideStart: "WALLRIDE_START",
  WallRideEnd: "WALLRIDE_END",
  AirStart: "AIR_START",
  Land: "LAND",
  BalanceWarn: "BALANCE_WARN",
  SprayStart: "SPRAY_START",
  SprayProgress: "SPRAY_PROGRESS",
  SprayCancel: "SPRAY_CANCEL",
  SprayComplete: "SPRAY_COMPLETE",
  DecalPlace: "DECAL_PLACE",
  PaintEmpty: "PAINT_EMPTY",
  PaintRefill: "PAINT_REFILL",
  TerritoryChanged: "TERRITORY_CHANGED",
  TerritoryCaptured: "TERRITORY_CAPTURED",
  TerritoryLost: "TERRITORY_LOST",
  RepTierUp: "REP_TIER_UP",
  RivalRetag: "RIVAL_RETAG",
  Crime: "CRIME",
  HeatUp: "HEAT_UP",
  HeatDown: "HEAT_DOWN",
  ChaseStart: "CHASE_START",
  ChaseEscaped: "CHASE_ESCAPED",
  Busted: "BUSTED",
  PedPanic: "PED_PANIC",
  PedHit: "PED_HIT",
  PedCheer: "PED_CHEER",
  RivalRaceStart: "RIVAL_RACE_START",
  RaceCheckpoint: "RACE_CHECKPOINT",
  RivalDefeated: "RIVAL_DEFEATED",
  RivalWon: "RIVAL_WON",
  DistrictEnter: "DISTRICT_ENTER",
  DistrictUnlocked: "DISTRICT_UNLOCKED",
  MissionStart: "MISSION_START",
  ObjectiveProgress: "OBJECTIVE_PROGRESS",
  ObjectiveComplete: "OBJECTIVE_COMPLETE",
  Checkpoint: "CHECKPOINT",
  MissionComplete: "MISSION_COMPLETE",
  MissionFailed: "MISSION_FAILED",
  MissionUnlocked: "MISSION_UNLOCKED",
  TimerWarning: "TIMER_WARNING",
  // rival faction squads (VISION_AND_SPECS §2E)
  SquadSpawn: "SQUAD_SPAWN",
  SquadDespawn: "SQUAD_DESPAWN",
  FactionEncounter: "FACTION_ENCOUNTER",
  FactionObserve: "FACTION_OBSERVE",
  FactionRespect: "FACTION_RESPECT",
  FactionChallenge: "FACTION_CHALLENGE",
  FactionProgress: "FACTION_PROGRESS",
  FactionWon: "FACTION_CHALLENGE_WON",
  FactionLost: "FACTION_CHALLENGE_LOST",
  FactionHostility: "FACTION_HOSTILITY",
  FactionHunt: "FACTION_HUNT",
  FactionKnockdown: "FACTION_KNOCKDOWN",
} as const;

export type GameplayEvent = { time: number; type: string; id: string; value: number };

export class EventLog {
  events: GameplayEvent[] = [];
  time = 0;
  emit(type: string, id = "", value = 0) {
    this.events.push({ time: this.time, type, id, value });
  }
  drain(): GameplayEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }
}

import { FACTIONS } from "./gameplay/factions.ts";
import type { Sim } from "./sim.ts";
import type { GearClass } from "./roster.ts";

export const SAVE_STORAGE_KEY = "cyberskate-save-v1";

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
};

export type CyberSkateSaveV1 = {
  version: 1;
  savedAt: number;
  best: number;
  score: number;
  district: string;
  missionMoney: number;
  factionMoney: number;
  missionStyle: number;
  rep: number;
  paint: number;
  unlocks: string[];
  completedMissions: string[];
  taggedSpots: { id: string; owner: string }[];
  factions: { id: string; reputation: number; hostility: number }[];
  character?: string;
  gearClass?: GearClass;
};

function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    /* ignore */
  }
  return null;
}

export function serializeGame(
  sim: Sim,
  loadout?: { character?: string; gearClass?: GearClass },
): CyberSkateSaveV1 {
  const s = sim.session;
  return {
    version: 1,
    savedAt: Date.now(),
    best: Math.max(sim.best, sim.score),
    score: sim.score,
    district: s.district,
    missionMoney: s.missionMoney,
    factionMoney: s.factionMoney,
    missionStyle: s.missionStyle,
    rep: s.graffiti.rep,
    paint: s.graffiti.paint,
    unlocks: [...s.unlocks],
    completedMissions: s.missions.missions
      .filter((m) => m.status === "completed")
      .map((m) => m.def.id),
    taggedSpots: s.graffiti.spots
      .filter((sp) => sp.owner !== "none")
      .map((sp) => ({ id: sp.def.id, owner: sp.owner })),
    factions: s.factions.hostility.map((h, i) => ({
      id: FACTIONS[i]?.name ?? String(i),
      reputation: s.factions.reputation[i] ?? 0,
      hostility: h,
    })),
    character: loadout?.character,
    gearClass: loadout?.gearClass,
  };
}

export function deserializeGame(sim: Sim, data: CyberSkateSaveV1): { character?: string; gearClass?: GearClass } {
  if (!data || data.version !== 1) return {};
  const s = sim.session;
  if (Number.isFinite(data.best)) sim.best = Math.max(sim.best, Math.floor(data.best));
  if (Number.isFinite(data.score)) {
    sim.score = Math.max(0, Math.floor(data.score));
    s.combo.score = sim.score;
  }
  if (Number.isFinite(data.missionMoney)) s.missionMoney = Math.max(0, Math.floor(data.missionMoney));
  if (Number.isFinite(data.factionMoney)) s.factionMoney = Math.max(0, Math.floor(data.factionMoney));
  if (Number.isFinite(data.missionStyle)) s.missionStyle = Math.max(0, Math.floor(data.missionStyle));
  if (Number.isFinite(data.rep)) s.graffiti.rep = Math.max(0, Math.floor(data.rep));
  if (Number.isFinite(data.paint)) s.graffiti.paint = Math.max(0, Math.min(100, data.paint));
  if (Array.isArray(data.unlocks)) s.unlocks = [...new Set(data.unlocks)];
  if (Array.isArray(data.taggedSpots)) {
    for (const saved of data.taggedSpots) {
      const spot = s.graffiti.find(saved.id);
      if (spot) {
        spot.owner = saved.owner;
        spot.progress = saved.owner === "player" ? 1 : 0;
      }
    }
  }
  if (Array.isArray(data.completedMissions)) {
    const done = new Set(data.completedMissions);
    for (const m of s.missions.missions) {
      if (done.has(m.def.id)) m.status = "completed";
    }
    s.missions.refreshAvailability(s.graffiti.rep, s.log);
  }
  if (Array.isArray(data.factions)) {
    for (let i = 0; i < data.factions.length && i < s.factions.hostility.length; i++) {
      if (Number.isFinite(data.factions[i].reputation)) s.factions.reputation[i] = data.factions[i].reputation;
      if (Number.isFinite(data.factions[i].hostility)) s.factions.hostility[i] = data.factions[i].hostility;
    }
  }
  if (typeof data.district === "string" && data.district && data.district !== s.district) {
    s.enterDistrict(data.district);
  }
  return { character: data.character, gearClass: data.gearClass };
}

export function saveGame(
  sim: Sim,
  loadout?: { character?: string; gearClass?: GearClass },
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(serializeGame(sim, loadout)));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(
  sim: Sim,
  storage: StorageLike | null = defaultStorage(),
): { loaded: boolean; character?: string; gearClass?: GearClass } {
  if (!storage) return { loaded: false };
  try {
    const raw = storage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return { loaded: false };
    const parsed = JSON.parse(raw) as CyberSkateSaveV1;
    if (!parsed || parsed.version !== 1) return { loaded: false };
    const restored = deserializeGame(sim, parsed);
    return { loaded: true, ...restored };
  } catch {
    return { loaded: false };
  }
}

export function clearSave(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.removeItem?.(SAVE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

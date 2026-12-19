// Downtown & Harbor data tables. Mirrors Game/Gameplay/DistrictContent.*.
import { vec, type GVec } from "./types.ts";

export type TagSize = "tag" | "throwup" | "piece" | "mural";
export type TagSizeRules = {
  sprayTime: number;
  paintCost: number;
  rep: number;
  money: number;
  style: number;
  decalPrefix: string;
  decalWidth: number;
  decalHeight: number;
};
export const TAG_RULES: Record<TagSize, TagSizeRules> = {
  tag: {
    sprayTime: 1.2,
    paintCost: 15,
    rep: 25,
    money: 50,
    style: 10,
    decalPrefix: "decal_tag",
    decalWidth: 1024,
    decalHeight: 512,
  },
  throwup: {
    sprayTime: 2.0,
    paintCost: 30,
    rep: 60,
    money: 100,
    style: 25,
    decalPrefix: "decal_throwup",
    decalWidth: 2048,
    decalHeight: 1024,
  },
  piece: {
    sprayTime: 3.5,
    paintCost: 50,
    rep: 120,
    money: 200,
    style: 50,
    decalPrefix: "decal_piece",
    decalWidth: 4096,
    decalHeight: 1024,
  },
  mural: {
    sprayTime: 6.0,
    paintCost: 80,
    rep: 250,
    money: 400,
    style: 100,
    decalPrefix: "decal_mural",
    decalWidth: 4096,
    decalHeight: 2048,
  },
};

export type TagSpotDef = {
  id: string;
  district: string;
  size: TagSize;
  pos: GVec;
  radius: number;
  restricted: boolean;
  owner: string;
  decalId: string;
};
const S = (
  id: string,
  district: string,
  size: TagSize,
  pos: GVec,
  radius: number,
  restricted: boolean,
  owner: string,
  decalId: string,
): TagSpotDef => ({ id, district, size, pos, radius, restricted, owner, decalId });
export const TAG_SPOTS: readonly TagSpotDef[] = [
  S("DT_WALL_01", "Downtown", "tag", vec(10.4, 1.2, -4), 2.5, false, "", "gfx_chrom_tag"),
  S("DT_WALL_02", "Downtown", "throwup", vec(10.4, 1.6, 6), 2.5, false, "", "gfx_boost"),
  S("DT_ALLEY_01", "Downtown", "tag", vec(-14, 1.2, -12), 2.5, false, "neon_phantoms", "gfx_no_rules"),
  S("DT_BILLBOARD_01", "Downtown", "piece", vec(-12, 3.0, -30), 3.0, false, "", "gfx_skate_or_die_downtown"),
  S("DT_POLICE_HQ", "Downtown", "mural", vec(14, 2.0, -36), 3.0, true, "", "gfx_take_back_the_block_mural"),
  S(
    "HB_CONTAINER_01",
    "Harbor",
    "throwup",
    vec(-10, 1.4, -8),
    2.5,
    false,
    "iron_tide",
    "gfx_no_limits_harbor",
  ),
  S("HB_CONTAINER_02", "Harbor", "tag", vec(-10, 1.2, 4), 2.5, false, "", "gfx_sk8_or_die"),
  S("HB_CRANE_01", "Harbor", "piece", vec(6, 4.0, -28), 3.0, false, "", "gfx_harbour_district"),
  S(
    "HB_WAREHOUSE_01",
    "Harbor",
    "mural",
    vec(14, 2.5, -14),
    3.0,
    false,
    "iron_tide",
    "gfx_wildstyle_orange_lime",
  ),
  S("HB_CUSTOMS_01", "Harbor", "piece", vec(0, 2.0, -38), 3.0, true, "", "gfx_rebirth"),
];

export type PaintShopDef = { id: string; district: string; pos: GVec; radius: number };
export const PAINT_SHOPS: readonly PaintShopDef[] = [
  { id: "DT_PAINT_SHOP", district: "Downtown", pos: vec(-6, 0, 8), radius: 3.0 },
  { id: "HB_PAINT_SHOP", district: "Harbor", pos: vec(8, 0, 8), radius: 3.0 },
];

export type PedRouteDef = { id: string; district: string; points: GVec[] };
export const PED_ROUTES: readonly PedRouteDef[] = [
  { id: "DT_PED_01", district: "Downtown", points: [vec(-16, 0, 14), vec(-6, 0, 14)] },
  { id: "DT_PED_02", district: "Downtown", points: [vec(-6, 0, -10), vec(-6, 0, -22)] },
  { id: "DT_PED_03", district: "Downtown", points: [vec(6, 0, -14), vec(6, 0, -26)] },
  { id: "DT_PED_04", district: "Downtown", points: [vec(-10, 0, -34), vec(10, 0, -34)] },
  { id: "HB_PED_01", district: "Harbor", points: [vec(-2, 0, 0), vec(-2, 0, -16)] },
  { id: "HB_PED_02", district: "Harbor", points: [vec(4, 0, -20), vec(12, 0, -20)] },
  { id: "HB_PED_03", district: "Harbor", points: [vec(-12, 0, -24), vec(-4, 0, -34)] },
];

export type RivalDef = { id: string; name: string; district: string; speed: number; racePath: GVec[] };
export const RIVALS: readonly RivalDef[] = [
  {
    id: "neon_phantoms",
    name: "NEON PHANTOMS",
    district: "Downtown",
    speed: 11.0,
    racePath: [vec(0, 0, 4), vec(0, 0, -14), vec(-10, 0, -26), vec(8, 0, -34), vec(12, 0, -10), vec(4, 0, 6)],
  },
  {
    id: "iron_tide",
    name: "IRON TIDE",
    district: "Harbor",
    speed: 12.5,
    racePath: [vec(0, 0, 6), vec(-8, 0, -6), vec(-12, 0, -30), vec(10, 0, -36), vec(14, 0, -4), vec(0, 0, 6)],
  },
];

export type RouteDef = { id: string; points: GVec[]; radius: number };
export const ROUTES: readonly RouteDef[] = [
  { id: "DT_PLAZA", points: [vec(0, 0, -10), vec(-12, 0, -24), vec(10, 0, -34), vec(12, 0, 0)], radius: 4.0 },
  {
    id: "HB_RUN",
    points: [vec(-8, 0, -6), vec(-12, 0, -30), vec(10, 0, -36), vec(14, 0, -4), vec(0, 0, 6)],
    radius: 4.0,
  },
];

export type DistrictDef = { id: string; policeSpawns: GVec[]; patrolRoute: GVec[]; policeArea: boolean };
export const DISTRICTS: readonly DistrictDef[] = [
  {
    id: "Downtown",
    policeSpawns: [vec(0, 0, -38), vec(15, 0, 8)],
    patrolRoute: [vec(-12, 0, -20), vec(12, 0, -20), vec(12, 0, 0), vec(-12, 0, 0)],
    policeArea: true,
  },
  {
    id: "Harbor",
    policeSpawns: [vec(-15, 0, -38), vec(15, 0, -38)],
    patrolRoute: [vec(-14, 0, -32), vec(14, 0, -32), vec(14, 0, -10), vec(-14, 0, -10)],
    policeArea: true,
  },
];

export type ObjectiveKind =
  | "tricks"
  | "grinds"
  | "wallrides"
  | "manual_time"
  | "multiplier"
  | "bank_score"
  | "total_score"
  | "tag"
  | "checkpoints"
  | "escape"
  | "race";
export type ObjectiveDef = { kind: ObjectiveKind; target: string; amount: number; label: string };
export type RewardDef = { money: number; rep: number; style: number; unlock: string };
export type MissionDef = {
  id: string;
  district: string;
  title: string;
  timeLimit: number;
  prerequisites: string[];
  minRep: number;
  objectives: ObjectiveDef[];
  reward: RewardDef;
};
const O = (kind: ObjectiveKind, target: string, amount: number, label: string): ObjectiveDef => ({
  kind,
  target,
  amount,
  label,
});
const R = (money: number, rep: number, style: number, unlock: string): RewardDef => ({
  money,
  rep,
  style,
  unlock,
});
export const MISSIONS: readonly MissionDef[] = [
  {
    id: "DT_01",
    district: "Downtown",
    title: "First Push",
    timeLimit: 0,
    prerequisites: [],
    minRep: 0,
    objectives: [O("tricks", "", 3, "Land 3 tricks")],
    reward: R(150, 50, 25, ""),
  },
  {
    id: "DT_02",
    district: "Downtown",
    title: "Neon Lines",
    timeLimit: 0,
    prerequisites: ["DT_01"],
    minRep: 0,
    objectives: [O("grinds", "", 3, "Grind 3 rails"), O("bank_score", "", 2000, "Bank a 2,000 point combo")],
    reward: R(250, 100, 50, "gear_blades"),
  },
  {
    id: "DT_03",
    district: "Downtown",
    title: "Tag the Block",
    timeLimit: 0,
    prerequisites: ["DT_01"],
    minRep: 0,
    objectives: [
      O("tag", "DT_WALL_01", 1, "Tag the shutter wall"),
      O("tag", "DT_WALL_02", 1, "Throw up on the side wall"),
      O("tag", "DT_BILLBOARD_01", 1, "Piece the billboard"),
    ],
    reward: R(400, 200, 75, "district_harbor"),
  },
  {
    id: "DT_04",
    district: "Downtown",
    title: "Plaza Sprint",
    timeLimit: 60,
    prerequisites: ["DT_02"],
    minRep: 0,
    objectives: [O("checkpoints", "DT_PLAZA", 4, "Hit every plaza checkpoint")],
    reward: R(300, 120, 60, ""),
  },
  {
    id: "DT_05",
    district: "Downtown",
    title: "Heat Check",
    timeLimit: 0,
    prerequisites: ["DT_03"],
    minRep: 200,
    objectives: [O("tag", "DT_POLICE_HQ", 1, "Mural the police HQ"), O("escape", "", 1, "Shake the cops")],
    reward: R(600, 300, 120, ""),
  },
  {
    id: "DT_06",
    district: "Downtown",
    title: "Rival: Volt Kings",
    timeLimit: 0,
    prerequisites: ["DT_04"],
    minRep: 300,
    objectives: [O("race", "neon_phantoms", 1, "Beat Neon Phantoms to the finish")],
    reward: R(800, 400, 150, "char_volt"),
  },
  {
    id: "HB_01",
    district: "Harbor",
    title: "Dockside Flow",
    timeLimit: 0,
    prerequisites: ["DT_03"],
    minRep: 500,
    objectives: [
      O("wallrides", "", 3, "Wall ride 3 times"),
      O("manual_time", "", 5, "Manual for 5 seconds total"),
    ],
    reward: R(400, 150, 75, ""),
  },
  {
    id: "HB_02",
    district: "Harbor",
    title: "Crane Lines",
    timeLimit: 0,
    prerequisites: ["HB_01"],
    minRep: 500,
    objectives: [O("multiplier", "", 6, "Hit a x6 combo")],
    reward: R(500, 200, 100, ""),
  },
  {
    id: "HB_03",
    district: "Harbor",
    title: "Container Claim",
    timeLimit: 0,
    prerequisites: ["HB_01"],
    minRep: 500,
    objectives: [O("tag", "", 3, "Claim 3 Harbor spots")],
    reward: R(600, 300, 120, ""),
  },
  {
    id: "HB_04",
    district: "Harbor",
    title: "Harbor Run",
    timeLimit: 75,
    prerequisites: ["HB_02"],
    minRep: 600,
    objectives: [O("checkpoints", "HB_RUN", 5, "Run the harbor route")],
    reward: R(500, 200, 100, ""),
  },
  {
    id: "HB_05",
    district: "Harbor",
    title: "Rival: Tide Breakers",
    timeLimit: 0,
    prerequisites: ["HB_03", "HB_04"],
    minRep: 900,
    objectives: [O("race", "iron_tide", 1, "Beat Iron Tide")],
    reward: R(1000, 500, 200, "char_tide"),
  },
  {
    id: "HB_06",
    district: "Harbor",
    title: "Score Attack",
    timeLimit: 120,
    prerequisites: ["HB_05"],
    minRep: 1200,
    objectives: [O("total_score", "", 15000, "Bank 15,000 points")],
    reward: R(1500, 600, 300, "board_neon"),
  },
];

export const REP_TIERS = [
  { name: "Low", threshold: 0 },
  { name: "Medium", threshold: 500 },
  { name: "High", threshold: 1500 },
  { name: "Legend", threshold: 4000 },
] as const;
export function repTierIndex(rep: number): number {
  let idx = 0;
  REP_TIERS.forEach((t, i) => {
    if (rep >= t.threshold) idx = i;
  });
  return idx;
}
export const findDistrict = (id: string) => DISTRICTS.find((d) => d.id === id);
export const findRival = (id: string) => RIVALS.find((r) => r.id === id);
export const findRoute = (id: string) => ROUTES.find((r) => r.id === id);
export const findMissionDef = (id: string) => MISSIONS.find((m) => m.id === id);

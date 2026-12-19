// Official 12-rider roster (docs/CHARACTER_ROSTER_SPECS.md, rigging-motion/skeleton-spec.json).
// Mirrors Game/Player/CharacterRoster.h. Pure data (no THREE) so node tests can import it.
export type GearClass =
  "inline_skates" | "skateboard" | "cyber_board" | "motorcycle" | "ebike" | "grind_shoes" | "broomstaff";
export type SimGear = "board" | "blades";
export type RosterEntry = {
  id: string;
  name: string;
  nickname: string;
  tag: string;
  colorPrimary: string;
  colorSecondary: string;
  gear: GearClass[];
  archetype: string;
  unlocked: boolean;
};

const r = (
  id: string,
  name: string,
  nickname: string,
  tag: string,
  colorPrimary: string,
  colorSecondary: string,
  gear: GearClass[],
  archetype: string,
  unlocked = false,
): RosterEntry => ({ id, name, nickname, tag, colorPrimary, colorSecondary, gear, archetype, unlocked });

export const ROSTER: RosterEntry[] = [
  r(
    "chrom",
    "Chrom",
    "Neon Phantom",
    "gfx_chrom_tag",
    "#8a3dff",
    "#3df0ff",
    ["inline_skates", "cyber_board", "motorcycle"],
    "hero_balanced",
    true,
  ),
  r(
    "talia",
    "Talia",
    "Storm Runner",
    "gfx_talia_tag",
    "#1f6bff",
    "#7d8a6a",
    ["inline_skates", "skateboard", "motorcycle", "ebike", "grind_shoes"],
    "athletic_balanced",
  ),
  r(
    "inferno",
    "Inferno",
    "Hellfire",
    "gfx_inferno_tag",
    "#c8102e",
    "#ff9a1a",
    ["inline_skates", "skateboard", "motorcycle"],
    "athletic_armored",
  ),
  r(
    "witch",
    "Witch",
    "Hex Rider",
    "gfx_witch_tag",
    "#2ee6a0",
    "#8a2be2",
    ["skateboard", "inline_skates", "broomstaff"],
    "slender_longlegged",
  ),
  r(
    "blaze",
    "Blaze",
    "Gold Bolt",
    "gfx_blaze_tag",
    "#f2f2f2",
    "#ffb81a",
    ["inline_skates", "skateboard", "ebike"],
    "broad_power",
  ),
  r(
    "volt",
    "Volt",
    "Circuit",
    "gfx_volt_tag",
    "#0b1a3a",
    "#3dc8ff",
    ["inline_skates", "skateboard", "motorcycle"],
    "tall_lean",
  ),
  r(
    "kira",
    "Kira",
    "Gold Ribbon",
    "gfx_kira_tag",
    "#ffd23d",
    "#1ac8c8",
    ["skateboard", "inline_skates"],
    "athletic_compact",
  ),
  r("luna", "Luna", "Moonbeam", "gfx_luna_tag", "#b9a3ff", "#2a2a6e", ["inline_skates"], "petite_youthful"),
  r("vex", "Vex", "Glitch", "gfx_vex_tag", "#3df0ff", "#0b1430", ["cyber_board"], "lanky_masked"),
  r(
    "razor",
    "Razor",
    "Red Slash",
    "gfx_razor_tag",
    "#d7262e",
    "#3a3a3a",
    ["skateboard", "grind_shoes"],
    "athletic_broad",
  ),
  r("jinx", "Jinx", "Smiley", "gfx_jinx_throwup", "#a8ff3d", "#8a2be2", ["inline_skates"], "petite_agile"),
  r(
    "zeno",
    "Zeno",
    "杰诺",
    "zeno_tag",
    "#22a84c",
    "#c8102e",
    ["inline_skates", "skateboard"],
    "muscular_athletic",
    true,
  ),
];

export const findRider = (id: string) => ROSTER.find((c) => c.id === id.toLowerCase());

/** WebDemo sim supports two physics gears: board-likes and blade-likes. Bikes/broomstaff fall back. */
export function simGearFor(g: GearClass): SimGear | null {
  if (g === "skateboard" || g === "cyber_board") return "board";
  if (g === "inline_skates" || g === "grind_shoes") return "blades";
  return null;
}
export function simGears(entry: RosterEntry): SimGear[] {
  const out: SimGear[] = [];
  for (const g of entry.gear) {
    const s = simGearFor(g);
    if (s && !out.includes(s)) out.push(s);
  }
  return out.length ? out : ["board"];
}
/** Next rider in roster order (wraps). */
export function nextRider(id: string): RosterEntry {
  const i = ROSTER.findIndex((c) => c.id === id);
  return ROSTER[(i + 1) % ROSTER.length];
}
/** Gear after pressing "switch gear": cycles only through gear the rider owns. */
export function nextGear(entry: RosterEntry, current: SimGear): SimGear {
  const gears = simGears(entry);
  const i = gears.indexOf(current);
  return gears[(i + 1) % gears.length];
}
/** Gear to use when switching to `entry` while holding `current`. */
export function gearForRider(entry: RosterEntry, current: SimGear): SimGear {
  const gears = simGears(entry);
  return gears.includes(current) ? current : gears[0];
}

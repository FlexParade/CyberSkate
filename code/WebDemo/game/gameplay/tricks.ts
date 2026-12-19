// Trick catalog + selection/landing rules. Mirrors Game/Gameplay/TrickCatalog.*.
export type TrickCategory = "special" | "flip" | "grab" | "spin" | "grind" | "manual" | "wallride";
export type TrickDef = {
  id: string;
  name: string;
  category: TrickCategory;
  baseScore: number;
  difficulty: number;
  clip: string;
  gear: "any" | "board" | "blades";
};

const T = (
  id: string,
  name: string,
  category: TrickCategory,
  baseScore: number,
  difficulty: number,
  clip: string,
  gear: TrickDef["gear"],
): TrickDef => ({ id, name, category, baseScore, difficulty, clip, gear });

export const TRICKS: readonly TrickDef[] = [
  T("ollie", "OLLIE", "special", 100, 1.0, "trick_ollie", "any"),
  T("nollie", "NOLLIE", "special", 120, 1.0, "trick_nollie", "board"),
  T("transfer", "TRANSFER", "special", 150, 1.2, "trick_transfer", "any"),
  T("kickflip", "KICKFLIP", "flip", 200, 1.0, "flip_kickflip", "board"),
  T("heelflip", "HEELFLIP", "flip", 260, 1.0, "flip_heelflip", "board"),
  T("shuvit", "SHUVIT", "flip", 180, 1.0, "flip_shuvit", "board"),
  T("360_flip", "360 FLIP", "flip", 480, 1.0, "flip_360flip", "board"),
  T("laser_flip", "LASER FLIP", "flip", 480, 1.0, "flip_laserflip", "board"),
  T("impossible", "IMPOSSIBLE", "flip", 420, 1.0, "flip_impossible", "board"),
  T("indy", "INDY", "grab", 220, 1.0, "grab_indy", "any"),
  T("melon", "MELON", "grab", 240, 1.0, "grab_melon", "any"),
  T("stalefish", "STALEFISH", "grab", 300, 1.0, "grab_stalefish", "board"),
  T("method", "METHOD", "grab", 320, 1.0, "grab_method", "board"),
  T("japan", "JAPAN", "grab", 350, 1.0, "grab_japan", "any"),
  T("mute_grab", "MUTE GRAB", "grab", 260, 1.0, "grab_mute", "blades"),
  T("spin_180", "180", "spin", 300, 1.0, "spin_180", "any"),
  T("spin_360", "360", "spin", 750, 1.0, "spin_360", "any"),
  T("spin_540", "540", "spin", 1100, 1.0, "spin_540", "any"),
  T("spin_720", "720", "spin", 1500, 1.0, "spin_720", "any"),
  T("grind_5050", "GRIND", "grind", 250, 1.5, "grind_5050", "board"),
  T("boardslide", "BOARDSLIDE", "grind", 280, 1.5, "grind_boardslide", "board"),
  T("crooked", "CROOKED", "grind", 320, 1.6, "grind_crooked", "board"),
  T("smith", "SMITH", "grind", 340, 1.7, "grind_smith", "board"),
  T("soul", "SOUL", "grind", 260, 1.5, "grind_soul", "blades"),
  T("royale", "ROYALE", "grind", 300, 1.6, "grind_royale", "blades"),
  T("makio", "MAKIO", "grind", 340, 1.7, "grind_makio", "blades"),
  T("manual", "MANUAL", "manual", 120, 1.0, "manual_balance", "any"),
  T("nose_manual", "NOSE MANUAL", "manual", 160, 1.1, "manual_nose", "board"),
  T("wallride", "WALL", "wallride", 400, 2.0, "wallride_loop", "any"),
  T("wallie", "WALLIE", "wallride", 300, 1.5, "wallride_wallie", "any"),
];

export const findTrick = (id: string) => TRICKS.find((t) => t.id === id);
export const findTrickByName = (name: string) => TRICKS.find((t) => t.name === name);
const must = (id: string) => findTrick(id) as TrickDef;
const TH = 0.35;

export function selectFlip(steer: number, boost: boolean): TrickDef {
  if (boost) return must(steer > TH ? "laser_flip" : "360_flip");
  if (steer > TH) return must("heelflip");
  if (steer < -TH) return must("shuvit");
  return must("kickflip");
}
export function selectGrab(steer: number, boost: boolean, blades: boolean): TrickDef {
  if (boost) return must(steer > TH || blades ? "japan" : "method");
  if (steer > TH) return must("melon");
  if (steer < -TH) return must(blades ? "mute_grab" : "stalefish");
  return must(blades ? "mute_grab" : "indy");
}
export function selectGrind(steer: number, blades: boolean): TrickDef {
  if (blades) {
    if (steer > TH) return must("royale");
    if (steer < -TH) return must("makio");
    return must("soul");
  }
  if (steer > TH) return must("boardslide");
  if (steer < -TH) return must("crooked");
  return must("grind_5050");
}
export function selectManual(steer: number): TrickDef {
  return must(steer < -TH ? "nose_manual" : "manual");
}

export type SpinResult = { spinId: string; sloppy: boolean };
export function resolveSpin(spinDegrees: number): SpinResult {
  const deg = Math.abs(spinDegrees);
  const wrapped = ((deg % 360) + 360) % 360;
  const toStraight = Math.min(wrapped, 360 - wrapped);
  const toFakie = Math.abs(wrapped - 180);
  const sloppy = deg > 80 && toStraight > 40 && toFakie > 40;
  const r: SpinResult = { spinId: "", sloppy };
  if (sloppy) return r;
  if (deg >= 660 && toStraight <= 40) r.spinId = "spin_720";
  else if (deg >= 300 && toStraight <= 40) r.spinId = "spin_360";
  else if (deg >= 480 && toFakie <= 40) r.spinId = "spin_540";
  else if (deg >= 120 && toFakie <= 40) r.spinId = "spin_180";
  return r;
}

export type LandingResult = { bail: boolean; name: string; base: number };
export function composeLanding(
  pendingName: string,
  pendingBase: number,
  spinDegrees: number,
  popped: boolean,
  speed: number,
): LandingResult {
  const spin = resolveSpin(spinDegrees);
  if (spin.sloppy) return { bail: true, name: "", base: 0 };
  let name = pendingName;
  let base = pendingBase;
  if (spin.spinId) {
    const s = must(spin.spinId);
    name = name ? `${name} ${s.name}` : s.name;
    base += s.baseScore;
  } else if (!name && popped && speed > 6) {
    const o = must("ollie");
    name = o.name;
    base = o.baseScore;
  }
  return { bail: false, name, base };
}

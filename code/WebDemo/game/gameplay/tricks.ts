// Trick catalog + JSRF / ReJet 3-step chain selection & landing rules. Mirrors Game/Gameplay/TrickCatalog.*.
export type TrickCategory =
  | "special"
  | "flip"
  | "grab"
  | "spin"
  | "grind"
  | "manual"
  | "wallride"
  | "ground"
  | "boost";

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
  // Specials / pops
  T("ollie", "OLLIE", "special", 100, 1.0, "trick_ollie", "any"),
  T("nollie", "NOLLIE", "special", 120, 1.0, "trick_nollie", "board"),
  T("transfer", "TRANSFER", "special", 150, 1.2, "trick_transfer", "any"),
  // JSRF / ReJet Ground 3-step rhythmic tricks
  T("unity_spin", "UNITY SPIN", "ground", 160, 1.0, "trick_unity", "blades"),
  T("crossover_hop", "CROSSOVER HOP", "ground", 240, 1.1, "trick_spin360", "blades"),
  T("cyber_360", "CYBER 360", "ground", 340, 1.3, "trick_misty", "blades"),
  T("tail_spin", "TAIL SPIN", "ground", 160, 1.0, "trick_unity", "board"),
  T("heel_twist", "HEEL TWIST", "ground", 240, 1.1, "trick_spin360", "board"),
  T("tokyo_flip", "TOKYO FLIP", "ground", 340, 1.3, "trick_misty", "board"),
  // JSRF Boost Dash trick
  T("boost_dash", "BOOST DASH", "boost", 200, 1.1, "trick_jetstream", "any"),
  // Board flip tricks
  T("kickflip", "KICKFLIP", "flip", 200, 1.0, "flip_kickflip", "board"),
  T("heelflip", "HEELFLIP", "flip", 260, 1.0, "flip_heelflip", "board"),
  T("shuvit", "SHUVIT", "flip", 180, 1.0, "flip_shuvit", "board"),
  T("360_flip", "360 FLIP", "flip", 480, 1.0, "flip_360flip", "board"),
  T("laser_flip", "LASER FLIP", "flip", 480, 1.0, "flip_laserflip", "board"),
  T("impossible", "IMPOSSIBLE", "flip", 420, 1.0, "flip_impossible", "board"),
  // JSRF / ReJet Air inline & signature chain tricks
  T("safety_grab", "SAFETY GRAB", "grab", 280, 1.1, "grab_mute", "blades"),
  T("misty_flip", "MISTY FLIP", "flip", 420, 1.3, "trick_misty", "any"),
  T("bio_540", "BIO 540", "flip", 460, 1.4, "trick_misty", "any"),
  T("flatspin", "FLATSPIN", "spin", 440, 1.3, "trick_unity", "any"),
  T("japan_air", "JAPAN AIR", "grab", 540, 1.5, "grab_japan", "any"),
  T("jet_stream", "JET STREAM", "special", 650, 1.6, "trick_jetstream", "any"),
  // Grabs
  T("indy", "INDY", "grab", 220, 1.0, "grab_indy", "any"),
  T("melon", "MELON", "grab", 240, 1.0, "grab_melon", "any"),
  T("stalefish", "STALEFISH", "grab", 300, 1.0, "grab_stalefish", "board"),
  T("method", "METHOD", "grab", 320, 1.0, "grab_method", "board"),
  T("japan", "JAPAN", "grab", 350, 1.0, "grab_japan", "any"),
  T("mute_grab", "MUTE GRAB", "grab", 260, 1.0, "grab_mute", "blades"),
  // Spins
  T("spin_180", "180", "spin", 300, 1.0, "spin_180", "any"),
  T("spin_360", "360", "spin", 750, 1.0, "spin_360", "any"),
  T("spin_540", "540", "spin", 1100, 1.0, "spin_540", "any"),
  T("spin_720", "720", "spin", 1500, 1.0, "spin_720", "any"),
  // Grinds (board + JSRF inline rail tricks)
  T("grind_5050", "GRIND", "grind", 250, 1.5, "grind_5050", "board"),
  T("boardslide", "BOARDSLIDE", "grind", 280, 1.5, "grind_boardslide", "board"),
  T("crooked", "CROOKED", "grind", 320, 1.6, "grind_crooked", "board"),
  T("smith", "SMITH", "grind", 340, 1.7, "grind_smith", "board"),
  T("noseblunt", "NOSEBLUNT", "grind", 360, 1.7, "grind_crooked", "board"),
  T("soul", "SOUL", "grind", 260, 1.5, "grind_soul", "blades"),
  T("royale", "ROYALE", "grind", 300, 1.6, "grind_royale", "blades"),
  T("makio", "MAKIO", "grind", 340, 1.7, "grind_makio", "blades"),
  T("ufo_grind", "UFO GRIND", "grind", 320, 1.6, "grind_royale", "blades"),
  T("acid_soul", "ACID SOUL", "grind", 360, 1.7, "grind_soul", "blades"),
  T("unity_grind", "UNITY GRIND", "grind", 400, 1.8, "grind_makio", "blades"),
  // Manuals
  T("manual", "MANUAL", "manual", 120, 1.0, "manual_balance", "any"),
  T("nose_manual", "NOSE MANUAL", "manual", 160, 1.1, "manual_nose", "board"),
  // Wallrides
  T("wallride", "WALL", "wallride", 400, 2.0, "wallride_loop", "any"),
  T("wallie", "WALLIE", "wallride", 300, 1.5, "wallride_wallie", "any"),
  T("wall_flip", "WALL FLIP", "wallride", 450, 1.6, "trick_misty", "any"),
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

/** JSRF 3-step ground trick chain (cycles Beat 1 -> Beat 2 -> Beat 3). */
export function selectGroundTrick(chainStep: number, blades: boolean): TrickDef {
  const step = ((chainStep % 3) + 3) % 3;
  if (blades) {
    if (step === 0) return must("unity_spin");
    if (step === 1) return must("crossover_hop");
    return must("cyber_360");
  }
  if (step === 0) return must("tail_spin");
  if (step === 1) return must("heel_twist");
  return must("tokyo_flip");
}

/** JSRF 3-step air trick chain: preserves board Step-0 flips/grabs while escalating into JSRF signature tricks. */
export function selectAirChainTrick(
  chainStep: number,
  steer: number,
  boost: boolean,
  grind: boolean,
  blades: boolean,
): TrickDef {
  const step = Math.max(0, Math.min(2, chainStep));
  if (!blades) {
    if (step === 0) return grind ? selectGrab(steer, boost, false) : selectFlip(steer, boost);
    if (step === 1) return boost ? must("jet_stream") : steer > TH ? must("method") : steer < -TH ? must("impossible") : must("misty_flip");
    return boost ? must("jet_stream") : must("japan_air");
  }
  if (step === 0) {
    if (boost) return must("jet_stream");
    if (steer > TH) return must("melon");
    if (steer < -TH) return must("safety_grab");
    return must("mute_grab");
  }
  if (step === 1) {
    if (boost) return must("jet_stream");
    if (steer > TH) return must("flatspin");
    if (steer < -TH) return must("bio_540");
    return must("misty_flip");
  }
  return boost ? must("jet_stream") : must("japan_air");
}

/** JSRF rail grind trick swap (cycles distinct rail trick poses & boosts combo). */
export function selectRailTrick(chainStep: number, steer: number, blades: boolean): TrickDef {
  const step = ((chainStep % 3) + 3) % 3;
  if (blades) {
    if (step === 0) return must(steer > TH ? "royale" : "ufo_grind");
    if (step === 1) return must(steer < -TH ? "makio" : "acid_soul");
    return must("unity_grind");
  }
  if (step === 0) return must(steer > TH ? "boardslide" : "crooked");
  if (step === 1) return must("smith");
  return must("noseblunt");
}

export function selectBoostTrick(): TrickDef {
  return must("boost_dash");
}

export function selectWallTrick(): TrickDef {
  return must("wall_flip");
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

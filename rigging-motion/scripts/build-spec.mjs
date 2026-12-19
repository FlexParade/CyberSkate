// CyberSkate Pod 4 — Rigging & Skeleton Lead
// Generates the canonical machine-readable rig contract: ../skeleton-spec.json
// Single source of truth for bones, limits, sockets, secondary chains, 11 character
// proportion profiles, NPC variants, 6 gear-class rigs and gear stance/IK profiles.
// Run: node scripts/build-spec.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "..", "skeleton-spec.json");
const D = Math.PI / 180;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const v3 = (x, y, z) => [r6(x), r6(y), r6(z)];
const ID_Q = [0, 0, 0, 1];
function quatZ(deg) { const h = (deg * D) / 2; return [0, 0, r6(Math.sin(h)), r6(Math.cos(h))]; }
const lim = (x, y, z, extra = {}) => ({ order: "XYZ", x, y, z, ...extra });

// ---------------------------------------------------------------------------
// Conventions (LOCKED by docs/VISION_AND_SPECS.md §3): right-handed, Y-up, -Z forward, 1 unit = 1 m.
// Characters: origin at (0,0,0) bottom-centre between soles, facing -Z. Anatomical LEFT = -X.
// ---------------------------------------------------------------------------
const BASE_HEIGHT = 1.75; // Chrom hero, standing (VISION_AND_SPECS)
const HEAD_TOP = 0.34;    // head pivot -> top of hair (Chrom)
const ANKLE_H = 0.06;     // sole -> ankle pivot
const A_POSE_DEG = 40;    // bind/rest pose arm abduction from straight-down

// ---- Core 15 (LOCKED names/parents, VISION_AND_SPECS §4 Pod 4) ------------
const core = [
  { name: "root", parent: null, t: v3(0, 0, 0), deform: false, region: "root" },
  { name: "hips", parent: "root", t: v3(0, 0.82, 0), region: "torso" },
  { name: "chest", parent: "hips", t: v3(0, 0.13, 0), region: "torso" },
  { name: "head", parent: "chest", t: v3(0, 0.46, 0), region: "head" },
  { name: "armL", parent: "chest", t: v3(-0.355, 0.31, -0.03), q: quatZ(-A_POSE_DEG), region: "arm", side: "L" },
  { name: "forearmL", parent: "armL", t: v3(0, -0.31, 0), region: "arm", side: "L" },
  { name: "handL", parent: "forearmL", t: v3(0, -0.275, 0), region: "hand", side: "L", length: 0.1 },
  { name: "armR", parent: "chest", t: v3(0.355, 0.31, -0.03), q: quatZ(A_POSE_DEG), region: "arm", side: "R" },
  { name: "forearmR", parent: "armR", t: v3(0, -0.31, 0), region: "arm", side: "R" },
  { name: "handR", parent: "forearmR", t: v3(0, -0.275, 0), region: "hand", side: "R", length: 0.1 },
  { name: "thighL", parent: "hips", t: v3(-0.125, -0.02, 0), region: "leg", side: "L" },
  { name: "shinL", parent: "thighL", t: v3(0, -0.385, 0), region: "leg", side: "L" },
  { name: "shoeL", parent: "shinL", t: v3(0, -0.355, 0), region: "foot", side: "L", length: 0.16 },
  { name: "thighR", parent: "hips", t: v3(0.125, -0.02, 0), region: "leg", side: "R" },
  { name: "shinR", parent: "thighR", t: v3(0, -0.385, 0), region: "leg", side: "R" },
  { name: "shoeR", parent: "shinR", t: v3(0, -0.355, 0), region: "foot", side: "R", length: 0.16 },
];
// NOTE: 16 entries above = root + 15 deforming/animated bones. VISION_AND_SPECS counts
// "15-bone" as hips..shoeR + root listed in the tree; we keep all 16 names exactly.

// ---- Extended additive leaf tier (never re-parents a core bone) ----------
const extended = [];
for (const s of ["L", "R"]) {
  const sx = s === "L" ? -1 : 1;
  extended.push(
    { name: `forearmTwist${s}`, parent: `forearm${s}`, t: v3(0, -0.1375, 0), region: "arm", side: s, helper: "twist", length: 0.1375,
      driver: { source: `hand${s}`, axis: "y", weight: 0.5 } },
    { name: `fingers${s}`, parent: `hand${s}`, t: v3(0, -0.09, 0), region: "hand", side: s, length: 0.08 },
    { name: `thumb${s}`, parent: `hand${s}`, t: v3(sx * -0.02, -0.03, -0.035), region: "hand", side: s, length: 0.05 },
    { name: `toe${s}`, parent: `shoe${s}`, t: v3(0, -0.04, -0.12), region: "foot", side: s, length: 0.07 },
  );
}

// ---- Joint limits (degrees, local Euler order XYZ, frame = canonical -Z forward) ----
// Sign guide (canonical): +X on thigh/arm = flex forward (toward -Z); -X on shin = knee bend;
// +X on forearm = elbow flex; L side abduction = -Z, R side abduction = +Z.
function limitsFor(name) {
  const s = name.endsWith("L") ? "L" : name.endsWith("R") ? "R" : "";
  const m = s === "R" ? -1 : 1; // mirror Y/Z for right side
  const mz = (a, b) => (m === 1 ? [a, b] : [-b, -a]);
  const base = name.replace(/[LR]$/, "");
  switch (base) {
    case "root": return null; // free (driven by sim)
    case "hips": return lim([-70, 70], [-90, 90], [-60, 60], { swingDeg: 75, twistDeg: 90 });
    case "chest": return lim([-45, 60], [-60, 60], [-40, 40], { swingDeg: 60, twistDeg: 60 });
    case "head": return lim([-50, 60], [-80, 80], [-40, 40], { swingDeg: 60, twistDeg: 80 });
    case "arm": return lim([-60, 170], [-90, 90], mz(-150, 30), { swingDeg: 160, twistDeg: 90 });
    case "forearm": return lim([0, 150], [-80, 80], [-5, 5], { hinge: "x", twistDeg: 80 });
    case "forearmTwist": return lim([0, 0], [-60, 60], [0, 0], { twistDeg: 60 });
    case "hand": return lim([-70, 80], mz(-25, 25), mz(-35, 35), { swingDeg: 80, twistDeg: 25 });
    case "fingers": return lim([0, 100], [0, 0], [-10, 10], { hinge: "x" });
    case "thumb": return lim([-10, 60], mz(-30, 30), mz(-40, 20));
    case "thigh": return lim([-45, 125], [-45, 45], mz(-60, 30), { swingDeg: 125, twistDeg: 45 });
    case "shin": return lim([-150, 0], [-5, 5], [-5, 5], { hinge: "x" });
    case "shoe": return lim([-50, 45], mz(-25, 25), mz(-30, 30), { swingDeg: 50, twistDeg: 25 });
    case "toe": return lim([-30, 60], [0, 0], [0, 0], { hinge: "x" });
    default: return null;
  }
}

// ---- Secondary chain templates (cloth / hair / accessories) -----------------
// start: in parent-bone local space for Chrom-base proportions; dir: unit-ish rest direction.
const spring = (stiffness, damping, gravity, drag, maxAngleDeg, extra = {}) =>
  ({ stiffness, damping, gravity, drag, maxAngleDeg, windInfluence: 0.3, ...extra });
const legColliders = ["thighL", "thighR", "shinL", "shinR", "hips"];
const torsoColliders = ["chest", "hips", "head"];
const T = (id, kind, chains, desc) => ({ id, kind, description: desc, chains });
const C = (prefix, parent, start, dir, count, segLen, sp, colliders = torsoColliders) =>
  ({ prefix, parent, start, dir, count, segmentLength: segLen, spring: sp, colliders });

const templates = [
  T("hair_ponytail_high", "hair", [C("hairTail", "head", v3(0, 0.3, 0.1), [0, -0.35, 1], 4, 0.09, spring(0.35, 0.55, 0.6, 0.35, 55))], "High ponytail (Kira, Inferno)"),
  T("hair_twintails", "hair", [
    C("hairTwinL", "head", v3(-0.13, 0.26, 0.05), [-0.4, -1, 0.2], 3, 0.08, spring(0.45, 0.6, 0.5, 0.3, 45)),
    C("hairTwinR", "head", v3(0.13, 0.26, 0.05), [0.4, -1, 0.2], 3, 0.08, spring(0.45, 0.6, 0.5, 0.3, 45)),
  ], "Spiky twin tails (Jinx)"),
  T("hair_spiky_fringe", "hair", [C("hairFringe", "head", v3(0, 0.3, -0.12), [0, 0.3, -1], 2, 0.05, spring(0.85, 0.7, 0.1, 0.2, 15))], "Stiff spiky bangs (Razor, Volt, Chrom, Jinx)"),
  T("hair_locs", "hair", ["A", "B", "C", "D", "E"].map((k, i) => {
    const a = (-60 + i * 30) * D;
    return C(`hairLoc${k}`, "head", v3(Math.sin(a) * 0.13, 0.22, Math.cos(a) * 0.1), [Math.sin(a) * 0.3, -1, Math.cos(a) * 0.4], 3, 0.08, spring(0.4, 0.55, 0.7, 0.3, 50));
  }), "Five shoulder-length locs with gold cuffs (Blaze)"),
  T("hair_braids", "hair", [
    C("hairBraidL", "head", v3(-0.08, 0.16, 0.12), [-0.2, -1, 0.35], 4, 0.08, spring(0.4, 0.6, 0.75, 0.3, 50)),
    C("hairBraidR", "head", v3(0.08, 0.16, 0.12), [0.2, -1, 0.35], 4, 0.08, spring(0.4, 0.6, 0.75, 0.3, 50)),
  ], "Two braids with gold cuffs (Talia)"),
  T("hair_long_back", "hair", [C("hairBack", "head", v3(0, 0.2, 0.13), [0, -1, 0.3], 3, 0.09, spring(0.45, 0.6, 0.65, 0.3, 45))], "Long back hair under hat (Witch)"),
  T("hair_wild_mane", "hair", [
    C("hairManeL", "head", v3(-0.12, 0.24, 0.08), [-0.5, -0.4, 1], 2, 0.07, spring(0.5, 0.55, 0.4, 0.35, 40)),
    C("hairManeR", "head", v3(0.12, 0.24, 0.08), [0.5, -0.4, 1], 2, 0.07, spring(0.5, 0.55, 0.4, 0.35, 40)),
  ], "Wild flowing side strands (Inferno)"),
  T("hair_short_wavy", "hair", [C("hairBangs", "head", v3(0, 0.27, -0.11), [0, -0.6, -1], 2, 0.045, spring(0.7, 0.7, 0.3, 0.25, 20))], "Short wavy bob bangs (Luna)"),
  T("hat_witch_tip", "accessory", [C("hatTip", "head", v3(0, 0.42, 0.02), [0, 1, 0.45], 3, 0.09, spring(0.55, 0.6, 0.35, 0.4, 40))], "Wide-brim witch hat cone tip (Witch) — brim is rigid via socket_hat"),
  T("headphone_ears", "accessory", [
    C("catEarL", "head", v3(-0.1, 0.33, 0), [-0.3, 1, 0], 1, 0.05, spring(0.9, 0.8, 0.05, 0.1, 10)),
    C("catEarR", "head", v3(0.1, 0.33, 0), [0.3, 1, 0], 1, 0.05, spring(0.9, 0.8, 0.05, 0.1, 10)),
  ], "Cat-ear headphones wobble (Luna)"),
  T("hood_back", "cloth", [C("hood", "chest", v3(0, 0.44, 0.12), [0, -0.4, 1], 2, 0.08, spring(0.6, 0.65, 0.5, 0.3, 30))], "Down hood (Vex, Witch, Blaze, Jinx, Luna, Razor)"),
  T("coat_long", "cloth", [
    C("coatBackL", "hips", v3(-0.09, 0.02, 0.13), [-0.15, -1, 0.15], 4, 0.13, spring(0.3, 0.5, 0.8, 0.45, 70), legColliders),
    C("coatBackR", "hips", v3(0.09, 0.02, 0.13), [0.15, -1, 0.15], 4, 0.13, spring(0.3, 0.5, 0.8, 0.45, 70), legColliders),
    C("coatFrontL", "hips", v3(-0.12, 0.02, -0.12), [-0.1, -1, -0.12], 3, 0.13, spring(0.35, 0.5, 0.8, 0.45, 70), legColliders),
    C("coatFrontR", "hips", v3(0.12, 0.02, -0.12), [0.1, -1, -0.12], 3, 0.13, spring(0.35, 0.5, 0.8, 0.45, 70), legColliders),
    C("coatCollar", "chest", v3(0, 0.42, 0.06), [0, 1, 0.3], 1, 0.08, spring(0.9, 0.8, 0.1, 0.2, 15)),
  ], "Long open/high-collar coat (Witch, Volt, Chrom)"),
  T("coat_tails_split", "cloth", [
    C("coatTailL", "hips", v3(-0.07, 0.0, 0.13), [-0.1, -1, 0.25], 4, 0.12, spring(0.25, 0.45, 0.8, 0.5, 80), legColliders),
    C("coatTailR", "hips", v3(0.07, 0.0, 0.13), [0.1, -1, 0.25], 4, 0.12, spring(0.25, 0.45, 0.8, 0.5, 80), legColliders),
  ], "Long split white/teal/gold coat-tails (Kira)"),
  T("poncho_asymmetric", "cloth", [
    C("ponchoFront", "chest", v3(0, 0.25, -0.15), [0, -1, -0.2], 3, 0.11, spring(0.35, 0.5, 0.75, 0.45, 60)),
    C("ponchoBack", "chest", v3(0, 0.3, 0.15), [0, -1, 0.2], 3, 0.11, spring(0.35, 0.5, 0.75, 0.45, 60)),
    C("ponchoL", "chest", v3(-0.25, 0.32, 0), [-0.6, -1, 0], 4, 0.11, spring(0.3, 0.5, 0.75, 0.45, 70)),
    C("ponchoR", "chest", v3(0.25, 0.32, 0), [0.6, -1, 0], 2, 0.11, spring(0.4, 0.5, 0.75, 0.45, 55)),
  ], "Asymmetric tech poncho, long left drape (Vex)"),
  T("cape_tattered", "cloth", [
    C("capeL", "chest", v3(-0.14, 0.38, 0.13), [-0.15, -1, 0.2], 4, 0.14, spring(0.2, 0.4, 0.85, 0.55, 85)),
    C("capeC", "chest", v3(0, 0.38, 0.14), [0, -1, 0.2], 4, 0.14, spring(0.2, 0.4, 0.85, 0.55, 85)),
    C("capeR", "chest", v3(0.14, 0.38, 0.13), [0.15, -1, 0.2], 4, 0.14, spring(0.2, 0.4, 0.85, 0.55, 85)),
    C("scarfTail", "chest", v3(0.06, 0.42, 0.08), [0.3, -0.3, 1], 3, 0.1, spring(0.2, 0.4, 0.5, 0.6, 85)),
  ], "Tattered crimson cape + scarf tail (Inferno)"),
  T("skirt_pleated", "cloth", ["F", "FL", "BL", "B", "BR", "FR"].map((k) => {
    const ang = { F: 180, FL: 240, BL: 300, B: 0, BR: 60, FR: 120 }[k] * D; // 0 = back(+Z)
    const sx = Math.sin(ang), sz = Math.cos(ang);
    return C(`skirt${k}`, "hips", v3(sx * 0.15, -0.02, sz * 0.12), [sx * 0.35, -1, sz * 0.35], 2, 0.11, spring(0.5, 0.6, 0.7, 0.35, 50), legColliders);
  }), "Lavender pleated skirt ring, 6 chains (Luna)"),
  T("chains_wallet", "accessory", [
    C("chainL", "hips", v3(-0.16, -0.03, 0.03), [-0.1, -1, 0.3], 3, 0.06, spring(0.15, 0.35, 1.0, 0.2, 80), legColliders),
    C("chainR", "hips", v3(0.16, -0.03, 0.03), [0.1, -1, 0.3], 3, 0.06, spring(0.15, 0.35, 1.0, 0.2, 80), legColliders),
  ], "Hanging jean chains (Razor)"),
  T("chains_necklace", "accessory", [C("chainNeck", "chest", v3(0, 0.38, -0.1), [0, -1, -0.25], 2, 0.07, spring(0.3, 0.45, 0.9, 0.2, 45))], "Silver neck chains (Blaze)"),
  T("hoodie_oversized_hem", "cloth", [
    C("hoodieHemF", "hips", v3(0, 0.1, -0.15), [0, -1, -0.15], 1, 0.08, spring(0.55, 0.6, 0.6, 0.3, 30), legColliders),
    C("hoodieHemB", "hips", v3(0, 0.1, 0.15), [0, -1, 0.15], 1, 0.08, spring(0.55, 0.6, 0.6, 0.3, 30), legColliders),
  ], "Oversized hoodie hem flap (Luna)"),
  T("puffer_hood_drawstrings", "accessory", [
    C("drawstringL", "chest", v3(-0.05, 0.38, -0.13), [0, -1, -0.1], 2, 0.05, spring(0.2, 0.4, 1.0, 0.2, 70)),
    C("drawstringR", "chest", v3(0.05, 0.38, -0.13), [0, -1, -0.1], 2, 0.05, spring(0.2, 0.4, 1.0, 0.2, 70)),
  ], "Hood drawstrings (Blaze puffer, Jinx hoodie)"),
  T("hair_locs_split_shoulder", "hair", [
    ...["A", "B", "C"].map((k, i) => { const a = (-80 + i * 30) * D; return C(`hairLocL${k}`, "head", v3(Math.sin(a) * 0.14, 0.2, Math.cos(a) * 0.1), [Math.sin(a) * 0.35, -1, Math.cos(a) * 0.35], 3, 0.085, spring(0.38, 0.55, 0.75, 0.3, 55)); }),
    ...["A", "B", "C"].map((k, i) => { const a = (80 - i * 30) * D; return C(`hairLocR${k}`, "head", v3(Math.sin(a) * 0.14, 0.2, Math.cos(a) * 0.1), [Math.sin(a) * 0.35, -1, Math.cos(a) * 0.35], 3, 0.085, spring(0.38, 0.55, 0.75, 0.3, 55)); }),
  ], "Split-dyed shoulder-length locs: L = platinum-white set, R = black-red set (Zeno) — material split follows the L/R bone sets"),
  T("cargo_straps", "accessory", [
    C("strapL", "hips", v3(-0.17, -0.06, -0.02), [-0.1, -1, 0], 2, 0.07, spring(0.25, 0.45, 0.9, 0.25, 60), legColliders),
    C("strapR", "hips", v3(0.17, -0.06, -0.02), [0.1, -1, 0], 2, 0.07, spring(0.25, 0.45, 0.9, 0.25, 60), legColliders),
  ], "Dangling cargo-pant tech straps (Zeno)"),
  T("vest_hem", "cloth", [C("vestHemB", "chest", v3(0, 0.02, 0.14), [0, -1, 0.2], 1, 0.08, spring(0.6, 0.6, 0.5, 0.3, 25))], "Studded/armored vest back hem (Razor, Inferno)"),
];

// ---- Character proportion profiles (12 official incl. Zeno #12, CHARACTER_ROSTER_SPECS.md) ----
// Values are Rigging-proposed archetypes (roster doc gives no numeric proportions); pending GD/Modeler sign-off.
// heightM: standing to hair top. Multipliers are applied AFTER uniform height scaling.
const P = (id, name, archetype, heightM, shoulderWidth, hipWidth, armLength, legLength, headScale, chains, gear, vfx, notes) =>
  ({ id, name, archetype, glb: `Assets/characters/${id}.glb`, proportions: { heightM, shoulderWidth, hipWidth, armLength, legLength, headScale }, secondaryChains: chains, gear, vfxSockets: vfx, notes });
const characters = [
  P("chrom", "Chrom", "hero_balanced", 1.75, 1.0, 1.0, 1.0, 1.0, 1.0, ["hair_spiky_fringe", "coat_long"], ["inline_skates", "cyber_board", "motorcycle"], [], "Hero reference rig = base proportions. Knee guards via socket_knee_L/R. Nose bandage = skin."),
  P("jinx", "Jinx", "petite_agile", 1.6, 0.92, 0.98, 0.98, 1.02, 1.06, ["hair_twintails", "hair_spiky_fringe", "hood_back", "puffer_hood_drawstrings"], ["inline_skates"], ["socket_face"], "Visor on socket_face; cropped hoodie hood chain."),
  P("razor", "Razor", "athletic_broad", 1.8, 1.08, 1.0, 1.02, 1.0, 0.98, ["hair_spiky_fringe", "hood_back", "chains_wallet", "vest_hem"], ["skateboard", "grind_shoes"], [], "Red/black skate boots (grind_shoes profile for boot grinds)."),
  P("vex", "Vex", "lanky_masked", 1.78, 1.0, 0.96, 1.05, 1.04, 0.97, ["hood_back", "poncho_asymmetric"], ["cyber_board"], ["socket_face", "socket_vfx_eyes"], "Mask on socket_face; glowing cyan eyes VFX."),
  P("witch", "Witch", "slender_longlegged", 1.7, 0.94, 1.02, 0.98, 1.05, 1.0, ["hair_long_back", "hat_witch_tip", "hood_back", "coat_long"], ["skateboard", "inline_skates", "broomstaff"], [], "Broom-tail skateboard uses skateboard rig + boardBristles chain; riding broomstaff."),
  P("kira", "Kira", "athletic_compact", 1.66, 0.94, 1.0, 0.98, 1.04, 1.03, ["hair_ponytail_high", "coat_tails_split"], ["skateboard", "inline_skates"], [], "Gold ribbon on ponytail root (hairTail01)."),
  P("volt", "Volt", "tall_lean", 1.82, 1.02, 0.98, 1.03, 1.03, 0.97, ["hair_spiky_fringe", "coat_long"], ["inline_skates", "skateboard", "motorcycle"], ["socket_vfx_hand_L", "socket_vfx_hand_R"], "Glowing glove cuffs (wrist VFX on hand sockets)."),
  P("blaze", "Blaze", "broad_power", 1.8, 1.1, 1.02, 1.02, 0.98, 0.98, ["hair_locs", "hood_back", "chains_necklace", "puffer_hood_drawstrings"], ["inline_skates", "skateboard", "ebike"], ["socket_vfx_hand_L", "socket_vfx_hand_R"], "Golden lightning hand VFX."),
  P("talia", "Talia", "athletic_balanced", 1.7, 0.96, 1.02, 1.0, 1.02, 1.0, ["hair_braids"], ["inline_skates", "skateboard", "motorcycle", "ebike", "grind_shoes"], ["socket_vfx_aura", "socket_wrist_L"], "Silver watch on socket_wrist_L; electric blue aura."),
  P("inferno", "Inferno", "athletic_armored", 1.78, 1.06, 1.0, 1.02, 1.01, 0.99, ["hair_ponytail_high", "hair_wild_mane", "cape_tattered", "vest_hem"], ["inline_skates", "skateboard", "motorcycle"], ["socket_vfx_aura", "socket_vfx_eyes", "socket_vfx_hand_L", "socket_vfx_hand_R"], "Armored knee guards via socket_knee_L/R; fiery aura."),
  P("luna", "Luna", "petite_youthful", 1.58, 0.9, 0.98, 0.96, 0.98, 1.08, ["hair_short_wavy", "headphone_ears", "hood_back", "hoodie_oversized_hem", "skirt_pleated"], ["inline_skates"], ["socket_headphones"], "Cat-ear headphones on socket_headphones + catEar chains."),
  P("zeno", "Zeno (杰诺)", "muscular_athletic", 1.83, 1.12, 1.02, 1.03, 1.0, 0.97, ["hair_locs_split_shoulder", "cargo_straps"], ["inline_skates", "skateboard"], ["socket_vfx_eyes"], "Character #12. Muscular build (wider shoulders/chest proxy); sleeveless tank = no cloth chain; glowing ice-blue eyes VFX; no weapon socket needed."),
];
const npcVariants = [
  { id: "npc_police_enforcer", basis: "core+extended", proportions: { heightM: 1.84, shoulderWidth: 1.14, hipWidth: 1.04, armLength: 1.0, legLength: 0.98, headScale: 0.95 }, secondaryChains: [], sockets: ["socket_police_badge", "socket_police_radio", "socket_baton", "socket_face"], clips: ["npc_idle", "npc_walk", "police_chase_run"], notes: "Heavier gait; visor on socket_face. No cloth sim (perf budget ≤6k tris)." },
  { id: "npc_rival_skater", basis: "core+extended", proportions: { heightM: 1.76, shoulderWidth: 1.0, hipWidth: 1.0, armLength: 1.0, legLength: 1.0, headScale: 1.0 }, secondaryChains: ["hood_back"], sockets: ["socket_board", "socket_spraycan_R", "socket_hat"], clips: ["npc_idle", "push_skate", "cruise"], notes: "Shares rider gear profiles (skateboard/inline_skates)." },
  { id: "npc_civilian", basis: "core", proportions: { heightM: 1.72, shoulderWidth: 1.0, hipWidth: 1.0, armLength: 1.0, legLength: 1.0, headScale: 1.0 }, secondaryChains: [], sockets: ["socket_hat", "socket_accessory_back"], clips: ["npc_idle", "npc_walk", "npc_panic_run"], notes: "Core 16 only; extended tier optional (LOD)." },
];

// ---- Character sockets ----------------------------------------------------------
const S = (name, parent, t, q = ID_Q, extra = {}) => ({ name, parent, translation: t, rotation: q, ...extra });
const sockets = [
  // LOCKED 6 (OutfitSlot.h / VISION_AND_SPECS). socket_board translation: see RIG_SPEC.md §5 note.
  S("socket_board", "root", v3(0, 0, -0.06), ID_Q, { locked: true, use: "skateboard/cyber_board ride anchor; board_root snaps here (board origin = wheel contact, Y=0)" }),
  S("socket_blade_L", "shoeL", v3(0, -ANKLE_H, -0.05), ID_Q, { locked: true, use: "inline_skates / grind_shoes / heelys left boot root (at sole)" }),
  S("socket_blade_R", "shoeR", v3(0, -ANKLE_H, -0.05), ID_Q, { locked: true, use: "inline_skates / grind_shoes / heelys right boot root (at sole)" }),
  S("socket_spraycan_R", "handR", v3(0, -0.07, -0.02), ID_Q, { locked: true, use: "spray can, nozzle along -Y of hand" }),
  S("socket_hat", "head", v3(0, 0.3, 0), ID_Q, { locked: true, use: "hats/helmets/witch hat brim; Y-up" }),
  S("socket_jacket", "chest", v3(0, 0.2, 0), ID_Q, { locked: true, use: "rigid jacket parts (collars, pads); skinned jackets use chest weights" }),
  S("socket_accessory_back", "chest", v3(0, 0.22, 0.16), ID_Q, { locked: true, use: "backpack / tank / board-on-back / broom-on-back" }),
  // v1.1/v1.3.1 mandatory roster sockets (VISION_AND_SPECS: 14 mandatory total)
  S("socket_vehicle", "root", v3(0, 0, 0), ID_Q, { locked: true, use: "motorcycle/ebike bike_root anchor (rider root == bike root while seated; rider hips -> seat via socket_seat)" }),
  S("socket_broomstaff", "root", v3(0, 0.76, 0), ID_Q, { locked: true, use: "Witch broomstaff saddle anchor while riding (straddle); carry/holster use socket_broom_carry/socket_broom_back" }),
  S("socket_grind_L", "shoeL", v3(0, -ANKLE_H, -0.03), ID_Q, { locked: true, use: "grind contact (soap plate / soul plate / H-block) left — aligned to rail by footPlanting" }),
  S("socket_grind_R", "shoeR", v3(0, -ANKLE_H, -0.03), ID_Q, { locked: true, use: "grind contact right" }),
  // Extended
  S("socket_spraycan_L", "handL", v3(0, -0.07, -0.02)),
  S("socket_grip_L", "handL", v3(0, -0.085, -0.01), ID_Q, { use: "palm grip point: board grab, handlebar, broom" }),
  S("socket_grip_R", "handR", v3(0, -0.085, -0.01), ID_Q, { use: "palm grip point: board grab, handlebar, broom" }),
  S("socket_board_carry", "handR", v3(0.04, -0.09, 0), quatZ(90), { use: "board carried at side (truck in hand)" }),
  S("socket_board_back", "chest", v3(0, 0.2, 0.2), ID_Q, { use: "board strapped to back" }),
  S("socket_broom_back", "chest", v3(0, 0.22, 0.19), quatZ(35), { use: "Witch broomstaff holstered diagonally" }),
  S("socket_broom_carry", "handR", v3(0, -0.085, -0.01), ID_Q, { use: "Witch broomstaff carried in right hand" }),
  S("socket_face", "head", v3(0, 0.16, -0.14), ID_Q, { use: "visor/mask/glasses (Jinx, Vex, police)" }),
  S("socket_headphones", "head", v3(0, 0.2, 0), ID_Q, { use: "Luna cat-ear headphones" }),
  S("socket_vfx_eyes", "head", v3(0, 0.16, -0.13)),
  S("socket_vfx_hand_L", "handL", v3(0, -0.05, 0), ID_Q, { locked: true, use: "v1.1 mandatory VFX socket" }),
  S("socket_vfx_hand_R", "handR", v3(0, -0.05, 0), ID_Q, { locked: true, use: "v1.1 mandatory VFX socket" }),
  S("socket_vfx_aura", "chest", v3(0, 0.15, 0), ID_Q, { locked: true, use: "v1.1 mandatory VFX socket" }),
  S("socket_wrist_L", "forearmL", v3(0, -0.26, 0), ID_Q, { use: "watch / cuff" }),
  S("socket_hip_L", "hips", v3(-0.17, -0.02, 0)),
  S("socket_hip_R", "hips", v3(0.17, -0.02, 0), ID_Q, { use: "spray-can holster" }),
  S("socket_knee_L", "shinL", v3(0, -0.02, -0.06)),
  S("socket_knee_R", "shinR", v3(0, -0.02, -0.06)),
  S("socket_seat", "hips", v3(0, -0.06, 0.02), ID_Q, { use: "sit-bone contact; aligned to bike seat / broom saddle" }),
  S("socket_camera_target", "head", v3(0, 0.1, 0)),
  S("socket_police_badge", "chest", v3(-0.1, 0.3, -0.13)),
  S("socket_police_radio", "chest", v3(0.13, 0.36, -0.1)),
  S("socket_baton", "hips", v3(0.18, 0, 0.04)),
];

// ---- Gear rigs (6 classes + ebike variant). All face -Z (nose/front = -Z). ---------
const G = (name, parent, t, extra = {}) => ({ name, parent, t, ...extra });
const deckTop = 0.115;
const gearRigs = {
  skateboard: {
    glb: "gear_skateboard_<id>.glb", origin: "deck centre bottom at wheel contact, Y=0",
    bones: [
      G("board_root", null, v3(0, 0, 0)), G("deck", "board_root", v3(0, 0.09, 0), { flipPivot: true }),
      G("deck_nose", "deck", v3(0, 0.025, -0.47)), G("deck_tail", "deck", v3(0, 0.025, 0.47)),
      G("truck_f", "deck", v3(0, -0.03, -0.24)), G("truck_b", "deck", v3(0, -0.03, 0.24)),
      G("wheel_fl", "truck_f", v3(-0.11, -0.025, 0)), G("wheel_fr", "truck_f", v3(0.11, -0.025, 0)),
      G("wheel_bl", "truck_b", v3(-0.11, -0.025, 0)), G("wheel_br", "truck_b", v3(0.11, -0.025, 0)),
    ],
    optionalChains: [{ prefix: "boardBristles", parent: "deck_tail", count: 2, segmentLength: 0.08, for: "witch broom-tail skateboard" }],
    contacts: { deckTopY: deckTop, wheelRadius: 0.045, wheelbase: 0.48, track: 0.22, grindPoints: ["truck_f", "truck_b"] },
  },
  cyber_board: {
    glb: "gear_cyberboard_<id>.glb", origin: "deck centre bottom at hover/ground contact, Y=0",
    bones: [
      G("board_root", null, v3(0, 0, 0)), G("deck", "board_root", v3(0, 0.2, 0), { flipPivot: true }),
      G("deck_nose", "deck", v3(0, 0.025, -0.5)), G("deck_tail", "deck", v3(0, 0.025, 0.5)),
      G("thruster_fl", "deck", v3(-0.13, -0.03, -0.3)), G("thruster_fr", "deck", v3(0.13, -0.03, -0.3)),
      G("thruster_bl", "deck", v3(-0.13, -0.03, 0.3)), G("thruster_br", "deck", v3(0.13, -0.03, 0.3)),
      G("fin_l", "deck", v3(-0.17, 0, 0.1)), G("fin_r", "deck", v3(0.17, 0, 0.1)),
      G("wheel_1", "deck", v3(0, -0.15, -0.36)), G("wheel_2", "deck", v3(0, -0.15, -0.12)), G("wheel_3", "deck", v3(0, -0.15, 0.12)), G("wheel_4", "deck", v3(0, -0.15, 0.36)),
    ],
    contacts: { deckTopY: 0.225, hoverHeight: 0.2, hoverBobAmp: 0.012, wheelRadius: 0.05, grindPoints: ["wheel_1", "wheel_4"], note: "multi-wheel variant (Chrom) uses wheel_1..4 in grind/landing; hover variant (Vex) hides wheels" },
  },
  inline_skates: {
    glb: "gear_inline_skates.glb", origin: "per skate: boot root at sole centre (attaches to socket_blade_L/R)",
    bones: ["l", "r"].flatMap((s) => [
      G(`skate_${s}_root`, null, v3(0, 0, 0)), G(`skate_${s}_boot`, `skate_${s}_root`, v3(0, 0.0, 0)),
      G(`skate_${s}_cuff`, `skate_${s}_boot`, v3(0, 0.16, 0.03), { driver: { source: `shin${s.toUpperCase()}`, mode: "copyRotation", weight: 0.6 } }),
      G(`skate_${s}_frame`, `skate_${s}_root`, v3(0, -0.04, 0)),
      ...[1, 2, 3, 4].map((i) => G(`skate_${s}_wheel_${i}`, `skate_${s}_frame`, v3(0, -0.035, -0.135 + (i - 1) * 0.09))),
      G(`skate_${s}_soulplate`, `skate_${s}_frame`, v3(0, 0.0, 0.0)),
    ]),
    contacts: { soleLift: 0.111, wheelRadius: 0.036, frameLength: 0.27, grindPoints: ["skate_l_soulplate", "skate_r_soulplate"], note: "rider root raised by soleLift (wheels+frame); hips stay ~0.82+0.11" },
  },
  grind_shoes: {
    glb: "gear_grind_shoes_<id>.glb", origin: "per shoe: sole centre (attaches to socket_blade_L/R)",
    bones: ["l", "r"].flatMap((s) => [
      G(`gshoe_${s}_root`, null, v3(0, 0, 0)), G(`gshoe_${s}_plate`, `gshoe_${s}_root`, v3(0, 0.005, 0.0)),
      G(`gshoe_${s}_heelwheel`, `gshoe_${s}_root`, v3(0, 0.02, 0.09)),
    ]),
    contacts: { soleLift: 0.015, plateHalfLength: 0.045, grindPoints: ["gshoe_l_plate", "gshoe_r_plate"], note: "soap/grind plate at arch; heelys variant rolls on gshoe_*_heelwheel" },
  },
  motorcycle: {
    glb: "gear_motorcycle_<id>.glb", origin: "between wheel contacts, Y=0",
    bones: [
      G("bike_root", null, v3(0, 0, 0)), G("frame", "bike_root", v3(0, 0.55, 0), { leanPivotY: 0 }),
      G("fork", "frame", v3(0, 0.25, -0.55)), G("handlebar", "fork", v3(0, 0.22, 0.05)),
      G("grip_l", "handlebar", v3(-0.34, 0.02, 0.06)), G("grip_r", "handlebar", v3(0.34, 0.02, 0.06)),
      G("wheel_front", "fork", v3(0, -0.47, -0.18)), G("swingarm", "frame", v3(0, -0.12, 0.25)),
      G("wheel_rear", "swingarm", v3(0, -0.1, 0.45)), G("seat", "frame", v3(0, 0.27, 0.22)),
      G("peg_l", "frame", v3(-0.2, -0.2, 0.18)), G("peg_r", "frame", v3(0.2, -0.2, 0.18)), G("kickstand", "frame", v3(-0.15, -0.3, 0.1)),
    ],
    contacts: { wheelRadius: 0.33, seatHeight: 0.82, maxLeanDeg: 50 },
  },
  ebike: {
    variantOf: "motorcycle", glb: "gear_ebike_<id>.glb", origin: "between wheel contacts, Y=0",
    bones: [
      G("bike_root", null, v3(0, 0, 0)), G("frame", "bike_root", v3(0, 0.45, 0)),
      G("fork", "frame", v3(0, 0.25, -0.45)), G("handlebar", "fork", v3(0, 0.2, 0.03)),
      G("grip_l", "handlebar", v3(-0.3, 0.02, 0.05)), G("grip_r", "handlebar", v3(0.3, 0.02, 0.05)),
      G("wheel_front", "fork", v3(0, -0.39, -0.12)), G("swingarm", "frame", v3(0, -0.1, 0.2)),
      G("wheel_rear", "swingarm", v3(0, -0.06, 0.32)), G("seat", "frame", v3(0, 0.33, 0.18)),
      G("crank", "frame", v3(0, -0.17, 0.02)), G("pedal_l", "crank", v3(-0.12, -0.17, 0)), G("pedal_r", "crank", v3(0.12, 0.17, 0)),
      G("peg_l", "frame", v3(-0.12, -0.34, 0.05)), G("peg_r", "frame", v3(0.12, -0.34, 0.05)), G("kickstand", "frame", v3(-0.12, -0.25, 0.1)),
    ],
    contacts: { wheelRadius: 0.3, seatHeight: 0.78, maxLeanDeg: 45, note: "BMX-style (Blaze/Talia). Feet on pedals (crank-driven) or pegs (stunt)." },
  },
  broomstaff: {
    glb: "gear_broomstaff_witch.glb", origin: "staff centre, Y=0 when ridden at saddle height via socket_seat",
    bones: [
      G("broom_root", null, v3(0, 0, 0)), G("staff", "broom_root", v3(0, 0, 0)),
      G("staff_tip", "staff", v3(0, 0.03, -0.85)), G("grip_front", "staff", v3(0, 0.02, -0.55)), G("grip_rear", "staff", v3(0, 0.02, -0.32)),
      G("saddle", "staff", v3(0, 0.02, 0.0)), G("footrest_l", "staff", v3(-0.14, -0.42, 0.05)), G("footrest_r", "staff", v3(0.14, -0.42, 0.05)),
      G("bristles_root", "staff", v3(0, 0, 0.55)),
      G("bristles_01", "bristles_root", v3(0, 0, 0.12), { secondary: true }), G("bristles_02", "bristles_01", v3(0, 0, 0.12), { secondary: true }), G("bristles_03", "bristles_02", v3(0, 0, 0.12), { secondary: true }),
    ],
    contacts: { rideHeight: 1.1, note: "rider sits on saddle (socket_seat ↔ saddle); bristles spring chain stiffness 0.3 damping 0.5" },
  },
};

// ---- Gear stance / IK profiles -------------------------------------------------------
const gearProfiles = {
  skateboard: {
    attach: "socket_board", rootLift: deckTop, mode: "stand",
    stances: {
      regular: { frontFoot: "L", feet: { L: v3(0.0, deckTop, -0.17), R: v3(0.0, deckTop, 0.2) }, bodyYawDeg: -75, footYawDeg: { L: -80, R: -95 }, note: "left foot toward nose (-Z); rider faces +X (toe edge = +X)" },
      goofy: { frontFoot: "R", feet: { R: v3(0.0, deckTop, -0.17), L: v3(0.0, deckTop, 0.2) }, bodyYawDeg: 75, footYawDeg: { R: 80, L: 95 }, note: "right foot toward nose; rider faces -X (toe edge = -X)" },
      demo_forward: { frontFoot: "R", feet: { L: v3(-0.1, deckTop, 0.07), R: v3(0.1, deckTop, -0.07) }, bodyYawDeg: 0, footYawDeg: { L: 0, R: 0 }, note: "rider.ts parity (rider faces along board)" },
    },
    states: ["ride", "push", "ollie_crouch", "ollie_pop", "air", "grab", "grind_5050", "grind_boardslide", "wallride", "manual", "land", "bail", "carry", "back"],
    handTargets: { grab_indy: "deck (toe-edge mid)", grab_melon: "deck (heel-edge mid)", grab_nose: "deck_nose", grab_tail: "deck_tail" },
    poleHints: { knee: "toward board nose + outward", elbow: "back/outward" },
  },
  cyber_board: { inherits: "skateboard", attach: "socket_board", rootLift: 0.225, mode: "stand", hover: true, notes: "same stances as skateboard with deckTop 0.225 and hover bob; grind uses wheel_1/wheel_4" },
  inline_skates: { attach: ["socket_blade_L", "socket_blade_R"], rootLift: 0.111, mode: "stride", stride: { pushAngleDeg: 40, strideWidth: 0.24, strideLength: 0.42, liftHeight: 0.08 }, grind: ["soul", "royale", "unity", "frontside"], states: ["ride", "stride", "carve", "ollie_crouch", "ollie_pop", "air", "grind_soul", "grind_royale", "wallride", "land", "bail"] },
  grind_shoes: { attach: ["socket_blade_L", "socket_blade_R"], rootLift: 0.015, mode: "walk_run", grind: ["soap_plate"], plateAlign: "plate long axis perpendicular to rail, plate centre on rail top", states: ["walk", "run", "grind_soap", "heel_roll", "land", "bail"] },
  motorcycle: { attach: "seat", mode: "seated", hipsTarget: "seat", hands: { L: "grip_l", R: "grip_r" }, feet: { L: "peg_l", R: "peg_r" }, leanFollow: 1.1, counterTorsoDeg: 8, poleHints: { knee: "forward+outward (grip tank)", elbow: "outward+down" }, states: ["ride", "lean", "wheelie", "brake", "dismount", "bail"] },
  ebike: { inherits: "motorcycle", attach: "seat", mode: "seated_pedal", hipsTarget: "seat", hands: { L: "grip_l", R: "grip_r" }, feet: { L: "pedal_l", R: "pedal_r" }, altFeet: { L: "peg_l", R: "peg_r" }, states: ["ride", "pedal", "stand_pedal", "lean", "bunnyhop", "bail"] },
  broomstaff: { attach: "saddle", mode: "straddle", hipsTarget: "saddle", hands: { L: "grip_front", R: "grip_rear" }, feet: { L: "footrest_l", R: "footrest_r" }, carry: "socket_broom_carry", holster: "socket_broom_back", states: ["ride", "bank", "dive", "carry", "back", "bail"] },
};

// ---- Ragdoll / bail capsules (core) --------------------------------------------------
const ragdoll = {
  handoff: "On bail: socketManager detaches gear (state 'detached'), foot/hand IK weights blend to 0 over 0.08 s, then physics takes core bones below.",
  bodies: [
    ["hips", 0.13, 0.18], ["chest", 0.15, 0.3], ["head", 0.12, 0.12],
    ["armL", 0.05, 0.25], ["forearmL", 0.045, 0.23], ["armR", 0.05, 0.25], ["forearmR", 0.045, 0.23],
    ["thighL", 0.075, 0.3], ["shinL", 0.06, 0.3], ["thighR", 0.075, 0.3], ["shinR", 0.06, 0.3],
  ].map(([bone, radius, length]) => ({ bone, shape: "capsule", radius, length, axis: "-Y" })),
};

// ---- IK chains -------------------------------------------------------------------------
const ikChains = [
  { name: "legL", root: "thighL", mid: "shinL", end: "shoeL", pole: v3(0, 0, -1), hinge: "x", note: "knee forward (-Z)" },
  { name: "legR", root: "thighR", mid: "shinR", end: "shoeR", pole: v3(0, 0, -1), hinge: "x" },
  { name: "armL", root: "armL", mid: "forearmL", end: "handL", pole: v3(-0.3, -0.2, 1), hinge: "x", note: "elbow back/out (+Z)" },
  { name: "armR", root: "armR", mid: "forearmR", end: "handR", pole: v3(0.3, -0.2, 1), hinge: "x" },
];

// ---- rider.ts mapping (procedural WebDemo rig is +Z-facing; canonical is -Z) ------------
const demoMapping = {
  note: "rider.ts builds its rig facing +Z and rotates root by yaw+PI. Canonical assets face -Z (VISION_AND_SPECS). Rotating by PI swaps sides: rider.ts 'armL' sits at local -X which is anatomical RIGHT once facing -Z. Convert demo Euler (x,y,z) -> canonical (-x, y, -z) and swap L<->R names. With -Z-facing GLBs, boot.ts must use rotation.y = sim.yaw (no +PI).",
  boneMap: { root: "root", hips: "hips", chest: "chest", head: "head", armL: "armR", armR: "armL", forearmL: "forearmR", forearmR: "forearmL", thighL: "thighR", thighR: "thighL", shinL: "shinR", shinR: "shinL", shoeL: "shoeR", shoeR: "shoeL", board: "socket_board" },
  eulerSign: [-1, 1, -1],
  hipYOffset: "rider.ts hips rest 0.9 m above ground-root while on board (soles at 0.12); canonical hips 0.82 above soles + gear rootLift",
};

// ---- Assemble bones with limits & lengths ---------------------------------------------
function finalizeBones(list) {
  const byName = new Map(list.map((b) => [b.name, b]));
  return list.map((b, index) => {
    const kids = list.filter((c) => c.parent === b.name && !c.helper);
    let length = b.length;
    if (length == null && kids.length) {
      const k = kids.find((c) => c.region === b.region || c.region === "hand" || c.region === "foot") || kids[0];
      length = r6(Math.hypot(...k.t));
    }
    return {
      index, name: b.name, parent: b.parent, parentIndex: b.parent == null ? -1 : list.findIndex((x) => x.name === b.parent),
      tier: index < core.length ? "core" : "extended",
      translation: b.t, rotation: b.q || ID_Q, scale: [1, 1, 1], length: length ?? 0.05,
      deform: b.deform !== false, region: b.region, side: b.side || null,
      limits: limitsFor(b.name), ...(b.driver ? { driver: b.driver } : {}), ...(b.helper ? { helper: b.helper } : {}),
    };
  });
}
const bones = finalizeBones([...core, ...extended]);

const spec = {
  $schema: "cyberskate.rig.skeleton-spec/1.0",
  version: "1.0.0",
  owner: "Rigging & Skeleton Lead (Pod 4)",
  generatedBy: "rigging-motion/scripts/build-spec.mjs",
  sources: ["docs/VISION_AND_SPECS.md §3-4 (LOCKED contract)", "docs/CHARACTER_ROSTER_SPECS.md (12 riders incl. Zeno, 6 gear classes)", "WebDemo/game/rider.ts", "Game/Animation/Skeleton.h, OutfitSlot.h, OutfitStack.txt", "Game/Player/EquipmentType.h, EquipmentSlots.h, CharacterRoster.h", "Game/Physics/RiderPhysics.h (RideGear, RideStance)", "Engine/Assets/ModelLoader.cpp (glTF TRS, quaternion xyzw)"],
  coordinateSystem: { handedness: "right", up: "+Y", forward: "-Z", characterLeft: "-X", characterRight: "+X", units: "meters", quaternionOrder: "xyzw (glTF/Three.js)", eulerOrder: "XYZ (Three.js default)", angleUnitsInSpec: "degrees (limits) / quaternions (rest)" },
  baseProportions: { character: "chrom", heightM: BASE_HEIGHT, headTopOffset: HEAD_TOP, ankleHeight: ANKLE_H, restPose: `A-pose (arms ${A_POSE_DEG}° from straight down), legs straight, feet flat, facing -Z`, bindPose: "identical to rest pose; inverseBindMatrices computed from this rest pose" },
  skinning: { maxInfluences: 4, weightsNormalized: true, weightEpsilon: 1e-3, nonDeformBones: ["root"], gltf: { attributes: ["JOINTS_0 (UNSIGNED_BYTE|UNSIGNED_SHORT)", "WEIGHTS_0 (FLOAT)"], inverseBindMatrices: "required", skeletonRootNode: "root" } },
  coreBoneCount: core.length,
  bones,
  ikChains,
  sockets,
  secondaryChainTemplates: templates,
  characters,
  npcVariants,
  gearClasses: ["inline_skates", "skateboard", "cyber_board", "motorcycle", "grind_shoes", "broomstaff"],
  gearVariants: { ebike: "motorcycle", heelys: "grind_shoes" },
  equipmentTypeMap: { Skateboard: "skateboard", InlineSkates: "inline_skates", Heelys: "grind_shoes", Shoes: "grind_shoes", Clothing: null, CyberBoard: "cyber_board", Motorcycle: "motorcycle", EBike: "ebike", Broomstaff: "broomstaff" },
  gearRigs,
  gearProfiles,
  ragdoll,
  demoMapping,
  aliases: {
    mixamo: { "mixamorig:Hips": "hips", "mixamorig:Spine2": "chest", "mixamorig:Head": "head", "mixamorig:LeftArm": "armL", "mixamorig:LeftForeArm": "forearmL", "mixamorig:LeftHand": "handL", "mixamorig:RightArm": "armR", "mixamorig:RightForeArm": "forearmR", "mixamorig:RightHand": "handR", "mixamorig:LeftUpLeg": "thighL", "mixamorig:LeftLeg": "shinL", "mixamorig:LeftFoot": "shoeL", "mixamorig:RightUpLeg": "thighR", "mixamorig:RightLeg": "shinR", "mixamorig:RightFoot": "shoeR" },
    blender: { pelvis: "hips", spine_03: "chest", "upper_arm.L": "armL", "forearm.L": "forearmL", "hand.L": "handL", "upper_arm.R": "armR", "forearm.R": "forearmR", "hand.R": "handR", "thigh.L": "thighL", "shin.L": "shinL", "foot.L": "shoeL", "thigh.R": "thighR", "shin.R": "shinR", "foot.R": "shoeR" },
    snake: { arm_l: "armL", forearm_l: "forearmL", hand_l: "handL", arm_r: "armR", forearm_r: "forearmR", hand_r: "handR", thigh_l: "thighL", shin_l: "shinL", shoe_l: "shoeL", thigh_r: "thighR", shin_r: "shinR", shoe_r: "shoeR" },
  },
};

writeFileSync(OUT, JSON.stringify(spec, null, 2) + "\n");
console.log(`wrote ${OUT}: ${bones.length} bones (core ${core.length}), ${sockets.length} sockets, ${templates.length} chain templates, ${characters.length} characters, ${Object.keys(gearRigs).length} gear rigs`);

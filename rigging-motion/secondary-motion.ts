/**
 * CyberSkate — Delayed Secondary Motion (spring-damper chains)
 * Motion & Animation Fluidity Lead, Pod 4 — VISION_AND_SPECS §4B.3 "Secondary Motion Lag".
 *
 * Drives hair / cloth / accessory chains defined by Rigging & Skeleton Lead's
 * `skeleton-spec.json` (`secondaryChainTemplates`, `characters[].secondaryChains`,
 * SpringParams schema: stiffness/damping/gravity/drag/maxAngleDeg/windInfluence).
 * Each segment is a 2-DOF (pitch about X, roll about Z) damped spring that is
 * driven by its parent segment, so follow-through lag accumulates down the chain.
 *
 * Character #12 ZENO's split-dyed shoulder-length locs (`hair_locs_split_shoulder`)
 * and tech cargo straps (`cargo_straps`) mirror skeleton-spec v1.0.0 exactly and
 * are bundled as `ZENO_TEMPLATES` so this module also works without the spec
 * (spec values always win when passed in).
 *
 * Bone naming matches Rigging lead's rigs: `${prefix}${NN}` (01-based), e.g. `hairLocLA01`.
 */

export type SpringParams = {
  stiffness: number; damping: number; gravity: number; drag: number; maxAngleDeg: number; windInfluence: number;
};
export type ChainDef = {
  prefix: string; parent: string; count: number; segmentLength: number; spring: SpringParams;
  start?: [number, number, number]; dir?: [number, number, number]; colliders?: string[];
};
export type SecondaryTemplate = { id: string; kind: "hair" | "cloth" | "accessory"; description: string; chains: ChainDef[] };
export type SpecLike = {
  secondaryChainTemplates?: SecondaryTemplate[];
  characters?: Array<{ id: string; secondaryChains: string[] }>;
};

const LOCS: SpringParams = { stiffness: 0.4, damping: 0.55, gravity: 0.7, drag: 0.32, maxAngleDeg: 50, windInfluence: 0.3 };
const STRAP: SpringParams = { stiffness: 0.2, damping: 0.4, gravity: 1, drag: 0.25, maxAngleDeg: 70, windInfluence: 0.2 };

/** ZENO ("杰诺") — split-dyed shoulder-length locs: L = platinum-white set, R = black-red set (skeleton-spec v1.0.0 mirror). */
export const ZENO_TEMPLATES: SecondaryTemplate[] = [
  {
    id: "hair_locs_split_shoulder", kind: "hair",
    description: "Split-dyed shoulder-length locs: L = platinum-white set, R = black-red set (Zeno)",
    chains: (["L", "R"] as const).flatMap((side) => (["A", "B", "C"] as const).map((k) => ({
      prefix: `hairLoc${side}${k}`, parent: "head", count: 3, segmentLength: 0.085, spring: LOCS, colliders: ["head", "chest"],
    }))),
  },
  {
    id: "cargo_straps", kind: "accessory",
    description: "Dangling cargo-pant tech straps (Zeno)",
    chains: [
      { prefix: "strapL", parent: "hips", count: 2, segmentLength: 0.07, spring: STRAP, colliders: ["thighL"] },
      { prefix: "strapR", parent: "hips", count: 2, segmentLength: 0.07, spring: STRAP, colliders: ["thighR"] },
    ],
  },
];
export const ZENO_PROFILE = { id: "zeno", secondaryChains: ["hair_locs_split_shoulder", "cargo_straps"] };

/** VISION_AND_SPECS §4B.3 required secondary-motion coverage (character → template ids that must exist). */
export const REQUIRED_SECONDARY: Record<string, string[]> = {
  witch: ["coat_long"], volt: ["coat_long"], chrom: ["coat_long"],
  vex: ["poncho_asymmetric"], inferno: ["cape_tattered", "hair_ponytail_high"], kira: ["coat_tails_split", "hair_ponytail_high"],
  luna: ["skirt_pleated"], jinx: ["hair_twintails"], blaze: ["hair_locs"], talia: ["hair_braids"],
  zeno: ["hair_locs_split_shoulder", "cargo_straps"],
  // GD audit: Razor was missing from the required list; his rig has 4 chain templates (11 secondary bones).
  razor: ["hair_spiky_fringe", "hood_back", "chains_wallet", "vest_hem"],
};

/** Merge spec templates/characters with built-in ZENO data (spec wins when present). */
export function resolveSecondary(spec: SpecLike): { templates: Map<string, SecondaryTemplate>; characters: Map<string, string[]> } {
  const templates = new Map<string, SecondaryTemplate>();
  for (const t of ZENO_TEMPLATES) templates.set(t.id, t);
  for (const t of spec.secondaryChainTemplates ?? []) templates.set(t.id, t);
  const characters = new Map<string, string[]>();
  characters.set(ZENO_PROFILE.id, ZENO_PROFILE.secondaryChains);
  for (const c of spec.characters ?? []) characters.set(c.id, c.secondaryChains);
  return { templates, characters };
}

/** Per-frame driving input (rider-local: x = lateral, y = up, z = forward). */
export type SecondaryDrive = {
  dt: number;
  /** Linear acceleration of the rider root (m/s²). */
  accel: [number, number, number];
  /** Current pitch/roll (rad) of each anchor bone in rider space. */
  anchorPitch: Record<string, number>;
  anchorRoll: Record<string, number>;
  /** Optional wind / speed airflow (m/s, forward). */
  airflow?: number;
};

type Seg = { p: number; r: number; vp: number; vr: number };
type ChainState = { def: ChainDef; segs: Seg[]; k: number; c: number; maxRad: number };

const MAX_SUBSTEP = 1 / 240;
const ACCEL_CLAMP = 60;

/** Spring-damper chain solver for one character. */
export class SecondaryMotion {
  readonly characterId: string;
  readonly chains: ChainState[] = [];
  private prevAnchor = new Map<string, [number, number]>();

  constructor(characterId: string, spec: SpecLike = {}) {
    this.characterId = characterId;
    const { templates, characters } = resolveSecondary(spec);
    for (const id of characters.get(characterId) ?? []) {
      const t = templates.get(id);
      if (!t) continue;
      for (const def of t.chains) {
        const k = 30 + 170 * def.spring.stiffness;                         // rad/s² per rad
        const c = 2 * Math.sqrt(k) * (0.25 + 0.75 * def.spring.damping);  // ζ ∈ [0.25, 1]
        this.chains.push({ def, segs: Array.from({ length: def.count }, () => ({ p: 0, r: 0, vp: 0, vr: 0 })), k, c, maxRad: (def.spring.maxAngleDeg * Math.PI) / 180 });
      }
    }
  }

  /** Advance all chains; returns local rotations keyed by bone name (`prefix_NN`). */
  step(drive: SecondaryDrive): Record<string, [number, number, number]> {
    const safe = (v: number | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    const dt = Math.min(Math.max(safe(drive.dt), 0), 0.1);
    const out: Record<string, [number, number, number]> = {};
    const ax = Math.max(-ACCEL_CLAMP, Math.min(ACCEL_CLAMP, safe(drive.accel[0])));
    const ay = Math.max(-ACCEL_CLAMP, Math.min(ACCEL_CLAMP, safe(drive.accel[1])));
    const az = Math.max(-ACCEL_CLAMP, Math.min(ACCEL_CLAMP, safe(drive.accel[2])));
    const n = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
    const h = n > 0 ? dt / n : 0;
    for (const ch of this.chains) {
      const parent = ch.def.parent;
      const ap = Math.max(-1.5, Math.min(1.5, safe(drive.anchorPitch[parent]))), ar = Math.max(-1.5, Math.min(1.5, safe(drive.anchorRoll[parent])));
      const prev = this.prevAnchor.get(parent) ?? [ap, ar];
      const L = ch.def.segmentLength * ch.def.count;
      const sp = ch.def.spring;
      for (let s = 0; s < n && h > 0; s++) {
        // anchor angle interpolated across substeps so fast parent rotation is not aliased
        const f = (s + 1) / n;
        const pAnchor = prev[0] + (ap - prev[0]) * f, rAnchor = prev[1] + (ar - prev[1]) * f;
        for (let i = 0; i < ch.segs.length; i++) {
          const seg = ch.segs[i];
          const parentP = i === 0 ? 0 : ch.segs[i - 1].p, parentR = i === 0 ? 0 : ch.segs[i - 1].r;
          // gravity keeps the chain hanging: counter the anchor's world tilt
          const restP = -sp.gravity * 0.85 * (pAnchor + (i === 0 ? 0 : 0)) + (drive.airflow ?? 0) * sp.windInfluence * -0.01;
          const restR = -sp.gravity * 0.85 * rAnchor;
          // inertia: root acceleration swings the chain opposite (drag), vertical accel adds pitch flutter
          const inertP = (-az * sp.drag * 0.9 + ay * sp.drag * 0.2) / Math.max(0.05, L);
          const inertR = (ax * sp.drag * 0.9) / Math.max(0.05, L);
          // segment i follows segment i-1 (top-down coupling → accumulating lag)
          const tgtP = restP + parentP * 0.85, tgtR = restR + parentR * 0.85;
          const accP = ch.k * (tgtP - seg.p) - ch.c * seg.vp + (i === 0 ? inertP : inertP * 0.35);
          const accR = ch.k * (tgtR - seg.r) - ch.c * seg.vr + (i === 0 ? inertR : inertR * 0.35);
          seg.vp += accP * h; seg.vr += accR * h;
          seg.p += seg.vp * h; seg.r += seg.vr * h;
          const lim = ch.maxRad;
          if (seg.p > lim) { seg.p = lim; seg.vp = Math.min(0, seg.vp); } else if (seg.p < -lim) { seg.p = -lim; seg.vp = Math.max(0, seg.vp); }
          if (seg.r > lim) { seg.r = lim; seg.vr = Math.min(0, seg.vr); } else if (seg.r < -lim) { seg.r = -lim; seg.vr = Math.max(0, seg.vr); }
        }
      }
      ch.segs.forEach((seg, i) => {
        const prevP = i === 0 ? 0 : ch.segs[i - 1].p, prevR = i === 0 ? 0 : ch.segs[i - 1].r;
        // emit LOCAL rotation (relative to parent segment)
        out[`${ch.def.prefix}${String(i + 1).padStart(2, "0")}`] = [seg.p - prevP, 0, seg.r - prevR];
      });
    }
    for (const ch of this.chains) this.prevAnchor.set(ch.def.parent, [drive.anchorPitch[ch.def.parent] ?? 0, drive.anchorRoll[ch.def.parent] ?? 0]);
    return out;
  }

  /** Cumulative (absolute) segment angles for QA/debug. */
  absolute(): Record<string, [number, number]> {
    const o: Record<string, [number, number]> = {};
    for (const ch of this.chains) ch.segs.forEach((s, i) => { o[`${ch.def.prefix}${String(i + 1).padStart(2, "0")}`] = [s.p, s.r]; });
    return o;
  }
}

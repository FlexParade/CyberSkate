/**
 * CyberSkate Drop-In Meshy Character Loader (Technical Director — Alpha Sprint).
 *
 * Drop-in contract:
 *   Primary folder:     /workspace/CyberSkate/models/meshy/{chrom,blaze,talia,volt}.glb
 *   Manifest:           /workspace/CyberSkate/models/meshy/manifest.json
 *   Secondary fallback: /workspace/CyberSkate/models/characters/{id}.glb (Pod 4 rig:meshy output)
 *   Final fallback:     Procedural cel-shaded rider (zero uncaught errors, zero 404 console noise)
 *
 * Auto-normalizes dropped Meshy .glb files (target height ~1.75 m, feet grounded at y=0, forward
 * facing aligned), supports canonical CyberSkate 16/24-bone rigs, Mixamo/Meshy auto-rig bone
 * aliases, embedded THREE.AnimationMixer clips, and unrigged static drop-ins, and applies the
 * JSRF/BRC cel-shading + skinned inverted-hull outline pipeline automatically.
 */
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  DEMO_TO_CANONICAL,
  MANIFESTS,
  RIDER_BONES,
  STUDIO,
  assetUrl,
  fetchJson,
  loadGLB,
  resolveFromManifest,
  studioHas,
} from "./assets.ts";
import { applyCelPipeline, type CelPipelineStats } from "./celPipeline.ts";
import { isSoftwareWebGLMode } from "./perf.ts";
import { RIDER_TRAIL_PALETTES } from "./neonTrails.ts";

export const ALPHA_CHARACTERS = ["chrom", "blaze", "talia", "volt"] as const;
export type AlphaCharacterId = (typeof ALPHA_CHARACTERS)[number];

export const MESHY_BASE_URL = `${STUDIO.models}/meshy`;
export const MESHY_MANIFEST_URL = `${MESHY_BASE_URL}/manifest.json`;

export type MeshyCharacterEntry = {
  id: string;
  name?: string;
  file?: string;
  fallbackFile?: string;
  targetHeightM?: number;
  facing?: "+Z" | "-Z";
  primaryHex?: string;
  secondaryHex?: string;
  coreHex?: string;
  sparkHex?: string;
  boostTargetHex?: string;
  status?: string;
};

export type MeshyManifest = {
  $schema?: string;
  version?: string;
  defaults?: {
    targetHeightM?: number;
    groundY?: number;
    facing?: "+Z" | "-Z";
    outlineColor?: string;
    outlineWidth?: number;
  };
  characters?: MeshyCharacterEntry[];
};

export type CharacterModelSource = "meshy" | "characters" | "procedural";
export type RigMode = "canonical" | "mixamo" | "embedded_clips" | "static";

export type ResolvedCharacterSource = {
  url: string | null;
  source: CharacterModelSource;
  entry: MeshyCharacterEntry | null;
};

export type LoadedMeshyCharacter = {
  id: string;
  url: string;
  source: Exclude<CharacterModelSource, "procedural">;
  rigMode: RigMode;
  model: THREE.Object3D;
  nodes: Map<string, THREE.Object3D>;
  canonicalNodes: Map<string, THREE.Object3D>;
  mixer: THREE.AnimationMixer | null;
  animations: THREE.AnimationClip[];
  celStats: CelPipelineStats;
};

/** Default target rider heights (metres), matching rigging-motion/skeleton-spec.json. */
export const DEFAULT_RIDER_HEIGHTS: Record<string, number> = {
  chrom: 1.75,
  blaze: 1.80,
  talia: 1.70,
  volt: 1.78,
};

/**
 * Bone alias table mapping Mixamo / Meshy Auto-Rig / Blender naming conventions onto
 * CyberSkate's canonical 16-bone names (DEMO_TO_CANONICAL targets).
 */
const BONE_ALIAS_TO_CANONICAL: Record<string, string> = {
  hips: "hips",
  mixamorighips: "hips",
  pelvis: "hips",
  bip01_pelvis: "hips",
  chest: "chest",
  spine2: "chest",
  spine1: "chest",
  upperchest: "chest",
  mixamorigspine2: "chest",
  mixamorigspine1: "chest",
  head: "head",
  mixamorighead: "head",
  arml: "armL",
  leftarm: "armL",
  upperarm_l: "armL",
  mixamorigleftarm: "armL",
  armr: "armR",
  rightarm: "armR",
  upperarm_r: "armR",
  mixamorigrightarm: "armR",
  forearml: "forearmL",
  leftforearm: "forearmL",
  lowerarm_l: "forearmL",
  mixamorigleftforearm: "forearmL",
  forearmr: "forearmR",
  rightforearm: "forearmR",
  lowerarm_r: "forearmR",
  mixamorigrightforearm: "forearmR",
  handl: "handL",
  lefthand: "handL",
  hand_l: "handL",
  mixamoriglefthand: "handL",
  handr: "handR",
  righthand: "handR",
  hand_r: "handR",
  mixamorigrighthand: "handR",
  thighl: "thighL",
  leftupleg: "thighL",
  thigh_l: "thighL",
  mixamorigleftupleg: "thighL",
  thighr: "thighR",
  rightupleg: "thighR",
  thigh_r: "thighR",
  mixamorigrightupleg: "thighR",
  shinl: "shinL",
  leftleg: "shinL",
  calf_l: "shinL",
  mixamorigleftleg: "shinL",
  shinr: "shinR",
  rightleg: "shinR",
  calf_r: "shinR",
  mixamorigrightleg: "shinR",
  shoel: "shoeL",
  leftfoot: "shoeL",
  foot_l: "shoeL",
  mixamorigleftfoot: "shoeL",
  shoer: "shoeR",
  rightfoot: "shoeR",
  foot_r: "shoeR",
  mixamorigrightfoot: "shoeR",
  // Meshy Auto-Rig / Unity-style names
  leftupperarm: "armL",
  leftlowerarm: "forearmL",
  rightupperarm: "armR",
  rightlowerarm: "forearmR",
  leftupperleg: "thighL",
  leftlowerleg: "shinL",
  rightupperleg: "thighR",
  rightlowerleg: "shinR",
  leftthigh: "thighL",
  rightthigh: "thighR",
  spine01: "chest",
  spine02: "chest",
};

function normalizeBoneKey(name: string): string {
  return name.toLowerCase().replace(/^.*:/, "").replace(/[^a-z0-9_]/g, "");
}

export async function loadMeshyManifest(): Promise<MeshyManifest | null> {
  return fetchJson<MeshyManifest>(MESHY_MANIFEST_URL);
}

/**
 * Resolve which GLB (if any) exists on disk for a character ID without firing 404 requests.
 * Priority:
 *   1. /models/meshy/<entry.file> (from manifest.json)
 *   2. /models/meshy/<id>.glb     (direct drop-in)
 *   3. /models/characters/<id>.glb (Pod 4 rig:meshy output / model_manifest.json)
 *   4. procedural fallback
 */
export async function resolveMeshyModelSource(characterId: string): Promise<ResolvedCharacterSource> {
  const id = characterId.toLowerCase();
  const manifest = await loadMeshyManifest();
  const entry = manifest?.characters?.find((c) => c.id.toLowerCase() === id) ?? null;

  // 0. Software-WebGL lightweight rigged LOD (~2,800 tris, 512px texture) for 50-60 FPS on CPU rasterizers
  if (isSoftwareWebGLMode()) {
    const lodUrl = `${MESHY_BASE_URL}/${id}_lod.glb`;
    if (await studioHas(lodUrl)) {
      return { url: lodUrl, source: "meshy", entry };
    }
  }

  // 1. Manifest-declared Meshy drop-in file
  if (entry?.file) {
    const url = entry.file.startsWith("/") ? assetUrl(entry.file) : `${MESHY_BASE_URL}/${entry.file.replace(/^\.?\//, "")}`;
    if (await studioHas(url)) {
      return { url, source: "meshy", entry };
    }
  }

  // 2. Direct drop-in convention: /models/meshy/<id>.glb
  const directMeshy = `${MESHY_BASE_URL}/${id}.glb`;
  if (await studioHas(directMeshy)) {
    return { url: directMeshy, source: "meshy", entry };
  }

  // 3. Secondary fallback: /models/characters/<id>.glb (or model_manifest.json)
  const fromModelManifest = await resolveFromManifest(MANIFESTS.models, STUDIO.models, id);
  const charUrl = fromModelManifest ?? (entry?.fallbackFile ? assetUrl(entry.fallbackFile) : undefined) ?? `${STUDIO.models}/characters/${id}.glb`;
  if (await studioHas(charUrl)) {
    return { url: charUrl, source: "characters", entry };
  }

  // 4. Clean fallback to procedural placeholder rider
  return { url: null, source: "procedural", entry };
}

export type NormalizeOptions = {
  targetHeightM?: number;
  groundY?: number;
  facing?: "+Z" | "-Z";
  /** If true, skip rescaling when already close to target height & grounded (preserves calibrated canonical rigs). */
  preserveCalibrated?: boolean;
};

/**
 * Auto-normalize a loaded Meshy GLB scene:
 * - Scales uniformly so mesh bounding-box height matches targetHeightM (~1.75 m)
 * - Centers X/Z horizontally and grounds soles at y = groundY (0)
 * - Rotates +Z-facing raw Meshy exports by PI so they match CyberSkate's -Z canonical forward
 */
export function normalizeMeshyScene(root: THREE.Object3D, opts: NormalizeOptions = {}): {
  scale: number;
  originalHeight: number;
  normalized: boolean;
} {
  const targetHeight = opts.targetHeightM ?? 1.75;
  const groundY = opts.groundY ?? 0;

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) {
    return { scale: 1, originalHeight: 0, normalized: false };
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const originalHeight = size.y;
  if (!Number.isFinite(originalHeight) || originalHeight < 1e-4) {
    return { scale: 1, originalHeight: 0, normalized: false };
  }

  // If this is already a calibrated Pod 4 canonical GLB (height within 12% and feet within 5 cm of y=0),
  // preserve its exact bone/socket coordinates without rescaling.
  if (
    opts.preserveCalibrated &&
    Math.abs(originalHeight - targetHeight) / targetHeight < 0.14 &&
    Math.abs(box.min.y - groundY) < 0.06
  ) {
    return { scale: 1, originalHeight, normalized: false };
  }

  const scale = targetHeight / originalHeight;
  root.scale.multiplyScalar(scale);
  if (opts.facing === "+Z") {
    root.rotation.y += Math.PI;
  }

  root.updateMatrixWorld(true);
  const postBox = new THREE.Box3().setFromObject(root);
  const postCenter = new THREE.Vector3();
  postBox.getCenter(postCenter);

  root.position.x -= postCenter.x;
  root.position.z -= postCenter.z;
  root.position.y += groundY - postBox.min.y;
  root.updateMatrixWorld(true);

  return { scale, originalHeight, normalized: true };
}

/**
 * Inspect a loaded GLB hierarchy and map its bones to CyberSkate's canonical 16-bone slots.
 */
export function inspectRig(
  model: THREE.Object3D,
  animations: THREE.AnimationClip[],
): {
  rigMode: RigMode;
  nodes: Map<string, THREE.Object3D>;
  canonicalNodes: Map<string, THREE.Object3D>;
} {
  const nodes = new Map<string, THREE.Object3D>();
  const canonicalNodes = new Map<string, THREE.Object3D>();
  let exactCanonicalHits = 0;
  let aliasHits = 0;

  const canonicalSet = new Set<string>(RIDER_BONES);

  model.traverse((o) => {
    if (!o.name) return;
    if (!nodes.has(o.name)) nodes.set(o.name, o);

    if (canonicalSet.has(o.name)) {
      if (!canonicalNodes.has(o.name)) {
        canonicalNodes.set(o.name, o);
        exactCanonicalHits++;
      }
      return;
    }

    const mapped = BONE_ALIAS_TO_CANONICAL[normalizeBoneKey(o.name)];
    if (mapped && !canonicalNodes.has(mapped)) {
      canonicalNodes.set(mapped, o);
      aliasHits++;
    }
  });

  if (exactCanonicalHits >= 6) {
    return { rigMode: "canonical", nodes, canonicalNodes };
  }
  if (exactCanonicalHits + aliasHits >= 6) {
    return { rigMode: "mixamo", nodes, canonicalNodes };
  }
  if (animations.length > 0) {
    return { rigMode: "embedded_clips", nodes, canonicalNodes };
  }
  return { rigMode: "static", nodes, canonicalNodes };
}

/**
 * Load, clone, normalize, rig-inspect, and cel-shade a Meshy or studio character GLB.
 * Returns null cleanly if no GLB is present yet (caller keeps procedural placeholder rider).
 */

/** Toe bones point toward the character's forward axis. Returns null when no toe/foot pair is found. */
export function detectToeForward(model: THREE.Object3D): "+Z" | "-Z" | null {
  let toe: THREE.Object3D | null = null;
  model.traverse((o) => {
    if (!toe && o.name && /toe|ball/i.test(o.name) && o.parent) toe = o;
  });
  if (!toe) return null;
  const t = toe as THREE.Object3D;
  model.updateMatrixWorld(true);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  t.getWorldPosition(a);
  t.parent!.getWorldPosition(b);
  const dz = a.z - b.z;
  if (Math.abs(dz) < 1e-5) return null;
  return dz > 0 ? "+Z" : "-Z";
}

// ── Instant character-swap cache (Motion & Animation Fluidity Lead) ──
// One fully prepared template (clone + normalize + rig inspect + cel pipeline) per character id. Every
// loadMeshyCharacter() call returns a fresh SkeletonUtils clone of the template, so a swap never re-parses
// the ~10 MB Meshy GLB or re-runs the cel/outline pipeline, and instances never share mutated bones.
const preparedTemplates = new Map<string, Promise<LoadedMeshyCharacter | null>>();
const preparedReady = new Map<string, LoadedMeshyCharacter | null>();

/** True when the prepared template for `characterId` is cached (swap will be synchronous). */
export function isMeshyCharacterPrepared(characterId: string): boolean {
  return preparedReady.has(characterId.toLowerCase());
}
/** Prepared template (not a usable instance — clone it) or undefined if not prepared yet. */
export function peekPreparedMeshyCharacter(characterId: string): LoadedMeshyCharacter | null | undefined {
  return preparedReady.get(characterId.toLowerCase());
}
/** Ids currently cached as prepared templates. */
export function preparedMeshyCharacterIds(): string[] {
  return [...preparedReady.entries()].filter(([, v]) => v).map(([k]) => k);
}

function instantiateTemplate(t: LoadedMeshyCharacter | null): LoadedMeshyCharacter | null {
  if (!t) return null;
  const model = SkeletonUtils.clone(t.model);
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.frustumCulled = false;
  });
  const { nodes, canonicalNodes } = inspectRig(model, t.animations);
  let mixer: THREE.AnimationMixer | null = null;
  if (t.rigMode === "embedded_clips" && t.animations.length > 0) {
    mixer = new THREE.AnimationMixer(model);
    const preferred = t.animations.find((c) => /skate|ride|cruise|idle|run/i.test(c.name)) ?? t.animations[0];
    mixer.clipAction(preferred).play();
  }
  return { ...t, model, nodes, canonicalNodes, mixer };
}

function prepareTemplate(id: string): Promise<LoadedMeshyCharacter | null> {
  let p = preparedTemplates.get(id);
  if (!p) {
    p = buildMeshyCharacterTemplate(id)
      .catch(() => null)
      .then((t) => {
        preparedReady.set(id, t);
        return t;
      });
    preparedTemplates.set(id, p);
  }
  return p;
}

export async function loadMeshyCharacter(characterId: string): Promise<LoadedMeshyCharacter | null> {
  const id = characterId.toLowerCase();
  if (preparedReady.has(id)) return instantiateTemplate(preparedReady.get(id) ?? null);
  return instantiateTemplate(await prepareTemplate(id));
}

/**
 * Pre-warm the alpha roster (Chrom, Blaze, Talia, Volt by default): load + prepare every rigged Meshy GLB
 * in parallel in the background so later swaps are instant. Resolves with per-id readiness.
 */
export async function prewarmMeshyCharacters(
  ids: readonly string[] = ALPHA_CHARACTERS,
): Promise<Record<string, boolean>> {
  const out: Record<string, boolean> = {};
  await Promise.all(
    ids.map(async (raw) => {
      const id = raw.toLowerCase();
      out[id] = Boolean(await prepareTemplate(id));
    }),
  );
  return out;
}

async function buildMeshyCharacterTemplate(characterId: string): Promise<LoadedMeshyCharacter | null> {
  const id = characterId.toLowerCase();
  const resolved = await resolveMeshyModelSource(id);
  if (!resolved.url || resolved.source === "procedural") return null;

  let source = resolved.source;
  let gltf = await loadGLB(resolved.url);
  if (!gltf && resolved.source === "meshy") {
    // Meshy drop-in listed but unreadable/corrupt: fall back to the studio character GLB before procedural.
    const id2 = id;
    const fromModelManifest = await resolveFromManifest(MANIFESTS.models, STUDIO.models, id2);
    const charUrl = fromModelManifest ?? (resolved.entry?.fallbackFile ? assetUrl(resolved.entry.fallbackFile) : undefined) ?? `${STUDIO.models}/characters/${id2}.glb`;
    if (charUrl !== resolved.url && (await studioHas(charUrl))) {
      gltf = await loadGLB(charUrl);
      if (gltf) source = "characters";
    }
  }
  if (!gltf) return null;

  // Clone via SkeletonUtils so repeated character switching never mutates cached GLTF scenes or skeletons
  const model = SkeletonUtils.clone(gltf.scene);
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.frustumCulled = false;
  });

  const animations = gltf.animations ?? [];
  const { rigMode, nodes, canonicalNodes } = inspectRig(model, animations);

  const manifest = await loadMeshyManifest();
  const targetHeightM =
    resolved.entry?.targetHeightM ??
    DEFAULT_RIDER_HEIGHTS[id] ??
    manifest?.defaults?.targetHeightM ??
    1.75;

  // Facing: manifest value, except a drop-in alias/static rig whose toe bones clearly point +Z (raw Meshy
  // default) is treated as +Z even if the manifest says -Z, so it is rotated to canonical -Z.
  let facing: "+Z" | "-Z" = resolved.entry?.facing ?? (source === "meshy" ? "+Z" : "-Z");
  const toeForward = rigMode !== "canonical" ? detectToeForward(model) : null;
  if (toeForward) facing = toeForward; // toe bones are authoritative for drop-in rigs (manifest facing is a hint)
  normalizeMeshyScene(model, {
    targetHeightM,
    groundY: manifest?.defaults?.groundY ?? 0,
    facing,
    preserveCalibrated: rigMode === "canonical",
  });

  // Apply JSRF / Bomb Rush Cyberfunk stepped cel-shading + skinned inverted-hull ink outlines
  const palette = RIDER_TRAIL_PALETTES[id] ?? RIDER_TRAIL_PALETTES.chrom;
  const celStats = applyCelPipeline(model, {
    inkColor: manifest?.defaults?.outlineColor ?? "#0A0B12",
    outlineWidth: manifest?.defaults?.outlineWidth ?? 0.0085,
    outlines: true,
    rimColor: resolved.entry?.primaryHex ?? palette.primaryHex,
    rimIntensity: 0.24,
    steps: 4,
  });

  // Set up AnimationMixer when embedded clips are present on a non-canonical drop-in
  let mixer: THREE.AnimationMixer | null = null;
  if (rigMode === "embedded_clips" && animations.length > 0) {
    mixer = new THREE.AnimationMixer(model);
    const preferred =
      animations.find((c) => /skate|ride|cruise|idle|run/i.test(c.name)) ?? animations[0];
    mixer.clipAction(preferred).play();
  }

  return {
    id,
    url: resolved.url,
    source: source as Exclude<CharacterModelSource, "procedural">,
    rigMode,
    model,
    nodes,
    canonicalNodes,
    mixer,
    animations,
    celStats,
  };
}

/** Convenience helper returning the demo->canonical pairs for a LoadedMeshyCharacter. */
export function buildBonePairs(
  source: Record<string, THREE.Object3D | undefined>,
  canonicalNodes: Map<string, THREE.Object3D>,
): [THREE.Object3D, THREE.Object3D][] {
  const pairs: [THREE.Object3D, THREE.Object3D][] = [];
  for (const [demo, from] of Object.entries(source)) {
    const canonicalName = DEMO_TO_CANONICAL[demo];
    const to = canonicalNodes.get(canonicalName);
    if (from && to) pairs.push([from, to]);
  }
  return pairs;
}

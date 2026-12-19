/**
 * CyberSkate WebDemo — studio asset integration layer (Technical Director).
 *
 * Every pod deliverable reaches the demo through this module, so gameplay code
 * never hard-codes file paths:
 *   /assets/...          <- /workspace/CyberSkate/assets          (Pod 2: textures, UI, audio)
 *   /models/...          <- /workspace/CyberSkate/models          (Pod 3: GLB meshes)
 *   /rigging-motion/...  <- /workspace/CyberSkate/rigging-motion  (Pod 4: rigs, clips)
 * The URL prefixes are served by the `studioFolders` plugin in vite.config.ts
 * (dev) and copied into dist/ on build. Missing files are never fatal: each
 * loader resolves to null and the procedural fallback stays in place.
 */
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { RiderRig } from "./rider";

/**
 * Deploy base path. "/" for local dev/preview (http://127.0.0.1:4179/), "/CyberSkate/" for the
 * GitHub Pages project site (built with VITE_BASE_PATH=/CyberSkate/). Always ends with "/".
 */
export const APP_BASE: string = (() => {
  const b = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
  return b.endsWith("/") ? b : b + "/";
})();

/** Prefix a root-relative studio URL ("/models/x.glb") with the deploy base. Absolute/relative URLs pass through. */
export function assetUrl(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  return APP_BASE === "/" ? path : APP_BASE + path.slice(1);
}

/** URL of the deliverable index published by the studioFolders vite plugin. */
export const STUDIO_INDEX_URL = assetUrl("/studio-index.json");

/** Strip the deploy base from a URL so it matches studio-index entries ("models/x.glb"). */
export function stripBase(url: string): string {
  const clean = url.split("?")[0];
  if (APP_BASE !== "/" && clean.startsWith(APP_BASE)) return clean.slice(APP_BASE.length);
  return clean.replace(/^\//, "");
}

export const STUDIO = {
  assets: assetUrl("/assets"),
  models: assetUrl("/models"),
  rigs: assetUrl("/rigging-motion"),
} as const;

export const MANIFESTS = {
  assets: `${STUDIO.assets}/asset_manifest.json`,
  /** Audio Director's cue map (assets[], cueAliases, fxAliases, basePath "assets/audio/"). */
  audio: `${STUDIO.assets}/audio/audio-manifest.json`,
  models: `${STUDIO.models}/model_manifest.json`,
  rigs: `${STUDIO.rigs}/rig_manifest.json`,
} as const;

/** Canonical 16-bone rider hierarchy (matches RiderRig fields and the Pod 4 rig). */
export const RIDER_BONES = [
  "root",
  "hips",
  "chest",
  "head",
  "armL",
  "forearmL",
  "handL",
  "armR",
  "forearmR",
  "handR",
  "thighL",
  "shinL",
  "shoeL",
  "thighR",
  "shinR",
  "shoeR",
] as const;

/** Socket node names a character/gear GLB may contain. */
export const RIDER_SOCKETS = [
  "socket_board",
  "socket_blade_L",
  "socket_blade_R",
  "socket_spraycan_R",
  "socket_hat",
  "socket_jacket",
  "socket_accessory_back",
  "socket_vehicle",
  "socket_broomstaff",
  "socket_grind_L",
  "socket_grind_R",
  "socket_vfx_hand_L",
  "socket_vfx_hand_R",
  "socket_vfx_aura",
] as const; // the 14 mandatory sockets (VISION_AND_SPECS v1.3.1, rig_manifest.json)

/** Loose manifest entry shape shared by all three manifests. */
export type ManifestEntry = { id: string; path?: string; file?: string; [key: string]: unknown };
export type Manifest = { version?: string | number; entries?: ManifestEntry[]; [key: string]: unknown };

const jsonCache = new Map<string, Promise<unknown | null>>();
export function fetchJson<T = unknown>(url: string): Promise<T | null> {
  if (!jsonCache.has(url)) {
    jsonCache.set(
      url,
      (async () => {
        if (url !== STUDIO_INDEX_URL && !(await studioHas(url))) return null;
        try {
          const res = await fetch(url);
          if (!res.ok || (res.headers.get("content-type") ?? "").includes("text/html")) return null;
          return await res.json();
        } catch {
          return null;
        }
      })(),
    );
  }
  return jsonCache.get(url) as Promise<T | null>;
}

/** Flattens any manifest layout (array, {entries}, {assets}, {models}, {clips}, keyed object) to entries. */
export function manifestEntries(manifest: unknown): ManifestEntry[] {
  if (!manifest) return [];
  if (Array.isArray(manifest)) return manifest as ManifestEntry[];
  const m = manifest as Record<string, unknown>;
  for (const key of ["entries", "assets", "models", "files", "clips", "items"]) {
    const v = m[key];
    if (Array.isArray(v)) return v as ManifestEntry[];
    if (v && typeof v === "object")
      return Object.entries(v as Record<string, unknown>).map(([id, e]) => ({
        id,
        ...(typeof e === "string" ? { path: e } : (e as object)),
      }));
  }
  return [];
}

/** Resolve an id via a manifest to a URL under the given studio root. */
export async function resolveFromManifest(
  manifestUrl: string,
  root: string,
  id: string,
): Promise<string | null> {
  const entry = manifestEntries(await fetchJson(manifestUrl)).find((e) => e.id === id);
  const rel = entry?.path ?? entry?.file;
  if (typeof rel !== "string") return null;
  if (rel.startsWith("http")) return rel;
  if (rel.startsWith("/")) return assetUrl(rel);
  return `${root}/${rel.replace(/^(\.\/)?(assets|models|rigging-motion)\//, "")}`;
}

/**
 * Set of deliverable files ("models/characters/chrom.glb") published by vite at
 * /studio-index.json. When available, loaders skip files that do not exist
 * instead of probing (no 404 noise). If the index is missing, every URL is tried.
 */
let studioIndexPromise: Promise<Set<string> | null> | null = null;
export function studioIndex(): Promise<Set<string> | null> {
  studioIndexPromise ??= fetchJson<string[]>(STUDIO_INDEX_URL).then((list) =>
    Array.isArray(list) ? new Set(list) : null,
  );
  return studioIndexPromise;
}
export async function studioHas(url: string): Promise<boolean> {
  const index = await studioIndex();
  return !index || index.has(stripBase(url));
}

const gltfLoader = new GLTFLoader();
const gltfCache = new Map<string, Promise<GLTF | null>>();
export function loadGLB(url: string): Promise<GLTF | null> {
  if (!gltfCache.has(url)) {
    gltfCache.set(
      url,
      studioHas(url).then((ok) => (ok ? gltfLoader.loadAsync(url).catch(() => null) : null)),
    );
  }
  return gltfCache.get(url)!;
}

/** Load a model by manifest id, falling back to the conventional path models/<folder>/<id>.glb. */
export async function loadModel(id: string, folder = "props"): Promise<GLTF | null> {
  const url =
    (await resolveFromManifest(MANIFESTS.models, STUDIO.models, id)) ??
    `${STUDIO.models}/${folder}/${id}.glb`;
  return loadGLB(url);
}

const textureLoader = new THREE.TextureLoader();
export function loadTexture(url: string): Promise<THREE.Texture | null> {
  return textureLoader
    .loadAsync(url)
    .then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })
    .catch(() => null);
}

// ------------------------------------------------------------------ audio ---
const AUDIO_EXT = [".ogg", ".wav", ".mp3"];

type AudioManifest = {
  cueAliases?: Record<string, string>;
  fxAliases?: Record<string, string>;
  assets?: { id: string; path?: string; oggPath?: string; category?: string; volume?: number }[];
};
export function audioManifest(): Promise<AudioManifest | null> {
  return fetchJson<AudioManifest>(MANIFESTS.audio);
}

/** URL for a cue from assets/audio/audio-manifest.json (aliases applied, OGG preferred). */
async function audioManifestUrl(cue: string): Promise<string | null> {
  const m = await audioManifest();
  if (!m?.assets) return null;
  const id = m.cueAliases?.[cue] ?? cue;
  const entry = m.assets.find((a) => a.id === id);
  const rel = entry?.oggPath ?? entry?.path;
  return rel ? `${STUDIO.assets}/audio/${rel}` : null;
}
const bufferCache = new Map<string, Promise<AudioBuffer | null>>();

/** Decode an SFX/music cue: manifest id first, then assets/audio/<kind>/<cue>.{ogg,wav,mp3}. */
export function loadAudioCue(
  ctx: BaseAudioContext,
  cue: string,
  kind: "sfx" | "music" | "ambient" = "sfx",
): Promise<AudioBuffer | null> {
  const key = `${kind}/${cue}`;
  if (!bufferCache.has(key)) {
    bufferCache.set(
      key,
      (async () => {
        const fromManifest =
          (await audioManifestUrl(cue)) ?? (await resolveFromManifest(MANIFESTS.assets, STUDIO.assets, cue));
        const urls = fromManifest
          ? [fromManifest]
          : AUDIO_EXT.map((ext) => `${STUDIO.assets}/audio/${kind}/${cue}${ext}`);
        for (const url of urls) {
          if (!(await studioHas(url))) continue;
          try {
            const res = await fetch(url);
            if (!res.ok) continue;
            const type = res.headers.get("content-type") ?? "";
            if (type.includes("text/html")) continue; // SPA fallback, not a real file
            return await ctx.decodeAudioData(await res.arrayBuffer());
          } catch {
            /* try next */
          }
        }
        return null;
      })(),
    );
  }
  return bufferCache.get(key)!;
}

// ------------------------------------------------- drop-in Meshy / Mixamo alias resolution ---
/**
 * Bone-name alias resolution for drop-in Meshy / Mixamo / Blender / Unity / Unreal humanoid GLBs.
 * Mirrors rigging-motion/scripts/lib/meshy-rig-core.mjs (Case B remapper) + skeleton-spec.json `aliases`.
 * Canonical skeleton-spec names always win; aliases only fill bones the GLB does not name canonically.
 */
const CORE_BONES = RIDER_BONES.filter((b) => b !== "root");
const ALIAS_TABLE: Record<string, string> = {
  hips: "hips", pelvis: "hips", root_hips: "hips", spine: "hips", spine01: "hips", spine_01: "hips",
  spine1: "chest", spine2: "chest", spine02: "chest", spine_02: "chest", spine03: "chest", spine_03: "chest",
  chest: "chest", upperchest: "chest", torso: "chest",
  head: "head",
  leftarm: "armL", leftupperarm: "armL", upperarm_l: "armL", upper_arm_l: "armL", arml: "armL", arm_l: "armL",
  leftforearm: "forearmL", leftlowerarm: "forearmL", lowerarm_l: "forearmL", forearm_l: "forearmL", forearml: "forearmL",
  lefthand: "handL", hand_l: "handL", handl: "handL",
  rightarm: "armR", rightupperarm: "armR", upperarm_r: "armR", upper_arm_r: "armR", armr: "armR", arm_r: "armR",
  rightforearm: "forearmR", rightlowerarm: "forearmR", lowerarm_r: "forearmR", forearm_r: "forearmR", forearmr: "forearmR",
  righthand: "handR", hand_r: "handR", handr: "handR",
  leftupleg: "thighL", leftupperleg: "thighL", leftthigh: "thighL", thigh_l: "thighL", thighl: "thighL",
  leftleg: "shinL", leftlowerleg: "shinL", leftshin: "shinL", leftcalf: "shinL", shin_l: "shinL", calf_l: "shinL", shinl: "shinL",
  leftfoot: "shoeL", foot_l: "shoeL", shoe_l: "shoeL", shoel: "shoeL",
  rightupleg: "thighR", rightupperleg: "thighR", rightthigh: "thighR", thigh_r: "thighR", thighr: "thighR",
  rightleg: "shinR", rightlowerleg: "shinR", rightshin: "shinR", rightcalf: "shinR", shin_r: "shinR", calf_r: "shinR", shinr: "shinR",
  rightfoot: "shoeR", foot_r: "shoeR", shoe_r: "shoeR", shoer: "shoeR",
};

/** Strip DCC prefixes (mixamorig:, mixamorig1, Armature|, Bip01_, DEF-) and normalise separators. */
export function normalizeBoneName(name: string): string {
  return name
    .replace(/^(mixamorig\d*[:_]?|armature[|.:/_-]|bip01[_ ]?|def[_-]|valvebiped[._]?)/i, "")
    .replace(/[.\s-]/g, "_")
    .toLowerCase();
}

/** Canonical bone for a GLB node name, or null. */
export function canonicalBoneFor(name: string): string | null {
  if ((CORE_BONES as readonly string[]).includes(name)) return name;
  const stripped = normalizeBoneName(name);
  if ((CORE_BONES as readonly string[]).includes(stripped)) return stripped;
  if (ALIAS_TABLE[stripped]) return ALIAS_TABLE[stripped];
  const compact = stripped.replace(/_/g, "");
  if (ALIAS_TABLE[compact]) return ALIAS_TABLE[compact];
  // Blender .L/.R survive as _l/_r; fuzzy side + keyword match.
  const isL = /(^|_)l($|_)|left/.test(stripped);
  const isR = /(^|_)r($|_)|right/.test(stripped);
  if (isL !== isR) {
    const sfx = isL ? "L" : "R";
    if (/thumb|finger|index|middle|ring|pinky|toe|ball|twist|shoulder|clavicle/.test(stripped)) return null;
    if (/hand|wrist/.test(stripped)) return `hand${sfx}`;
    if (/forearm|lower_?arm|elbow/.test(stripped)) return `forearm${sfx}`;
    if (/upper_?arm|arm/.test(stripped)) return `arm${sfx}`;
    if (/foot|ankle|shoe/.test(stripped)) return `shoe${sfx}`;
    if (/shin|calf|lower_?leg|knee|^leg|leg/.test(stripped) && !/up_?leg|upper_?leg/.test(stripped)) return `shin${sfx}`;
    if (/thigh|up_?leg|upper_?leg/.test(stripped)) return `thigh${sfx}`;
    return null;
  }
  if (/^head/.test(stripped)) return "head";
  if (/chest|spine_?[23]|upper_?chest|torso/.test(stripped)) return "chest";
  if (/hips|pelvis/.test(stripped)) return "hips";
  return null;
}

export type ResolvedRig = { kind: "canonical" | "alias"; bones: Map<string, THREE.Object3D> };

/** Resolve the GLB's core bones. kind = "canonical" when every matched core bone already has its canonical name. */
export function resolveRigBones(model: THREE.Object3D, nodes: Map<string, THREE.Object3D>): ResolvedRig {
  const bones = new Map<string, THREE.Object3D>();
  let canonicalHits = 0;
  for (const b of CORE_BONES) {
    const n = nodes.get(b);
    if (n) {
      bones.set(b, n);
      canonicalHits++;
    }
  }
  if (canonicalHits >= 6) return { kind: "canonical", bones };
  const all: THREE.Object3D[] = [];
  model.traverse((o) => all.push(o));
  // Prefer joints (bones) over meshes with similar names; then nearer to the hips in the hierarchy.
  const rank = (o: THREE.Object3D) => ((o as THREE.Bone).isBone ? 0 : 1);
  for (const o of [...all].sort((a, b) => rank(a) - rank(b))) {
    if (!o.name || o.name.startsWith("socket_")) continue;
    const c = canonicalBoneFor(o.name);
    if (c && !bones.has(c)) bones.set(c, o);
  }
  return { kind: bones.size >= 6 && canonicalHits < 6 ? "alias" : "canonical", bones };
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

/** Meshy default export is +Z forward; CyberSkate canonical is -Z. Toes point forward when present. */
export function detectForward(
  model: THREE.Object3D,
  nodes: Map<string, THREE.Object3D>,
  bones: Map<string, THREE.Object3D>,
  gltf: GLTF,
): "-Z" | "+Z" {
  const extras = [gltf.asset?.extras, (model.userData as Record<string, unknown>)] as (Record<string, unknown> | undefined)[];
  for (const ex of extras) {
    const txt = ex ? JSON.stringify(ex).toLowerCase() : "";
    if (/-z forward|forward"?:\s*"?-z/.test(txt)) return "-Z";
    if (/\+z forward|forward"?:\s*"?\+?z/.test(txt)) return "+Z";
  }
  let toe: THREE.Object3D | undefined;
  let foot: THREE.Object3D | undefined;
  model.traverse((o) => {
    const n = normalizeBoneName(o.name || "");
    if (!toe && /toe|ball/.test(n)) {
      toe = o;
      foot = o.parent ?? undefined;
    }
  });
  if (!toe) {
    foot = bones.get("shoeL") ?? bones.get("shoeR");
    toe = foot?.children.find((c) => !c.name.startsWith("socket_"));
  }
  void nodes;
  if (toe && foot) {
    model.updateMatrixWorld(true);
    toe.getWorldPosition(_v);
    foot.getWorldPosition(_v2);
    const dz = _v.z - _v2.z;
    if (Math.abs(dz) > 1e-4) return dz > 0 ? "+Z" : "-Z";
  }
  return "+Z"; // Meshy Image-to-3D default
}

/** Bind-pose height -> metres factor (handles cm/mm exports and 0.01 armature scales). */
export function unitScaleFor(model: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(model);
  const h = box.max.y - box.min.y;
  if (!Number.isFinite(h) || h <= 1e-6) return 1;
  if (h > 20) return h > 200 ? 0.001 : 0.01;
  if (h < 0.2) return h < 0.02 ? 1000 : 100;
  return 1;
}

const SYNTH_SOCKETS: { name: string; parent: string; offset: [number, number, number] }[] = [
  { name: "socket_board", parent: "root", offset: [0, 0, -0.06] },
  { name: "socket_vehicle", parent: "root", offset: [0, 0, 0] },
  { name: "socket_spraycan_R", parent: "handR", offset: [0, -0.07, -0.02] },
  { name: "socket_vfx_hand_R", parent: "handR", offset: [0, -0.05, 0] },
  { name: "socket_vfx_hand_L", parent: "handL", offset: [0, -0.05, 0] },
  { name: "socket_blade_L", parent: "shoeL", offset: [0, -0.06, -0.05] },
  { name: "socket_blade_R", parent: "shoeR", offset: [0, -0.06, -0.05] },
  { name: "socket_grind_L", parent: "shoeL", offset: [0, -0.06, -0.03] },
  { name: "socket_grind_R", parent: "shoeR", offset: [0, -0.06, -0.03] },
];

/** Add missing canonical sockets to a drop-in alias rig (canonical offsets from the Pod 3/4 GLBs). */
export function synthesizeSockets(
  model: THREE.Object3D,
  nodes: Map<string, THREE.Object3D>,
  bones: Map<string, THREE.Object3D>,
): string[] {
  const made: string[] = [];
  const rootBone = bones.get("hips")?.parent ?? model;
  for (const s of SYNTH_SOCKETS) {
    if (nodes.has(s.name)) continue;
    const parent = s.parent === "root" ? rootBone : bones.get(s.parent);
    if (!parent) continue;
    const o = new THREE.Object3D();
    o.name = s.name;
    o.position.set(...s.offset);
    parent.add(o);
    nodes.set(s.name, o);
    made.push(s.name);
  }
  return made;
}

// ------------------------------------------------------- rider GLB binding ---
/**
 * rider.ts builds its procedural rig facing +Z and boot.ts turns it with `root.rotation.y = sim.yaw + PI`.
 * Canonical Pod 3/4 GLBs face -Z (rigging-motion/RIG_SPEC.md §1), so the GLB hangs under a wrapper
 * with rotation.y = PI (net world yaw = sim.yaw, the canonical convention) and every demo bone is
 * converted with demoToCanonical(): swap L<->R and Euler (x,y,z) -> (-x,y,-z), i.e. quaternion
 * (x,y,z,w) -> (-x,y,-z,w). Same mapping as skeleton-spec.json `demoMapping` (tested by Pod 4).
 */
export const DEMO_TO_CANONICAL: Record<string, string> = {
  hips: "hips",
  chest: "chest",
  head: "head",
  armL: "armR",
  armR: "armL",
  forearmL: "forearmR",
  forearmR: "forearmL",
  handL: "handR",
  handR: "handL",
  thighL: "thighR",
  thighR: "thighL",
  shinL: "shinR",
  shinR: "shinL",
  shoeL: "shoeR",
  shoeR: "shoeL",
};
const DEMO_HIP_Y = 0.9; // rider.ts hips rest height

export type RiderModelBinding = {
  id: string;
  source: "meshy" | "characters";
  rigMode: "canonical" | "mixamo" | "embedded_clips" | "static";
  wrapper: THREE.Group;
  model: THREE.Object3D;
  nodes: Map<string, THREE.Object3D>;
  pairs: [THREE.Object3D, THREE.Object3D][];
  hips: THREE.Object3D | null;
  hipsRestY: number;
  mixer: THREE.AnimationMixer | null;
  /** rest quaternions of secondary-chain joints (hair/cloth), for additive Pod 4 secondary motion */
  rest: Map<string, THREE.Quaternion>;
  /** mixamo/Meshy alias rigs: per pair, GLB bone rest + demo source rest (rest-relative retarget) */
  aliasRest: { targetRest: THREE.Quaternion; sourceRest: THREE.Quaternion }[];
  /** hips local-units -> metres factor (alias rigs with non-metre bone units) */
  hipsScale: number;
};
const riderBindings = new WeakMap<RiderRig, RiderModelBinding>();
export function riderBinding(rig: RiderRig): RiderModelBinding | null {
  return riderBindings.get(rig) ?? null;
}

/**
 * Swap the procedural rider for a Meshy drop-in GLB (/models/meshy/<id>.glb) or studio GLB
 * (/models/characters/<id>.glb). Auto-normalizes scale/ground/facing, applies JSRF cel-shading
 * + skinned inverted-hull ink outlines, and binds canonical/Mixamo bones, embedded AnimationMixer
 * clips, or static drop-ins. Returns false (procedural cel-shaded body kept) when no GLB exists.
 */
export async function attachRiderModel(rig: RiderRig, characterId = "chrom"): Promise<boolean> {
  const { loadMeshyCharacter, buildBonePairs } = await import("./meshyLoader.ts");
  const loaded = await loadMeshyCharacter(characterId);
  if (!loaded) return false;

  const { model, nodes, canonicalNodes, rigMode, source, mixer } = loaded;
  const sourceBones: Record<string, THREE.Object3D | undefined> = {
    hips: rig.hips,
    chest: rig.chest,
    head: rig.head,
    armL: rig.armL,
    armR: rig.armR,
    forearmL: rig.forearmL,
    forearmR: rig.forearmR,
    handL: rig.handL,
    handR: rig.handR,
    thighL: rig.thighL,
    thighR: rig.thighR,
    shinL: rig.shinL,
    shinR: rig.shinR,
    shoeL: rig.shoeL,
    shoeR: rig.shoeR,
  };
  const pairs = buildBonePairs(sourceBones, canonicalNodes);
  if (rigMode === "static" || (rigMode !== "embedded_clips" && pairs.length < 6)) {
    return false; // unrigged / unmappable drop-in: keep the animated procedural rider (safe fallback)
  }
  const aliasRig = rigMode === "mixamo";
  if (aliasRig) synthesizeDropInSockets(model, nodes, canonicalNodes);

  // Hide procedural body meshes (keep the board group, which stays gameplay-driven).
  for (const from of Object.values(sourceBones)) {
    from?.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !isInside(o, rig.board)) o.visible = false;
    });
  }

  const rest = new Map<string, THREE.Quaternion>();
  const driven = new Set<THREE.Object3D>(pairs.map(([, to]) => to));
  for (const [name, node] of nodes) {
    if (!name || name.startsWith("socket_") || RIDER_BONES.includes(name as (typeof RIDER_BONES)[number]))
      continue;
    if (aliasRig && driven.has(node)) continue; // alias-mapped core bone is driven by syncRiderModel
    rest.set(name, node.quaternion.clone());
  }
  // alias rigs: expose canonical bone names for socket/gear lookups
  if (aliasRig) for (const [canon, node] of canonicalNodes) if (!nodes.has(canon)) nodes.set(canon, node);

  const hips = canonicalNodes.get("hips") ?? nodes.get("hips") ?? null;
  const wrapper = new THREE.Group();
  wrapper.name = `studio_rider_${characterId}`;
  wrapper.rotation.y = Math.PI; // canonical -Z GLB under the +Z demo root => world yaw = sim.yaw
  wrapper.add(model);
  rig.root.add(wrapper);
  const aliasRest = pairs.map(([from, to]) => ({ targetRest: to.quaternion.clone(), sourceRest: from.quaternion.clone() }));
  let hipsScale = 1;
  if (aliasRig && hips) {
    rig.root.updateMatrixWorld(true);
    const ws = new THREE.Vector3();
    hips.getWorldScale(ws);
    const wrapScale = new THREE.Vector3();
    rig.root.getWorldScale(wrapScale);
    const rel = Math.abs(ws.y) / (Math.abs(wrapScale.y) || 1);
    hipsScale = rel > 1e-9 ? rel : 1;
  }
  riderBindings.set(rig, {
    aliasRest,
    hipsScale,
    id: characterId,
    source,
    rigMode,
    wrapper,
    model,
    nodes,
    pairs,
    hips,
    hipsRestY: hips?.userData.restY ?? (hips ? (hips.userData.restY = hips.position.y) : 0),
    mixer,
    rest,
  });
  return true;
}

const DROPIN_SOCKETS: { name: string; parent: string; offset: [number, number, number] }[] = [
  { name: "socket_board", parent: "root", offset: [0, 0, -0.06] },
  { name: "socket_vehicle", parent: "root", offset: [0, 0, 0] },
  { name: "socket_spraycan_R", parent: "handR", offset: [0, -0.07, -0.02] },
  { name: "socket_vfx_hand_R", parent: "handR", offset: [0, -0.05, 0] },
  { name: "socket_vfx_hand_L", parent: "handL", offset: [0, -0.05, 0] },
  { name: "socket_blade_L", parent: "shoeL", offset: [0, -0.06, -0.05] },
  { name: "socket_blade_R", parent: "shoeR", offset: [0, -0.06, -0.05] },
  { name: "socket_grind_L", parent: "shoeL", offset: [0, -0.06, -0.03] },
  { name: "socket_grind_R", parent: "shoeR", offset: [0, -0.06, -0.03] },
];

/**
 * Drop-in Meshy/Mixamo rigs ship without CyberSkate sockets: add the missing canonical sockets
 * (metre offsets from the Pod 3/4 GLBs, converted to the bone's local units) under canonical names.
 */
function synthesizeDropInSockets(
  model: THREE.Object3D,
  nodes: Map<string, THREE.Object3D>,
  bones: Map<string, THREE.Object3D>,
): string[] {
  const made: string[] = [];
  model.updateMatrixWorld(true);
  const ms = new THREE.Vector3();
  model.getWorldScale(ms);
  const rootBone = bones.get("hips")?.parent ?? model;
  for (const s of DROPIN_SOCKETS) {
    if (nodes.has(s.name)) continue;
    const parent = s.parent === "root" ? rootBone : bones.get(s.parent);
    if (!parent) continue;
    const ws = new THREE.Vector3();
    parent.getWorldScale(ws);
    const k = Math.abs(ws.y) > 1e-9 ? (Math.abs(ms.y) || 1) / Math.abs(ws.y) : 1;
    const o = new THREE.Object3D();
    o.name = s.name;
    o.position.set(s.offset[0] * k, s.offset[1] * k, s.offset[2] * k);
    parent.add(o);
    nodes.set(s.name, o);
    made.push(s.name);
  }
  return made;
}

/** Forget the binding (character switch); the wrapper is removed by the caller. */
export function detachRiderModel(rig: RiderRig) {
  const b = riderBindings.get(rig);
  if (!b) return;
  b.mixer?.stopAllAction();
  b.wrapper.removeFromParent();
  riderBindings.delete(rig);
}

export function syncRiderModel(rig: RiderRig) {
  const binding = riderBindings.get(rig);
  if (!binding) return;
  if (binding.rigMode === "mixamo") {
    // Rest-relative retarget for drop-in Meshy/Mixamo rigs: bone = rest * canonical(demo delta from demo rest).
    // Keeps the Meshy bind pose (T-pose arms, arbitrary rest axes) intact and layers the Pod 4 pose on top,
    // instead of overwriting the rest rotation with demo-space absolutes (which would snap T-pose arms down).
    for (let i = 0; i < binding.pairs.length; i++) {
      const [from, to] = binding.pairs[i];
      const ar = binding.aliasRest[i];
      if (!ar) continue;
      deltaQ.copy(ar.sourceRest).invert().multiply(from.quaternion);
      to.quaternion.copy(ar.targetRest).multiply(canonQ.set(-deltaQ.x, deltaQ.y, -deltaQ.z, deltaQ.w));
    }
  } else {
    for (const [from, to] of binding.pairs) {
      const q = from.quaternion;
      to.quaternion.set(-q.x, q.y, -q.z, q.w);
    }
  }
  if (binding.hips) {
    binding.hips.position.y =
      binding.hipsRestY + (rig.hips.position.y - DEMO_HIP_Y) / (binding.rigMode === "mixamo" ? binding.hipsScale : 1);
  } else if (binding.rigMode === "static" || binding.rigMode === "embedded_clips") {
    binding.wrapper.position.y = rig.hips.position.y - DEMO_HIP_Y;
  }
}

/** Tick embedded GLTF AnimationMixer clips when a non-canonical Meshy GLB is active. */
export function updateRiderMixer(rig: RiderRig, dt: number) {
  const binding = riderBindings.get(rig);
  if (binding?.mixer) binding.mixer.update(dt);
}

const deltaQ = new THREE.Quaternion();
const canonQ = new THREE.Quaternion();
const secondaryEuler = new THREE.Euler();
const secondaryQuat = new THREE.Quaternion();
/** Pod 4 SecondaryMotion output (bone name -> local Euler, canonical) applied on top of rest. */
export function applySecondaryMotion(rig: RiderRig, secondary: Record<string, [number, number, number]>) {
  const binding = riderBindings.get(rig);
  if (!binding) return 0;
  let n = 0;
  for (const name in secondary) {
    const node = binding.nodes.get(name);
    const rest = binding.rest.get(name);
    if (!node || !rest) continue;
    const e = secondary[name];
    secondaryQuat.setFromEuler(secondaryEuler.set(e[0], e[1], e[2]));
    node.quaternion.copy(rest).multiply(secondaryQuat);
    n++;
  }
  return n;
}

function isInside(o: THREE.Object3D, ancestor: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

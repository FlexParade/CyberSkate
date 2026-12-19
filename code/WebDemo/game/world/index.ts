/**
 * Large-world layer for the WebDemo: a streamed city ring around the Night-Market Lot built
 * from instanced street furniture (lamps, bollards, kiosks, containers, rails, buildings).
 * Geometry starts procedural; Pod 3 GLBs replace it per `instancing_group` / `lod_levels`
 * from the model manifest (docs/TECH_INTERFACE_SPECS.md §6).
 */
import * as THREE from "three";
import { isSoftwareWebGLMode } from "../perf";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { assetUrl, fetchJson, loadGLB, manifestEntries } from "../assets";
import { WORLD } from "./config";
import { InstancedWorld, type LodPart, type WorldStats } from "./instancing";

export { WORLD } from "./config";
export type { WorldStats } from "./instancing";

const lambert = (color: number, emissive = 0x000000, intensity = 0) =>
  new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity: intensity });
const part = (geometry: THREE.BufferGeometry, material: THREE.Material): LodPart => ({ geometry, material });
const moved = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);

function proceduralKinds() {
  const steel = lambert(0x3a4150);
  const neonCyan = lambert(0x3df0ff, 0x3df0ff, 1.4);
  const neonMag = lambert(0xff3d8a, 0xff3d8a, 1.2);
  const amber = lambert(0xffb83d, 0xffb83d, 0.6);
  const containerMat = lambert(0x2b4a66);
  const building = lambert(0x1c2838, 0x3df0ff, 0.04);
  const box = (w: number, h: number, d: number, y = h / 2) => moved(new THREE.BoxGeometry(w, h, d), 0, y, 0);
  return {
    lamp: {
      id: "prop_neon_streetlight",
      instancingGroup: "street_lamp",
      radius: 3.6,
      lods: [
        [
          part(moved(new THREE.CylinderGeometry(0.07, 0.1, 6, 10), 0, 3, 0), steel),
          part(moved(new THREE.BoxGeometry(1.4, 0.16, 0.3), 0.55, 6, 0), neonCyan),
        ],
        [
          part(moved(new THREE.CylinderGeometry(0.08, 0.1, 6, 5), 0, 3, 0), steel),
          part(moved(new THREE.BoxGeometry(1.4, 0.16, 0.3), 0.55, 6, 0), neonCyan),
        ],
        [part(box(0.2, 6.2, 0.2), neonCyan)],
      ] as [LodPart[], LodPart[], LodPart[]],
    },
    bollard: {
      id: "harbor_dock_bollard",
      instancingGroup: "bollard",
      radius: 0.7,
      lods: [
        [part(moved(new THREE.CylinderGeometry(0.16, 0.2, 0.9, 12), 0, 0.45, 0), amber)],
        [part(moved(new THREE.CylinderGeometry(0.16, 0.2, 0.9, 6), 0, 0.45, 0), amber)],
        [part(box(0.35, 0.9, 0.35), amber)],
      ] as [LodPart[], LodPart[], LodPart[]],
    },
    kiosk: {
      id: "env_holo_kiosk",
      instancingGroup: "kiosk",
      radius: 2.2,
      lods: [
        [
          part(box(1.6, 2.4, 1.2), steel),
          part(moved(new THREE.PlaneGeometry(1.3, 0.9), 0, 2.9, 0.62), neonMag),
        ],
        [
          part(box(1.6, 2.4, 1.2), steel),
          part(moved(new THREE.PlaneGeometry(1.3, 0.9), 0, 2.9, 0.62), neonMag),
        ],
        [part(box(1.6, 3.3, 1.2), neonMag)],
      ] as [LodPart[], LodPart[], LodPart[]],
    },
    container: {
      id: "harbor_container_40ft",
      instancingGroup: "container",
      radius: 6.4,
      lods: [
        [part(box(2.44, 2.6, 12.2), containerMat)],
        [part(box(2.44, 2.6, 12.2), containerMat)],
        [part(box(2.44, 2.6, 12.2), containerMat)],
      ] as [LodPart[], LodPart[], LodPart[]],
    },
    rail: {
      id: "rail_straight_flat",
      instancingGroup: "rail",
      radius: 3.2,
      lods: [
        [
          part(
            moved(new THREE.CylinderGeometry(0.04, 0.04, 6, 8).rotateX(Math.PI / 2), 0, 0.55, 0),
            neonCyan,
          ),
          part(box(0.08, 0.55, 0.08), steel),
        ],
        [part(moved(new THREE.BoxGeometry(0.08, 0.08, 6), 0, 0.55, 0), neonCyan)],
        [part(moved(new THREE.BoxGeometry(0.1, 0.1, 6), 0, 0.55, 0), neonCyan)],
      ] as [LodPart[], LodPart[], LodPart[]],
    },
    building: {
      id: "downtown_tower_a",
      instancingGroup: "building_block",
      radius: 22,
      occluder: true,
      lods: [
        [part(box(16, 34, 16), building)],
        [part(box(16, 34, 16), building)],
        [part(box(16, 34, 16), building)],
      ] as [LodPart[], LodPart[], LodPart[]],
    },
  };
}

/** Pod 3 ids that stand in for a group when the manifest has no instancing_group yet. */
const DEFAULT_GLB_FOR_GROUP: Record<string, string> = {
  street_lamp: "prop_neon_streetlight",
  container: "harbor_container_40ft",
  rail: "rail_straight_flat",
};

type ModelEntry = {
  id: string;
  glb?: string;
  path?: string;
  instancing_group?: string;
  lod_levels?: { level: number; glb: string; max_distance?: number; triangles?: number }[];
  bbox?: { min: number[]; max: number[] };
};

function partsFromGLB(gltf: GLTF): LodPart[] {
  const parts: LodPart[] = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    parts.push({ geometry: g, material: m });
  });
  return parts;
}

async function upgradeFromManifest(world: InstancedWorld, groups: string[]) {
  const sources: [string, string][] = [
    [assetUrl("/models/model_manifest.json"), assetUrl("/models")],
    [assetUrl("/models/environment/manifest.json"), assetUrl("/models/environment")],
  ];
  for (const [url, base] of sources) {
    const entries = manifestEntries(await fetchJson(url)) as ModelEntry[];
    if (!entries.length) continue;
    for (const group of groups) {
      const entry =
        entries.find((e) => e.instancing_group === group) ??
        entries.find((e) => e.id === DEFAULT_GLB_FOR_GROUP[group]);
      if (!entry) continue;
      const rel = (p: string) => (p.startsWith("/") ? assetUrl(p) : `${base}/${p.replace(/^\.\//, "")}`);
      const lodFiles = entry.lod_levels?.length
        ? [0, 1, 2].map((l) => entry.lod_levels!.find((x) => x.level === l)?.glb)
        : [entry.glb ?? entry.path, undefined, undefined];
      const loaded = await Promise.all(lodFiles.map((f) => (f ? loadGLB(rel(f)) : Promise.resolve(null))));
      if (!loaded[0]) continue;
      const tiers = loaded.map((g) => (g ? partsFromGLB(g) : null));
      if (tiers[0]!.length === 0 || tiers[0]!.length > 4) continue; // keep instancing batches lean
      const procedural = (
        world as unknown as { kinds: { instancingGroup: string; lods: LodPart[][] }[] }
      ).kinds.find((k) => k.instancingGroup === group);
      const lods = [0, 1, 2].map(
        (t) => tiers[t] ?? (t === 0 ? tiers[0]! : (procedural?.lods[t] ?? tiers[0]!)),
      ) as [LodPart[], LodPart[], LodPart[]];
      const b = entry.bbox;
      const radius = b
        ? Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2
        : undefined;
      world.upgradeKind(group, lods, radius);
    }
    return;
  }
}

export type WorldHandle = {
  world: InstancedWorld;
  update(camera: THREE.Camera, x: number, z: number, vx: number, vz: number, info?: THREE.WebGLInfo): void;
  stats: WorldStats;
  dispose(): void;
};

/** Build the streamed city ring and add it to the scene (lot itself stays untouched). */
export function mountWorld(scene: THREE.Scene): WorldHandle {
  const world = new InstancedWorld();
  const kinds = proceduralKinds();
  const k = {
    lamp: world.addKind(kinds.lamp),
    bollard: world.addKind(kinds.bollard),
    kiosk: world.addKind(kinds.kiosk),
    container: world.addKind(kinds.container),
    rail: world.addKind(kinds.rail),
    building: world.addKind(kinds.building),
  };
  const EXTENT = 600;
  const LOT = 55; // keep the playable Night-Market Lot clear
  const inLot = (x: number, z: number) => Math.abs(x) < LOT && Math.abs(z) < LOT;
  const skipOuterClutter = isSoftwareWebGLMode();
  if (!skipOuterClutter) for (let line = -EXTENT; line <= EXTENT; line += 100) {
    for (let t = -EXTENT; t <= EXTENT; t += 10) {
      for (const [x, z, yaw] of [
        [line + 7, t, 0],
        [t, line + 7, Math.PI / 2],
      ] as [number, number, number][]) {
        if (inLot(x, z)) continue;
        if (t % 20 === 0) world.place(k.lamp, x, 0, z, yaw);
        world.place(k.bollard, x - 2 * Math.cos(yaw), 0, z + 2 * Math.sin(yaw), yaw);
        if (t % 60 === 0) world.place(k.kiosk, x + 3 * Math.cos(yaw), 0, z - 3 * Math.sin(yaw), yaw);
        if (t % 50 === 0) world.place(k.rail, x - 5 * Math.cos(yaw), 0, z + 5 * Math.sin(yaw), yaw);
      }
    }
  }
  for (let bx = -EXTENT; bx < EXTENT; bx += 100)
    for (let bz = -EXTENT; bz < EXTENT; bz += 100) {
      for (const [ox, oz] of [
        [30, 30],
        [70, 30],
        [30, 70],
        [70, 70],
      ]) {
        const x = bx + ox;
        const z = bz + oz;
        if (inLot(x, z) || (Math.abs(x) < 70 && Math.abs(z) < 70)) continue;
        if (x > 0 && z > 0 && (ox + oz) % 40 === 0) {
          for (let s = 0; s < 3; s++) world.place(k.container, x - 6 + s * 3, 2.6 * (s % 2), z, 0);
        } else world.place(k.building, x, 0, z, 0, 0.8 + (Math.abs(bx * 7 + bz * 13 + ox) % 5) * 0.12);
      }
    }
  world.build();
  scene.add(world.group);
  if (!skipOuterClutter) void upgradeFromManifest(world, ["street_lamp", "bollard", "kiosk", "container", "rail", "building_block"]);
  const handle: WorldHandle = {
    world,
    stats: world.stats,
    update: (camera, x, z, vx, vz, info) => world.update(camera, x, z, vx, vz, info),
    dispose: () => {
      scene.remove(world.group);
      world.dispose();
    },
  };
  if (typeof window !== "undefined")
    (window as unknown as { __cyberskateWorld?: WorldHandle }).__cyberskateWorld = handle;
  return handle;
}

export const WORLD_FOG = WORLD.fog;

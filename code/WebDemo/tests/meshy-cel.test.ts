// CyberSkate WebDemo — Meshy Drop-In Loader, Cel/Toon Pipeline & Neon Trails unit tests.
// Run: node --test tests/meshy-cel.test.ts
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import {
  DEFAULT_INK_COLOR,
  OUTLINE_FLAG,
  applyCelPipeline,
  getCelGradientMap,
  toCelMaterial,
} from "../game/celPipeline.ts";
import {
  ALPHA_CHARACTERS,
  inspectRig,
  normalizeMeshyScene,
} from "../game/meshyLoader.ts";
import {
  RIDER_TRAIL_PALETTES,
  createNeonTrails,
} from "../game/neonTrails.ts";
import { ROSTER } from "../game/roster.ts";
import { createSim } from "../game/sim.ts";

const here = dirname(fileURLToPath(import.meta.url));
const studioRoot = join(here, "..", "..", "..");

test("models/meshy/manifest.json defines Chrom, Blaze, Talia, Volt drop-in contract", () => {
  const manifestPath = join(studioRoot, "models", "meshy", "manifest.json");
  assert.ok(existsSync(manifestPath), "models/meshy/manifest.json must exist");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.$schema, "cyberskate.meshy_dropin/1.0");
  const ids = (manifest.characters ?? []).map((c: { id: string }) => c.id);
  for (const id of ALPHA_CHARACTERS) {
    assert.ok(ids.includes(id), `manifest missing alpha character: ${id}`);
    const entry = manifest.characters.find((c: { id: string }) => c.id === id);
    assert.equal(entry.file, `${id}.glb`);
    assert.ok(entry.targetHeightM >= 1.65 && entry.targetHeightM <= 1.9);
  }
});

test("normalizeMeshyScene scales to target height, centers X/Z, and grounds min.y = 0", () => {
  const root = new THREE.Group();
  const geo = new THREE.BoxGeometry(1.2, 3.5, 0.8);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff }));
  mesh.position.set(2.0, 4.0, -1.5);
  root.add(mesh);

  const info = normalizeMeshyScene(root, { targetHeightM: 1.75, groundY: 0, facing: "+Z" });
  assert.equal(info.normalized, true);
  assert.ok(Math.abs(info.scale - 0.5) < 1e-4, `expected scale ~0.5, got ${info.scale}`);

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  assert.ok(Math.abs(size.y - 1.75) < 1e-3, `expected height 1.75, got ${size.y}`);
  assert.ok(Math.abs(box.min.y) < 1e-3, `expected grounded min.y = 0, got ${box.min.y}`);
  assert.ok(Math.abs(center.x) < 1e-3, `expected centered X, got ${center.x}`);
  assert.ok(Math.abs(center.z) < 1e-3, `expected centered Z, got ${center.z}`);
});

test("inspectRig classifies canonical, Mixamo, embedded_clips, and static rigs", () => {
  // 1. Canonical rig
  const canonical = new THREE.Group();
  for (const b of ["hips", "chest", "head", "armL", "armR", "thighL", "thighR"]) {
    const n = new THREE.Bone();
    n.name = b;
    canonical.add(n);
  }
  const r1 = inspectRig(canonical, []);
  assert.equal(r1.rigMode, "canonical");
  assert.ok(r1.canonicalNodes.has("hips") && r1.canonicalNodes.has("armL"));

  // 2. Mixamo / Meshy auto-rig aliases
  const mixamo = new THREE.Group();
  for (const b of [
    "mixamorigHips",
    "mixamorigSpine2",
    "mixamorigHead",
    "mixamorigLeftArm",
    "mixamorigRightArm",
    "mixamorigLeftUpLeg",
    "mixamorigRightUpLeg",
  ]) {
    const n = new THREE.Bone();
    n.name = b;
    mixamo.add(n);
  }
  const r2 = inspectRig(mixamo, []);
  assert.equal(r2.rigMode, "mixamo");
  assert.equal(r2.canonicalNodes.get("hips")?.name, "mixamorigHips");
  assert.equal(r2.canonicalNodes.get("chest")?.name, "mixamorigSpine2");
  assert.equal(r2.canonicalNodes.get("thighL")?.name, "mixamorigLeftUpLeg");

  // 3. Embedded clips without canonical bones
  const clipScene = new THREE.Group();
  const clip = new THREE.AnimationClip("SkateIdle", 1.0, []);
  const r3 = inspectRig(clipScene, [clip]);
  assert.equal(r3.rigMode, "embedded_clips");

  // 4. Static unrigged drop-in
  const staticScene = new THREE.Group();
  staticScene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
  const r4 = inspectRig(staticScene, []);
  assert.equal(r4.rigMode, "static");
});

test("celPipeline converts PBR materials to stepped MeshToonMaterial preserving albedo map", () => {
  const grad = getCelGradientMap(4);
  assert.equal(grad.minFilter, THREE.NearestFilter);
  assert.equal(grad.magFilter, THREE.NearestFilter);
  assert.equal(grad.generateMipmaps, false);

  const albedo = new THREE.DataTexture(new Uint8Array([255, 0, 128, 255]), 1, 1, THREE.RGBAFormat);
  const pbr = new THREE.MeshStandardMaterial({
    name: "meshy_jacket",
    color: 0x8a3dff,
    map: albedo,
    metalness: 0.85,
    roughness: 0.15,
  });

  const cel = toCelMaterial(pbr, { steps: 4, rimColor: "#9B4DFF", rimIntensity: 0.25 }) as THREE.MeshToonMaterial;
  assert.equal(cel.isMeshToonMaterial, true);
  assert.equal(cel.map, albedo, "albedo map must be preserved");
  assert.equal(cel.gradientMap, grad, "stepped gradient map must be attached");
  assert.equal("metalness" in cel, false, "PBR metalness must be stripped on MeshToonMaterial");
});

test("celPipeline adds BackSide ink outlines to both static Mesh and rigged SkinnedMesh (and skips transparent/shadow)", () => {
  const root = new THREE.Group();

  // Static opaque mesh
  const staticMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.5, 0.5),
    new THREE.MeshStandardMaterial({ color: 0x3df0ff }),
  );
  staticMesh.name = "deck";
  root.add(staticMesh);

  // Rigged SkinnedMesh
  const skinGeo = new THREE.BoxGeometry(0.4, 1.0, 0.4);
  const count = skinGeo.attributes.position.count;
  skinGeo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[i * 4] = 1;
  skinGeo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  const b0 = new THREE.Bone();
  const skeleton = new THREE.Skeleton([b0]);
  const skinned = new THREE.SkinnedMesh(skinGeo, new THREE.MeshStandardMaterial({ color: 0xffc21a }));
  skinned.name = "rider_body";
  skinned.add(b0);
  skinned.bind(skeleton);
  root.add(skinned);

  // Transparent VFX mesh (must NOT get outlined)
  const vfxMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.4 }),
  );
  vfxMesh.name = "glow_vfx";
  root.add(vfxMesh);

  const stats = applyCelPipeline(root, { inkColor: DEFAULT_INK_COLOR, outlineWidth: 0.009, outlines: true });
  assert.equal(stats.materialsConverted, 2);
  assert.equal(stats.outlinesAdded, 2);
  assert.equal(stats.skinnedOutlinesAdded, 1);

  const skinnedOutline = root.children.find(
    (c) => c.userData?.[OUTLINE_FLAG] && (c as THREE.SkinnedMesh).isSkinnedMesh,
  ) as THREE.SkinnedMesh | undefined;
  assert.ok(skinnedOutline, "SkinnedMesh must get a sibling SkinnedMesh ink outline");
  assert.equal(skinnedOutline.skeleton, skinned.skeleton, "outline must share exact skeleton");
  assert.equal((skinnedOutline.material as THREE.MeshBasicMaterial).side, THREE.BackSide);

  // Idempotency: running applyCelPipeline a second time must not double-outline
  const stats2 = applyCelPipeline(root, { outlines: true });
  assert.equal(stats2.outlinesAdded, 0);
  assert.equal(stats2.materialsConverted, 0);
});

test("neonTrails exposes exact Chrom/Blaze/Talia/Volt palettes and updates ribbons cleanly", () => {
  assert.equal(RIDER_TRAIL_PALETTES.chrom.primaryHex, "#9B4DFF");
  assert.equal(RIDER_TRAIL_PALETTES.blaze.primaryHex, "#FFC21A");
  assert.equal(RIDER_TRAIL_PALETTES.talia.primaryHex, "#2E8BFF");
  assert.equal(RIDER_TRAIL_PALETTES.volt.primaryHex, "#29B6FF");

  // Every roster rider has a valid hex palette
  for (const r of ROSTER) {
    const pal = RIDER_TRAIL_PALETTES[r.id];
    assert.ok(pal, `missing trail palette for ${r.id}`);
    assert.match(pal.primaryHex, /^#[0-9a-fA-F]{6}$/);
  }

  const scene = new THREE.Scene();
  const trails = createNeonTrails(scene, "chrom");
  assert.equal(trails.state.primaryHex, "#9B4DFF");

  trails.setRider("blaze");
  assert.equal(trails.state.primaryHex, "#FFC21A");

  const fakeRig = {
    root: new THREE.Group(),
    shoeL: new THREE.Object3D(),
    shoeR: new THREE.Object3D(),
  } as unknown as Parameters<typeof trails.update>[0];
  const sim = createSim();
  sim.speed = 18;
  sim.mode = "grind";
  trails.update(fakeRig, sim, true, 1 / 60, 0.5);
  trails.update(fakeRig, sim, true, 1 / 60, 0.52);
  assert.equal(trails.state.intensity, "boost");

  trails.dispose();
});

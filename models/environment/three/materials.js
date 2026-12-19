// CyberSkate - Pod 3 shared cyberpunk PBR material factory.
// Palette is generated alongside the .glb files (recipes.js) so GLB materials and procedural materials share
// names, colours and hook keys ("cyberskate.mat.<name>").
//
// Assets Pod hooks:
//   registerTextureSet(name, { map, normalMap, roughnessMap, metalnessMap, aoMap, emissiveMap, repeat })
//   setEmissiveOverride(name, { color, intensity })        e.g. pulse neon, faction colours
//   registerDecalSlot(slot, texture, { opacity })          graffiti / signage / billboard screens
//   onMaterialCreated(fn)                                  global post-processing of every material
//   applyMaterialHooks(root)                               apply the above to a GLTFLoader scene
//   createDecalMesh(zone, texture?)                        planar decal quad for a manifest decal zone
import * as THREE from "three";
import { MATERIAL_PALETTE, ATLAS_LAYOUT } from "./recipes.js";

const textureSets = new Map();
const emissiveOverrides = new Map();
const decalSlots = new Map();
const createdCallbacks = [];
const cache = new Map();

export const MATERIAL_NAMES = Object.keys(MATERIAL_PALETTE);
export const materialHookKey = (name) => `cyberskate.mat.${name}`;
export const decalHookKey = (slot) => `cyberskate.decal.${slot}`;

function applyHooksTo(mat, name) {
  const tex = textureSets.get(name);
  if (tex) {
    for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"]) {
      if (tex[k]) {
        mat[k] = tex[k];
        if (tex.repeat) { tex[k].wrapS = tex[k].wrapT = THREE.RepeatWrapping; tex[k].repeat.set(tex.repeat[0], tex.repeat[1]); }
        if (k === "map" || k === "emissiveMap") tex[k].colorSpace = THREE.SRGBColorSpace;
      }
    }
    if (tex.map) mat.color.set(0xffffff);
  }
  const em = emissiveOverrides.get(name);
  if (em) {
    if (em.color !== undefined) mat.emissive.set(em.color);
    if (em.intensity !== undefined) mat.emissiveIntensity = em.intensity;
  }
  for (const fn of createdCallbacks) fn(mat, name);
  mat.needsUpdate = true;
  return mat;
}

// ---- GPU-instancing kit atlas (8x8 swatches, 32 px) - mirrors generator textures/kit_*_atlas*.png ----
export const ATLAS_MATERIAL_NAMES = ["kit_trim_atlas", "kit_emissive_atlas"];
const atlasTextures = {};
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const l2s = (c) => { c = Math.min(1, Math.max(0, c)); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; };
function atlasTexture(kind) {
  if (atlasTextures[kind]) return atlasTextures[kind];
  const { grid, cell, size, order, emissiveStrength } = ATLAS_LAYOUT;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = Math.floor(y / cell) * grid + Math.floor(x / cell);
    const def = MATERIAL_PALETTE[order[i]];
    let px = kind === "mr" ? [255, 255, 0, 255] : [0, 0, 0, 255];
    if (def) {
      if (kind === "base") px = [(def.color >> 16) & 255, (def.color >> 8) & 255, def.color & 255, 255];
      else if (kind === "mr") px = [255, Math.round(def.roughness * 255), Math.round(def.metalness * 255), 255];
      else if (def.emissiveIntensity > 0) {
        const k = Math.min(1, def.emissiveIntensity / emissiveStrength);
        px = [16, 8, 0].map((sh) => Math.round(l2s(s2l(((def.emissive >> sh) & 255) / 255) * k) * 255)).concat(255);
      }
    }
    data.set(px, (y * size + x) * 4);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.colorSpace = kind === "mr" ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter; t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.flipY = false; t.needsUpdate = true;
  t.name = `kit_atlas_${kind}`;
  return (atlasTextures[kind] = t);
}

function createAtlasMaterial(name, overrides = {}) {
  const emissive = name === "kit_emissive_atlas";
  const mat = new THREE.MeshStandardMaterial({
    name, map: atlasTexture("base"), color: 0xffffff,
    metalness: emissive ? 0 : 1, roughness: emissive ? 0.35 : 1,
    metalnessMap: emissive ? null : atlasTexture("mr"), roughnessMap: emissive ? null : atlasTexture("mr"),
    emissive: emissive ? 0xffffff : 0x000000, emissiveMap: emissive ? atlasTexture("emissive") : null,
    emissiveIntensity: emissive ? ATLAS_LAYOUT.emissiveStrength : 0,
  });
  mat.userData.cyberskateHook = materialHookKey(name);
  Object.assign(mat, overrides);
  return applyHooksTo(mat, name);
}

/** New MeshStandardMaterial from the palette (+ optional overrides), with Assets Pod hooks applied. */
export function createMaterial(name, overrides = {}) {
  if (ATLAS_MATERIAL_NAMES.includes(name)) return createAtlasMaterial(name, overrides);
  const def = MATERIAL_PALETTE[name];
  if (!def) throw new Error(`[cyberskate/env] unknown material "${name}"`);
  const mat = new THREE.MeshStandardMaterial({
    name,
    color: def.color,
    metalness: def.metalness,
    roughness: def.roughness,
    emissive: def.emissive,
    emissiveIntensity: def.emissiveIntensity,
    transparent: def.opacity < 1,
    opacity: def.opacity,
    side: def.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: def.opacity >= 1,
  });
  mat.userData.cyberskateHook = def.hook;
  Object.assign(mat, overrides);
  return applyHooksTo(mat, name);
}

/** Shared (cached) material instance - use for procedural builds to keep draw-state switches low. */
export function getMaterial(name) {
  if (!cache.has(name)) cache.set(name, createMaterial(name));
  return cache.get(name);
}

export function registerTextureSet(name, set) {
  textureSets.set(name, set);
  if (cache.has(name)) applyHooksTo(cache.get(name), name);
}

export function setEmissiveOverride(name, { color, intensity } = {}) {
  emissiveOverrides.set(name, { color, intensity });
  if (cache.has(name)) applyHooksTo(cache.get(name), name);
}

export function registerDecalSlot(slot, texture, opts = {}) {
  if (texture) texture.colorSpace = THREE.SRGBColorSpace;
  decalSlots.set(slot, { texture, ...opts });
}

export function getDecalSlot(slot) { return decalSlots.get(slot); }
export function onMaterialCreated(fn) { createdCallbacks.push(fn); }

/** Apply palette hooks to materials coming from GLTFLoader (matched by material.name). */
export function applyMaterialHooks(root, { shareMaterials = false } = {}) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m) => {
      if (!m || !(MATERIAL_PALETTE[m.name] || ATLAS_MATERIAL_NAMES.includes(m.name))) return m;
      if (shareMaterials) { m.dispose(); return getMaterial(m.name); }
      m.userData.cyberskateHook = materialHookKey(m.name);
      return applyHooksTo(m, m.name);
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  return root;
}

/** Planar decal quad for a decal zone ({center, normal, size, slot}). Texture falls back to the registered slot. */
export function createDecalMesh(zone, texture) {
  const slot = decalSlots.get(zone.slot) || {};
  const map = texture || slot.texture || null;
  const mat = new THREE.MeshStandardMaterial({
    name: `decal:${zone.name}`, map, transparent: true, opacity: slot.opacity ?? 1, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.8, metalness: 0.0,
    color: map ? 0xffffff : 0xff3d8a, emissive: zone.slot?.startsWith("billboard") || zone.slot?.startsWith("signage") ? 0xffffff : 0x000000,
    emissiveMap: zone.slot?.startsWith("billboard") || zone.slot?.startsWith("signage") ? map : null, emissiveIntensity: 0.8,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(zone.size[0], zone.size[1]), mat);
  const n = new THREE.Vector3(...zone.normal).normalize();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  if (Math.abs(n.y) > 0.99) mesh.rotateZ(0); // ground decals: plane X aligned with world X
  mesh.position.set(...zone.center).addScaledVector(n, 0.005);
  mesh.name = `decal:${zone.name}`;
  mesh.userData.cyberskateDecal = { ...zone, hook: decalHookKey(zone.slot) };
  return mesh;
}

export function disposeMaterialCache() {
  for (const m of cache.values()) m.dispose();
  cache.clear();
}

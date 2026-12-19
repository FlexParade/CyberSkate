# Three.js loader snippet (materials.json)
```ts
import * as THREE from "three";
const BASE = "/assets/"; const tl = new THREE.TextureLoader();
const tex = (p: string, srgb = false, rep = 1) => { const t = tl.load(BASE + p); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
export async function makeMaterial(id: string, meshMeters = 2) {
  const lib = await (await fetch(BASE + "materials/materials.json")).json(); const m = lib.materials[id].three;
  const rep = meshMeters * (m.repeatPerMeter ?? 0.5);
  const mat = new (m.type === "MeshPhysicalMaterial" ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({
    map: tex(m.map, true, rep), normalMap: tex(m.normalMap, false, rep), roughnessMap: tex(m.roughnessMap, false, rep),
    aoMap: tex(m.aoMap, false, rep), metalnessMap: m.metalnessMap ? tex(m.metalnessMap, false, rep) : null,
    roughness: m.roughness, metalness: m.metalness });
  if (m.emissiveMap) { mat.emissiveMap = tex(m.emissiveMap, true, rep); mat.emissive.set(0xffffff); mat.emissiveIntensity = m.emissiveIntensity; }
  return mat;
}
```
Fallback: if a texture 404s keep the WebDemo flat colours (boot.ts) — every material lists the district palette in style-guide.json.

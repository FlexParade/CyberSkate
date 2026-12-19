/**
 * M4 studio dressing from assets/asset_manifest.json (Art & UI + Audio pods, Technical Director wiring):
 *   skybox   districts.nightmarket.sky (equirect, skyboxes/skybox-spec.json) -> scene.background
 *   graffiti districts.nightmarket.graffiti -> decals on the lot wall (graffiti-manifest projection:
 *            plane offset 0.01 m, polygonOffset, transparent, depthWrite false, alphaTest 0.02)
 *   tag      the active rider's signature tag (characters[id].assets.tag or graffiti-manifest decal id)
 * Every lookup is optional; missing files keep the procedural look.
 */
import * as THREE from "three";
import { MANIFESTS, STUDIO, fetchJson, loadTexture, studioHas } from "./assets";
import type { RosterEntry } from "./roster";
import type { Wall } from "./sim";

type AssetManifest = {
  districts?: Record<string, { sky?: string; graffiti?: string[] }>;
  characters?: Record<string, { assets?: { tag?: string; portrait?: string; portraitSmall?: string } }>;
  visual?: { graffiti?: string };
};
type GraffitiManifest = {
  decals?: { id: string; files?: { png?: string }; worldSizeMeters?: [number, number]; width?: number; height?: number }[];
};

const url = (rel: string) => `${STUDIO.assets}/${rel.replace(/^(\.\/)?assets\//, "")}`;
export const assetManifest = () => fetchJson<AssetManifest>(MANIFESTS.assets);
async function graffitiManifest() {
  const m = await assetManifest();
  return fetchJson<GraffitiManifest>(url(m?.visual?.graffiti ?? "graffiti/graffiti-manifest.json"));
}

/** Portrait URL for the selector (null -> UI draws a palette badge). */
export async function portraitFor(id: string): Promise<string | null> {
  const a = (await assetManifest())?.characters?.[id]?.assets;
  const rel = a?.portraitSmall ?? a?.portrait;
  if (rel && (await studioHas(url(rel)))) return url(rel);
  const conv = url(`ui/characters/${id}_portrait_128.png`);
  return (await studioHas(conv)) ? conv : null;
}

async function tagUrl(entry: RosterEntry): Promise<{ src: string; size: [number, number] } | null> {
  const m = await assetManifest();
  const direct = m?.characters?.[entry.id]?.assets?.tag;
  const decal = (await graffitiManifest())?.decals?.find((d) => d.id === entry.tag || d.id === `${entry.id}_tag`);
  const rel = direct ?? decal?.files?.png;
  if (!rel || !(await studioHas(url(rel)))) return null;
  return { src: url(rel), size: decal?.worldSizeMeters ?? [4, 2.5] };
}

export type StudioScene = {
  setRiderTag(entry: RosterEntry): Promise<boolean>;
  stats: { sky: string | null; decals: string[]; riderTag: string | null };
  dispose(): void;
};

export function mountStudioScene(scene: THREE.Scene, wall: Wall | undefined, district = "nightmarket"): StudioScene {
  const group = new THREE.Group();
  group.name = "studio_dressing";
  scene.add(group);
  const stats: StudioScene["stats"] = { sky: null, decals: [], riderTag: null };
  const owned: { dispose(): void }[] = [];
  const decalGeo = new THREE.PlaneGeometry(1, 1);
  owned.push(decalGeo);
  // decals live on the lot-facing (-X) side of the wall-ride wall
  const place = (tex: THREE.Texture, along: number, y: number, w: number, h: number) => {
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      fog: true,
    });
    owned.push(mat, tex);
    const mesh = new THREE.Mesh(decalGeo, mat);
    const yaw = wall?.yaw ?? 0;
    const cx = wall?.x ?? 11;
    const cz = wall?.z ?? 0;
    // wall is a box 0.35 m thick, `length` along its local Z
    const nx = -Math.cos(yaw);
    const nz = Math.sin(yaw);
    mesh.position.set(cx + nx * 0.186 + Math.sin(yaw) * along, y, cz + nz * 0.186 + Math.cos(yaw) * along);
    mesh.rotation.y = yaw - Math.PI / 2;
    mesh.scale.set(w, h, 1);
    mesh.renderOrder = 2;
    group.add(mesh);
    return mesh;
  };

  void (async () => {
    const m = await assetManifest();
    const d = m?.districts?.[district];
    // Skybox: prefer the 512 px variant on mobile-class GPUs; full res elsewhere.
    if (d?.sky) {
      const small = d.sky.replace(/\.png$/, "_512.png");
      const mobile = typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) < 820;
      const rel = mobile && (await studioHas(url(small))) ? small : d.sky;
      const tex = (await studioHas(url(rel))) ? await loadTexture(url(rel)) : null;
      if (tex) {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        scene.background = tex;
        owned.push(tex);
        stats.sky = rel;
      }
    }
    const len = wall?.length ?? 22;
    const slots = [-len * 0.32, len * 0.02, len * 0.34];
    const files = (d?.graffiti ?? []).slice(0, slots.length);
    await Promise.all(
      files.map(async (rel, i) => {
        if (!(await studioHas(url(rel)))) return;
        const tex = await loadTexture(url(rel));
        if (!tex) return;
        const img = tex.image as { width?: number; height?: number } | undefined;
        const aspect = img?.width && img?.height ? img.width / img.height : 1.6;
        const h = 1.7;
        place(tex, slots[i], 1.25 + (i % 2) * 0.35, h * aspect, h);
        stats.decals.push(rel);
      }),
    );
  })();

  let tagMesh: THREE.Mesh | null = null;
  let tagToken = 0;
  return {
    stats,
    async setRiderTag(entry) {
      const token = ++tagToken;
      const t = await tagUrl(entry);
      if (token !== tagToken) return false;
      if (tagMesh) {
        group.remove(tagMesh);
        (tagMesh.material as THREE.MeshBasicMaterial).map?.dispose();
        (tagMesh.material as THREE.Material).dispose();
        tagMesh = null;
      }
      stats.riderTag = null;
      if (!t) return false;
      const tex = await loadTexture(t.src);
      if (!tex || token !== tagToken) return false;
      const [w, h] = t.size;
      tagMesh = place(tex, -(wall?.length ?? 22) * 0.02 - 0.0, 3.05, w * 0.8, h * 0.8);
      tagMesh.renderOrder = 3;
      stats.riderTag = t.src;
      return true;
    },
    dispose() {
      scene.remove(group);
      owned.forEach((o) => o.dispose());
    },
  };
}

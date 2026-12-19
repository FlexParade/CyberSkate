/**
 * CyberSkate Real-Time Cel / Toon Shading & Inverted-Hull Ink Outline Pipeline (Technical Director).
 *
 * Style target: Jet Set Radio Future / Bomb Rush Cyberfunk.
 * - Converts PBR (MeshStandardMaterial / MeshPhysicalMaterial) and Lambert/Phong materials into
 *   stepped MeshToonMaterial with a NearestFilter 4-band gradient ramp.
 * - Preserves Meshy albedo/diffuse textures (map, emissiveMap, normalMap, alphaMap) while
 *   eliminating muddy metallic/roughness PBR reflections.
 * - Adds subtle cel-stepped rim lighting via onBeforeCompile.
 * - Generates THREE.BackSide inverted-hull ink outlines (#0A0B12) that support BOTH static Mesh
 *   and rigged SkinnedMesh (sharing the exact same skeleton + bindMatrix so outlines deform
 *   cleanly with character animation).
 */
import * as THREE from "three";
import { isSoftwareWebGLMode, optimizeTextureForSoftwareWebGL } from "./perf.ts";

export const DEFAULT_INK_COLOR = 0x0e0d18;
export const DEFAULT_OUTLINE_WIDTH = 0.0105;
export const CEL_FLAG = "cyberskateCelApplied";
export const OUTLINE_FLAG = "cyberskateOutline";
export const NO_OUTLINE_FLAG = "cyberskateNoOutline";

export type CelPipelineOptions = {
  /** Ink outline color (hex). Default: #0A0B12 */
  inkColor?: number | string;
  /** World-space normal extrusion thickness in metres. Default: 0.0085 */
  outlineWidth?: number;
  /** Add inverted-hull BackSide outlines to opaque meshes. Default: true */
  outlines?: boolean;
  /** Optional subtle cel rim accent color (hex). Default: #3DF0FF */
  rimColor?: number | string;
  /** Rim highlight intensity (0 disables rim). Default: 0.22 */
  rimIntensity?: number;
  /** Number of discrete toon lighting steps (3 or 4). Default: 4 */
  steps?: 3 | 4;
};

export type CelPipelineStats = {
  materialsConverted: number;
  outlinesAdded: number;
  skinnedOutlinesAdded: number;
  meshesSkipped: number;
};

const gradientCache = new Map<number, THREE.DataTexture>();

/**
 * Create (and cache) a crisp NearestFilter stepped luminance ramp for MeshToonMaterial.
 * Uses RGBAFormat so it works reliably on WebGL1, WebGL2, and headless SwiftShader.
 */
export function getCelGradientMap(steps: 3 | 4 = 4): THREE.DataTexture {
  const cached = gradientCache.get(steps);
  if (cached) return cached;

  const bands = steps === 3 ? [64, 156, 255] : [56, 128, 210, 255];
  const data = new Uint8Array(bands.length * 4);
  for (let i = 0; i < bands.length; i++) {
    const v = bands[i];
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, bands.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  gradientCache.set(steps, tex);
  return tex;
}

const outlineMatCache = new Map<string, THREE.MeshBasicMaterial>();

/**
 * Shared BackSide ink-outline material that extrudes vertices along objectNormal.
 * Because it builds on MeshBasicMaterial + onBeforeCompile, Three.js automatically injects
 * full SkinnedMesh skinning, morph targets, and fog chunks with zero custom skinning boilerplate.
 */
export function getInvertedHullMaterial(
  inkColor: number | string = DEFAULT_INK_COLOR,
  outlineWidth = DEFAULT_OUTLINE_WIDTH,
): THREE.MeshBasicMaterial {
  const col = new THREE.Color(inkColor);
  const key = `${col.getHexString()}_${outlineWidth.toFixed(4)}`;
  const existing = outlineMatCache.get(key);
  if (existing) return existing;

  const mat = new THREE.MeshBasicMaterial({
    color: col,
    side: THREE.BackSide,
    fog: true,
    depthWrite: true,
    toneMapped: false,
  });
  mat.userData[OUTLINE_FLAG] = true;
  mat.userData.outlineWidth = outlineWidth;
  mat.customProgramCacheKey = () => `cyberskate_ink_hull_${key}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineWidth = { value: outlineWidth };
    shader.vertexShader =
      "uniform float uOutlineWidth;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "vec4 _mvInk = modelViewMatrix * vec4( transformed, 1.0 );",
          "float _inkDist = length( _mvInk.xyz );",
          "float _inkExtrude = clamp( uOutlineWidth * (0.68 + _inkDist * 0.045), 0.005, 0.030 );",
          "#ifdef USE_NORMAL",
          "  transformed += normalize( objectNormal ) * _inkExtrude;",
          "#else",
          "  transformed += normalize( normal ) * _inkExtrude;",
          "#endif",
        ].join("\n"),
      );
  };
  outlineMatCache.set(key, mat);
  return mat;
}

function isTransparentOrVfxMaterial(mat: THREE.Material): boolean {
  if (mat.blending === THREE.AdditiveBlending) return true;
  if (mat.transparent && mat.opacity < 0.92) return true;
  if (mat.userData?.[OUTLINE_FLAG] || mat.userData?.[NO_OUTLINE_FLAG]) return true;
  return false;
}

function shouldSkipMesh(mesh: THREE.Mesh): boolean {
  const name = mesh.name.toLowerCase();
  if (mesh.userData?.[OUTLINE_FLAG] || mesh.userData?.celSkip) return true;
  if (name === "shadow" || name.includes("vfx") || name.includes("trail") || name.includes("spark")) return true;
  return false;
}

/**
 * Convert a PBR (MeshStandardMaterial / MeshPhysicalMaterial) or Lambert/Phong material into a
 * crisp JSRF/BRC MeshToonMaterial. Preserves albedo/diffuse maps and colors while stripping
 * metallic/roughness PBR reflections so Meshy textures read clean and cel-shaded.
 */
export function toCelMaterial(
  src: THREE.Material,
  opts: Pick<CelPipelineOptions, "steps" | "rimColor" | "rimIntensity"> = {},
): THREE.Material {
  if (src.userData?.[OUTLINE_FLAG] || src.userData?.[CEL_FLAG]) return src;
  if ((src as THREE.ShaderMaterial).isShaderMaterial || (src as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
    return src;
  }

  const pbr = src as THREE.MeshStandardMaterial & THREE.MeshLambertMaterial;
  const gradientMap = getCelGradientMap(opts.steps ?? 4);

  // Preserve albedo/diffuse map cleanly in sRGB; drop metalnessMap / roughnessMap / envMap reflections.
  const map = pbr.map ?? null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    optimizeTextureForSoftwareWebGL(map, 512);
  }
  if (pbr.emissiveMap) optimizeTextureForSoftwareWebGL(pbr.emissiveMap, 512);

  // Slight lift if a Meshy material had very high metalness (which darkens diffuse in PBR)
  const baseColor = pbr.color ? pbr.color.clone() : new THREE.Color(0xffffff);
  if (typeof pbr.metalness === "number" && pbr.metalness > 0.55) {
    baseColor.lerp(new THREE.Color(0xffffff), 0.14);
  }

  if (isSoftwareWebGLMode()) {
    const fast = new THREE.MeshBasicMaterial({
      name: src.name ? `${src.name}_cel` : "cyberskate_cel",
      color: baseColor,
      map,
      alphaMap: pbr.alphaMap ?? null,
      transparent: src.transparent,
      opacity: src.opacity,
      alphaTest: src.alphaTest,
      side: src.side,
      vertexColors: src.vertexColors,
      fog: true,
      depthWrite: src.depthWrite,
      depthTest: src.depthTest,
    });
    fast.userData = { ...src.userData, [CEL_FLAG]: true, flattenedPbr: true };
    return fast as unknown as THREE.MeshToonMaterial;
  }
  const toon = new THREE.MeshToonMaterial({
    name: src.name ? `${src.name}_cel` : "cyberskate_cel",
    color: baseColor,
    map,
    gradientMap,
    alphaMap: pbr.alphaMap ?? null,
    transparent: src.transparent,
    opacity: src.opacity,
    alphaTest: src.alphaTest,
    side: src.side,
    vertexColors: src.vertexColors,
    emissive: pbr.emissive ? pbr.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: pbr.emissiveMap ?? null,
    emissiveIntensity: pbr.emissiveIntensity ?? 1,
    normalMap: pbr.normalMap ?? null,
    normalScale: pbr.normalScale ? pbr.normalScale.clone() : new THREE.Vector2(0.65, 0.65),
    fog: true,
    depthWrite: src.depthWrite,
    depthTest: src.depthTest,
  });

  // Preserve any custom userData (e.g. characterSwitch baseEmissive slot)
  toon.userData = { ...src.userData, [CEL_FLAG]: true, flattenedPbr: true };

  // Subtle cel-stepped rim highlight so character silhouettes pop against night-market backdrops
  const rimIntensity = opts.rimIntensity ?? 0.34;
  if (rimIntensity > 0) {
    const rimCol = new THREE.Color(opts.rimColor ?? 0x3df0ff);
    const rimKey = `${rimCol.getHexString()}_${rimIntensity.toFixed(2)}`;
    toon.customProgramCacheKey = () => `cyberskate_cel_rim_${rimKey}`;
    toon.onBeforeCompile = (shader) => {
      shader.uniforms.uCelRimColor = { value: rimCol };
      shader.uniforms.uCelRimIntensity = { value: rimIntensity };
      shader.fragmentShader =
        "uniform vec3 uCelRimColor;\nuniform float uCelRimIntensity;\n" +
        shader.fragmentShader.replace(
          "#include <dithering_fragment>",
          [
            "float _celLuma = dot( gl_FragColor.rgb, vec3(0.299, 0.587, 0.114) );",
            "float _shadowMask = 1.0 - smoothstep( 0.08, 0.34, _celLuma );",
            "gl_FragColor.rgb = mix( gl_FragColor.rgb, max( gl_FragColor.rgb, vec3(0.106, 0.082, 0.220) ), _shadowMask * 0.42 );",
            "vec3 _rimV = normalize( vViewPosition );",
            "float _rimNdotV = clamp( dot( normalize( normal ), _rimV ), 0.0, 1.0 );",
            "float _rimStep = smoothstep( 0.56, 0.68, 1.0 - _rimNdotV );",
            "gl_FragColor.rgb += uCelRimColor * (_rimStep * uCelRimIntensity);",
            "#include <dithering_fragment>",
          ].join("\n"),
        );
    };
  }

  return toon;
}

/**
 * Create and attach a BackSide inverted-hull ink outline for a Mesh or SkinnedMesh.
 * For SkinnedMesh, creates a sibling SkinnedMesh bound to the exact same skeleton & bindMatrix.
 */
export function addInvertedHullOutline(
  mesh: THREE.Mesh | THREE.SkinnedMesh,
  inkColor: number | string = DEFAULT_INK_COLOR,
  outlineWidth = DEFAULT_OUTLINE_WIDTH,
): THREE.Mesh | THREE.SkinnedMesh | null {
  if (isSoftwareWebGLMode()) return null;
  if (shouldSkipMesh(mesh) || mesh.userData?.[NO_OUTLINE_FLAG]) return null;
  if (mesh.userData?.hasCyberskateOutline) return null;

  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (mats.length === 0 || mats.every((m) => !m || isTransparentOrVfxMaterial(m))) return null;

  // Skip tiny decorative sub-meshes (bolts/rivets/wheels < 6 cm) to preserve <=150 draw-call §2D budget
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  if (mesh.geometry.boundingBox) {
    const s = mesh.geometry.boundingBox.getSize(new THREE.Vector3());
    if (Math.max(s.x, s.y, s.z) < 0.06) return null;
  }

  // Ensure normals exist for vertex extrusion
  if (!mesh.geometry.getAttribute("normal")) {
    mesh.geometry.computeVertexNormals();
  }

  const outlineMat = getInvertedHullMaterial(inkColor, outlineWidth);
  const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh === true && !!(mesh as THREE.SkinnedMesh).skeleton;
  if (isSkinned && isSoftwareWebGLMode()) return null;

  if (isSkinned) {
    const skinned = mesh as THREE.SkinnedMesh;
    const outline = new THREE.SkinnedMesh(skinned.geometry, outlineMat);
    outline.name = `${skinned.name || "skinned"}_ink_outline`;
    outline.bind(skinned.skeleton, skinned.bindMatrix);
    outline.position.copy(skinned.position);
    outline.quaternion.copy(skinned.quaternion);
    outline.scale.copy(skinned.scale);
    outline.frustumCulled = false;
    outline.castShadow = false;
    outline.receiveShadow = false;
    outline.userData[OUTLINE_FLAG] = true;
    (skinned.parent ?? skinned).add(outline);
    skinned.userData.hasCyberskateOutline = true;
    return outline;
  }

  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.name = `${mesh.name || "mesh"}_ink_outline`;
  outline.frustumCulled = mesh.frustumCulled;
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.userData[OUTLINE_FLAG] = true;
  mesh.add(outline);
  mesh.userData.hasCyberskateOutline = true;
  return outline;
}

/**
 * Apply the full JSRF / Bomb Rush Cyberfunk cel-shading + inverted-hull outline pipeline to a
 * loaded GLB scene or procedural character hierarchy. Idempotent (safe to call multiple times).
 */
export function applyCelPipeline(root: THREE.Object3D, opts: CelPipelineOptions = {}): CelPipelineStats {
  const stats: CelPipelineStats = {
    materialsConverted: 0,
    outlinesAdded: 0,
    skinnedOutlinesAdded: 0,
    meshesSkipped: 0,
  };
  const wantOutlines = opts.outlines ?? true;
  const inkColor = opts.inkColor ?? DEFAULT_INK_COLOR;
  const outlineWidth = opts.outlineWidth ?? DEFAULT_OUTLINE_WIDTH;

  // Snapshot mesh list before mutating hierarchy (adding sibling outlines during traverse is unsafe)
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) meshes.push(mesh);
  });

  const matMap = new Map<THREE.Material, THREE.Material>();

  for (const mesh of meshes) {
    if (shouldSkipMesh(mesh)) {
      stats.meshesSkipped++;
      continue;
    }

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => {
        if (!m) return m;
        let next = matMap.get(m);
        if (!next) {
          next = toCelMaterial(m, opts);
          matMap.set(m, next);
          if (next !== m) stats.materialsConverted++;
        }
        return next;
      });
    } else if (mesh.material) {
      const m = mesh.material;
      let next = matMap.get(m);
      if (!next) {
        next = toCelMaterial(m, opts);
        matMap.set(m, next);
        if (next !== m) stats.materialsConverted++;
      }
      mesh.material = next;
    }

    if (wantOutlines) {
      const outline = addInvertedHullOutline(mesh, inkColor, outlineWidth);
      if (outline) {
        stats.outlinesAdded++;
        if ((outline as THREE.SkinnedMesh).isSkinnedMesh) stats.skinnedOutlinesAdded++;
      }
    }
  }

  return stats;
}

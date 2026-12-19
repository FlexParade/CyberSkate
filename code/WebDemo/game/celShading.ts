/**
 * CyberSkate WebDemo — JSRF / Bomb Rush Cyberfunk Cel-Shading, Ink Outlines & Selective Bloom
 * (Art & UI Director, Alpha Sprint).
 *
 * Designed so BOTH procedural meshes (rider.ts, boot.ts) AND drop-in Meshy .glb models
 * (assets.ts attachRiderModel, loadout.ts prepareGear) automatically get:
 *   1. Crisp 4-band stepped toon ramp with cool-indigo shadow tinting (#1B1538) instead of muddy grey.
 *   2. Stepped Fresnel neon rim highlight tinted to the active rider's signature color.
 *   3. Distance-compensated dark-indigo ink outlines (#0E0D18) via vertex-normal extrusion,
 *      supporting both rigid Mesh and animated SkinnedMesh (shares skeleton + bindMatrix).
 *   4. Selective UnrealBloomPass (threshold 0.86, strength 0.42, radius 0.35) so neon rails,
 *      skate trails, wheels, and signage pop without washing out cel-shaded characters or HUD.
 */
import * as THREE from "three";
import { isSoftwareWebGLMode, optimizeTextureForSoftwareWebGL } from "./perf.ts";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export const CEL_STYLE = {
  inkColor: 0x0e0d18,
  shadowTint: 0x1b1538,
  defaultRimColor: 0x7cf6ff,
  toonBands: [56, 128, 210, 255] as const,
  outline: {
    character: 0.011,
    gear: 0.008,
    world: 0.015,
    min: 0.005,
    max: 0.032,
  },
  bloom: {
    threshold: 0.86,
    strength: 0.42,
    mobileStrength: 0.3,
    radius: 0.35,
  },
  exposure: 1.08,
} as const;

let sharedGradientMap: THREE.DataTexture | null = null;

/** 4-band stepped toon ramp (NearestFilter, no mipmaps) for crisp JSRF / BRC cel bands. */
export function getToonGradientMap(): THREE.DataTexture {
  if (sharedGradientMap) return sharedGradientMap;
  const bands = CEL_STYLE.toonBands;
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
  tex.needsUpdate = true;
  sharedGradientMap = tex;
  return tex;
}

export type CelMaterialOptions = {
  color?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  rimColor?: THREE.ColorRepresentation;
  rimStrength?: number;
  shadowTintStrength?: number;
  map?: THREE.Texture | null;
  emissiveMap?: THREE.Texture | null;
  transparent?: boolean;
  opacity?: number;
  alphaTest?: number;
  side?: THREE.Side;
  vertexColors?: boolean;
};

type CelUniforms = {
  uRimColor: { value: THREE.Color };
  uRimStrength: { value: number };
  uShadowTint: { value: THREE.Color };
  uShadowTintStrength: { value: number };
};

function attachCelShaderHooks(
  mat: THREE.MeshToonMaterial,
  rimColor: THREE.ColorRepresentation,
  rimStrength: number,
  shadowTintStrength: number,
) {
  const uniforms: CelUniforms = {
    uRimColor: { value: new THREE.Color(rimColor) },
    uRimStrength: { value: rimStrength },
    uShadowTint: { value: new THREE.Color(CEL_STYLE.shadowTint) },
    uShadowTintStrength: { value: shadowTintStrength },
  };
  mat.userData.__celUniforms = uniforms;
  mat.customProgramCacheKey = () => "cyberskate_cel_v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uShadowTint = uniforms.uShadowTint;
    shader.uniforms.uShadowTintStrength = uniforms.uShadowTintStrength;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform vec3 uShadowTint;
uniform float uShadowTintStrength;`,
      )
      .replace(
        "#include <dithering_fragment>",
        `{
  // Saturated cool-indigo shadow floor (prevents muddy grey toon shadows)
  float luma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  float shadowMask = 1.0 - smoothstep(0.08, 0.34, luma);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, max(gl_FragColor.rgb, uShadowTint), shadowMask * uShadowTintStrength);

  // Crisp stepped Fresnel rim highlight (JSRF / BRC edge pop)
  vec3 viewDir = normalize(vViewPosition);
  vec3 nrm = normalize(vNormal);
  float fresnel = 1.0 - max(dot(nrm, viewDir), 0.0);
  float rimBand = smoothstep(0.54, 0.68, pow(fresnel, 2.4));
  gl_FragColor.rgb += uRimColor * (rimBand * uRimStrength);
}
#include <dithering_fragment>`,
      );
  };
}

/** Create a stylized 4-band cel-shaded material with cool-indigo shadow lift + neon rim highlight. */
export function createCelMaterial(opts: CelMaterialOptions = {}): THREE.MeshToonMaterial {
  if (opts.map) optimizeTextureForSoftwareWebGL(opts.map, 512);
  if (opts.emissiveMap) optimizeTextureForSoftwareWebGL(opts.emissiveMap, 512);
  if (isSoftwareWebGLMode()) {
    const lambert = new THREE.MeshLambertMaterial({
      color: opts.color ?? 0xffffff,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      map: opts.map ?? null,
      emissiveMap: opts.emissiveMap ?? null,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
      alphaTest: opts.alphaTest ?? 0,
      side: opts.side ?? THREE.FrontSide,
      vertexColors: opts.vertexColors ?? false,
    });
    lambert.userData.__cyberskateCel = true;
    return lambert as unknown as THREE.MeshToonMaterial;
  }
  const mat = new THREE.MeshToonMaterial({
    color: opts.color ?? 0xffffff,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    gradientMap: getToonGradientMap(),
    map: opts.map ?? null,
    emissiveMap: opts.emissiveMap ?? null,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    alphaTest: opts.alphaTest ?? 0,
    side: opts.side ?? THREE.FrontSide,
    vertexColors: opts.vertexColors ?? false,
  });
  attachCelShaderHooks(
    mat,
    opts.rimColor ?? CEL_STYLE.defaultRimColor,
    opts.rimStrength ?? 0.36,
    opts.shadowTintStrength ?? 0.42,
  );
  return mat;
}

/**
 * Convert any PBR / Lambert material (including Meshy .glb MeshStandardMaterial) into our
 * stepped 4-band cel-shaded toon material while preserving textures and emissive maps.
 */
export function convertToCelMaterial(
  src: THREE.Material,
  opts: { rimColor?: THREE.ColorRepresentation; rimStrength?: number; shadowTintStrength?: number } = {},
): THREE.Material {
  if (src.userData.__celUniforms || src.userData.__inkOutline) return src;
  if (src instanceof THREE.MeshBasicMaterial || src instanceof THREE.ShaderMaterial) return src;
  const anyMat = src as THREE.MeshStandardMaterial & THREE.MeshLambertMaterial;
  const cel = createCelMaterial({
    color: anyMat.color ? anyMat.color.clone() : 0xffffff,
    emissive: anyMat.emissive ? anyMat.emissive.clone() : 0x000000,
    emissiveIntensity: anyMat.emissiveIntensity ?? 1,
    map: anyMat.map ?? null,
    emissiveMap: anyMat.emissiveMap ?? null,
    transparent: anyMat.transparent,
    opacity: anyMat.opacity,
    alphaTest: anyMat.alphaTest,
    side: anyMat.side,
    vertexColors: anyMat.vertexColors,
    rimColor: opts.rimColor ?? CEL_STYLE.defaultRimColor,
    rimStrength: opts.rimStrength ?? 0.34,
    shadowTintStrength: opts.shadowTintStrength ?? 0.38,
  });
  cel.name = src.name ? `${src.name}_cel` : "cel_mat";
  if (anyMat.userData?.baseEmissive !== undefined) {
    cel.userData.baseEmissive = anyMat.userData.baseEmissive;
  }
  return cel;
}

const inkMaterialCache = new Map<string, THREE.MeshBasicMaterial>();

/**
 * Dark-indigo (#0E0D18) inverted-hull outline material using vertex-normal extrusion.
 * Automatically scales slightly with camera distance so outlines stay crisp up close
 * and never blob out at distance, and works on both rigid and skinned GLB meshes.
 */
export function createInkOutlineMaterial(
  thickness: number = CEL_STYLE.outline.character,
  color: THREE.ColorRepresentation = CEL_STYLE.inkColor,
): THREE.MeshBasicMaterial {
  const key = `${thickness.toFixed(4)}_${new THREE.Color(color).getHexString()}`;
  const cached = inkMaterialCache.get(key);
  if (cached) return cached;

  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  mat.userData.__inkOutline = true;
  mat.customProgramCacheKey = () => `cyberskate_ink_v1_${key}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineThickness = { value: thickness };
    shader.uniforms.uMinThickness = { value: CEL_STYLE.outline.min };
    shader.uniforms.uMaxThickness = { value: CEL_STYLE.outline.max };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uOutlineThickness;
uniform float uMinThickness;
uniform float uMaxThickness;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  vec4 mvOrig = modelViewMatrix * vec4(transformed, 1.0);
  float camDist = length(mvOrig.xyz);
  float extrude = clamp(uOutlineThickness * (0.68 + camDist * 0.045), uMinThickness, uMaxThickness);
  transformed += normalize(normal) * extrude;
}`,
      );
  };
  inkMaterialCache.set(key, mat);
  return mat;
}

export type ApplyCelOptions = {
  outlineThickness?: number;
  inkColor?: THREE.ColorRepresentation;
  rimColor?: THREE.ColorRepresentation;
  rimStrength?: number;
  addOutlines?: boolean;
};

/**
 * Apply JSRF / BRC cel-shading and distance-compensated ink outlines to an entire
 * Object3D hierarchy (works identically on procedural riders and drop-in Meshy .glb models).
 */
export function applyCelToHierarchy(root: THREE.Object3D, opts: ApplyCelOptions = {}): void {
  const thickness: number = opts.outlineThickness ?? CEL_STYLE.outline.character;
  const inkMat = createInkOutlineMaterial(thickness, opts.inkColor ?? CEL_STYLE.inkColor);
  const addOutlines = (opts.addOutlines ?? true) && !isSoftwareWebGLMode();
  const targets: THREE.Mesh[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.userData.__inkOutline || mesh.name === "shadow" || mesh.name.startsWith("__ink_")) return;
    targets.push(mesh);
  });

  for (const mesh of targets) {
    // 1. Convert materials to 4-band cel-shaded MeshToonMaterial
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) =>
        convertToCelMaterial(m, { rimColor: opts.rimColor, rimStrength: opts.rimStrength }),
      );
    } else if (mesh.material) {
      mesh.material = convertToCelMaterial(mesh.material, {
        rimColor: opts.rimColor,
        rimStrength: opts.rimStrength,
      });
    }

    // 2. Attach vertex-normal inverted-hull ink outline (skip transparent/VFX meshes)
    const firstMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const isTransparent = firstMat && "transparent" in firstMat && (firstMat as THREE.Material).transparent;
    if (!addOutlines || isTransparent || mesh.userData.__hasInkOutline) continue;
    if (!mesh.geometry?.attributes?.normal) continue;

    mesh.userData.__hasInkOutline = true;
    const skinned = mesh as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton) {
      const shell = new THREE.SkinnedMesh(skinned.geometry, inkMat);
      shell.name = `__ink_${mesh.name || "skinned"}`;
      shell.userData.__inkOutline = true;
      shell.frustumCulled = false;
      shell.castShadow = false;
      shell.receiveShadow = false;
      shell.bind(skinned.skeleton, skinned.bindMatrix);
      // Attach to skinned mesh's parent so it shares local transform without double-skinning
      if (skinned.parent) {
        shell.position.copy(skinned.position);
        shell.quaternion.copy(skinned.quaternion);
        shell.scale.copy(skinned.scale);
        skinned.parent.add(shell);
      } else {
        skinned.add(shell);
      }
    } else {
      const shell = new THREE.Mesh(mesh.geometry, inkMat);
      shell.name = `__ink_${mesh.name || "mesh"}`;
      shell.userData.__inkOutline = true;
      shell.frustumCulled = mesh.frustumCulled;
      shell.castShadow = false;
      shell.receiveShadow = false;
      mesh.add(shell);
    }
  }
}

/** Dynamically tint the Fresnel rim highlight on all cel-shaded meshes under `root`. */
export function updateCelRimColor(root: THREE.Object3D, hex: THREE.ColorRepresentation): void {
  const c = new THREE.Color(hex);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const u = mat?.userData?.__celUniforms as CelUniforms | undefined;
      if (u) u.uRimColor.value.copy(c);
    }
  });
}

export type StylizedComposer = {
  render(): void;
  resize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
  bloomPass: UnrealBloomPass | null;
};

/**
 * Selective UnrealBloom composer tuned so neon rails, trails, wheels, and signs pop
 * while cel-shaded character albedo and ink outlines stay razor sharp.
 */
export function createStylizedComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  mobile: boolean,
): StylizedComposer {
  try {
    const size = new THREE.Vector2();
    renderer.getSize(size);
    const w = Math.max(1, size.x);
    const h = Math.max(1, size.y);

    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      mobile ? CEL_STYLE.bloom.mobileStrength : CEL_STYLE.bloom.strength,
      CEL_STYLE.bloom.radius,
      CEL_STYLE.bloom.threshold,
    );
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    return {
      bloomPass,
      render() {
        composer.render();
      },
      resize(width: number, height: number, pixelRatio: number) {
        composer.setPixelRatio(pixelRatio);
        composer.setSize(Math.max(1, width), Math.max(1, height));
        bloomPass.resolution.set(Math.max(1, width), Math.max(1, height));
      },
      dispose() {
        bloomPass.dispose();
        composer.dispose();
      },
    };
  } catch {
    return {
      bloomPass: null,
      render() {
        renderer.render(scene, camera);
      },
      resize() {},
      dispose() {},
    };
  }
}

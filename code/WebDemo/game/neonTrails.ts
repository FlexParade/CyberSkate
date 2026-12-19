/**
 * CyberSkate WebDemo — Stylized Cel-Shaded Neon Skate Trails (Art & UI Director).
 *
 * Wired directly to /assets/vfx/neon-trails-manifest.json and /assets/vfx/trails/trail_rider_<id>.png.
 * Supports all 12 playable riders (with instant embedded fallbacks for Chrom, Blaze, Talia, Volt,
 * and the rest of the roster) and all 8 intensity states:
 *   idle | cruise | carve | air_trick | grind | wallride | boost | bail
 */
import * as THREE from "three";
import { optimizeTextureForSoftwareWebGL } from "./perf.ts";
import { STUDIO, fetchJson, loadTexture, studioHas } from "./assets.ts";
import type { RiderRig } from "./rider.ts";
import type { GearClass } from "./roster.ts";
import type { Sim } from "./sim.ts";

export type TrailIntensityKey =
  | "idle"
  | "cruise"
  | "carve"
  | "air_trick"
  | "grind"
  | "wallride"
  | "boost"
  | "bail";

export type RiderTrailPalette = {
  id: string;
  primaryHex: string;
  secondaryHex: string;
  coreHex: string;
  outlineHex: string;
  sparkHex: string;
  boostTargetHex: string;
  boostAmount: number;
  ribbonTexture: string;
};

type IntensitySpec = {
  alpha: number;
  emissiveIntensity: number;
  widthScale: number;
  lifetimeSec: number;
  pulseHz: number;
};

const INTENSITY_STATES: Record<TrailIntensityKey, IntensitySpec> = {
  idle: { alpha: 0.14, emissiveIntensity: 0.45, widthScale: 0.35, lifetimeSec: 0.15, pulseHz: 0 },
  cruise: { alpha: 0.6, emissiveIntensity: 1.05, widthScale: 0.65, lifetimeSec: 0.35, pulseHz: 0 },
  carve: { alpha: 0.85, emissiveIntensity: 1.4, widthScale: 0.92, lifetimeSec: 0.55, pulseHz: 0 },
  air_trick: { alpha: 0.92, emissiveIntensity: 1.75, widthScale: 1.05, lifetimeSec: 0.7, pulseHz: 2 },
  grind: { alpha: 0.96, emissiveIntensity: 2.15, widthScale: 0.78, lifetimeSec: 0.42, pulseHz: 0 },
  wallride: { alpha: 0.92, emissiveIntensity: 1.65, widthScale: 1.12, lifetimeSec: 0.8, pulseHz: 1 },
  boost: { alpha: 1.0, emissiveIntensity: 2.8, widthScale: 1.4, lifetimeSec: 1.05, pulseHz: 6 },
  bail: { alpha: 0.55, emissiveIntensity: 0.65, widthScale: 0.5, lifetimeSec: 0.3, pulseHz: 12 },
};

/** Exact palettes from assets/vfx/neon-trails-manifest.json (zero-latency fallback before JSON loads). */
export const RIDER_TRAIL_PALETTES: Record<string, RiderTrailPalette> = {
  chrom: {
    id: "chrom",
    primaryHex: "#9B4DFF",
    secondaryHex: "#3A1F8C",
    coreHex: "#BFF8FF",
    outlineHex: "#0C0820",
    sparkHex: "#00E5FF",
    boostTargetHex: "#00E5FF",
    boostAmount: 0.35,
    ribbonTexture: "vfx/trails/trail_rider_chrom.png",
  },
  blaze: {
    id: "blaze",
    primaryHex: "#FFC21A",
    secondaryHex: "#8D96A3",
    coreHex: "#FFF6CC",
    outlineHex: "#14161A",
    sparkHex: "#FFE066",
    boostTargetHex: "#FF8A00",
    boostAmount: 0.35,
    ribbonTexture: "vfx/trails/trail_rider_blaze.png",
  },
  talia: {
    id: "talia",
    primaryHex: "#2E8BFF",
    secondaryHex: "#1E2F5C",
    coreHex: "#DDEEFF",
    outlineHex: "#0A1020",
    sparkHex: "#7FC4FF",
    boostTargetHex: "#FFFFFF",
    boostAmount: 0.4,
    ribbonTexture: "vfx/trails/trail_rider_talia.png",
  },
  volt: {
    id: "volt",
    primaryHex: "#29B6FF",
    secondaryHex: "#1B2F8A",
    coreHex: "#DDF5FF",
    outlineHex: "#070B1C",
    sparkHex: "#8FDCFF",
    boostTargetHex: "#FFFFFF",
    boostAmount: 0.4,
    ribbonTexture: "vfx/trails/trail_rider_volt.png",
  },
  jinx: {
    id: "jinx",
    primaryHex: "#9EFF1F",
    secondaryHex: "#7B2CBF",
    coreHex: "#F0FFCC",
    outlineHex: "#100B1C",
    sparkHex: "#C7FF66",
    boostTargetHex: "#FFFFFF",
    boostAmount: 0.35,
    ribbonTexture: "vfx/trails/trail_rider_jinx.png",
  },
  razor: {
    id: "razor",
    primaryHex: "#E61C34",
    secondaryHex: "#3A3A44",
    coreHex: "#FFD4D9",
    outlineHex: "#12090D",
    sparkHex: "#FF5C70",
    boostTargetHex: "#FF9A1A",
    boostAmount: 0.35,
    ribbonTexture: "vfx/trails/trail_rider_razor.png",
  },
  vex: {
    id: "vex",
    primaryHex: "#00F0FF",
    secondaryHex: "#14244A",
    coreHex: "#E0FFFF",
    outlineHex: "#07101C",
    sparkHex: "#7DF9FF",
    boostTargetHex: "#FFFFFF",
    boostAmount: 0.4,
    ribbonTexture: "vfx/trails/trail_rider_vex.png",
  },
  witch: {
    id: "witch",
    primaryHex: "#2EE6A0",
    secondaryHex: "#8A2BE2",
    coreHex: "#E0FFF3",
    outlineHex: "#0F081E",
    sparkHex: "#B57CFF",
    boostTargetHex: "#C7FF66",
    boostAmount: 0.35,
    ribbonTexture: "vfx/trails/trail_rider_witch.png",
  },
  kira: {
    id: "kira",
    primaryHex: "#FFD23D",
    secondaryHex: "#1AC8C8",
    coreHex: "#FFF8D6",
    outlineHex: "#14121E",
    sparkHex: "#5CF2F2",
    boostTargetHex: "#FFFFFF",
    boostAmount: 0.35,
    ribbonTexture: "vfx/trails/trail_rider_kira.png",
  },
  inferno: {
    id: "inferno",
    primaryHex: "#FF3B1F",
    secondaryHex: "#FF9A1A",
    coreHex: "#FFF0C2",
    outlineHex: "#1A0808",
    sparkHex: "#FFD23D",
    boostTargetHex: "#FFF0C2",
    boostAmount: 0.4,
    ribbonTexture: "vfx/trails/trail_rider_inferno.png",
  },
  luna: {
    id: "luna",
    primaryHex: "#B9A3FF",
    secondaryHex: "#2A2A6E",
    coreHex: "#F2EDFF",
    outlineHex: "#0D0B1F",
    sparkHex: "#DFD4FF",
    boostTargetHex: "#FFFFFF",
    boostAmount: 0.35,
    ribbonTexture: "vfx/trails/trail_rider_luna.png",
  },
  zeno: {
    id: "zeno",
    primaryHex: "#22D45E",
    secondaryHex: "#E01E37",
    coreHex: "#DCFFE8",
    outlineHex: "#0B1610",
    sparkHex: "#7CFF9E",
    boostTargetHex: "#FFD23D",
    boostAmount: 0.35,
    ribbonTexture: "vfx/trails/trail_rider_zeno.png",
  },
};

type ManifestJson = {
  playableRiders?: {
    id: string;
    primaryHex: string;
    secondaryHex: string;
    coreHex: string;
    outlineHex: string;
    sparkHex: string;
    ribbonTexture: string;
    boostColorShift?: { targetHex?: string; amount?: number };
  }[];
};

const SEGMENTS = 28;
const BASE_HALF_WIDTH = 0.11;

type RibbonSample = { pos: THREE.Vector3; side: THREE.Vector3; age: number; width: number };

class CelRibbon {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  samples: RibbonSample[] = [];
  private posAttr: THREE.BufferAttribute;
  private uvAttr: THREE.BufferAttribute;
  private alphaAttr: THREE.BufferAttribute;

  constructor(mat: THREE.ShaderMaterial) {
    this.mat = mat;
    const verts = SEGMENTS * 2;
    const positions = new Float32Array(verts * 3);
    const uvs = new Float32Array(verts * 2);
    const alphas = new Float32Array(verts);
    const indices: number[] = [];
    for (let i = 0; i < SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.uvAttr = new THREE.BufferAttribute(uvs, 2);
    this.alphaAttr = new THREE.BufferAttribute(alphas, 1);
    this.geo.setAttribute("position", this.posAttr);
    this.geo.setAttribute("uv", this.uvAttr);
    this.geo.setAttribute("aLife", this.alphaAttr);
    this.geo.setIndex(indices);
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  clear() {
    this.samples.length = 0;
    this.posAttr.array.fill(0);
    this.alphaAttr.array.fill(0);
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  push(worldPos: THREE.Vector3, sideDir: THREE.Vector3, width: number, dt: number, lifetime: number) {
    for (const s of this.samples) s.age += dt;
    while (this.samples.length > 0 && this.samples[this.samples.length - 1].age > lifetime) {
      this.samples.pop();
    }
    // Teleports (respawn / reset) must not leave a streak stretched across the map.
    const prev = this.samples[0];
    if (prev && prev.pos.distanceToSquared(worldPos) > 16) this.samples.length = 0;
    const head = this.samples[0];
    if (!head || head.pos.distanceToSquared(worldPos) > 0.0004) {
      this.samples.unshift({
        pos: worldPos.clone(),
        side: sideDir.clone().normalize(),
        age: 0,
        width,
      });
      if (this.samples.length > SEGMENTS) this.samples.pop();
    } else {
      prev.pos.copy(worldPos);
      prev.width = width;
    }

    const posArr = this.posAttr.array as Float32Array;
    const uvArr = this.uvAttr.array as Float32Array;
    const aArr = this.alphaAttr.array as Float32Array;
    const count = this.samples.length;

    if (count < 2) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;

    for (let i = 0; i < SEGMENTS; i++) {
      const s = this.samples[Math.min(i, count - 1)];
      const t = Math.min(1, s.age / Math.max(0.05, lifetime));
      // Taper ribbon width cleanly toward tail
      const halfW = s.width * (1.0 - t * 0.82);
      const u = i / (SEGMENTS - 1);
      const life = Math.max(0, 1.0 - t);

      const lx = s.pos.x - s.side.x * halfW;
      const ly = s.pos.y - s.side.y * halfW;
      const lz = s.pos.z - s.side.z * halfW;
      const rx = s.pos.x + s.side.x * halfW;
      const ry = s.pos.y + s.side.y * halfW;
      const rz = s.pos.z + s.side.z * halfW;

      const v0 = i * 2;
      const v1 = v0 + 1;
      posArr[v0 * 3] = lx;
      posArr[v0 * 3 + 1] = ly;
      posArr[v0 * 3 + 2] = lz;
      posArr[v1 * 3] = rx;
      posArr[v1 * 3 + 1] = ry;
      posArr[v1 * 3 + 2] = rz;

      uvArr[v0 * 2] = u;
      uvArr[v0 * 2 + 1] = 0;
      uvArr[v1 * 2] = u;
      uvArr[v1 * 2 + 1] = 1;

      aArr[v0] = life;
      aArr[v1] = life;
    }
    this.posAttr.needsUpdate = true;
    this.uvAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
  }
}

function createTrailShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uPrimary: { value: new THREE.Color("#9B4DFF") },
      uSecondary: { value: new THREE.Color("#3A1F8C") },
      uCore: { value: new THREE.Color("#BFF8FF") },
      uOutline: { value: new THREE.Color("#0C0820") },
      uMap: { value: null as THREE.Texture | null },
      uHasMap: { value: 0 },
      uAlpha: { value: 0.6 },
      uEmissive: { value: 1.1 },
      uBoostMix: { value: 0 },
      uBoostTarget: { value: new THREE.Color("#00E5FF") },
      uTime: { value: 0 },
      uPulseHz: { value: 0 },
    },
    vertexShader: `
      attribute float aLife;
      varying vec2 vUv;
      varying float vLife;
      void main() {
        vUv = uv;
        vLife = aLife;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uOutline;
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform float uAlpha;
      uniform float uEmissive;
      uniform float uBoostMix;
      uniform vec3 uBoostTarget;
      uniform float uTime;
      uniform float uPulseHz;
      varying vec2 vUv;
      varying float vLife;

      void main() {
        if (vLife <= 0.01) discard;
        // Distance from ribbon centerline (0 at center, 1 at outer edge)
        float edge = abs(vUv.y - 0.5) * 2.0;

        // Hard cel-shaded ribbon bands: bright core -> primary neon -> secondary -> dark ink edge
        vec3 primaryCol = mix(uPrimary, uBoostTarget, uBoostMix);
        vec3 col = uOutline;
        if (edge < 0.84) col = mix(uSecondary, primaryCol, smoothstep(0.15, 0.55, vLife));
        if (edge < 0.62) col = primaryCol;
        if (edge < 0.28) col = mix(primaryCol, uCore, 0.85);

        float texAlpha = 1.0;
        if (uHasMap > 0.5) {
          vec4 tex = texture2D(uMap, vec2(fract(vUv.x * 1.4 - uTime * 2.2), vUv.y));
          col = mix(col, tex.rgb * 1.25, 0.42);
          texAlpha = max(0.35, tex.a);
        }

        // Stepped pulse / bail flicker (hard step, not sine)
        float pulse = 1.0;
        if (uPulseHz > 0.5) {
          float sq = step(0.5, fract(uTime * uPulseHz));
          pulse = mix(0.72, 1.25, sq);
        }

        // Crisp alpha cutoff on outer ink border + stepped tail fade
        float edgeMask = 1.0 - smoothstep(0.90, 1.0, edge);
        float tailStep = smoothstep(0.0, 0.25, vLife);
        float alpha = edgeMask * tailStep * uAlpha * texAlpha;
        if (alpha < 0.02) discard;

        // Emissive > 1.0 pushes neon core cleanly over UnrealBloom threshold (0.86)
        float glowBoost = (edge < 0.65) ? uEmissive * pulse : 0.9;
        gl_FragColor = vec4(col * glowBoost, clamp(alpha, 0.0, 1.0));
      }
    `,
  });
}

export function selectTrailIntensity(sim: Sim, boosting: boolean): TrailIntensityKey {
  if (sim.fx === "bail") return "bail";
  if (boosting && sim.speed > 4) return "boost";
  if (sim.mode === "grind") return "grind";
  if (sim.mode === "wall") return "wallride";
  if (sim.mode === "air") return "air_trick";
  if (sim.slip > 0.42 && sim.speed > 5) return "carve";
  if (sim.speed > 1.8) return "cruise";
  return "idle";
}

export type NeonTrailSystem = {
  setRider(riderId: string): void;
  setGear(gear: GearClass): void;
  update(rig: RiderRig, sim: Sim, boosting: boolean, dt: number, nowSec: number): void;
  getPalette(riderId?: string): RiderTrailPalette;
  state: { riderId: string; intensity: TrailIntensityKey; primaryHex: string; sparkHex: string };
  dispose(): void;
};

export function createNeonTrails(scene: THREE.Scene, initialRiderId = "chrom"): NeonTrailSystem {
  const palettes = new Map<string, RiderTrailPalette>(Object.entries(RIDER_TRAIL_PALETTES));
  const texCache = new Map<string, THREE.Texture | null>();
  const mat = createTrailShaderMaterial();
  const leftRibbon = new CelRibbon(mat);
  const rightRibbon = new CelRibbon(mat);
  const group = new THREE.Group();
  group.name = "neon_skate_trails";
  group.add(leftRibbon.mesh, rightRibbon.mesh);
  scene.add(group);

  let currentRiderId = initialRiderId.toLowerCase();
  let currentGear: GearClass = "cyber_board";
  const state = {
    riderId: currentRiderId,
    intensity: "idle" as TrailIntensityKey,
    primaryHex: RIDER_TRAIL_PALETTES[currentRiderId]?.primaryHex ?? "#9B4DFF",
    sparkHex: RIDER_TRAIL_PALETTES[currentRiderId]?.sparkHex ?? "#00E5FF",
  };

  function applyPalette(id: string) {
    const p = palettes.get(id) ?? RIDER_TRAIL_PALETTES.chrom;
    mat.uniforms.uPrimary.value.set(p.primaryHex);
    mat.uniforms.uSecondary.value.set(p.secondaryHex);
    mat.uniforms.uCore.value.set(p.coreHex);
    mat.uniforms.uOutline.value.set(p.outlineHex);
    mat.uniforms.uBoostTarget.value.set(p.boostTargetHex);
    state.riderId = id;
    state.primaryHex = p.primaryHex;
    state.sparkHex = p.sparkHex;

    const texUrl = `${STUDIO.assets}/${p.ribbonTexture.replace(/^(\.\/)?assets\//, "")}`;
    if (texCache.has(texUrl)) {
      const t = texCache.get(texUrl) ?? null;
      mat.uniforms.uMap.value = t;
      mat.uniforms.uHasMap.value = t ? 1 : 0;
    } else {
      void (async () => {
        const ok = await studioHas(texUrl);
        const tex = ok ? await loadTexture(texUrl) : null;
        if (tex) {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          optimizeTextureForSoftwareWebGL(tex, 256);
        }
        texCache.set(texUrl, tex);
        if (currentRiderId === id) {
          mat.uniforms.uMap.value = tex;
          mat.uniforms.uHasMap.value = tex ? 1 : 0;
        }
      })();
    }
  }

  // Hydrate manifest JSON asynchronously (in case manifest hexes were updated)
  void (async () => {
    const m = await fetchJson<ManifestJson>(`${STUDIO.assets}/vfx/neon-trails-manifest.json`);
    if (!m?.playableRiders) return;
    for (const r of m.playableRiders) {
      palettes.set(r.id.toLowerCase(), {
        id: r.id.toLowerCase(),
        primaryHex: r.primaryHex,
        secondaryHex: r.secondaryHex,
        coreHex: r.coreHex,
        outlineHex: r.outlineHex,
        sparkHex: r.sparkHex,
        boostTargetHex: r.boostColorShift?.targetHex ?? "#FFFFFF",
        boostAmount: r.boostColorShift?.amount ?? 0.35,
        ribbonTexture: r.ribbonTexture ?? `vfx/trails/trail_rider_${r.id.toLowerCase()}.png`,
      });
    }
    applyPalette(currentRiderId);
  })();

  applyPalette(currentRiderId);

  const tmpPos = new THREE.Vector3();
  const tmpSide = new THREE.Vector3();
  const leftAnchor = new THREE.Vector3();
  const rightAnchor = new THREE.Vector3();
  let boostBlend = 0;

  return {
    setRider(riderId: string) {
      currentRiderId = riderId.toLowerCase();
      applyPalette(currentRiderId);
    },
    setGear(gear: GearClass) {
      currentGear = gear;
    },
    getPalette(riderId?: string) {
      const id = (riderId ?? currentRiderId).toLowerCase();
      return palettes.get(id) ?? RIDER_TRAIL_PALETTES.chrom;
    },
    state,
    update(rig: RiderRig, sim: Sim, boosting: boolean, dt: number, nowSec: number) {
      const key = selectTrailIntensity(sim, boosting);
      state.intensity = key;
      const spec = INTENSITY_STATES[key];
      const pal = palettes.get(currentRiderId) ?? RIDER_TRAIL_PALETTES.chrom;
      const targetBoost = key === "boost" ? pal.boostAmount : 0;
      boostBlend += (targetBoost - boostBlend) * Math.min(1, dt * 10);

      mat.uniforms.uAlpha.value = spec.alpha;
      mat.uniforms.uEmissive.value = spec.emissiveIntensity;
      mat.uniforms.uBoostMix.value = boostBlend;
      mat.uniforms.uTime.value = nowSec;
      mat.uniforms.uPulseHz.value = spec.pulseHz;

      if (key === "idle" && sim.speed < 0.25) {
        leftRibbon.mesh.visible = false;
        rightRibbon.mesh.visible = false;
        return;
      }

      const cos = Math.cos(sim.yaw);
      const sin = Math.sin(sim.yaw);
      tmpSide.set(cos, 0, -sin);
      const dual = currentGear === "inline_skates" || currentGear === "grind_shoes";
      if (dual) {
        const spread = 0.16;
        leftAnchor.set(sim.x - cos * spread, sim.y + 0.06, sim.z + sin * spread);
        rightAnchor.set(sim.x + cos * spread, sim.y + 0.06, sim.z - sin * spread);
        leftRibbon.push(leftAnchor, tmpSide, 0.11 * spec.widthScale, dt, spec.lifetimeSec);
        rightRibbon.push(rightAnchor, tmpSide, 0.11 * spec.widthScale, dt, spec.lifetimeSec);
      } else {
        if (rig?.board) {
          rig.board.getWorldPosition(tmpPos);
          tmpPos.y = Math.max(sim.y + 0.05, tmpPos.y);
        } else {
          tmpPos.set(sim.x, sim.y + 0.08, sim.z);
        }
        leftRibbon.push(tmpPos, tmpSide, BASE_HALF_WIDTH * spec.widthScale, dt, spec.lifetimeSec);
        rightRibbon.mesh.visible = false;
      }
    },
    dispose() {
      scene.remove(group);
      leftRibbon.dispose();
      rightRibbon.dispose();
      mat.dispose();
      for (const tex of texCache.values()) tex?.dispose();
      texCache.clear();
    },
  };
}

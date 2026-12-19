import * as THREE from "three";

export type VfxKind = "trick" | "grind" | "spark" | "jump" | "land" | "spray" | "tag_complete" | "bail";

export type VfxTriggerRecord = {
  kind: VfxKind;
  intensity: number;
  color: number;
};

export interface VfxSink {
  trigger(kind: VfxKind, x: number, y: number, z: number, intensity?: number, colorHex?: string | number): void;
}

const TRAIL_SEGMENTS = 28;
const PARTICLE_COUNT = 96;
const SPARK_STREAKS = 64;

function toColorInt(c: string | number | undefined, fallback: number): number {
  if (typeof c === "number" && Number.isFinite(c)) return c;
  if (typeof c === "string" && c.length > 0) {
    const parsed = Number.parseInt(c.replace(/^#/, ""), 16);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * Lightweight neon trail ribbon + particle VFX rig for WebDemo.
 * Follows assets/vfx/neon-trails-manifest.json conventions (additive cel-neon ribbon,
 * grind sparks, landing shock bursts, graffiti spray mist, trick/bail flashes).
 * Safe to instantiate and step in headless Node tests (no WebGL context required).
 */
export class NeonVfxRig implements VfxSink {
  readonly group = new THREE.Group();
  readonly trailMesh: THREE.Mesh;
  readonly particles: THREE.Points;
  readonly recent: VfxTriggerRecord[] = [];

  private readonly trailPositions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private readonly trailHistory: { x: number; y: number; z: number; rx: number; rz: number; width: number }[] = [];
  private trailSampleAcc = 0;

  private readonly partPos = new Float32Array(PARTICLE_COUNT * 3);
  private readonly partVel = new Float32Array(PARTICLE_COUNT * 3);
  private readonly partCol = new Float32Array(PARTICLE_COUNT * 3);
  private readonly partLife = new Float32Array(PARTICLE_COUNT);
  private readonly partGeo: THREE.BufferGeometry;
  private readonly partMat: THREE.PointsMaterial;
  private partCursor = 0;
  private readonly tmpColor = new THREE.Color();

  // Directional grind spark streaks (LineSegments pool): velocity-aligned, stretched by speed.
  readonly sparkStreaks: THREE.LineSegments;
  private readonly streakPos = new Float32Array(SPARK_STREAKS * 2 * 3);
  private readonly streakCol = new Float32Array(SPARK_STREAKS * 2 * 3);
  private readonly streakVel = new Float32Array(SPARK_STREAKS * 3);
  private readonly streakLife = new Float32Array(SPARK_STREAKS);
  private readonly streakMax = new Float32Array(SPARK_STREAKS);
  private readonly streakGeo = new THREE.BufferGeometry();
  private readonly streakMat: THREE.LineBasicMaterial;
  private streakCursor = 0;
  private grindSparkAcc = 0;
  private wasGrinding = false;
  /** QA readout. */
  readonly grindStats = { emitted: 0, liveStreaks: 0, clears: 0 };

  constructor(mobile = false) {
    this.group.name = "cyberskate_neon_vfx";

    // Dynamic neon ribbon trail (triangle strip built as indexed triangles)
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute("position", new THREE.BufferAttribute(this.trailPositions, 3));
    const uvs = new Float32Array(TRAIL_SEGMENTS * 2 * 2);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const u = i / (TRAIL_SEGMENTS - 1);
      uvs[i * 4 + 0] = u;
      uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = u;
      uvs[i * 4 + 3] = 1;
      if (i < TRAIL_SEGMENTS - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    this.trailGeo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    this.trailGeo.setIndex(indices);
    this.trailMat = new THREE.MeshBasicMaterial({
      color: 0x3df0ff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.group.add(this.trailMesh);

    // Multi-purpose particle pool (sparks, landing bursts, trick flashes, spray mist, bail)
    for (let i = 0; i < PARTICLE_COUNT; i++) this.partPos[i * 3 + 1] = -100;
    this.partGeo = new THREE.BufferGeometry();
    this.partGeo.setAttribute("position", new THREE.BufferAttribute(this.partPos, 3));
    this.partGeo.setAttribute("color", new THREE.BufferAttribute(this.partCol, 3));
    this.partMat = new THREE.PointsMaterial({
      size: mobile ? 0.14 : 0.1,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.particles = new THREE.Points(this.partGeo, this.partMat);
    this.particles.frustumCulled = false;
    this.group.add(this.particles);

    this.streakGeo.setAttribute("position", new THREE.BufferAttribute(this.streakPos, 3));
    this.streakGeo.setAttribute("color", new THREE.BufferAttribute(this.streakCol, 3));
    this.streakMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparkStreaks = new THREE.LineSegments(this.streakGeo, this.streakMat);
    this.sparkStreaks.frustumCulled = false;
    this.sparkStreaks.name = "grind_spark_streaks";
    this.group.add(this.sparkStreaks);
  }

  /**
   * Emit `count` bright directional spark streaks from the board/skate contact point (x,y,z).
   * Sparks spray backwards (-velocity) and outward/up, stretched along their velocity so they read as
   * streaks. Colours alternate hot gold, white-hot core and the rider's spark tint.
   */
  emitGrindSparks(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    count = 4,
    tintHex?: string | number,
    intensity = 1,
  ) {
    const speed = Math.hypot(vx, vz);
    const dx = speed > 0.1 ? vx / speed : 0;
    const dz = speed > 0.1 ? vz / speed : 1;
    const tint = new THREE.Color(toColorInt(tintHex, 0x7df9ff));
    const gold = new THREE.Color(0xffd24a);
    const hot = new THREE.Color(0xfffbe0);
    for (let n = 0; n < count; n++) {
      const k = this.streakCursor % SPARK_STREAKS;
      this.streakCursor++;
      const side = (Math.random() - 0.5) * 2;
      const back = 0.45 + Math.random() * 0.55;
      const sp = (2.2 + Math.random() * 3.2) * Math.max(0.6, Math.min(1.8, intensity));
      // perpendicular (right) vector
      const rx = dz;
      const rz = -dx;
      this.streakVel[k * 3] = (-dx * back + rx * side * 0.9) * sp;
      this.streakVel[k * 3 + 1] = (0.9 + Math.random() * 1.8) * sp * 0.6;
      this.streakVel[k * 3 + 2] = (-dz * back + rz * side * 0.9) * sp;
      this.streakPos[k * 6] = this.streakPos[k * 6 + 3] = x + (Math.random() - 0.5) * 0.08;
      this.streakPos[k * 6 + 1] = this.streakPos[k * 6 + 4] = y + 0.03;
      this.streakPos[k * 6 + 2] = this.streakPos[k * 6 + 5] = z + (Math.random() - 0.5) * 0.08;
      const c = n % 3 === 0 ? hot : n % 3 === 1 ? gold : tint;
      for (let e = 0; e < 2; e++) {
        this.streakCol[k * 6 + e * 3] = c.r * (e ? 0.35 : 1.6);
        this.streakCol[k * 6 + e * 3 + 1] = c.g * (e ? 0.35 : 1.6);
        this.streakCol[k * 6 + e * 3 + 2] = c.b * (e ? 0.35 : 1.6);
      }
      this.streakLife[k] = this.streakMax[k] = 0.16 + Math.random() * 0.14;
      this.grindStats.emitted++;
    }
    this.streakGeo.attributes.color.needsUpdate = true;
  }

  /** Kill every live grind spark immediately (rail exit: zero stale / stuck particles). */
  clearGrindSparks() {
    for (let k = 0; k < SPARK_STREAKS; k++) {
      this.streakLife[k] = 0;
      this.streakPos[k * 6 + 1] = this.streakPos[k * 6 + 4] = -100;
    }
    this.streakGeo.attributes.position.needsUpdate = true;
    this.sparkStreaks.visible = false;
    this.sparkStreaks.visible = false;
    this.grindStats.clears++;
  }

  private updateStreaks(dt: number) {
    let live = 0;
    for (let k = 0; k < SPARK_STREAKS; k++) {
      if (this.streakLife[k] <= 0) {
        this.streakPos[k * 6 + 1] = this.streakPos[k * 6 + 4] = -100;
        continue;
      }
      this.streakLife[k] -= dt;
      const b = k * 6;
      // head = previous tail advanced by velocity; tail trails behind along velocity
      const hx = this.streakPos[b] + this.streakVel[k * 3] * dt;
      const hy = this.streakPos[b + 1] + this.streakVel[k * 3 + 1] * dt;
      const hz = this.streakPos[b + 2] + this.streakVel[k * 3 + 2] * dt;
      this.streakVel[k * 3 + 1] -= 9.0 * dt;
      const vlen = Math.hypot(this.streakVel[k * 3], this.streakVel[k * 3 + 1], this.streakVel[k * 3 + 2]) || 1;
      const fade = Math.max(0, this.streakLife[k] / this.streakMax[k]);
      const len = (0.08 + 0.05 * vlen) * fade;
      this.streakPos[b] = hx;
      this.streakPos[b + 1] = Math.max(0.015, hy);
      this.streakPos[b + 2] = hz;
      this.streakPos[b + 3] = hx - (this.streakVel[k * 3] / vlen) * len;
      this.streakPos[b + 4] = Math.max(0.015, hy - (this.streakVel[k * 3 + 1] / vlen) * len);
      this.streakPos[b + 5] = hz - (this.streakVel[k * 3 + 2] / vlen) * len;
      if (this.streakLife[k] <= 0) {
        this.streakPos[b + 1] = this.streakPos[b + 4] = -100;
      } else live++;
    }
    this.grindStats.liveStreaks = live;
    this.sparkStreaks.visible = live > 0;
    if (live > 0) this.streakGeo.attributes.position.needsUpdate = true;
  }

  trigger(
    kind: VfxKind,
    x: number,
    y: number,
    z: number,
    intensity = 1,
    colorHex?: string | number,
  ) {
    const scale = Math.max(0.25, Math.min(2.5, intensity));
    const defaults: Record<VfxKind, { color: number; count: number; spread: number; lift: number; life: number }> = {
      trick: { color: 0xff3d8a, count: 14, spread: 2.2, lift: 2.4, life: 0.45 },
      grind: { color: 0xfff2a8, count: 12, spread: 1.8, lift: 1.8, life: 0.35 },
      spark: { color: 0xffe484, count: 3, spread: 1.2, lift: 1.3, life: 0.25 },
      jump: { color: 0x3df0ff, count: 10, spread: 1.6, lift: 1.2, life: 0.32 },
      land: { color: 0x7ef7ff, count: Math.round(8 + 10 * scale), spread: 2.4 * scale, lift: 0.9 * scale, life: 0.38 },
      spray: { color: 0x39ff14, count: 8, spread: 0.9, lift: 0.8, life: 0.48 },
      tag_complete: { color: 0xff00c8, count: 20, spread: 2.8, lift: 2.6, life: 0.6 },
      bail: { color: 0xff4433, count: 18, spread: 3.0, lift: 2.2, life: 0.5 },
    };
    const cfg = defaults[kind];
    const colInt = toColorInt(colorHex, cfg.color);
    this.tmpColor.setHex(colInt);
    for (let i = 0; i < cfg.count; i++) {
      const k = this.partCursor % PARTICLE_COUNT;
      this.partCursor++;
      const a = Math.random() * Math.PI * 2;
      const r = (0.3 + Math.random() * 0.7) * cfg.spread;
      this.partPos[k * 3 + 0] = x + (Math.random() - 0.5) * 0.35;
      this.partPos[k * 3 + 1] = y + Math.random() * 0.25;
      this.partPos[k * 3 + 2] = z + (Math.random() - 0.5) * 0.35;
      this.partVel[k * 3 + 0] = Math.cos(a) * r;
      this.partVel[k * 3 + 1] = (0.4 + Math.random() * 0.8) * cfg.lift;
      this.partVel[k * 3 + 2] = Math.sin(a) * r;
      this.partCol[k * 3 + 0] = this.tmpColor.r;
      this.partCol[k * 3 + 1] = this.tmpColor.g;
      this.partCol[k * 3 + 2] = this.tmpColor.b;
      this.partLife[k] = cfg.life * (0.7 + Math.random() * 0.5);
    }
    this.particles.visible = true;
    this.partGeo.attributes.position.needsUpdate = true;
    this.partGeo.attributes.color.needsUpdate = true;
    this.recent.push({ kind, intensity: scale, color: colInt });
    if (this.recent.length > 32) this.recent.shift();
  }

  update(
    dt: number,
    x: number,
    y: number,
    z: number,
    rightX: number,
    rightZ: number,
    mode: string,
    speed: number,
    boosting: boolean,
    primaryHex?: string,
  ) {
    // Grind sparks: brisk continuous streaks from the contact point while grinding; cleared on rail exit.
    const grinding = mode === "grind";
    if (grinding) {
      this.grindSparkAcc += dt;
      // boot.ts passes right = (-fz, fx) for forward (fx, fz) => forward = (rightZ, -rightX)
      const fwdX = rightZ;
      const fwdZ = -rightX;
      while (this.grindSparkAcc >= 1 / 45) {
        this.grindSparkAcc -= 1 / 45;
        this.emitGrindSparks(x - fwdX * 0.1, y, z - fwdZ * 0.1, fwdX * speed, fwdZ * speed, speed > 12 ? 4 : 3, primaryHex, 0.8 + Math.min(1, speed / 18));
      }
    } else {
      this.grindSparkAcc = 0;
      if (this.wasGrinding) this.clearGrindSparks();
    }
    this.wasGrinding = grinding;
    this.updateStreaks(dt);

    // Update particles
    let liveParts = 0;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      if (this.partLife[i] > 0) {
        liveParts++;
        this.partLife[i] -= dt;
        this.partPos[i * 3 + 0] += this.partVel[i * 3 + 0] * dt;
        this.partPos[i * 3 + 1] += this.partVel[i * 3 + 1] * dt;
        this.partPos[i * 3 + 2] += this.partVel[i * 3 + 2] * dt;
        this.partVel[i * 3 + 1] -= 4.8 * dt;
        if (this.partPos[i * 3 + 1] < 0.03) {
          this.partPos[i * 3 + 1] = 0.03;
          this.partVel[i * 3 + 1] *= -0.25;
        }
      } else {
        this.partPos[i * 3 + 1] = -100;
      }
    }
    this.particles.visible = liveParts > 0;
    if (liveParts > 0) this.partGeo.attributes.position.needsUpdate = true;

    // Update neon ribbon trail
    const trailColor =
      mode === "grind"
        ? 0xfff2a8
        : boosting
          ? 0xff3d8a
          : mode === "wall"
            ? 0x00ffaa
            : toColorInt(primaryHex, 0x3df0ff);
    this.trailMat.color.setHex(trailColor);
    const active = speed > 2.5 || mode === "grind" || mode === "wall" || boosting;
    this.trailMesh.visible = active;
    this.trailMat.opacity = active ? (boosting ? 0.82 : mode === "grind" ? 0.72 : 0.45) : 0.0;
    const width = boosting ? 0.3 : mode === "grind" ? 0.16 : 0.2;

    this.trailSampleAcc += dt;
    if (this.trailHistory.length === 0 || this.trailSampleAcc >= 1 / 60) {
      this.trailSampleAcc = 0;
      this.trailHistory.unshift({ x, y: y + 0.08, z, rx: rightX, rz: rightZ, width });
      if (this.trailHistory.length > TRAIL_SEGMENTS) this.trailHistory.pop();
    } else {
      this.trailHistory[0] = { x, y: y + 0.08, z, rx: rightX, rz: rightZ, width };
    }

    const last = this.trailHistory[this.trailHistory.length - 1] ?? { x, y: y + 0.08, z, rx: rightX, rz: rightZ, width: 0 };
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const sample = this.trailHistory[i] ?? last;
      const taper = (1 - i / (TRAIL_SEGMENTS - 1)) * sample.width * (active ? 1 : 0);
      const base = i * 6;
      this.trailPositions[base + 0] = sample.x - sample.rx * taper;
      this.trailPositions[base + 1] = sample.y;
      this.trailPositions[base + 2] = sample.z - sample.rz * taper;
      this.trailPositions[base + 3] = sample.x + sample.rx * taper;
      this.trailPositions[base + 4] = sample.y;
      this.trailPositions[base + 5] = sample.z + sample.rz * taper;
    }
    if (active) this.trailGeo.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.trailGeo.dispose();
    this.trailMat.dispose();
    this.partGeo.dispose();
    this.partMat.dispose();
    this.streakGeo.dispose();
    this.streakMat.dispose();
  }
}

// ───────────────────────── Character-swap neon burst + rider flash (Motion & Animation Fluidity Lead) ─────────

export type SwapBurstRecord = { riderId: string; color: number; x: number; y: number; z: number };

const SWAP_RINGS = 3;
const SWAP_PARTICLES = 72;
const SWAP_DURATION = 0.55;

/**
 * JSRF / Bomb Rush Cyberfunk style character-swap transition: expanding colour-matched radial rings,
 * a burst of neon energy particles/streaks, and a brief emissive rim/flash pulse on the incoming rider.
 * Pooled (no allocations per swap); safe in headless Node tests.
 */
export class SwapTransitionVfx {
  readonly group = new THREE.Group();
  readonly recent: SwapBurstRecord[] = [];
  private rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; delay: number }[] = [];
  private readonly pPos = new Float32Array(SWAP_PARTICLES * 3);
  private readonly pVel = new Float32Array(SWAP_PARTICLES * 3);
  private readonly pCol = new Float32Array(SWAP_PARTICLES * 3);
  private readonly pLife = new Float32Array(SWAP_PARTICLES);
  private readonly pGeo = new THREE.BufferGeometry();
  private readonly pMat: THREE.PointsMaterial;
  private readonly pts: THREE.Points;
  private cursor = 0;
  private t = -1;
  private flash = 0;
  private flashMats: { mat: THREE.Material & { emissive?: THREE.Color; emissiveIntensity?: number }; emissive: THREE.Color | null; intensity: number; color: THREE.Color | null }[] = [];
  private readonly color = new THREE.Color();
  private readonly white = new THREE.Color(0xffffff);
  private cx = 0;
  private cy = 0;
  private cz = 0;

  constructor() {
    this.group.name = "cyberskate_swap_burst";
    for (let i = 0; i < SWAP_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 48), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.rings.push({ mesh, mat, delay: i * 0.06 });
    }
    for (let i = 0; i < SWAP_PARTICLES; i++) this.pPos[i * 3 + 1] = -100;
    this.pGeo.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3));
    this.pGeo.setAttribute("color", new THREE.BufferAttribute(this.pCol, 3));
    this.pMat = new THREE.PointsMaterial({
      size: 0.16,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.pts = new THREE.Points(this.pGeo, this.pMat);
    this.pts.frustumCulled = false;
    this.pts.visible = false;
    this.group.add(this.pts);
  }

  get active() {
    return this.t >= 0 || this.flash > 0;
  }
  get flashAmount() {
    return this.flash;
  }

  /** Fire the burst at the rider's world position in the incoming rider's signature colour. */
  trigger(x: number, y: number, z: number, colorHex: string | number, riderId = "", incomingRoot: THREE.Object3D | null = null) {
    this.cx = x;
    this.cy = y;
    this.cz = z;
    this.color.set(toColorInt(colorHex, 0x3df0ff));
    this.t = 0;
    this.flash = 0.38;
    this.restoreFlash();
    if (incomingRoot) {
      incomingRoot.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.material) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          const em = mat as THREE.Material & { emissive?: THREE.Color; emissiveIntensity?: number; color?: THREE.Color };
          if (em.emissive) {
            this.flashMats.push({
              mat: em,
              emissive: em.emissive.clone(),
              intensity: em.emissiveIntensity ?? 1,
              color: null,
            });
          }
        }
      });
    }
    const colInt = this.color.getHex();
    this.recent.push({ riderId, color: colInt, x, y, z });
    if (this.recent.length > 16) this.recent.shift();

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      r.mat.color.copy(i === 0 ? this.white : this.color);
      r.mesh.position.set(x, y + 0.12 + i * 0.28, z);
      r.mesh.scale.setScalar(0.2);
      r.mesh.visible = true;
    }

    for (let i = 0; i < SWAP_PARTICLES; i++) {
      const k = this.cursor % SWAP_PARTICLES;
      this.cursor++;
      const a = Math.random() * Math.PI * 2;
      const sp = 1.8 + Math.random() * 3.6;
      this.pPos[k * 3 + 0] = x + (Math.random() - 0.5) * 0.25;
      this.pPos[k * 3 + 1] = y + 0.2 + Math.random() * 1.3;
      this.pPos[k * 3 + 2] = z + (Math.random() - 0.5) * 0.25;
      this.pVel[k * 3 + 0] = Math.cos(a) * sp;
      this.pVel[k * 3 + 1] = 0.8 + Math.random() * 2.8;
      this.pVel[k * 3 + 2] = Math.sin(a) * sp;
      const c = i % 4 === 0 ? this.white : this.color;
      this.pCol[k * 3 + 0] = c.r;
      this.pCol[k * 3 + 1] = c.g;
      this.pCol[k * 3 + 2] = c.b;
      this.pLife[k] = 0.25 + Math.random() * 0.3;
    }
    this.pts.visible = true;
    this.pGeo.attributes.position.needsUpdate = true;
    this.pGeo.attributes.color.needsUpdate = true;
    this.applyFlash(1);
  }

  private applyFlash(strength: number) {
    for (const entry of this.flashMats) {
      if (entry.mat.emissive && entry.emissive) {
        entry.mat.emissive.copy(entry.emissive).lerp(this.color, strength * 0.85);
        entry.mat.emissiveIntensity = entry.intensity + strength * 1.4;
      }
    }
  }

  private restoreFlash() {
    for (const entry of this.flashMats) {
      if (entry.mat.emissive && entry.emissive) {
        entry.mat.emissive.copy(entry.emissive);
        entry.mat.emissiveIntensity = entry.intensity;
      }
    }
    this.flashMats.length = 0;
  }

  update(dt: number, anchor?: { x: number; y: number; z: number }) {
    if (anchor) {
      this.cx = anchor.x;
      this.cy = anchor.y;
      this.cz = anchor.z;
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt);
      if (this.flash <= 0) {
        this.restoreFlash();
      } else {
        this.applyFlash(this.flash / 0.38);
      }
    }
    if (this.t >= 0) {
      this.t += dt;
      for (let i = 0; i < this.rings.length; i++) {
        const r = this.rings[i];
        const localT = this.t - r.delay;
        const dur = SWAP_DURATION - r.delay;
        if (localT < 0 || localT >= dur) {
          r.mesh.visible = false;
          r.mat.opacity = 0;
        } else {
          const u = localT / dur;
          const ease = 1 - Math.pow(1 - u, 3);
          r.mesh.visible = true;
          r.mesh.position.set(this.cx, this.cy + 0.12 + i * 0.28 + ease * 0.45, this.cz);
          r.mesh.scale.setScalar(0.35 + ease * (2.2 + i * 0.45));
          r.mat.opacity = (1 - u) * 0.85;
        }
      }
      if (this.t >= SWAP_DURATION) {
        this.t = -1;
        for (const r of this.rings) {
          r.mesh.visible = false;
          r.mat.opacity = 0;
        }
      }
    }

    let live = 0;
    for (let i = 0; i < SWAP_PARTICLES; i++) {
      if (this.pLife[i] > 0) {
        live++;
        this.pLife[i] -= dt;
        this.pPos[i * 3 + 0] += this.pVel[i * 3 + 0] * dt;
        this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
        this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
        this.pVel[i * 3 + 1] -= 5.5 * dt;
        if (this.pLife[i] <= 0) this.pPos[i * 3 + 1] = -100;
      }
    }
    this.pts.visible = live > 0;
    if (live > 0) this.pGeo.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.restoreFlash();
    for (const r of this.rings) {
      r.mesh.geometry.dispose();
      r.mat.dispose();
    }
    this.pGeo.dispose();
    this.pMat.dispose();
  }
}

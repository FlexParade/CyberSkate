/**
 * Streamed, culled, LOD-switched GPU-instanced props (VISION_AND_SPECS.md §2D).
 *
 * One THREE.InstancedMesh per (kind x LOD tier x material part), capacity fixed at
 * build time, so a whole street of lamps is one draw call per visible tier. Per frame:
 *   chunk AABB vs frustum -> per-instance distance LOD (35/90/200 m) -> sphere vs frustum
 *   -> coarse occlusion behind near buildings -> write matrix into the tier's buffer.
 * All math objects are pre-allocated; nothing is created per frame (no GC spikes).
 * Geometry starts procedural; `upgradeKindFromGLB` swaps in Pod 3 meshes (lod_levels).
 */
import * as THREE from "three";
import { WORLD, selectLod } from "./config";
import { ChunkStreamer } from "./streaming";

export type LodPart = { geometry: THREE.BufferGeometry; material: THREE.Material };
export type PropKind = {
  id: string; // manifest id
  instancingGroup: string; // manifest instancing_group
  lods: [LodPart[], LodPart[], LodPart[]];
  radius: number; // bounding sphere (m)
  occluder?: boolean; // tall buildings hide props behind them
};

export type WorldStats = {
  loadedChunks: number;
  visibleInstances: number;
  culledFrustum: number;
  culledDistance: number;
  culledOcclusion: number;
  lodCounts: [number, number, number];
  instancedDrawCalls: number;
  drawCalls: number; // whole frame (renderer.info, previous frame)
  triangles: number; // whole frame (renderer.info, previous frame)
  loadsThisFrame: number;
  withinBudget: boolean;
};

export class InstancedWorld {
  readonly group = new THREE.Group();
  readonly streamer = new ChunkStreamer();
  readonly stats: WorldStats = {
    loadedChunks: 0,
    visibleInstances: 0,
    culledFrustum: 0,
    culledDistance: 0,
    culledOcclusion: 0,
    lodCounts: [0, 0, 0],
    instancedDrawCalls: 0,
    drawCalls: 0,
    triangles: 0,
    loadsThisFrame: 0,
    withinBudget: true,
  };
  private kinds: PropKind[] = [];
  private meshes: THREE.InstancedMesh[][][] = []; // [kind][tier][part]
  private counts: Int32Array[] = []; // [kind] -> per-tier count
  // Placements (structure of arrays, fixed after build()).
  private kind = new Int32Array(0);
  private px = new Float32Array(0);
  private py = new Float32Array(0);
  private pz = new Float32Array(0);
  private yaw = new Float32Array(0);
  private scale = new Float32Array(0);
  private pending: { k: number; x: number; y: number; z: number; yaw: number; s: number }[] = [];
  // Scratch (pre-allocated).
  private readonly frustum = new THREE.Frustum();
  private readonly projView = new THREE.Matrix4();
  private readonly box = new THREE.Box3();
  private readonly sphere = new THREE.Sphere();
  private readonly mat = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly ray = new THREE.Ray();
  private readonly hit = new THREE.Vector3();
  private readonly occluders: THREE.Box3[] = Array.from(
    { length: WORLD.maxOccluders },
    () => new THREE.Box3(),
  );
  private occluderCount = 0;

  addKind(kind: PropKind): number {
    this.kinds.push(kind);
    return this.kinds.length - 1;
  }

  place(k: number, x: number, y: number, z: number, yaw = 0, s = 1) {
    this.pending.push({ k, x, y, z, yaw, s });
  }

  /** Freeze placements, allocate instance buffers sized to the worst case per kind. */
  build() {
    const total = this.pending.length;
    this.kind = new Int32Array(total);
    this.px = new Float32Array(total);
    this.py = new Float32Array(total);
    this.pz = new Float32Array(total);
    this.yaw = new Float32Array(total);
    this.scale = new Float32Array(total);
    const perKind = new Int32Array(this.kinds.length);
    this.pending.forEach((p, i) => {
      this.kind[i] = p.k;
      this.px[i] = p.x;
      this.py[i] = p.y;
      this.pz[i] = p.z;
      this.yaw[i] = p.yaw;
      this.scale[i] = p.s;
      perKind[p.k]++;
      this.streamer.add(i, p.x, p.y, p.z, this.kinds[p.k].radius * p.s);
    });
    this.pending = [];
    this.kinds.forEach((kind, k) => this.createMeshes(k, kind, Math.max(1, perKind[k])));
    this.counts = this.kinds.map(() => new Int32Array(3));
  }

  private createMeshes(k: number, kind: PropKind, capacity: number) {
    for (const tier of this.meshes[k] ?? []) for (const m of tier) this.group.remove(m);
    this.meshes[k] = kind.lods.map((parts) =>
      parts.map((part) => {
        const m = new THREE.InstancedMesh(part.geometry, part.material, capacity);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.frustumCulled = false; // culled per instance above
        m.count = 0;
        m.name = `inst_${kind.instancingGroup || kind.id}`;
        this.group.add(m);
        return m;
      }),
    );
  }

  /** Replace a kind's geometry with Pod 3 GLB LOD meshes (one LodPart[] per tier). */
  upgradeKind(id: string, lods: [LodPart[], LodPart[], LodPart[]], radius?: number) {
    const k = this.kinds.findIndex((c) => c.id === id || c.instancingGroup === id);
    if (k < 0) return false;
    const capacity = this.meshes[k][0][0]?.instanceMatrix.count ?? 1;
    this.kinds[k] = { ...this.kinds[k], lods, radius: radius ?? this.kinds[k].radius };
    this.createMeshes(k, this.kinds[k], capacity);
    return true;
  }

  update(
    camera: THREE.Camera,
    focusX: number,
    focusZ: number,
    vx: number,
    vz: number,
    info?: THREE.WebGLInfo,
  ) {
    const st = this.stats;
    if (info) {
      st.drawCalls = info.render.calls;
      st.triangles = info.render.triangles;
    }
    this.streamer.update(focusX, focusZ, vx, vz);
    st.loadsThisFrame = this.streamer.loadsThisFrame;
    st.loadedChunks = this.streamer.loaded.length;
    st.visibleInstances = st.culledFrustum = st.culledDistance = st.culledOcclusion = 0;
    st.lodCounts[0] = st.lodCounts[1] = st.lodCounts[2] = 0;
    for (const c of this.counts) c.fill(0);
    this.projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projView);
    const eye = camera.position;

    // Coarse occluders: near, visible buildings.
    this.occluderCount = 0;
    for (const c of this.streamer.loaded) {
      for (const i of c.instances) {
        const kind = this.kinds[this.kind[i]];
        if (!kind.occluder || this.occluderCount >= WORLD.maxOccluders) continue;
        const dx = this.px[i] - eye.x;
        const dz = this.pz[i] - eye.z;
        if (dx * dx + dz * dz > WORLD.lod.lod1 * WORLD.lod.lod1) continue;
        const r = kind.radius * this.scale[i] * 0.6;
        this.occluders[this.occluderCount++].set(
          this.pos.set(this.px[i] - r, 0, this.pz[i] - r),
          this.scl.set(this.px[i] + r, r * 2, this.pz[i] + r),
        );
      }
    }

    for (const c of this.streamer.loaded) {
      this.box.min.set(c.min[0], c.min[1], c.min[2]);
      this.box.max.set(c.max[0], c.max[1], c.max[2]);
      if (!this.frustum.intersectsBox(this.box)) {
        st.culledFrustum += c.instances.length;
        continue;
      }
      for (const i of c.instances) {
        const k = this.kind[i];
        const kind = this.kinds[k];
        const radius = kind.radius * this.scale[i];
        this.pos.set(this.px[i], this.py[i], this.pz[i]);
        const d = this.pos.distanceTo(eye);
        const tier = selectLod(Math.max(0, d - radius));
        if (tier === -1) {
          st.culledDistance++;
          continue;
        }
        this.sphere.center.copy(this.pos);
        this.sphere.radius = radius;
        if (!this.frustum.intersectsSphere(this.sphere)) {
          st.culledFrustum++;
          continue;
        }
        if (!kind.occluder && this.occluded(eye, d)) {
          st.culledOcclusion++;
          continue;
        }
        this.q.setFromAxisAngle(this.up, this.yaw[i]);
        this.scl.setScalar(this.scale[i]);
        this.mat.compose(this.pos, this.q, this.scl);
        const slot = this.counts[k][tier]++;
        for (const m of this.meshes[k][tier]) m.setMatrixAt(slot, this.mat);
        st.lodCounts[tier]++;
        st.visibleInstances++;
      }
    }
    let draws = 0;
    for (let k = 0; k < this.meshes.length; k++)
      for (let t = 0; t < 3; t++)
        for (const m of this.meshes[k][t]) {
          const count = this.counts[k][t];
          m.count = count;
          m.visible = count > 0;
          if (count > 0) {
            m.instanceMatrix.needsUpdate = true;
            draws++;
          }
        }
    st.instancedDrawCalls = draws;
    st.withinBudget = st.drawCalls <= WORLD.budgets.drawCalls && st.triangles <= WORLD.budgets.triangles;
  }

  private occluded(eye: THREE.Vector3, distance: number) {
    if (this.occluderCount === 0) return false;
    this.ray.origin.copy(eye);
    this.ray.direction.subVectors(this.pos, eye).normalize();
    for (let o = 0; o < this.occluderCount; o++) {
      const box = this.occluders[o];
      if (box.containsPoint(this.pos)) continue;
      if (this.ray.intersectBox(box, this.hit) && this.hit.distanceTo(eye) < distance * 0.98) return true;
    }
    return false;
  }

  dispose() {
    const owned = new Set<{ dispose(): void }>();
    for (const kind of this.kinds)
      for (const tier of kind.lods) for (const part of tier) owned.add(part.geometry).add(part.material);
    owned.forEach((o) => o.dispose());
    for (const k of this.meshes) for (const t of k) for (const m of t) m.dispose();
  }
}

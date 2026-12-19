// CyberSkate - Pod 3 (3D Environment & Prop Modeler)
// Recipe interpreter: rebuilds every environment asset procedurally from ./recipes.js using the SAME
// box / tube / extrude algorithms as generator/build_environment_models.py, so the Three.js fallback
// matches the .glb geometry 1:1 (same vertices, normals, UVs, triangle counts, material split).
import * as THREE from "three";
import { ASSET_RECIPES, ATLAS_LAYOUT } from "./recipes.js";
import { getMaterial } from "./materials.js";

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(dot(a, a));
const norm = (a) => { const l = len(a); return l < 1e-12 ? a : [a[0] / l, a[1] / l, a[2] / l]; };
const roty = (v, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };

class Accum {
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; this.count = 0; }
  vert(p, n, uv) {
    const nn = norm(n);
    this.p.push(p[0], p[1], p[2]); this.n.push(nn[0], nn[1], nn[2]); this.uv.push(uv[0], uv[1]);
    return this.count++;
  }
  P(i) { return [this.p[3 * i], this.p[3 * i + 1], this.p[3 * i + 2]]; }
  N(i) { return [this.n[3 * i], this.n[3 * i + 1], this.n[3 * i + 2]]; }
  tri(a, b, c) {
    const pa = this.P(a), pb = this.P(b), pc = this.P(c);
    const fn = cross(sub(pb, pa), sub(pc, pa));
    const vn = add(add(this.N(a), this.N(b)), this.N(c));
    if (dot(fn, vn) < 0) { const t = b; b = c; c = t; }
    this.i.push(a, b, c);
  }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

const BOX_FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const absv = (v) => v.map(Math.abs);

function geomBox(g, C, s, yaw) {
  const half = [s[0] / 2, s[1] / 2, s[2] / 2];
  for (const [n, u, v] of BOX_FACES) {
    const hn = dot(absv(n), half), hu = dot(absv(u), half), hv = dot(absv(v), half);
    const idx = [];
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lp = add(add(mul(n, hn), mul(u, su * hu)), mul(v, sv * hv));
      idx.push(g.vert(add(C, roty(lp, yaw)), roty(n, yaw), [(su + 1) * hu, (sv + 1) * hv]));
    }
    g.tri(idx[0], idx[1], idx[2]); g.tri(idx[0], idx[2], idx[3]);
  }
}

export function tubeFrames(P, closed) {
  const n = P.length, T = [];
  for (let i = 0; i < n; i++) {
    let t;
    if (closed) t = norm(add(norm(sub(P[(i + 1) % n], P[i])), norm(sub(P[i], P[(i - 1 + n) % n]))));
    else if (i === 0) t = norm(sub(P[1], P[0]));
    else if (i === n - 1) t = norm(sub(P[n - 1], P[n - 2]));
    else t = norm(add(norm(sub(P[i + 1], P[i])), norm(sub(P[i], P[i - 1]))));
    T.push(t);
  }
  const ref = Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const N = [norm(sub(ref, mul(T[0], dot(ref, T[0]))))];
  for (let i = 1; i < n; i++) {
    const prev = N[N.length - 1];
    let cand = sub(prev, mul(T[i], dot(prev, T[i])));
    if (len(cand) < 1e-6) { const r2 = Math.abs(T[i][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; cand = sub(r2, mul(T[i], dot(r2, T[i]))); }
    N.push(norm(cand));
  }
  const B = T.map((t, i) => cross(t, N[i]));
  return { T, N, B };
}

function geomTube(g, P, radii, segs, caps, closed) {
  const n = P.length;
  const { T, N, B } = tubeFrames(P, closed);
  const order = [...Array(n).keys()]; if (closed) order.push(0);
  const rings = []; let L = 0;
  order.forEach((i, k) => {
    if (k > 0) L += len(sub(P[i], P[order[k - 1]]));
    const ring = [];
    for (let j = 0; j <= segs; j++) {
      const a = (2 * Math.PI * j) / segs;
      const d = add(mul(N[i], Math.cos(a)), mul(B[i], Math.sin(a)));
      ring.push(g.vert(add(P[i], mul(d, radii[i])), d, [j / segs, L]));
    }
    rings.push(ring);
  });
  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k], r1 = rings[k + 1];
    for (let j = 0; j < segs; j++) { g.tri(r0[j], r1[j], r1[j + 1]); g.tri(r0[j], r1[j + 1], r0[j + 1]); }
  }
  if (caps && !closed) {
    for (const [i, sgn] of [[0, -1], [n - 1, 1]]) {
      if (radii[i] <= 1e-6) continue;
      const nn = mul(T[i], sgn);
      const c = g.vert(P[i], nn, [0.5, 0.5]);
      const ring = [];
      for (let j = 0; j < segs; j++) {
        const a = (2 * Math.PI * j) / segs;
        const d = add(mul(N[i], Math.cos(a)), mul(B[i], Math.sin(a)));
        ring.push(g.vert(add(P[i], mul(d, radii[i])), nn, [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]));
      }
      for (let j = 0; j < segs; j++) g.tri(c, ring[j], ring[(j + 1) % segs]);
    }
  }
}

function geomExtrude(g, prof, x0, x1, smoothList) {
  const m = prof.length;
  let area = 0;
  for (let i = 0; i < m; i++) { const [z0, y0] = prof[i], [z1, y1] = prof[(i + 1) % m]; area += z0 * y1 - z1 * y0; }
  const sgn = area > 0 ? 1 : -1;
  const en = [];
  for (let i = 0; i < m; i++) { const [z0, y0] = prof[i], [z1, y1] = prof[(i + 1) % m]; en.push(norm([0, -(z1 - z0) * sgn, (y1 - y0) * sgn])); }
  const smooth = new Set(smoothList || []);
  const vn = (i, edge) => (smooth.has(i) ? norm(add(en[(i - 1 + m) % m], en[i % m])) : en[edge]);
  let L = 0;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const [za, ya] = prof[i], [zb, yb] = prof[j];
    const seg = Math.hypot(zb - za, yb - ya);
    if (seg < 1e-9) continue;
    const na = vn(i, i), nb = vn(j, i);
    const a0 = g.vert([x0, ya, za], na, [0, L]), a1 = g.vert([x1, ya, za], na, [x1 - x0, L]);
    const b1 = g.vert([x1, yb, zb], nb, [x1 - x0, L + seg]), b0 = g.vert([x0, yb, zb], nb, [0, L + seg]);
    g.tri(a0, a1, b1); g.tri(a0, b1, b0);
    L += seg;
  }
  for (const [x, nx] of [[x0, -1], [x1, 1]]) {
    const ids = prof.map(([z, y]) => g.vert([x, y, z], [nx, 0, 0], [z, y]));
    for (let i = 1; i < m - 1; i++) g.tri(ids[0], ids[i], ids[i + 1]);
  }
}

const atlasUV = (m) => {
  const i = ATLAS_LAYOUT.order.indexOf(m), g = ATLAS_LAYOUT.grid;
  return [((i % g) + 0.5) / g, (Math.floor(i / g) + 0.5) / g];
};
export const atlasMaterialFor = (m) => (ATLAS_LAYOUT.emissive.includes(m) ? "kit_emissive_atlas" : "kit_trim_atlas");

/** Collapse palette accumulators into the 2 GPU-instancing atlas materials (same rule as the generator). */
function atlasize(acc) {
  const out = new Map();
  for (const [m, a] of acc) {
    if (!a.i.length) continue;
    const key = atlasMaterialFor(m);
    if (!out.has(key)) out.set(key, new Accum());
    const o = out.get(key), base = o.count, [u, v] = atlasUV(m);
    o.p.push(...a.p); o.n.push(...a.n);
    for (let k = 0; k < a.count; k++) o.uv.push(u, v);
    for (const i of a.i) o.i.push(i + base);
    o.count += a.count;
  }
  return out;
}

/** Number of LOD levels shipped for an asset (2 or 3). */
export const lodCount = (id) => 1 + Object.keys(ASSET_RECIPES[id]?.lods || {}).length;

/**
 * Build per-material BufferGeometries for an asset id.
 * opts.lod: 0 | 1 | 2  (LOD1/LOD2 share the LOD0 pivot). opts.atlas: override recipe atlas flag.
 * Returns Map(materialName -> BufferGeometry).
 */
export function buildGeometriesFromRecipe(id, { lod = 0, atlas } = {}) {
  const recipe = ASSET_RECIPES[id];
  if (!recipe) throw new Error(`[cyberskate/env] unknown asset id "${id}"`);
  const ops = lod === 0 ? recipe.ops : recipe.lods?.[String(lod)];
  if (!ops) throw new Error(`[cyberskate/env] asset "${id}" has no LOD${lod}`);
  let acc = new Map();
  const get = (m) => { if (!acc.has(m)) acc.set(m, new Accum()); return acc.get(m); };
  for (const op of ops) {
    if (op.t === "box") geomBox(get(op.m), op.c, op.s, op.yaw);
    else if (op.t === "tube") geomTube(get(op.m), op.pts, op.r, op.seg, op.caps, op.closed);
    else if (op.t === "extrude") geomExtrude(get(op.m), op.prof, op.x0, op.x1, op.smooth);
  }
  if (atlas ?? recipe.atlas) acc = atlasize(acc);
  const out = new Map();
  for (const [m, a] of acc) if (a.i.length) out.set(m, a.toGeometry());
  return out;
}

/**
 * Procedural THREE.Group for an environment asset (pivot = base centre, metres, Y-up).
 * userData.cyberskate carries grindSplines / rampSurfaces / wallRidePlanes / colliders / decalZones.
 */
export function buildFromRecipe(id, { castShadow = true, receiveShadow = true, materialFor = getMaterial, lod = 0, atlas } = {}) {
  const recipe = ASSET_RECIPES[id];
  if (!recipe) throw new Error(`[cyberskate/env] unknown asset id "${id}"`);
  const group = new THREE.Group();
  group.name = lod ? `${id}_lod${lod}` : id;
  for (const [m, geo] of buildGeometriesFromRecipe(id, { lod, atlas })) {
    const mesh = new THREE.Mesh(geo, materialFor(m));
    mesh.name = `${id}:${m}`;
    mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
    mesh.userData.cyberskateMaterial = m;
    group.add(mesh);
  }
  group.userData.cyberskate = { ...structuredClone(recipe.cyberskate), title: recipe.title, bbox: recipe.bbox, source: "procedural", lod };
  return group;
}

/** THREE.LOD with every shipped level (LOD0/LOD1[/LOD2]) at the manifest switch distances. */
export function buildLODFromRecipe(id, opts = {}) {
  const recipe = ASSET_RECIPES[id];
  const lod = new THREE.LOD();
  lod.name = id;
  const dists = opts.distances || recipe.lodSwitchM;
  for (let l = 0; l < lodCount(id); l++) {
    const g = buildFromRecipe(id, { ...opts, lod: l });
    delete g.userData.cyberskate;
    lod.addLevel(g, dists[l] ?? l * 40);
  }
  lod.userData.cyberskate = { ...structuredClone(recipe.cyberskate), title: recipe.title, bbox: recipe.bbox, source: "procedural-lod" };
  return lod;
}

/**
 * GPU instancing: one InstancedMesh per material for N placements of the same asset.
 * placements: [{ position:[x,y,z], rotationY, scale:[sx,sy,sz] | number }]
 */
export function buildInstancedFromRecipe(id, placements, { lod = 0, materialFor = getMaterial } = {}) {
  const group = new THREE.Group();
  group.name = `${id}:instanced`;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const [m, geo] of buildGeometriesFromRecipe(id, { lod })) {
    const im = new THREE.InstancedMesh(geo, materialFor(m), placements.length);
    placements.forEach((pl, i) => {
      p.set(...(pl.position || [0, 0, 0]));
      q.setFromAxisAngle(up, pl.rotationY || 0);
      const sc = pl.scale ?? 1;
      Array.isArray(sc) ? s.set(...sc) : s.setScalar(sc);
      im.setMatrixAt(i, m4.compose(p, q, s));
    });
    im.instanceMatrix.needsUpdate = true;
    im.name = `${id}:${m}:instanced`;
    im.castShadow = im.receiveShadow = true;
    group.add(im);
  }
  group.userData.cyberskateInstances = { assetId: id, count: placements.length, instancingGroup: ASSET_RECIPES[id].cyberskate.instancingGroup };
  return group;
}

export { ASSET_RECIPES };

// CyberSkate — Meshy auto-rigger locked to the 4a8c29d Godot/Unity skeleton.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { assertUnlocked } from "./locked-heroes.mjs";
import {
  parseGlbFull, loadSpec, extractPrimitives, rotateYInPlace, computeBounds,
  GlbWriter, copyMaterialsAndTextures,
} from "./meshy-rig-core.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const CONTRACT_PATH = join(here, "..", "..", "GODOT_SKELETON_CONTRACT.json");
export const loadContract = () => JSON.parse(readFileSync(CONTRACT_PATH, "utf8"));

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, s) => a.map(v => v * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [0, -1, 0]; };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const dist = (a, b) => len(sub(a, b));

function median(arr, fallback = 0) {
  if (!arr.length) return fallback;
  const a = Float64Array.from(arr).sort();
  return a[Math.floor(a.length / 2)];
}
function percentile(arr, p, fallback = 0) {
  if (!arr.length) return fallback;
  const a = Float64Array.from(arr).sort();
  return a[Math.min(a.length - 1, Math.max(0, Math.floor((a.length - 1) * p)))];
}
function centroid(points, fallback = [0, 0, 0]) {
  if (!points.length) return [...fallback];
  return [0, 1, 2].map(k => median(points.map(p => p[k]), fallback[k]));
}
function seg(p, a, b) {
  const ab = sub(b, a), d = dot(ab, ab);
  const t = d > 1e-12 ? clamp(dot(sub(p, a), ab) / d) : 0;
  return { t, d: dist(p, add(a, mul(ab, t))) };
}

export const REGION = {
  TORSO: 0, HEAD: 1, ARM_L: 2, ARM_R: 3, LEG_L: 4, LEG_R: 5,
  COAT: 6, SKATE_L: 7, SKATE_R: 8,
};
export const REGION_NAMES = Object.fromEntries(Object.entries(REGION).map(([k, v]) => [v, k.toLowerCase()]));

function cluster2D(points, gap = 0.045) {
  // Grid clustering in X/Z. Input points are already a sampled slice.
  const n = points.length;
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const grid = new Map();
  for (let i = 0; i < n; i++) {
    const p = points[i], gx = Math.floor(p[0] / gap), gz = Math.floor(p[2] / gap);
    for (let x = gx - 1; x <= gx + 1; x++) for (let z = gz - 1; z <= gz + 1; z++) {
      const list = grid.get(x + "," + z);
      if (!list) continue;
      for (const j of list) {
        const q = points[j];
        if (Math.hypot(p[0] - q[0], p[2] - q[2]) <= gap) {
          const a = find(i), b = find(j);
          if (a !== b) parent[a] = b;
        }
      }
    }
    const key = gx + "," + gz;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(points[i]);
  }
  return [...groups.values()].map(ps => ({
    points: ps, center: centroid(ps),
    minX: Math.min(...ps.map(p => p[0])), maxX: Math.max(...ps.map(p => p[0])),
  }));
}

function normalize(primitives, height, facing) {
  if (!["+z", "-z", "+x", "-x", "auto"].includes(facing)) throw new Error("Invalid facing: " + facing);
  const original = computeBounds(primitives);
  let f = facing;
  if (f === "auto") f = "+z"; // Meshy's default; use an explicit axis for other exports.
  // Rotate source forward axis onto -Z.
  const angle = f === "+z" ? Math.PI : f === "-z" ? 0 : f === "+x" ? Math.PI / 2 : -Math.PI / 2;
  rotateYInPlace(primitives, angle);
  const b = computeBounds(primitives);
  if (!(b.size[1] > 1e-6)) throw new Error("Degenerate mesh height");
  const scale = height / b.size[1];

  // Center X by bilateral symmetry of the torso and upper body.
  let xs = [], zs = [];
  const total = b.totalVerts;
  const stride = Math.max(1, Math.floor(total / 30000));
  let k = 0;
  for (const p of primitives) for (let i = 0; i < p.vCount; i++, k++) {
    if (k % stride) continue;
    const y = (p.positions[i * 3 + 1] - b.min[1]) / b.size[1];
    if (y > 0.46 && y < 0.83) { xs.push(p.positions[i * 3]); zs.push(p.positions[i * 3 + 2]); }
  }
  let cx = b.center[0], cz = median(zs, b.center[2]);
  if (xs.length > 10) {
    const binSize = height * .012 / scale;
    let best = Infinity;
    const span = height * .12 / scale;
    for (let step = -24; step <= 24; step++) {
      const candidate = b.center[0] + span * step / 24;
      const hist = new Float64Array(201);
      for (const x of xs) {
        const q = Math.round((x - candidate) / binSize) + 100;
        if (q >= 0 && q <= 200) hist[q]++;
      }
      let cost = 0;
      for (let q = 1; q <= 100; q++) cost += Math.abs(hist[100 + q] - hist[100 - q]);
      cost += Math.abs(step) * .01;
      if (cost < best) { best = cost; cx = candidate; }
    }
    const centralZ = zs.filter((_, i) => Math.abs(xs[i] - cx) * scale < height * .075);
    if (centralZ.length > 10) cz = (percentile(centralZ, .1) + percentile(centralZ, .9)) / 2;
  }
  for (const p of primitives) {
    for (let i = 0; i < p.vCount; i++) {
      p.positions[i * 3] = (p.positions[i * 3] - cx) * scale;
      p.positions[i * 3 + 1] = (p.positions[i * 3 + 1] - b.min[1]) * scale;
      p.positions[i * 3 + 2] = (p.positions[i * 3 + 2] - cz) * scale;
    }
  }
  return { originalBounds: original, normalizedBounds: computeBounds(primitives), appliedRotationYDeg: angle * 180 / Math.PI, resolvedFacing: f, appliedScale: scale };
}

function sourceHints(gltf) {
  // Preserve extraction order while recording semantic names supplied by the modeler.
  const hints = [];
  const nodes = gltf.nodes || [];
  const roots = gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? nodes.map((_, i) => i);
  const visit = (i, inherited) => {
    const n = nodes[i];
    if (!n) return;
    const label = [inherited, n.name || ""].join(" ");
    if (n.mesh !== undefined) {
      const m = gltf.meshes[n.mesh];
      for (const pr of m.primitives || []) {
        if (pr.attributes?.POSITION === undefined) continue;
        if ((pr.mode ?? 4) !== 4) throw new Error("Only triangle mesh primitives are supported");
        const mat = pr.material !== undefined ? gltf.materials?.[pr.material]?.name || "" : "";
        const text = [label, m.name || "", mat, pr.extras?.cyberskateRole || ""].join(" ").toLowerCase();
        let hint = null;
        if (/skate|roller|boot|shoe/.test(text)) hint = "skates";
        else if (/coat|jacket|hoodie|cape|poncho|trench/.test(text)) hint = "jacket";
        else if (/pants|trousers|shirt/.test(text)) hint = "body";
        hints.push(hint);
      }
    }
    for (const c of n.children || []) visit(c, label);
  };
  for (const r of roots) visit(r, "");
  return hints;
}

class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(i, d) {
    const a = this.a; a.push([i, d]);
    let k = a.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (a[p][1] <= d) break;
      a[k] = a[p]; k = p;
    }
    a[k] = [i, d];
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      let k = 0;
      while (true) {
        let c = k * 2 + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1][1] < a[c][1]) c++;
        if (a[c][1] >= last[1]) break;
        a[k] = a[c]; k = c;
      }
      a[k] = last;
    }
    return top;
  }
}

function textureColors(src, bin, primitives, maps, count) {
  // Python/Pillow is optional; geometry-only segmentation remains available.
  try {
    const groups = [], chunks = [], order = [];
    for (let pi = 0; pi < primitives.length; pi++) {
      const p = primitives[pi];
      if (!p.uv0 || p.material === undefined) continue;
      const ti = src.materials?.[p.material]?.pbrMetallicRoughness?.baseColorTexture;
      if (!ti || (ti.texCoord || 0) !== 0) continue;
      const image = src.images?.[src.textures?.[ti.index]?.source];
      if (!image || image.bufferView === undefined) continue;
      const bv = src.bufferViews[image.bufferView];
      const bytes = Buffer.from(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
      const uv = Buffer.alloc(p.vCount * 8);
      for (let i = 0; i < p.vCount * 2; i++) uv.writeFloatLE(p.uv0[i], i * 4);
      groups.push({ imageBytes: bytes.length, vertices: p.vCount });
      chunks.push(bytes, uv);
      order.push(pi);
    }
    if (!groups.length) return null;
    const header = Buffer.from(JSON.stringify(groups));
    const size = Buffer.alloc(4); size.writeUInt32LE(header.length);
    const r = spawnSync("python3", [join(here, "sample-base-colors.py")], {
      input: Buffer.concat([size, header, ...chunks]), maxBuffer: 256 * 1024 * 1024, timeout: 30000,
    });
    if (r.status !== 0 || !r.stdout) return null;
    const colors = new Array(count).fill(null);
    let off = 0;
    for (const pi of order) {
      const p = primitives[pi];
      const factor = src.materials[p.material]?.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1];
      for (let i = 0; i < p.vCount; i++, off += 3) {
        const w = maps[pi][i];
        if (!colors[w]) colors[w] = [0, 1, 2].map(c => r.stdout[off + c] * factor[c]);
      }
    }
    return colors;
  } catch {
    return null;
  }
}

function fitAndSegment(points, hints, options) {
  const N = points.length;
  const stride = Math.max(1, Math.floor(N / 80000));
  const sample = [];
  for (let i = 0; i < N; i += stride) sample.push(i);

  // Horizontal bins accelerate slice queries.
  const bins = Array.from({ length: 176 }, () => []);
  for (const i of sample) bins[clamp(Math.floor(points[i][1] * 100), 0, 175)].push(i);
  const slice = (y, half = .025) => {
    const out = [];
    for (let b = clamp(Math.floor((y - half) * 100), 0, 175); b <= clamp(Math.floor((y + half) * 100), 0, 175); b++) {
      for (const i of bins[b]) if (Math.abs(points[i][1] - y) <= half) out.push(points[i]);
    }
    return out;
  };

  const J = {};
  const torsoCenter = y => {
    const s = slice(y, .035).filter(p => Math.abs(p[0]) < .13);
    return s.length > 4 ? (percentile(s.map(p => p[2]), .1) + percentile(s.map(p => p[2]), .9)) / 2 : 0;
  };
  const fit = options.fitJoints !== false;
  const tz = y => fit ? clamp(torsoCenter(y), -.12, .12) : 0;
  J.Hips = [0, .94, tz(.94)];
  J.Spine = [0, 1.03, tz(1.03)];
  J.Spine1 = [0, 1.14, tz(1.14)];
  J.Spine2 = [0, 1.27, tz(1.27)];
  J.Neck = [0, 1.45, tz(1.45)];
  const headPts = sample.filter(i => points[i][1] > 1.52).map(i => points[i]);
  const hc = centroid(headPts, [0, 1.6, 0]);
  J.Head = [0, 1.50, fit ? clamp(hc[2], -.15, .15) : 0];
  J.HeadTop_End = [0, 1.73, J.Head[2]];

  const sides = [
    { s: "L", side: "Left", sign: 1, arm: REGION.ARM_L, leg: REGION.LEG_L, skate: REGION.SKATE_L },
    { s: "R", side: "Right", sign: -1, arm: REGION.ARM_R, leg: REGION.LEG_R, skate: REGION.SKATE_R },
  ];
  const legs = {}, arms = {}, hands = {};

  for (const sd of sides) {
    const { s, side, sign } = sd;
    // Trace each leg upward from the skate, avoiding the outer coat.
    const foot = sample.map(i => points[i]).filter(p => p[1] < .15 && p[0] * sign > 0);
    const ankle = slice(.14, .035).filter(p => p[0] * sign > .015);
    let fc = centroid(ankle.length > 5 ? ankle : foot, [sign * .14, .14, 0]);
    if (!fit) fc = [sign * .14, .14, 0];
    const trace = [];
    let cur = [fc[0], .13, fc[2]];
    trace.push([...cur]);
    for (let y = .17; y <= .88; y += .04) {
      const sl = slice(y, .025).filter(p => p[0] * sign > 0);
      let chosen = sl.filter(p => Math.hypot(p[0] - cur[0], p[2] - cur[2]) < .105);
      if (fit && chosen.length >= 4) {
        const cs = cluster2D(chosen, .04).filter(c => c.points.length >= 3);
        cs.sort((a, b) => Math.hypot(a.center[0] - cur[0], a.center[2] - cur[2]) - Math.hypot(b.center[0] - cur[0], b.center[2] - cur[2]));
        if (cs.length) chosen = cs[0].points;
        const c = centroid(chosen, cur);
        const target = y > .72 ? lerp(c, [sign * .09, y, J.Hips[2]], .25) : c;
        cur = [cur[0] * .35 + target[0] * .65, y, cur[2] * .35 + target[2] * .65];
      } else {
        const t = (y - .13) / .77;
        cur = fit ? [cur[0], y, cur[2]] : [sign * (.14 - .05 * t), y, 0];
      }
      trace.push([...cur]);
    }
    const at = y => {
      if (y <= trace[0][1]) return [...trace[0]];
      for (let i = 1; i < trace.length; i++) if (y <= trace[i][1]) {
        const a = trace[i - 1], b = trace[i];
        return lerp(a, b, (y - a[1]) / (b[1] - a[1]));
      }
      return [...trace[trace.length - 1]];
    };
    const hip = fit ? lerp(at(.86), [sign * .09, .91, J.Hips[2]], .55) : [sign * .09, .91, 0];
    hip[1] = .91;
    if (hip[0] * sign < .055) hip[0] = sign * .055;
    const knee = at(.51); knee[1] = .51;
    const ank = [fc[0], .125, fc[2]];
    J[side + "UpLeg"] = hip;
    J[side + "Leg"] = knee;
    J[side + "Foot"] = ank;

    // Determine foot direction from the sole; default to character forward (-Z).
    let fd = [0, 0, -1];
    let footLen = .14;
    if (fit && foot.length > 8) {
      const mx = foot.reduce((a, p) => a + p[0], 0) / foot.length;
      const mz = foot.reduce((a, p) => a + p[2], 0) / foot.length;
      let xx = 0, zz = 0, xz = 0;
      for (const p of foot) { const x = p[0] - mx, z = p[2] - mz; xx += x * x; zz += z * z; xz += x * z; }
      const ang = .5 * Math.atan2(2 * xz, xx - zz);
      let d = [Math.cos(ang), 0, Math.sin(ang)];
      if (d[2] > 0) d = mul(d, -1);
      // Limit to a plausible forward-facing skate direction.
      if (d[2] < -.45) fd = norm(d);
      const proj = foot.map(p => dot(sub(p, ank), fd));
      footLen = clamp(percentile(proj, .95), .09, .24);
    }
    J[side + "ToeBase"] = add([ank[0], .075, ank[2]], mul(fd, footLen * .62));
    J[side + "Toe_End"] = add([ank[0], .065, ank[2]], mul(fd, footLen));
    legs[s] = { trace, at };

    // Arm fitting supports A-pose, hanging arms and T-pose.
    const outerHigh = sample.map(i => points[i]).filter(p => p[0] * sign > .40 && p[1] > 1.22 && p[1] < 1.52);
    const isT = fit && outerHigh.length > Math.max(8, sample.length * .008);
    let shoulderX = .175;
    const shoulderSlice = slice(1.36, .04).filter(p => p[0] * sign > 0);
    if (fit && shoulderSlice.length > 8 && !isT) {
      const outer = percentile(shoulderSlice.map(p => p[0] * sign), .97);
      shoulderX = clamp(outer - .055, .165, .23);
    }
    const shoulder = [sign * shoulderX, 1.38, tz(1.36)];
    let armTrace = [];
    if (isT) {
      const maxX = percentile(sample.map(i => points[i][0] * sign), .995);
      armTrace.push([...shoulder]);
      for (let x = shoulderX + .04; x <= maxX; x += .04) {
        const ps = sample.map(i => points[i]).filter(p => Math.abs(p[0] * sign - x) < .025 && p[1] > 1.18 && p[1] < 1.52);
        if (ps.length) {
          const c = centroid(ps);
          armTrace.push([sign * x, c[1], c[2]]);
        }
      }
      if (armTrace.length < 3) armTrace = [shoulder, [sign * .45, 1.38, 0], [sign * .75, 1.38, 0]];
    } else {
      armTrace.push([...shoulder]);
      let curA = [...shoulder];
      let vx = sign * .18, vz = 0;
      for (let y = 1.345; y >= .755; y -= .035) {
        const dy = curA[1] - y;
        const predicted = [curA[0] + vx * dy, y, curA[2] + vz * dy];
        let next = [...predicted];
        const sl = slice(y, .025).filter(p => p[0] * sign > .10);
        if (fit && sl.length >= 3) {
          let chosen = [];
          if (y > 1.17) {
            const outer = percentile(sl.map(p => p[0] * sign), .98);
            chosen = sl.filter(p => p[0] * sign >= outer - .105 && Math.abs(p[2] - predicted[2]) < .16);
          } else {
            const cs = cluster2D(sl, .03).filter(c => c.points.length >= 2);
            let bestScore = Infinity;
            for (const c of cs) {
              let ps = c.points;
              const width = c.maxX - c.minX;
              const zmin = Math.min(...ps.map(p => p[2])), zmax = Math.max(...ps.map(p => p[2]));
              if (width > .13 || zmax - zmin > .15) {
                ps = ps.filter(p => Math.hypot(p[0] - predicted[0], p[2] - predicted[2]) < .065);
              }
              if (ps.length < 2) continue;
              const c0 = centroid(ps);
              const d = Math.hypot(c0[0] - predicted[0], (c0[2] - predicted[2]) * 1.15);
              if (c0[0] * sign < .13 || d > .10) continue;
              if (d < bestScore) { bestScore = d; chosen = ps; }
            }
          }
          if (chosen.length >= 2) {
            const c0 = centroid(chosen);
            const target = [c0[0], y, c0[2]];
            const delta = sub(target, predicted);
            const dl = Math.hypot(delta[0], delta[2]);
            const limit = y > 1.25 ? .035 : .025;
            next = dl > limit ? add(predicted, mul(delta, limit / dl)) : target;
          }
        }
        vx = clamp(vx * .65 + ((next[0] - curA[0]) / dy) * .35, -.8, .8);
        vz = clamp(vz * .65 + ((next[2] - curA[2]) / dy) * .35, -.65, .65);
        curA = next;
        armTrace.push([...next]);
      }
    }

    // Parameterize the traced arm by arc length.
    const cumulative = [0];
    for (let i = 1; i < armTrace.length; i++) cumulative.push(cumulative[i - 1] + dist(armTrace[i - 1], armTrace[i]));
    const totalLen = cumulative[cumulative.length - 1];
    const along = t => {
      const target = clamp(t) * totalLen;
      for (let i = 1; i < armTrace.length; i++) {
        if (cumulative[i] >= target) {
          const d = cumulative[i] - cumulative[i - 1];
          return lerp(armTrace[i - 1], armTrace[i], d > 1e-9 ? (target - cumulative[i - 1]) / d : 0);
        }
      }
      return [...armTrace[armTrace.length - 1]];
    };
    J[side + "Shoulder"] = [sign * .065, 1.39, shoulder[2]];
    J[side + "Arm"] = [...shoulder];
    J[side + "ForeArm"] = along(.43);
    J[side + "Hand"] = along(.75);
    J[side + "HandEnd"] = along(1);
    arms[s] = { trace: armTrace, isT };
  }

  // Use connected outer-body components to refine arm placement.
  const topologicalArms = new Int8Array(N).fill(-1);
  if (fit && options.triangles) {
    const adj = Array.from({ length: N }, () => []);
    for (const [tris, map] of options.triangles) {
      for (let t = 0; t < tris.length; t += 3) {
        const a = map[tris[t]], b = map[tris[t + 1]], c = map[tris[t + 2]];
        adj[a].push(b, c); adj[b].push(a, c); adj[c].push(a, b);
      }
    }
    for (const sd of sides) {
      const { s, side, sign } = sd;
      if (arms[s].isT) continue;
      let best = null;
      for (const threshold of [.15, .17, .19]) {
        const seen = new Uint8Array(N);
        const allowed = i => points[i][0] * sign > threshold && points[i][1] > .66 && points[i][1] < 1.47 && hints[i] !== "jacket" && hints[i] !== "skates";
        for (let start = 0; start < N; start++) {
          if (seen[start] || !allowed(start)) continue;
          const q = [start]; seen[start] = 1;
          for (let k = 0; k < q.length; k++) for (const v of adj[q[k]]) {
            if (!seen[v] && allowed(v)) { seen[v] = 1; q.push(v); }
          }
          if (q.length < Math.max(12, N * .008)) continue;
          let minY = Infinity, maxY = -Infinity;
          for (const i of q) { minY = Math.min(minY, points[i][1]); maxY = Math.max(maxY, points[i][1]); }
          if (maxY < 1.28 || minY > 1.02) continue;
          // Prefer components whose lower end is a hand rather than a wide coat panel.
          const lower = q.filter(i => points[i][1] < 1.0).map(i => points[i]);
          const xs = lower.map(p => p[0]), zs = lower.map(p => p[2]);
          const spread = lower.length ? Math.hypot(percentile(xs,.9)-percentile(xs,.1), percentile(zs,.9)-percentile(zs,.1)) : 1;
          const score = q.length / (1 + Math.max(0, spread - .16) * 12);
          if (!best || score > best.score) best = { q, score, threshold, minY, maxY };
        }
      }
      if (!best) continue;

      // Follow the component downward, using the upper shoulder as the start.
      const comp = best.q;
      const top = comp.filter(i => points[i][1] > 1.32 && points[i][1] < 1.43).map(i => points[i]);
      const sh = centroid(top, J[side + "Arm"]);
      const shoulder = [sign * clamp(Math.abs(sh[0]) - .015, .15, .23), 1.38, sh[2]];
      const trace = [shoulder];
      let cur = [...shoulder];
      const endY = clamp(percentile(comp.map(i => points[i][1]), .015), .68, .90);
      for (let y = 1.34; y >= endY; y -= .035) {
        let ps = comp.filter(i => Math.abs(points[i][1] - y) < .025).map(i => points[i]);
        if (!ps.length) continue;
        const cs = cluster2D(ps, .04);
        cs.sort((a,b) => {
          const da = Math.hypot(a.center[0]-cur[0], a.center[2]-cur[2]) - .0002*a.points.length;
          const db = Math.hypot(b.center[0]-cur[0], b.center[2]-cur[2]) - .0002*b.points.length;
          return da-db;
        });
        let c = cs[0].center;
        // Smooth abrupt changes if the arm merges with clothing.
        const d = Math.hypot(c[0]-cur[0], c[2]-cur[2]);
        if (d > .07) c = lerp(cur, c, .07/d);
        cur = [c[0], y, c[2]];
        trace.push([...cur]);
      }
      if (trace.length < 5) continue;
      const cumulative=[0];
      for(let i=1;i<trace.length;i++) cumulative.push(cumulative[i-1]+dist(trace[i-1],trace[i]));
      const total=cumulative[cumulative.length-1];
      const along=t=>{
        const target=t*total;
        for(let i=1;i<trace.length;i++) if(cumulative[i]>=target) {
          const d=cumulative[i]-cumulative[i-1];
          return lerp(trace[i-1],trace[i],d>1e-9?(target-cumulative[i-1])/d:0);
        }
        return [...trace[trace.length-1]];
      };
      J[side+"Arm"]=shoulder;
      J[side+"ForeArm"]=along(.43);
      J[side+"Hand"]=along(.75);
      J[side+"HandEnd"]=along(1);
      arms[s]={trace,isT:false};
      for(const i of comp) {
        let d=Infinity;
        for(let k=1;k<trace.length;k++) d=Math.min(d,seg(points[i],trace[k-1],trace[k]).d);
        if(d<.085) topologicalArms[i]=s==="L"?REGION.ARM_L:REGION.ARM_R;
      }
    }
  }

  // Build finger frames. Fingers spread across the palm's widest lateral direction.
  const fingers = {};
  for (const sd of sides) {
    const { s, side, sign } = sd;
    const wrist = J[side + "Hand"], end = J[side + "HandEnd"];
    const dir = norm(sub(end, wrist));
    let lateral = sub([0, 0, -1], mul(dir, dot([0, 0, -1], dir)));
    if (len(lateral) < .2) lateral = sub([0, 1, 0], mul(dir, dir[1]));
    lateral = norm(lateral);
    let palm = norm(cross(dir, lateral));
    const inward = [-sign, 0, 0];
    if (dot(palm, inward) < 0) palm = mul(palm, -1);

    const handLen = clamp(dist(wrist, end), .12, .22);
    const handPts = sample.map(i => points[i]).filter(p => {
      const r = sub(p, wrist), t = dot(r, dir);
      return t > -.01 && t < handLen + .03 && len(sub(r, mul(dir, t))) < .075 && p[0] * sign > .10;
    });
    let width = .035;
    if (fit && handPts.length >= 8) {
      // PCA of the hand cross-section gives the actual palm width direction.
      const c = centroid(handPts);
      let a1 = norm(cross(dir, Math.abs(dir[1]) < .9 ? [0, 1, 0] : [1, 0, 0]));
      let a2 = norm(cross(dir, a1));
      let xx = 0, yy = 0, xy = 0;
      for (const p of handPts) {
        const r = sub(p, c), x = dot(r, a1), y = dot(r, a2);
        xx += x * x; yy += y * y; xy += x * y;
      }
      const ang = .5 * Math.atan2(2 * xy, xx - yy);
      let lat = norm(add(mul(a1, Math.cos(ang)), mul(a2, Math.sin(ang))));
      if (dot(lat, lateral) < 0) lat = mul(lat, -1);
      lateral = lat;
      palm = norm(cross(dir, lateral));
      if (dot(palm, inward) < 0) palm = mul(palm, -1);
      const vals = handPts.map(p => dot(sub(p, wrist), lateral));
      width = clamp((percentile(vals, .9) - percentile(vals, .1)) / 2, .022, .055);
    }
    hands[s] = { wrist, dir, lateral, palm, handLen, width };
    const defs = [
      ["Thumb", 1.25, .025, .075],
      ["Index", .75, .072, .070],
      ["Middle", .25, .076, .078],
      ["Ring", -.25, .072, .072],
      ["Pinky", -.75, .064, .058],
    ];
    for (const [digit, offset, start0, length0] of defs) {
      const scaleH = handLen / .16;
      const start = start0 * scaleH, length = length0 * scaleH;
      let base = add(wrist, add(mul(dir, start), mul(lateral, offset * width)));
      let fdir = digit === "Thumb" ? norm(add(mul(dir, .65), mul(lateral, .75))) : dir;
      const chain = [];
      for (let j = 0; j < 3; j++) {
        const name = `finger${digit}${s}0${j + 1}`;
        J[name] = add(base, mul(fdir, length * j / 3));
        chain.push(name);
      }
      fingers[digit + s] = { digit, s, chain, base, dir: fdir, length, end: add(base, mul(fdir, length)) };
    }
  }

  // First-pass classification.
  const regions = new Uint8Array(N);
  const coatMode = options.coat || "auto";
  if (!["auto", "long", "short", "none"].includes(coatMode)) throw new Error("Invalid coat mode: " + coatMode);

  const armDistance = (p, s) => {
    const tr = arms[s].trace;
    let best = Infinity;
    for (let i = 1; i < tr.length; i++) {
      const d = seg(p, tr[i - 1], tr[i]).d;
      if (d < best) best = d;
    }
    return best;
  };
  const legDistance = (p, s) => {
    const side = s === "L" ? "Left" : "Right";
    return Math.min(
      seg(p, J[side + "UpLeg"], J[side + "Leg"]).d,
      seg(p, J[side + "Leg"], J[side + "Foot"]).d,
      seg(p, J[side + "Foot"], J[side + "Toe_End"]).d,
    );
  };

  // Estimate leg radius from lower legs.
  const legRadius = {};
  for (const sd of sides) {
    const ds = [];
    for (const i of sample) {
      const p = points[i];
      if (p[1] > .18 && p[1] < .36 && p[0] * sd.sign > 0) {
        const d = legDistance(p, sd.s);
        if (d < .13) ds.push(d);
      }
    }
    legRadius[sd.s] = clamp(percentile(ds, .7, .065), .045, .09);
  }

  for (let i = 0; i < N; i++) {
    const p = points[i], [x, y, z] = p;
    const sd = x >= 0 ? sides[0] : sides[1];
    const { s, sign } = sd;
    const hint = hints[i];

    if (hint === "skates") { regions[i] = sd.skate; continue; }
    if (hint === "jacket") { regions[i] = REGION.COAT; continue; }

    if (y < .155) { regions[i] = sd.skate; continue; }
    if (y > 1.60 || (y > 1.49 && Math.abs(x) < .15) || (y > 1.44 && Math.abs(x) < .075)) { regions[i] = REGION.HEAD; continue; }

    const da = (y > .62 || arms[s].isT) ? armDistance(p, s) : Infinity;
    const dl = legDistance(p, s);
    const shoulder = J[sd.side + "Arm"];
    const outward = x * sign;

    // Arms: radial tube around the traced arm, outside the torso.
    let isArm = false;
    if (outward > .115 && y > J[sd.side + "HandEnd"][1] - .035) {
      const radius = y > 1.20 ? .105 : .082;
      if (da < radius) {
        isArm = true;
        // Exclude torso surface inside the shoulder/armpit.
        if (!arms[s].isT && y > 1.12 && outward < Math.abs(shoulder[0]) - .025) isArm = false;
        if (y < 1.02 && dl + .005 < da && outward < .20) isArm = false;
      }
    }
    if (isArm) { regions[i] = sd.arm; continue; }

    if (hint === "body") {
      regions[i] = y < .91 ? sd.leg : REGION.TORSO;
      continue;
    }

    const torsoRadius = Math.hypot(x / .17, (z - tzCached(y)) / .125);
    if (coatMode !== "none") {
      if (y >= .88 && y <= 1.08) {
        // Lower jacket / waistband, excluding the central inner body only when deeply inside.
        regions[i] = REGION.COAT;
        continue;
      }
      if (y < .88 && y >= .16 && coatMode !== "short") {
        const expected = legRadius[s] + (y > .5 ? .035 * smooth(.5, .85, y) : 0);
        const outerLeg = dl > Math.max(.085, expected + .018);
        const between = Math.abs(x) < .045 && y < .82;
        if (outerLeg && (coatMode === "long" || torsoRadius > .65 || between || dl > .12)) {
          regions[i] = REGION.COAT;
          continue;
        }
      }
    }
    if (y < .91) regions[i] = sd.leg;
    else regions[i] = REGION.TORSO;
  }

  function tzCached(y) {
    if (y <= J.Hips[1]) return J.Hips[2];
    const chain = [J.Hips, J.Spine, J.Spine1, J.Spine2, J.Neck];
    for (let i = 1; i < chain.length; i++) if (y <= chain[i][1]) {
      return lerp(chain[i - 1], chain[i], (y - chain[i - 1][1]) / (chain[i][1] - chain[i - 1][1]))[2];
    }
    return J.Neck[2];
  }

  for (let i = 0; i < N; i++) {
    if (topologicalArms[i] >= 0 && !hints[i] && regions[i] !== REGION.HEAD) regions[i] = topologicalArms[i];
  }

  // Refine regions using welded mesh connectivity. This keeps separate coat panels,
  // legs and arms coherent even when they are close together in the rest pose.
  if (options.triangles) {
    const adj = Array.from({ length: N }, () => []);
    for (const [tris, map] of options.triangles) {
      for (let t = 0; t < tris.length; t += 3) {
        const a = map[tris[t]], b = map[tris[t + 1]], c = map[tris[t + 2]];
        adj[a].push(b, c); adj[b].push(a, c); adj[c].push(a, b);
      }
    }

    // Lower connected components: separate hanging coat panels from the legs.
    {
      const seen = new Uint8Array(N);
      for (let start = 0; start < N; start++) {
        if (seen[start] || points[start][1] >= .88) continue;
        const q = [start]; seen[start] = 1;
        let minY = Infinity, maxY = -Infinity;
        for (let k = 0; k < q.length; k++) {
          const u = q[k], y = points[u][1];
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
          for (const v of adj[u]) if (!seen[v] && points[v][1] < .88) { seen[v] = 1; q.push(v); }
        }
        if (q.length < 8) continue;
        const counts = new Map();
        for (const u of q) counts.set(regions[u], (counts.get(regions[u]) || 0) + 1);
        const armCount = (counts.get(REGION.ARM_L) || 0) + (counts.get(REGION.ARM_R) || 0);

        if (minY < .06) {
          // Component reaches the ground: recover baggy trouser vertices that are
          // connected to the feet, while leaving distant outer coat surfaces alone.
          const legDist = new Float32Array(N).fill(Infinity);
          const heap = new MinHeap();
          for (const u of q) if (points[u][1] < .18) { legDist[u] = 0; heap.push(u, 0); }
          while (heap.size) {
            const [u, d] = heap.pop();
            if (d !== legDist[u]) continue;
            for (const v of adj[u]) {
              if (points[v][1] >= .88 || hints[v] === "jacket") continue;
              const sd = points[v][0] >= 0 ? sides[0] : sides[1];
              const dl = legDistance(points[v], sd.s);
              const limit = points[v][1] < .45 ? .125 : .15;
              if (dl > limit) continue;
              const nd = d + dist(points[u], points[v]);
              if (nd < legDist[v]) { legDist[v] = nd; heap.push(v, nd); }
            }
          }
          for (const u of q) {
            if (regions[u] === REGION.COAT && Number.isFinite(legDist[u]) && !hints[u]) {
              const sd = points[u][0] >= 0 ? sides[0] : sides[1];
              // Only recover vertices near the traced leg; preserve clearly outer coat.
              if (legDistance(points[u], sd.s) < (points[u][1] < .45 ? .115 : .13)) regions[u] = sd.leg;
            }
          }
        } else if (minY >= .15 && armCount < q.length * .5 && coatMode !== "none") {
          // Hanging hands are short components near the wrists; coat panels are longer.
          if (maxY - minY > .20) {
            for (const u of q) {
              if (!hints[u] && regions[u] !== REGION.ARM_L && regions[u] !== REGION.ARM_R) regions[u] = REGION.COAT;
            }
          }
        }
      }
    }

    // Use contrasting base-color textures to separate fused coat panels from
    // trousers and shorts. Uniform or similarly colored meshes keep geometric labels.
    if (options.colors && coatMode !== "none" && coatMode !== "short") {
      const colors = options.colors.map((c, i) => {
        if (!c) return null;
        const sum = [...c];
        let n = 1;
        for (const v of adj[i]) if (options.colors[v]) {
          for (let k = 0; k < 3; k++) sum[k] += options.colors[v][k];
          n++;
        }
        return sum.map(v => v / n);
      });
      const legSeeds = [], coatSeeds = [];
      for (let i = 0; i < N; i++) {
        if (!colors[i]) continue;
        const p = points[i], sd = p[0] >= 0 ? sides[0] : sides[1];
        const dl = legDistance(p, sd.s);
        if (p[1] > .18 && p[1] < .38 && regions[i] === sd.leg && dl < .075) legSeeds.push(colors[i]);
        if (p[1] > .25 && p[1] < .82 && regions[i] === REGION.COAT && dl > .125) coatSeeds.push(colors[i]);
      }
      if (legSeeds.length >= 20 && coatSeeds.length >= 20) {
        const lc = centroid(legSeeds), cc = centroid(coatSeeds);
        // Exposed hands provide a character-specific skin color reference.
        const handColors = [];
        for (let i = 0; i < N; i++) {
          const sd = points[i][0] >= 0 ? sides[0] : sides[1];
          if (regions[i] === sd.arm && colors[i] && dist(points[i], J[sd.side + "HandEnd"]) < .10) handColors.push(colors[i]);
        }
        const skinColor = handColors.length >= 10 ? centroid(handColors) : null;
        const separation = dist(lc, cc);
        if (separation >= 65) {
          for (let i = 0; i < N; i++) {
            const p = points[i], y = p[1], c = colors[i];
            if (!c || hints[i] || y < .18 || y > 1.08) continue;
            const sd = p[0] >= 0 ? sides[0] : sides[1];
            if (![REGION.COAT, REGION.TORSO, sd.leg].includes(regions[i])) continue;
            const a = dist(c, lc), b = dist(c, cc);
            const dl = legDistance(p, sd.s);
            if (a + separation * .25 < b) {
              // Preserve distant coat details even if their color resembles the legs.
              if (dl < .16 || (y > .80 && Math.abs(p[0]) < .20)) {
                regions[i] = y < .91 ? sd.leg : REGION.TORSO;
              }
            } else if (b + separation * .25 < a) {
              // Warm skin tones on exposed legs should remain part of the body.
              const skinTone = skinColor && dist(skinColor, cc) > 25 && dist(c, skinColor) < dist(c, cc);
              const innerLeg = regions[i] === sd.leg && dl < .055 && y < .80;
              if (!skinTone && !innerLeg) regions[i] = REGION.COAT;
            }
          }
        }
      }
    }

    // Majority smoothing removes isolated speckles without crossing semantic boundaries.
    for (let iter = 0; iter < 3; iter++) {
      const next = regions.slice();
      for (let i = 0; i < N; i++) {
        if (hints[i] || adj[i].length < 3) continue;
        const counts = new Uint16Array(9);
        for (const v of adj[i]) counts[regions[v]]++;
        let best = regions[i];
        for (let r = 0; r < 9; r++) if (counts[r] > counts[best]) best = r;
        if (best !== regions[i] && counts[best] > adj[i].length * .62) {
          // Do not spread skates upward or change the head.
          if (regions[i] === REGION.HEAD || best === REGION.HEAD) continue;
          if ((best === REGION.SKATE_L || best === REGION.SKATE_R) && points[i][1] > .18) continue;
          next[i] = best;
        }
      }
      regions.set(next);
    }
  }

  // Coat bones follow the four fitted garment panels.
  for (const sd of sides) for (const front of [true, false]) {
    const prefix = `coat${front ? "Front" : "Back"}${sd.s}`;
    const ps = [];
    for (const i of sample) {
      const p = points[i];
      if (regions[i] !== REGION.COAT) continue;
      if ((p[0] >= 0 ? "L" : "R") !== sd.s) continue;
      if ((p[2] <= tzCached(p[1]) ? true : false) !== front) continue;
      ps.push(p);
    }
    const topY = 1.04;
    const bottomY = ps.length > 8 ? clamp(percentile(ps.map(p => p[1]), .03), .16, .91) : .88;
    const midY = (topY + bottomY) / 2;
    const top = centroid(ps.filter(p => p[1] > topY - .12), [sd.sign * .12, topY, front ? -.10 : .10]);
    const mid = centroid(ps.filter(p => Math.abs(p[1] - midY) < .10), [sd.sign * .15, midY, front ? -.12 : .12]);
    J[prefix + "01"] = [top[0], topY, top[2]];
    J[prefix + "02"] = [mid[0], midY, mid[2]];
  }

  return { J, regions, sides, fingers, hands, arms, legs };
}

export function rigAlphaGlbBuffer(inputBuffer, options = {}) {
  const contract = options.contract || loadContract();
  const spec = options.spec || loadSpec();
  const id = String(options.character || "").toLowerCase();
  if (!/^[a-z][a-z0-9_-]*$/.test(id)) throw new Error("Invalid character id: " + id);
  assertUnlocked(id, [], options.allowOverwriteLocked === true);
  const charDef = spec.characters.find(c => c.id === id);
  const height = options.heightM ?? charDef?.proportions?.heightM;
  if (!(height > 0 && Number.isFinite(height))) throw new Error(`No height for character '${id}'. Pass --height <meters>.`);
  const templateName = options.template || contract.defaultTemplate || "chrom";
  const template = contract.references[templateName];
  if (!template) throw new Error("Unknown reference template: " + templateName);

  const { json: src, bin } = parseGlbFull(inputBuffer);
  const unsupported = (src.extensionsRequired || []).filter(e => /draco|meshopt/i.test(e));
  if (unsupported.length) throw new Error("Compressed input GLB is unsupported: " + unsupported.join(", ") + ". Export an uncompressed GLB.");
  const { primitives } = extractPrimitives(src, bin);
  const primHints = sourceHints(src);
  const facing = options.facing || "auto-source";
  let resolved = facing;
  if (facing === "auto-source") {
    const meta = src.extras?.cyberskate;
    resolved = meta?.forward === "-Z" ? "-z" : "+z";
    if (!meta && (src.nodes || []).some(n => n.name === "MeshyNormalizedRoot" && String(n.extras?.forward || "").toUpperCase() === "-Z")) resolved = "-z";
  }
  const normInfo = normalize(primitives, height, resolved);
  const unit = height / 1.75;

  // Weld coincident positions so UV seams receive identical weights.
  const weldMap = new Map();
  const points = [];
  const hints = [];
  const maps = [];
  for (let pi = 0; pi < primitives.length; pi++) {
    const p = primitives[pi];
    const map = new Uint32Array(p.vCount);
    for (let i = 0; i < p.vCount; i++) {
      const x = p.positions[i * 3] / unit, y = p.positions[i * 3 + 1] / unit, z = p.positions[i * 3 + 2] / unit;
      if (![x, y, z].every(Number.isFinite)) throw new Error("Input contains non-finite vertex positions");
      const hint = primHints[pi] || null;
      const key = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)},${hint || ""}`;
      let w = weldMap.get(key);
      if (w === undefined) { w = points.length; weldMap.set(key, w); points.push([x, y, z]); hints.push(hint); }
      map[i] = w;
    }
    maps.push(map);
  }
  weldMap.clear();

  const colors = options.textureSegmentation !== false && points.length <= 200000
    ? textureColors(src, bin, primitives, maps, points.length) : null;
  const fitted = fitAndSegment(points, hints, { ...options, colors, triangles: primitives.map((p, i) => [p.indices, maps[i]]) });
  const { J, regions, sides, fingers, hands } = fitted;
  if (options.joints) {
    for (const [name, value] of Object.entries(options.joints)) {
      if (!(name in J)) throw new Error("Unknown joint override: " + name);
      if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) throw new Error("Invalid joint override: " + name);
      J[name] = value.map(v => v / unit);
    }
  }

  const bones = template.bones;
  const bi = new Map(bones.map((b, i) => [b.name, i]));
  const weightsFor = (i, region = regions[i]) => {
    const p = points[i], y = p[1];
    const out = new Map();
    const put = (name, w) => { if (w > 1e-7) out.set(name, (out.get(name) || 0) + w); };
    const blend = (a, b, t) => { put(a, 1 - clamp(t)); put(b, clamp(t)); };
    const chain = names => {
      // Interpolate along a vertical chain using joint heights.
      if (y <= J[names[0]][1]) { put(names[0], 1); return; }
      for (let k = 1; k < names.length; k++) {
        const a = names[k - 1], b = names[k];
        if (y <= J[b][1]) { blend(a, b, smooth(J[a][1], J[b][1], y)); return; }
      }
      put(names[names.length - 1], 1);
    };

    if (region === REGION.HEAD) {
      if (y < 1.51) blend("Neck", "Head", smooth(1.44, 1.51, y));
      else put("Head", 1);
    } else if (region === REGION.TORSO) {
      chain(["Hips", "Spine", "Spine1", "Spine2"]);
    } else if (region === REGION.COAT) {
      const s = p[0] >= 0 ? "L" : "R";
      const centerZ = J.Hips[2];
      const front = p[2] <= centerZ;
      const prefix = `coat${front ? "Front" : "Back"}${s}`;
      const a = prefix + "01", b = prefix + "02";
      const lower = smooth(J[a][1], J[b][1] - .08, y);
      const anchor = smooth(.98, 1.08, y) * .65;
      put(a, (1 - lower) * (1 - anchor));
      put(b, lower * (1 - anchor));
      put("Hips", anchor);
    } else {
      const sd = sides.find(s => [s.arm, s.leg, s.skate].includes(region));
      const side = sd.side, s = sd.s;
      if (region === sd.skate) {
        const f = J[side + "Foot"], t = J[side + "ToeBase"], e = J[side + "Toe_End"];
        const d = norm(sub(e, f));
        const v = dot(sub(p, f), d), tv = dot(sub(t, f), d);
        if (v < tv - .025) put(side + "Foot", 1);
        else if (v < tv + .025) blend(side + "Foot", side + "ToeBase", smooth(tv - .025, tv + .025, v));
        else blend(side + "ToeBase", side + "Toe_End", .35 * smooth(tv + .025, Math.max(tv + .03, len(sub(e, f))), v));
      } else if (region === sd.leg) {
        const knee = J[side + "Leg"][1], ankle = J[side + "Foot"][1];
        if (y > .84) blend(side + "UpLeg", "Hips", smooth(.84, .93, y));
        else if (y > knee + .055) put(side + "UpLeg", 1);
        else if (y > knee - .055) blend(side + "Leg", side + "UpLeg", smooth(knee - .055, knee + .055, y));
        else if (y > ankle + .05) put(side + "Leg", 1);
        else blend(side + "Foot", side + "Leg", smooth(ankle - .01, ankle + .05, y));
      } else if (region === sd.arm) {
        const A = J[side + "Arm"], E = J[side + "ForeArm"], W = J[side + "Hand"];
        const h = hands[s];
        const rel = sub(p, W), ht = dot(rel, h.dir);
        if (ht >= 0 && dist(p, W) < h.handLen + .08) {
          // Select exactly one digit for each distal hand vertex.
          const lateral = dot(rel, h.lateral) / h.width;
          const scaleH = h.handLen / .16;
          let digit = null;
          if (lateral > .85 && ht > .015 * scaleH && ht < .105 * scaleH) digit = "Thumb";
          else if (ht >= .060 * scaleH) {
            digit = lateral > .5 ? "Index" : lateral > 0 ? "Middle" : lateral > -.5 ? "Ring" : "Pinky";
          }
          if (digit) {
            const f = fingers[digit + s];
            const t = dot(sub(p, f.base), f.dir) / f.length;
            const start = smooth(-.12, .18, t);
            let local;
            if (t < 1 / 3) local = [[f.chain[0], 1]];
            else if (t < .45) { const q = smooth(1 / 3, .45, t); local = [[f.chain[0], 1 - q], [f.chain[1], q]]; }
            else if (t < 2 / 3) local = [[f.chain[1], 1]];
            else if (t < .78) { const q = smooth(2 / 3, .78, t); local = [[f.chain[1], 1 - q], [f.chain[2], q]]; }
            else local = [[f.chain[2], 1]];
            put(side + "Hand", 1 - start);
            for (const [n, w] of local) put(n, start * w);
          } else {
            blend(side + "ForeArm", side + "Hand", .5 + .5 * smooth(0, .025, ht));
          }
        } else {
          const upper = seg(p, A, E), fore = seg(p, E, W);
          const upperLen = dist(A, E), foreLen = dist(E, W);
          const along = upper.d <= fore.d ? upper.t * upperLen : upperLen + fore.t * foreLen;
          if (along < .045) {
            blend(side + "Shoulder", side + "Arm", .35 + .65 * smooth(0, .045, along));
          } else if (Math.abs(along - upperLen) < .045) {
            blend(side + "Arm", side + "ForeArm", smooth(upperLen - .045, upperLen + .045, along));
          } else if (along < upperLen) put(side + "Arm", 1);
          else if (along > upperLen + foreLen - .025) {
            blend(side + "ForeArm", side + "Hand", .5 * smooth(upperLen + foreLen - .025, upperLen + foreLen, along));
          } else put(side + "ForeArm", 1);
        }
      }
    }
    const entries = [...out.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = entries.reduce((a, e) => a + e[1], 0);
    if (!(sum > 0)) throw new Error("Unweighted vertex " + i);
    return entries.map(([n, w]) => [bi.get(n), w / sum]);
  };

  // Build skeleton with the reference template's world rest orientations.
  const world = new Map();
  const writer = new GlbWriter();
  writer.json.asset.generator = "CyberSkate Meshy auto-rigger 4a8c29d contract v3";
  copyMaterialsAndTextures(writer, src, bin);
  const nodes = writer.json.nodes;
  const root = nodes.push({ name: `${id}_rigged`, translation: [0, 0, 0], children: [] }) - 1;
  const armature = nodes.push({ name: "Armature", translation: [0, 0, 0], children: [] }) - 1;
  nodes[root].children.push(armature);
  const nodeIndex = new Map([["Armature", armature]]);

  const fingerOrientation = (name) => {
    const m = /^finger(Thumb|Index|Middle|Ring|Pinky)([LR])0[123]$/.exec(name);
    if (!m) return null;
    const f = fingers[m[1] + m[2]], h = hands[m[2]];
    // Local -Y follows the finger. Negative local X curls toward the palm.
    const Y = mul(f.dir, -1);
    let palm = sub(h.palm, mul(f.dir, dot(h.palm, f.dir)));
    palm = norm(palm);
    // Rotation derivative: d(v)/d(theta) = X cross v.
    // For negative theta, -X cross f.dir = palm => X cross f.dir = -palm.
    // X = f.dir cross palm gives X cross f.dir = (f.dir x palm) x f.dir = palm.
    // Therefore use X = palm x f.dir.
    const X = norm(cross(palm, f.dir));
    const Z = norm(cross(X, Y));
    const mat = new THREE.Matrix4().makeBasis(new THREE.Vector3(...X), new THREE.Vector3(...Y), new THREE.Vector3(...Z));
    return new THREE.Quaternion().setFromRotationMatrix(mat);
  };

  for (const b of bones) {
    if (!J[b.name]) throw new Error("Missing fitted joint " + b.name);
    const q = new THREE.Quaternion(...b.worldRotation).normalize();
    if (options.fingerAxes !== "reference" && b.name.startsWith("finger")) q.copy(fingerOrientation(b.name));
    const pos = new THREE.Vector3(...mul(J[b.name], unit));
    const matrix = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1));
    const parentMatrix = b.parent === "Armature" ? new THREE.Matrix4() : world.get(b.parent);
    const local = parentMatrix.clone().invert().multiply(matrix);
    const t = new THREE.Vector3(), r = new THREE.Quaternion(), s = new THREE.Vector3();
    local.decompose(t, r, s);
    r.normalize();
    const idx = nodes.push({ name: b.name, translation: t.toArray(), rotation: r.toArray() }) - 1;
    nodeIndex.set(b.name, idx);
    (nodes[nodeIndex.get(b.parent)].children ??= []).push(idx);
    world.set(b.name, matrix);
  }

  // Additive attachment nodes are not skin joints; the 65-bone skin remains unchanged.
  const sockets = contract.wardrobe?.sockets || [];
  for (const s of sockets) {
    const parent = world.get(s.parent);
    if (!parent) throw new Error("Unknown socket parent " + s.parent);
    let localPos;
    if (s.boneLocalOffset) localPos = new THREE.Vector3(...s.boneLocalOffset);
    else {
      const anchorName = s.anchor || s.parent;
      const anchor = new THREE.Vector3(...mul(J[anchorName], unit));
      const off = new THREE.Vector3(...(s.offsetM || [0, 0, 0])).multiplyScalar(unit);
      localPos = anchor.add(off).applyMatrix4(parent.clone().invert());
    }
    // Socket rest axes align with character space: +Y up, -Z forward.
    const parentQ = new THREE.Quaternion();
    parent.decompose(new THREE.Vector3(), parentQ, new THREE.Vector3());
    const q = s.boneLocalOffset ? new THREE.Quaternion() : parentQ.invert();
    const idx = nodes.push({
      name: s.name, translation: localPos.toArray(), rotation: q.toArray(),
      extras: { cyberskateSocket: true, slot: s.slot, kind: s.kind },
    }) - 1;
    (nodes[nodeIndex.get(s.parent)].children ??= []).push(idx);
  }

  // Split triangles into body, jacket and skate primitives, preserving every triangle.
  const groups = new Map();
  const roleOf = r => r === REGION.COAT ? 1 : (r === REGION.SKATE_L || r === REGION.SKATE_R) ? 2 : 0;
  const weightCache = new Map();
  const getWeights = (w, r) => {
    const key = w * 9 + r;
    if (!weightCache.has(key)) weightCache.set(key, weightsFor(w, r));
    return weightCache.get(key);
  };
  let separatedTriangles = 0;
  let inputTriangles = 0;

  for (let pi = 0; pi < primitives.length; pi++) {
    const p = primitives[pi];
    for (let t = 0; t < p.indices.length; t += 3) {
      inputTriangles++;
      const tri = [p.indices[t], p.indices[t + 1], p.indices[t + 2]];
      const rs = tri.map(v => regions[maps[pi][v]]);
      let majority = rs[0];
      if (rs[1] === rs[2]) majority = rs[1];
      else if (rs[0] === rs[2]) majority = rs[0];
      else if (rs[0] === rs[1]) majority = rs[1];
      else {
        // Three different regions: prefer the non-coat body region deterministically.
        majority = rs.find(r => r !== REGION.COAT) ?? rs[0];
      }
      let role = roleOf(majority);
      // Ankle transition triangles stay in the body primitive, preserving the
      // connected ankle while keeping the replaceable skate primitive foot-only.
      if (role == 2 && ((majority == REGION.SKATE_L && rs.includes(REGION.LEG_L)) ||
                        (majority == REGION.SKATE_R && rs.includes(REGION.LEG_R)))) role = 0;
      const key = role + ":" + (p.material ?? -1);
      if (!groups.has(key)) groups.set(key, { role, material: p.material, vertices: [], lookup: new Map(), indices: [] });
      const g = groups.get(key);

      // Keep each triangle within compatible regions. Incompatible boundary corners
      // are duplicated and weighted to the triangle's region, preventing stretched webs.
      const assigned = rs.map(r => {
        if (r === majority) return r;
        const pair = new Set([r, majority]);
        const shoulderJoin =
          (pair.has(REGION.TORSO) && (pair.has(REGION.ARM_L) || pair.has(REGION.ARM_R))) &&
          tri.every(v => points[maps[pi][v]][1] > 1.25);
        const torsoHead = pair.has(REGION.TORSO) && pair.has(REGION.HEAD);
        const legSkate =
          (pair.has(REGION.LEG_L) && pair.has(REGION.SKATE_L)) ||
          (pair.has(REGION.LEG_R) && pair.has(REGION.SKATE_R));
        const torsoLeg = pair.has(REGION.TORSO) && (pair.has(REGION.LEG_L) || pair.has(REGION.LEG_R));
        if (shoulderJoin || torsoHead || legSkate || torsoLeg) return r;
        return majority;
      });
      if (assigned.some((r, k) => r !== rs[k])) separatedTriangles++;

      for (let k = 0; k < 3; k++) {
        const v = tri[k], r = assigned[k];
        const key2 = pi + ":" + v + ":" + r;
        let out = g.lookup.get(key2);
        if (out === undefined) {
          out = g.vertices.length;
          g.lookup.set(key2, out);
          g.vertices.push([pi, v, r]);
        }
        g.indices.push(out);
      }
    }
  }

  const ordered = [...groups.values()].sort((a, b) => a.role - b.role || (a.material ?? -1) - (b.material ?? -1));
  const outPrims = [];
  let outputVertices = 0;
  for (const g of ordered) {
    const n = g.vertices.length;
    outputVertices += n;
    const attrs = {};
    const definitions = [
      ["POSITION", "positions", 3], ["NORMAL", "normals", 3], ["TANGENT", "tangents", 4],
      ["TEXCOORD_0", "uv0", 2], ["TEXCOORD_1", "uv1", 2], ["COLOR_0", "color0", 4],
    ];
    for (const [semantic, field, size0] of definitions) {
      const present = g.vertices.some(([pi]) => primitives[pi][field]);
      if (!present) continue;
      const size = size0;
      const arr = new Float32Array(n * size);
      g.vertices.forEach(([pi, v], k) => {
        const p = primitives[pi], data = p[field];
        if (data) {
          const srcSize = field === "color0" && p.color0Type === "VEC3" ? 3 : size;
          for (let c = 0; c < size; c++) arr[k * size + c] = c < srcSize ? data[v * srcSize + c] : 1;
        } else if (field === "color0") arr.fill(1, k * size, k * size + size);
        else if (field === "tangents") arr.set([1, 0, 0, 1], k * size);
      });
      attrs[semantic] = writer.addAccessor(arr, 5126, size === 2 ? "VEC2" : size === 3 ? "VEC3" : "VEC4", n, 34962, semantic === "POSITION");
    }
    const joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
    g.vertices.forEach(([pi, v, r], k) => {
      const ws = getWeights(maps[pi][v], r);
      ws.forEach(([j, w], c) => { joints[k * 4 + c] = j; weights[k * 4 + c] = w; });
    });
    attrs.JOINTS_0 = writer.addAccessor(joints, 5123, "VEC4", n, 34962);
    attrs.WEIGHTS_0 = writer.addAccessor(weights, 5126, "VEC4", n, 34962);
    const idx = n <= 65535 ? Uint16Array.from(g.indices) : Uint32Array.from(g.indices);
    const pr = {
      attributes: attrs,
      indices: writer.addAccessor(idx, n <= 65535 ? 5123 : 5125, "SCALAR", idx.length, 34963),
      mode: 4,
      extras: { cyberskateRole: ["body", "jacket", "skates"][g.role] },
    };
    if (g.material !== undefined) pr.material = g.material;
    outPrims.push(pr);
  }

  writer.json.meshes.push({ name: `${id}_mesh`, primitives: outPrims });
  const ibm = new Float32Array(bones.length * 16);
  bones.forEach((b, i) => world.get(b.name).clone().invert().toArray(ibm, i * 16));
  (writer.json.skins ??= []).push({
    name: `${id}_skin`, skeleton: nodeIndex.get("Hips"),
    joints: bones.map(b => nodeIndex.get(b.name)),
    inverseBindMatrices: writer.addAccessor(ibm, 5126, "MAT4", bones.length),
  });
  const meshNode = nodes.push({ name: `${id}_mesh`, mesh: 0, skin: 0, translation: [0, 0, 0] }) - 1;
  nodes[root].children.push(meshNode);
  writer.json.scenes = [{ name: "AuxScene", nodes: [root] }];
  writer.json.scene = 0;

  const regionCounts = {};
  for (const r of regions) regionCounts[REGION_NAMES[r]] = (regionCounts[REGION_NAMES[r]] || 0) + 1;
  const splitTriangles = [0, 1, 2].map(role => ordered.filter(g => g.role === role).reduce((a, g) => a + g.indices.length / 3, 0));
  writer.json.extras = {
    cyberskate: {
      character: id, sourcePipeline: "meshy-auto-rig", contractVersion: contract.version,
      baselineCommit: "4a8c29d", template: templateName, forward: "-Z", up: "+Y", units: "m",
      heightM: height, boneCount: bones.length, socketCount: sockets.length,
      triangles: inputTriangles, splitTriangles: { body: splitTriangles[0], jacket: splitTriangles[1], skates: splitTriangles[2] },
      wheels: "runtime", wardrobeSlots: Object.keys(contract.wardrobe?.slots || {}),
    },
  };
  return {
    glb: writer.toGlb(),
    summary: {
      character: id, mode: "4a8c29d_region_autorig", template: templateName,
      boneCount: bones.length, socketCount: sockets.length, vertexCount: outputVertices,
      inputTriangles, outputTriangles: splitTriangles.reduce((a, b) => a + b, 0),
      splitTriangles: { body: splitTriangles[0], jacket: splitTriangles[1], skates: splitTriangles[2] },
      separatedBoundaryTriangles: separatedTriangles, regionCounts,
      materialCount: writer.json.materials?.length || 0, imageCount: writer.json.images?.length || 0,
      normInfo,
    },
  };
}

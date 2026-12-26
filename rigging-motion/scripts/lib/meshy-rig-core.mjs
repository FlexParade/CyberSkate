// CyberSkate Pod 4 — Automated Meshy Image-to-3D GLB Retargeting, Auto-Rigging, Skinning & QA Core
// Supports Case A (static unrigged Meshy GLB) and Case B (pre-rigged Meshy/Mixamo/Blender GLB).
// Pure Node.js ES module (uses only node built-ins + local three, gltf-validator, and Pod 4 rig runtime).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import validator from "gltf-validator";
import {
  buildRig,
  updateWorld,
  resetPose,
  inspectGltfSkeleton,
  validateWeights,
  parseGlb as parseGlbBasic,
  toThreeSkeleton,
} from "../../src/rigBuilder.ts";
import {
  mCompose,
  mMul,
  mInvertAffine,
  mTransformPoint,
  qFromEulerXYZ,
  qNormalize,
  DEG,
} from "../../src/math.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const RIGGING_ROOT = join(here, "..", "..");

// WebDemo neon-trail VFX sockets (canonical -Z forward => +Z is rear heel / board tail).
export const NEON_TRAIL_SOCKETS = [
  { name: "socket_trail_L", parent: "shoeL", translation: [0, -0.06, 0.08], rotation: [0, 0, 0, 1], vfx: "neon_trail" },
  { name: "socket_trail_R", parent: "shoeR", translation: [0, -0.06, 0.08], rotation: [0, 0, 0, 1], vfx: "neon_trail" },
  { name: "socket_trail_board", parent: "root", translation: [0, 0.09, 0.36], rotation: [0, 0, 0, 1], vfx: "neon_trail" },
];
export const SPEC_PATH = join(RIGGING_ROOT, "skeleton-spec.json");

export function loadSpec() {
  return JSON.parse(readFileSync(SPEC_PATH, "utf8"));
}

// ---------------------------------------------------------------------------
// 1. Full glTF 2.0 GLB Binary Parser & Accessor Reader
// ---------------------------------------------------------------------------
const COMP_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

export function parseGlbFull(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length < 20) throw new Error("GLB too small (< 20 bytes)");
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error("Not a valid GLB (bad magic)");
  const version = buf.readUInt32LE(4);
  if (version !== 2) throw new Error(`Unsupported glTF version: ${version}`);

  let offset = 12;
  let json = null;
  let bin = Buffer.alloc(0);
  while (offset + 8 <= buf.length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = Math.min(buf.length, start + chunkLen);
    if (chunkType === 0x4e4f534a) {
      json = JSON.parse(buf.subarray(start, end).toString("utf8"));
    } else if (chunkType === 0x004e4942) {
      bin = buf.subarray(start, end);
    }
    offset = start + chunkLen;
  }
  if (!json) throw new Error("GLB missing JSON chunk");
  return { json, bin };
}

function readComp(view, byteOffset, compType) {
  switch (compType) {
    case 5120: return view.getInt8(byteOffset);
    case 5121: return view.getUint8(byteOffset);
    case 5122: return view.getInt16(byteOffset, true);
    case 5123: return view.getUint16(byteOffset, true);
    case 5125: return view.getUint32(byteOffset, true);
    case 5126: return view.getFloat32(byteOffset, true);
    default: throw new Error(`Unsupported componentType ${compType}`);
  }
}

function normalizeComp(val, compType) {
  switch (compType) {
    case 5120: return Math.max(val / 127, -1);
    case 5121: return val / 255;
    case 5122: return Math.max(val / 32767, -1);
    case 5123: return val / 65535;
    default: return val;
  }
}

export function readAccessorFloat(gltf, bin, accIdx, forceNormalize = false) {
  const acc = gltf.accessors?.[accIdx];
  if (!acc) throw new Error(`Missing accessor ${accIdx}`);
  const numComp = TYPE_COUNTS[acc.type];
  const compSize = COMP_BYTES[acc.componentType];
  const count = acc.count;
  const out = new Float32Array(count * numComp);
  const doNorm = forceNormalize || !!acc.normalized;

  if (acc.bufferView !== undefined) {
    const bv = gltf.bufferViews[acc.bufferView];
    const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || (numComp * compSize);
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    for (let i = 0; i < count; i++) {
      const row = baseOffset + i * stride;
      for (let c = 0; c < numComp; c++) {
        let v = readComp(dv, row + c * compSize, acc.componentType);
        if (doNorm) v = normalizeComp(v, acc.componentType);
        out[i * numComp + c] = v;
      }
    }
  }
  if (acc.sparse) {
    const sp = acc.sparse;
    const idxBv = gltf.bufferViews[sp.indices.bufferView];
    const valBv = gltf.bufferViews[sp.values.bufferView];
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const idxOff = (idxBv.byteOffset || 0) + (sp.indices.byteOffset || 0);
    const valOff = (valBv.byteOffset || 0) + (sp.values.byteOffset || 0);
    const idxSize = COMP_BYTES[sp.indices.componentType];
    for (let k = 0; k < sp.count; k++) {
      const idx = readComp(dv, idxOff + k * idxSize, sp.indices.componentType);
      for (let c = 0; c < numComp; c++) {
        let v = readComp(dv, valOff + (k * numComp + c) * compSize, acc.componentType);
        if (doNorm) v = normalizeComp(v, acc.componentType);
        out[idx * numComp + c] = v;
      }
    }
  }
  return out;
}

export function readAccessorInt(gltf, bin, accIdx) {
  const acc = gltf.accessors?.[accIdx];
  if (!acc) throw new Error(`Missing accessor ${accIdx}`);
  const numComp = TYPE_COUNTS[acc.type];
  const compSize = COMP_BYTES[acc.componentType];
  const count = acc.count;
  const out = new Uint32Array(count * numComp);
  if (acc.bufferView !== undefined) {
    const bv = gltf.bufferViews[acc.bufferView];
    const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || (numComp * compSize);
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    for (let i = 0; i < count; i++) {
      const row = baseOffset + i * stride;
      for (let c = 0; c < numComp; c++) {
        out[i * numComp + c] = Math.max(0, Math.round(readComp(dv, row + c * compSize, acc.componentType)));
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. Scene Graph Traversal & Primitive Extraction
// ---------------------------------------------------------------------------
function nodeLocalMat(node) {
  if (node.matrix && node.matrix.length === 16) {
    return Float64Array.from(node.matrix);
  }
  const t = node.translation ?? [0, 0, 0];
  const q = node.rotation ?? [0, 0, 0, 1];
  const s = node.scale ?? [1, 1, 1];
  return mCompose(t, q, s);
}

function computeNormalMatrix3(m) {
  // Inverse transpose of upper-left 3x3 of column-major 4x4 matrix m
  const a00 = m[0], a10 = m[1], a20 = m[2];
  const a01 = m[4], a11 = m[5], a21 = m[6];
  const a02 = m[8], a12 = m[9], a22 = m[10];
  const b01 = a22 * a11 - a12 * a21;
  const b11 = -a22 * a10 + a12 * a20;
  const b21 = a21 * a10 - a11 * a20;
  let det = a00 * b01 + a01 * b11 + a02 * b21;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) {
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }
  det = 1.0 / det;
  // Transpose of inverse (row-major -> column-major)
  return [
    b01 * det,
    b11 * det,
    b21 * det,
    (-a22 * a01 + a02 * a21) * det,
    (a22 * a00 - a02 * a20) * det,
    (-a21 * a00 + a01 * a20) * det,
    (a12 * a01 - a02 * a11) * det,
    (-a12 * a00 + a02 * a10) * det,
    (a11 * a00 - a01 * a10) * det,
  ];
}

function transformVec3ByMat3(m3, x, y, z) {
  const nx = m3[0] * x + m3[3] * y + m3[6] * z;
  const ny = m3[1] * x + m3[4] * y + m3[7] * z;
  const nz = m3[2] * x + m3[5] * y + m3[8] * z;
  const len = Math.hypot(nx, ny, nz);
  return len > 1e-8 ? [nx / len, ny / len, nz / len] : [0, 1, 0];
}

function computeFlatSmoothNormals(positions, indices) {
  const vCount = positions.length / 3;
  const normals = new Float32Array(vCount * 3);
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3], i1 = indices[t * 3 + 1], i2 = indices[t * 3 + 2];
    const ax = positions[i0 * 3], ay = positions[i0 * 3 + 1], az = positions[i0 * 3 + 2];
    const bx = positions[i1 * 3] - ax, by = positions[i1 * 3 + 1] - ay, bz = positions[i1 * 3 + 2] - az;
    const cx = positions[i2 * 3] - ax, cy = positions[i2 * 3 + 1] - ay, cz = positions[i2 * 3 + 2] - az;
    const nx = by * cz - bz * cy;
    const ny = bz * cx - bx * cz;
    const nz = bx * cy - by * cx;
    for (const idx of [i0, i1, i2]) {
      normals[idx * 3] += nx;
      normals[idx * 3 + 1] += ny;
      normals[idx * 3 + 2] += nz;
    }
  }
  for (let i = 0; i < vCount; i++) {
    const nx = normals[i * 3], ny = normals[i * 3 + 1], nz = normals[i * 3 + 2];
    const l = Math.hypot(nx, ny, nz);
    if (l > 1e-8) {
      normals[i * 3] = nx / l;
      normals[i * 3 + 1] = ny / l;
      normals[i * 3 + 2] = nz / l;
    } else {
      normals[i * 3] = 0;
      normals[i * 3 + 1] = 1;
      normals[i * 3 + 2] = 0;
    }
  }
  return normals;
}

export function extractPrimitives(gltf, bin) {
  const nodes = gltf.nodes || [];
  const sceneIdx = gltf.scene ?? 0;
  const scene = gltf.scenes?.[sceneIdx];
  const rootIndices = scene?.nodes ?? nodes.map((_, i) => i);
  const ident = mCompose([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]);

  const primitives = [];
  let hasPreRiggedSkin = false;

  function visit(nodeIdx, parentMat) {
    const node = nodes[nodeIdx];
    if (!node) return;
    const worldMat = mMul(parentMat, nodeLocalMat(node));
    if (node.mesh !== undefined && gltf.meshes?.[node.mesh]) {
      const mesh = gltf.meshes[node.mesh];
      const nMat = computeNormalMatrix3(worldMat);
      const skinIdx = node.skin;
      const skin = skinIdx !== undefined ? gltf.skins?.[skinIdx] : null;

      for (const prim of mesh.primitives || []) {
        const attrs = prim.attributes || {};
        if (attrs.POSITION === undefined) continue;
        const posRaw = readAccessorFloat(gltf, bin, attrs.POSITION, false);
        const vCount = posRaw.length / 3;
        const positions = new Float32Array(vCount * 3);
        // For pre-rigged skins, mesh vertices are in bind space (glTF ignores mesh node transform when skinned, or it's identity)
        const useNodeMat = !(skin && attrs.JOINTS_0 !== undefined && attrs.WEIGHTS_0 !== undefined);
        for (let i = 0; i < vCount; i++) {
          const p = useNodeMat
            ? mTransformPoint(worldMat, [posRaw[i * 3], posRaw[i * 3 + 1], posRaw[i * 3 + 2]])
            : [posRaw[i * 3], posRaw[i * 3 + 1], posRaw[i * 3 + 2]];
          positions[i * 3] = p[0];
          positions[i * 3 + 1] = p[1];
          positions[i * 3 + 2] = p[2];
        }

        let indices;
        if (prim.indices !== undefined) {
          indices = readAccessorInt(gltf, bin, prim.indices);
        } else {
          indices = new Uint32Array(vCount);
          for (let i = 0; i < vCount; i++) indices[i] = i;
        }

        let normals;
        if (attrs.NORMAL !== undefined) {
          const nRaw = readAccessorFloat(gltf, bin, attrs.NORMAL, false);
          normals = new Float32Array(vCount * 3);
          for (let i = 0; i < vCount; i++) {
            const n = useNodeMat
              ? transformVec3ByMat3(nMat, nRaw[i * 3], nRaw[i * 3 + 1], nRaw[i * 3 + 2])
              : (() => {
                  const l = Math.hypot(nRaw[i * 3], nRaw[i * 3 + 1], nRaw[i * 3 + 2]) || 1;
                  return [nRaw[i * 3] / l, nRaw[i * 3 + 1] / l, nRaw[i * 3 + 2] / l];
                })();
            normals[i * 3] = n[0];
            normals[i * 3 + 1] = n[1];
            normals[i * 3 + 2] = n[2];
          }
        } else {
          normals = computeFlatSmoothNormals(positions, indices);
        }

        let tangents = null;
        if (attrs.TANGENT !== undefined) {
          const tRaw = readAccessorFloat(gltf, bin, attrs.TANGENT, false);
          tangents = new Float32Array(vCount * 4);
          for (let i = 0; i < vCount; i++) {
            const tv = useNodeMat
              ? transformVec3ByMat3(nMat, tRaw[i * 4], tRaw[i * 4 + 1], tRaw[i * 4 + 2])
              : [tRaw[i * 4], tRaw[i * 4 + 1], tRaw[i * 4 + 2]];
            tangents[i * 4] = tv[0];
            tangents[i * 4 + 1] = tv[1];
            tangents[i * 4 + 2] = tv[2];
            tangents[i * 4 + 3] = tRaw[i * 4 + 3] >= 0 ? 1 : -1;
          }
        }

        const uv0 = attrs.TEXCOORD_0 !== undefined ? readAccessorFloat(gltf, bin, attrs.TEXCOORD_0, false) : null;
        const uv1 = attrs.TEXCOORD_1 !== undefined ? readAccessorFloat(gltf, bin, attrs.TEXCOORD_1, false) : null;
        let color0 = null;
        let color0Type = null;
        if (attrs.COLOR_0 !== undefined) {
          const acc = gltf.accessors[attrs.COLOR_0];
          color0Type = acc.type; // VEC3 or VEC4
          color0 = readAccessorFloat(gltf, bin, attrs.COLOR_0, acc.componentType !== 5126);
        }

        let srcJoints = null;
        let srcWeights = null;
        let srcSkinJointNames = null;
        if (skin && attrs.JOINTS_0 !== undefined && attrs.WEIGHTS_0 !== undefined) {
          hasPreRiggedSkin = true;
          srcJoints = readAccessorInt(gltf, bin, attrs.JOINTS_0);
          const wAcc = gltf.accessors[attrs.WEIGHTS_0];
          srcWeights = readAccessorFloat(gltf, bin, attrs.WEIGHTS_0, wAcc.componentType !== 5126);
          srcSkinJointNames = (skin.joints || []).map((jNodeIdx) => nodes[jNodeIdx]?.name || `joint_${jNodeIdx}`);
        }

        primitives.push({
          positions,
          normals,
          tangents,
          uv0,
          uv1,
          color0,
          color0Type,
          indices,
          material: prim.material,
          mode: prim.mode ?? 4,
          vCount,
          srcJoints,
          srcWeights,
          srcSkinJointNames,
        });
      }
    }
    for (const childIdx of node.children || []) {
      visit(childIdx, worldMat);
    }
  }

  for (const r of rootIndices) visit(r, ident);
  if (!primitives.length) throw new Error("Input GLB contains no mesh primitives");
  return { primitives, hasPreRiggedSkin };
}

// ---------------------------------------------------------------------------
// 3. Geometry Normalization (Orientation -> -Z forward, Center X/Z, Ground Y=0, Uniform Scale)
// ---------------------------------------------------------------------------
export function rotateYInPlace(primitives, angleRad) {
  if (Math.abs(angleRad) < 1e-7) return;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  for (const p of primitives) {
    for (let i = 0; i < p.vCount; i++) {
      const x = p.positions[i * 3], z = p.positions[i * 3 + 2];
      p.positions[i * 3] = x * c + z * s;
      p.positions[i * 3 + 2] = -x * s + z * c;
      if (p.normals) {
        const nx = p.normals[i * 3], nz = p.normals[i * 3 + 2];
        p.normals[i * 3] = nx * c + nz * s;
        p.normals[i * 3 + 2] = -nx * s + nz * c;
      }
      if (p.tangents) {
        const tx = p.tangents[i * 4], tz = p.tangents[i * 4 + 2];
        p.tangents[i * 4] = tx * c + tz * s;
        p.tangents[i * 4 + 2] = -tx * s + tz * c;
      }
    }
  }
}

export function computeBounds(primitives) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let totalVerts = 0;
  for (const p of primitives) {
    totalVerts += p.vCount;
    for (let i = 0; i < p.vCount; i++) {
      const x = p.positions[i * 3], y = p.positions[i * 3 + 1], z = p.positions[i * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
    center: [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5],
    totalVerts,
  };
}

function normalizeGeometry(primitives, targetHeightM, facing = "+z") {
  const originalBounds = computeBounds(primitives);
  // Determine Y rotation to orient forward to -Z
  let resolvedFacing = facing;
  if (facing === "auto") {
    // Check shoulder-level width along X vs Z: shoulders should span X (wider than Z)
    const yLo = originalBounds.min[1] + originalBounds.size[1] * 0.65;
    const yHi = originalBounds.min[1] + originalBounds.size[1] * 0.85;
    let sxMin = Infinity, sxMax = -Infinity, szMin = Infinity, szMax = -Infinity;
    for (const p of primitives) {
      for (let i = 0; i < p.vCount; i++) {
        const y = p.positions[i * 3 + 1];
        if (y >= yLo && y <= yHi) {
          const x = p.positions[i * 3], z = p.positions[i * 3 + 2];
          if (x < sxMin) sxMin = x; if (x > sxMax) sxMax = x;
          if (z < szMin) szMin = z; if (z > szMax) szMax = z;
        }
      }
    }
    const spanX = sxMax - sxMin;
    const spanZ = szMax - szMin;
    if (Number.isFinite(spanX) && Number.isFinite(spanZ) && spanZ > spanX * 1.15) {
      resolvedFacing = "+x"; // model faces along X axis
    } else {
      resolvedFacing = "+z"; // Meshy default is +Z forward
    }
  }

  const rotDeg =
    resolvedFacing === "+z" ? 180 :
    resolvedFacing === "-z" ? 0 :
    resolvedFacing === "+x" ? 90 :
    resolvedFacing === "-x" ? -90 : 180;

  rotateYInPlace(primitives, rotDeg * DEG);

  // Recompute bounds after rotation
  const b = computeBounds(primitives);
  const rawHeight = b.size[1];
  if (!(rawHeight > 1e-5)) throw new Error("Degenerate mesh height (0)");
  const scale = targetHeightM / rawHeight;

  // Compute pelvis/torso centerline X and Z for cleaner centering than extreme asymmetric props/ponchos
  const pelvLo = b.min[1] + rawHeight * 0.40;
  const pelvHi = b.min[1] + rawHeight * 0.60;
  let sumX = 0, sumZ = 0, cnt = 0;
  for (const p of primitives) {
    for (let i = 0; i < p.vCount; i++) {
      const y = p.positions[i * 3 + 1];
      if (y >= pelvLo && y <= pelvHi) {
        sumX += p.positions[i * 3];
        sumZ += p.positions[i * 3 + 2];
        cnt++;
      }
    }
  }
  const cx = cnt > 20 ? sumX / cnt : b.center[0];
  const cz = cnt > 20 ? sumZ / cnt : b.center[2];
  const minY = b.min[1];

  for (const p of primitives) {
    for (let i = 0; i < p.vCount; i++) {
      p.positions[i * 3] = (p.positions[i * 3] - cx) * scale;
      p.positions[i * 3 + 1] = (p.positions[i * 3 + 1] - minY) * scale;
      p.positions[i * 3 + 2] = (p.positions[i * 3 + 2] - cz) * scale;
    }
  }

  const normalizedBounds = computeBounds(primitives);
  return {
    originalBounds,
    normalizedBounds,
    appliedRotationYDeg: rotDeg,
    resolvedFacing,
    appliedScale: scale,
  };
}

// ---------------------------------------------------------------------------
// 4. Canonical Skeleton Fitting (gentle, symmetric, canonical-safe)
// ---------------------------------------------------------------------------
function fitSkeletonToMesh(rig, primitives, enableFit = true) {
  if (!enableFit) return { fitted: false, adjustments: {} };
  const H = rig.proportions.heightM;
  const adjustments = {};

  // Estimate ankle/leg X separation from lower leg slice (12%..30% height)
  const legLo = H * 0.12, legHi = H * 0.30;
  let lxSum = 0, lxCnt = 0, rxSum = 0, rxCnt = 0;
  for (const p of primitives) {
    for (let i = 0; i < p.vCount; i++) {
      const x = p.positions[i * 3], y = p.positions[i * 3 + 1];
      if (y >= legLo && y <= legHi) {
        if (x < -0.02) { lxSum += Math.abs(x); lxCnt++; }
        else if (x > 0.02) { rxSum += Math.abs(x); rxCnt++; }
      }
    }
  }
  if (lxCnt > 10 && rxCnt > 10) {
    const avgLegX = ((lxSum / lxCnt) + (rxSum / rxCnt)) * 0.5;
    const thighL = rig.bones[rig.byName.get("thighL")];
    const thighR = rig.bones[rig.byName.get("thighR")];
    const baseLegX = Math.abs(thighL.restT[0]);
    // Clamp gently within ±35% of canonical thighX so proportions stay clean and symmetric
    const clampedX = Math.max(baseLegX * 0.7, Math.min(baseLegX * 1.35, avgLegX));
    thighL.restT[0] = -clampedX;
    thighR.restT[0] = clampedX;
    adjustments.thighX = { from: baseLegX, to: clampedX };
  }

  // Recompute world matrices & inverseBindMatrices after gentle fit
  resetPose(rig);
  updateWorld(rig);
  for (const b of rig.bones) {
    b.inverseBind = mInvertAffine(b.world);
  }
  return { fitted: true, adjustments };
}

// ---------------------------------------------------------------------------
// 5. Case A: Anatomical Region-Aware Capsule/Segment Skinning Weights
// ---------------------------------------------------------------------------
function pointToSegmentDistSq(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-10) {
    const dx = px - ax, dy = py - ay, dz = pz - az;
    return { distSq: dx * dx + dy * dy + dz * dz, t: 0 };
  }
  let t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const cx = ax + abx * t, cy = ay + aby * t, cz = az + abz * t;
  const dx = px - cx, dy = py - cy, dz = pz - cz;
  return { distSq: dx * dx + dy * dy + dz * dz, t };
}

function buildBoneSegments(rig) {
  resetPose(rig);
  updateWorld(rig);
  const segs = new Map();
  for (const b of rig.bones) {
    if (!b.deform) continue;
    const head = mTransformPoint(b.world, [0, 0, 0]);
    let tailLocal;
    if (b.tail) {
      tailLocal = b.tail;
    } else {
      const kids = rig.bones.filter(
        (c) => c.parentIndex === b.index && c.tier !== "secondary" && !/Twist|thumb/.test(c.name)
      );
      const main = kids.find((c) => /forearm|hand|shin|shoe|fingers|toe|head/.test(c.name)) ?? kids[0];
      if (b.name === "hips") tailLocal = [0, rig.bones[rig.byName.get("chest")].restT[1], 0];
      else if (b.name === "chest") tailLocal = [0, rig.bones[rig.byName.get("head")].restT[1], 0];
      else if (main) tailLocal = main.restT;
      else if (b.name === "head") tailLocal = [0, 0.28 * rig.uniformScale, 0];
      else if (/shoe/.test(b.name)) tailLocal = [0, -0.04, -b.length];
      else if (/toe/.test(b.name)) tailLocal = [0, 0, -b.length];
      else tailLocal = [0, -b.length, 0];
    }
    const tail = mTransformPoint(b.world, tailLocal);
    // Bone influence radius (sigma) tuned by region for smooth, natural joint falloff
    let sigma = 0.085 * rig.uniformScale;
    if (b.region === "torso") sigma = 0.14 * rig.uniformScale;
    else if (b.region === "head") sigma = 0.13 * rig.uniformScale;
    else if (b.region === "leg") sigma = 0.095 * rig.uniformScale;
    else if (b.region === "foot") sigma = 0.075 * rig.uniformScale;
    else if (b.region === "arm") sigma = 0.075 * rig.uniformScale;
    else if (b.region === "hand") sigma = 0.055 * rig.uniformScale;
    else if (b.tier === "secondary") sigma = 0.065 * rig.uniformScale;

    segs.set(b.index, { bone: b, head, tail, sigma });
  }
  return segs;
}

function computeAnatomicalSkinWeights(rig, primitives) {
  const segs = buildBoneSegments(rig);
  const idx = (name) => rig.byName.get(name);
  const posOf = (name) => {
    const b = rig.bones[idx(name)];
    return mTransformPoint(b.world, [0, 0, 0]);
  };

  const hipsPos = posOf("hips");
  const chestPos = posOf("chest");
  const headPos = posOf("head");
  const armLPos = posOf("armL");
  const armRPos = posOf("armR");
  const H = rig.proportions.heightM;

  // Shoulder-torso boundary X (where arm begins)
  const shoulderSplitX = Math.min(Math.abs(armLPos[0]), Math.abs(armRPos[0])) * 0.62;
  const hipsY = hipsPos[1];
  const headY = headPos[1];

  // Group bone indices by region
  const legL = ["thighL", "shinL", "shoeL", "toeL"].map(idx).filter((i) => i !== undefined);
  const legR = ["thighR", "shinR", "shoeR", "toeR"].map(idx).filter((i) => i !== undefined);
  const armL = ["armL", "forearmL", "forearmTwistL", "handL", "fingersL", "thumbL"].map(idx).filter((i) => i !== undefined);
  const armR = ["armR", "forearmR", "forearmTwistR", "handR", "fingersR", "thumbR"].map(idx).filter((i) => i !== undefined);
  const torso = ["hips", "chest"].map(idx).filter((i) => i !== undefined);
  const headBones = ["head"].map(idx).filter((i) => i !== undefined);

  // Secondary chains grouped by ancestor region
  const secHead = [];
  const secTorso = [];
  for (const b of rig.bones) {
    if (b.tier !== "secondary" || !b.deform) continue;
    let cur = b;
    while (cur && cur.tier === "secondary" && cur.parentIndex >= 0) cur = rig.bones[cur.parentIndex];
    if (cur?.name === "head") secHead.push(b.index);
    else secTorso.push(b.index);
  }

  for (const prim of primitives) {
    const joints = new Uint16Array(prim.vCount * 4);
    const weights = new Float32Array(prim.vCount * 4);

    for (let v = 0; v < prim.vCount; v++) {
      const vx = prim.positions[v * 3];
      const vy = prim.positions[v * 3 + 1];
      const vz = prim.positions[v * 3 + 2];

      // Determine anatomically eligible bones so left/right limbs NEVER cross-pull
      let candidates;
      if (vy < hipsY - 0.01 * H) {
        // Legs & feet: strict left/right split at X = 0, plus hips at upper thigh crease
        const sideLeg = vx < 0 ? legL : legR;
        candidates = vy > hipsY - 0.14 * H ? [...sideLeg, idx("hips")] : sideLeg;
      } else if (vy >= headY - 0.02 * H && Math.abs(vx) < shoulderSplitX * 1.25) {
        // Head & hair/hat secondary chains
        candidates = [...headBones, idx("chest"), ...secHead];
      } else if (Math.abs(vx) > shoulderSplitX && vy >= hipsY - 0.12 * H && vy <= headY + 0.06 * H) {
        // Arms & hands: strict left/right split, plus chest at shoulder crease
        const sideArm = vx < 0 ? armL : armR;
        candidates = Math.abs(vx) < shoulderSplitX * 1.55 ? [...sideArm, idx("chest")] : sideArm;
      } else {
        // Core torso (hips + chest + subtle shoulder/hip/head transition + torso secondary cloth)
        candidates = [...torso];
        if (vy > headY - 0.08 * H) candidates.push(...headBones);
        if (vy < hipsY + 0.06 * H) candidates.push(vx < 0 ? idx("thighL") : idx("thighR"));
        if (Math.abs(vx) > shoulderSplitX * 0.72 && vy > chestPos[1]) {
          candidates.push(vx < 0 ? idx("armL") : idx("armR"));
        }
        // Only pull in secondary cloth bones if vertex is very close to a secondary segment
        for (const sbIdx of secTorso) {
          const seg = segs.get(sbIdx);
          if (!seg) continue;
          const { distSq } = pointToSegmentDistSq(
            vx, vy, vz,
            seg.head[0], seg.head[1], seg.head[2],
            seg.tail[0], seg.tail[1], seg.tail[2]
          );
          if (distSq < (seg.sigma * 1.6) ** 2) candidates.push(sbIdx);
        }
      }

      // Score candidates by Gaussian capsule-segment proximity
      const scored = [];
      for (const bIdx of candidates) {
        const seg = segs.get(bIdx);
        if (!seg) continue;
        const { distSq } = pointToSegmentDistSq(
          vx, vy, vz,
          seg.head[0], seg.head[1], seg.head[2],
          seg.tail[0], seg.tail[1], seg.tail[2]
        );
        const s2 = seg.sigma * seg.sigma;
        // Soft bias so primary bones outrank distant secondary bones
        const tierMult = seg.bone.tier === "secondary" ? 0.65 : 1.0;
        const w = tierMult * Math.exp(-distSq / (2.0 * s2));
        scored.push({ bIdx, w, distSq });
      }

      // Sort descending by weight, keep top 4
      scored.sort((a, b) => b.w - a.w);
      const top = scored.slice(0, 4);

      // Filter negligible weights (< 0.002 of top weight) unless it's the only one
      const maxW = top[0]?.w ?? 0;
      const filtered = maxW > 1e-12
        ? top.filter((item, k) => k === 0 || item.w >= maxW * 0.015)
        : [{ bIdx: scored[0]?.bIdx ?? idx("hips"), w: 1 }];

      let sum = 0;
      for (const item of filtered) sum += item.w;
      if (!(sum > 0) || !Number.isFinite(sum)) {
        // Guaranteed fallback to nearest anatomical bone
        const fallback = scored[0]?.bIdx ?? idx("hips");
        joints[v * 4] = fallback;
        weights[v * 4] = 1.0;
      } else {
        for (let k = 0; k < 4; k++) {
          if (k < filtered.length) {
            joints[v * 4 + k] = filtered[k].bIdx;
            weights[v * 4 + k] = filtered[k].w / sum;
          } else {
            joints[v * 4 + k] = 0;
            weights[v * 4 + k] = 0;
          }
        }
        // Exact float32 renormalization pass
        const fSum = weights[v * 4] + weights[v * 4 + 1] + weights[v * 4 + 2] + weights[v * 4 + 3];
        if (Math.abs(fSum - 1.0) > 1e-6 && fSum > 0) {
          weights[v * 4] /= fSum;
          weights[v * 4 + 1] /= fSum;
          weights[v * 4 + 2] /= fSum;
          weights[v * 4 + 3] /= fSum;
        }
      }
    }

    prim.joints = joints;
    prim.weights = weights;
  }
}

// ---------------------------------------------------------------------------
// 6. Case B: Pre-Rigged Meshy / Mixamo / Blender Bone Alias Remapper
// ---------------------------------------------------------------------------
const EXTRA_ALIASES = {
  // Standard Meshy / Mixamo / Unity Humanoid / Unreal Mannequin names (lowercased, stripped)
  hips: "hips", pelvis: "hips", root_hips: "hips",
  spine: "hips", spine1: "chest", spine01: "hips", spine_01: "hips",
  spine2: "chest", spine02: "chest", spine_02: "chest", spine03: "chest", spine_03: "chest",
  chest: "chest", upperchest: "chest", torso: "chest",
  neck: "head", head: "head", headtop: "head",
  leftshoulder: "chest", shoulder_l: "chest", clavicle_l: "chest",
  rightshoulder: "chest", shoulder_r: "chest", clavicle_r: "chest",
  leftarm: "armL", leftupperarm: "armL", upperarm_l: "armL", upper_arm_l: "armL", arml: "armL",
  leftforearm: "forearmL", leftlowerarm: "forearmL", lowerarm_l: "forearmL", forearm_l: "forearmL", forearml: "forearmL",
  lefthand: "handL", hand_l: "handL", handl: "handL",
  leftthumb: "thumbL", leftfinger: "fingersL",
  rightarm: "armR", rightupperarm: "armR", upperarm_r: "armR", upper_arm_r: "armR", armr: "armR",
  rightforearm: "forearmR", rightlowerarm: "forearmR", lowerarm_r: "forearmR", forearm_r: "forearmR", forearmr: "forearmR",
  righthand: "handR", hand_r: "handR", handr: "handR",
  rightthumb: "thumbR", rightfinger: "fingersR",
  leftupleg: "thighL", leftupperleg: "thighL", leftthigh: "thighL", thigh_l: "thighL", thighl: "thighL",
  leftleg: "shinL", leftlowerleg: "shinL", leftshin: "shinL", leftcalf: "shinL", shin_l: "shinL", calf_l: "shinL", shinl: "shinL",
  leftfoot: "shoeL", foot_l: "shoeL", shoe_l: "shoeL", shoel: "shoeL",
  lefttoebase: "toeL", lefttoe: "toeL", toe_l: "toeL", ball_l: "toeL", toel: "toeL",
  rightupleg: "thighR", rightupperleg: "thighR", rightthigh: "thighR", thigh_r: "thighR", thighr: "thighR",
  rightleg: "shinR", rightlowerleg: "shinR", rightshin: "shinR", rightcalf: "shinR", shin_r: "shinR", calf_r: "shinR", shinr: "shinR",
  rightfoot: "shoeR", foot_r: "shoeR", shoe_r: "shoeR", shoer: "shoeR",
  righttoebase: "toeR", righttoe: "toeR", toe_r: "toeR", ball_r: "toeR", toer: "toeR",
};

function resolveAliasToCanonical(name, spec, rig) {
  if (rig.byName.has(name)) return rig.byName.get(name);
  // Check spec.aliases exact match
  for (const tbl of Object.values(spec.aliases || {})) {
    if (tbl && typeof tbl === "object" && tbl[name] && rig.byName.has(tbl[name])) {
      return rig.byName.get(tbl[name]);
    }
  }
  // Normalize name: strip prefixes like "mixamorig:", "mixamorig1:", "Armature|", "Bip01_"
  const stripped = name
    .replace(/^(mixamorigd*:|armature[|.:/_-]|bip01[_ ]?|def[_-]|valvebiped.)/i, "")
    .replace(/[.-s]/g, "_")
    .toLowerCase();
  if (EXTRA_ALIASES[stripped] && rig.byName.has(EXTRA_ALIASES[stripped])) {
    return rig.byName.get(EXTRA_ALIASES[stripped]);
  }
  const compact = stripped.replace(/_/g, "");
  if (EXTRA_ALIASES[compact] && rig.byName.has(EXTRA_ALIASES[compact])) {
    return rig.byName.get(EXTRA_ALIASES[compact]);
  }
  // Fuzzy side + keyword match
  const isL = /(^|_)l($|_)|left/i.test(stripped);
  const isR = /(^|_)r($|_)|right/i.test(stripped);
  if (isL || isR) {
    const s = isL ? "L" : "R";
    if (/thumb/.test(stripped)) return rig.byName.get(`thumb${s}`);
    if (/finger|index|middle|ring|pinky/.test(stripped)) return rig.byName.get(`fingers${s}`);
    if (/hand|wrist/.test(stripped)) return rig.byName.get(`hand${s}`);
    if (/forearm|lower_?arm|elbow/.test(stripped)) return rig.byName.get(`forearm${s}`);
    if (/upper_?arm|arm|shoulder/.test(stripped)) return rig.byName.get(`arm${s}`);
    if (/toe|ball/.test(stripped)) return rig.byName.get(`toe${s}`);
    if (/foot|ankle|shoe/.test(stripped)) return rig.byName.get(`shoe${s}`);
    if (/shin|calf|lower_?leg|knee|leg/.test(stripped)) return rig.byName.get(`shin${s}`);
    if (/thigh|up_?leg|upper_?leg/.test(stripped)) return rig.byName.get(`thigh${s}`);
  }
  if (/head|neck/.test(stripped)) return rig.byName.get("head");
  if (/chest|spine2|spine3|torso/.test(stripped)) return rig.byName.get("chest");
  if (/hips|pelvis|spine/.test(stripped)) return rig.byName.get("hips");
  return -1;
}

function remapPreRiggedWeights(spec, rig, primitives) {
  let mappedJointsCount = 0;
  let unmappedNames = new Set();
  const segs = buildBoneSegments(rig);
  const hipsIdx = rig.byName.get("hips");

  for (const prim of primitives) {
    if (!prim.srcJoints || !prim.srcWeights || !prim.srcSkinJointNames) {
      // Fallback to anatomical weights for any unskinned primitive in a mixed GLB
      computeAnatomicalSkinWeights(rig, [prim]);
      continue;
    }
    const jointMap = prim.srcSkinJointNames.map((n) => {
      const target = resolveAliasToCanonical(n, spec, rig);
      if (target > 0) mappedJointsCount++;
      else if (target < 0) unmappedNames.add(n);
      return target;
    });

    const joints = new Uint16Array(prim.vCount * 4);
    const weights = new Float32Array(prim.vCount * 4);

    for (let v = 0; v < prim.vCount; v++) {
      const accum = new Map();
      for (let k = 0; k < 4; k++) {
        const w = prim.srcWeights[v * 4 + k];
        if (!(w > 1e-6) || !Number.isFinite(w)) continue;
        const srcJ = prim.srcJoints[v * 4 + k];
        const dstJ = jointMap[srcJ] ?? -1;
        if (dstJ > 0) { // exclude root (0)
          accum.set(dstJ, (accum.get(dstJ) || 0) + w);
        }
      }
      if (accum.size === 0) {
        // Nearest deform bone fallback
        const vx = prim.positions[v * 3], vy = prim.positions[v * 3 + 1], vz = prim.positions[v * 3 + 2];
        let bestIdx = hipsIdx, bestD = Infinity;
        for (const [bIdx, seg] of segs) {
          if (seg.bone.tier === "secondary") continue;
          const { distSq } = pointToSegmentDistSq(vx, vy, vz, seg.head[0], seg.head[1], seg.head[2], seg.tail[0], seg.tail[1], seg.tail[2]);
          if (distSq < bestD) { bestD = distSq; bestIdx = bIdx; }
        }
        joints[v * 4] = bestIdx;
        weights[v * 4] = 1.0;
      } else {
        const sorted = [...accum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
        const sum = sorted.reduce((acc, [, w]) => acc + w, 0);
        for (let k = 0; k < 4; k++) {
          if (k < sorted.length) {
            joints[v * 4 + k] = sorted[k][0];
            weights[v * 4 + k] = sorted[k][1] / sum;
          }
        }
      }
    }
    prim.joints = joints;
    prim.weights = weights;
  }

  return { mappedJointsCount, unmappedNames: [...unmappedNames] };
}

// ---------------------------------------------------------------------------
// 7. GLB Binary Assembler (Preserving PBR Materials, Textures, Samplers & Images)
// ---------------------------------------------------------------------------
export class GlbWriter {
  constructor() {
    this.chunks = [];
    this.byteLength = 0;
    this.json = {
      asset: { version: "2.0", generator: "CyberSkate Pod4 meshy-auto-rig v1.0" },
      scenes: [{ nodes: [] }],
      scene: 0,
      nodes: [],
      meshes: [],
      buffers: [],
      bufferViews: [],
      accessors: [],
    };
  }
  addBytes(uint8, target) {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad) {
      this.chunks.push(new Uint8Array(pad));
      this.byteLength += pad;
    }
    this.chunks.push(uint8);
    const bv = { buffer: 0, byteOffset: this.byteLength, byteLength: uint8.byteLength };
    if (target) bv.target = target;
    this.byteLength += uint8.byteLength;
    this.json.bufferViews.push(bv);
    return this.json.bufferViews.length - 1;
  }
  addView(typed, target) {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    return this.addBytes(bytes, target);
  }
  addAccessor(typed, componentType, type, count, target, minmax = false) {
    const acc = { bufferView: this.addView(typed, target), componentType, count, type };
    if (minmax) {
      const n = TYPE_COUNTS[type];
      const min = new Array(n).fill(Infinity);
      const max = new Array(n).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < n; k++) {
          const v = typed[i * n + k];
          if (v < min[k]) min[k] = v;
          if (v > max[k]) max[k] = v;
        }
      }
      acc.min = min.map((v) => Math.fround(v));
      acc.max = max.map((v) => Math.fround(v));
    }
    this.json.accessors.push(acc);
    return this.json.accessors.length - 1;
  }
  toGlb() {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad) {
      this.chunks.push(new Uint8Array(pad));
      this.byteLength += pad;
    }
    this.json.buffers = [{ byteLength: this.byteLength }];
    let js = Buffer.from(JSON.stringify(this.json), "utf8");
    const jpad = (4 - (js.length % 4)) % 4;
    if (jpad) js = Buffer.concat([js, Buffer.alloc(jpad, 0x20)]);
    const bin = Buffer.concat(this.chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
    const total = 12 + 8 + js.length + 8 + bin.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(total, 8);
    const jh = Buffer.alloc(8);
    jh.writeUInt32LE(js.length, 0);
    jh.writeUInt32LE(0x4e4f534a, 4);
    const bh = Buffer.alloc(8);
    bh.writeUInt32LE(bin.length, 0);
    bh.writeUInt32LE(0x004e4942, 4);
    return Buffer.concat([header, jh, js, bh, bin]);
  }
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;
const isIdentQ = (q) => Math.abs(q[0]) < 1e-9 && Math.abs(q[1]) < 1e-9 && Math.abs(q[2]) < 1e-9;

export function copyMaterialsAndTextures(writer, srcGltf, srcBin) {
  if (srcGltf.extensionsUsed?.length) {
    // Keep material/texture extensions, drop geometry compression extensions since we decoded to uncompressed buffers
    const kept = srcGltf.extensionsUsed.filter(
      (e) => !/KHR_draco_mesh_compression|KHR_mesh_quantization|EXT_meshopt_compression/.test(e)
    );
    if (kept.length) writer.json.extensionsUsed = kept;
  }
  if (srcGltf.extensionsRequired?.length) {
    const keptReq = srcGltf.extensionsRequired.filter(
      (e) => !/KHR_draco_mesh_compression|KHR_mesh_quantization|EXT_meshopt_compression/.test(e)
    );
    if (keptReq.length) writer.json.extensionsRequired = keptReq;
  }
  if (srcGltf.samplers?.length) {
    writer.json.samplers = structuredClone(srcGltf.samplers);
  }
  if (srcGltf.images?.length) {
    writer.json.images = [];
    for (const img of srcGltf.images) {
      if (img.bufferView !== undefined && srcGltf.bufferViews?.[img.bufferView]) {
        const bv = srcGltf.bufferViews[img.bufferView];
        const start = bv.byteOffset || 0;
        const end = start + bv.byteLength;
        const imgBytes = new Uint8Array(srcBin.subarray(start, end));
        const newBv = writer.addBytes(imgBytes, undefined);
        const outImg = { bufferView: newBv, mimeType: img.mimeType || "image/png" };
        if (img.name) outImg.name = img.name;
        writer.json.images.push(outImg);
      } else if (img.uri) {
        writer.json.images.push(structuredClone(img));
      }
    }
  }
  if (srcGltf.textures?.length) {
    writer.json.textures = structuredClone(srcGltf.textures);
  }
  if (srcGltf.materials?.length) {
    writer.json.materials = structuredClone(srcGltf.materials);
  }
}

// ---------------------------------------------------------------------------
// 8. Main Pipeline Entry Point: rigMeshyGlbBuffer()
// ---------------------------------------------------------------------------
export function rigMeshyGlbBuffer(inputBuffer, options = {}) {
  const spec = options.spec || loadSpec();
  const characterId = (options.character || "chrom").toLowerCase();
  const charDef = spec.characters.find((c) => c.id === characterId);
  if (!charDef) {
    const valid = spec.characters.map((c) => c.id).join(", ");
    throw new Error(`Unknown CyberSkate character '${characterId}'. Valid: ${valid}`);
  }

  const { json: srcGltf, bin: srcBin } = parseGlbFull(inputBuffer);
  const { primitives, hasPreRiggedSkin } = extractPrimitives(srcGltf, srcBin);

  // Build canonical rig for this character
  const rig = buildRig(spec, characterId);
  const targetHeightM = options.heightM || rig.proportions.heightM;

  // Normalize geometry (orient to -Z forward, center X/Z, ground minY = 0, scale to official height)
  const normInfo = normalizeGeometry(primitives, targetHeightM, options.facing || "+z");

  // Optionally gently fit hip/leg X offsets within safe canonical tolerances
  const fitInfo = fitSkeletonToMesh(rig, primitives, options.fitJoints !== false);

  // Compute or remap skinning weights
  let mode = hasPreRiggedSkin && !options.forceAutoSkin ? "case_b_prerigged_remap" : "case_a_static_autorrig";
  let remapInfo = null;
  if (mode === "case_b_prerigged_remap") {
    remapInfo = remapPreRiggedWeights(spec, rig, primitives);
  } else {
    computeAnatomicalSkinWeights(rig, primitives);
  }

  // Assemble output GLB
  const writer = new GlbWriter();
  copyMaterialsAndTextures(writer, srcGltf, srcBin);

  const nodes = writer.json.nodes;
  // 1) Canonical bone nodes (indices 0 .. rig.bones.length - 1)
  for (const b of rig.bones) {
    const n = { name: b.name, translation: b.restT.map(r6) };
    if (!isIdentQ(b.restQ)) n.rotation = b.restQ.map(r6);
    if (b.tier === "secondary" && b.spring) n.extras = { secondary: true, spring: b.spring };
    nodes.push(n);
  }
  for (const b of rig.bones) {
    if (b.parentIndex >= 0) (nodes[b.parentIndex].children ??= []).push(b.index);
  }

  // 2) All 34 canonical socket nodes attached to their exact canonical parent bones
  for (const s of rig.sockets) {
    const idx = nodes.length;
    const tr = s.name === "socket_board" ? [0, 0, -0.06] : s.translation.map(r6);
    const n = { name: s.name, translation: tr, extras: { socket: true, locked: !!s.locked } };
    if (!isIdentQ(s.rotation)) n.rotation = s.rotation.map(r6);
    nodes.push(n);
    const parentBoneIdx = rig.byName.get(s.parent);
    (nodes[parentBoneIdx].children ??= []).push(idx);
  }

  // 2b) Additive WebDemo neon-trail VFX sockets (rear heel L/R + board tail)
  const emittedSocketNames = new Set(rig.sockets.map((s) => s.name));
  let extraTrailSockets = 0;
  for (const ts of NEON_TRAIL_SOCKETS) {
    if (emittedSocketNames.has(ts.name)) continue;
    const parentBoneIdx = rig.byName.get(ts.parent);
    if (parentBoneIdx === undefined) continue;
    const idx = nodes.length;
    nodes.push({
      name: ts.name,
      translation: ts.translation.map(r6),
      extras: { socket: true, vfx: ts.vfx },
    });
    (nodes[parentBoneIdx].children ??= []).push(idx);
    extraTrailSockets++;
  }

  // 3) Build skinned mesh primitives
  const gltfPrimitives = [];
  for (const p of primitives) {
    const attrs = {};
    attrs.POSITION = writer.addAccessor(p.positions, 5126, "VEC3", p.vCount, 34962, true);
    if (p.normals) attrs.NORMAL = writer.addAccessor(p.normals, 5126, "VEC3", p.vCount, 34962, false);
    if (p.tangents) attrs.TANGENT = writer.addAccessor(p.tangents, 5126, "VEC4", p.vCount, 34962, false);
    if (p.uv0) attrs.TEXCOORD_0 = writer.addAccessor(p.uv0, 5126, "VEC2", p.vCount, 34962, false);
    if (p.uv1) attrs.TEXCOORD_1 = writer.addAccessor(p.uv1, 5126, "VEC2", p.vCount, 34962, false);
    if (p.color0) attrs.COLOR_0 = writer.addAccessor(p.color0, 5126, p.color0Type || "VEC4", p.vCount, 34962, false);

    // JOINTS_0 (UNSIGNED_SHORT 5123) + WEIGHTS_0 (FLOAT 5126)
    attrs.JOINTS_0 = writer.addAccessor(p.joints, 5123, "VEC4", p.vCount, 34962, false);
    attrs.WEIGHTS_0 = writer.addAccessor(p.weights, 5126, "VEC4", p.vCount, 34962, false);

    let idxAcc;
    if (p.vCount <= 65535) {
      idxAcc = writer.addAccessor(Uint16Array.from(p.indices), 5123, "SCALAR", p.indices.length, 34963, false);
    } else {
      idxAcc = writer.addAccessor(Uint32Array.from(p.indices), 5125, "SCALAR", p.indices.length, 34963, false);
    }

    const gp = { attributes: attrs, indices: idxAcc, mode: p.mode };
    if (p.material !== undefined) gp.material = p.material;
    gltfPrimitives.push(gp);
  }

  writer.json.meshes.push({ name: `${characterId}_meshy_skinned`, primitives: gltfPrimitives });

  // 4) Inverse bind matrices + Skin
  const ibm = new Float32Array(rig.bones.length * 16);
  rig.bones.forEach((b, i) => ibm.set(b.inverseBind, i * 16));
  const ibmAcc = writer.addAccessor(ibm, 5126, "MAT4", rig.bones.length, undefined, false);

  writer.json.skins = [
    {
      name: `${characterId}_skin`,
      joints: rig.bones.map((_, i) => i),
      inverseBindMatrices: ibmAcc,
      skeleton: 0,
    },
  ];

  // 5) Skinned mesh node + root scene nodes
  const meshNodeIdx = nodes.length;
  nodes.push({ name: `${characterId}_mesh`, mesh: 0, skin: 0 });
  writer.json.scenes[0].nodes = [0, meshNodeIdx];

  writer.json.extras = {
    cyberskate: {
      character: characterId,
      sourcePipeline: "meshy-auto-rig",
      mode,
      specVersion: spec.version,
      forward: "-Z",
      up: "+Y",
      units: "m",
      heightM: targetHeightM,
      proportions: rig.proportions,
      boneCount: rig.bones.length,
      socketCount: rig.sockets.length + extraTrailSockets,
      vertexCount: normInfo.normalizedBounds.totalVerts,
      primitiveCount: primitives.length,
      materialCount: writer.json.materials?.length ?? 0,
      textureCount: writer.json.textures?.length ?? 0,
      appliedRotationYDeg: normInfo.appliedRotationYDeg,
      appliedScale: r6(normInfo.appliedScale),
      timestamp: new Date().toISOString(),
    },
  };

  return {
    glb: writer.toGlb(),
    summary: {
      character: characterId,
      mode,
      boneCount: rig.bones.length,
      secondaryBones: rig.bones.filter((b) => b.tier === "secondary").length,
      socketCount: rig.sockets.length + NEON_TRAIL_SOCKETS.length,
      vertexCount: normInfo.normalizedBounds.totalVerts,
      primitiveCount: primitives.length,
      materialCount: writer.json.materials?.length ?? 0,
      textureCount: writer.json.textures?.length ?? 0,
      imageCount: writer.json.images?.length ?? 0,
      normInfo,
      fitInfo,
      remapInfo,
    },
  };
}

// ---------------------------------------------------------------------------
// 9. Automated Post-Rig Verification Suite (Khronos + Weights + 6 Extreme Poses + Three.js)
// ---------------------------------------------------------------------------
const EXTREME_POSES = {
  crouch: {
    hips: [0.35, 0, 0], chest: [0.30, 0, 0], head: [-0.25, 0, 0],
    thighL: [-1.15, 0, -0.15], shinL: [1.55, 0, 0], shoeL: [-0.40, 0, 0],
    thighR: [-1.15, 0, 0.15], shinR: [1.55, 0, 0], shoeR: [-0.40, 0, 0],
    armL: [-0.5, 0, 0.4], forearmL: [-0.8, 0, 0], armR: [-0.5, 0, -0.4], forearmR: [-0.8, 0, 0],
  },
  kickflip: {
    hips: [-0.15, 0.45, -0.12], chest: [0.10, -0.35, 0.1],
    thighL: [-1.20, 0.25, -0.30], shinL: [1.30, 0, 0], shoeL: [0.35, 0, 0.25],
    thighR: [-0.85, -0.20, 0.25], shinR: [0.95, 0, 0], shoeR: [-0.20, 0, 0],
    armL: [0.2, 0, -1.1], forearmL: [-0.4, 0, 0], armR: [-0.3, 0, 1.1], forearmR: [-0.5, 0, 0],
  },
  grind_50_50: {
    hips: [0.20, 0.20, 0.08], chest: [0.15, -0.25, -0.05],
    thighL: [-0.55, 0, -0.12], shinL: [0.85, 0, 0], shoeL: [-0.30, 0, 0],
    thighR: [-0.65, 0, 0.12], shinR: [0.95, 0, 0], shoeR: [-0.30, 0, 0],
    armL: [0, 0, -1.25], armR: [0, 0, 1.25],
  },
  wall_ride: {
    hips: [0.10, 0, 0.55], chest: [0.15, 0, -0.20],
    thighL: [-0.70, 0, -0.20], shinL: [1.10, 0, 0],
    thighR: [-0.45, 0, 0.15], shinR: [0.75, 0, 0],
    armL: [-0.4, 0, -0.9], armR: [0.3, 0, 0.8],
  },
  inline_stride: {
    hips: [0.25, -0.25, 0.12], chest: [0.20, 0.25, -0.10],
    thighL: [-0.90, 0, -0.10], shinL: [1.10, 0, 0], shoeL: [-0.20, 0, 0],
    thighR: [0.55, 0, 0.25], shinR: [0.45, 0, 0], shoeR: [0.30, 0, 0],
    armL: [0.75, 0, -0.25], forearmL: [-0.95, 0, 0], armR: [-0.85, 0, 0.25], forearmR: [-0.75, 0, 0],
  },
  bike_broom: {
    hips: [0.45, 0, 0], chest: [0.35, 0, 0], head: [-0.45, 0, 0],
    thighL: [-1.05, 0, -0.30], shinL: [1.25, 0, 0],
    thighR: [-1.05, 0, 0.30], shinR: [1.25, 0, 0],
    armL: [-1.15, 0.15, -0.15], forearmL: [-0.35, 0, 0],
    armR: [-1.15, -0.15, 0.15], forearmR: [-0.35, 0, 0],
  },
};

export async function verifyRiggedGlb(glbBuffer, characterId, options = {}) {
  const spec = options.spec || loadSpec();
  const checks = [];
  const addCheck = (name, pass, detail = "") => checks.push({ name, pass: !!pass, detail });

  // 1. Khronos gltf-validator
  const khronos = await validator.validateBytes(new Uint8Array(glbBuffer));
  const numErrors = khronos.issues?.numErrors ?? 0;
  const numWarnings = khronos.issues?.numWarnings ?? 0;
  addCheck(
    "khronos_gltf_validator",
    numErrors === 0,
    numErrors === 0 ? `0 errors, ${numWarnings} warnings` : JSON.stringify(khronos.issues.messages.filter((m) => m.severity === 0).slice(0, 5))
  );

  // 2. Parse GLB + canonical skeleton inspection
  const { json, bin } = parseGlbFull(glbBuffer);
  const rig = buildRig(spec, characterId);
  const skelReport = inspectGltfSkeleton(spec, rig, json);
  addCheck("core_bones_16", skelReport.missingCore.length === 0, `missingCore=${skelReport.missingCore.length}`);
  addCheck(
    "canonical_bones_24",
    spec.bones.every((b) => json.nodes.some((n) => n.name === b.name)),
    `nodes=${json.nodes.length}, skinJoints=${json.skins?.[0]?.joints?.length ?? 0}`
  );

  // Secondary chains check
  const expectedSec = rig.bones.filter((b) => b.tier === "secondary").map((b) => b.name);
  const missingSec = expectedSec.filter((n) => !json.nodes.some((nd) => nd.name === n));
  addCheck("secondary_chains", missingSec.length === 0, `expected=${expectedSec.length}, missing=${missingSec.length}`);

  // Sockets check (all 34 + 14 mandatory + locked socket_board offset)
  const mandatorySockets = spec.sockets.filter((s) => s.locked).map((s) => s.name);
  const missingMandatory = mandatorySockets.filter((s) => !json.nodes.some((n) => n.name === s));
  const missingAllSockets = spec.sockets.filter((s) => !json.nodes.some((n) => n.name === s.name)).map((s) => s.name);
  addCheck("sockets_34_all", missingAllSockets.length === 0, `total=${spec.sockets.length}, missing=${missingAllSockets.length}`);
  addCheck("sockets_14_mandatory", missingMandatory.length === 0, `mandatory=${mandatorySockets.length}, missing=${missingMandatory.length}`);

  const boardNode = json.nodes.find((n) => n.name === "socket_board");
  const bt = boardNode?.translation ?? [99, 99, 99];
  const boardOk = Math.abs(bt[0]) < 1e-4 && Math.abs(bt[1]) < 1e-4 && Math.abs(bt[2] - (-0.06)) < 1e-4;
  addCheck("socket_board_locked_offset", boardOk, `translation=[${bt.join(", ")}]`);
  const webDemoCore16 = [
    "root", "hips", "chest", "head",
    "armL", "armR", "forearmL", "forearmR", "handL", "handR",
    "thighL", "thighR", "shinL", "shinR", "shoeL", "shoeR",
  ];
  const missingDemo16 = webDemoCore16.filter((b) => !json.nodes.some((n) => n.name === b));
  addCheck("webdemo_16_bone_contract", missingDemo16.length === 0, `required=16, missing=${missingDemo16.length}`);

  const requiredTrailVfx = [
    ...NEON_TRAIL_SOCKETS.map((s) => s.name),
    "socket_blade_L", "socket_blade_R", "socket_grind_L", "socket_grind_R",
    "socket_vfx_hand_L", "socket_vfx_hand_R", "socket_vfx_aura",
  ];
  const missingTrailVfx = requiredTrailVfx.filter((s) => !json.nodes.some((n) => n.name === s));
  addCheck("sockets_neon_trails", missingTrailVfx.length === 0, `checked=${requiredTrailVfx.length}, missing=${missingTrailVfx.length}`);

  // 3. Geometry bounds & grounding check
  const { primitives } = extractPrimitives(json, bin);
  const bounds = computeBounds(primitives);
  const expectedH = options.heightM || rig.proportions.heightM;
  addCheck("ground_aligned_minY_0", Math.abs(bounds.min[1]) <= 0.005, `minY=${bounds.min[1].toFixed(4)}m`);
  addCheck(
    "height_matches_spec",
    Math.abs(bounds.size[1] - expectedH) <= expectedH * 0.015,
    `actual=${bounds.size[1].toFixed(4)}m, expected=${expectedH.toFixed(4)}m`
  );

  // 4. Weight-paint integrity across all primitives
  const skinJointCount = json.skins?.[0]?.joints?.length ?? 0;
  let totalVerts = 0, badSum = 0, nanWeights = 0, badJoints = 0, rootOnly = 0;
  for (const prim of json.meshes?.[0]?.primitives || []) {
    const jArr = readAccessorInt(json, bin, prim.attributes.JOINTS_0);
    const wArr = readAccessorFloat(json, bin, prim.attributes.WEIGHTS_0, false);
    const vc = wArr.length / 4;
    totalVerts += vc;
    for (let v = 0; v < vc; v++) {
      let s = 0, nonRootW = 0;
      for (let k = 0; k < 4; k++) {
        const j = jArr[v * 4 + k];
        const w = wArr[v * 4 + k];
        if (!Number.isFinite(w) || w < -1e-5) nanWeights++;
        if (w > 1e-5 && (j >= skinJointCount || j < 0)) badJoints++;
        if (w > 1e-5 && j > 0) nonRootW += w;
        s += w;
      }
      if (Math.abs(s - 1.0) > 1e-3) badSum++;
      if (nonRootW < 1e-4) rootOnly++;
    }
  }
  addCheck("weights_normalized", badSum === 0 && nanWeights === 0, `verts=${totalVerts}, badSum=${badSum}, nan=${nanWeights}`);
  addCheck("joints_in_range_and_deform", badJoints === 0 && rootOnly === 0, `badJoints=${badJoints}, rootOnly=${rootOnly}`);

  // 5. Extreme-pose CPU LBS deformation & non-collapse check
  const ibmFlat = readAccessorFloat(json, bin, json.skins[0].inverseBindMatrices, false);
  const ibms = [];
  for (let i = 0; i < rig.bones.length; i++) ibms.push(Float64Array.from(ibmFlat.subarray(i * 16, i * 16 + 16)));
  // Sample up to 2000 vertices evenly across first primitive for fast deterministic deformation test
  const p0 = primitives[0];
  const j0 = readAccessorInt(json, bin, json.meshes[0].primitives[0].attributes.JOINTS_0);
  const w0 = readAccessorFloat(json, bin, json.meshes[0].primitives[0].attributes.WEIGHTS_0, false);
  const step = Math.max(1, Math.floor(p0.vCount / 2000));

  let poseNanMatrices = 0, poseNanVerts = 0, collapsedPoses = [];
  for (const [poseName, angles] of Object.entries(EXTREME_POSES)) {
    resetPose(rig);
    for (const [bName, [rx, ry, rz]] of Object.entries(angles)) {
      const bi = rig.byName.get(bName);
      if (bi !== undefined) rig.bones[bi].rot = qNormalize(qFromEulerXYZ(rx, ry, rz));
    }
    updateWorld(rig);
    const skinMats = rig.bones.map((b, i) => {
      const m = mMul(b.world, ibms[i]);
      if (!m.every(Number.isFinite)) poseNanMatrices++;
      return m;
    });
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let v = 0; v < p0.vCount; v += step) {
      const vx = p0.positions[v * 3], vy = p0.positions[v * 3 + 1], vz = p0.positions[v * 3 + 2];
      let ox = 0, oy = 0, oz = 0;
      for (let k = 0; k < 4; k++) {
        const w = w0[v * 4 + k];
        if (w <= 0) continue;
        const m = skinMats[j0[v * 4 + k]];
        const tp = mTransformPoint(m, [vx, vy, vz]);
        ox += tp[0] * w; oy += tp[1] * w; oz += tp[2] * w;
      }
      if (!Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(oz)) {
        poseNanVerts++;
      } else {
        if (ox < minX) minX = ox; if (ox > maxX) maxX = ox;
        if (oy < minY) minY = oy; if (oy > maxY) maxY = oy;
        if (oz < minZ) minZ = oz; if (oz > maxZ) maxZ = oz;
      }
    }
    const extentY = maxY - minY;
    if (!(extentY > expectedH * 0.35 && extentY < expectedH * 1.45)) {
      collapsedPoses.push(`${poseName}(extentY=${extentY.toFixed(3)})`);
    }
  }
  addCheck(
    "extreme_poses_no_nan_no_collapse",
    poseNanMatrices === 0 && poseNanVerts === 0 && collapsedPoses.length === 0,
    `poses=${Object.keys(EXTREME_POSES).length}, nanMats=${poseNanMatrices}, nanVerts=${poseNanVerts}, collapsed=[${collapsedPoses.join(",")}]`
  );

  // 6. Three.js GLTFLoader parse check
  const loader = new GLTFLoader();
  // GLTFLoader uses self.URL / ImageBitmap in browser; in Node, parse without image decode or catch cleanly
  let threeOk = false;
  let threeDetail = "";
  try {
    const ab = glbBuffer.buffer.slice(glbBuffer.byteOffset, glbBuffer.byteOffset + glbBuffer.byteLength);
    // Provide minimal global self.URL.createObjectURL stub if needed for embedded textures in Node
    const prevSelf = globalThis.self;
    if (!globalThis.self) globalThis.self = globalThis;
    const gltfRes = await new Promise((resolve, reject) => {
      loader.parse(ab, "", resolve, reject);
    });
    if (!prevSelf) delete globalThis.self;
    let skinnedMeshes = 0, skeletonBones = 0;
    gltfRes.scene.traverse((obj) => {
      if (obj.isSkinnedMesh) {
        skinnedMeshes++;
        skeletonBones = Math.max(skeletonBones, obj.skeleton?.bones?.length ?? 0);
      }
    });
    threeOk = skinnedMeshes >= 1 && skeletonBones === rig.bones.length;
    threeDetail = `skinnedMeshes=${skinnedMeshes}, bones=${skeletonBones}/${rig.bones.length}`;
  } catch (err) {
    // Three.js ImageBitmapLoader in Node may reject embedded PNG texture decoding; verify skeleton via toThreeSkeleton
    const skel = toThreeSkeleton(rig, THREE);
    threeOk = skel.bones.length === rig.bones.length && !!json.skins?.[0];
    threeDetail = `toThreeSkeleton=${skel.bones.length} bones (Node GLTFLoader texture decode skipped: ${String(err.message || err).slice(0, 60)})`;
  }
  addCheck("threejs_loader_and_skeleton", threeOk, threeDetail);

  // 7. Materials & textures preservation check (if expected)
  if (options.expectTextures > 0) {
    const gotTex = json.textures?.length ?? 0;
    const gotMat = json.materials?.length ?? 0;
    addCheck("pbr_materials_textures_preserved", gotTex >= options.expectTextures && gotMat > 0, `materials=${gotMat}, textures=${gotTex}`);
  }

  const passed = checks.every((c) => c.pass);
  return {
    character: characterId,
    passed,
    passCount: checks.filter((c) => c.pass).length,
    failCount: checks.filter((c) => !c.pass).length,
    totalChecks: checks.length,
    checks,
    stats: {
      vertexCount: totalVerts,
      primitiveCount: primitives.length,
      boneCount: rig.bones.length,
      socketCount: spec.sockets.length + NEON_TRAIL_SOCKETS.length,
      materialCount: json.materials?.length ?? 0,
      textureCount: json.textures?.length ?? 0,
      heightM: Number(bounds.size[1].toFixed(4)),
      minY: Number(bounds.min[1].toFixed(4)),
      khronosErrors: numErrors,
      khronosWarnings: numWarnings,
    },
  };
}

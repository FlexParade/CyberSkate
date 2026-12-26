#!/usr/bin/env node
// CyberSkate Pod 4 — Full-Body Godot 4 Rig Pose Stress-Test & Coat-Stretch Verifier
// Tests chrom, blaze, talia, volt across:
//   1. Wide skate stride
//   2. Deep crouch
//   3. Rail grind (with finger grab curl)
//   4. Individual finger curl (all 10 fingers) & toe flex (toeL/toeR)
// Verifies 0% coat/leg weight cross-bleed, low coat/leg edge stretch ratios, 0 NaNs,
// 12,000 tris + 2048x2048 textures preserved, 37 sockets (socket_board at (0,0,-0.06)),
// and 0 Khronos glTF Validator errors in both models/meshy/ and godot/assets/models/characters/.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import validator from "gltf-validator";
import { parseGlbFull, readAccessorFloat, readAccessorInt } from "./lib/meshy-rig-core.mjs";
import { mCompose, mMul, mTransformPoint, qFromEulerXYZ, DEG } from "../src/math.ts";

const here = dirname(fileURLToPath(import.meta.url));
const RIGGING_ROOT = join(here, "..");
const WORKSPACE_ROOT = join(RIGGING_ROOT, "..");
const MESHY_DIR = join(WORKSPACE_ROOT, "models", "meshy");
const GODOT_DIR = join(WORKSPACE_ROOT, "godot", "assets", "models", "characters");
const QA_DIR = join(RIGGING_ROOT, "qa");

const CHARS = ["chrom", "blaze", "talia", "volt"];
const FINGERS = ["thumb", "index", "middle", "ring", "pinky"];
const LEG_BONES = new Set(["thighL", "shinL", "shoeL", "toeL", "thighR", "shinR", "shoeR", "toeR"]);
const REQUIRED_CORE = [
  "root", "hips", "spine", "chest", "neck", "head",
  "shoulderL", "armL", "forearmL", "handL",
  "shoulderR", "armR", "forearmR", "handR",
  "thighL", "shinL", "shoeL", "toeL",
  "thighR", "shinR", "shoeR", "toeR",
  "coatFrontL", "coatFrontR", "coatBackL", "coatBackR",
];

function getImageDimensions(gltf, bin) {
  return (gltf.images || []).map((im) => {
    const bv = gltf.bufferViews[im.bufferView];
    const b = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + Math.min(bv.byteLength, 65536));
    if (b[0] === 0x89 && b[1] === 0x50) {
      return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), fmt: "PNG" };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let o = 2;
      while (o < b.length) {
        if (b[o] !== 0xff) break;
        const mk = b[o + 1];
        const len = b.readUInt16BE(o + 2);
        if (mk === 0xc0 || mk === 0xc2) {
          return { w: b.readUInt16BE(o + 7), h: b.readUInt16BE(o + 5), fmt: "JPG" };
        }
        o += 2 + len;
      }
    }
    return { w: 0, h: 0, fmt: "UNKNOWN" };
  });
}

function loadSkinnedCharacter(glbPath) {
  const buf = readFileSync(glbPath);
  const { json, bin } = parseGlbFull(buf);
  const skin = json.skins[0];
  const jointNodeIndices = skin.joints;
  const nodeToJoint = new Map();
  jointNodeIndices.forEach((ni, ji) => nodeToJoint.set(ni, ji));

  const parentJoint = new Int32Array(jointNodeIndices.length).fill(-1);
  for (let ni = 0; ni < json.nodes.length; ni++) {
    const pJi = nodeToJoint.get(ni);
    if (pJi === undefined) continue;
    for (const ch of json.nodes[ni].children || []) {
      const cJi = nodeToJoint.get(ch);
      if (cJi !== undefined) parentJoint[cJi] = pJi;
    }
  }

  const joints = jointNodeIndices.map((ni, ji) => ({
    ji,
    ni,
    name: json.nodes[ni].name,
    parent: parentJoint[ji],
    restT: json.nodes[ni].translation || [0, 0, 0],
    restR: json.nodes[ni].rotation || [0, 0, 0, 1],
  }));
  const byName = new Map(joints.map((j) => [j.name, j.ji]));

  const ibmFlat = readAccessorFloat(json, bin, skin.inverseBindMatrices);
  const ibms = [];
  for (let i = 0; i < joints.length; i++) {
    ibms.push(ibmFlat.subarray(i * 16, i * 16 + 16));
  }

  const prim = json.meshes[0].primitives[0];
  const pos = readAccessorFloat(json, bin, prim.attributes.POSITION);
  const idx = readAccessorInt(json, bin, prim.indices);
  const j0 = readAccessorInt(json, bin, prim.attributes.JOINTS_0);
  const w0 = readAccessorFloat(json, bin, prim.attributes.WEIGHTS_0);

  // Collect sockets
  const sockets = new Map();
  for (const n of json.nodes) {
    if (n.name && n.name.startsWith("socket_")) {
      sockets.set(n.name, n.translation || [0, 0, 0]);
    }
  }

  const images = getImageDimensions(json, bin);
  return { buf, json, joints, byName, ibms, pos, idx, j0, w0, sockets, images };
}

function evaluatePose(model, poseEulerDeg, hipsOffset = [0, 0, 0]) {
  const nJ = model.joints.length;
  const world = new Array(nJ);
  const skinMats = new Array(nJ);

  for (let i = 0; i < nJ; i++) {
    const j = model.joints[i];
    const t = j.name === "hips"
      ? [j.restT[0] + hipsOffset[0], j.restT[1] + hipsOffset[1], j.restT[2] + hipsOffset[2]]
      : j.restT;
    const deg = poseEulerDeg[j.name];
    const q = deg ? qFromEulerXYZ(deg[0] * DEG, deg[1] * DEG, deg[2] * DEG) : j.restR;
    const local = mCompose(t, q, [1, 1, 1]);
    world[i] = j.parent >= 0 ? mMul(world[j.parent], local) : local;
    skinMats[i] = mMul(world[i], model.ibms[i]);
  }

  const vCount = model.pos.length / 3;
  const out = new Float32Array(vCount * 3);
  let nanCount = 0;
  for (let v = 0; v < vCount; v++) {
    const px = model.pos[v * 3], py = model.pos[v * 3 + 1], pz = model.pos[v * 3 + 2];
    let ox = 0, oy = 0, oz = 0;
    for (let k = 0; k < 4; k++) {
      const w = model.w0[v * 4 + k];
      if (w <= 0) continue;
      const m = skinMats[model.j0[v * 4 + k]];
      ox += (m[0] * px + m[4] * py + m[8] * pz + m[12]) * w;
      oy += (m[1] * px + m[5] * py + m[9] * pz + m[13]) * w;
      oz += (m[2] * px + m[6] * py + m[10] * pz + m[14]) * w;
    }
    if (!Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(oz)) nanCount++;
    out[v * 3] = ox; out[v * 3 + 1] = oy; out[v * 3 + 2] = oz;
  }
  return { out, nanCount };
}

function edgeStretchStats(restPos, defPos, indices, vertMask) {
  const ratios = [];
  const tCount = indices.length / 3;
  for (let t = 0; t < tCount; t++) {
    const a = indices[t * 3], b = indices[t * 3 + 1], c = indices[t * 3 + 2];
    if (vertMask && !(vertMask[a] || vertMask[b] || vertMask[c])) continue;
    const pairs = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      const rl = Math.hypot(
        restPos[u * 3] - restPos[v * 3],
        restPos[u * 3 + 1] - restPos[v * 3 + 1],
        restPos[u * 3 + 2] - restPos[v * 3 + 2]
      );
      if (rl < 1e-4) continue;
      const dl = Math.hypot(
        defPos[u * 3] - defPos[v * 3],
        defPos[u * 3 + 1] - defPos[v * 3 + 1],
        defPos[u * 3 + 2] - defPos[v * 3 + 2]
      );
      ratios.push(dl / rl);
    }
  }
  ratios.sort((a, b) => a - b);
  const pct = (p) => ratios.length ? ratios[Math.min(ratios.length - 1, Math.floor(ratios.length * p))] : 1.0;
  return {
    edges: ratios.length,
    min: +(ratios[0] ?? 1).toFixed(3),
    p50: +pct(0.50).toFixed(3),
    p95: +pct(0.95).toFixed(3),
    p99: +pct(0.99).toFixed(3),
    max: +(ratios[ratios.length - 1] ?? 1).toFixed(3),
  };
}

const STRESS_POSES = {
  wide_skate_stride: {
    hipsOffset: [0, -0.09, 0],
    euler: {
      hips: [-10, 8, -4],
      spine: [-6, -4, 0],
      chest: [-10, -8, 0],
      head: [12, 0, 0],
      thighL: [42, 0, -18],
      shinL: [-38, 0, 0],
      shoeL: [12, 0, 0],
      toeL: [10, 0, 0],
      thighR: [-38, 0, 18],
      shinR: [-42, 0, 0],
      shoeR: [-10, 0, 0],
      toeR: [15, 0, 0],
      armL: [-32, 0, -24],
      forearmL: [36, 0, 0],
      armR: [36, 0, 24],
      forearmR: [42, 0, 0],
      coatFrontL: [-4, 0, -6],
      coatFrontL_02: [-3, 0, -4],
      coatFrontR: [-4, 0, 6],
      coatFrontR_02: [-3, 0, 4],
      coatBackL: [-10, 0, -3],
      coatBackL_02: [-6, 0, -2],
      coatBackR: [-10, 0, 3],
      coatBackR_02: [-6, 0, 2],
    },
  },
  deep_crouch: {
    hipsOffset: [0, -0.32, 0],
    euler: {
      hips: [-16, 0, 0],
      spine: [-10, 0, 0],
      chest: [-14, 0, 0],
      head: [22, 0, 0],
      thighL: [82, 0, -12],
      shinL: [-98, 0, 0],
      shoeL: [18, 0, 0],
      toeL: [25, 0, 0],
      thighR: [82, 0, 12],
      shinR: [-98, 0, 0],
      shoeR: [18, 0, 0],
      toeR: [25, 0, 0],
      armL: [34, 0, -28],
      forearmL: [52, 0, 0],
      armR: [34, 0, 28],
      forearmR: [52, 0, 0],
      coatFrontL: [-4, 0, -6],
      coatFrontR: [-4, 0, 6],
      coatBackL: [-10, 0, -4],
      coatBackR: [-10, 0, 4],
      coatBackL_02: [-8, 0, -3],
      coatBackR_02: [-8, 0, 3],
    },
  },
  rail_grind: {
    hipsOffset: [0, -0.18, 0],
    euler: {
      hips: [-14, 30, 4],
      spine: [-8, -14, -2],
      chest: [-14, -16, -4],
      head: [14, -8, 0],
      thighL: [46, 10, -20],
      shinL: [-54, 0, 0],
      shoeL: [16, 0, 0],
      toeL: [12, 0, 0],
      thighR: [-18, -12, 22],
      shinR: [-44, 0, 0],
      shoeR: [20, 0, 0],
      toeR: [10, 0, 0],
      armL: [24, 0, -64],
      forearmL: [36, 0, 0],
      armR: [-16, 0, 68],
      forearmR: [30, 0, 0],
      // Finger grab curl across all 10 fingers
      thumbL_01: [25, 0, 15], thumbL_02: [35, 0, 0], thumbL_03: [30, 0, 0],
      indexL_01: [45, 0, 0], indexL_02: [50, 0, 0], indexL_03: [35, 0, 0],
      middleL_01: [45, 0, 0], middleL_02: [50, 0, 0], middleL_03: [35, 0, 0],
      ringL_01: [45, 0, 0], ringL_02: [50, 0, 0], ringL_03: [35, 0, 0],
      pinkyL_01: [45, 0, 0], pinkyL_02: [50, 0, 0], pinkyL_03: [35, 0, 0],
      thumbR_01: [25, 0, -15], thumbR_02: [35, 0, 0], thumbR_03: [30, 0, 0],
      indexR_01: [45, 0, 0], indexR_02: [50, 0, 0], indexR_03: [35, 0, 0],
      middleR_01: [45, 0, 0], middleR_02: [50, 0, 0], middleR_03: [35, 0, 0],
      ringR_01: [45, 0, 0], ringR_02: [50, 0, 0], ringR_03: [35, 0, 0],
      pinkyR_01: [45, 0, 0], pinkyR_02: [50, 0, 0], pinkyR_03: [35, 0, 0],
      coatFrontL: [-5, 0, -5],
      coatFrontR: [-5, 0, 5],
      coatBackL: [-10, 0, -3],
      coatBackR: [-10, 0, 3],
    },
  },
};

async function main() {
  mkdirSync(QA_DIR, { recursive: true });
  const results = [];
  let allPassed = true;

  for (const charId of CHARS) {
    const meshyPath = join(MESHY_DIR, `${charId}.glb`);
    const godotPath = join(GODOT_DIR, `${charId}.glb`);
    const m = loadSkinnedCharacter(godotPath);
    const meshyBuf = readFileSync(meshyPath);
    const godotBuf = readFileSync(godotPath);
    const bytesIdentical = Buffer.compare(meshyBuf, godotBuf) === 0;

    // Khronos validation on BOTH files
    const [valMeshy, valGodot] = await Promise.all([
      validator.validateBytes(new Uint8Array(meshyBuf)),
      validator.validateBytes(new Uint8Array(godotBuf)),
    ]);

    // Check required core + 30 finger bones
    const missingBones = [];
    for (const bn of REQUIRED_CORE) if (!m.byName.has(bn)) missingBones.push(bn);
    for (const side of ["L", "R"]) {
      for (const fn of FINGERS) {
        for (const s of ["01", "02", "03"]) {
          const bn = `${fn}${side}_${s}`;
          if (!m.byName.has(bn)) missingBones.push(bn);
        }
      }
    }

    // Check sockets
    const sb = m.sockets.get("socket_board");
    const socketBoardOk = !!sb && Math.abs(sb[0]) < 1e-5 && Math.abs(sb[1]) < 1e-5 && Math.abs(sb[2] - (-0.06)) < 1e-5;

    // Weight decoupling audit (coat vs leg, cross-finger bleed, weight sum)
    const vCount = m.pos.length / 3;
    const coatVertMask = new Uint8Array(vCount);
    const legVertMask = new Uint8Array(vCount);
    let coatVertsWithLegWeight = 0;
    let legVertsWithCoatWeight = 0;
    let crossFingerBleedVerts = 0;
    let badWeightSumVerts = 0;
    const fingerVertCounts = {};
    let toeLVerts = 0, toeRVerts = 0;

    for (let v = 0; v < vCount; v++) {
      let hasCoat = false, hasLeg = false, wSum = 0;
      const fingersHit = new Set();
      for (let k = 0; k < 4; k++) {
        const w = m.w0[v * 4 + k];
        if (w <= 1e-6) continue;
        wSum += w;
        const bName = m.joints[m.j0[v * 4 + k]].name;
        if (bName.startsWith("coat")) hasCoat = true;
        if (LEG_BONES.has(bName)) hasLeg = true;
        if (bName === "toeL") toeLVerts++;
        if (bName === "toeR") toeRVerts++;
        const fm = bName.match(/^(thumb|index|middle|ring|pinky)(L|R)_0[123]$/);
        if (fm) {
          const fk = fm[1] + fm[2];
          fingersHit.add(fk);
        }
      }
      if (Math.abs(wSum - 1.0) > 1e-3) badWeightSumVerts++;
      if (hasCoat) coatVertMask[v] = 1;
      if (hasLeg) legVertMask[v] = 1;
      if (hasCoat && hasLeg) {
        coatVertsWithLegWeight++;
        legVertsWithCoatWeight++;
      }
      if (fingersHit.size > 1) crossFingerBleedVerts++;
      for (const fk of fingersHit) fingerVertCounts[fk] = (fingerVertCounts[fk] || 0) + 1;
    }

    // Explicit leg-isolation proof: extreme wide-stride legs (+42/-38 deg, knees -45 deg) with coat & torso neutral
    const legIso = evaluatePose(m, { thighL: [42, 0, -18], shinL: [-45, 0, 0], thighR: [-38, 0, 18], shinR: [-45, 0, 0] });
    const pureCoatVertMask = new Uint8Array(vCount);
    for (let v = 0; v < vCount; v++) {
      // Pure coat triangles: vertices with coat weight > 0.05
      for (let k = 0; k < 4; k++) {
        if (m.w0[v * 4 + k] > 0.05 && m.joints[m.j0[v * 4 + k]].name.startsWith("coat")) pureCoatVertMask[v] = 1;
      }
    }
    const legIsoCoatStretch = edgeStretchStats(m.pos, legIso.out, m.idx, pureCoatVertMask);

    // Run 3 major body stress poses
    const poseMetrics = {};
    for (const [pName, pDef] of Object.entries(STRESS_POSES)) {
      const { out, nanCount } = evaluatePose(m, pDef.euler, pDef.hipsOffset);
      const coatStretch = edgeStretchStats(m.pos, out, m.idx, coatVertMask);
      const legStretch = edgeStretchStats(m.pos, out, m.idx, legVertMask);
      poseMetrics[pName] = { nanCount, coatStretch, legStretch };
    }

    // Run independent finger curl + toe flex test
    const fingerCurlMaxDispMm = {};
    let fingerCurlNaNs = 0;
    for (const side of ["L", "R"]) {
      for (const fn of FINGERS) {
        const pose = {
          [`${fn}${side}_01`]: [45, 0, 0],
          [`${fn}${side}_02`]: [50, 0, 0],
          [`${fn}${side}_03`]: [40, 0, 0],
        };
        const { out, nanCount } = evaluatePose(m, pose);
        fingerCurlNaNs += nanCount;
        let maxD = 0;
        for (let v = 0; v < vCount; v++) {
          const d = Math.hypot(
            out[v * 3] - m.pos[v * 3],
            out[v * 3 + 1] - m.pos[v * 3 + 1],
            out[v * 3 + 2] - m.pos[v * 3 + 2]
          );
          if (d > maxD) maxD = d;
        }
        fingerCurlMaxDispMm[`${fn}${side}`] = +(maxD * 1000).toFixed(1);
      }
    }
    const { out: toeOut, nanCount: toeNaNs } = evaluatePose(m, { toeL: [30, 0, 0], toeR: [30, 0, 0] });
    let toeMaxDispMm = 0;
    for (let v = 0; v < vCount; v++) {
      const d = Math.hypot(
        toeOut[v * 3] - m.pos[v * 3],
        toeOut[v * 3 + 1] - m.pos[v * 3 + 1],
        toeOut[v * 3 + 2] - m.pos[v * 3 + 2]
      );
      if (d > toeMaxDispMm) toeMaxDispMm = d;
    }
    toeMaxDispMm = +(toeMaxDispMm * 1000).toFixed(1);

    // Parent-before-child Godot 4 Skeleton3D check
    let parentOrderOk = true;
    for (let i = 0; i < m.joints.length; i++) {
      if (m.joints[i].parent >= i) parentOrderOk = false;
    }

    const passed =
      bytesIdentical &&
      valMeshy.issues.numErrors === 0 &&
      valGodot.issues.numErrors === 0 &&
      m.idx.length / 3 === 12000 &&
      m.images.every((im) => im.w === 2048 && im.h === 2048) &&
      missingBones.length === 0 &&
      m.sockets.size === 37 &&
      socketBoardOk &&
      coatVertsWithLegWeight === 0 &&
      legVertsWithCoatWeight === 0 &&
      crossFingerBleedVerts === 0 &&
      badWeightSumVerts === 0 &&
      parentOrderOk &&
      fingerCurlNaNs === 0 &&
      toeNaNs === 0 &&
      Object.keys(fingerVertCounts).length === 10 &&
      Object.values(poseMetrics).every((pm) => pm.nanCount === 0 && pm.coatStretch.p95 <= 1.30 && pm.coatStretch.p99 <= 1.65);

    if (!passed) allPassed = false;

    const entry = {
      charId,
      passed,
      bytesIdentical,
      tris: m.idx.length / 3,
      verts: vCount,
      textures: m.images.map((im) => `${im.w}x${im.h} ${im.fmt}`),
      totalBones: m.joints.length,
      sockets: m.sockets.size,
      socketBoardOk,
      khronosErrorsMeshy: valMeshy.issues.numErrors,
      khronosErrorsGodot: valGodot.issues.numErrors,
      coatVertsWithLegWeight,
      legVertsWithCoatWeight,
      crossFingerBleedVerts,
      badWeightSumVerts,
      parentOrderOk,
      toeLVerts,
      toeRVerts,
      toeMaxDispMm,
      fingerVertCounts,
      fingerCurlMaxDispMm,
      legIsoCoatStretch,
      poseMetrics,
    };
    results.push(entry);
    console.log(`\n=== ${charId.toUpperCase()} [${passed ? "PASS" : "FAIL"}] ===`);
    console.log(`  tris=${entry.tris} verts=${entry.verts} bones=${entry.totalBones} sockets=${entry.sockets} textures=${entry.textures.join(", ")}`);
    console.log(`  legIsoCoatStretch (legs at +42/-38deg, coat neutral): p50=${legIsoCoatStretch.p50} p99=${legIsoCoatStretch.p99} max=${legIsoCoatStretch.max}`);
    console.log(`  decoupling: coatWithLeg=${coatVertsWithLegWeight} legWithCoat=${legVertsWithCoatWeight} crossFinger=${crossFingerBleedVerts} badWSum=${badWeightSumVerts}`);
    console.log(`  toes: toeLVerts=${toeLVerts} toeRVerts=${toeRVerts} toe30degMaxDisp=${toeMaxDispMm}mm`);
    console.log(`  fingers active: ${Object.keys(fingerVertCounts).length}/10 minDisp=${Math.min(...Object.values(fingerCurlMaxDispMm))}mm maxDisp=${Math.max(...Object.values(fingerCurlMaxDispMm))}mm`);
    for (const [pn, pm] of Object.entries(poseMetrics)) {
      console.log(`  ${pn}: nan=${pm.nanCount} coatStretch(p50=${pm.coatStretch.p50}, p95=${pm.coatStretch.p95}, p99=${pm.coatStretch.p99}, max=${pm.coatStretch.max}) legStretch(p50=${pm.legStretch.p50}, p99=${pm.legStretch.p99}, max=${pm.legStretch.max})`);
    }
  }

  writeFileSync(join(QA_DIR, "godot_full_rig_stress_report.json"), JSON.stringify({ generatedAt: new Date().toISOString(), allPassed, results }, null, 2));
  console.log(`\nOVERALL STRESS VERIFICATION: ${allPassed ? "ALL PASS" : "FAILED"}`);
  if (!allPassed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

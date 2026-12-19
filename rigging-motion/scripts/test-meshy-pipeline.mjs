#!/usr/bin/env node
// CyberSkate Pod 4 — Automated End-to-End Self-Test for Meshy Auto-Rigging Pipeline
// Generates realistic synthetic unrigged Meshy GLBs (with real embedded PNG PBR textures,
// UVs, normals, Meshy +Z orientation, arbitrary scale/offset) for Chrom, Blaze, Talia, Volt, Kira
// PLUS a synthetic pre-rigged Mixamo/Meshy GLB (Case B) for Chrom, runs the pipeline & verifies all checks.
import { writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import {
  RIGGING_ROOT,
  loadSpec,
  rigMeshyGlbBuffer,
  verifyRiggedGlb,
} from "./lib/meshy-rig-core.mjs";

// Minimal valid 2x2 RGBA PNG generator (pure Node, using zlib.deflateSync)
function makePng2x2(rgba = [0, 240, 255, 255]) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type, "ascii");
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.from([
    0, ...rgba, ...rgba,
    0, ...rgba, ...rgba,
  ]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// Generate a realistic multi-part humanoid mesh (torso, head, arms, legs, shoes) in Meshy +Z orientation,
// with arbitrary scale (~2.15x) and non-zero offset (0.4, -0.85, 0.3) + UVs + normals + embedded PNG texture.
function buildSyntheticMeshyGlb({ preRigged = false, color = [40, 220, 255, 255] } = {}) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const joints = [];
  const weights = [];

  const SCALE = 2.15;
  const OX = 0.4, OY = -0.85, OZ = 0.3;

  function addBox(cx, cy, cz, hx, hy, hz, jointIdx = 0) {
    // Transform from canonical (-Z forward, Y up) into Meshy (+Z forward = 180 deg Y) + arbitrary scale/offset
    const toMeshy = (x, y, z) => [(-x) * SCALE + OX, y * SCALE + OY, (-z) * SCALE + OZ];
    const faces = [
      { n: [0, 0, 1], c: [[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]] },
      { n: [0, 0,-1], c: [[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]] },
      { n: [1, 0, 0], c: [[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]] },
      { n: [-1,0, 0], c: [[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]] },
      { n: [0, 1, 0], c: [[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]] },
      { n: [0,-1, 0], c: [[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]] },
    ];
    for (const f of faces) {
      const base = pos.length / 3;
      const uvs = [[0,0],[1,0],[1,1],[0,1]];
      for (let k = 0; k < 4; k++) {
        const [sx, sy, sz] = f.c[k];
        const p = toMeshy(cx + sx * hx, cy + sy * hy, cz + sz * hz);
        pos.push(...p);
        norm.push(-f.n[0], f.n[1], -f.n[2]);
        uv.push(...uvs[k]);
        if (preRigged) {
          joints.push(jointIdx, 0, 0, 0);
          weights.push(1, 0, 0, 0);
        }
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  // Build humanoid silhouette in canonical meters (height 1.75m: soles y=0, head top y=1.75)
  // Mixamo joint indices when preRigged: 0:Hips, 1:Spine2, 2:Head, 3:LeftArm, 4:LeftForeArm, 5:RightArm, 6:RightForeArm, 7:LeftUpLeg, 8:LeftLeg, 9:LeftFoot, 10:RightUpLeg, 11:RightLeg, 12:RightFoot
  addBox(0, 0.88, 0, 0.16, 0.10, 0.11, 0);       // pelvis/hips
  addBox(0, 1.18, 0, 0.18, 0.22, 0.12, 1);       // chest/torso
  addBox(0, 1.59, 0, 0.11, 0.16, 0.11, 2);       // head (top at 1.75)
  // Left arm (-X) & Right arm (+X)
  addBox(-0.36, 1.15, -0.02, 0.05, 0.16, 0.05, 3);
  addBox(-0.36, 0.84, -0.02, 0.04, 0.15, 0.04, 4);
  addBox(0.36, 1.15, -0.02, 0.05, 0.16, 0.05, 5);
  addBox(0.36, 0.84, -0.02, 0.04, 0.15, 0.04, 6);
  // Left leg (-X) & Right leg (+X)
  addBox(-0.12, 0.60, 0, 0.07, 0.20, 0.07, 7);
  addBox(-0.12, 0.24, 0, 0.055, 0.18, 0.055, 8);
  addBox(-0.12, 0.04, -0.05, 0.06, 0.04, 0.11, 9); // sole at y=0.00
  addBox(0.12, 0.60, 0, 0.07, 0.20, 0.07, 10);
  addBox(0.12, 0.24, 0, 0.055, 0.18, 0.055, 11);
  addBox(0.12, 0.04, -0.05, 0.06, 0.04, 0.11, 12); // sole at y=0.00

  const chunks = [];
  let byteLen = 0;
  const bvs = [];
  const accs = [];
  const addBuf = (u8, target) => {
    const pad = (4 - (byteLen % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); byteLen += pad; }
    chunks.push(u8);
    const bv = { buffer: 0, byteOffset: byteLen, byteLength: u8.byteLength };
    if (target) bv.target = target;
    byteLen += u8.byteLength;
    bvs.push(bv);
    return bvs.length - 1;
  };
  const addAcc = (typed, compType, type, count, target, minmax = false) => {
    const bv = addBuf(new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength), target);
    const acc = { bufferView: bv, componentType: compType, count, type };
    if (minmax) {
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
        const v = typed[i * 3 + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v;
      }
      acc.min = min.map(Math.fround); acc.max = max.map(Math.fround);
    }
    accs.push(acc);
    return accs.length - 1;
  };

  const vCount = pos.length / 3;
  const pAcc = addAcc(new Float32Array(pos), 5126, "VEC3", vCount, 34962, true);
  const nAcc = addAcc(new Float32Array(norm), 5126, "VEC3", vCount, 34962, false);
  const uAcc = addAcc(new Float32Array(uv), 5126, "VEC2", vCount, 34962, false);
  const iAcc = addAcc(new Uint16Array(idx), 5123, "SCALAR", idx.length, 34963, false);

  const pngBytes = makePng2x2(color);
  const imgBv = addBuf(new Uint8Array(pngBytes), undefined);

  const attrs = { POSITION: pAcc, NORMAL: nAcc, TEXCOORD_0: uAcc };
  const nodes = [];
  let skins;
  if (preRigged) {
    attrs.JOINTS_0 = addAcc(new Uint16Array(joints), 5123, "VEC4", vCount, 34962, false);
    attrs.WEIGHTS_0 = addAcc(new Float32Array(weights), 5126, "VEC4", vCount, 34962, false);
    const mixamoNames = [
      "mixamorig:Hips", "mixamorig:Spine2", "mixamorig:Head",
      "mixamorig:LeftArm", "mixamorig:LeftForeArm",
      "mixamorig:RightArm", "mixamorig:RightForeArm",
      "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot",
      "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot",
    ];
    mixamoNames.forEach((n) => nodes.push({ name: n }));
    nodes.push({ name: "meshy_prerigged_mesh", mesh: 0, skin: 0 });
    skins = [{ joints: mixamoNames.map((_, i) => i) }];
  } else {
    nodes.push({ name: "meshy_static_mesh", mesh: 0 });
  }

  const pad = (4 - (byteLen % 4)) % 4;
  if (pad) { chunks.push(new Uint8Array(pad)); byteLen += pad; }

  const json = {
    asset: { version: "2.0", generator: "synthetic-meshy-test" },
    scene: 0,
    scenes: [{ nodes: preRigged ? [0, nodes.length - 1] : [0] }],
    nodes,
    meshes: [{ name: "meshy_character", primitives: [{ attributes: attrs, indices: iAcc, material: 0, mode: 4 }] }],
    materials: [{
      name: "meshy_pbr_mat",
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.1, roughnessFactor: 0.65 },
    }],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987 }],
    images: [{ bufferView: imgBv, mimeType: "image/png" }],
    ...(skins ? { skins } : {}),
    buffers: [{ byteLength: byteLen }],
    bufferViews: bvs,
    accessors: accs,
  };

  let js = Buffer.from(JSON.stringify(json), "utf8");
  const jpad = (4 - (js.length % 4)) % 4;
  if (jpad) js = Buffer.concat([js, Buffer.alloc(jpad, 0x20)]);
  const bin = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
  const total = 12 + 8 + js.length + 8 + bin.length;
  const hdr = Buffer.alloc(12); hdr.writeUInt32LE(0x46546c67, 0); hdr.writeUInt32LE(2, 4); hdr.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([hdr, jh, js, bh, bin]);
}

async function run() {
  const spec = loadSpec();
  const tmpDir = join(RIGGING_ROOT, "qa", "_meshy_selftest_tmp");
  mkdirSync(tmpDir, { recursive: true });

  const testCases = [
    { id: "chrom", preRigged: false, color: [0, 240, 255, 255] },
    { id: "blaze", preRigged: false, color: [255, 90, 20, 255] },
    { id: "talia", preRigged: false, color: [230, 50, 180, 255] },
    { id: "volt",  preRigged: false, color: [255, 230, 0, 255] },
    { id: "kira",  preRigged: false, color: [160, 80, 255, 255] },
    { id: "chrom", preRigged: true,  color: [0, 240, 255, 255], label: "chrom (Case B pre-rigged Mixamo)" },
  ];

  let totalChecks = 0, totalPass = 0, totalFail = 0;

  for (const tc of testCases) {
    const label = tc.label || `${tc.id} (Case A static Meshy)`;
    const rawGlb = buildSyntheticMeshyGlb({ preRigged: tc.preRigged, color: tc.color });
    const { glb, summary } = rigMeshyGlbBuffer(rawGlb, { spec, character: tc.id, facing: "+z" });
    const outFile = join(tmpDir, `${tc.id}_${tc.preRigged ? "caseB" : "caseA"}.glb`);
    writeFileSync(outFile, glb);

    const ver = await verifyRiggedGlb(glb, tc.id, { spec, expectTextures: 1 });
    totalChecks += ver.totalChecks;
    totalPass += ver.passCount;
    totalFail += ver.failCount;

    console.log(
      `[${ver.passed ? "PASS" : "FAIL"}] ${label} | mode=${summary.mode} | bones=${summary.boneCount} | sockets=${summary.socketCount} | height=${ver.stats.heightM}m | khronosErr=${ver.stats.khronosErrors} | checks=${ver.passCount}/${ver.totalChecks}`
    );
    if (!ver.passed) {
      for (const c of ver.checks.filter((x) => !x.pass)) {
        console.error(`   FAIL ${c.name}: ${c.detail}`);
      }
    }
  }

  // Also test CLI end-to-end on one synthetic file
  const cliIn = join(tmpDir, "chrom_cli_in.glb");
  const cliOut = join(tmpDir, "chrom_cli_out.glb");
  writeFileSync(cliIn, buildSyntheticMeshyGlb({ preRigged: false }));
  const cliStdout = execFileSync(
    process.execPath,
    [
      join(RIGGING_ROOT, "scripts", "rig-meshy-character.mjs"),
      "--character", "chrom",
      "--in", cliIn,
      "--out", cliOut,
      "--no-backup",
      "--report-dir", join(RIGGING_ROOT, "qa"),
    ],
    { encoding: "utf8" }
  );
  console.log("--- CLI E2E Output ---\n" + cliStdout.trim());

  // Clean up temporary synthetic GLBs
  if (existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\nSelf-test complete: ${totalPass}/${totalChecks} checks passed, ${totalFail} failed.`);
  process.exit(totalFail === 0 ? 0 : 1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

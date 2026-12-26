#!/usr/bin/env node
// End-to-end synthetic Kira parity, deformation and locked-hero tests for 4a8c29d.
import fs from "node:fs";
import os from "node:os";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import * as THREE from "three";
import { GlbWriter, parseGlbFull } from "./lib/meshy-rig-core.mjs";
import { loadContract, rigAlphaGlbBuffer } from "./lib/meshy-alpha-rig.mjs";
import { verifyAlphaGlb, verifyGodot } from "./lib/alpha-rig-verify.mjs";
import { LOCKED_HEROES, assertUnlocked } from "./lib/locked-heroes.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const rigRoot = resolve(here, "..");
const root = resolve(rigRoot, "..");
const cli = join(here, "rig-meshy-character.mjs");
const tmp = fs.mkdtempSync(join(os.tmpdir(), "cyberskate-kira-test-"));
const contract = loadContract();
const hash = p => createHash("sha256").update(fs.readFileSync(p)).digest("hex");
let assertions = 0;
function ok(value, message) { assert.ok(value, message); assertions++; }

function heroFiles() {
  const files = [];
  for (const dir of ["godot/assets/models/characters", "models/meshy", "models/characters", "models/characters/_procedural_backup", "unity/Assets/StreamingAssets/characters"]) {
    for (const id of LOCKED_HEROES) {
      const p = join(root, dir, id + ".glb");
      if (fs.existsSync(p)) files.push(p);
    }
  }
  return files;
}

function syntheticKira() {
  const writer = new GlbWriter();
  const j = writer.json;
  j.materials = [{ name: "synthetic_pbr", pbrMetallicRoughness: { baseColorFactor: [.2, .7, .8, 1], metallicFactor: 0, roughnessFactor: .7 } }];
  const roots = [];

  // Build in canonical character space, then convert to a scaled, offset Meshy +Z source.
  function part(name, geometry, center, direction = null) {
    const g = geometry.index ? geometry : geometry;
    const q = direction ? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize()) : new THREE.Quaternion();
    const pos = [], nor = [], uv = [];
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i).applyQuaternion(q).add(center);
      const nn = new THREE.Vector3().fromBufferAttribute(n, i).applyQuaternion(q);
      pos.push(-v.x * 2 + .4, v.y * 2 - .7, -v.z * 2 + .3);
      nor.push(-nn.x, nn.y, -nn.z);
      uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
    }
    const indices = g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
    const primitive = {
      attributes: {
        POSITION: writer.addAccessor(new Float32Array(pos), 5126, "VEC3", p.count, 34962, true),
        NORMAL: writer.addAccessor(new Float32Array(nor), 5126, "VEC3", p.count, 34962, false),
        TEXCOORD_0: writer.addAccessor(new Float32Array(uv), 5126, "VEC2", p.count, 34962, false),
      },
      indices: writer.addAccessor(indices, 5125, "SCALAR", indices.length, 34963, false),
      material: 0, mode: 4,
    };
    const mesh = j.meshes.push({ name, primitives: [primitive] }) - 1;
    roots.push(j.nodes.push({ name, mesh }) - 1);
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  function ellipsoid(name, c, scale) {
    const g = new THREE.SphereGeometry(1, 16, 12);
    g.scale(...scale);
    part(name, g, V(...c));
  }
  function limb(name, a, b, radius) {
    const A = V(...a), B = V(...b);
    const length = A.distanceTo(B);
    part(name, new THREE.CylinderGeometry(radius, radius, length, 12, Math.max(4, Math.ceil(length / .025))), A.clone().add(B).multiplyScalar(.5), B.clone().sub(A));
  }
  function box(name, c, size) {
    part(name, new THREE.BoxGeometry(...size, 6, 12, 3), V(...c));
  }

  ellipsoid("body_pelvis", [0, .94, 0], [.16, .13, .10]);
  ellipsoid("body_shirt", [0, 1.20, 0], [.17, .25, .11]);
  limb("body_neck", [0, 1.40, 0], [0, 1.51, 0], .045);
  ellipsoid("body_head", [0, 1.61, 0], [.10, .14, .10]);

  for (const sign of [1, -1]) {
    const side = sign > 0 ? "left" : "right";
    limb("body_arm_" + side, [sign * .19, 1.38, 0], [sign * .29, 1.11, 0], .052);
    limb("body_forearm_" + side, [sign * .29, 1.11, 0], [sign * .36, .91, 0], .043);
    box("body_hand_" + side, [sign * .385, .825, 0], [.105, .18, .035]);
    limb("body_pants_" + side, [sign * .09, .91, 0], [sign * .12, .51, 0], .065);
    limb("body_pants_lower_" + side, [sign * .12, .51, 0], [sign * .13, .14, 0], .052);
    box("skates_" + side, [sign * .13, .075, -.045], [.10, .15, .25]);
    box("coat_front_" + side, [sign * .235, .72, -.13], [.10, .66, .018]);
    box("coat_back_" + side, [sign * .12, .72, .15], [.20, .66, .018]);
  }
  j.scenes = [{ nodes: roots }];
  j.scene = 0;
  return writer.toGlb();
}

function run(args) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: rigRoot, encoding: "utf8", timeout: 120000, maxBuffer: 10 * 1024 * 1024 });
}

try {
  const before = new Map(heroFiles().map(p => [p, hash(p)]));
  const inputDir = join(tmp, "input"), outputDir = join(tmp, "output"), reports = join(tmp, "reports");
  fs.mkdirSync(inputDir);
  const input = syntheticKira();
  const inputPath = join(inputDir, "kira.glb");
  fs.writeFileSync(inputPath, input);

  const result = run(["--character", "kira", "--in", inputPath, "--output-dir", outputDir, "--coat", "long", "--report-dir", reports]);
  if (result.status !== 0) console.error(result.stdout, result.stderr);
  ok(result.status === 0, "Synthetic Kira CLI pipeline succeeds");
  const outputPath = join(outputDir, "kira.glb");
  const output = fs.readFileSync(outputPath);
  const report = JSON.parse(fs.readFileSync(join(reports, "meshy_alpha_rig_report.json"), "utf8"));
  const v = await verifyAlphaGlb(output, { contract, requireAllFingers: true, inputTriangles: report.results[0].summary.inputTriangles });
  if (!v.passed) console.error(v.checks.filter(c => !c.pass));
  ok(v.passed, "Synthetic Kira passes all parity and stress checks");
  ok(v.khronosErrors === 0, "Khronos reports zero errors");
  ok(Object.values(v.bleed).every(n => n === 0), "No weight bleed");
  ok(report.results[0].godot?.passed, "Headless Godot loads and animates Kira");

  const { json: g } = parseGlbFull(output);
  const names = g.skins[0].joints.map(i => g.nodes[i].name);
  ok(names.length === 65, "65 deform bones");
  ok(names.filter(n => n.startsWith("coat")).length === 8, "Eight coat bones");
  ok(names.filter(n => n.startsWith("finger")).length === 30, "Thirty finger bones");
  ok(g.extras.cyberskate.forward === "-Z", "Meshy +Z converted to -Z");
  for (const slot of ["skates", "jackets", "hoodies", "shirts", "pants", "glasses", "shades", "jewelry"]) {
    ok(contract.wardrobe.slots[slot], "Wardrobe slot " + slot);
    for (const s of contract.wardrobe.slots[slot].sockets) ok(g.nodes.some(n => n.name === s), "Wardrobe socket " + s);
  }

  // Reprocessing an already normalized character must not turn it around again.
  const again = rigAlphaGlbBuffer(output, { character: "kira", coat: "long" });
  ok(again.summary.normInfo.resolvedFacing === "-z", "Normalized output retains forward direction");

  for (const id of LOCKED_HEROES) {
    const r = run(["--character", id, "--in", inputPath, "--output-dir", outputDir, "--skip-godot", "--report-dir", reports]);
    ok(r.status !== 0 && /Refusing/.test(r.stderr), "Explicit locked hero refused: " + id);
    ok(!fs.existsSync(join(outputDir, id + ".glb")), "No locked output created: " + id);
  }
  const upper = run(["--character", "CHROM", "--in", inputPath, "--out", join(outputDir, "upper.glb")]);
  ok(upper.status !== 0 && /Refusing/.test(upper.stderr), "Locked names are case-insensitive");
  const disguised = run(["--character", "kira", "--in", inputPath, "--out", join(root, "godot/assets/models/characters/chrom.glb")]);
  ok(disguised.status !== 0 && /Refusing/.test(disguised.stderr), "Custom output cannot overwrite a locked hero");
  const link = join(tmp, "alias.glb");
  fs.symlinkSync(join(root, "godot/assets/models/characters/volt.glb"), link);
  const linked = run(["--character", "kira", "--in", inputPath, "--out", link]);
  ok(linked.status !== 0 && /Refusing/.test(linked.stderr), "Symlink to locked hero refused");

  // The override is checked without writing any hero asset.
  assert.doesNotThrow(() => assertUnlocked("chrom", [join(outputDir, "chrom.glb")], true));
  assertions++;

  fs.writeFileSync(join(inputDir, "chrom.glb"), input);
  const batchOut = join(tmp, "batch");
  const batch = run(["--all", "--meshy-dir", inputDir, "--output-dir", batchOut, "--coat", "long", "--skip-godot", "--report-dir", join(tmp, "batch-reports")]);
  if (batch.status !== 0) console.error(batch.stdout, batch.stderr);
  ok(batch.status === 0, "Batch processes new characters");
  ok(fs.existsSync(join(batchOut, "kira.glb")) && !fs.existsSync(join(batchOut, "chrom.glb")), "Batch skips locked heroes");

  const legacy = spawnSync(process.execPath, [join(here, "rig-godot-full-characters.mjs"), "--character", "blaze", "--in", inputPath, "--output-dir", outputDir], { encoding: "utf8" });
  ok(legacy.status !== 0 && /Refusing/.test(legacy.stderr), "Legacy batch entry point is guarded");

  // Ensure the verifier actually detects cross-region weight contamination.
  const corrupted = Buffer.from(output);
  {
    const { json, bin } = parseGlbFull(corrupted);
    const pr = json.meshes[0].primitives.find(p => p.extras?.cyberskateRole === "jacket");
    const ja = json.accessors[pr.attributes.JOINTS_0], wa = json.accessors[pr.attributes.WEIGHTS_0];
    const jv = json.bufferViews[ja.bufferView], wv = json.bufferViews[wa.bufferView];
    const jo = (jv.byteOffset || 0) + (ja.byteOffset || 0), wo = (wv.byteOffset || 0) + (wa.byteOffset || 0);
    bin.writeUInt16LE(names.indexOf("coatFrontL01"), jo);
    bin.writeUInt16LE(names.indexOf("LeftUpLeg"), jo + 2);
    for (let k = 0; k < 4; k++) bin.writeFloatLE(k < 2 ? .5 : 0, wo + k * 4);
  }
  const bad = await verifyAlphaGlb(corrupted, { contract });
  ok(!bad.passed && bad.bleed.coatLeg > 0, "Verifier detects injected coat-to-leg bleed");

  const refs = LOCKED_HEROES.map(id => join(root, contract.references[id].path));
  const referenceGodot = verifyGodot(refs, { contract, checkSockets: false });
  if (!referenceGodot.passed) console.error(referenceGodot);
  ok(referenceGodot.passed, "All four unchanged reference heroes load and animate in Godot");

  for (const [p, h] of before) ok(hash(p) === h, "Hero unchanged: " + p);

  const summary = {
    generatedAt: new Date().toISOString(), baselineCommit: "4a8c29d", passed: true,
    assertions, syntheticKira: {
      checks: v.passCount + "/" + v.totalChecks, bleed: v.bleed,
      activeFingers: v.activeFingers, triangles: v.triangles,
      khronosErrors: v.khronosErrors, khronosWarnings: v.khronosWarnings,
      stress: v.stress, godot: report.results[0].godot.results.map(r => ({ ...r, path: "synthetic/kira.glb" })),
    },
    referenceGodot: referenceGodot.results.map(r => ({ ...r, path: r.path.slice(root.length + 1) })),
    protectedHeroFiles: before.size,
  };
  fs.mkdirSync(join(rigRoot, "qa"), { recursive: true });
  fs.writeFileSync(join(rigRoot, "qa", "kira_synthetic_parity_report.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(`PASS: ${assertions} assertions; synthetic Kira ${v.passCount}/${v.totalChecks} checks; Khronos errors=${v.khronosErrors}; Godot 4.3 passed.`);
} catch (err) {
  console.error(err.stack || err);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

#!/usr/bin/env node
// Automated Meshy rigging for new CyberSkate characters, locked to 4a8c29d.
import fs from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertUnlocked, isLockedCharacter } from "./lib/locked-heroes.mjs";

const RIGGING_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = resolve(RIGGING_ROOT, "..");

function help() {
  console.log(`CyberSkate Meshy auto-rigger — 4a8c29d Godot 4 / Unity contract

Usage:
  npm run rig:meshy -- --character kira [options]
  npm run rig:meshy -- --all [options]

Options:
  --character <id>          New character id; future ids require --height
  --all                     Rig all discovered new characters; skip locked heroes
  --in <path>               Explicit input GLB (single character only)
  --meshy-dir <dir>         Input directory (default: meshy/processed, outputs, inputs)
  --out <path>              Write only this output GLB (single character only)
  --output-dir <dir>        Write only <dir>/<id>.glb (single or batch)
  --facing <axis>           +z (Meshy default), -z, +x, -x, auto
  --height <meters>         Target height; defaults to skeleton-spec.json
  --coat <mode>             auto, long, short, none (default: auto)
  --template <hero>         Reference rest axes: chrom, blaze, talia, volt
  --joints <path>           JSON joint overrides in normalized output meters
  --no-texture-segmentation Use geometry and mesh connectivity only
  --no-fit-joints           Use standard anatomical joint positions
  --no-unity                Do not mirror default output to Unity StreamingAssets
  --skip-godot              Skip headless Godot verification
  --report-dir <dir>        Verification report directory (default: rigging-motion/qa)
  --allow-overwrite-locked  Explicitly permit rigging chrom, blaze, talia or volt
  -h, --help                Show help

Default outputs:
  models/meshy/<id>.glb
  godot/assets/models/characters/<id>.glb
  unity/Assets/StreamingAssets/characters/<id>.glb
`);
}

function parse(argv) {
  const o = { allow: false, coat: "auto", fit: true, unity: true, godot: true };
  const values = {
    "--character": "character", "--in": "in", "--meshy-dir": "meshyDir", "--out": "out",
    "--output-dir": "outputDir", "--facing": "facing", "--height": "height", "--coat": "coat",
    "--template": "template", "--joints": "joints", "--report-dir": "reportDir",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a in values) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith("--")) throw new Error("Missing value for " + a);
      o[values[a]] = argv[++i];
    } else if (a === "--all") o.all = true;
    else if (a === "--allow-overwrite-locked") o.allow = true;
    else if (a === "--no-fit-joints") o.fit = false;
    else if (a === "--no-texture-segmentation") o.texture = false;
    else if (a === "--no-unity") o.unity = false;
    else if (a === "--skip-godot") o.godot = false;
    else if (a === "--force-auto-skin" || a === "--no-backup" || a === "--no-sync-webdemo") { /* compatibility: always auto-skin; no extra mirrors */ }
    else if (a === "-h" || a === "--help") o.help = true;
    else throw new Error("Unknown argument: " + a);
  }
  if (o.character) o.character = o.character.toLowerCase();
  return o;
}

function discover(o) {
  const dirs = o.meshyDir ? [resolve(o.meshyDir)] :
    [join(ROOT, "meshy", "processed"), join(ROOT, "meshy", "outputs"), join(ROOT, "meshy", "inputs")];
  const found = new Map();
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).sort()) {
      if (!f.toLowerCase().endsWith(".glb")) continue;
      const id = f.slice(0, -4).toLowerCase();
      if (!/^[a-z][a-z0-9_-]*$/.test(id)) continue;
      const path = join(dir, f);
      if (!fs.statSync(path).isFile()) continue;
      if (!found.has(id)) found.set(id, path);
      else if (!o.meshyDir && dir === join(ROOT, "meshy", "outputs")) {
        // A newer raw delivery supersedes an older processed copy.
        const previous = found.get(id);
        if (fs.statSync(path).mtimeMs > fs.statSync(previous).mtimeMs) found.set(id, path);
      }
    }
  }
  return found;
}

function atomicWrite(path, data) {
  fs.mkdirSync(dirname(path), { recursive: true });
  const tmp = join(dirname(path), "." + basename(path) + "." + process.pid + ".tmp");
  try {
    fs.writeFileSync(tmp, data, { flag: "wx" });
    fs.renameSync(tmp, path);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

async function main() {
  const o = parse(process.argv.slice(2));
  if (o.help) { help(); return; }
  if (!!o.character === !!o.all) { help(); throw new Error("Specify exactly one of --character or --all."); }
  if (o.all && (o.in || o.out)) throw new Error("--in and --out require a single --character.");
  if (o.out && o.outputDir) throw new Error("Use either --out or --output-dir, not both.");

  // Refuse locked characters before reading inputs or creating any files.
  if (o.character) assertUnlocked(o.character, o.out ? [o.out] : [], o.allow);

  const { loadContract, rigAlphaGlbBuffer } = await import("./lib/meshy-alpha-rig.mjs");
  const { loadSpec } = await import("./lib/meshy-rig-core.mjs");
  const { verifyAlphaGlb, verifyGodot } = await import("./lib/alpha-rig-verify.mjs");
  const contract = loadContract();
  const spec = loadSpec();
  const found = discover(o);
  const ids = o.all ? [...found.keys()] : [o.character];
  const jobs = [];

  for (const id of ids) {
    if (!/^[a-z][a-z0-9_-]*$/.test(id)) throw new Error("Invalid character id: " + id);
    if (o.all && isLockedCharacter(id) && !o.allow) {
      console.warn(`[skip] ${id}: locked 4a8c29d hero; use --allow-overwrite-locked to override.`);
      continue;
    }
    if (o.all && /(^|_)(lod|preview)(_|$)/i.test(id)) {
      console.warn(`[skip] ${id}: LOD/preview file; full-quality models only.`);
      continue;
    }
    const def = spec.characters.find(c => c.id === id);
    if (o.all && !def && o.height === undefined) {
      console.warn(`[skip] ${id}: not in roster; rig individually with --character ${id} --height <meters>.`);
      continue;
    }
    const input = o.in ? resolve(o.in) : found.get(id);
    if (!input || !fs.existsSync(input)) {
      throw new Error(`Input GLB not found for '${id}'. Expected meshy/processed/${id}.glb, meshy/outputs/${id}.glb or meshy/inputs/${id}.glb.`);
    }
    let outputs;
    if (o.out) outputs = [resolve(o.out)];
    else if (o.outputDir) outputs = [resolve(o.outputDir, id + ".glb")];
    else {
      outputs = [
        join(ROOT, "models", "meshy", id + ".glb"),
        join(ROOT, "godot", "assets", "models", "characters", id + ".glb"),
      ];
      if (o.unity) outputs.push(join(ROOT, "unity", "Assets", "StreamingAssets", "characters", id + ".glb"));
    }
    assertUnlocked(id, outputs, o.allow);
    for (const out of outputs) {
      if (!out.toLowerCase().endsWith(".glb")) throw new Error("Output must be a .glb file: " + out);
      if (fs.realpathSync(input) === (fs.existsSync(out) ? fs.realpathSync(out) : resolve(out))) {
        throw new Error("Refusing to overwrite input GLB: " + input);
      }
    }
    const heightM = o.height !== undefined ? Number(o.height) : def?.proportions?.heightM;
    if (!(heightM > 0 && Number.isFinite(heightM))) throw new Error(`Character '${id}' needs --height <meters>.`);
    jobs.push({ id, input, outputs, heightM });
  }

  if (!jobs.length) {
    if (o.meshyDir && !fs.existsSync(resolve(o.meshyDir))) throw new Error("Meshy input directory not found: " + o.meshyDir);
    console.log("No unlocked new-character GLBs found. Nothing written.");
    return;
  }

  const joints = o.joints ? JSON.parse(fs.readFileSync(resolve(o.joints), "utf8")) : undefined;
  const reportDir = resolve(o.reportDir || join(RIGGING_ROOT, "qa"));
  const records = [];
  const os = await import("node:os");
  const temp = fs.mkdtempSync(join(os.tmpdir(), "cyberskate-rig-"));
  let failed = false;
  try {
    for (const job of jobs) {
      const { glb, summary } = rigAlphaGlbBuffer(fs.readFileSync(job.input), {
        contract, spec, character: job.id, allowOverwriteLocked: o.allow, facing: o.facing || "auto-source",
        heightM: job.heightM, coat: o.coat, template: o.template, joints, fitJoints: o.fit, textureSegmentation: o.texture !== false,
      });
      const verification = await verifyAlphaGlb(glb, { contract, inputTriangles: summary.inputTriangles, allowNoCoat: o.coat === "none" });
      let godot = null;
      if (verification.passed && o.godot) {
        const staged = join(temp, job.id + ".glb");
        fs.writeFileSync(staged, glb);
        godot = verifyGodot([staged], { contract });
      }
      const passed = verification.passed && (!godot || godot.passed);
      if (passed) {
        // Recheck immediately before publishing.
        assertUnlocked(job.id, job.outputs, o.allow);
        for (const out of job.outputs) atomicWrite(out, glb);
      } else failed = true;

      console.log(`[${passed ? "PASS" : "FAIL"}] ${job.id} | ${summary.boneCount} bones | ${summary.socketCount} sockets | ${summary.outputTriangles} triangles | ${verification.passCount}/${verification.totalChecks} checks | Khronos errors=${verification.khronosErrors} | Godot=${godot ? (godot.passed ? "PASS" : "FAIL") : "SKIPPED"}`);
      if (passed) for (const out of job.outputs) console.log("  wrote " + out);
      else {
        for (const c of verification.checks.filter(c => !c.pass)) console.error(`  FAIL ${c.name}: ${c.detail}`);
        if (godot && !godot.passed) console.error(JSON.stringify(godot, null, 2));
        console.error("  No output published for " + job.id);
      }
      if (godot) for (const r of godot.results) r.path = job.outputs[0];
      records.push({ character: job.id, input: job.input, outputs: passed ? job.outputs : [], passed, summary, verification, godot });
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  const report = { generatedAt: new Date().toISOString(), baselineCommit: "4a8c29d", passed: !failed, results: records };
  atomicWrite(join(reportDir, "meshy_alpha_rig_report.json"), JSON.stringify(report, null, 2) + "\n");
  const lines = [
    "# Meshy Auto-Rigging Report — 4a8c29d Contract", "",
    `Generated: ${report.generatedAt}`, "",
    "| Character | Bones | Sockets | Triangles | Checks | Khronos errors | Godot | Result |",
    "|---|---:|---:|---:|---:|---:|---|---|",
    ...records.map(r => `| ${r.character} | ${r.summary.boneCount} | ${r.summary.socketCount} | ${r.summary.outputTriangles} | ${r.verification.passCount}/${r.verification.totalChecks} | ${r.verification.khronosErrors} | ${r.godot ? (r.godot.passed ? "PASS" : "FAIL") : "SKIPPED"} | ${r.passed ? "PASS" : "FAIL"} |`),
    "",
  ];
  atomicWrite(join(reportDir, "meshy_alpha_rig_report.md"), lines.join("\n"));
  console.log("QA report: " + join(reportDir, "meshy_alpha_rig_report.md"));
  if (failed) process.exitCode = 1;
}

main().catch(err => {
  console.error(err.message || err);
  process.exitCode = 1;
});

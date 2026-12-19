#!/usr/bin/env node
// CyberSkate Pod 4 — Automated Meshy Image-to-3D GLB Retargeting, Auto-Rigging & QA CLI
// Usage:
//   node scripts/rig-meshy-character.mjs --character chrom
//   node scripts/rig-meshy-character.mjs --all
//   node scripts/rig-meshy-character.mjs --character blaze --in /path/to/raw.glb --out /path/to/blaze.glb
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import {
  RIGGING_ROOT,
  loadSpec,
  rigMeshyGlbBuffer,
  verifyRiggedGlb,
} from "./lib/meshy-rig-core.mjs";

const CYBERSKATE_ROOT = resolve(RIGGING_ROOT, "..");
const DEFAULT_MESHY_DIR = join(CYBERSKATE_ROOT, "meshy", "outputs");
const DEFAULT_MODELS_DIR = join(CYBERSKATE_ROOT, "models", "characters");
const DEFAULT_MESHY_DROPIN_DIR = join(CYBERSKATE_ROOT, "models", "meshy");
const DEFAULT_WEBDEMO_DIST_MODELS = join(CYBERSKATE_ROOT, "code", "WebDemo", "dist", "models");
const DEFAULT_BACKUP_DIR = join(DEFAULT_MODELS_DIR, "_procedural_backup");
const DEFAULT_REPORT_DIR = join(RIGGING_ROOT, "qa");

function printHelp() {
  console.log(`CyberSkate Meshy GLB Auto-Rigging & Verification Pipeline

Usage:
  npm run rig:meshy -- --character <id> [options]
  npm run rig:meshy -- --all [options]

Options:
  --character <id>      Roster character id (chrom, blaze, talia, volt, kira, jinx, razor, vex, witch, inferno, luna, zeno)
  --all                 Batch-rig all <id>.glb files found in --meshy-dir
  --meshy-dir <dir>     Input directory for --all / default inputs (default: ${DEFAULT_MESHY_DIR})
  --in <path>           Explicit input GLB path (only with --character)
  --out <path>          Explicit output GLB path (default: ${DEFAULT_MODELS_DIR}/<id>.glb)
  --backup-dir <dir>    Backup directory for existing output GLBs (default: ${DEFAULT_BACKUP_DIR})
  --no-backup           Do not back up existing output GLB before overwriting
  --facing <dir>        Source forward axis: +z (Meshy default), -z, +x, -x, auto (default: +z)
  --height <meters>     Override character target height in meters (default: skeleton-spec.json)
  --no-fit-joints       Keep pure canonical joint offsets without mesh-slice thighX fitting
  --force-auto-skin     Ignore any existing skin in input GLB and run Case A anatomical auto-skin
  --no-sync-webdemo     Do not mirror rigged GLB into models/meshy/ or WebDemo/dist/models/
  --skip-verify         Skip post-rig verification suite
  --report-dir <dir>    Directory for meshy_rig_report.json/.md (default: ${DEFAULT_REPORT_DIR})
  -h, --help            Show this help
`);
}

function parseArgs(argv) {
  const opts = {
    character: null,
    all: false,
    meshyDir: DEFAULT_MESHY_DIR,
    inPath: null,
    outPath: null,
    backupDir: DEFAULT_BACKUP_DIR,
    backup: true,
    facing: "+z",
    heightM: null,
    fitJoints: true,
    forceAutoSkin: false,
    syncWebDemo: true,
    skipVerify: false,
    reportDir: DEFAULT_REPORT_DIR,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "--all") opts.all = true;
    else if (a === "--no-backup") opts.backup = false;
    else if (a === "--no-fit-joints") opts.fitJoints = false;
    else if (a === "--force-auto-skin") opts.forceAutoSkin = true;
    else if (a === "--no-sync-webdemo") opts.syncWebDemo = false;
    else if (a === "--skip-verify") opts.skipVerify = true;
    else if (a === "--character") opts.character = argv[++i]?.toLowerCase();
    else if (a === "--meshy-dir") opts.meshyDir = resolve(argv[++i]);
    else if (a === "--in") opts.inPath = resolve(argv[++i]);
    else if (a === "--out") opts.outPath = resolve(argv[++i]);
    else if (a === "--backup-dir") opts.backupDir = resolve(argv[++i]);
    else if (a === "--facing") opts.facing = argv[++i]?.toLowerCase();
    else if (a === "--height") opts.heightM = Number(argv[++i]);
    else if (a === "--report-dir") opts.reportDir = resolve(argv[++i]);
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}


function syncWebDemoDropIn(characterId, glbBuffer, outPath, syncEnabled) {
  const synced = [];
  if (!syncEnabled) return synced;
  // Only mirror when writing to the canonical models/characters/ directory (never during custom --out tests)
  if (resolve(dirname(outPath)) !== resolve(DEFAULT_MODELS_DIR)) return synced;

  // 1) Sync /workspace/CyberSkate/models/meshy/<id>.glb + manifest status if directory exists
  if (existsSync(DEFAULT_MESHY_DROPIN_DIR)) {
    const meshyDst = join(DEFAULT_MESHY_DROPIN_DIR, `${characterId}.glb`);
    writeFileSync(meshyDst, glbBuffer);
    synced.push(meshyDst);

    const manifestPath = join(DEFAULT_MESHY_DROPIN_DIR, "manifest.json");
    if (existsSync(manifestPath)) {
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        if (Array.isArray(manifest.characters)) {
          const entry = manifest.characters.find((c) => c.id === characterId);
          if (entry) {
            entry.status = "rigged_ready";
            writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
          }
        }
      } catch (err) {
        console.warn(`[warn] Could not update ${manifestPath}: ${err.message}`);
      }
    }
  }

  // 2) If WebDemo has an existing dist/models/ build, keep it in sync for zero-step vite preview
  const distChars = join(DEFAULT_WEBDEMO_DIST_MODELS, "characters");
  if (existsSync(distChars)) {
    const distDst = join(distChars, `${characterId}.glb`);
    writeFileSync(distDst, glbBuffer);
    synced.push(distDst);
  }
  const distMeshy = join(DEFAULT_WEBDEMO_DIST_MODELS, "meshy");
  if (existsSync(distMeshy)) {
    const distMeshyDst = join(distMeshy, `${characterId}.glb`);
    writeFileSync(distMeshyDst, glbBuffer);
    synced.push(distMeshyDst);
  }
  return synced;
}

function runCppCheckIfAvailable() {
  const candidates = [
    join(CYBERSKATE_ROOT, "code", "build-cmake-headless", "cyberskate_skinning_animation"),
    join(CYBERSKATE_ROOT, "code", "build-cmake-x11", "cyberskate_skinning_animation"),
    join(CYBERSKATE_ROOT, "code", "build", "cyberskate_skinning_animation"),
  ];
  const bin = candidates.find((p) => existsSync(p));
  if (!bin) {
    return { available: false, passed: null, detail: "cyberskate_skinning_animation binary not built (skipped)" };
  }
  try {
    const out = execFileSync(bin, [], { encoding: "utf8", timeout: 30000 });
    return { available: true, passed: true, binary: bin, detail: out.trim().split("\n").slice(-3).join(" | ") };
  } catch (err) {
    return { available: true, passed: false, binary: bin, detail: String(err.stderr || err.message).slice(0, 300) };
  }
}

function writeReports(reportDir, records, cppResult) {
  mkdirSync(reportDir, { recursive: true });
  const report = {
    generatedAt: new Date().toISOString(),
    pipeline: "CyberSkate Pod 4 Meshy Auto-Rigging Pipeline v1.0",
    totalCharacters: records.length,
    allPassed: records.every((r) => !r.verification || r.verification.passed),
    cppSkinningTest: cppResult,
    results: records,
  };
  const jsonPath = join(reportDir, "meshy_rig_report.json");
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");

  const lines = [
    "# CyberSkate Meshy Auto-Rigging QA Report",
    "",
    `- **Generated:** ${report.generatedAt}`,
    `- **Characters Processed:** ${records.length}`,
    `- **Overall Status:** ${report.allPassed ? "PASS" : "FAIL"}`,
    `- **C++ ModelLoader/AnimationController Check:** ${cppResult ? (cppResult.available ? (cppResult.passed ? "PASS" : "FAIL") : "SKIPPED (binary not built)") : "SKIPPED"}`,
    "",
    "| Character | Mode | Verts | Bones | Sockets | Mats/Tex | Height (m) | Khronos Errors | Checks | Status |",
    "|---|---|---:|---:|---:|---|---:|---:|---:|---|",
  ];
  for (const r of records) {
    const v = r.verification;
    const s = r.summary;
    const status = !v ? "SKIPPED" : v.passed ? "PASS" : "FAIL";
    const checksStr = v ? `${v.passCount}/${v.totalChecks}` : "-";
    const kErr = v ? v.stats.khronosErrors : "-";
    const h = v ? v.stats.heightM : s.normInfo.normalizedBounds.size[1].toFixed(4);
    lines.push(
      `| ${r.character} | ${s.mode} | ${s.vertexCount} | ${s.boneCount} (${s.secondaryBones} sec) | ${s.socketCount} | ${s.materialCount}/${s.textureCount} | ${h} | ${kErr} | ${checksStr} | ${status} |`
    );
  }
  lines.push("");
  for (const r of records) {
    if (!r.verification) continue;
    lines.push(`## ${r.character}`);
    lines.push(`- Input: \`${r.inPath}\``);
    lines.push(`- Output: \`${r.outPath}\``);
    if (r.backupPath) lines.push(`- Backup: \`${r.backupPath}\``);
    if (r.syncedPaths?.length) lines.push(`- WebDemo Drop-In Synced: ${r.syncedPaths.map((p) => `\`${p}\``).join(", ")}`);
    for (const c of r.verification.checks) {
      lines.push(`- [${c.pass ? "x" : " "}] **${c.name}**: ${c.detail}`);
    }
    lines.push("");
  }
  const mdPath = join(reportDir, "meshy_rig_report.md");
  writeFileSync(mdPath, lines.join("\n") + "\n");
  return { jsonPath, mdPath };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.character && !opts.all)) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }

  const spec = loadSpec();
  const validIds = new Set(spec.characters.map((c) => c.id));
  const jobs = [];

  if (opts.all) {
    if (!existsSync(opts.meshyDir)) {
      console.error(`Meshy outputs directory not found: ${opts.meshyDir}`);
      process.exit(1);
    }
    const files = readdirSync(opts.meshyDir).filter((f) => f.toLowerCase().endsWith(".glb")).sort();
    for (const f of files) {
      const id = f.replace(/\.glb$/i, "").toLowerCase();
      if (!validIds.has(id)) {
        console.warn(`[skip] ${f} — '${id}' is not one of the 12 CyberSkate roster characters`);
        continue;
      }
      jobs.push({
        character: id,
        inPath: join(opts.meshyDir, f),
        outPath: join(DEFAULT_MODELS_DIR, `${id}.glb`),
      });
    }
    if (!jobs.length) {
      console.log(`No matching roster .glb files found in ${opts.meshyDir}. Waiting for Meshy outputs.`);
      process.exit(0);
    }
  } else {
    if (!validIds.has(opts.character)) {
      console.error(`Unknown character '${opts.character}'. Valid: ${[...validIds].join(", ")}`);
      process.exit(1);
    }
    const inPath = opts.inPath || join(opts.meshyDir, `${opts.character}.glb`);
    const outPath = opts.outPath || join(DEFAULT_MODELS_DIR, `${opts.character}.glb`);
    if (!existsSync(inPath)) {
      console.error(`Input GLB not found: ${inPath}`);
      process.exit(1);
    }
    jobs.push({ character: opts.character, inPath, outPath });
  }

  const records = [];
  let anyFail = false;

  for (const job of jobs) {
    const t0 = performance.now();
    const rawBuf = readFileSync(job.inPath);
    const { glb, summary } = rigMeshyGlbBuffer(rawBuf, {
      spec,
      character: job.character,
      facing: opts.facing,
      heightM: opts.heightM,
      fitJoints: opts.fitJoints,
      forceAutoSkin: opts.forceAutoSkin,
    });

    // Safe one-time backup of existing procedural GLB before overwriting
    let backupPath = null;
    if (opts.backup && existsSync(job.outPath)) {
      mkdirSync(opts.backupDir, { recursive: true });
      const candidate = join(opts.backupDir, `${job.character}.glb`);
      if (!existsSync(candidate)) {
        copyFileSync(job.outPath, candidate);
        backupPath = candidate;
      }
    }

    mkdirSync(dirname(job.outPath), { recursive: true });
    writeFileSync(job.outPath, glb);
    const syncedPaths = syncWebDemoDropIn(job.character, glb, job.outPath, opts.syncWebDemo);

    let verification = null;
    if (!opts.skipVerify) {
      verification = await verifyRiggedGlb(glb, job.character, {
        spec,
        heightM: opts.heightM,
        expectTextures: summary.textureCount,
      });
      if (!verification.passed) anyFail = true;
    }

    const ms = Math.round(performance.now() - t0);
    console.log(
      `[${verification ? (verification.passed ? "PASS" : "FAIL") : "DONE"}] ${job.character} | mode=${summary.mode} | verts=${summary.vertexCount} | bones=${summary.boneCount} | sockets=${summary.socketCount} | mats=${summary.materialCount} tex=${summary.textureCount} | ${(glb.length / 1024).toFixed(1)} KB | ${ms} ms`
    );
    if (verification && !verification.passed) {
      for (const c of verification.checks.filter((x) => !x.pass)) {
        console.error(`   FAIL ${c.name}: ${c.detail}`);
      }
    }
    records.push({
      character: job.character,
      inPath: job.inPath,
      outPath: job.outPath,
      backupPath,
      syncedPaths,
      outputBytes: glb.length,
      elapsedMs: ms,
      summary,
      verification,
    });
  }

  const cppResult = opts.skipVerify ? null : runCppCheckIfAvailable();
  if (cppResult?.available && !cppResult.passed) anyFail = true;
  const { jsonPath, mdPath } = writeReports(opts.reportDir, records, cppResult);
  console.log(`QA report written: ${mdPath} (JSON: ${jsonPath})`);
  process.exit(anyFail ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// WebDemo integration check (Technical Director). Run: npm run verify
// 1) TypeScript strict typecheck  2) every relative/@ import resolves
// 3) studio folders + manifests the loaders read  4) manifest paths resolve to files.
import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STUDIO = resolve(process.env.CYBERSKATE_STUDIO_ROOT ?? join(ROOT, "../.."));
let failures = 0;
const ok = (m) => console.log("  ok   " + m);
const warn = (m) => console.log("  warn " + m);
const fail = (m) => (failures++, console.log("  FAIL " + m));

console.log("1. typecheck");
try {
  execSync("npx tsc --noEmit -p tsconfig.json", { cwd: ROOT, stdio: "pipe" });
  ok("tsc --noEmit (strict) clean");
} catch (e) {
  fail("tsc errors:\n" + e.stdout?.toString());
}

console.log("2. imports");
const files = [];
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (["node_modules", "dist", "scripts"].includes(e.name)) continue;
    const p = join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith(".d.ts")) files.push(p);
  }
};
walk(ROOT);
let imports = 0;
for (const f of files) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(
    /(?:import|export)[^"']*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g,
  )) {
    const spec = m[1] ?? m[2];
    if (!spec.startsWith(".") && !spec.startsWith("@/")) continue;
    imports++;
    const base = spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : resolve(dirname(f), spec);
    const hit = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].some(
      (x) => existsSync(base + x) && statSync(base + x).isFile(),
    );
    if (!hit) fail(`${f.slice(ROOT.length + 1)} -> ${spec} does not resolve`);
  }
}
ok(`${imports} local imports across ${files.length} files checked`);

console.log("3. studio folders / manifests (" + STUDIO + ")");
for (const folder of ["assets", "models", "rigging-motion"]) {
  existsSync(join(STUDIO, folder)) ? ok(`/${folder} -> ${join(STUDIO, folder)}`) : fail(`missing ${folder}/`);
}
const manifests = {
  "assets/asset_manifest.json": "assets",
  "models/model_manifest.json": "models",
  "rigging-motion/rig_manifest.json": "rigging-motion",
};
for (const [rel, folder] of Object.entries(manifests)) {
  const p = join(STUDIO, rel);
  if (!existsSync(p)) {
    warn(`${rel} not delivered yet (loaders fall back to conventional paths)`);
    continue;
  }
  let json;
  try {
    json = JSON.parse(readFileSync(p, "utf8"));
  } catch (e) {
    fail(`${rel} is not valid JSON: ${e.message}`);
    continue;
  }
  const paths = [];
  const collect = (v) => {
    if (typeof v === "string" && /\.(glb|gltf|png|webp|jpg|svg|ogg|wav|mp3|json)$/i.test(v)) paths.push(v);
    else if (v && typeof v === "object") Object.values(v).forEach(collect);
  };
  collect(json);
  let missing = 0;
  for (const raw of paths) {
    const relPath = raw.replace(/^\/+/, "").replace(/^(\.\/)?/, "");
    const candidates = [join(STUDIO, relPath), join(STUDIO, folder, relPath)];
    if (!candidates.some((c) => existsSync(c))) {
      missing++;
      if (missing <= 10) warn(`${rel}: ${raw} not on disk yet`);
    }
  }
  ok(`${rel}: ${paths.length} file refs, ${paths.length - missing} resolve, ${missing} pending`);
}
const sfx = join(STUDIO, "assets/audio/sfx");
if (existsSync(sfx))
  ok(`assets/audio/sfx: ${readdirSync(sfx).length} files available to game/audio.ts FX_CUES`);
const chrom = join(STUDIO, "models/characters/chrom.glb");
existsSync(chrom)
  ? ok("models/characters/chrom.glb present -> rider GLB binding active")
  : warn("models/characters/chrom.glb not delivered -> procedural rider");

console.log(failures ? `\nverify-webdemo: ${failures} failure(s)` : "\nverify-webdemo: PASS");
process.exit(failures ? 1 : 0);

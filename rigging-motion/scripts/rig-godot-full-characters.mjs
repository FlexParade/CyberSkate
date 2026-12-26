#!/usr/bin/env node
// Compatibility entry point. The December 19 batch rigger is archived.
// All runs now use the guarded 4a8c29d pipeline.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
if (!args.includes("--character") && !args.includes("--all") && !args.includes("--help") && !args.includes("-h")) {
  args.unshift("--all");
}
const cli = join(dirname(fileURLToPath(import.meta.url)), "rig-meshy-character.mjs");
const result = spawnSync(process.execPath, [cli, ...args], { stdio: "inherit" });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);

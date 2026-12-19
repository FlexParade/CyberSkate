// Runs the official Khronos glTF-Validator over every NPC GLB. Usage: node models/npcs/qa/khronos_validate.mjs
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const validator = require(path.resolve(here, '../../../rigging-motion/node_modules/gltf-validator'));
const dir = path.resolve(here, '../glb');
const out = {};
let bad = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.glb')).sort()) {
  const r = await validator.validateBytes(new Uint8Array(fs.readFileSync(path.join(dir, f))), { uri: f, maxIssues: 50 });
  const i = r.issues;
  out[f] = { errors: i.numErrors, warnings: i.numWarnings, infos: i.numInfos, hints: i.numHints, messages: i.messages.filter(m => m.severity <= 1).map(m => `${m.code} ${m.pointer} ${m.message}`) };
  if (i.numErrors) bad++;
  console.log(`${f.padEnd(44)} errors=${i.numErrors} warnings=${i.numWarnings}`, out[f].messages.slice(0, 4).join(' | '));
}
fs.writeFileSync(path.join(here, 'khronos_validation.json'), JSON.stringify(out, null, 2));
console.log(bad ? `FAIL ${bad}` : 'KHRONOS: 0 errors');

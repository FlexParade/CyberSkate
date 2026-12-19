#!/usr/bin/env node
// CyberSkate Pod 3 - meshoptimizer attribute-aware simplifier worker (called by process_meshy_glb.py)
// Job JSON: { primitives: [ { pos, idx, attr?, attrStride?, weights?, targetIndices, outIdx, flags?, allowSloppy? } ] }
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptSimplifier } from "/workspace/CyberSkate/meshy/tools/node_modules/meshoptimizer/meshopt_simplifier.js";

const job = JSON.parse(readFileSync(process.argv[2], "utf8"));
await MeshoptSimplifier.ready;
const rd = (p, T) => { const b = readFileSync(p); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const results = [];
for (const p of job.primitives) {
  const t0 = performance.now();
  const pos = rd(p.pos, Float32Array);
  const idx = rd(p.idx, Uint32Array);
  let attr = null;
  if (p.attr) attr = rd(p.attr, Float32Array);
  const target = Math.max(3, Math.min(idx.length, Math.floor(p.targetIndices / 3) * 3));
  let out, err, method = "simplifyWithAttributes";
  const flags = p.flags || [];
  if (target >= idx.length) {
    out = idx; err = 0; method = "none";
  } else if (attr) {
    [out, err] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, p.attrStride, p.weights, null, target, p.targetError ?? 1.0, flags);
  } else {
    method = "simplify";
    [out, err] = MeshoptSimplifier.simplify(idx, pos, 3, target, p.targetError ?? 1.0, flags);
  }
  if (out.length > target && p.allowSloppy) {
    const [s2, e2] = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target, 1.0);
    if (s2.length < out.length) { out = s2; err = e2; method = "simplifySloppy"; }
  }
  const ob = Buffer.from(out.buffer, out.byteOffset, out.byteLength);
  writeFileSync(p.outIdx, ob);
  results.push({ inIndices: idx.length, outIndices: out.length, error: err, method, ms: Math.round(performance.now() - t0) });
}
process.stdout.write(JSON.stringify({ results }) + "\n");

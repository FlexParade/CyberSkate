// WebDemo rider switching (QA P1-6 + Alpha Sprint Meshy drop-in): swaps the Meshy or studio GLB
// for the chosen roster rider, falling back cleanly to the cel-shaded procedural rider tinted with
// the rider's signature palette.
//
// Instant, pop-free swaps (Motion & Animation Fluidity Lead):
//  - Chrom/Blaze/Talia/Volt are pre-warmed (prewarmRiderCharacters) so a prepared template is cached.
//  - The outgoing model stays visible while an un-cached target is still streaming; the replacement
//    happens synchronously in one block (no await between removing the old model and posing the new one).
//  - The incoming model receives the live pose (bone rotations, hips height, board, secondary chains)
//    BEFORE it is shown, and the MotionFluidityController is never reset on swap.
import * as THREE from "three";
import { applySecondaryMotion, attachRiderModel, detachRiderModel, syncRiderModel } from "./assets";
import { applyCelPipeline } from "./celPipeline";
import { setRiderMotionCharacter, type RiderRig } from "./rider";
import { updateCelRimColor } from "./celShading";
import {
  ALPHA_CHARACTERS,
  isMeshyCharacterPrepared,
  loadMeshyCharacter,
  prewarmMeshyCharacters,
} from "./meshyLoader";
import type { RosterEntry } from "./roster";

const boardHome = new WeakMap<RiderRig, THREE.Object3D>();
const STUDIO_FLAG = "cyberskateStudioModel";
const TINT_A = 0x3df0ff; // procedural rider neon (primary slot)
const TINT_B = 0xff3d8a; // procedural rider accent (secondary slot)

function tint(rig: RiderRig, entry: RosterEntry) {
  const a = new THREE.Color(entry.colorPrimary);
  const b = new THREE.Color(entry.colorSecondary);
  rig.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData[STUDIO_FLAG]) return;
    const mat = mesh.material as THREE.MeshToonMaterial & THREE.MeshLambertMaterial;
    if (!mat || !mat.emissive) return;
    if (mat.userData.baseEmissive === undefined) mat.userData.baseEmissive = mat.emissive.getHex();
    if (mat.userData.baseEmissive === TINT_A) mat.emissive.copy(a);
    else if (mat.userData.baseEmissive === TINT_B) mat.emissive.copy(b);
  });
}

/**
 * Pre-warm the alpha roster in the background (call right after boot). Resolves with per-id readiness.
 * Also asks the renderer to compile the prepared models' shaders when `compile` is given, so the first
 * swap of each rider does not hitch on shader compilation / texture upload.
 */
export async function prewarmRiderCharacters(
  ids: readonly string[] = ALPHA_CHARACTERS,
  compile?: (obj: THREE.Object3D) => void,
): Promise<Record<string, boolean>> {
  const ready = await prewarmMeshyCharacters(ids);
  if (compile) {
    for (const id of ids) {
      try {
        const inst = await loadMeshyCharacter(id);
        if (inst) compile(inst.model);
      } catch {
        /* pre-warm is best-effort */
      }
    }
  }
  return ready;
}

export function isRiderCharacterPrepared(id: string): boolean {
  return isMeshyCharacterPrepared(id);
}

/** Apply the live motion pose to whatever model is bound right now (procedural rig + GLB + secondary). */
export function poseBoundRiderNow(rig: RiderRig) {
  syncRiderModel(rig);
  if (rig.frame) applySecondaryMotion(rig, rig.frame.secondary);
  rig.root.updateMatrixWorld(true);
}

export type SwapResult = { ok: boolean; preparedBefore: boolean };

export async function switchRiderCharacter(rig: RiderRig, entry: RosterEntry): Promise<boolean> {
  return (await swapRiderCharacter(rig, entry)).ok;
}

export async function swapRiderCharacter(rig: RiderRig, entry: RosterEntry): Promise<SwapResult> {
  const preparedBefore = isMeshyCharacterPrepared(entry.id);
  // Keep the controller + live pose: only re-key the incoming rider's secondary chains.
  setRiderMotionCharacter(rig, entry.id);
  // Stream / prepare the target BEFORE touching the visible model (outgoing rider keeps animating).
  try {
    await loadMeshyCharacter(entry.id);
  } catch {
    /* missing / corrupt GLB -> procedural fallback below */
  }

  // ── synchronous swap block: nothing yields until the incoming model is bound and posed ──
  if (!boardHome.has(rig) && rig.board.parent) boardHome.set(rig, rig.board.parent);
  const home = boardHome.get(rig);
  if (home && rig.board.parent !== home) home.add(rig.board);
  detachRiderModel(rig); // forget the outgoing binding (stops its mixer, removes its wrapper)
  for (const child of [...rig.root.children]) if (child.userData[STUDIO_FLAG]) rig.root.remove(child);
  // Restore procedural body (attachRiderModel hides it when a GLB binds)
  rig.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.visible = true;
  });
  // Upgrade procedural placeholder materials to stepped cel-shading (procedural rider already has ink shells)
  applyCelPipeline(rig.root, {
    outlines: false,
    rimColor: entry.colorPrimary,
    rimIntensity: 0.2,
    steps: 4,
  });
  tint(rig, entry);
  const before = new Set(rig.root.children);
  // Template is cached now, so this resolves without yielding to the renderer in practice; still awaited
  // for API parity. Hide the new wrapper until it carries the live pose.
  const ok = await attachRiderModel(rig, entry.id);
  const fresh: THREE.Object3D[] = [];
  for (const c of rig.root.children)
    if (!before.has(c)) {
      c.traverse((o) => (o.userData[STUDIO_FLAG] = true));
      fresh.push(c);
    }
  for (const c of fresh) c.visible = false;
  updateCelRimColor(rig.root, entry.colorSecondary || entry.colorPrimary);
  // Pose the incoming model with the current live frame before it is rendered.
  poseBoundRiderNow(rig);
  for (const c of fresh) c.visible = true;
  return { ok, preparedBefore };
}

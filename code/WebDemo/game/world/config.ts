/** Large-world runtime settings (VISION_AND_SPECS.md §2D). Mirrors Engine/World/WorldStreaming.h. */
export const WORLD = {
  cellSize: 100, // m (spec 80–120 m)
  loadRing: 1, // 3x3 active cells around the focus cell
  unloadRing: 2, // hysteresis: unload only when 2+ cells away
  lookAheadSeconds: 1.5, // also stream the cell the rider reaches in 1.5 s
  maxLoadsPerFrame: 2, // hitch budget
  maxUnloadsPerFrame: 4,
  lod: { lod0: 35, lod1: 90, lod2: 200 }, // LOD0 < 35 m, LOD1 35–90 m, LOD2 90–200 m, culled beyond
  fog: { color: 0x10151f, near: 38, far: 200 },
  cameraFar: 210,
  maxOccluders: 16,
  budgets: { drawCalls: 150, triangles: 350_000 },
} as const;

export function selectLod(distance: number): 0 | 1 | 2 | -1 {
  const { lod0, lod1, lod2 } = WORLD.lod;
  return distance < lod0 ? 0 : distance < lod1 ? 1 : distance <= lod2 ? 2 : -1;
}

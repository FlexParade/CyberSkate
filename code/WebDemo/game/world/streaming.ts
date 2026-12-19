/**
 * Chunk streamer — same contract as C++ WorldStreamer (Engine/World/WorldStreaming.h):
 * placements are bucketed into WORLD.cellSize cells, the 3x3 ring around the focus
 * (+ look-ahead cell) is loaded with at most maxLoadsPerFrame loads per frame, and cells
 * beyond unloadRing are unloaded (colliders / GPU slots released via callbacks).
 * No per-frame allocation: queues are reused arrays, keys are packed integers.
 */
import { WORLD } from "./config";

export type ChunkState = 0 | 1 | 2; // 0 unloaded, 1 queued, 2 loaded
export type Chunk = {
  key: number;
  cx: number;
  cz: number;
  state: ChunkState;
  instances: number[]; // indices into the owner's placement arrays
  min: [number, number, number];
  max: [number, number, number];
};

const KEY_BIAS = 32768;
export const chunkKey = (cx: number, cz: number) => (cx + KEY_BIAS) * 65536 + (cz + KEY_BIAS);

export class ChunkStreamer {
  readonly chunks = new Map<number, Chunk>();
  readonly loaded: Chunk[] = [];
  private readonly queue: Chunk[] = [];
  loadsThisFrame = 0;
  unloadsThisFrame = 0;
  onLoad: (c: Chunk) => void = () => {};
  onUnload: (c: Chunk) => void = () => {};

  cellOf(v: number) {
    return Math.floor(v / WORLD.cellSize);
  }

  add(index: number, x: number, y: number, z: number, radius: number) {
    const cx = this.cellOf(x);
    const cz = this.cellOf(z);
    const key = chunkKey(cx, cz);
    let c = this.chunks.get(key);
    if (!c) {
      c = {
        key,
        cx,
        cz,
        state: 0,
        instances: [],
        min: [x - radius, y - radius, z - radius],
        max: [x + radius, y + radius, z + radius],
      };
      this.chunks.set(key, c);
    }
    c.instances.push(index);
    c.min[0] = Math.min(c.min[0], x - radius);
    c.min[1] = Math.min(c.min[1], y - radius);
    c.min[2] = Math.min(c.min[2], z - radius);
    c.max[0] = Math.max(c.max[0], x + radius);
    c.max[1] = Math.max(c.max[1], y + radius);
    c.max[2] = Math.max(c.max[2], z + radius);
  }

  private request(cx: number, cz: number) {
    const c = this.chunks.get(chunkKey(cx, cz));
    if (!c || c.state !== 0) return;
    c.state = 1;
    this.queue.push(c);
  }

  update(x: number, z: number, vx: number, vz: number) {
    this.loadsThisFrame = 0;
    this.unloadsThisFrame = 0;
    const cx = this.cellOf(x);
    const cz = this.cellOf(z);
    this.request(cx, cz);
    this.request(this.cellOf(x + vx * WORLD.lookAheadSeconds), this.cellOf(z + vz * WORLD.lookAheadSeconds));
    for (let dz = -WORLD.loadRing; dz <= WORLD.loadRing; dz++)
      for (let dx = -WORLD.loadRing; dx <= WORLD.loadRing; dx++) this.request(cx + dx, cz + dz);
    const ring = (c: Chunk) => Math.max(Math.abs(c.cx - cx), Math.abs(c.cz - cz));
    let w = 0;
    for (let i = 0; i < this.queue.length; i++) {
      const c = this.queue[i];
      if (ring(c) > WORLD.unloadRing) c.state = 0;
      else this.queue[w++] = c;
    }
    this.queue.length = w;
    let consumed = 0;
    while (consumed < this.queue.length && this.loadsThisFrame < WORLD.maxLoadsPerFrame) {
      const c = this.queue[consumed++];
      c.state = 2;
      this.loaded.push(c);
      this.loadsThisFrame++;
      this.onLoad(c);
    }
    if (consumed) this.queue.splice(0, consumed);
    w = 0;
    for (let i = 0; i < this.loaded.length; i++) {
      const c = this.loaded[i];
      if (this.unloadsThisFrame < WORLD.maxUnloadsPerFrame && ring(c) > WORLD.unloadRing) {
        c.state = 0;
        this.unloadsThisFrame++;
        this.onUnload(c);
      } else this.loaded[w++] = c;
    }
    this.loaded.length = w;
  }
}

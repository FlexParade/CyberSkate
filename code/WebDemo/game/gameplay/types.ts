// CyberSkate gameplay core - shared types. Mirrors Game/Gameplay/GameplayTypes.h.
export type GVec = { x: number; y: number; z: number };
export const vec = (x: number, y: number, z: number): GVec => ({ x, y, z });
export const dist2D = (a: GVec, b: GVec) => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export type RiderMode = "ground" | "air" | "grind" | "wall" | "manual" | "bail";

export type RiderSnapshot = { pos: GVec; speed: number; mode: RiderMode };
export type GameplayInput = { steer: number; spray: boolean };

// Deterministic LCG, identical to C++ GameplayRandom.
export class GameplayRandom {
  state: number;
  constructor(seed = 1337) {
    this.state = seed >>> 0;
  }
  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state;
  }
  uniform(): number {
    return (this.next() >>> 8) / 16777216;
  }
}

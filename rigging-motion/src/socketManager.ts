// CyberSkate Pod 4 — runtime socket attachment system.
// Attach gear/outfit items to rig sockets (or gear-rig bones), switch sockets with smooth blends
// (ride -> grab -> carry -> back -> detached), detach to free physics on bail, and push the
// resulting world matrices to Three.js objects (structural typing, no 'three' import).
import { type Vec3, type Quat, type Mat4, mInvertAffine as invert, mCompose, mMul, mGetRotation, mGetTranslation, qSlerp, lerp3, qNormalize } from "./math.ts";
import { LOCKED_SOCKETS, type Rig, type SkeletonSpec } from "./rigTypes.ts";
import { socketWorld } from "./rigBuilder.ts";

export type ItemKind =
  | "skateboard" | "cyber_board" | "inline_skate_L" | "inline_skate_R" | "grind_shoe_L" | "grind_shoe_R"
  | "motorcycle" | "ebike" | "broomstaff" | "helmet" | "hat" | "visor" | "mask" | "headphones" | "backpack"
  | "spraycan" | "jacket_rigid" | "watch" | "knee_guard" | "vfx" | "police_badge" | "police_radio" | "baton" | "custom";

/** Named socket states per item kind. 'detached' = world-space physics (bail). */
export const ITEM_STATES: Record<string, Record<string, string | null>> = {
  skateboard: { ride: "socket_board", grab_L: "socket_grip_L", grab_R: "socket_grip_R", carry: "socket_board_carry", back: "socket_board_back", detached: null },
  cyber_board: { ride: "socket_board", grab_L: "socket_grip_L", grab_R: "socket_grip_R", carry: "socket_board_carry", back: "socket_board_back", detached: null },
  inline_skate_L: { worn: "socket_blade_L" }, inline_skate_R: { worn: "socket_blade_R" },
  grind_shoe_L: { worn: "socket_blade_L" }, grind_shoe_R: { worn: "socket_blade_R" },
  broomstaff: { ride: "socket_broomstaff", carry: "socket_broom_carry", back: "socket_broom_back", detached: null },
  motorcycle: { ride: "socket_vehicle", parked: null, detached: null },
  ebike: { ride: "socket_vehicle", parked: null, detached: null },
  spraycan: { spray: "socket_spraycan_R", spray_L: "socket_spraycan_L", holster: "socket_hip_R" },
  hat: { worn: "socket_hat" }, helmet: { worn: "socket_hat" }, visor: { worn: "socket_face" }, mask: { worn: "socket_face" },
  headphones: { worn: "socket_headphones" }, backpack: { worn: "socket_accessory_back" }, jacket_rigid: { worn: "socket_jacket" },
  watch: { worn: "socket_wrist_L" }, police_badge: { worn: "socket_police_badge" }, police_radio: { worn: "socket_police_radio" }, baton: { worn: "socket_baton" },
};

/**
 * Item-local anchor: which point of the ITEM sits on the socket. For vehicles ridden via socket_seat
 * the relation is inverted (the rider follows the vehicle): use `riderFollowsItem`.
 */
export interface Attachment {
  id: string;
  kind: ItemKind;
  state: string;
  socket: string | null;
  offset: Mat4;            // item-local anchor offset (e.g. board: grip point on deck edge)
  world: Mat4;             // last solved world matrix
  blendFrom: Mat4 | null;
  blendT: number;
  blendDur: number;
  velocity: Vec3;          // for detached items (handoff to physics)
  riderFollowsItem: boolean;
  object?: ThreeObjectLike;
}

export interface ThreeObjectLike {
  matrixAutoUpdate: boolean;
  matrix: { fromArray(a: ArrayLike<number>): unknown };
  matrixWorldNeedsUpdate: boolean;
  position: { set(x: number, y: number, z: number): unknown };
  quaternion: { set(x: number, y: number, z: number, w: number): unknown };
}

export interface AttachOptions { offsetT?: Vec3; offsetQ?: Quat; blend?: number; object?: ThreeObjectLike }

export class SocketManager {
  readonly items = new Map<string, Attachment>();
  spec: SkeletonSpec;
  rig: Rig;
  constructor(spec: SkeletonSpec, rig: Rig) { this.spec = spec; this.rig = rig; }

  hasSocket(name: string): boolean { return this.rig.sockets.some((s) => s.name === name); }

  attach(id: string, kind: ItemKind, state: string, opts: AttachOptions = {}): Attachment {
    const table = ITEM_STATES[kind] ?? {};
    if (!(state in table) && kind !== "custom" && kind !== "vfx" && kind !== "knee_guard") throw new Error(`item kind ${kind} has no state '${state}'`);
    const socket = kind === "custom" || kind === "vfx" || kind === "knee_guard" ? state : table[state] ?? null;
    if (socket && !this.hasSocket(socket)) throw new Error(`socket ${socket} missing on rig ${this.rig.characterId}`);
    const a: Attachment = {
      id, kind, state, socket,
      offset: mCompose(opts.offsetT ?? [0, 0, 0], opts.offsetQ ?? [0, 0, 0, 1]),
      world: mCompose([0, 0, 0], [0, 0, 0, 1]), blendFrom: null, blendT: 1, blendDur: opts.blend ?? 0,
      velocity: [0, 0, 0], riderFollowsItem: kind === "motorcycle" || kind === "ebike" || (kind === "broomstaff" && state === "ride"),
      object: opts.object,
    };
    if (socket) a.world = mMul(socketWorld(this.rig, socket), a.offset);
    this.items.set(id, a);
    return a;
  }

  /** Switch an item to another named state with a smooth blend (seconds). */
  setState(id: string, state: string, blend = 0.12, offsetT?: Vec3, offsetQ?: Quat): Attachment {
    const a = this.get(id);
    const table = ITEM_STATES[a.kind] ?? {};
    if (!(state in table)) throw new Error(`item kind ${a.kind} has no state '${state}'`);
    a.blendFrom = a.world.slice();
    a.blendT = 0;
    a.blendDur = blend;
    a.state = state;
    a.socket = table[state];
    a.riderFollowsItem = (a.kind === "motorcycle" || a.kind === "ebike" || a.kind === "broomstaff") && state === "ride";
    if (offsetT || offsetQ) a.offset = mCompose(offsetT ?? [0, 0, 0], offsetQ ?? [0, 0, 0, 1]);
    return a;
  }

  /** Bail: free the item in world space with an initial velocity for the physics engine. */
  detach(id: string, velocity: Vec3 = [0, 0, 0]): Attachment {
    const a = this.get(id);
    const table = ITEM_STATES[a.kind] ?? {};
    a.state = "detached" in table ? "detached" : "parked" in table ? "parked" : a.state;
    a.socket = null;
    a.velocity = velocity;
    a.blendFrom = null;
    a.riderFollowsItem = false;
    return a;
  }

  /** Re-attach a detached board after bail_recover, blending from its physics pose. */
  recover(id: string, state = "ride", blend = 0.25): Attachment { return this.setState(id, state, blend); }

  remove(id: string): void { this.items.delete(id); }
  get(id: string): Attachment {
    const a = this.items.get(id);
    if (!a) throw new Error(`no attachment ${id}`);
    return a;
  }
  /** Set the world pose of a detached / parked item (from physics). */
  setFreeWorld(id: string, position: Vec3, rotation: Quat): void { this.get(id).world = mCompose(position, rotation); }

  /** Per-frame update: call after the rig's world matrices are final (post IK). */
  update(dt: number): void {
    for (const a of this.items.values()) {
      if (a.socket && !a.riderFollowsItem) {
        const target = mMul(socketWorld(this.rig, a.socket), a.offset);
        if (a.blendFrom && a.blendT < 1) {
          a.blendT = a.blendDur > 0 ? Math.min(1, a.blendT + dt / a.blendDur) : 1;
          const w = a.blendT * a.blendT * (3 - 2 * a.blendT); // smoothstep like rider.ts
          const p = lerp3(mGetTranslation(a.blendFrom), mGetTranslation(target), w);
          const q = qSlerp(mGetRotation(a.blendFrom), mGetRotation(target), w);
          a.world = mCompose(p, qNormalize(q));
          if (a.blendT >= 1) a.blendFrom = null;
        } else a.world = target;
      } else if (!a.socket && a.velocity) {
        const p = mGetTranslation(a.world);
        a.world = mCompose([p[0] + a.velocity[0] * dt, p[1] + a.velocity[1] * dt, p[2] + a.velocity[2] * dt], mGetRotation(a.world));
      }
      if (a.object) pushToThree(a.object, a.world);
    }
  }

  /**
   * For vehicles (bike/broom) the rider follows the item: returns the rider-root world matrix that
   * puts socket_seat onto the vehicle's seat/saddle bone world matrix.
   */
  riderRootFromVehicle(seatWorld: Mat4): Mat4 {
    const rootWorld = this.rig.bones[0].world;
    const seatOnRider = socketWorld(this.rig, "socket_seat");
    // rootWorld' = seatWorld * inverse(seatOnRider relative to root)
    const rel = mMul(invert(rootWorld), seatOnRider);
    return mMul(seatWorld, invert(rel));
  }

  snapshot(): Record<string, { state: string; socket: string | null; position: Vec3 }> {
    const o: Record<string, { state: string; socket: string | null; position: Vec3 }> = {};
    for (const [k, a] of this.items) o[k] = { state: a.state, socket: a.socket, position: mGetTranslation(a.world) };
    return o;
  }
}


export function pushToThree(obj: ThreeObjectLike, world: Mat4): void {
  // Objects are expected to be children of the scene (world space). For socket-parented THREE
  // objects simply parent them to the matching THREE.Bone and use the socket local transform instead.
  const p = mGetTranslation(world);
  const q = mGetRotation(world);
  obj.position.set(p[0], p[1], p[2]);
  obj.quaternion.set(q[0], q[1], q[2], q[3]);
  obj.matrixWorldNeedsUpdate = true;
}

/** Socket list required for a character (core sockets + character VFX/outfit + gear needs). */
export function requiredSocketsFor(spec: SkeletonSpec, characterId: string): string[] {
  const c = spec.characters.find((x) => x.id === characterId);
  if (!c) throw new Error(`unknown character ${characterId}`);
  const out = new Set<string>([...LOCKED_SOCKETS, "socket_grip_L", "socket_grip_R", ...c.vfxSockets]);
  for (const g of c.gear) {
    if (g === "skateboard" || g === "cyber_board") ["socket_board_carry", "socket_board_back"].forEach((s) => out.add(s));
    if (g === "motorcycle" || g === "ebike") ["socket_seat", "socket_vehicle"].forEach((s) => out.add(s));
    if (g === "broomstaff") ["socket_seat", "socket_broom_carry", "socket_broom_back"].forEach((s) => out.add(s));
  }
  return [...out];
}

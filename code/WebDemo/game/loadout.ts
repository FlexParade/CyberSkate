/**
 * M4 rider loadout (Technical Director): character GLB + gear GLB socket attachment + gear physics,
 * layered on Lead Gameplay Engineer's roster.ts / characterSwitch.ts.
 *
 *   rider GLB   models/model_manifest.json id (= roster id) via characterSwitch -> assets.attachRiderModel
 *   gear GLB    model_manifest `gear.gearClass` entries; rider's signature model first, class default otherwise
 *   sockets     rig_manifest.json: socket_blade_L/R (inline skates), socket_grind_L/R (grind shoes),
 *               socket_board (boards / cyber-boards / broomstaff ride on the gameplay-driven board group),
 *               socket_vehicle (motorcycle / e-bike)
 *   physics     GEAR[cls].tune multiplies sim.ts accel / top speed / jump / turn; GEAR[cls].sim picks the
 *               board-vs-blades trick set; GEAR[cls].motion selects the Pod 4 MotionFluidity gear profile
 * Missing files are never fatal: the procedural board / shoes stay in place.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { isSoftwareWebGLMode } from "./perf";
import { MANIFESTS, STUDIO, assetUrl, fetchJson, loadGLB, manifestEntries, riderBinding, detachRiderModel } from "./assets";
import { CEL_STYLE, applyCelToHierarchy } from "./celShading";
import { switchRiderCharacter } from "./characterSwitch";
import { applyCelPipeline } from "./celPipeline";
import type { RiderRig } from "./rider";
import type { GearClass, RosterEntry, SimGear } from "./roster";
import type { GearKind } from "@studio-rig/motion-fluidity.ts";

export type GearTune = { accel: number; speed: number; jump: number; turn: number };
export type GearDef = {
  id: GearClass;
  label: string;
  /** sim.ts physics family (trick tables, stance rules) */
  sim: SimGear;
  /** Pod 4 MotionFluidityController gear profile */
  motion: GearKind;
  tune: GearTune;
  /** default Pod 3 model id when the rider has no signature model for this class */
  fallback: string;
  attach: "board" | "blades" | "grind" | "vehicle";
  icon: string;
};

/** The 6 rideable gear classes (motorcycle + e-bike share Pod 4's "motorcycle / e-bike" class). */
export const GEAR: Record<GearClass, GearDef> = {
  skateboard: {
    id: "skateboard",
    label: "Skateboard",
    sim: "board",
    motion: "board",
    tune: { accel: 1, speed: 1, jump: 1, turn: 1 },
    fallback: "skateboard_street",
    attach: "board",
    icon: assetUrl("/assets/ui/icons/gear_board.png"),
  },
  inline_skates: {
    id: "inline_skates",
    label: "Inline Skates",
    sim: "blades",
    motion: "blades",
    tune: { accel: 1, speed: 1.04, jump: 1, turn: 1 },
    fallback: "inline_skates_chrom",
    attach: "blades",
    icon: assetUrl("/assets/ui/icons/gear_blades.png"),
  },
  cyber_board: {
    id: "cyber_board",
    label: "Cyber-Board",
    sim: "board",
    motion: "cyber_board",
    tune: { accel: 1.12, speed: 1.12, jump: 1.08, turn: 1.05 },
    fallback: "board_vex_hover",
    attach: "board",
    icon: assetUrl("/assets/ui/icons/gear_board.png"),
  },
  motorcycle: {
    id: "motorcycle",
    label: "Cyber-Motorcycle",
    sim: "board",
    motion: "motorcycle",
    tune: { accel: 1.35, speed: 1.45, jump: 0.8, turn: 0.72 },
    fallback: "cyberbike_volt",
    attach: "vehicle",
    icon: assetUrl("/assets/ui/icons/gear_board.png"),
  },
  ebike: {
    id: "ebike",
    label: "E-Bike",
    sim: "board",
    motion: "ebike",
    tune: { accel: 1.2, speed: 1.25, jump: 0.95, turn: 0.88 },
    fallback: "ebike_blaze",
    attach: "vehicle",
    icon: assetUrl("/assets/ui/icons/gear_board.png"),
  },
  grind_shoes: {
    id: "grind_shoes",
    label: "Grind Shoes",
    sim: "blades",
    motion: "grind_shoes",
    tune: { accel: 0.9, speed: 0.86, jump: 1.05, turn: 1.2 },
    fallback: "grind_shoes_talia",
    attach: "grind",
    icon: assetUrl("/assets/ui/icons/gear_blades.png"),
  },
  broomstaff: {
    id: "broomstaff",
    label: "Broomstaff",
    sim: "board",
    motion: "board",
    tune: { accel: 1.05, speed: 1.1, jump: 1.3, turn: 1.1 },
    fallback: "broomstaff_witch",
    attach: "board",
    icon: assetUrl("/assets/ui/icons/gear_board.png"),
  },
};
export const GEAR_CLASSES = Object.keys(GEAR) as GearClass[];

type ModelEntry = { id: string; path?: string; type?: string; gear?: { gearClass?: string } };
async function gearModels(): Promise<ModelEntry[]> {
  return (manifestEntries(await fetchJson(MANIFESTS.models)) as ModelEntry[]).filter((e) => e.type === "gear");
}

/** Rider's signature model for a gear class (e.g. zeno + skateboard -> board_zeno_lightning). */
export async function gearModelFor(riderId: string, cls: GearClass): Promise<ModelEntry | null> {
  const all = await gearModels();
  const ofClass = all.filter((e) => e.gear?.gearClass === cls);
  const pick = (ids: string[]) => ofClass.find((e) => ids.some((id) => e.id === id)) ?? null;
  const signature =
    ofClass.find((e) => e.id.split("_").includes(riderId)) ??
    // cyber-boards live under board_<id>_hover with gearClass cyber_board
    null;
  return signature ?? pick([GEAR[cls].fallback]) ?? ofClass[0] ?? null;
}

// Prepared gear (split pairs) cached per model id; GLTF scenes are shared via assets.loadGLB.
type PreparedGear = { id: string; root: THREE.Object3D; left?: THREE.Object3D; right?: THREE.Object3D };

function flattenGearForSoftwareWebGL(branch: THREE.Object3D): THREE.Object3D {
  if (!isSoftwareWebGLMode()) return branch;
  branch.updateMatrixWorld(true);
  const invRoot = branch.matrixWorld.clone().invert();
  const geos: THREE.BufferGeometry[] = [];
  const tmpMat = new THREE.Matrix4();
  const tmpColor = new THREE.Color();
  branch.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || m.userData.__inkOutline || m.name.endsWith("_ink_outline")) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    tmpMat.multiplyMatrices(invRoot, m.matrixWorld);
    g.applyMatrix4(tmpMat);
    // Keep only position + normal + baked vertex color so mergeGeometries succeeds across heterogenous GLB sub-meshes
    for (const k of Object.keys(g.attributes)) {
      if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    const matCol = (mat as THREE.MeshStandardMaterial | undefined)?.color;
    tmpColor.copy(matCol ?? new THREE.Color(0xd8f6ff));
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geos.push(g);
  });
  if (geos.length <= 1) {
    geos.forEach((g) => g.dispose());
    return branch;
  }
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  if (!merged) return branch;
  const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = `${branch.name || "gear"}_merged`;
  mesh.frustumCulled = false;
  const wrap = new THREE.Group();
  wrap.name = branch.name;
  wrap.position.copy(branch.position);
  wrap.quaternion.copy(branch.quaternion);
  wrap.scale.copy(branch.scale);
  wrap.add(mesh);
  return wrap;
}

const prepared = new Map<string, Promise<PreparedGear | null>>();
function prepareGear(entry: ModelEntry): Promise<PreparedGear | null> {
  if (!prepared.has(entry.id)) {
    prepared.set(
      entry.id,
      (async () => {
        if (!entry.path) return null;
        const gltf = await loadGLB(`${STUDIO.models}/${entry.path.replace(/^(\.\/)?models\//, "")}`);
        if (!gltf) return null;
        const root = gltf.scene;
        root.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.frustumCulled = false) : undefined));
        applyCelToHierarchy(root, { outlineThickness: CEL_STYLE.outline.gear, rimStrength: 0.32 });
        applyCelPipeline(root, { outlines: true, outlineWidth: 0.006, rimIntensity: 0.16, steps: 4 });
        const find = (re: RegExp) => root.children.find((c) => re.test(c.name)) ?? undefined;
        const rawLeft = find(/^(skate|gshoe)_l_root$/);
        const rawRight = find(/^(skate|gshoe)_r_root$/);
        const left = rawLeft ? flattenGearForSoftwareWebGL(rawLeft) : undefined;
        const right = rawRight ? flattenGearForSoftwareWebGL(rawRight) : undefined;
        const flatRoot = !left && !right ? flattenGearForSoftwareWebGL(root) : root;
        return { id: entry.id, root: flatRoot, left, right };
      })(),
    );
  }
  return prepared.get(entry.id)!;
}

export type LoadoutState = {
  riderId: string;
  gearClass: GearClass;
  character: "glb" | "procedural" | "loading";
  modelSource?: "meshy" | "characters" | "procedural";
  gearModel: string | null;
  sockets: string[];
};

const GEAR_FLAG = "cyberskateGearModel";

/** Live rider + gear swapping for one RiderRig. `apply` is serialised; stale requests are dropped. */
export class RiderLoadout {
  state: LoadoutState = { riderId: "chrom", gearClass: "skateboard", character: "loading", gearModel: null, sockets: [] };
  /** wrapper of the attached vehicle (bike lean is applied to it) */
  vehicle: THREE.Object3D | null = null;
  private token = 0;
  private attached: THREE.Object3D[] = [];
  private listeners = new Set<(s: LoadoutState) => void>();
  constructor(private rig: RiderRig) {}

  get gear(): GearDef {
    return GEAR[this.state.gearClass];
  }
  /** Procedural board group shows only when no board-type gear GLB replaced it. */
  boardVisible = true;

  subscribe(fn: (s: LoadoutState) => void) {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn(this.state);
  }

  async apply(entry: RosterEntry, gearClass: GearClass, reloadCharacter: boolean): Promise<LoadoutState> {
    const token = ++this.token;
    if (!entry.gear.includes(gearClass)) gearClass = entry.gear[0];
    this.state = { ...this.state, riderId: entry.id, gearClass, gearModel: null, sockets: [] };
    this.detachGear();
    if (reloadCharacter || this.state.character === "loading") {
      this.state.character = "loading";
      this.emit();
      // Do NOT detach the outgoing model here: switchRiderCharacter keeps it visible until the target is
      // prepared, then replaces it synchronously and poses the incoming model before it is shown.
      const ok = await switchRiderCharacter(this.rig, entry);
      if (token !== this.token) return this.state;
      if (!ok) detachRiderModel(this.rig); // procedural fallback: switchRiderCharacter already restored the body
      if (token !== this.token) return this.state;
      this.state.character = ok ? "glb" : "procedural";
      this.state.modelSource = ok ? (riderBinding(this.rig)?.source ?? "characters") : "procedural";
    }
    await this.attachGear(entry, gearClass, token);
    if (token === this.token) this.emit();
    return this.state;
  }

  private detachGear() {
    for (const o of this.attached) o.removeFromParent();
    this.attached = [];
    this.vehicle = null;
    this.boardVisible = true;
    this.setProceduralBoard(true);
    this.setProceduralFeet(true);
  }

  private setProceduralBoard(visible: boolean) {
    this.rig.board.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !o.userData[GEAR_FLAG]) o.visible = visible;
    });
  }
  private setProceduralFeet(visible: boolean) {
    // procedural shoes are only visible when no character GLB is bound
    if (riderBinding(this.rig)) return;
    for (const shoe of [this.rig.shoeL, this.rig.shoeR])
      shoe.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !o.userData[GEAR_FLAG]) o.visible = visible;
      });
  }

  private mount(parent: THREE.Object3D, obj: THREE.Object3D, flipToCanonical: boolean, y = 0) {
    const wrap = new THREE.Group();
    wrap.name = `gear_${obj.name}`;
    wrap.rotation.y = flipToCanonical ? Math.PI : 0;
    wrap.position.y = y;
    obj.position.set(0, 0, 0);
    obj.quaternion.identity();
    wrap.add(obj);
    wrap.traverse((o) => (o.userData[GEAR_FLAG] = true));
    parent.add(wrap);
    this.attached.push(wrap);
    return wrap;
  }

  private async attachGear(entry: RosterEntry, cls: GearClass, token: number) {
    const model = await gearModelFor(entry.id, cls);
    const gear = model ? await prepareGear(model) : null;
    if (token !== this.token || !gear) return;
    const binding = riderBinding(this.rig);
    const socket = (name: string) => binding?.nodes.get(name) ?? null;
    const def = GEAR[cls];
    const sockets: string[] = [];
    if (def.attach === "board") {
      // rig.board is the gameplay-driven socket_board (demo +Z frame, deck centre 0.09 m above contact).
      this.mount(this.rig.board, gear.root, true, cls === "broomstaff" ? 0.12 : -0.09);
      this.setProceduralBoard(false);
      sockets.push("socket_board");
    } else if (def.attach === "vehicle") {
      this.vehicle = this.mount(this.rig.root, gear.root, true);
      this.boardVisible = false;
      sockets.push("socket_vehicle");
    } else if (gear.left && gear.right) {
      // pairs: canonical sockets on the GLB rider, else procedural shoes (demo shoeL = anatomical right)
      const [sl, sr] = def.attach === "blades" ? ["socket_blade_L", "socket_blade_R"] : ["socket_grind_L", "socket_grind_R"];
      const l = socket(sl);
      const r = socket(sr);
      if (l && r) {
        this.mount(l, gear.left, false);
        this.mount(r, gear.right, false);
        sockets.push(sl, sr);
      } else {
        this.mount(this.rig.shoeR, gear.left, true, -0.06);
        this.mount(this.rig.shoeL, gear.right, true, -0.06);
        this.setProceduralFeet(true);
        sockets.push("shoeR(proc)", "shoeL(proc)");
      }
      this.boardVisible = false;
    }
    this.state = { ...this.state, gearModel: gear.id, sockets };
  }
}

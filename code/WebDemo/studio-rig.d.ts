// Typings for the Pod 4 motion runtime (rigging-motion/motion-fluidity.ts, Motion & Animation
// Fluidity Lead). Resolved by the "@studio-rig" Vite alias; typed here so WebDemo's stricter
// tsconfig does not re-typecheck Pod 4 sources (they run their own `npm run typecheck`).
declare module "@studio-rig/motion-fluidity.ts" {
  export type Tri = [number, number, number];
  export type GearKind = "board" | "blades" | "cyber_board" | "grind_shoes" | "bmx" | "ebike" | "motorcycle";
  export type MotionInput = { dt: number; gear: GearKind; maxSpeed?: number; [key: string]: unknown };
  export type BikeOutput = {
    frameLean: number;
    suspensionFront: number;
    suspensionRear: number;
    handlebarYaw: number;
    pitch: number;
  };
  export type MotionFrame = {
    state: string;
    clip: string;
    pose: {
      hipY: number; hip: Tri; chest: Tri; head: Tri; armL: Tri; armR: Tri; foreL: Tri; foreR: Tri;
      thighL: Tri; thighR: Tri; shinL: number; shinR: number; board: Tri; boardY: number; rootRot: Tri; boardOff: Tri;
    };
    playbackRate: number;
    impact: number;
    compression: number;
    expression: "Neutral" | "Happy" | "Angry" | "Shocked" | "Laughing";
    boardSpin: Tri;
    boardVisible: boolean;
    shadowVisible: boolean;
    bank: number;
    bike: BikeOutput | null;
    secondary: Record<string, Tri>;
    events: string[];
  };
  type Obj = {
    rotation: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown };
    position: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown };
    visible: boolean;
  };
  export type RigLike = {
    root: Obj; hips: Obj; chest: Obj; head: Obj; armL: Obj; armR: Obj; forearmL: Obj; forearmR: Obj;
    thighL: Obj; thighR: Obj; shinL: Obj; shinR: Obj; shoeL: Obj; shoeR: Obj; board: Obj;
    wheels?: Array<{ rotation: { x: number } }>;
  };
  export class MotionFluidityController {
    constructor(opts?: { characterId?: string; skeletonSpec?: unknown; contactSolve?: boolean });
    state: string;
    update(inp: MotionInput): MotionFrame;
    static fromSim(sim: unknown, lean: number, dt: number, extra?: Partial<MotionInput>): MotionInput;
  }
  export function applyToRig(rig: RigLike, f: MotionFrame, wheelSpin?: number): void;
}

// Pod 4 transition matrix (rigging-motion/blend-curves.ts): spring/cubic easing only.
declare module "@studio-rig/blend-curves.ts" {
  export type CurveName = "smoothstep" | "smootherstep" | "sCurve" | "cubicHermite" | "easeOutExpo" | "criticalSpring";
  export type TransitionRule = {
    from: string;
    to: string;
    allowed: boolean;
    baseDuration: number;
    duration: number;
    locked: boolean;
    upperDuration: number;
    curve: CurveName;
    sync: "phase" | "poseMatch" | "inertial" | "none";
    interrupt: "immediate" | "window";
    via: string | null;
  };
  export function getTransition(from: string, to: string): TransitionRule;
}

// Rigging & Skeleton Lead's canonical spec (secondaryChainTemplates + characters[].secondaryChains used here).
declare module "@studio-rig/skeleton-spec.json" {
  const spec: {
    secondaryChainTemplates?: unknown[];
    characters?: Array<{ id: string; secondaryChains: string[] }>;
    [key: string]: unknown;
  };
  export default spec;
}

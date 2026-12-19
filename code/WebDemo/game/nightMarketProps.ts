/**
 * CyberSkate WebDemo — Stylized Cel-Shaded Night Market Arena Props (Pod 3: 3D Environment & Prop Modeler).
 *
 * Self-contained, 60 FPS WebGL prop system wired directly to sim.ts collision coordinates:
 *  1. Stylized Grind Rails (straight, sloped/kinked, and curved rails with posts, base flanges,
 *     glowing end-caps, and under-rail neon trim) aligned 1:1 to RAILS.
 *  2. Neon Billboards (rooftop & street-side steel truss frames, catwalk brackets, neon perimeter tubes,
 *     UV-mapped faces that load Art & UI Director textures from /assets/arena/ with crisp procedural
 *     cel-shaded cyberpunk CanvasTexture fallbacks).
 *  3. Speed Ramps & Boost Pads (solid exact-slope wedge ramps with hazard side skirts, chrome coping,
 *     and scrolling emissive chevron strips aligned 1:1 to RAMPS, plus glowing approach boost pads).
 *  4. Night Market Street Props (instanced kiosks/stalls, hazard barriers, neon pylons, and benches).
 */
import * as THREE from "three";
import { isSoftwareWebGLMode, optimizeTextureForSoftwareWebGL } from "./perf";
import { CEL_STYLE, createCelMaterial, createInkOutlineMaterial } from "./celShading";
import type { Rail, Ramp } from "./sim";
import { assetUrl, loadTexture, studioHas } from "./assets";

export type RailPoint = { x: number; y: number; z: number };

export type RailPathDef = {
  kind: "polyline";
  points: RailPoint[];
  neonColor?: number;
};

export type CurvedRailDef = {
  kind: "curved";
  points: RailPoint[];
  segments?: number;
  neonColor?: number;
};

export type StylizedRailDef = RailPathDef | CurvedRailDef;

export type NightMarketPropsOptions = {
  rails: readonly Rail[];
  ramps: readonly Ramp[];
  /** Optional extra sloped/kinked or curved rails (visual/expanded layouts). */
  extraRails?: readonly StylizedRailDef[];
  mobile?: boolean;
};

export type NightMarketPropsStats = {
  rails: number;
  billboards: number;
  ramps: number;
  boostPads: number;
  kiosks: number;
  barriers: number;
  pylons: number;
  benches: number;
  loadedBillboardTextures: string[];
  /** Ramp / boost pad / rail / hazard art textures successfully applied. */
  loadedArenaTextures: string[];
  estimatedDrawCalls: number;
};

export type NightMarketPropsHandle = {
  group: THREE.Group;
  stats: NightMarketPropsStats;
  update: (dt: number, elapsedSec: number) => void;
  dispose: () => void;
};

// ---------------------------------------------------------------------------
// Helpers & Procedural Cel-Shaded Texture Generators
// ---------------------------------------------------------------------------

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  return [canvas, ctx];
}

function createHazardTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = "#161926";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#ffd633";
  const stripe = 32;
  for (let i = -256; i < 512; i += stripe * 2) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + stripe, 0);
    ctx.lineTo(i + stripe - 256, 256);
    ctx.lineTo(i - 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  // Crisp dark ink border band top & bottom
  ctx.fillStyle = "#0e0d18";
  ctx.fillRect(0, 0, 256, 18);
  ctx.fillRect(0, 238, 256, 18);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.needsUpdate = true;
  return tex;
}

function createChevronTexture(primaryHex: string, accentHex: string): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = "#0c1020";
  ctx.fillRect(0, 0, 256, 512);

  // Subtle side rails
  ctx.fillStyle = accentHex;
  ctx.fillRect(10, 0, 12, 512);
  ctx.fillRect(234, 0, 12, 512);

  // Bold cel-shaded chevrons pointing upward (UV +V -> launch direction)
  for (let i = 0; i < 4; i++) {
    const baseY = i * 128 + 20;
    ctx.fillStyle = i % 2 === 0 ? primaryHex : accentHex;
    ctx.beginPath();
    ctx.moveTo(36, baseY + 86);
    ctx.lineTo(128, baseY + 12);
    ctx.lineTo(220, baseY + 86);
    ctx.lineTo(220, baseY + 112);
    ctx.lineTo(128, baseY + 42);
    ctx.lineTo(36, baseY + 112);
    ctx.closePath();
    ctx.fill();

    // Inner bright highlight core
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(62, baseY + 82);
    ctx.lineTo(128, baseY + 28);
    ctx.lineTo(194, baseY + 82);
    ctx.lineTo(194, baseY + 90);
    ctx.lineTo(128, baseY + 38);
    ctx.lineTo(62, baseY + 90);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

type BillboardTheme = {
  id: string;
  headline: string;
  subline: string;
  jpTag: string;
  bgA: string;
  bgB: string;
  accent: string;
  accent2: string;
  frameNeon: number;
  candidates: string[];
  /** Matching Art & UI Director emissive mask (neon pixels only). */
  emissive?: string;
};

function createBillboardCanvasTexture(theme: BillboardTheme): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  // Bold split cel background
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, theme.bgA);
  grad.addColorStop(1, theme.bgB);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Diagonal JSRF graphic slash
  ctx.fillStyle = theme.accent;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.moveTo(310, 0);
  ctx.lineTo(512, 0);
  ctx.lineTo(420, 256);
  ctx.lineTo(220, 256);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Geometric halftone / cyber grid corner accents
  ctx.strokeStyle = theme.accent2;
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 484, 228);

  ctx.fillStyle = theme.accent;
  ctx.fillRect(14, 14, 150, 34);
  ctx.fillStyle = "#0e0d18";
  ctx.font = "900 20px system-ui, -apple-system, sans-serif";
  ctx.fillText(theme.jpTag, 24, 38);

  // Main headline with hard cel drop-shadow
  ctx.font = "italic 900 54px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#0e0d18";
  ctx.fillText(theme.headline, 30, 134);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(theme.headline, 24, 128);

  // Subline pill bar
  ctx.fillStyle = theme.accent2;
  ctx.fillRect(24, 156, 360, 40);
  ctx.fillStyle = "#0e0d18";
  ctx.font = "800 24px system-ui, -apple-system, sans-serif";
  ctx.fillText(theme.subline, 36, 184);

  // Cyber barcode / speed chevrons bottom-right
  ctx.fillStyle = theme.accent;
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(408 + i * 14, 156, i % 2 === 0 ? 8 : 4, 40);
  }

  // Subtle CRT scanlines
  ctx.fillStyle = "rgba(14, 13, 24, 0.16)";
  for (let y = 0; y < 256; y += 6) {
    ctx.fillRect(0, y, 512, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = isSoftwareWebGLMode() ? 1 : 4;
  optimizeTextureForSoftwareWebGL(tex, 512);
  tex.needsUpdate = true;
  return tex;
}

function createAwningTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 128);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const stripes = 8;
  const sw = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#ff3d8a" : "#181d33";
    ctx.fillRect(i * sw, 0, sw, 128);
  }
  ctx.fillStyle = "#3df0ff";
  ctx.fillRect(0, 108, 256, 20);
  ctx.fillStyle = "#0e0d18";
  ctx.fillRect(0, 104, 256, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Public Helpers for Sloped / Kinked & Curved Rail Definitions
// ---------------------------------------------------------------------------

export function createKinkedRailPath(points: RailPoint[], neonColor = 0x3df0ff): RailPathDef {
  return { kind: "polyline", points, neonColor };
}

export function createCurvedRailPath(
  points: RailPoint[],
  segments = 16,
  neonColor = 0xff3d8a,
): CurvedRailDef {
  return { kind: "curved", points, segments, neonColor };
}

// ---------------------------------------------------------------------------
// Main Builder
// ---------------------------------------------------------------------------

/**
 * Loads an Art & UI Director arena PNG only if /studio-index.json lists it (or the index is
 * unavailable and a HEAD probe confirms an image). Resolves null on any failure so callers keep
 * their procedural cel-shaded fallback texture.
 */
async function loadArenaTexture(url: string): Promise<THREE.Texture | null> {
  try {
    if (!(await studioHas(url))) return null;
    const tex = await loadTexture(url);
    if (!tex) return null;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = isSoftwareWebGLMode() ? 1 : 4;
  optimizeTextureForSoftwareWebGL(tex, 512);
    return tex;
  } catch {
    return null;
  }
}

export function mountNightMarketProps(
  scene: THREE.Scene,
  opts: NightMarketPropsOptions,
): NightMarketPropsHandle {
  const group = new THREE.Group();
  group.name = "NightMarketArenaProps";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  let disposed = false;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture | null>(t: T): T => {
    if (t) textures.push(t);
    return t;
  };

  const mobile = Boolean(opts.mobile);
  const dummy = new THREE.Object3D();
  const upY = new THREE.Vector3(0, 1, 0);
  const tmpDir = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  // Shared unit primitives
  const unitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const unitCyl = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, mobile ? 6 : 8));

  // Shared cel-shaded materials
  const darkSteelMat = trackMat(
    createCelMaterial({
      color: 0x20283d,
      rimColor: 0x62d8ff,
      rimStrength: 0.24,
    }),
  );
  const chromeMat = trackMat(
    createCelMaterial({
      color: 0xd8f6ff,
      emissive: 0x2bc4e8,
      emissiveIntensity: 0.42,
      rimColor: 0xffffff,
      rimStrength: 0.58,
    }),
  );
  const concreteMat = trackMat(
    createCelMaterial({
      color: 0x353c52,
      rimColor: 0x7cf6ff,
      rimStrength: 0.16,
    }),
  );
  const inkOutlineMat = createInkOutlineMaterial(CEL_STYLE.outline.world, CEL_STYLE.inkColor);

  const hazardTex = trackTex(createHazardTexture());
  const hazardMat = trackMat(
    createCelMaterial({
      color: 0xffffff,
      map: hazardTex,
      rimColor: 0xffd633,
      rimStrength: 0.2,
    }),
  );

  let rampChevronTex: THREE.Texture | null = trackTex(createChevronTexture("#3df0ff", "#ff3d8a"));
  if (rampChevronTex) rampChevronTex.repeat.set(1, 2.2);
  const rampChevronMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: rampChevronTex,
      toneMapped: false,
    }),
  );

  let padChevronTex: THREE.Texture | null = trackTex(createChevronTexture("#b8ff3d", "#3df0ff"));
  if (padChevronTex) padChevronTex.repeat.set(1, 1.4);
  const padChevronMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: padChevronTex,
      toneMapped: false,
    }),
  );

  const neonGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    }),
  );

  let estimatedDrawCalls = 0;

  // =========================================================================
  // 1. STYLIZED GRIND RAILS (straight, sloped/kinked, curved)
  // =========================================================================
  const railNeonPalette = [0x3df0ff, 0xff3d8a, 0xb8ff3d, 0xffa62b];
  const allRailDefs: StylizedRailDef[] = opts.rails.map((r, idx) => ({
    kind: "polyline",
    points: [
      { x: r.ax, y: r.ay, z: r.az },
      { x: r.bx, y: r.by, z: r.bz },
    ],
    neonColor: railNeonPalette[idx % railNeonPalette.length],
  }));
  if (opts.extraRails) allRailDefs.push(...opts.extraRails);

  type SegmentRec = {
    a: THREE.Vector3;
    b: THREE.Vector3;
    neonColor: number;
  };
  type PostRec = { x: number; y: number; z: number; neonColor: number };
  type CapRec = { x: number; y: number; z: number; neonColor: number };
  type BraceRec = { a: THREE.Vector3; b: THREE.Vector3 };

  const straightSegs: SegmentRec[] = [];
  const posts: PostRec[] = [];
  const caps: CapRec[] = [];
  const braces: BraceRec[] = [];

  for (const def of allRailDefs) {
    const colorHex = def.neonColor ?? 0x3df0ff;
    if (def.points.length < 2) continue;

    if (def.kind === "curved" && def.points.length >= 3) {
      const vecs = def.points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
      const curve = new THREE.CatmullRomCurve3(vecs);
      const segs = def.segments ?? (mobile ? 12 : 20);
      const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, segs, 0.058, mobile ? 6 : 8, false));
      const tubeMesh = new THREE.Mesh(tubeGeo, chromeMat);
      group.add(tubeMesh);
      estimatedDrawCalls += 1;

      // Under-rail neon trim curve
      const trimVecs = vecs.map((v) => new THREE.Vector3(v.x, Math.max(0.08, v.y - 0.09), v.z));
      const trimCurve = new THREE.CatmullRomCurve3(trimVecs);
      const trimGeo = trackGeo(new THREE.TubeGeometry(trimCurve, segs, 0.024, 5, false));
      const trimMat = trackMat(new THREE.MeshBasicMaterial({ color: colorHex, toneMapped: false }));
      group.add(new THREE.Mesh(trimGeo, trimMat));
      estimatedDrawCalls += 1;

      // Sample posts along curve
      const curveLen = curve.getLength();
      const postCount = Math.max(2, Math.ceil(curveLen / 5.0) + 1);
      for (let i = 0; i < postCount; i++) {
        const pt = curve.getPoint(i / (postCount - 1));
        posts.push({ x: pt.x, y: pt.y, z: pt.z, neonColor: colorHex });
      }
      caps.push({ x: vecs[0].x, y: vecs[0].y, z: vecs[0].z, neonColor: colorHex });
      const last = vecs[vecs.length - 1];
      caps.push({ x: last.x, y: last.y, z: last.z, neonColor: colorHex });
      continue;
    }

    // Polyline (straight or sloped/kinked)
    const pts = def.points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    caps.push({ x: pts[0].x, y: pts[0].y, z: pts[0].z, neonColor: colorHex });
    const endPt = pts[pts.length - 1];
    caps.push({ x: endPt.x, y: endPt.y, z: endPt.z, neonColor: colorHex });

    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const len = a.distanceTo(b);
      if (len < 0.05) continue;
      straightSegs.push({ a, b, neonColor: colorHex });

      // Anchor posts at segment ends (slightly inset on outer ends) + intermediate supports every ~5m
      const spans = Math.max(1, Math.round(len / 5.2));
      for (let k = 0; k <= spans; k++) {
        if (s > 0 && k === 0) continue; // avoid duplicating shared kink post
        let t = k / spans;
        if (s === 0 && k === 0 && len > 1.2) t = 0.25 / len;
        if (s === pts.length - 2 && k === spans && len > 1.2) t = 1 - 0.25 / len;
        const px = THREE.MathUtils.lerp(a.x, b.x, t);
        const py = THREE.MathUtils.lerp(a.y, b.y, t);
        const pz = THREE.MathUtils.lerp(a.z, b.z, t);
        posts.push({ x: px, y: py, z: pz, neonColor: colorHex });
      }

      // Add crisp diagonal truss braces for elevated sky-rails (y > 1.8 m)
      if (a.y > 1.8 && b.y > 1.8) {
        const spansTall = Math.max(1, Math.round(len / 5.2));
        for (let k = 0; k < spansTall; k++) {
          const t0 = k / spansTall;
          const t1 = (k + 1) / spansTall;
          const p0 = new THREE.Vector3().lerpVectors(a, b, t0);
          const p1 = new THREE.Vector3().lerpVectors(a, b, t1);
          braces.push({
            a: new THREE.Vector3(p0.x, Math.max(0.35, p0.y * 0.45), p0.z),
            b: new THREE.Vector3(p1.x, Math.max(0.45, p1.y - 0.22), p1.z),
          });
        }
      }
    }
  }

  // Batch straight/kinked rail chrome bars + ink outline + under-rail neon trim
  if (straightSegs.length > 0) {
    const railBarGeo = trackGeo(new THREE.CylinderGeometry(0.058, 0.058, 1, mobile ? 6 : 10));
    const railBarInst = new THREE.InstancedMesh(railBarGeo, chromeMat, straightSegs.length);
    const railOutlineInst = new THREE.InstancedMesh(railBarGeo, inkOutlineMat, straightSegs.length);
    const railNeonInst = new THREE.InstancedMesh(unitBox, neonGlowMat, straightSegs.length);

    for (let i = 0; i < straightSegs.length; i++) {
      const { a, b, neonColor } = straightSegs[i];
      tmpDir.subVectors(b, a);
      const len = tmpDir.length();
      tmpDir.divideScalar(len);
      tmpMid.addVectors(a, b).multiplyScalar(0.5);

      dummy.position.copy(tmpMid);
      dummy.quaternion.setFromUnitVectors(upY, tmpDir);
      dummy.scale.set(1, len, 1);
      dummy.updateMatrix();
      railBarInst.setMatrixAt(i, dummy.matrix);
      railOutlineInst.setMatrixAt(i, dummy.matrix);

      // Under-rail neon trim strip tucked directly beneath the grind bar
      dummy.position.set(tmpMid.x, Math.max(0.06, tmpMid.y - 0.082), tmpMid.z);
      dummy.quaternion.setFromUnitVectors(upY, tmpDir);
      dummy.scale.set(0.036, Math.max(0.1, len - 0.16), 0.036);
      dummy.updateMatrix();
      railNeonInst.setMatrixAt(i, dummy.matrix);
      railNeonInst.setColorAt(i, tmpColor.setHex(neonColor));
    }
    railBarInst.instanceMatrix.needsUpdate = true;
    railOutlineInst.instanceMatrix.needsUpdate = true;
    railNeonInst.instanceMatrix.needsUpdate = true;
    if (railNeonInst.instanceColor) railNeonInst.instanceColor.needsUpdate = true;
    group.add(railBarInst, railOutlineInst, railNeonInst);
    estimatedDrawCalls += 3;
  }

  // Batch rail support posts + flanged base plates + mounting collars
  if (posts.length > 0) {
    const postInst = new THREE.InstancedMesh(unitCyl, darkSteelMat, posts.length);
    const flangeGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.21, 0.05, 8));
    const flangeInst = new THREE.InstancedMesh(flangeGeo, darkSteelMat, posts.length);
    const collarGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.058, 0.09, 8));
    const collarInst = new THREE.InstancedMesh(collarGeo, chromeMat, posts.length);

    for (let i = 0; i < posts.length; i++) {
      const p = posts[i];
      const postH = Math.max(0.08, p.y - 0.04);
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(p.x, postH * 0.5, p.z);
      dummy.scale.set(0.095, postH, 0.095);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);

      // Base flange anchored cleanly at Y=0
      dummy.position.set(p.x, 0.025, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flangeInst.setMatrixAt(i, dummy.matrix);

      // Upper gusset collar right under the bar
      dummy.position.set(p.x, Math.max(0.08, p.y - 0.07), p.z);
      dummy.updateMatrix();
      collarInst.setMatrixAt(i, dummy.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    flangeInst.instanceMatrix.needsUpdate = true;
    collarInst.instanceMatrix.needsUpdate = true;
    group.add(postInst, flangeInst, collarInst);
    estimatedDrawCalls += 3;
  }

  // Optional truss braces on tall rails
  if (braces.length > 0) {
    const braceInst = new THREE.InstancedMesh(unitCyl, darkSteelMat, braces.length);
    for (let i = 0; i < braces.length; i++) {
      const { a, b } = braces[i];
      tmpDir.subVectors(b, a);
      const len = tmpDir.length();
      tmpDir.divideScalar(len);
      tmpMid.addVectors(a, b).multiplyScalar(0.5);
      dummy.position.copy(tmpMid);
      dummy.quaternion.setFromUnitVectors(upY, tmpDir);
      dummy.scale.set(0.055, len, 0.055);
      dummy.updateMatrix();
      braceInst.setMatrixAt(i, dummy.matrix);
    }
    braceInst.instanceMatrix.needsUpdate = true;
    group.add(braceInst);
    estimatedDrawCalls += 1;
  }

  // Rounded/beveled glowing neon end-caps
  if (caps.length > 0) {
    const capGeo = trackGeo(new THREE.SphereGeometry(0.082, 8, 6));
    const capInst = new THREE.InstancedMesh(capGeo, neonGlowMat, caps.length);
    for (let i = 0; i < caps.length; i++) {
      const c = caps[i];
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(c.x, c.y, c.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);
      capInst.setColorAt(i, tmpColor.setHex(c.neonColor));
    }
    capInst.instanceMatrix.needsUpdate = true;
    if (capInst.instanceColor) capInst.instanceColor.needsUpdate = true;
    group.add(capInst);
    estimatedDrawCalls += 1;
  }

  // =========================================================================
  // 2. NEON BILLBOARDS (Rooftop & Street-Side + /assets/arena/ Texture Loader)
  // =========================================================================
  type BillboardPlacement = {
    x: number;
    baseY: number;
    z: number;
    yaw: number;
    w: number;
    h: number;
    legH: number;
    theme: BillboardTheme;
  };

  const billboardPlacements: BillboardPlacement[] = [
    {
      // Rooftop North Hero (atop building at [-2, 13, 6, -33])
      x: -2,
      baseY: 13.0,
      z: -31.0,
      yaw: 0,
      w: 7.8,
      h: 3.4,
      legH: 1.4,
      theme: {
        id: "night_market",
        headline: "NIGHT MARKET",
        subline: "CYBERSKATE // SECTOR 09",
        jpTag: "深夜市場 // 09",
        bgA: "#161136",
        bgB: "#2e104d",
        accent: "#3df0ff",
        accent2: "#ff3d8a",
        frameNeon: 0x3df0ff,
        candidates: [
          assetUrl("/assets/arena/billboards/bb_cyberskate_nightmarket.png"),
        ],
        emissive: assetUrl("/assets/arena/billboards/bb_cyberskate_nightmarket_emissive.png"),
      },
    },
    {
      // Rooftop West (atop building at [-24, 11, 6, -8])
      x: -21.8,
      baseY: 11.0,
      z: -8,
      yaw: Math.PI * 0.5,
      w: 6.4,
      h: 3.0,
      legH: 1.3,
      theme: {
        id: "hyper_boost",
        headline: "HYPER BOOST",
        subline: "MAX VELOCITY // OVERDRIVE",
        jpTag: "ブースト // 2099",
        bgA: "#121c38",
        bgB: "#0f3347",
        accent: "#b8ff3d",
        accent2: "#3df0ff",
        frameNeon: 0xb8ff3d,
        candidates: [
          assetUrl("/assets/arena/billboards/bb_neon_phantoms.png"),
        ],
        emissive: assetUrl("/assets/arena/billboards/bb_neon_phantoms_emissive.png"),
      },
    },
    {
      // Rooftop North-East (atop building at [22, 17, 8, -24])
      x: 19.6,
      baseY: 17.0,
      z: -21.8,
      yaw: -Math.PI * 0.25,
      w: 7.0,
      h: 3.2,
      legH: 1.5,
      theme: {
        id: "neon_ramen",
        headline: "NEON RAMEN",
        subline: "OPEN 24H // HOT BROTH",
        jpTag: "電脳拉麺 // 屋台",
        bgA: "#2b0f2f",
        bgB: "#4d1433",
        accent: "#ffa62b",
        accent2: "#ff3d8a",
        frameNeon: 0xff3d8a,
        candidates: [
          assetUrl("/assets/arena/billboards/bb_ramen_synth_ad.png"),
        ],
        emissive: assetUrl("/assets/arena/billboards/bb_ramen_synth_ad_emissive.png"),
      },
    },
    {
      // Rooftop South-East (atop building at [14, 10, 6, 31])
      x: 14,
      baseY: 10.0,
      z: 28.5,
      yaw: Math.PI,
      w: 6.4,
      h: 3.0,
      legH: 1.3,
      theme: {
        id: "grind_or_die",
        headline: "GRIND OR DIE",
        subline: "SHIBUYA PRO CIRCUIT",
        jpTag: "渋谷区 // PRO",
        bgA: "#111633",
        bgB: "#25144a",
        accent: "#ff3d8a",
        accent2: "#3df0ff",
        frameNeon: 0xff3d8a,
        candidates: [
          assetUrl("/assets/arena/billboards/bb_skate_or_die.png"),
        ],
        emissive: assetUrl("/assets/arena/billboards/bb_skate_or_die_emissive.png"),
      },
    },
    {
      // Street-Side Truss Billboard West (clear of ramp & rails, anchored at Y=0)
      x: -16.5,
      baseY: 0,
      z: -24.5,
      yaw: Math.PI * 0.22,
      w: 5.0,
      h: 2.5,
      legH: 3.6,
      theme: {
        id: "turbo_decks",
        headline: "TURBO DECKS",
        subline: "HOVER // BLADES // BOARDS",
        jpTag: "ギアショップ",
        bgA: "#131936",
        bgB: "#1e2e52",
        accent: "#3df0ff",
        accent2: "#ffd633",
        frameNeon: 0xffd633,
        candidates: [
          assetUrl("/assets/arena/billboards/bb_volt_vandals.png"),
        ],
        emissive: assetUrl("/assets/arena/billboards/bb_volt_vandals_emissive.png"),
      },
    },
    {
      // Street-Side Truss Billboard East (clear of Rail 2 at x=18, anchored at Y=0)
      x: 24.5,
      baseY: 0,
      z: 3.5,
      yaw: -Math.PI * 0.5,
      w: 5.0,
      h: 2.5,
      legH: 3.5,
      theme: {
        id: "volt_vandals",
        headline: "TAG THE CITY",
        subline: "GRAFFITI // COMBO x10",
        jpTag: "グラフィティ",
        bgA: "#1c0e36",
        bgB: "#33144a",
        accent: "#b8ff3d",
        accent2: "#ff3d8a",
        frameNeon: 0x3df0ff,
        candidates: [
          assetUrl("/assets/arena/billboards/bb_zeno_tag.png"),
        ],
        emissive: assetUrl("/assets/arena/billboards/bb_zeno_tag_emissive.png"),
      },
    },
  ];

  // Collect instanced steel frame parts + neon border tubes across all billboards
  const bbSteelMatrices: THREE.Matrix4[] = [];
  const bbNeonRecords: { mat: THREE.Matrix4; color: number }[] = [];
  const loadedBillboardTextures: string[] = [];
  const loadedArenaTextures: string[] = [];

  const pushLocalBox = (
    parentMat: THREE.Matrix4,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    target: THREE.Matrix4[],
  ) => {
    dummy.position.set(lx, ly, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    target.push(parentMat.clone().multiply(dummy.matrix));
  };

  const pushLocalNeon = (
    parentMat: THREE.Matrix4,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    color: number,
  ) => {
    dummy.position.set(lx, ly, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    bbNeonRecords.push({ mat: parentMat.clone().multiply(dummy.matrix), color });
  };

  const parentHelper = new THREE.Object3D();

  for (const bb of billboardPlacements) {
    const centerY = bb.baseY + bb.legH + bb.h * 0.5;
    parentHelper.position.set(bb.x, bb.baseY, bb.z);
    parentHelper.rotation.set(0, bb.yaw, 0);
    parentHelper.scale.set(1, 1, 1);
    parentHelper.updateMatrix();
    const pMat = parentHelper.matrix.clone();

    // Backing panel housing
    pushLocalBox(pMat, 0, bb.legH + bb.h * 0.5, -0.18, bb.w + 0.34, bb.h + 0.34, 0.24, bbSteelMatrices);
    // Twin support legs anchored at baseY
    const legOffX = bb.w * 0.36;
    pushLocalBox(pMat, -legOffX, (bb.legH + bb.h * 0.35) * 0.5, -0.24, 0.24, bb.legH + bb.h * 0.35, 0.24, bbSteelMatrices);
    pushLocalBox(pMat, legOffX, (bb.legH + bb.h * 0.35) * 0.5, -0.24, 0.24, bb.legH + bb.h * 0.35, 0.24, bbSteelMatrices);
    // Cross-truss horizontal bar between legs
    pushLocalBox(pMat, 0, bb.legH * 0.55, -0.24, legOffX * 2, 0.14, 0.14, bbSteelMatrices);
    // Bottom catwalk deck + handrail in front of billboard
    pushLocalBox(pMat, 0, bb.legH - 0.12, 0.42, bb.w + 0.2, 0.08, 0.65, bbSteelMatrices);
    pushLocalBox(pMat, 0, bb.legH + 0.55, 0.72, bb.w + 0.2, 0.06, 0.06, bbSteelMatrices);

    // Glowing neon perimeter tubes (top, bottom, left, right)
    const halfW = bb.w * 0.5 + 0.12;
    const halfH = bb.h * 0.5 + 0.12;
    const boardMidY = bb.legH + bb.h * 0.5;
    pushLocalNeon(pMat, 0, boardMidY + halfH, 0.02, bb.w + 0.32, 0.09, 0.09, bb.theme.frameNeon);
    pushLocalNeon(pMat, 0, boardMidY - halfH, 0.02, bb.w + 0.32, 0.09, 0.09, bb.theme.frameNeon);
    pushLocalNeon(pMat, -halfW, boardMidY, 0.02, 0.09, bb.h + 0.24, 0.09, bb.theme.frameNeon);
    pushLocalNeon(pMat, halfW, boardMidY, 0.02, 0.09, bb.h + 0.24, 0.09, bb.theme.frameNeon);

    // UV-mapped display plane with procedural cel-shaded fallback + async /assets/arena/ upgrade
    const fallbackTex = trackTex(createBillboardCanvasTexture(bb.theme));
    const faceMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: fallbackTex,
        toneMapped: false,
      }),
    );
    const faceGeo = trackGeo(new THREE.PlaneGeometry(bb.w, bb.h));
    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
    faceMesh.position.set(bb.x, centerY, bb.z);
    faceMesh.rotation.set(0, bb.yaw, 0);
    // Offset forward slightly from backing panel along local +Z
    faceMesh.translateZ(0.01);
    group.add(faceMesh);
    estimatedDrawCalls += 1;

    // Non-blocking texture upgrade from Art & UI Director's /assets/arena/ pack.
    // studioHas() consults /studio-index.json first so a missing file is never requested (no 404 noise).
    if (typeof fetch === "function") {
      void (async () => {
        for (const candidateUrl of bb.theme.candidates) {
          if (disposed) return;
          const loaded = await loadArenaTexture(candidateUrl);
          if (disposed) {
            loaded?.dispose();
            return;
          }
          if (!loaded) continue;
          textures.push(loaded);
          faceMat.map = loaded;
          faceMat.needsUpdate = true;
          loadedBillboardTextures.push(candidateUrl);
          // Emissive mask overlay: unlit additive pass so the neon pixels glow at night.
          if (bb.theme.emissive && !isSoftwareWebGLMode()) {
            const glow = await loadArenaTexture(bb.theme.emissive);
            if (disposed) {
              glow?.dispose();
              return;
            }
            if (glow) {
              textures.push(glow);
              const glowMat = trackMat(
                new THREE.MeshBasicMaterial({
                  map: glow,
                  blending: THREE.AdditiveBlending,
                  transparent: true,
                  opacity: 0.55,
                  depthWrite: false,
                  toneMapped: false,
                }),
              );
              const glowMesh = new THREE.Mesh(faceGeo, glowMat);
              glowMesh.position.copy(faceMesh.position);
              glowMesh.rotation.copy(faceMesh.rotation);
              glowMesh.translateZ(0.012);
              group.add(glowMesh);
              estimatedDrawCalls += 1;
              loadedBillboardTextures.push(bb.theme.emissive);
            }
          }
          return;
        }
      })();
    }
  }

  // Instantiate billboard steel structures & neon tubes
  const bbSteelInst = new THREE.InstancedMesh(unitBox, darkSteelMat, bbSteelMatrices.length);
  for (let i = 0; i < bbSteelMatrices.length; i++) bbSteelInst.setMatrixAt(i, bbSteelMatrices[i]);
  bbSteelInst.instanceMatrix.needsUpdate = true;
  group.add(bbSteelInst);
  estimatedDrawCalls += 1;

  const bbNeonInst = new THREE.InstancedMesh(unitBox, neonGlowMat, bbNeonRecords.length);
  for (let i = 0; i < bbNeonRecords.length; i++) {
    bbNeonInst.setMatrixAt(i, bbNeonRecords[i].mat);
    bbNeonInst.setColorAt(i, tmpColor.setHex(bbNeonRecords[i].color));
  }
  bbNeonInst.instanceMatrix.needsUpdate = true;
  if (bbNeonInst.instanceColor) bbNeonInst.instanceColor.needsUpdate = true;
  group.add(bbNeonInst);
  estimatedDrawCalls += 1;

  // =========================================================================
  // 3. SPEED RAMPS (exact sim.ts alignment) & GLOWING BOOST PADS
  // =========================================================================
  const rampDeckMat = trackMat(
    createCelMaterial({
      color: 0x222c44,
      emissive: 0x161d38,
      emissiveIntensity: 0.35,
      rimColor: 0xff3d8a,
      rimStrength: 0.38,
    }),
  );

  for (const ramp of opts.ramps) {
    const rampGroup = new THREE.Group();
    rampGroup.position.set(ramp.x, 0, ramp.z);
    rampGroup.rotation.y = ramp.heading;

    const hw = ramp.width * 0.5;
    const hl = ramp.length * 0.5;
    const h = ramp.height;

    // Exact right-triangle wedge matching sim.ts onRamp():
    //   local z = +hl -> ground entry (y = 0)
    //   local z = -hl -> launch lip   (y = h)
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(-hl, 0);
    wedgeShape.lineTo(hl, 0);
    wedgeShape.lineTo(hl, h);
    wedgeShape.closePath();

    // Extrude along +Z in shape space, then rotate so shape +X -> local -Z (forward)
    const wedgeGeo = trackGeo(
      new THREE.ExtrudeGeometry(wedgeShape, {
        depth: ramp.width,
        bevelEnabled: false,
      }),
    );
    // Center width on X, map shape X -> -Z, shape Y -> +Y
    wedgeGeo.translate(0, 0, -hw);
    wedgeGeo.rotateY(Math.PI * 0.5);
    // Now: shape x = -hl -> local z = +hl (y=0); shape x = +hl -> local z = -hl (y=h)!
    const wedgeMesh = new THREE.Mesh(wedgeGeo, rampDeckMat);
    rampGroup.add(wedgeMesh);
    estimatedDrawCalls += 1;

    // Hazard-striped side skirts (left & right recessed side panels)
    const skirtGeo = trackGeo(new THREE.ShapeGeometry(wedgeShape));
    skirtGeo.rotateY(Math.PI * 0.5);
    const leftSkirt = new THREE.Mesh(skirtGeo, hazardMat);
    leftSkirt.position.x = -hw - 0.015;
    // Flip facing outward on -X
    leftSkirt.scale.z = 1;
    const rightSkirt = new THREE.Mesh(skirtGeo, hazardMat);
    rightSkirt.position.x = hw + 0.015;
    hazardMat.side = THREE.DoubleSide;
    rampGroup.add(leftSkirt, rightSkirt);
    estimatedDrawCalls += 2;

    // Chrome coping bar across the top launch lip (z = -hl, y = h)
    const copingGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.075, ramp.width + 0.16, 8));
    copingGeo.rotateZ(Math.PI * 0.5);
    const copingMesh = new THREE.Mesh(copingGeo, chromeMat);
    copingMesh.position.set(0, h, -hl);
    rampGroup.add(copingMesh);
    estimatedDrawCalls += 1;

    // Glowing scrolling chevron strip embedded flush on the ramp slope
    const slopeLen = Math.hypot(ramp.length, ramp.height);
    const slopeAngle = Math.atan2(ramp.height, ramp.length);
    const stripW = Math.min(ramp.width * 0.52, 3.2);
    const stripGeo = trackGeo(new THREE.PlaneGeometry(stripW, slopeLen - 0.4));
    const stripMesh = new THREE.Mesh(stripGeo, rampChevronMat);
    // Place flush 0.025 m above the slope midline
    const ny = Math.cos(slopeAngle);
    const nz = Math.sin(slopeAngle);
    stripMesh.position.set(0, h * 0.5 + ny * 0.025, nz * 0.025);
    stripMesh.rotation.x = -Math.PI * 0.5 + slopeAngle;
    rampGroup.add(stripMesh);
    estimatedDrawCalls += 1;

    // Glowing neon side edge rails along the slope
    const edgeGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.09, slopeLen));
    const leftEdge = new THREE.Mesh(edgeGeo, neonGlowMat);
    leftEdge.position.set(-hw + 0.08, h * 0.5 + 0.05, 0);
    leftEdge.rotation.x = slopeAngle;
    const rightEdge = new THREE.Mesh(edgeGeo, neonGlowMat);
    rightEdge.position.set(hw - 0.08, h * 0.5 + 0.05, 0);
    rightEdge.rotation.x = slopeAngle;
    rampGroup.add(leftEdge, rightEdge);
    estimatedDrawCalls += 2;

    group.add(rampGroup);
  }

  // Glowing Boost Pads (guiding players into both ramps, start straight, and Rail 2)
  type BoostPadDef = { x: number; z: number; yaw: number; w: number; l: number };
  const boostPads: BoostPadDef[] = [
    { x: 0, z: -10.2, yaw: 0, w: 3.4, l: 4.4 }, // Feeds main center Ramp 0
    { x: -8.2, z: 8, yaw: Math.PI * 0.5, w: 3.0, l: 4.0 }, // Feeds west Ramp 1
    { x: 0, z: -1.5, yaw: 0, w: 2.8, l: 3.8 }, // Start plaza speed pad
    { x: 18, z: -9.8, yaw: Math.PI, w: 2.4, l: 3.6 }, // Feeds Rail 2 north approach
  ];

  const padFrameInst = new THREE.InstancedMesh(unitBox, darkSteelMat, boostPads.length);
  const padRailInst = new THREE.InstancedMesh(unitBox, neonGlowMat, boostPads.length * 2);
  const padFaceGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  padFaceGeo.rotateX(-Math.PI * 0.5);
  const padFaceInst = new THREE.InstancedMesh(padFaceGeo, padChevronMat, boostPads.length);

  for (let i = 0; i < boostPads.length; i++) {
    const bp = boostPads[i];
    dummy.position.set(bp.x, 0.025, bp.z);
    dummy.rotation.set(0, bp.yaw, 0);
    dummy.scale.set(bp.w + 0.34, 0.05, bp.l + 0.28);
    dummy.updateMatrix();
    padFrameInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(bp.x, 0.056, bp.z);
    dummy.rotation.set(0, bp.yaw, 0);
    dummy.scale.set(bp.w, 1, bp.l);
    dummy.updateMatrix();
    padFaceInst.setMatrixAt(i, dummy.matrix);

    // Neon left/right rails on each boost pad
    const cos = Math.cos(bp.yaw);
    const sin = Math.sin(bp.yaw);
    for (let side = 0; side < 2; side++) {
      const sx = (side === 0 ? -1 : 1) * (bp.w * 0.5 + 0.1);
      dummy.position.set(bp.x + sx * cos, 0.065, bp.z - sx * sin);
      dummy.rotation.set(0, bp.yaw, 0);
      dummy.scale.set(0.09, 0.07, bp.l + 0.14);
      dummy.updateMatrix();
      padRailInst.setMatrixAt(i * 2 + side, dummy.matrix);
      padRailInst.setColorAt(i * 2 + side, tmpColor.setHex(i % 2 === 0 ? 0xb8ff3d : 0x3df0ff));
    }
  }
  padFrameInst.instanceMatrix.needsUpdate = true;
  padFaceInst.instanceMatrix.needsUpdate = true;
  padRailInst.instanceMatrix.needsUpdate = true;
  if (padRailInst.instanceColor) padRailInst.instanceColor.needsUpdate = true;
  group.add(padFrameInst, padFaceInst, padRailInst);
  estimatedDrawCalls += 3;

  // Art & UI Director arena surface textures (ramps, boost pads, grind rails) — procedural fallbacks stay
  // in place until (and unless) the PNGs load. Exact manifest paths, existence-checked via studio index.
  const ARENA = assetUrl("/assets/arena/");
  const upgradeArenaSurfaces = async () => {
    const [rampSurf, rampArrow, boostChev, boostEmis, railTex, railHazard] = await Promise.all([
      loadArenaTexture(`${ARENA}ramps/ramp_surface_cel.png`),
      loadArenaTexture(`${ARENA}ramps/speed_arrow_decal.png`),
      loadArenaTexture(`${ARENA}ramps/boost_pad_chevrons.png`),
      loadArenaTexture(`${ARENA}ramps/boost_pad_emissive.png`),
      loadArenaTexture(`${ARENA}props/rail_grind_cel.png`),
      loadArenaTexture(`${ARENA}props/rail_hazard_yellow.png`),
    ]);
    const keep = (t: THREE.Texture | null) => {
      if (!t) return null;
      if (disposed) {
        t.dispose();
        return null;
      }
      textures.push(t);
      return t;
    };
    if (disposed) {
      for (const t of [rampSurf, rampArrow, boostChev, boostEmis, railTex, railHazard]) t?.dispose();
      return;
    }
    const surf = keep(rampSurf);
    if (surf) {
      surf.wrapS = surf.wrapT = THREE.RepeatWrapping;
      surf.repeat.set(2, 2);
      rampDeckMat.map = surf;
      rampDeckMat.color.setHex(0xffffff);
      rampDeckMat.needsUpdate = true;
      loadedArenaTextures.push(`${ARENA}ramps/ramp_surface_cel.png`);
    }
    const arrow = keep(rampArrow);
    if (arrow) {
      arrow.wrapS = arrow.wrapT = THREE.RepeatWrapping;
      arrow.repeat.set(1, 2.2);
      arrow.offset.copy(rampChevronTex?.offset ?? arrow.offset);
      rampChevronMat.map = arrow;
      rampChevronMat.transparent = true;
      rampChevronMat.depthWrite = false;
      rampChevronMat.needsUpdate = true;
      rampChevronTex = arrow;
      loadedArenaTextures.push(`${ARENA}ramps/speed_arrow_decal.png`);
    }
    const chev = keep(boostChev);
    if (chev) {
      chev.wrapS = chev.wrapT = THREE.RepeatWrapping;
      chev.repeat.set(1, 1);
      padChevronMat.map = chev;
      padChevronMat.transparent = true;
      padChevronMat.depthWrite = false;
      padChevronMat.needsUpdate = true;
      padChevronTex = chev;
      loadedArenaTextures.push(`${ARENA}ramps/boost_pad_chevrons.png`);
    }
    const emis = keep(boostEmis);
    if (emis) {
      // Additive emissive-mask pass just above the boost pad faces so the chevrons glow.
      emis.wrapS = emis.wrapT = THREE.RepeatWrapping;
      const emisMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: emis,
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const emisInst = new THREE.InstancedMesh(padFaceGeo, emisMat, boostPads.length);
      for (let i = 0; i < boostPads.length; i++) {
        const bp = boostPads[i];
        dummy.position.set(bp.x, 0.062, bp.z);
        dummy.rotation.set(0, bp.yaw, 0);
        dummy.scale.set(bp.w, 1, bp.l);
        dummy.updateMatrix();
        emisInst.setMatrixAt(i, dummy.matrix);
      }
      emisInst.instanceMatrix.needsUpdate = true;
      group.add(emisInst);
      estimatedDrawCalls += 1;
      loadedArenaTextures.push(`${ARENA}ramps/boost_pad_emissive.png`);
    }
    const rail = keep(railTex);
    if (rail) {
      rail.wrapS = rail.wrapT = THREE.RepeatWrapping;
      rail.repeat.set(1, 3);
      chromeMat.map = rail;
      chromeMat.needsUpdate = true;
      loadedArenaTextures.push(`${ARENA}props/rail_grind_cel.png`);
    }
    const haz = keep(railHazard);
    if (haz) {
      haz.wrapS = haz.wrapT = THREE.RepeatWrapping;
      hazardMat.map = haz;
      hazardMat.needsUpdate = true;
      loadedArenaTextures.push(`${ARENA}props/rail_hazard_yellow.png`);
    }
  };
  if (typeof fetch === "function") void upgradeArenaSurfaces();

  // =========================================================================
  // 4. NIGHT MARKET STREET PROPS (Aggressively Instanced for 60 FPS WebGL)
  // =========================================================================

  // 4a. Night Market Kiosks / Food & Gear Stalls (4 perimeter stalls, batched via InstancedMesh)
  const kioskSpots = [
    { x: -20.5, z: -15.5, yaw: Math.PI * 0.35, neon: 0xff3d8a },
    { x: 21.5, z: -15.5, yaw: -Math.PI * 0.35, neon: 0x3df0ff },
    { x: -18.5, z: 18.5, yaw: Math.PI * 0.72, neon: 0xffa62b },
    { x: 14.5, z: 22.0, yaw: -Math.PI * 0.82, neon: 0xb8ff3d },
  ];

  const awningTex = trackTex(createAwningTexture());
  const awningMat = trackMat(
    createCelMaterial({
      color: 0xffffff,
      map: awningTex,
      rimColor: 0xff3d8a,
      rimStrength: 0.25,
    }),
  );
  const lanternMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff9a3c,
      toneMapped: false,
    }),
  );

  const kioskBodyInst = new THREE.InstancedMesh(unitBox, darkSteelMat, kioskSpots.length * 2);
  const kioskAwningInst = new THREE.InstancedMesh(unitBox, awningMat, kioskSpots.length);
  const kioskNeonInst = new THREE.InstancedMesh(unitBox, neonGlowMat, kioskSpots.length * 2);
  const lanternGeo = trackGeo(new THREE.SphereGeometry(0.19, 8, 6));
  const kioskLanternInst = new THREE.InstancedMesh(lanternGeo, lanternMat, kioskSpots.length * 3);

  for (let i = 0; i < kioskSpots.length; i++) {
    const k = kioskSpots[i];
    parentHelper.position.set(k.x, 0, k.z);
    parentHelper.rotation.set(0, k.yaw, 0);
    parentHelper.scale.set(1, 1, 1);
    parentHelper.updateMatrix();
    const pMat = parentHelper.matrix;

    // Lower service counter (anchored at Y=0)
    dummy.position.set(0, 0.55, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(3.8, 1.1, 2.1);
    dummy.updateMatrix();
    kioskBodyInst.setMatrixAt(i * 2, pMat.clone().multiply(dummy.matrix));

    // Rear booth wall + roof header
    dummy.position.set(0, 1.95, -0.78);
    dummy.scale.set(3.8, 1.75, 0.52);
    dummy.updateMatrix();
    kioskBodyInst.setMatrixAt(i * 2 + 1, pMat.clone().multiply(dummy.matrix));

    // Angled striped awning canopy
    dummy.position.set(0, 2.75, 0.35);
    dummy.rotation.set(0.24, 0, 0);
    dummy.scale.set(4.1, 0.14, 1.95);
    dummy.updateMatrix();
    kioskAwningInst.setMatrixAt(i, pMat.clone().multiply(dummy.matrix));

    // Neon counter under-trim + fascia sign bar
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(0, 1.06, 1.08);
    dummy.scale.set(3.6, 0.08, 0.08);
    dummy.updateMatrix();
    kioskNeonInst.setMatrixAt(i * 2, pMat.clone().multiply(dummy.matrix));
    kioskNeonInst.setColorAt(i * 2, tmpColor.setHex(k.neon));

    dummy.position.set(0, 2.92, 1.24);
    dummy.scale.set(3.8, 0.14, 0.1);
    dummy.updateMatrix();
    kioskNeonInst.setMatrixAt(i * 2 + 1, pMat.clone().multiply(dummy.matrix));
    kioskNeonInst.setColorAt(i * 2 + 1, tmpColor.setHex(k.neon));

    // 3 hanging glowing Night Market paper lanterns under the awning
    for (let l = 0; l < 3; l++) {
      dummy.position.set((l - 1) * 1.25, 2.32, 1.05);
      dummy.scale.set(0.9, 1.35, 0.9);
      dummy.updateMatrix();
      kioskLanternInst.setMatrixAt(i * 3 + l, pMat.clone().multiply(dummy.matrix));
    }
  }
  kioskBodyInst.instanceMatrix.needsUpdate = true;
  kioskAwningInst.instanceMatrix.needsUpdate = true;
  kioskNeonInst.instanceMatrix.needsUpdate = true;
  if (kioskNeonInst.instanceColor) kioskNeonInst.instanceColor.needsUpdate = true;
  kioskLanternInst.instanceMatrix.needsUpdate = true;
  group.add(kioskBodyInst, kioskAwningInst, kioskNeonInst, kioskLanternInst);
  estimatedDrawCalls += 4;

  // 4b. Hazard-Striped Concrete Barriers (16 instances -> 2 InstancedMeshes)
  const barrierSpots: [number, number, number][] = [
    [-5.5, -13.5, Math.PI * 0.5],
    [5.5, -13.5, Math.PI * 0.5],
    [-12.5, -27.5, 0],
    [12.5, -27.5, 0],
    [-22.5, -4.0, Math.PI * 0.5],
    [-22.5, 0.5, Math.PI * 0.5],
    [-12.0, 14.5, 0.25],
    [-8.5, 16.0, 0.25],
    [5.5, 15.5, -0.2],
    [9.0, 14.5, -0.2],
    [22.5, -10.0, Math.PI * 0.5],
    [22.5, 12.0, Math.PI * 0.5],
    [-4.5, 19.5, 0],
    [1.5, 19.5, 0],
    [-14.0, -14.0, Math.PI * 0.5],
    [15.0, -18.5, 0.4],
  ];
  const barrierBodyInst = new THREE.InstancedMesh(unitBox, concreteMat, barrierSpots.length);
  const barrierTrimInst = new THREE.InstancedMesh(unitBox, hazardMat, barrierSpots.length);
  for (let i = 0; i < barrierSpots.length; i++) {
    const [bx, bz, yaw] = barrierSpots[i];
    dummy.position.set(bx, 0.42, bz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(2.3, 0.84, 0.52);
    dummy.updateMatrix();
    barrierBodyInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(bx, 0.72, bz);
    dummy.scale.set(2.34, 0.22, 0.56);
    dummy.updateMatrix();
    barrierTrimInst.setMatrixAt(i, dummy.matrix);
  }
  barrierBodyInst.instanceMatrix.needsUpdate = true;
  barrierTrimInst.instanceMatrix.needsUpdate = true;
  group.add(barrierBodyInst, barrierTrimInst);
  estimatedDrawCalls += 2;

  // 4c. Glowing Neon Pylons / Bollard Clusters (24 instances -> 2 InstancedMeshes)
  const pylonSpots: [number, number, number][] = [
    // Flanking the central speed lane
    [-3.2, 2.5, 0x3df0ff],
    [3.2, 2.5, 0x3df0ff],
    [-3.2, -5.5, 0x3df0ff],
    [3.2, -5.5, 0x3df0ff],
    [-3.6, -12.5, 0xff3d8a],
    [3.6, -12.5, 0xff3d8a],
    // Rail 0 & Rail 2 approach markers
    [-9.6, -4.8, 0x3df0ff],
    [-6.4, -4.8, 0x3df0ff],
    [16.4, -7.2, 0xb8ff3d],
    [19.6, -7.2, 0xb8ff3d],
    [16.4, 17.2, 0xb8ff3d],
    [19.6, 17.2, 0xb8ff3d],
    // Ramp 1 approach markers
    [-7.0, 5.2, 0xff3d8a],
    [-7.0, 10.8, 0xff3d8a],
    // Perimeter kiosk & plaza bollards
    [-16.5, -13.0, 0xffa62b],
    [-16.5, -18.0, 0xffa62b],
    [18.5, -13.0, 0x3df0ff],
    [18.5, -18.0, 0x3df0ff],
    [-15.0, 15.5, 0xffa62b],
    [-15.0, 20.5, 0xffa62b],
    [11.5, 19.0, 0xb8ff3d],
    [17.0, 19.0, 0xb8ff3d],
    [-11.0, -29.0, 0xff3d8a],
    [11.0, -29.0, 0xff3d8a],
  ];
  const pylonBaseGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.18, 0.92, 6));
  const pylonCapGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 0.24, 6));
  const pylonBaseInst = new THREE.InstancedMesh(pylonBaseGeo, darkSteelMat, pylonSpots.length);
  const pylonCapInst = new THREE.InstancedMesh(pylonCapGeo, neonGlowMat, pylonSpots.length);
  for (let i = 0; i < pylonSpots.length; i++) {
    const [px, pz, neonHex] = pylonSpots[i];
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(px, 0.46, pz);
    dummy.updateMatrix();
    pylonBaseInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, 0.88, pz);
    dummy.updateMatrix();
    pylonCapInst.setMatrixAt(i, dummy.matrix);
    pylonCapInst.setColorAt(i, tmpColor.setHex(neonHex));
  }
  pylonBaseInst.instanceMatrix.needsUpdate = true;
  pylonCapInst.instanceMatrix.needsUpdate = true;
  if (pylonCapInst.instanceColor) pylonCapInst.instanceColor.needsUpdate = true;
  group.add(pylonBaseInst, pylonCapInst);
  estimatedDrawCalls += 2;

  // 4d. Stylized Street Benches (10 instances -> 2 InstancedMeshes)
  const benchSpots: [number, number, number][] = [
    [-13.5, 1.5, Math.PI * 0.5],
    [-13.5, -1.8, Math.PI * 0.5],
    [6.5, 5.5, 0],
    [6.5, 9.5, 0],
    [-14.5, -20.0, Math.PI * 0.25],
    [15.5, -21.0, -Math.PI * 0.25],
    [-10.5, 22.5, 0],
    [4.5, 23.0, 0],
    [22.0, -2.5, Math.PI * 0.5],
    [22.0, 8.5, Math.PI * 0.5],
  ];
  const benchSeatMat = trackMat(
    createCelMaterial({
      color: 0x3b486b,
      emissive: 0x162244,
      emissiveIntensity: 0.3,
      rimColor: 0x3df0ff,
      rimStrength: 0.32,
    }),
  );
  const benchFrameInst = new THREE.InstancedMesh(unitBox, darkSteelMat, benchSpots.length * 2);
  const benchSeatInst = new THREE.InstancedMesh(unitBox, benchSeatMat, benchSpots.length);
  for (let i = 0; i < benchSpots.length; i++) {
    const [bx, bz, yaw] = benchSpots[i];
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    // Seat top at Y = 0.48 m
    dummy.position.set(bx, 0.48, bz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(2.1, 0.1, 0.56);
    dummy.updateMatrix();
    benchSeatInst.setMatrixAt(i, dummy.matrix);

    // Two support legs
    for (let leg = 0; leg < 2; leg++) {
      const side = leg === 0 ? -0.78 : 0.78;
      dummy.position.set(bx + cos * side, 0.22, bz - sin * side);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(0.12, 0.44, 0.48);
      dummy.updateMatrix();
      benchFrameInst.setMatrixAt(i * 2 + leg, dummy.matrix);
    }
  }
  benchFrameInst.instanceMatrix.needsUpdate = true;
  benchSeatInst.instanceMatrix.needsUpdate = true;
  group.add(benchFrameInst, benchSeatInst);
  estimatedDrawCalls += 2;

  scene.add(group);

  const stats: NightMarketPropsStats = {
    rails: opts.rails.length + (opts.extraRails?.length ?? 0),
    billboards: 6,
    ramps: opts.ramps.length,
    boostPads: 4,
    kiosks: kioskSpots.length,
    barriers: barrierSpots.length,
    pylons: pylonSpots.length,
    benches: benchSpots.length,
    loadedBillboardTextures,
    loadedArenaTextures,
    estimatedDrawCalls,
  };

  function update(dt: number, _elapsedSec: number) {
    if (disposed) return;
    if (rampChevronTex) {
      rampChevronTex.offset.y = (rampChevronTex.offset.y - dt * 1.4) % 1;
    }
    if (padChevronTex) {
      padChevronTex.offset.y = (padChevronTex.offset.y - dt * 1.8) % 1;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.remove(group);
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  }

  return { group, stats, update, dispose };
}

// CyberSkate - Modular Gameplay & Street Props Pack (Pod 3 overflow, built by Audio Director / Assets Pod)
// Three.js loader + GPU-instancing + LOD0/LOD1 helper for models/props/ (see manifest.json).
//
// Conventions (VISION_AND_SPECS.md v1.4 section 2D, identical to models/environment):
//   right-handed, +Y up, -Z forward, 1 unit = 1 m, pivot = base centre (bbox min Y = 0, centred on X/Z).
//   <id>.glb = LOD0, <id>_lod1.glb = LOD1. Max 2 materials per prop (vertex-coloured body + emissive neon)
//   so each prop/LOD instances in <= 2 draw calls. Gameplay metadata: object.userData.cyberskate.
//
// Dependency-injected (no bare imports) so it works with an import map, a bundler, or a <script> tag:
//   import "./models/props/CyberSkateProps.js";                     // or <script type="module" src=...>
//   const props = CyberSkateProps.create({ THREE, GLTFLoader, basePath: "/models/" });
//   const cone  = await props.load("street_cone", { lod: 0 });        // GLB, falls back to procedural
//   const lod   = await props.createLOD("boost_pad");                 // THREE.LOD (LOD0 / LOD1 switch)
//   const inst  = await props.createInstanced("street_cone", transforms); // LOD-aware InstancedMesh set
//   scene.add(inst.group); /* per frame: */ inst.update(camera);

const PROP_DEFS = {
  spray_can_pickup:         { category: "pickup",           group: "inst_props_pickups",  lod1: 25, colors: { body: 0x00e5ff, accent: 0xff2bd6, neon: 0x00e5ff }, gameplay: { pickup: "paint_refill", refill: 0.40, audioCue: "spray_can_shake" } },
  spray_can_pickup_magenta: { category: "pickup",           group: "inst_props_pickups",  lod1: 25, colors: { body: 0xff2bd6, accent: 0x00e5ff, neon: 0xff2bd6 }, gameplay: { pickup: "paint_refill", refill: 0.40, audioCue: "spray_can_shake" } },
  spray_can_pickup_gold:    { category: "pickup",           group: "inst_props_pickups",  lod1: 25, colors: { body: 0xffb800, accent: 0x07090f, neon: 0xffd400 }, gameplay: { pickup: "paint_refill", refill: 1.00, audioCue: "spray_can_shake" } },
  boost_pad:                { category: "gameplay_pad",     group: "inst_props_pads",     lod1: 35, colors: { body: 0x1b2130, accent: 0xff2bd6, neon: 0x00e5ff }, gameplay: { boost: { addSpeedMps: 8, durationSec: 0.6, direction: [0, 0, -1] }, audioCue: "boost" } },
  jump_pad:                 { category: "gameplay_pad",     group: "inst_props_pads",     lod1: 35, colors: { body: 0x2a3242, accent: 0xff2bd6, neon: 0xffd400 }, gameplay: { launchVelocityMps: [0, 9.5, -6], audioCue: "jump" } },
  rail_cap_entry:           { category: "rail_cap",         group: "inst_props_railcaps", lod1: 30, colors: { body: 0x8a94a6, accent: 0xffd400, neon: 0x7cff4f }, gameplay: { railCap: "entry", railHeightM: 0.55, audioCue: "rail_land" } },
  rail_cap_exit:            { category: "rail_cap",         group: "inst_props_railcaps", lod1: 30, colors: { body: 0x8a94a6, accent: 0xffd400, neon: 0xff2a4d }, gameplay: { railCap: "exit", railHeightM: 0.55, audioCue: "rail_spark" } },
  street_cone:              { category: "street_furniture", group: "inst_props_street",   lod1: 25, colors: { body: 0xff6a1a, accent: 0x07090f, neon: 0x00e5ff }, gameplay: { knockable: true, audioCue: "bail" } },
  rooftop_antenna_cluster:  { category: "rooftop",          group: "inst_props_rooftop",  lod1: 60, colors: { body: 0xc3cbd8, accent: 0x232831, neon: 0xff2a4d }, gameplay: { skyline: true } },
};
const PROP_IDS = Object.keys(PROP_DEFS);
// Deduplicated by 3D Environment & Prop Modeler (see DEDUP_REPORT.md): old ids resolve to environment kit GLBs.
const DEDUP_ALIASES = {
  street_barricade: { replacedBy: "prop_jersey_barrier", lod1: 25 },
  rooftop_ac_unit:  { replacedBy: "prop_vent_unit",      lod1: 25 },
};
const INK = 0x07090f;

function lodPath(id, lod) {
  const suffix = lod === 0 ? "" : "_lod" + lod;
  const alias = DEDUP_ALIASES[id];
  return alias ? `environment/glb/${alias.replacedBy}${suffix}.glb` : `props/glb/${id}${suffix}.glb`;
}
const defOf = (id) => PROP_DEFS[id] || (DEDUP_ALIASES[id] && { category: "environment_alias", group: "static_props", lod1: DEDUP_ALIASES[id].lod1, gameplay: {} });

function create(opts = {}) {
  const THREE = opts.THREE || globalThis.THREE;
  if (!THREE) throw new Error("CyberSkateProps.create: pass { THREE } (three.js namespace)");
  const GLTFLoaderCtor = opts.GLTFLoader || (THREE.GLTFLoader) || null;
  const basePath = (opts.basePath ?? "models/").replace(/\/?$/, "/");
  const preferGLB = opts.preferGLB !== false && !!GLTFLoaderCtor;
  const loader = preferGLB ? new GLTFLoaderCtor(opts.loadingManager) : null;
  const cache = new Map();   // key id@lod -> Promise<THREE.Object3D template>
  const matCache = new Map();

  // ---- materials: cel-friendly flat toon/standard, shared across all instances -------------------
  function mat(key, color, emissive) {
    const k = `${key}:${color}:${emissive ? 1 : 0}`;
    if (!matCache.has(k)) {
      const m = THREE.MeshToonMaterial ? new THREE.MeshToonMaterial({ color }) : new THREE.MeshStandardMaterial({ color, flatShading: true });
      if (emissive) { m.emissive = new THREE.Color(color); m.emissiveIntensity = 2.5; m.toneMapped = false; }
      m.userData.cyberskateHook = emissive ? "cyberskate.mat.props_neon" : "cyberskate.mat.props_body_vcol";
      matCache.set(k, m);
    }
    return matCache.get(k);
  }

  // ---- procedural fallback (matches GLB silhouettes, dimensions & pivots; simplified detail) -----
  function proc(id, lod) {
    const d = PROP_DEFS[id];
    if (!d) throw new Error(DEDUP_ALIASES[id] ? `'${id}' was deduplicated to environment '${DEDUP_ALIASES[id].replacedBy}' (GLB only, use load())` : `Unknown prop '${id}'`);
    const c = d.colors, seg = lod === 0 ? 16 : 6, g = new THREE.Group();
    const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); g.add(mesh); return mesh;
    };
    const body = mat("body", c.body), acc = mat("acc", c.accent), neon = mat("neon", c.neon, true), ink = mat("ink", INK), steel = mat("steel", 0x8a94a6);
    const B = (w, h, dd) => new THREE.BoxGeometry(w, h, dd);
    const C = (rt, rb, h, s = seg) => new THREE.CylinderGeometry(rt, rb, h, s);
    switch (id) {
      case "spray_can_pickup": case "spray_can_pickup_magenta": case "spray_can_pickup_gold":
        add(C(0.36, 0.42, 0.07, 6), mat("slate", 0x1b2130), 0, 0.035, 0);
        add(new THREE.TorusGeometry(0.30, 0.022, 4, seg + 4), neon, 0, 0.075, 0, Math.PI / 2);
        add(C(0.095, 0.095, 0.3), body, 0, 0.57, 0);
        add(C(0.098, 0.098, 0.11), acc, 0, 0.565, 0);
        add(C(0.03, 0.03, 0.04, 8), mat("white", 0xf2f5ff), 0, 0.775, 0);
        add(new THREE.TorusGeometry(0.24, 0.018, 4, seg + 8), neon, 0, 0.59, 0, Math.PI / 2 + 0.31);
        break;
      case "boost_pad":
        add(B(2.0, 0.07, 3.0), body, 0, 0.035, 0); add(B(1.7, 0.015, 2.7), ink, 0, 0.0775, 0);
        for (let k = 0; k < (lod === 0 ? 3 : 2); k++) {
          const z = 0.85 - k * (lod === 0 ? 0.85 : 1.7);
          add(B(0.2, 0.02, 0.85), neon, -0.33, 0.095, z, 0, -0.9); add(B(0.2, 0.02, 0.85), neon, 0.33, 0.095, z, 0, 0.9);
        }
        if (lod === 0) { add(B(0.05, 0.03, 2.4), acc, -0.91, 0.085, 0); add(B(0.05, 0.03, 2.4), acc, 0.91, 0.085, 0); }
        break;
      case "jump_pad": {
        const shape = new THREE.Shape([new THREE.Vector2(1.2, 0), new THREE.Vector2(-1.2, 0), new THREE.Vector2(-1.2, 0.6)]);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 2.0, bevelEnabled: false }); geo.rotateY(-Math.PI / 2); geo.translate(1.0, 0, 0);
        add(geo, acc); add(B(2.0, 0.06, 0.08), neon, 0, 0.57, -1.16);
        break;
      }
      case "rail_cap_entry": case "rail_cap_exit": {
        const dir = id === "rail_cap_entry" ? -1 : 1, oz = id === "rail_cap_entry" ? -0.245 : 0.245;
        add(C(0.2, 0.24, 0.05, 8), mat("slate", 0x1b2130), 0, 0.025, -oz);
        add(B(0.14, 0.43, 0.14), body, 0, 0.265, -oz); add(B(0.15, 0.06, 0.15), acc, 0, 0.43, -oz);
        add(C(0.05, 0.05, 0.6), mat("steel_l", 0xc3cbd8), 0, 0.55, -oz + dir * 0.3, Math.PI / 2);
        add(C(0.055, 0.075, 0.11), ink, 0, 0.55, -oz - dir * 0.055, Math.PI / 2);
        add(C(0.078, 0.078, 0.025), neon, 0, 0.55, -oz - dir * 0.03, Math.PI / 2);
        break;
      }
      case "street_cone":
        add(B(0.4, 0.035, 0.4), ink, 0, 0.0175, 0); add(C(0.03, 0.15, 0.705, seg), body, 0, 0.3875, 0);
        add(C(0.116, 0.13, 0.08, seg), neon, 0, 0.26, 0); if (lod === 0) add(C(0.075, 0.085, 0.06, seg), neon, 0, 0.47, 0);
        break;
      case "rooftop_antenna_cluster":
        add(B(1.6, 0.15, 1.6), acc, 0, 0.075, 0);
        add(C(0.03, 0.05, 3.85, 8), body, -0.35, 2.075, 0.2); add(C(0.09, 0.09, 0.1, 8), neon, -0.35, 4.05, 0.2);
        add(C(0.024, 0.04, 2.25, 8), body, 0.45, 1.275, -0.3); add(C(0.072, 0.072, 0.1, 8), neon, 0.45, 2.45, -0.3);
        for (let k = 0; k < (lod === 0 ? 3 : 1); k++) add(B(0.7 - 0.15 * k, 0.025, 0.025), steel, -0.35, 4.0 * (0.55 + 0.13 * k), 0.2);
        add(new THREE.SphereGeometry(0.4, seg, 6, 0, Math.PI * 2, 0, 0.9), mat("white", 0xf2f5ff), 0.35, 1.05, 0.35, -Math.PI / 2 + 0.44).material.side = THREE.DoubleSide;
        break;
    }
    g.name = `${id}_LOD${lod}_procedural`;
    g.userData.cyberskate = { assetId: id, lod, procedural: true, category: d.category, instancingGroup: d.group, ...d.gameplay };
    return g;
  }

  // ---- GLB loading with procedural fallback --------------------------------------------------------
  function template(id, lod = 0) {
    const key = `${id}@${lod}`;
    if (!cache.has(key)) {
      const p = (async () => {
        if (loader) {
          try {
            const gltf = await loader.loadAsync(basePath + lodPath(id, lod));
            const root = gltf.scene; root.name = `${id}_LOD${lod}`;
            root.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material && o.material.emissive && o.material.emissiveIntensity > 0) o.material.toneMapped = false; } });
            const node = root.getObjectByName(`${id}_LOD${lod}`) || root.children[0];
            root.userData.cyberskate = (node && node.userData.cyberskate) || { assetId: id, lod };
            return root;
          } catch (e) { if (opts.verbose) console.warn(`[CyberSkateProps] ${id} LOD${lod} GLB failed, using procedural`, e); }
        }
        return proc(id, lod);
      })();
      cache.set(key, p);
    }
    return cache.get(key);
  }

  async function load(id, { lod = 0 } = {}) { const t = await template(id, lod); const o = t.clone(true); o.userData = { ...t.userData }; return o; }

  async function createLOD(id) {
    const d = defOf(id); const l = new THREE.LOD(); l.name = `${id}_LOD`;
    l.addLevel(await load(id, { lod: 0 }), 0); l.addLevel(await load(id, { lod: 1 }), d.lod1);
    l.userData.cyberskate = { assetId: id, lodSwitchM: [0, d.lod1] };
    return l;
  }

  // Flatten a template into [{geometry, material}] with node transforms baked (ready for InstancedMesh).
  function parts(root) {
    root.updateMatrixWorld(true); const out = [];
    root.traverse((o) => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); out.push({ geometry: g, material: o.material }); } });
    return out;
  }

  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  function toMatrix(t) {
    if (t && t.isMatrix4) return t;
    _p.set(...(t.position || [0, 0, 0])); _e.set(0, t.rotationY || 0, 0); _q.setFromEuler(_e);
    const s = t.scale ?? 1; Array.isArray(s) ? _s.set(...s) : _s.set(s, s, s);
    return new THREE.Matrix4().compose(_p, _q, _s);
  }

  // LOD-aware instancing: one InstancedMesh per material part per LOD level; update(camera) re-buckets
  // instances by distance (LOD0 < switch distance <= LOD1 < cullDistance).
  async function createInstanced(id, transforms, { cullDistance = 200, frustumCull = true } = {}) {
    const d = defOf(id); const mats = transforms.map(toMatrix); const n = mats.length;
    const group = new THREE.Group(); group.name = `${id}_instanced`;
    const levels = [];
    for (const lod of [0, 1]) {
      const meshes = parts(await template(id, lod)).map(({ geometry, material }) => {
        const im = new THREE.InstancedMesh(geometry, material, Math.max(1, n));
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; group.add(im); return im;
      });
      levels.push(meshes);
    }
    const centers = mats.map((m) => new THREE.Vector3().setFromMatrixPosition(m));
    const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 3);
    function update(camera) {
      const cam = camera.getWorldPosition(new THREE.Vector3());
      if (frustumCull) { pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pv); }
      const counts = [0, 0];
      for (let i = 0; i < n; i++) {
        const dist = centers[i].distanceTo(cam); if (dist > cullDistance) continue;
        if (frustumCull) { sphere.center.copy(centers[i]); if (!frustum.intersectsSphere(sphere)) continue; }
        const lod = dist < d.lod1 ? 0 : 1, slot = counts[lod]++;
        for (const im of levels[lod]) im.setMatrixAt(slot, mats[i]);
      }
      levels.forEach((meshes, lod) => meshes.forEach((im) => { im.count = counts[lod]; im.instanceMatrix.needsUpdate = true; }));
      return { lod0: counts[0], lod1: counts[1], culled: n - counts[0] - counts[1] };
    }
    if (!opts.deferInitialUpdate) levels[0].forEach((im) => { mats.forEach((m, i) => im.setMatrixAt(i, m)); im.count = n; im.instanceMatrix.needsUpdate = true; });
    group.userData.cyberskate = { assetId: id, instances: n, instancingGroup: d.group, lodSwitchM: [0, d.lod1] };
    return { group, update, levels, count: n };
  }

  // Runtime ink outline (inverted hull, #07090F at 4.5-7% per VISION_AND_SPECS pillar 2).
  function addInkOutline(object, scale = 1.055) {
    const inkMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
    const hulls = [];
    object.traverse((o) => { if (o.isMesh && !o.userData.inkHull) { const h = new THREE.Mesh(o.geometry, inkMat); h.userData.inkHull = true; h.scale.setScalar(scale); hulls.push([o, h]); } });
    hulls.forEach(([o, h]) => o.add(h));
    return object;
  }

  return { PROP_IDS, PROP_DEFS, DEDUP_ALIASES, lodPath, load, createLOD, createInstanced, procedural: proc, template, addInkOutline };
}

const CyberSkateProps = { version: "1.1.0", PROP_IDS, PROP_DEFS, DEDUP_ALIASES, lodPath, create };
if (typeof window !== "undefined") window.CyberSkateProps = CyberSkateProps;
export { CyberSkateProps, PROP_IDS, PROP_DEFS, DEDUP_ALIASES, lodPath, create };
export default CyberSkateProps;

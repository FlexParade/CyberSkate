import * as THREE from "three";
import { getController } from "./gamepad";
import { updateAudioFromSim } from "./audio";
import { Ev } from "./gameplay/events";
import { createEventRouter } from "./motionEvents";
import { loadGame, saveGame } from "./save";
import { NeonVfxRig, SwapTransitionVfx } from "./vfx";
import { prewarmRiderCharacters } from "./characterSwitch";
import { RIDER_TRAIL_PALETTES } from "./neonTrails";
import { applySecondaryMotion, riderBinding, syncRiderModel, updateRiderMixer } from "./assets";
import { ALPHA_CHARACTERS } from "./meshyLoader";
import { createNeonTrails } from "./neonTrails";
import { audio } from "./audio";
import { GEAR, RiderLoadout } from "./loadout";
import { loadoutStore } from "./loadoutStore";
import { mountRivalSquads } from "./rivalSquads";
import { ROSTER, findRider, nextRider, type GearClass, type RosterEntry } from "./roster";
import { mountStudioScene } from "./studioScene";
import { mountNightMarketProps } from "./nightMarketProps";
import { WORLD, mountWorld } from "./world";
import { CEL_STYLE, createCelMaterial } from "./celShading";
import { AdaptiveResolution, detectSoftwareWebGL, setSoftwareWebGLMode } from "./perf";
import { createRider, poseRider } from "./rider";
import {
  PHYSICS,
  RAILS,
  RAMPS,
  WALLS,
  createSim,
  headingForward,
  step,
  type ControlState,
  type Sim,
  shadowSurfaceY,
} from "./sim";
export type Phase = "start" | "play" | "pause";
export type HudNodes = {
  score: HTMLElement;
  mult: HTMLElement;
  speed: HTMLElement;
  state: HTMLElement;
  balance: HTMLElement;
  balanceFill: HTMLElement;
  best: HTMLElement;
  trick: HTMLElement;
  mission?: HTMLElement | null;
  graffiti?: HTMLElement | null;
  heat?: HTMLElement | null;
  fps?: HTMLElement | null;
};
type Mount = { canvas: HTMLCanvasElement; controls: ControlState; phase: () => Phase; hud: HudNodes };
export function mountGame(opts: Mount) {
  const { canvas, controls, phase, hud } = opts;
  const mobile =
    window.matchMedia("(pointer: coarse)").matches || Math.min(window.innerWidth, window.innerHeight) < 820;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !mobile,
    alpha: false,
    stencil: false,
    precision: mobile ? "mediump" : "highp",
    powerPreference: mobile ? "low-power" : "high-performance",
  });
  const gpu = detectSoftwareWebGL(renderer);
  const isSoftware = gpu.isSoftware;
  setSoftwareWebGLMode(isSoftware);
  const adaptiveRes = new AdaptiveResolution(isSoftware);
  renderer.setPixelRatio(
    isSoftware ? adaptiveRes.scale : Math.min(window.devicePixelRatio || 1, mobile ? 1.15 : 1.5),
  );
  renderer.setClearColor(0x10151f, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = isSoftware ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CEL_STYLE.exposure;
  const scene = new THREE.Scene();
  // §2D: fog masks LOD2 / streaming horizon (tightened slightly on software WebGL to cull far blocks cleanly).
  scene.fog = new THREE.Fog(WORLD.fog.color, isSoftware ? 28 : WORLD.fog.near, isSoftware ? 108 : WORLD.fog.far);
  scene.background = new THREE.Color(0x10151f);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.08, isSoftware ? 115 : WORLD.cameraFar);
  camera.position.set(2.2, 1.7, 8.4);
  // JSRF / Bomb Rush Cyberfunk lighting: 2 crisp lights on software WebGL (3x less per-pixel lighting), full 6-light rig on hardware GPUs.
  scene.add(new THREE.HemisphereLight(isSoftware ? 0x9aefff : 0x8aeaff, isSoftware ? 0x351a58 : 0x281340, isSoftware ? 1.85 : 1.45));
  const sun = new THREE.DirectionalLight(0xfff2dc, isSoftware ? 2.25 : 1.95);
  sun.position.set(10, 20, 12);
  scene.add(sun);
  let riderLight: THREE.PointLight | null = null;
  if (!isSoftware) {
    const rimDir = new THREE.DirectionalLight(0xff3d9a, 0.85);
    rimDir.position.set(-14, 9, -12);
    scene.add(rimDir);
    const neon = new THREE.PointLight(0x3df0ff, 26, 36, 2);
    neon.position.set(0, 4.5, -16);
    scene.add(neon);
    const mag = new THREE.PointLight(0xff3d8a, 20, 28, 2);
    mag.position.set(16, 3.5, 6);
    scene.add(mag);
    riderLight = new THREE.PointLight(0x9b4dff, 16, 8, 2);
    scene.add(riderLight);
  }
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(40, isSoftware ? 28 : 48),
    isSoftware ? new THREE.MeshBasicMaterial({ color: 0x1d2538 }) : new THREE.MeshLambertMaterial({ color: 0x242c3a }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const gridPts: number[] = [];
  for (let i = -32; i <= 32; i += 4) {
    gridPts.push(-32, 0.02, i, 32, 0.02, i, i, 0.02, -32, i, 0.02, 32);
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridPts, 3));
  scene.add(
    new THREE.LineSegments(
      gridGeo,
      new THREE.LineBasicMaterial({ color: 0x3df0ff, transparent: true, opacity: 0.28 }),
    ),
  );
  const box = new THREE.BoxGeometry(1, 1, 1);
  const buildingMat = isSoftware ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : new THREE.MeshLambertMaterial({ color: 0xffffff });
  const buildings = new THREE.InstancedMesh(box, buildingMat, 28);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const spots = [
    [-28, 8, 6, -30],
    [-22, 14, 7, -26],
    [-30, 6, 5, -16],
    [-24, 11, 6, -8],
    [-31, 9, 5, 4],
    [-26, 16, 7, 16],
    [-18, 7, 5, 28],
    [-8, 12, 6, 30],
    [4, 18, 8, 29],
    [14, 10, 6, 31],
    [24, 15, 7, 26],
    [30, 8, 5, 14],
    [31, 13, 6, 2],
    [28, 9, 5, -12],
    [22, 17, 8, -24],
    [10, 8, 5, -32],
    [-2, 13, 6, -33],
    [-16, 7, 4, 22],
    [18, 6, 4, -30],
    [8, 5, 3, 18],
    [-12, 5, 3, -6],
    [26, 7, 4, 20],
    [-20, 4, 3, 8],
    [6, 4, 3, -8],
    [-6, 6, 4, 20],
    [12, 5, 3, -4],
    [-28, 5, 4, 22],
    [20, 4, 3, -18],
  ];
  for (let i = 0; i < spots.length; i++) {
    const [x, h, w, z] = spots[i];
    dummy.position.set(x, h * 0.5, z);
    dummy.scale.set(w, h, w * 0.85);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    buildings.setMatrixAt(i, dummy.matrix);
    color.set(i % 5 === 0 ? 0x243044 : 0x1a2030);
    buildings.setColorAt(i, color);
  }
  scene.add(buildings);
  const lane = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.02, 40),
    new THREE.MeshBasicMaterial({ color: 0x3df0ff, transparent: true, opacity: 0.45 }),
  );
  lane.position.set(0, 0.025, -14);
  scene.add(lane);
  // Stylized Night Market arena props: rails (aligned 1:1 to RAILS), billboards, speed ramps (aligned 1:1 to RAMPS), boost pads, and instanced street props.
  const nightMarketProps = mountNightMarketProps(scene, {
    rails: RAILS,
    ramps: RAMPS,
    mobile,
  });
  const wallMat = createCelMaterial({
    color: 0x1c233a,
    emissive: 0x3df0ff,
    emissiveIntensity: 0.16,
    rimColor: 0x3df0ff,
    rimStrength: 0.28,
  });
  const wallInst = new THREE.InstancedMesh(box, wallMat, WALLS.length);
  for (let i = 0; i < WALLS.length; i++) {
    const wall = WALLS[i];
    dummy.position.set(wall.x, wall.height * 0.5, wall.z);
    dummy.scale.set(0.35, wall.height, wall.length);
    dummy.rotation.set(0, wall.yaw, 0, "XYZ");
    dummy.updateMatrix();
    wallInst.setMatrixAt(i, dummy.matrix);
  }
  wallInst.instanceMatrix.needsUpdate = true;
  scene.add(wallInst);
  const rider = createRider();
  scene.add(rider.root);
  // Grounded hard-edged BRC / JSRF drop shadow projected directly onto the ground/rail/ramp below the rider
  const dropShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 22),
    new THREE.MeshBasicMaterial({ color: 0x05050a, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  dropShadow.name = "rider_ground_shadow";
  dropShadow.rotation.x = -Math.PI / 2;
  dropShadow.position.set(0, 0.025, 4);
  scene.add(dropShadow);
  // Studio hook: swap in models/characters/chrom.glb when Pod 3/4 deliver it (procedural fallback otherwise).
  // QA P1-6: 12-rider roster (incl. Zeno #12); KeyC cycles riders, KeyR cycles the rider's own gear.
  let riderEntry: RosterEntry = findRider(controls.character ?? "chrom") ?? findRider("chrom")!;
  // M4 loadout (TD): rider GLB + gear GLB on rig_manifest sockets + gear physics + Pod 4 gear motion profile.
  const loadout = new RiderLoadout(rider);
  const neonTrails = createNeonTrails(scene, riderEntry.id);
  const studio = mountStudioScene(scene, WALLS[0]);
  let gearClass: GearClass = riderEntry.gear.includes("skateboard") ? "skateboard" : riderEntry.gear[0];
  function setLoadout(entry: RosterEntry, cls: GearClass) {
    const riderChanged = entry.id !== loadout.state.riderId || loadout.state.character === "loading";
    if (!entry.gear.includes(cls)) cls = entry.gear[0];
    riderEntry = entry;
    gearClass = cls;
    controls.character = entry.id;
    controls.gear = GEAR[cls].sim;
    if (controls.gear === "blades") controls.stance = "regular";
    rider.motionExtra = { gear: GEAR[cls].motion, maxSpeed: PHYSICS.maxSpeed * GEAR[cls].tune.speed };
    neonTrails.setGear(cls);
    if (riderChanged) {
      audio.selectCharacter(entry.id);
      neonTrails.setRider(entry.id);
      void studio.setRiderTag(entry);
    }
    const applied = loadout.apply(entry, cls, riderChanged);
    if (riderChanged && swapFxArmed) {
      // Colour-matched neon burst once the incoming rider is bound + posed (instant when pre-warmed).
      const swapId = entry.id;
      void applied.then(() => {
        if (riderEntry.id !== swapId) return;
        swapFx.trigger(sim.x, sim.y, sim.z, RIDER_TRAIL_PALETTES[swapId]?.primaryHex ?? entry.colorPrimary, swapId, riderBinding(rider)?.wrapper ?? rider.root);
        swapCount++;
      });
    }
    return applied;
  }
  // Character-swap transition VFX + background pre-warm of the 4 rigged Meshy riders (Chrom/Blaze/Talia/Volt).
  const swapFx = new SwapTransitionVfx();
  scene.add(swapFx.group);
  let swapFxArmed = false;
  let swapCount = 0;
  let prewarmState: Record<string, boolean> | null = null;
  loadout.subscribe((st) => loadoutStore.publish(st));
  loadoutStore.bind((req) => {
    const entry = (req.riderId && findRider(req.riderId)) || riderEntry;
    void setLoadout(entry, req.gearClass ?? gearClass);
  });
  const loadoutReady = setLoadout(riderEntry, gearClass);
  const prewarmReady = loadoutReady
    .catch(() => null)
    .then(() =>
      prewarmRiderCharacters(ALPHA_CHARACTERS, (obj) => {
        // Park a hidden-size instance so the renderer compiles its shader programs + uploads textures now.
        const holder = new THREE.Group();
        holder.name = "meshy_prewarm";
        holder.position.set(0, -500, 0);
        holder.add(obj);
        scene.add(holder);
        try {
          renderer.compile(scene, camera);
        } catch {
          /* compile is best-effort */
        }
        holder.remove(obj);
        scene.remove(holder);
      }),
    )
    .then((r) => (prewarmState = r))
    .catch(() => null);
  // §2D large world: streamed, culled, LOD'd, instanced city ring around the lot.
  const city = mountWorld(scene);
  // §2E rival faction squads: 1 leader mesh + 1 InstancedMesh(×3) per squad.
  const squads = mountRivalSquads(scene);
  (window as unknown as { __cyberskateSquads?: unknown }).__cyberskateSquads = squads;
  const vfx = new NeonVfxRig(mobile);
  scene.add(vfx.group);
  const sim = createSim();
  const restored = loadGame(sim);
  if (restored.loaded) {
    const savedEntry = restored.character ? findRider(restored.character) : null;
    if (savedEntry) void setLoadout(savedEntry, restored.gearClass ?? gearClass);
  }
  swapFxArmed = true; // no burst for the initial spawn / save restore
  const SAVE_EVENTS = new Set<string>([
    Ev.ComboBanked,
    Ev.SprayComplete,
    Ev.MissionComplete,
    Ev.FactionWon,
    Ev.DistrictUnlocked,
  ]);
  const eventRouter = createEventRouter(audio, vfx, {
    getPosition: () => ({ x: sim.x, y: sim.y, z: sim.z }),
    getColor: () => riderEntry.colorPrimary,
    onShake: (amount) => {
      if (!reduceMotion) shake = Math.max(shake, amount);
    },
  });
  rider.onMotionEvents = (events, mFrame) => eventRouter.handleMotionEvents(events, mFrame);
  const keys = new Set<string>();
  let probe: Set<string> | null = null;
  let shake = 0;
  let menuYaw = 0.4;
  const camPos = new THREE.Vector3(0, 4, 10);
  const look = new THREE.Vector3();
  const desired = new THREE.Vector3();
  let acc = 0;
  let last = performance.now();
  let stopped = false;
  let snapped = false;
  let lean = 0;
  let prevYaw = sim.yaw;
  const held = () => probe ?? keys;
  let prevStance = false;
  let prevGear = false;
  let prevChar = false;
  // LGE-3 universal controller: gamepad state is polled once per frame in frame().
  const controller = getController();
  controller.attach();
  let pad = controller.update(phase() !== "play");
  let orbitYaw = 0;
  let orbitPitch = 0;
  function cycleGearClass() {
    const owned = riderEntry.gear;
    void setLoadout(riderEntry, owned[(owned.indexOf(gearClass) + 1) % owned.length]);
  }
  function cycleAlphaRider(dir: number) {
    // LB/RB or D-pad Left/Right: cycle the alpha 4 (Chrom / Blaze / Talia / Volt); from any other roster rider, enter the alpha ring.
    const ring = ALPHA_CHARACTERS as readonly string[];
    const i = ring.indexOf(riderEntry.id);
    const nextId = i === -1 ? ring[dir > 0 ? 0 : ring.length - 1] : ring[(i + dir + ring.length) % ring.length];
    const target = findRider(nextId);
    if (target) void setLoadout(target, gearClass);
  }
  function readAxes() {
    const down = held();
    let throttle = 0;
    let steer = 0;
    if (down.has("KeyW") || down.has("ArrowUp")) throttle += 1;
    if (down.has("KeyS") || down.has("ArrowDown")) throttle -= 1;
    if (down.has("KeyA") || down.has("ArrowLeft")) steer += 1;
    if (down.has("KeyD") || down.has("ArrowRight")) steer -= 1;
    let jump = down.has("Space");
    let grind = down.has("KeyE");
    let trick = down.has("KeyF");
    let boost = down.has("ShiftLeft") || down.has("ShiftRight");
    let spray = down.has("KeyG");
    // Gamepad (radial deadzone applied in game/gamepad.ts). Sticks override keyboard only when deflected.
    if (pad.active) {
      if (pad.steer !== 0) steer = clampNum(pad.steer, -1, 1);
      if (pad.throttle !== 0) throttle = clampNum(pad.throttle, -1, 1);
      if (pad.jump) jump = true;
      if (pad.grind) grind = true;
      if (pad.boost) boost = true;
      if (pad.trick) trick = true;
      if (pad.spray) spray = true;
      if (pad.riderPrev) cycleAlphaRider(-1);
      if (pad.riderNext) cycleAlphaRider(1);
      if (pad.gear) cycleGearClass();
      if (pad.stance && controls.gear !== "blades") {
        controls.stance = controls.stance === "regular" ? "switch" : "regular";
      }
    }
    if (controls.touchActive) {
      throttle = controls.touchThrottle;
      steer = controls.touchSteer;
    }
    if (controls.jump) jump = true;
    if (controls.grind) grind = true;
    if (controls.boost) boost = true;
    if (controls.trick) trick = true;
    const stanceDown = down.has("KeyQ");
    const gearDown = down.has("KeyR");
    if (stanceDown && !prevStance && controls.gear !== "blades") {
      controls.stance = controls.stance === "regular" ? "switch" : "regular";
    }
    if (gearDown && !prevGear) {
      // KeyR: cycle every gear class the rider owns (board, blades, cyber-board, bike, grind shoes, broom)
      cycleGearClass();
    }
    const charDown = down.has("KeyC");
    if (charDown && !prevChar) {
      // KeyC: next rider (keeps the current gear class when the new rider owns it)
      void setLoadout(nextRider(riderEntry.id), gearClass);
    }
    prevChar = charDown;
    prevStance = stanceDown;
    prevGear = gearDown;
    return { throttle, steer, jump, grind, boost, trick, spray };
  }
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const pr = isSoftware ? adaptiveRes.scale : Math.min(window.devicePixelRatio || 1, mobile ? 1.15 : 1.5);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  }
  resize();
  function rivalLine(simNow: Sim) {
    const h = simNow.session.hud();
    if (!h.rivalFaction) return "";
    const name = h.rivalFaction.replace("_", " ").toUpperCase();
    return `${name} ${h.rivalChallenge.replace("_", " ").toUpperCase()} ${Math.floor(h.rivalProgress)}/${h.rivalTarget} · ${Math.ceil(h.rivalTime)}s`;
  }
  const hudCache = {
    score: "",
    mult: "",
    speed: "",
    state: "",
    best: "",
    trick: "",
    boost: -1,
    mission: "",
    graffiti: "",
    heat: "",
  };
  let fpsSmoothMs = 16.7;
  let lastFpsPaint = 0;
  let liveFps = 60;
  let frameCounter = 0;
  let lastHudPaint = 0;
  function paintFps(now: number, rawDeltaMs: number) {
    if (rawDeltaMs > 0 && rawDeltaMs < 500) {
      fpsSmoothMs = fpsSmoothMs * 0.85 + rawDeltaMs * 0.15;
    }
    if (now - lastFpsPaint < 220) return;
    lastFpsPaint = now;
    liveFps = Math.min(240, Math.round(1000 / Math.max(1, fpsSmoothMs)));
    if (hud.fps) {
      hud.fps.textContent = `${liveFps} FPS · ${Math.round(fpsSmoothMs)}ms`;
      hud.fps.style.color = liveFps >= 45 ? "#38f9a8" : liveFps >= 30 ? "#ffc21a" : "#ff4d6d";
    }
  }
  function paintHud(simNow: Sim) {
    const mode =
      simNow.mode === "grind"
        ? "GRIND"
        : simNow.mode === "wall"
          ? "WALL"
          : simNow.mode === "air"
            ? "AIR"
            : simNow.manual
              ? "MANUAL"
              : simNow.slip > 0.45
                ? "CARVE"
                : "SKATE";
    const sScore = String(simNow.score);
    if (hudCache.score !== sScore) { hudCache.score = sScore; hud.score.textContent = sScore; }
    const sMult = simNow.comboActive ? `x${simNow.multiplier}` : "x1";
    if (hudCache.mult !== sMult) { hudCache.mult = sMult; hud.mult.textContent = sMult; }
    const sSpeed = simNow.speed.toFixed(0);
    if (hudCache.speed !== sSpeed) { hudCache.speed = sSpeed; hud.speed.textContent = sSpeed; }
    const gear =
      GEAR[gearClass].label.toUpperCase() + (simNow.gear !== "blades" && simNow.stance === "switch" ? " SWITCH" : "");
    const sState = `${mode} · ${gear} · ${riderEntry.name.toUpperCase()}`;
    if (hudCache.state !== sState) { hudCache.state = sState; hud.state.textContent = sState; }
    const sBest = String(simNow.best);
    if (hudCache.best !== sBest) { hudCache.best = sBest; hud.best.textContent = sBest; }
    const sTrick = simNow.comboActive
      ? `${simNow.comboLine}  x${simNow.multiplier}`
      : simNow.trickFlash > 0
        ? simNow.trickName
        : rivalLine(simNow);
    if (hudCache.trick !== sTrick) { hudCache.trick = sTrick; hud.trick.textContent = sTrick; }
    if (hud.balance.hidden) hud.balance.hidden = false;
    const boostQ = Math.round(Math.max(0.04, simNow.boost) * 100);
    if (hudCache.boost !== boostQ) {
      hudCache.boost = boostQ;
      hud.balanceFill.style.transform = `scaleX(${boostQ / 100})`;
    }
    const h = simNow.session.hud();
    if (hud.mission) {
      const sMission = h.mission
        ? h.missionTime > 0
          ? `${h.mission} · ${Math.ceil(h.missionTime)}s`
          : h.mission
        : `${h.district.toUpperCase()} · REP ${h.rep} (${h.repTier})`;
      if (hudCache.mission !== sMission) { hudCache.mission = sMission; hud.mission.textContent = sMission; }
    }
    if (hud.graffiti) {
      const sGraf = `PAINT ${Math.round(h.paint)}% · TERRITORY ${Math.round(h.territory * 100)}% · ${h.money}`;
      if (hudCache.graffiti !== sGraf) { hudCache.graffiti = sGraf; hud.graffiti.textContent = sGraf; }
    }
    if (hud.heat) {
      const sHeat = h.heat > 0 ? `HEAT ★${"★".repeat(Math.max(0, h.heat - 1))}` : "";
      if (hudCache.heat !== sHeat) { hudCache.heat = sHeat; hud.heat.textContent = sHeat; }
    }
  }
  function frame(now: number) {
    if (stopped) return;
    frameCounter++;
    eventRouter.beginFrame();
    const rawDeltaMs = now - last;
    const dt = Math.min(0.05, rawDeltaMs / 1000);
    last = now;
    paintFps(now, rawDeltaMs);
    if (adaptiveRes.sample(rawDeltaMs, now)) resize();
    const playing = phase() === "play";
    pad = controller.update(!playing);
    if (playing) {
      sim.gear = controls.gear;
      sim.stance = controls.stance;
      if (!snapped) {
        const f0 = headingForward(sim.yaw);
        camPos.set(
          sim.x - f0.x * PHYSICS.followDistance,
          sim.y + PHYSICS.followHeight,
          sim.z - f0.z * PHYSICS.followDistance,
        );
        snapped = true;
      }
      acc += dt;
      const input = readAxes();
      const dx = sim.x - camPos.x;
      const dz = sim.z - camPos.z;
      const camYaw = dx * dx + dz * dz > 0.2 ? Math.atan2(-dx, -dz) : sim.yaw;
      let steps = 0;
      while (acc >= 1 / 60 && steps < 4) {
        step(
          sim,
          input.throttle,
          input.steer,
          input.jump,
          input.grind,
          input.boost,
          input.trick,
          camYaw,
          1 / 60,
          input.spray,
        );
        updateAudioFromSim(sim);
        if (sim.events.length > 0) {
          eventRouter.handleGameplayEvents(sim.events);
          if (sim.events.some((e) => SAVE_EVENTS.has(e.type))) {
            saveGame(sim, { character: riderEntry.id, gearClass });
          }
        }
        if (sim.fx === "spark") {
          if (steps % 2 === 0) eventRouter.handleSimFx("spark");
        } else if (sim.fx) {
          eventRouter.handleSimFx(sim.fx);
        }
        acc -= 1 / 60;
        steps++;
      }
    } else {
      acc = 0;
      snapped = false;
      orbitYaw = 0;
      orbitPitch = 0;
      menuYaw += dt * 0.35;
    }
    const fVfx = headingForward(sim.yaw);
    vfx.update(dt, sim.x, sim.y, sim.z, -fVfx.z, fVfx.x, sim.mode, sim.speed, sim.boosting, riderEntry.colorPrimary);
    const f = headingForward(sim.yaw);
    if (!playing) {
      const orbit = menuYaw;
      const anchorX = phase() === "pause" ? sim.x : 0;
      const anchorZ = phase() === "pause" ? sim.z : 4;
      camPos.lerp(
        desired.set(anchorX + Math.sin(orbit) * 4.4, 1.55, anchorZ + Math.cos(orbit) * 4.4),
        1 - Math.exp(-2.4 * dt),
      );
      camera.position.copy(camPos);
      camera.lookAt(anchorX, 0.95, anchorZ);
      if (Math.abs(camera.fov - 48) > 0.2) {
        camera.fov = 48;
        camera.updateProjectionMatrix();
      }
    } else {
      const lead = Math.min(sim.speed / PHYSICS.maxSpeed, 1) * PHYSICS.lookAheadDistance;
      const dist = PHYSICS.followDistance + sim.speed * PHYSICS.speedZoom;
      desired.set(
        sim.x - f.x * dist,
        sim.y + PHYSICS.followHeight,
        sim.z - f.z * dist,
      );
      // Right stick camera orbit (ReJet Alpha 9 style): yaw/pitch offsets around the rider, gentle auto-recenter, R3 resets.
      if (pad.active) {
        if (pad.cameraReset) {
          orbitYaw = 0;
          orbitPitch = 0;
        }
        const orbiting = pad.lookX !== 0 || pad.lookY !== 0;
        if (orbiting) {
          orbitYaw = wrapAngle(orbitYaw - pad.lookX * 2.4 * dt);
          orbitPitch = clampNum(orbitPitch - pad.lookY * 1.1 * dt, -0.35, 0.6);
        } else if (!reduceMotion) {
          const recenter = Math.exp(-1.4 * dt);
          orbitYaw *= recenter;
          orbitPitch *= recenter;
          if (Math.abs(orbitYaw) < 1e-3) orbitYaw = 0;
          if (Math.abs(orbitPitch) < 1e-3) orbitPitch = 0;
        }
      }
      if (orbitYaw !== 0 || orbitPitch !== 0) {
        const ox = desired.x - sim.x;
        const oz = desired.z - sim.z;
        const cy = Math.cos(orbitYaw);
        const sy = Math.sin(orbitYaw);
        desired.x = sim.x + ox * cy + oz * sy;
        desired.z = sim.z - ox * sy + oz * cy;
        desired.y = Math.max(0.35 + PHYSICS.collisionPadding, desired.y + orbitPitch * 3.2);
      }
      if (desired.y < 0.35 + PHYSICS.collisionPadding) desired.y = 0.35 + PHYSICS.collisionPadding;
      const k = 1 - Math.exp(-PHYSICS.followSpeed * dt);
      camPos.lerp(desired, k);
      if (!reduceMotion && shake > 0) {
        camPos.x += (Math.random() - 0.5) * shake;
        camPos.y += (Math.random() - 0.5) * shake;
        shake *= Math.max(0, 1 - 4 * dt);
      }
      camera.position.copy(camPos);
      look.set(sim.x + f.x * lead, sim.y + 1.02, sim.z + f.z * lead);
      if (orbitPitch !== 0) look.y -= orbitPitch * 1.2;
      camera.lookAt(look);
      const targetFov = 52 + Math.min(sim.speed / PHYSICS.maxSpeed, 1.35) * 6.0 + (sim.boosting ? 4.0 : 0);
      const nextFov = camera.fov + (targetFov - camera.fov) * (1 - Math.exp(-8.0 * dt));
      if (Math.abs(camera.fov - nextFov) > 0.08) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
    }
    const yawRate = dt > 0 ? wrapAngle(sim.yaw - prevYaw) / dt : 0;
    prevYaw = sim.yaw;
    lean += (Math.max(-1, Math.min(1, yawRate / 2.2)) - lean) * Math.min(1, 9 * dt);
    rider.root.position.set(sim.x, sim.y, sim.z);
    rider.root.rotation.set(0, sim.yaw + Math.PI, 0);
    sim.gearTune = GEAR[gearClass].tune;
    const motion = poseRider(rider, sim, lean, dt);
    const localShadow = rider.root.getObjectByName("shadow");
    if (localShadow) localShadow.visible = false;
    const surfY = shadowSurfaceY(sim);
    const heightAbove = Math.max(0, sim.y - surfY);
    const shadowScale = Math.max(0.55, 1 - heightAbove * 0.14);
    dropShadow.position.set(sim.x, surfY + 0.028, sim.z);
    dropShadow.scale.set(shadowScale * 1.05, shadowScale * 1.2, 1);
    dropShadow.visible = true;
    rider.board.visible = rider.board.visible && loadout.boardVisible;
    if (loadout.vehicle) {
      const bike = motion.bike;
      loadout.vehicle.rotation.z = bike ? -bike.frameLean : lean * 0.35;
      loadout.vehicle.rotation.x = bike ? bike.pitch : 0;
    }
    syncRiderModel(rider);
    updateRiderMixer(rider, dt);
    applySecondaryMotion(rider, motion.secondary); // delayed hair/cloth chains on the bound GLB (no-op for the procedural body)
    if (riderLight) riderLight.position.set(sim.x - f.x * 0.8, sim.y + 2.3, sim.z - f.z * 0.8);
    neonTrails.update(rider, sim, sim.speed > 17.5 && sim.boost > 0.05, dt, now / 1000);
    swapFx.update(dt, { x: sim.x, y: sim.y, z: sim.z });
    if (!isSoftware || now - lastHudPaint >= 100) { lastHudPaint = now; paintHud(sim); }
    camera.updateMatrixWorld();
    if (!isSoftware || (frameCounter % 3 === 0)) city.update(camera, sim.x, sim.z, sim.vx, sim.vz, renderer.info);
    squads.update(sim.session.factions, now / 1000);
    nightMarketProps.update(dt, now / 1000);
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Space") e.preventDefault();
    if (!e.repeat) {
      const digitIdx = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
      if (digitIdx !== -1) {
        const target = findRider(ALPHA_CHARACTERS[digitIdx]);
        if (target) void setLoadout(target, gearClass);
      }
    }
    keys.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  const onBlur = () => keys.clear();
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    last = performance.now();
    if (document.hidden) keys.clear();
  });
  const qa = import.meta.env.DEV || new URLSearchParams(window.location.search).has("qa");
  // M4 QA hook (scripts/verify-webdemo.mjs): live rider / gear switching + render budget readout.
  (window as unknown as { __cyberskateLoadout?: unknown }).__cyberskateLoadout = {
    roster: ROSTER.map((r) => ({ id: r.id, name: r.name, gear: [...r.gear] })),
    ready: () => loadoutReady.then(() => loadout.state),
    set: async (riderId: string, cls?: GearClass) => {
      const entry = findRider(riderId);
      if (!entry) throw new Error(`unknown rider ${riderId}`);
      return setLoadout(entry, cls ?? gearClass);
    },
    state: () => ({
      ...loadout.state,
      boardVisible: rider.board.visible,
      motion: rider.frame?.state ?? null,
      motionGear: rider.motionExtra?.gear ?? null,
      tune: GEAR[gearClass].tune,
      simGear: sim.gear,
      modelSource: riderBinding(rider)?.source ?? "procedural",
      rigMode: riderBinding(rider)?.rigMode ?? "procedural",
      trailPalette: neonTrails.getPalette(),
      studio: studio.stats,
      trails: neonTrails.state,
      prewarm: prewarmState,
      prewarmReady: () => prewarmReady,
      swaps: swapCount,
      swapBursts: swapFx.recent.slice(),
      grindSparks: vfx.grindStats,
      cel: CEL_STYLE,
      render: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles },
      perf: { fps: liveFps, frameMs: +fpsSmoothMs.toFixed(1), renderScale: adaptiveRes.scale, isSoftware, renderer: gpu.rendererName },
    }),
  };
  if (qa) {
    window.__controlsTest = {
      getYaw: () => sim.yaw,
      getSpeed: () => sim.speed,
      getScore: () => sim.score,
      getCombo: () => (sim.comboActive ? sim.comboLine : sim.trickName),
      getMultiplier: () => sim.multiplier,
      getMode: () => sim.mode,
      getY: () => sim.y,
      setSteer: (v: number) => {
        controls.touchActive = true;
        controls.touchSteer = v;
      },
      setKeys: (codes: string[]) => {
        probe = new Set(codes);
        controls.touchActive = false;
      },
    };
  }
  paintHud(sim);
  return () => {
    stopped = true;
    renderer.setAnimationLoop(null);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("resize", resize);
    controller.detach();
    neonTrails.dispose();
    city.dispose();
    vfx.dispose();
    swapFx.dispose();
    squads.dispose();
    nightMarketProps.dispose();
    renderer.dispose();
    if (qa) delete window.__controlsTest;
  };
}
function clampNum(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}
function wrapAngle(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
declare global {
  interface Window {
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      getScore?: () => number;
      getCombo?: () => string;
      getMultiplier?: () => number;
      getMode?: () => string;
      getY?: () => number;
      setSteer?: (v: number) => void;
      setKeys?: (codes: string[]) => void;
    };
  }
}

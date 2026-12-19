import * as THREE from "three";
import { playFx } from "./audio";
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
};

type Mount = {
  canvas: HTMLCanvasElement;
  controls: ControlState;
  phase: () => Phase;
  hud: HudNodes;
};

export function mountGame(opts: Mount) {
  const { canvas, controls, phase, hud } = opts;
  const mobile =
    window.matchMedia("(pointer: coarse)").matches || Math.min(window.innerWidth, window.innerHeight) < 820;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !mobile,
    alpha: false,
    powerPreference: mobile ? "low-power" : "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.15 : 1.5));
  renderer.setClearColor(0x10151f, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x10151f, 28, 70);
  scene.background = new THREE.Color(0x10151f);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.08, 90);
  camera.position.set(2.2, 1.7, 8.4);

  scene.add(new THREE.HemisphereLight(0xd7f6ff, 0x241428, 1.35));
  const sun = new THREE.DirectionalLight(0xfff1e0, 1.7);
  sun.position.set(8, 18, 10);
  scene.add(sun);
  const neon = new THREE.PointLight(0x3df0ff, 22, 32, 2);
  neon.position.set(0, 4, -16);
  scene.add(neon);
  const mag = new THREE.PointLight(0xff3d8a, 16, 24, 2);
  mag.position.set(16, 3, 6);
  scene.add(mag);
  const riderLight = new THREE.PointLight(0xe8f6ff, 14, 7, 2);
  scene.add(riderLight);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(40, 48),
    new THREE.MeshStandardMaterial({ color: 0x242c3a, roughness: 0.88, metalness: 0.05 }),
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
  const buildingMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.22 });
  const buildings = new THREE.InstancedMesh(box, buildingMat, 28);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const spots = [
    [-28, 8, 6, -30], [-22, 14, 7, -26], [-30, 6, 5, -16], [-24, 11, 6, -8],
    [-31, 9, 5, 4], [-26, 16, 7, 16], [-18, 7, 5, 28], [-8, 12, 6, 30],
    [4, 18, 8, 29], [14, 10, 6, 31], [24, 15, 7, 26], [30, 8, 5, 14],
    [31, 13, 6, 2], [28, 9, 5, -12], [22, 17, 8, -24], [10, 8, 5, -32],
    [-2, 13, 6, -33], [-16, 7, 4, 22], [18, 6, 4, -30], [8, 5, 3, 18],
    [-12, 5, 3, -6], [26, 7, 4, 20], [-20, 4, 3, 8], [6, 4, 3, -8],
    [-6, 6, 4, 20], [12, 5, 3, -4], [-28, 5, 4, 22], [20, 4, 3, -18],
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

  const railMat = new THREE.MeshStandardMaterial({
    color: 0x9af6ff, emissive: 0x3df0ff, emissiveIntensity: 0.85, metalness: 0.8, roughness: 0.25,
  });
  const railGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, mobile ? 6 : 8);
  for (const rail of RAILS) {
    const mesh = new THREE.Mesh(railGeo, railMat);
    const dx = rail.bx - rail.ax;
    const dy = rail.by - rail.ay;
    const dz = rail.bz - rail.az;
    const len = Math.hypot(dx, dy, dz);
    mesh.scale.set(1, len, 1);
    mesh.position.set((rail.ax + rail.bx) / 2, (rail.ay + rail.by) / 2, (rail.az + rail.bz) / 2);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    scene.add(mesh);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x243044, metalness: 0.4, roughness: 0.5 });
    for (const end of [0, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), postMat);
      const px = end ? rail.bx : rail.ax;
      const py = end ? rail.by : rail.ay;
      const pz = end ? rail.bz : rail.az;
      post.scale.y = py;
      post.position.set(px, py * 0.5, pz);
      scene.add(post);
    }
  }

  const rampMat = new THREE.MeshStandardMaterial({
    color: 0x1c2433, roughness: 0.72, metalness: 0.18, emissive: 0xff3d8a, emissiveIntensity: 0.08,
  });
  for (const ramp of RAMPS) {
    const mesh = new THREE.Mesh(box, rampMat);
    mesh.scale.set(ramp.width, 0.18, ramp.length);
    mesh.position.set(ramp.x, ramp.height * 0.45, ramp.z);
    mesh.rotation.order = "YXZ";
    mesh.rotation.y = ramp.heading;
    mesh.rotation.x = Math.atan2(ramp.height, ramp.length);
    scene.add(mesh);
  }

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x1a2030, roughness: 0.8, metalness: 0.15, emissive: 0x3df0ff, emissiveIntensity: 0.12,
  });
  for (const wall of WALLS) {
    const mesh = new THREE.Mesh(box, wallMat);
    mesh.scale.set(0.35, wall.height, wall.length);
    mesh.position.set(wall.x, wall.height * 0.5, wall.z);
    mesh.rotation.y = wall.yaw;
    scene.add(mesh);
  }

  const rider = createRider();
  scene.add(rider.root);

  const sparkCount = 48;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({ color: 0xfff2c4, size: mobile ? 0.12 : 0.08, transparent: true, opacity: 0.9 }),
  );
  scene.add(sparks);
  const sparkLife = new Float32Array(sparkCount);
  let sparkCursor = 0;

  function burst(x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++) {
      const k = sparkCursor % sparkCount;
      sparkCursor++;
      sparkPos[k * 3] = x + (Math.random() - 0.5) * 0.4;
      sparkPos[k * 3 + 1] = y + Math.random() * 0.3;
      sparkPos[k * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
      sparkLife[k] = 0.35 + Math.random() * 0.25;
    }
    sparkGeo.attributes.position.needsUpdate = true;
  }

  const sim = createSim();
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
    const pads = navigator.getGamepads?.();
    const pad = pads ? pads[0] : null;
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      if (Math.abs(ax) > 0.2) steer = clampNum(-ax, -1, 1);
      if (Math.abs(ay) > 0.2) throttle = clampNum(-ay, -1, 1);
      if (pad.buttons[0]?.pressed) jump = true;
      if (pad.buttons[1]?.pressed || pad.buttons[7]?.pressed) grind = true;
      if (pad.buttons[6]?.pressed || pad.buttons[2]?.pressed) boost = true;
      if (pad.buttons[3]?.pressed) trick = true;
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
      controls.gear = controls.gear === "board" ? "blades" : "board";
      if (controls.gear === "blades") controls.stance = "regular";
    }
    prevStance = stanceDown;
    prevGear = gearDown;
    return { throttle, steer, jump, grind, boost, trick };
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.15 : 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  }
  resize();

  function paintHud(simNow: Sim) {
    const mode =
      simNow.mode === "grind" ? "GRIND"
      : simNow.mode === "wall" ? "WALL"
      : simNow.mode === "air" ? "AIR"
      : simNow.manual ? "MANUAL"
      : simNow.slip > 0.45 ? "CARVE"
      : "SKATE";
    hud.score.textContent = String(simNow.score);
    hud.mult.textContent = simNow.comboActive ? `x${simNow.multiplier}` : "x1";
    hud.speed.textContent = simNow.speed.toFixed(0);
    const gear = simNow.gear === "blades" ? "BLADES" : simNow.stance === "switch" ? "SWITCH" : "BOARD";
    hud.state.textContent = `${mode} · ${gear}`;
    hud.best.textContent = String(simNow.best);
    hud.trick.textContent = simNow.comboActive
      ? `${simNow.comboLine}  x${simNow.multiplier}`
      : simNow.trickFlash > 0 ? simNow.trickName : "";
    hud.balance.hidden = false;
    hud.balanceFill.style.transform = `scaleX(${Math.max(0.04, simNow.boost)})`;
  }

  function frame(now: number) {
    if (stopped) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const playing = phase() === "play";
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
        step(sim, input.throttle, input.steer, input.jump, input.grind, input.boost, input.trick, camYaw, 1 / 60);
        if (sim.fx === "spark") {
          if (steps % 2 === 0) burst(sim.x, sim.y, sim.z, 1);
        } else if (sim.fx) {
          burst(sim.x, sim.y + 0.4, sim.z, 8);
          playFx(sim.fx);
          if (sim.fx === "land") shake = reduceMotion ? 0 : 0.05;
        }
        acc -= 1 / 60;
        steps++;
      }
    } else {
      acc = 0;
      snapped = false;
      menuYaw += dt * 0.35;
    }

    for (let i = 0; i < sparkCount; i++) {
      if (sparkLife[i] > 0) {
        sparkLife[i] -= dt;
        sparkPos[i * 3 + 1] += dt * 1.4;
      } else {
        sparkPos[i * 3 + 1] = -10;
      }
    }
    sparkGeo.attributes.position.needsUpdate = true;

    const f = headingForward(sim.yaw);
    if (!playing) {
      const orbit = menuYaw;
      const anchorX = phase() === "pause" ? sim.x : 0;
      const anchorZ = phase() === "pause" ? sim.z : 4;
      camPos.lerp(desired.set(anchorX + Math.sin(orbit) * 4.4, 1.55, anchorZ + Math.cos(orbit) * 4.4), 1 - Math.exp(-2.4 * dt));
      camera.position.copy(camPos);
      camera.lookAt(anchorX, 0.95, anchorZ);
      if (Math.abs(camera.fov - 48) > 0.2) {
        camera.fov = 48;
        camera.updateProjectionMatrix();
      }
    } else {
      const lead = Math.min(sim.speed / PHYSICS.maxSpeed, 1) * PHYSICS.lookAheadDistance;
      const dist = PHYSICS.followDistance + sim.speed * PHYSICS.speedZoom;
      const rx = Math.cos(sim.yaw);
      const rz = -Math.sin(sim.yaw);
      desired.set(sim.x - f.x * dist + rx * 0.42, sim.y + PHYSICS.followHeight, sim.z - f.z * dist + rz * 0.42);
      if (desired.y < 0.35 + PHYSICS.collisionPadding) desired.y = 0.35 + PHYSICS.collisionPadding;
      const k = 1 - Math.exp(-PHYSICS.followSpeed * dt);
      camPos.lerp(desired, k);
      if (!reduceMotion && shake > 0) {
        camPos.x += (Math.random() - 0.5) * shake;
        camPos.y += (Math.random() - 0.5) * shake;
        shake *= Math.max(0, 1 - 4 * dt);
      }
      camera.position.copy(camPos);
      look.set(sim.x + f.x * lead, sim.y + 0.92, sim.z + f.z * lead);
      camera.lookAt(look);
      const fov = 50 + sim.speed * 0.16;
      if (Math.abs(camera.fov - fov) > 0.35) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }

    const yawRate = dt > 0 ? wrapAngle(sim.yaw - prevYaw) / dt : 0;
    prevYaw = sim.yaw;
    lean += (Math.max(-1, Math.min(1, yawRate / 3.2)) - lean) * Math.min(1, 10 * dt);
    rider.root.position.set(sim.x, sim.y, sim.z);
    rider.root.rotation.set(0, sim.yaw + Math.PI, 0);
    poseRider(rider, sim, lean, dt);
    riderLight.position.set(sim.x - f.x * 0.8, sim.y + 2.3, sim.z - f.z * 0.8);

    paintHud(sim);
    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(frame);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Space") e.preventDefault();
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

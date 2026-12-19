// Universal controller support (LGE-3): HTML5 Gamepad API, family detection,
// deadzones, hot-plug, active input mode, menu navigation debounce, gameplay
// mapping and HUD prompt tables. Pure logic + injectable sources so it runs in
// unit tests / SSR (no window / navigator required).

export type ControllerProfile = "xbox" | "playstation" | "switch" | "generic" | "keyboard";
export type GamepadProfile = Exclude<ControllerProfile, "keyboard">;

export type PadButtonLike = { pressed: boolean; value: number };
export type PadLike = {
  index: number;
  id: string;
  connected?: boolean;
  mapping?: string;
  axes: readonly number[];
  buttons: readonly (PadButtonLike | number)[];
};

export const BTN = {
  south: 0, // Xbox A / PS Cross / Switch B
  east: 1, // Xbox B / PS Circle / Switch A
  west: 2, // Xbox X / PS Square / Switch Y
  north: 3, // Xbox Y / PS Triangle / Switch X
  lb: 4,
  rb: 5,
  lt: 6,
  rt: 7,
  back: 8,
  start: 9,
  l3: 10,
  r3: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const;

export const DEADZONE = { inner: 0.17, outer: 0.95, trigger: 0.08 } as const;
export const MENU_REPEAT = { threshold: 0.55, delay: 0.38, interval: 0.14 } as const;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Detect controller family from gamepad.id (names + vendor ids 045e / 054c / 057e). */
export function detectProfile(id: string | null | undefined): GamepadProfile {
  const s = (id ?? "").toLowerCase();
  if (!s) return "generic";
  if (/057e|nintendo|\bswitch\b|joy-?con|pro controller/.test(s)) return "switch";
  if (/054c|sony|dualsense|dualshock|playstation|\bps[345]\b/.test(s)) return "playstation";
  // Chrome on macOS reports DualShock 4 simply as "Wireless Controller".
  if (/wireless controller/.test(s) && !/xbox|xinput/.test(s)) return "playstation";
  if (/045e|xbox|xinput|microsoft/.test(s)) return "xbox";
  return "generic";
}

/** Radial scaled deadzone: |v| <= inner -> 0, >= outer -> 1, linear rescale between. */
export function radialDeadzone(
  x: number,
  y: number,
  inner: number = DEADZONE.inner,
  outer: number = DEADZONE.outer,
): { x: number; y: number; magnitude: number } {
  if (!Number.isFinite(x)) x = 0;
  if (!Number.isFinite(y)) y = 0;
  const mag = Math.hypot(x, y);
  if (mag <= inner || mag === 0) return { x: 0, y: 0, magnitude: 0 };
  const scaled = clamp((Math.min(mag, 1) - inner) / Math.max(1e-6, outer - inner), 0, 1);
  const k = scaled / mag;
  return { x: x * k, y: y * k, magnitude: scaled };
}

/** Analog trigger deadzone + rescale to 0..1. */
export function triggerDeadzone(v: number, dz: number = DEADZONE.trigger): number {
  if (!Number.isFinite(v) || v <= dz) return 0;
  return clamp((v - dz) / (1 - dz), 0, 1);
}

function btnValue(p: PadLike | null, i: number): number {
  const b = p?.buttons?.[i];
  if (b === undefined || b === null) return 0;
  if (typeof b === "number") return b;
  return b.pressed ? Math.max(b.value ?? 1, 1) : (b.value ?? 0);
}
function btnDown(p: PadLike | null, i: number): boolean {
  return btnValue(p, i) >= 0.5;
}

export type ButtonPrompts = {
  profile: ControllerProfile;
  device: string;
  move: string;
  camera: string;
  cameraReset: string;
  jump: string;
  trick: string;
  grind: string;
  spray: string;
  boost: string;
  riderPrev: string;
  riderNext: string;
  riderSwap: string;
  gear: string;
  pause: string;
  confirm: string;
  back: string;
  menuNav: string;
};

const PROMPTS: Record<ControllerProfile, ButtonPrompts> = {
  xbox: {
    profile: "xbox", device: "Xbox Controller", move: "LS", camera: "RS", cameraReset: "R3",
    jump: "A", trick: "X", grind: "Y", spray: "B", boost: "RT", riderPrev: "LB", riderNext: "RB",
    riderSwap: "LB / RB · D-Pad ◀▶", gear: "LT · D-Pad ▲", pause: "Menu", confirm: "A", back: "B", menuNav: "D-Pad / LS",
  },
  playstation: {
    profile: "playstation", device: "PlayStation Controller", move: "LS", camera: "RS", cameraReset: "R3",
    jump: "✕", trick: "□", grind: "△", spray: "○", boost: "R2", riderPrev: "L1", riderNext: "R1",
    riderSwap: "L1 / R1 · D-Pad ◀▶", gear: "L2 · D-Pad ▲", pause: "Options", confirm: "✕", back: "○", menuNav: "D-Pad / LS",
  },
  switch: {
    // Switch labels by printed letter: bottom = B, right = A. Menus confirm with A (right, Nintendo convention).
    profile: "switch", device: "Switch Controller", move: "LS", camera: "RS", cameraReset: "RS",
    jump: "B", trick: "Y", grind: "X", spray: "A", boost: "ZR", riderPrev: "L", riderNext: "R",
    riderSwap: "L / R · D-Pad ◀▶", gear: "ZL · D-Pad ▲", pause: "+", confirm: "A", back: "B", menuNav: "D-Pad / LS",
  },
  generic: {
    profile: "generic", device: "Gamepad", move: "LS", camera: "RS", cameraReset: "R3",
    jump: "B1", trick: "B3", grind: "B4", spray: "B2", boost: "RT", riderPrev: "LB", riderNext: "RB",
    riderSwap: "LB / RB · D-Pad ◀▶", gear: "LT · D-Pad ▲", pause: "Start", confirm: "B1", back: "B2", menuNav: "D-Pad / LS",
  },
  keyboard: {
    profile: "keyboard", device: "Keyboard", move: "WASD", camera: "Mouse", cameraReset: "",
    jump: "Space", trick: "F", grind: "E", spray: "G", boost: "Shift", riderPrev: "C", riderNext: "1–4",
    riderSwap: "C · 1–4", gear: "R", pause: "Esc", confirm: "Enter", back: "Esc", menuNav: "Arrows / WASD",
  },
};

export function getButtonPrompts(profile: ControllerProfile): ButtonPrompts {
  return PROMPTS[profile] ?? PROMPTS.keyboard;
}

export type MenuAction = "up" | "down" | "left" | "right" | "confirm" | "back" | "pause" | "gear";

export type ControllerSnapshot = {
  profile: ControllerProfile;
  connected: boolean;
  padId: string | null;
  activeIndex: number | null;
  notice: string | null;
};

export type GameplayPadState = {
  active: boolean; // a gamepad is connected and is the active input mode
  steer: number; // +1 = left (matches KeyA)
  throttle: number; // +1 = forward
  lookX: number;
  lookY: number;
  jump: boolean;
  trick: boolean;
  grind: boolean;
  spray: boolean;
  boost: boolean;
  boostValue: number;
  riderPrev: boolean; // edge
  riderNext: boolean; // edge
  gear: boolean; // edge
  stance: boolean; // edge (L3)
  pause: boolean; // edge
  cameraReset: boolean; // edge
};

type MenuListener = (a: MenuAction, source: "gamepad" | "keyboard") => void;
type StateListener = (s: ControllerSnapshot) => void;

export type ControllerOptions = {
  getGamepads?: () => readonly (PadLike | null)[];
  target?: Pick<Window, "addEventListener" | "removeEventListener"> | null;
  now?: () => number;
  noticeMs?: number;
};

const NAV_KEYS: Record<string, MenuAction | undefined> = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  Enter: "confirm", NumpadEnter: "confirm", Space: "confirm",
  Escape: "back",
};

export class ControllerManager {
  private opts: ControllerOptions;
  private pads = new Map<number, PadLike>();
  private activeIndex: number | null = null;
  private mode: "keyboard" | "gamepad" = "keyboard";
  private listeners = new Set<StateListener>();
  private menuListeners = new Set<MenuListener>();
  private notice: string | null = null;
  private noticeUntil = 0;
  private attached = false;
  private attachCount = 0;
  /** Pads reported through gamepadconnected that the polled list has not exposed yet. */
  private eventOnly = new Set<number>();
  private detachFns: (() => void)[] = [];
  // edge tracking
  private prevRiderPrev = false;
  private prevRiderNext = false;
  private prevGear = false;
  private prevStance = false;
  private prevPause = false;
  private prevReset = false;
  // menu repeat tracking
  private navHeld: Record<"up" | "down" | "left" | "right", number> = { up: -1, down: -1, left: -1, right: -1 };
  private navNext: Record<"up" | "down" | "left" | "right", number> = { up: 0, down: 0, left: 0, right: 0 };
  private prevMenuConfirm = false;
  private prevMenuBack = false;
  private prevMenuPause = false;
  private prevMenuGear = false;
  private menuPrimed = false;

  constructor(opts: ControllerOptions = {}) {
    this.opts = opts;
  }

  private now(): number {
    if (this.opts.now) return this.opts.now();
    return typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  private readPads(): readonly (PadLike | null)[] {
    if (this.opts.getGamepads) {
      try {
        return this.opts.getGamepads() ?? [];
      } catch {
        return [];
      }
    }
    if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return [];
    try {
      return (navigator.getGamepads() ?? []) as readonly (PadLike | null)[];
    } catch {
      return [];
    }
  }

  /** Attach window listeners (gamepad connect/disconnect + keyboard/mouse mode switching). Safe in SSR. */
  attach(target?: ControllerOptions["target"]) {
    this.attachCount++;
    if (this.attached) return;
    const t = target ?? this.opts.target ?? (typeof window !== "undefined" ? window : null);
    if (!t) return;
    this.attached = true;
    const on = (type: string, fn: (e: Event) => void) => {
      t.addEventListener(type, fn);
      this.detachFns.push(() => t.removeEventListener(type, fn));
    };
    on("gamepadconnected", (e) => {
      const gp = (e as GamepadEvent).gamepad as unknown as PadLike | undefined;
      if (gp) this.connect(gp);
    });
    on("gamepaddisconnected", (e) => {
      const gp = (e as GamepadEvent).gamepad as unknown as { index: number } | undefined;
      if (gp) this.disconnect(gp.index);
    });
    on("keydown", (e) => {
      const ke = e as KeyboardEvent;
      this.noteKeyboard();
      const action = NAV_KEYS[ke.code];
      if (!action || ke.repeat || ke.metaKey || ke.ctrlKey || ke.altKey) return;
      const el = ke.target as HTMLElement | null;
      // Don't hijack typing in form fields.
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if (ke.code === "Space" && el && el.tagName === "BUTTON") return;
      this.emitMenu(action, "keyboard");
    });
    on("mousedown", () => this.noteKeyboard());
  }

  detach() {
    this.attachCount = Math.max(0, this.attachCount - 1);
    if (this.attachCount > 0) return;
    for (const f of this.detachFns) f();
    this.detachFns = [];
    this.attached = false;
  }

  connect(pad: PadLike) {
    const isNew = !this.pads.has(pad.index);
    this.pads.set(pad.index, pad);
    this.eventOnly.add(pad.index);
    this.activeIndex = pad.index;
    this.mode = "gamepad";
    this.resetEdges();
    if (isNew) this.setNotice(getButtonPrompts(detectProfile(pad.id)).device.toUpperCase() + " CONNECTED");
    this.emit();
  }

  disconnect(index: number) {
    if (!this.pads.has(index)) {
      // still resync from source below
    }
    this.pads.delete(index);
    this.eventOnly.delete(index);
    if (this.activeIndex === index) {
      const others = [...this.pads.keys()].sort((a, b) => a - b);
      if (others.length > 0) {
        this.activeIndex = others[others.length - 1];
        this.setNotice("CONTROLLER DISCONNECTED · SWITCHED TO OTHER CONTROLLER");
      } else {
        this.activeIndex = null;
        this.mode = "keyboard";
        this.setNotice("CONTROLLER DISCONNECTED · KEYBOARD CONTROLS");
      }
      this.resetEdges();
    }
    this.emit();
  }

  noteKeyboard() {
    if (this.mode !== "keyboard") {
      this.mode = "keyboard";
      this.emit();
    }
  }

  private setNotice(msg: string) {
    this.notice = msg;
    this.noticeUntil = this.now() + (this.opts.noticeMs ?? 3200);
  }

  private resetEdges() {
    this.menuPrimed = false;
    this.navHeld = { up: -1, down: -1, left: -1, right: -1 };
  }

  getActivePad(): PadLike | null {
    if (this.activeIndex === null) return null;
    return this.pads.get(this.activeIndex) ?? null;
  }

  getProfile(): ControllerProfile {
    const pad = this.getActivePad();
    if (!pad || this.mode === "keyboard") return "keyboard";
    return detectProfile(pad.id);
  }

  snapshot(): ControllerSnapshot {
    if (this.notice && this.now() > this.noticeUntil) this.notice = null;
    const pad = this.getActivePad();
    return {
      profile: this.getProfile(),
      connected: this.pads.size > 0,
      padId: pad?.id ?? null,
      activeIndex: this.activeIndex,
      notice: this.notice,
    };
  }

  subscribe(fn: StateListener) {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => {
      this.listeners.delete(fn);
    };
  }
  onMenu(fn: MenuListener) {
    this.menuListeners.add(fn);
    return () => {
      this.menuListeners.delete(fn);
    };
  }
  private emit() {
    const s = this.snapshot();
    for (const l of this.listeners) l(s);
  }
  private emitMenu(a: MenuAction, source: "gamepad" | "keyboard") {
    for (const l of this.menuListeners) l(a, source);
  }

  /** Poll pads; call once per animation frame. \`menuActive\` routes pad presses to menu navigation. */
  update(menuActive: boolean): GameplayPadState {
    const now = this.now();
    // Resync with the live list (covers browsers that only expose pads after a press).
    const live = this.readPads();
    const seen = new Set<number>();
    let changed = false;
    for (const p of live) {
      if (!p || p.connected === false) continue;
      seen.add(p.index);
      this.eventOnly.delete(p.index);
      if (!this.pads.has(p.index)) {
        this.pads.set(p.index, p);
        if (this.activeIndex === null) {
          this.activeIndex = p.index;
          this.setNotice(getButtonPrompts(detectProfile(p.id)).device.toUpperCase() + " CONNECTED");
        }
        changed = true;
      } else {
        this.pads.set(p.index, p);
      }
    }
    if (live.length > 0 || this.opts.getGamepads || typeof navigator !== "undefined") {
      for (const idx of [...this.pads.keys()]) {
        if (!seen.has(idx) && !this.eventOnly.has(idx)) {
          this.pads.delete(idx);
          if (this.activeIndex === idx) {
            const others = [...this.pads.keys()].sort((a, b) => a - b);
            if (others.length) {
              this.activeIndex = others[others.length - 1];
              this.setNotice("CONTROLLER DISCONNECTED · SWITCHED TO OTHER CONTROLLER");
            } else {
              this.activeIndex = null;
              this.mode = "keyboard";
              this.setNotice("CONTROLLER DISCONNECTED · KEYBOARD CONTROLS");
            }
            this.resetEdges();
          }
          changed = true;
        }
      }
    }

    const pad = this.getActivePad();
    const ls = radialDeadzone(pad?.axes?.[0] ?? 0, pad?.axes?.[1] ?? 0);
    const rs = radialDeadzone(pad?.axes?.[2] ?? 0, pad?.axes?.[3] ?? 0);
    const pressed = (i: number) => btnDown(pad, i);
    const anyPadInput =
      !!pad &&
      (ls.magnitude > 0 ||
        rs.magnitude > 0 ||
        Array.from({ length: 17 }, (_, i) => btnValue(pad, i) > 0.3).some(Boolean));
    if (anyPadInput && this.mode !== "gamepad") {
      this.mode = "gamepad";
      changed = true;
    }

    const profile = pad ? detectProfile(pad.id) : "generic";
    const nintendo = profile === "switch";
    const confirmIdx = nintendo ? BTN.east : BTN.south;
    const backIdx = nintendo ? BTN.south : BTN.east;

    // Gameplay edges
    const rp = pressed(BTN.lb) || pressed(BTN.left);
    const rn = pressed(BTN.rb) || pressed(BTN.right);
    const gear = btnValue(pad, BTN.lt) > 0.5 || pressed(BTN.up);
    const stance = pressed(BTN.l3);
    const pause = pressed(BTN.start);
    const reset = pressed(BTN.r3);
    const edge = (cur: boolean, prev: boolean) => cur && !prev;
    const state: GameplayPadState = {
      active: !!pad && this.mode === "gamepad",
      steer: -ls.x + 0,
      throttle: -ls.y + 0,
      lookX: rs.x,
      lookY: rs.y,
      jump: pressed(BTN.south),
      trick: pressed(BTN.west),
      grind: pressed(BTN.north),
      spray: pressed(BTN.east) || pressed(BTN.down),
      boostValue: Math.max(triggerDeadzone(btnValue(pad, BTN.rt)), 0),
      boost: btnValue(pad, BTN.rt) > 0.3,
      riderPrev: edge(rp, this.prevRiderPrev),
      riderNext: edge(rn, this.prevRiderNext),
      gear: edge(gear, this.prevGear),
      stance: edge(stance, this.prevStance),
      pause: edge(pause, this.prevPause),
      cameraReset: edge(reset, this.prevReset),
    };
    this.prevRiderPrev = rp;
    this.prevRiderNext = rn;
    this.prevGear = gear;
    this.prevStance = stance;
    this.prevPause = pause;
    this.prevReset = reset;

    if (menuActive) {
      // Gameplay edges must not leak through after the menu closes with a held button.
      const dirs = {
        up: pressed(BTN.up) || ls.y < -MENU_REPEAT.threshold,
        down: pressed(BTN.down) || ls.y > MENU_REPEAT.threshold,
        left: pressed(BTN.left) || pressed(BTN.lb) || ls.x < -MENU_REPEAT.threshold,
        right: pressed(BTN.right) || pressed(BTN.rb) || ls.x > MENU_REPEAT.threshold,
      };
      const confirm = pressed(confirmIdx);
      const back = pressed(backIdx);
      const gearBtn = btnValue(pad, BTN.lt) > 0.5;
      if (!this.menuPrimed) {
        // Ignore buttons already held when the menu opened.
        this.menuPrimed = true;
        this.prevMenuConfirm = confirm;
        this.prevMenuBack = back;
        this.prevMenuPause = pause;
        this.prevMenuGear = gearBtn;
        for (const d of ["up", "down", "left", "right"] as const) this.navHeld[d] = dirs[d] ? now : -1;
      } else {
        for (const d of ["up", "down", "left", "right"] as const) {
          if (!dirs[d]) {
            this.navHeld[d] = -1;
            continue;
          }
          if (this.navHeld[d] < 0) {
            this.navHeld[d] = now;
            this.navNext[d] = now + MENU_REPEAT.delay * 1000;
            this.emitMenu(d, "gamepad");
          } else if (now >= this.navNext[d]) {
            this.navNext[d] = now + MENU_REPEAT.interval * 1000;
            this.emitMenu(d, "gamepad");
          }
        }
        if (confirm && !this.prevMenuConfirm) this.emitMenu("confirm", "gamepad");
        if (back && !this.prevMenuBack) this.emitMenu("back", "gamepad");
        if (pause && !this.prevMenuPause) this.emitMenu("pause", "gamepad");
        if (gearBtn && !this.prevMenuGear) this.emitMenu("gear", "gamepad");
        this.prevMenuConfirm = confirm;
        this.prevMenuBack = back;
        this.prevMenuPause = pause;
        this.prevMenuGear = gearBtn;
      }
    } else {
      this.menuPrimed = false;
      if (state.pause) this.emitMenu("pause", "gamepad"); // Start / Options / + pauses during play
    }

    if (this.notice && now > this.noticeUntil) {
      this.notice = null;
      changed = true;
    }
    if (changed) this.emit();
    return state;
  }
}

let singleton: ControllerManager | null = null;
export function getController(): ControllerManager {
  if (!singleton) singleton = new ControllerManager();
  return singleton;
}

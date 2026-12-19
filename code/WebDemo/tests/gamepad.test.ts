// LGE-3 universal controller tests.
// Run: node --experimental-strip-types --test tests/gamepad.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BTN,
  ControllerManager,
  DEADZONE,
  detectProfile,
  getButtonPrompts,
  radialDeadzone,
  triggerDeadzone,
  type MenuAction,
  type PadLike,
} from "../game/gamepad.ts";

const IDS = {
  xboxSeries: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)",
  xbox360: "Xbox 360 Controller (XInput STANDARD GAMEPAD)",
  dualsense: "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
  dualshock: "Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)",
  dualshockMac: "Wireless Controller",
  switchPro: "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)",
  joycon: "Joy-Con (L/R) (STANDARD GAMEPAD Vendor: 057e Product: 200e)",
  generic: "USB Gamepad (STANDARD GAMEPAD Vendor: 0810 Product: 0001)",
};

type TestPad = PadLike & { axes: number[]; buttons: { pressed: boolean; value: number }[] };
function makePad(index: number, id: string): TestPad {
  return {
    index,
    id,
    connected: true,
    mapping: "standard",
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  };
}
function press(p: TestPad, i: number, v = 1) {
  p.buttons[i] = { pressed: v >= 0.5, value: v };
}
function release(p: TestPad, i: number) {
  p.buttons[i] = { pressed: false, value: 0 };
}

function harness() {
  let t = 0;
  let list: (PadLike | null)[] = [];
  const m = new ControllerManager({ getGamepads: () => list, now: () => t, target: null });
  const menu: MenuAction[] = [];
  m.onMenu((a) => menu.push(a));
  return {
    m,
    menu,
    set: (pads: (PadLike | null)[]) => {
      list = pads;
    },
    tick: (ms = 16) => {
      t += ms;
    },
  };
}

test("controller family detection from gamepad.id / vendor ids", () => {
  assert.equal(detectProfile(IDS.xboxSeries), "xbox");
  assert.equal(detectProfile(IDS.xbox360), "xbox");
  assert.equal(detectProfile("Microsoft X-Box One pad"), "xbox");
  assert.equal(detectProfile(IDS.dualsense), "playstation");
  assert.equal(detectProfile(IDS.dualshock), "playstation");
  assert.equal(detectProfile(IDS.dualshockMac), "playstation");
  assert.equal(detectProfile("Sony PLAYSTATION(R)3 Controller"), "playstation");
  assert.equal(detectProfile(IDS.switchPro), "switch");
  assert.equal(detectProfile(IDS.joycon), "switch");
  assert.equal(detectProfile("Nintendo Switch Pro Controller"), "switch");
  assert.equal(detectProfile(IDS.generic), "generic");
  assert.equal(detectProfile(""), "generic");
  assert.equal(detectProfile(undefined), "generic");
});

test("radial stick deadzone and trigger deadzone", () => {
  assert.deepEqual(radialDeadzone(0.1, 0.05), { x: 0, y: 0, magnitude: 0 });
  assert.equal(radialDeadzone(DEADZONE.inner, 0).magnitude, 0);
  assert.equal(radialDeadzone(0.12, 0.12).magnitude, 0, "diagonal drift inside radius");
  const mid = radialDeadzone(0.56, 0);
  assert.ok(mid.x > 0.45 && mid.x < 0.55, "rescaled mid " + mid.x);
  assert.equal(mid.y, 0);
  const full = radialDeadzone(1, 0);
  assert.ok(Math.abs(full.x - 1) < 1e-9);
  const over = radialDeadzone(0.9, 0.9);
  assert.ok(Math.hypot(over.x, over.y) <= 1 + 1e-9);
  const diag = radialDeadzone(-0.6, 0.3);
  assert.ok(diag.x < 0 && diag.y > 0);
  assert.ok(Math.abs(Math.abs(diag.x / diag.y) - 2) < 1e-9, "direction preserved");
  let prev = 0;
  for (let v = 0.2; v <= 1; v += 0.05) {
    const m = radialDeadzone(v, 0).magnitude;
    assert.ok(m >= prev, "monotonic");
    prev = m;
  }
  assert.equal(triggerDeadzone(0.05), 0);
  assert.equal(triggerDeadzone(0), 0);
  assert.ok(triggerDeadzone(0.5) > 0.4 && triggerDeadzone(0.5) < 0.5);
  assert.equal(triggerDeadzone(1), 1);
  assert.equal(triggerDeadzone(Number.NaN), 0);
});

test("hot-plug: connect, active-slot fallback, disconnect -> keyboard, notice", () => {
  const h = harness();
  const a = makePad(0, IDS.xboxSeries);
  const b = makePad(1, IDS.dualsense);
  assert.equal(h.m.getProfile(), "keyboard");
  h.m.connect(a);
  assert.equal(h.m.getProfile(), "xbox");
  assert.equal(h.m.snapshot().activeIndex, 0);
  assert.match(h.m.snapshot().notice ?? "", /XBOX CONTROLLER CONNECTED/);
  h.m.connect(b);
  assert.equal(h.m.snapshot().activeIndex, 1);
  assert.equal(h.m.getProfile(), "playstation");
  h.set([a, b]);
  h.m.disconnect(1);
  h.set([a, null]);
  assert.equal(h.m.snapshot().activeIndex, 0, "falls back to other connected pad");
  assert.equal(h.m.getProfile(), "xbox");
  assert.match(h.m.snapshot().notice ?? "", /SWITCHED TO OTHER CONTROLLER/);
  h.m.disconnect(0);
  h.set([null, null]);
  assert.equal(h.m.snapshot().activeIndex, null);
  assert.equal(h.m.getProfile(), "keyboard");
  assert.equal(h.m.snapshot().connected, false);
  assert.match(h.m.snapshot().notice ?? "", /KEYBOARD/);
  h.tick(5000);
  assert.equal(h.m.snapshot().notice, null, "notice expires");
});

test("polling discovers pads and removes vanished pads; event-only pads survive until exposed", () => {
  const h = harness();
  const a = makePad(0, IDS.switchPro);
  h.m.connect(a); // browser has not exposed it via getGamepads yet
  h.m.update(false);
  assert.equal(h.m.getProfile(), "switch", "event-connected pad not dropped by empty poll");
  h.set([a]);
  h.m.update(false);
  assert.equal(h.m.getProfile(), "switch");
  h.set([null]);
  h.m.update(false);
  assert.equal(h.m.getProfile(), "keyboard", "vanished from poll list -> keyboard");

  const g = harness();
  const p = makePad(2, IDS.generic);
  g.set([null, null, p]);
  g.m.update(false);
  press(p, BTN.south);
  g.m.update(false);
  assert.equal(g.m.getProfile(), "generic");
  assert.equal(g.m.snapshot().activeIndex, 2);
});

test("active input mode auto-switches between keyboard and gamepad", () => {
  const h = harness();
  const a = makePad(0, IDS.dualsense);
  h.set([a]);
  h.m.connect(a);
  assert.equal(h.m.getProfile(), "playstation");
  h.m.noteKeyboard();
  assert.equal(h.m.getProfile(), "keyboard", "keyboard input -> keyboard prompts");
  assert.equal(h.m.snapshot().connected, true);
  h.m.update(false); // idle pad, stick centered
  assert.equal(h.m.getProfile(), "keyboard");
  a.axes[0] = 0.05; // drift inside deadzone must not flip mode
  h.m.update(false);
  assert.equal(h.m.getProfile(), "keyboard");
  a.axes[0] = 0.8;
  h.m.update(false);
  assert.equal(h.m.getProfile(), "playstation", "stick input -> gamepad prompts");
  h.m.noteKeyboard();
  a.axes[0] = 0;
  press(a, BTN.south);
  h.m.update(false);
  assert.equal(h.m.getProfile(), "playstation", "button input -> gamepad prompts");
});

test("menu navigation: edge trigger + repeat delay/interval for D-pad, stick, shoulders", () => {
  const h = harness();
  const p = makePad(0, IDS.xboxSeries);
  h.set([p]);
  h.m.connect(p);
  h.m.update(true); // prime
  press(p, BTN.right);
  h.m.update(true);
  assert.deepEqual(h.menu, ["right"], "first press fires once");
  for (let i = 0; i < 10; i++) {
    h.tick(16);
    h.m.update(true);
  }
  assert.equal(h.menu.length, 1, "held < delay does not repeat");
  h.tick(300);
  h.m.update(true);
  assert.equal(h.menu.length, 2, "repeat after delay");
  h.tick(150);
  h.m.update(true);
  assert.equal(h.menu.length, 3);
  release(p, BTN.right);
  h.m.update(true);
  h.menu.length = 0;

  p.axes[1] = -0.9;
  h.m.update(true);
  assert.deepEqual(h.menu, ["up"]);
  p.axes[1] = -0.3; // below menu threshold
  h.m.update(true);
  p.axes[1] = 0;
  h.m.update(true);
  h.menu.length = 0;
  p.axes[0] = -0.8;
  h.m.update(true);
  assert.deepEqual(h.menu, ["left"]);
  p.axes[0] = 0;
  h.m.update(true);
  h.menu.length = 0;

  press(p, BTN.lb);
  h.m.update(true);
  release(p, BTN.lb);
  h.m.update(true);
  press(p, BTN.rb);
  h.m.update(true);
  release(p, BTN.rb);
  h.m.update(true);
  assert.deepEqual(h.menu, ["left", "right"], "LB/RB cycle in menus");
  h.menu.length = 0;

  press(p, BTN.south);
  h.m.update(true);
  h.m.update(true);
  release(p, BTN.south);
  h.m.update(true);
  press(p, BTN.east);
  h.m.update(true);
  release(p, BTN.east);
  h.m.update(true);
  press(p, BTN.start);
  h.m.update(true);
  release(p, BTN.start);
  h.m.update(true);
  press(p, BTN.lt);
  h.m.update(true);
  release(p, BTN.lt);
  h.m.update(true);
  assert.deepEqual(h.menu, ["confirm", "back", "pause", "gear"]);
});

test("menu ignores buttons held when the menu opens; Switch confirms with A (right face)", () => {
  const h = harness();
  const p = makePad(0, IDS.switchPro);
  h.set([p]);
  h.m.connect(p);
  press(p, BTN.east); // held from gameplay spray
  h.m.update(true);
  h.m.update(true);
  assert.deepEqual(h.menu, []);
  release(p, BTN.east);
  h.m.update(true);
  press(p, BTN.east);
  h.m.update(true);
  assert.deepEqual(h.menu, ["confirm"], "Switch A (right) confirms");
  release(p, BTN.east);
  h.m.update(true);
  press(p, BTN.south);
  h.m.update(true);
  assert.deepEqual(h.menu, ["confirm", "back"], "Switch B (bottom) goes back");
});

test("gameplay mapping: sticks, face buttons, triggers, rider swap, gear, spray, pause", () => {
  const h = harness();
  const p = makePad(0, IDS.xboxSeries);
  h.set([p]);
  h.m.connect(p);
  let s = h.m.update(false);
  assert.equal(s.active, true);
  assert.equal(s.steer, 0);
  assert.equal(s.throttle, 0);

  p.axes[0] = -1;
  p.axes[1] = -1;
  p.axes[2] = 0.7;
  p.axes[3] = -0.6;
  s = h.m.update(false);
  // full diagonal deflection is clamped to magnitude 1 -> ~0.707 per axis
  assert.ok(s.steer > 0.7, "stick left steers left");
  assert.ok(s.throttle > 0.7, "stick up pushes forward");
  p.axes[1] = 0;
  s = h.m.update(false);
  assert.ok(s.steer > 0.99, "full left = 1");
  p.axes[0] = 1;
  p.axes[1] = 1;
  s = h.m.update(false);
  assert.ok(s.steer < -0.7 && s.throttle < -0.7, "stick right/down = steer right / brake");
  assert.ok(s.lookX > 0.5 && s.lookY < -0.4);
  p.axes[0] = 0.1;
  p.axes[1] = 0.1;
  s = h.m.update(false);
  assert.equal(s.steer, 0);
  assert.equal(s.throttle, 0);
  p.axes[2] = 0;
  p.axes[3] = 0;

  const hold = (i: number, key: "jump" | "trick" | "grind" | "spray") => {
    press(p, i);
    const r = h.m.update(false);
    release(p, i);
    h.m.update(false);
    assert.equal(r[key], true, key + " on button " + i);
  };
  hold(BTN.south, "jump");
  hold(BTN.west, "trick");
  hold(BTN.north, "grind");
  hold(BTN.east, "spray");
  hold(BTN.down, "spray");

  press(p, BTN.rt, 0.05);
  s = h.m.update(false);
  assert.equal(s.boost, false, "trigger drift ignored");
  press(p, BTN.rt, 0.8);
  s = h.m.update(false);
  assert.equal(s.boost, true);
  assert.ok(s.boostValue > 0.7);
  release(p, BTN.rt);
  h.m.update(false);

  const edge = (i: number, key: "riderPrev" | "riderNext" | "gear" | "pause" | "cameraReset" | "stance") => {
    press(p, i);
    const first = h.m.update(false)[key];
    const held = h.m.update(false)[key];
    release(p, i);
    h.m.update(false);
    assert.equal(first, true, key + " edge on " + i);
    assert.equal(held, false, key + " not repeated while held");
  };
  edge(BTN.lb, "riderPrev");
  edge(BTN.left, "riderPrev");
  edge(BTN.rb, "riderNext");
  edge(BTN.right, "riderNext");
  edge(BTN.lt, "gear");
  edge(BTN.up, "gear");
  edge(BTN.start, "pause");
  edge(BTN.r3, "cameraReset");
  edge(BTN.l3, "stance");

  h.menu.length = 0;
  press(p, BTN.start);
  h.m.update(false);
  h.m.update(false);
  assert.deepEqual(h.menu, ["pause"], "Start during play emits one pause action");
});

test("HUD prompt labels per profile", () => {
  const x = getButtonPrompts("xbox");
  assert.equal(x.jump, "A");
  assert.equal(x.spray, "B");
  assert.equal(x.trick, "X");
  assert.equal(x.grind, "Y");
  assert.equal(x.boost, "RT");
  assert.equal(x.gear.startsWith("LT"), true);
  assert.equal(x.pause, "Menu");
  const ps = getButtonPrompts("playstation");
  assert.equal(ps.jump, "✕");
  assert.equal(ps.spray, "○");
  assert.equal(ps.trick, "□");
  assert.equal(ps.grind, "△");
  assert.equal(ps.boost, "R2");
  assert.equal(ps.pause, "Options");
  const sw = getButtonPrompts("switch");
  assert.equal(sw.jump, "B");
  assert.equal(sw.spray, "A");
  assert.equal(sw.confirm, "A");
  assert.equal(sw.back, "B");
  assert.equal(sw.boost, "ZR");
  assert.equal(sw.gear.startsWith("ZL"), true);
  assert.equal(sw.pause, "+");
  const kb = getButtonPrompts("keyboard");
  assert.equal(kb.jump, "Space");
  assert.equal(kb.boost, "Shift");
  assert.equal(kb.pause, "Esc");
  const gen = getButtonPrompts("generic");
  assert.equal(gen.profile, "generic");
  for (const prof of ["xbox", "playstation", "switch", "generic", "keyboard"] as const) {
    const t = getButtonPrompts(prof);
    for (const k of ["move", "camera", "jump", "trick", "grind", "spray", "boost", "riderSwap", "gear", "pause", "confirm", "back"] as const) {
      assert.ok(t[k].length > 0, prof + "." + k);
    }
  }
});

test("SSR safety: no navigator/window required", () => {
  const m = new ControllerManager();
  m.attach(null);
  const s = m.update(true);
  assert.equal(s.active, false);
  assert.equal(m.getProfile(), "keyboard");
  m.detach();
});

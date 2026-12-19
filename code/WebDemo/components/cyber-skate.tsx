import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Pause, Play, Sparkles, Zap } from "lucide-react";
import { unlockAudio } from "@/game/audio";
import { GEAR, type LoadoutState } from "@/game/loadout";
import { assetUrl } from "@/game/assets";
import { loadoutStore } from "@/game/loadoutStore";
import { RIDER_TRAIL_PALETTES } from "@/game/neonTrails";
import { findRider, nextRider } from "@/game/roster";
import type { ControlState } from "@/game/sim";
import type { HudNodes, Phase } from "@/game/boot";
import {
  getButtonPrompts,
  getController,
  type ControllerProfile,
  type ControllerSnapshot,
} from "@/game/gamepad";

type AlphaCardSpec = {
  id: "chrom" | "blaze" | "talia" | "volt";
  label: string;
  nickname: string;
  key: string;
  styleTag: string;
  primary: string;
  secondary: string;
  core: string;
  portrait: string;
  portraitSmall: string;
};

const ALPHA_CARDS: readonly AlphaCardSpec[] = [
  {
    id: "chrom",
    label: "CHROM",
    nickname: "Neon Phantom",
    key: "1",
    styleTag: "Cyber-Board · Skates",
    primary: RIDER_TRAIL_PALETTES.chrom.primaryHex,
    secondary: RIDER_TRAIL_PALETTES.chrom.sparkHex,
    core: RIDER_TRAIL_PALETTES.chrom.coreHex,
    portrait: assetUrl("/assets/ui/characters/chrom_portrait.png"),
    portraitSmall: assetUrl("/assets/ui/characters/chrom_portrait_128.png"),
  },
  {
    id: "blaze",
    label: "BLAZE",
    nickname: "Gold Bolt",
    key: "2",
    styleTag: "Skates · Board · E-Bike",
    primary: RIDER_TRAIL_PALETTES.blaze.primaryHex,
    secondary: RIDER_TRAIL_PALETTES.blaze.boostTargetHex,
    core: RIDER_TRAIL_PALETTES.blaze.coreHex,
    portrait: assetUrl("/assets/ui/characters/blaze_portrait.png"),
    portraitSmall: assetUrl("/assets/ui/characters/blaze_portrait_128.png"),
  },
  {
    id: "talia",
    label: "TALIA",
    nickname: "Storm Runner",
    key: "3",
    styleTag: "Skates · Grind Shoes",
    primary: RIDER_TRAIL_PALETTES.talia.primaryHex,
    secondary: RIDER_TRAIL_PALETTES.talia.sparkHex,
    core: RIDER_TRAIL_PALETTES.talia.coreHex,
    portrait: assetUrl("/assets/ui/characters/talia_portrait.png"),
    portraitSmall: assetUrl("/assets/ui/characters/talia_portrait_128.png"),
  },
  {
    id: "volt",
    label: "VOLT",
    nickname: "Circuit",
    key: "4",
    styleTag: "Skates · Cyber-Bike",
    primary: RIDER_TRAIL_PALETTES.volt.primaryHex,
    secondary: RIDER_TRAIL_PALETTES.volt.sparkHex,
    core: RIDER_TRAIL_PALETTES.volt.coreHex,
    portrait: assetUrl("/assets/ui/characters/volt_portrait.png"),
    portraitSmall: assetUrl("/assets/ui/characters/volt_portrait_128.png"),
  },
] as const;

export function CyberSkateGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<Phase>("start");
  const controlsRef = useRef<ControlState>({
    touchActive: false,
    touchThrottle: 0,
    touchSteer: 0,
    jump: false,
    grind: false,
    boost: false,
    trick: false,
    gear: "board",
    stance: "regular",
  });
  const scoreRef = useRef<HTMLSpanElement>(null);
  const multRef = useRef<HTMLSpanElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const stateRef = useRef<HTMLParagraphElement>(null);
  const balanceRef = useRef<HTMLDivElement>(null);
  const balanceFillRef = useRef<HTMLDivElement>(null);
  const bestRef = useRef<HTMLSpanElement>(null);
  const trickRef = useRef<HTMLParagraphElement>(null);
  const missionRef = useRef<HTMLSpanElement>(null);
  const graffitiRef = useRef<HTMLSpanElement>(null);
  const heatRef = useRef<HTMLSpanElement>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);

  const [phase, setPhase] = useState<Phase>("start");
  const [best, setBest] = useState(0);
  const [loadout, setLoadoutState] = useState<LoadoutState | null>(() => loadoutStore.state);
  const [brokenPortraits, setBrokenPortraits] = useState<Record<string, boolean>>({});
  // LGE-3 controller support: active input profile (auto-switches HUD prompts) + menu focus ring.
  const [inputProfile, setInputProfile] = useState<ControllerProfile>("keyboard");
  const [padConnected, setPadConnected] = useState(false);
  const [padNotice, setPadNotice] = useState<string | null>(null);
  const [menuFocus, setMenuFocus] = useState(0); // 0-3 rider cards, 4 gear, 5 start/resume
  const menuFocusRef = useRef(0);

  useEffect(() => {
    try {
      const n = Number(localStorage.getItem("cyberskate-best"));
      if (Number.isFinite(n)) setBest(n);
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => loadoutStore.subscribe(setLoadoutState), []);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const block = (e: TouchEvent) => e.preventDefault();
    root.addEventListener("touchmove", block, { passive: false });
    return () => root.removeEventListener("touchmove", block);
  }, []);
  useEffect(() => {
    const canvas = canvasRef.current;
    const score = scoreRef.current;
    const mult = multRef.current;
    const speed = speedRef.current;
    const state = stateRef.current;
    const balance = balanceRef.current;
    const balanceFill = balanceFillRef.current;
    const bestNode = bestRef.current;
    const trick = trickRef.current;
    if (!canvas || !score || !mult || !speed || !state || !balance || !balanceFill || !bestNode || !trick)
      return;
    const hud: HudNodes = {
      score,
      mult,
      speed,
      state,
      balance,
      balanceFill,
      best: bestNode,
      trick,
      mission: missionRef.current,
      graffiti: graffitiRef.current,
      heat: heatRef.current,
      fps: fpsRef.current,
    };
    let cleanup = () => {};
    let dead = false;
    void import("@/game/boot").then((mod) => {
      if (dead) return;
      cleanup = mod.mountGame({
        canvas,
        controls: controlsRef.current,
        phase: () => phaseRef.current,
        hud,
      });
    });
    return () => {
      dead = true;
      cleanup();
    };
  }, []);

  function begin() {
    unlockAudio();
    phaseRef.current = "play";
    setPhase("play");
  }

  const actionsRef = useRef({
    begin: () => {},
    selectRider: (_id: string) => {},
    cycleGear: () => {},
    cycleAlpha: (_dir: number) => {},
  });

  useEffect(() => {
    const controller = getController();
    controller.attach();
    const offState = controller.subscribe((snap: ControllerSnapshot) => {
      setInputProfile(snap.profile);
      setPadConnected(snap.connected);
      setPadNotice(snap.notice);
    });
    // Poll while a menu is open only to refresh the notice timeout / hot-plug state;
    // boot.ts drives the per-frame poll once mounted (update() is idempotent per frame here).
    const noticeTimer = window.setInterval(() => {
      const snap = controller.snapshot();
      setPadNotice(snap.notice);
    }, 500);
    const offMenu = controller.onMenu((action, source) => {
      const ph = phaseRef.current;
      const a = actionsRef.current;
      if (ph === "play") {
        if (action === "pause" || (action === "back" && source === "keyboard")) {
          phaseRef.current = "pause";
          setPhase("pause");
        }
        return;
      }
      const setFocus = (n: number) => {
        menuFocusRef.current = n;
        setMenuFocus(n);
      };
      const focus = menuFocusRef.current;
      switch (action) {
        case "left":
        case "right": {
          const dir = action === "right" ? 1 : -1;
          if (focus >= 4) {
            setFocus(focus === 4 ? 5 : 4);
          } else {
            a.cycleAlpha(dir);
          }
          break;
        }
        case "up":
          if (focus >= 4) {
            const idx = ALPHA_CARDS.findIndex((c) => c.id === (loadoutStore.state?.riderId ?? "chrom").toLowerCase());
            setFocus(idx === -1 ? 0 : idx);
          }
          break;
        case "down":
          if (focus < 4) setFocus(4);
          break;
        case "gear":
          a.cycleGear();
          break;
        case "confirm":
          if (focus === 4) a.cycleGear();
          else a.begin();
          break;
        case "pause":
          a.begin();
          break;
        case "back":
          if (ph === "pause") a.begin();
          break;
      }
    });
    return () => {
      offState();
      offMenu();
      window.clearInterval(noticeTimer);
    };
  }, []);

  // When a menu opens, put the focus ring on the active rider card.
  useEffect(() => {
    if (phase === "play") return;
    const idx = ALPHA_CARDS.findIndex((c) => c.id === (loadoutStore.state?.riderId ?? "chrom").toLowerCase());
    const n = idx === -1 ? 0 : idx;
    menuFocusRef.current = n;
    setMenuFocus(n);
  }, [phase]);


  function selectRider(id: string) {
    loadoutStore.request({ riderId: id });
  }

  function cycleGear() {
    const riderId = loadout?.riderId ?? "chrom";
    const entry = findRider(riderId);
    if (!entry) return;
    const owned = entry.gear;
    const cur = loadout?.gearClass ?? owned[0];
    const next = owned[(owned.indexOf(cur) + 1) % owned.length];
    loadoutStore.request({ riderId: entry.id, gearClass: next });
  }

  function cycleAllRoster() {
    const cur = loadout?.riderId ?? "chrom";
    const nxt = nextRider(cur);
    loadoutStore.request({ riderId: nxt.id });
  }

  actionsRef.current = {
    begin,
    selectRider,
    cycleGear,
    cycleAlpha: (dir: number) => {
      const ring = ALPHA_CARDS.map((c) => c.id as string);
      const cur = (loadoutStore.state?.riderId ?? "chrom").toLowerCase();
      const i = ring.indexOf(cur);
      const next = i === -1 ? ring[dir > 0 ? 0 : ring.length - 1] : ring[(i + dir + ring.length) % ring.length];
      loadoutStore.request({ riderId: next });
      const idx = ring.indexOf(next);
      menuFocusRef.current = idx;
      setMenuFocus(idx);
    },
  };

  const activeRider = (loadout?.riderId ?? "chrom").toLowerCase();
  const activeEntry = findRider(activeRider) ?? findRider("chrom")!;
  const activePalette = RIDER_TRAIL_PALETTES[activeRider] ?? RIDER_TRAIL_PALETTES.chrom;
  const activeAlphaCard = ALPHA_CARDS.find((c) => c.id === activeRider) ?? null;
  const activePortraitSrc = activeAlphaCard?.portraitSmall ?? assetUrl(`/assets/ui/characters/${activeRider}_portrait_128.png`);

  const sourceBadge =
    loadout?.modelSource === "meshy"
      ? "MESHY GLB"
      : loadout?.character === "glb"
        ? "STUDIO GLB"
        : loadout?.character === "loading"
          ? "LOADING..."
          : "CEL RIG";
  const playing = phase === "play";
  const prompts = getButtonPrompts(inputProfile);

  const themeVars = {
    "--rider-primary": activePalette.primaryHex,
    "--rider-secondary": activePalette.sparkHex,
    "--rider-core": activePalette.coreHex,
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      style={themeVars}
      className="relative h-dvh w-full touch-none overflow-hidden bg-bg text-fg select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Top HUD Bar — JSRF / Bomb Rush Cyberfunk angled comic panels */}
      <div className="safe-top pointer-events-none absolute inset-x-0 top-0 z-10 px-3 sm:px-5">
        <div className="flex items-start justify-between gap-3 pr-14">
          {/* Top-Left: Active Rider Portrait + Score + Boost Meter */}
          <div className="flex items-start gap-2.5">
            <div
              className="relative size-14 shrink-0 -skew-x-6 overflow-hidden rounded-lg border-2 bg-ink sm:size-16"
              style={{
                borderColor: activePalette.primaryHex,
                boxShadow: `0 0 14px ${activePalette.primaryHex}66, 3px 3px 0 #0E0D18`,
              }}
            >
              {!brokenPortraits[activeRider] ? (
                <img
                  src={activePortraitSrc}
                  alt={activeEntry.name}
                  className="h-full w-full skew-x-6 scale-110 object-cover"
                  onError={() => setBrokenPortraits((prev) => ({ ...prev, [activeRider]: true }))}
                />
              ) : (
                <div
                  className="flex h-full w-full items-center justify-center font-display text-lg font-black text-ink"
                  style={{ backgroundColor: activePalette.primaryHex }}
                >
                  {activeEntry.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span
                className="absolute inset-x-0 bottom-0 bg-ink/85 px-1 py-0.5 text-center font-display text-[9px] font-bold tracking-wider uppercase"
                style={{ color: activePalette.coreHex }}
              >
                {activeEntry.name}
              </span>
            </div>

            <div className="cs-ink-panel -skew-x-6 rounded-xl px-3.5 py-2">
              <div className="skew-x-6">
                <div className="flex items-center gap-2">
                  <span
                    className="font-display text-[10px] font-bold tracking-[0.2em]"
                    style={{ color: activePalette.primaryHex }}
                  >
                    CYBERSKATE
                  </span>
                  <span className="rounded bg-ink px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-muted">
                    NIGHT MARKET
                  </span>
                  <span
                    ref={fpsRef}
                    data-testid="live-fps-badge"
                    className="rounded border border-border/70 bg-ink px-1.5 py-0.5 font-mono text-[10px] font-black tracking-wider text-emerald-400"
                  >
                    -- FPS
                  </span>
                </div>
                <div className="mt-0.5 flex items-baseline gap-2.5">
                  <p className="cs-ink-text font-display text-2xl leading-none font-black tracking-tight sm:text-3xl">
                    <span ref={scoreRef} />
                  </p>
                  <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">
                    BEST <span ref={bestRef} className="text-fg" />
                  </p>
                </div>
                {/* Segmented Boost Gauge */}
                <div className="mt-1.5 w-36 sm:w-44">
                  <div className="mb-0.5 flex items-center justify-between text-[9px] font-bold tracking-[0.18em] uppercase">
                    <span className="flex items-center gap-1" style={{ color: activePalette.sparkHex }}>
                      <Zap className="size-2.5" /> BOOST
                    </span>
                    <span className="text-muted">{prompts.boost}</span>
                  </div>
                  <div ref={balanceRef} className="cs-boost-track h-2.5 overflow-hidden rounded-sm">
                    <div
                      ref={balanceFillRef}
                      className="h-full w-full origin-left will-change-transform"
                      style={{
                        background: `linear-gradient(90deg, ${activePalette.primaryHex}, ${activePalette.sparkHex}, ${activePalette.coreHex})`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Top-Right: Multiplier + Speed + Mode/Gear + Graffiti/Heat */}
          <div className="flex flex-col items-end gap-1.5">
            <div className="cs-ink-panel -skew-x-6 rounded-xl px-3.5 py-2 text-right">
              <div className="skew-x-6">
                <div className="flex items-baseline justify-end gap-2">
                  <span
                    ref={multRef}
                    className="cs-ink-text font-display text-2xl leading-none font-black sm:text-3xl"
                    style={{ color: activePalette.sparkHex }}
                  />
                  <span className="font-display text-sm font-bold text-fg">
                    <span ref={speedRef} />
                    <span className="ml-0.5 text-[10px] tracking-widest text-muted">SPD</span>
                  </span>
                </div>
                <p
                  ref={stateRef}
                  className="mt-0.5 font-display text-[11px] font-bold tracking-wider uppercase"
                  style={{ color: activePalette.primaryHex }}
                />
              </div>
            </div>
            {/* Gameplay status pills (graffiti tags / heat / mission) */}
            <div className="flex flex-wrap justify-end gap-1 text-[10px] font-bold tracking-wider uppercase">
              <span
                ref={graffitiRef}
                className="cs-ink-panel -skew-x-6 rounded px-2 py-0.5 text-primary empty:hidden"
              />
              <span
                ref={heatRef}
                className="cs-ink-panel -skew-x-6 rounded px-2 py-0.5 text-hazard empty:hidden"
              />
              <span
                ref={missionRef}
                className="cs-ink-panel -skew-x-6 rounded px-2 py-0.5 text-boost empty:hidden"
              />
            </div>
          </div>
        </div>

        {/* Pause Button */}
        {playing ? (
          <button
            type="button"
            className="cs-ink-panel pointer-events-auto absolute top-0 right-3 flex size-11 items-center justify-center rounded-xl text-fg transition hover:scale-105 sm:right-5"
            style={{ borderColor: activePalette.primaryHex }}
            onClick={() => {
              phaseRef.current = "pause";
              setPhase("pause");
            }}
            aria-label="Pause"
          >
            <Pause className="size-5" />
          </button>
        ) : null}
      </div>

      {/* Center Trick / Combo Callout */}
      <p
        ref={trickRef}
        className="cs-ink-text pointer-events-none absolute top-28 left-1/2 z-10 w-[min(92vw,42rem)] -translate-x-1/2 -skew-x-6 text-center font-display text-xl font-black tracking-wider uppercase sm:text-2xl"
        style={{
          color: activePalette.coreHex,
        }}
      />

      {/* Bottom-Left: Live Alpha 4 Rider Portrait Switcher (1-4) + Gear Cycle */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex flex-wrap items-end gap-1.5 sm:bottom-4 sm:left-4">
        <div className="cs-ink-panel flex items-center gap-1.5 rounded-xl p-1.5">
          {ALPHA_CARDS.map((c) => {
            const active = activeRider === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => selectRider(c.id)}
                className={`group relative flex items-center gap-1.5 rounded-lg border-2 px-2 py-1 text-left transition ${
                  active ? "scale-[1.03] bg-bg/95 text-fg" : "border-border/60 bg-bg/60 text-muted hover:text-fg"
                }`}
                style={
                  active
                    ? {
                        borderColor: c.primary,
                        boxShadow: `0 0 12px ${c.primary}66, 2px 2px 0 #0E0D18`,
                      }
                    : undefined
                }
                title={`Switch to ${c.label} — ${c.nickname} (Key ${c.key})`}
              >
                <img
                  src={c.portraitSmall}
                  alt={c.label}
                  className="size-8 rounded border border-ink object-cover"
                />
                <div className="leading-tight">
                  <div className="flex items-center gap-1">
                    <span className="font-display text-[11px] font-bold tracking-wider">{c.label}</span>
                    <span
                      className="rounded px-1 text-[9px] font-black text-ink"
                      style={{ backgroundColor: active ? c.primary : "#64748b" }}
                    >
                      {inputProfile === "keyboard" ? c.key : "●"}
                    </span>
                  </div>
                  <div className="hidden text-[9px] font-semibold opacity-75 sm:block">{c.nickname}</div>
                </div>
              </button>
            );
          })}
          <button
            type="button"
            onClick={cycleAllRoster}
            className="rounded-lg border-2 border-border/70 bg-bg/70 px-2 py-2 font-display text-[10px] font-bold tracking-wider text-muted transition hover:border-primary hover:text-fg"
            title="Cycle all 12 riders (Key C)"
          >
            {inputProfile === "keyboard" ? "12·C" : "12"}
          </button>
        </div>

        <div className="cs-ink-panel flex items-center gap-1.5 rounded-xl px-2.5 py-2">
          <button
            type="button"
            onClick={cycleGear}
            data-menu-focus={phase !== "play" && menuFocus === 4 ? "true" : undefined}
            className={`${phase !== "play" && menuFocus === 4 ? "ring-4 ring-white/90 " : ""}flex items-center gap-1.5 rounded-md border border-border/70 bg-bg/80 px-2.5 py-1 font-display text-[11px] font-bold tracking-wider text-fg transition hover:border-primary`}
            title="Cycle Gear (Key R)"
          >
            <Sparkles className="size-3.5" style={{ color: activePalette.primaryHex }} />
            <span>{loadout?.gearClass ? GEAR[loadout.gearClass].label : "Gear"}</span>
            <span className="rounded bg-surface px-1 text-[9px] text-muted">{prompts.gear}</span>
          </button>
          <span
            className="rounded bg-ink px-1.5 py-1 font-mono text-[9px] font-bold tracking-wider"
            style={{ color: activePalette.sparkHex }}
          >
            {sourceBadge}
          </span>
        </div>
      </div>

      {/* Start / Pause Overlay with Alpha 4 Stylized Character Select Cards */}
      {phase !== "play" ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-ink/75 px-3 py-4">
          <div
            className="cs-ink-panel w-full max-w-3xl rounded-2xl p-5 sm:p-6"
            style={{
              borderColor: activePalette.primaryHex,
              boxShadow: `0 0 36px ${activePalette.primaryHex}33, 8px 8px 0 #0E0D18`,
            }}
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p
                  className="font-display text-xs font-bold tracking-[0.25em] uppercase"
                  style={{ color: activePalette.sparkHex }}
                >
                  CYBERSKATE ALPHA · NIGHT MARKET LOT
                </p>
                <h1 className="cs-ink-text mt-1 font-display text-3xl leading-none font-black tracking-tight uppercase sm:text-4xl">
                  {phase === "pause" ? "SESSION PAUSED" : "CHOOSE YOUR RIDER"}
                </h1>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold tracking-wider uppercase">
                <span className="rounded-md border border-border bg-bg/80 px-2.5 py-1 text-muted">
                  BEST <span className="text-fg">{best}</span>
                </span>
                <span
                  className="rounded-md border bg-bg/80 px-2.5 py-1"
                  style={{ borderColor: activePalette.primaryHex, color: activePalette.coreHex }}
                >
                  {sourceBadge}
                </span>
              </div>
            </div>

            {/* 4 Alpha Character Select Portrait Cards */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              {ALPHA_CARDS.map((card) => {
                const selected = activeRider === card.id;
                const entry = findRider(card.id);
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => selectRider(card.id)}
                    data-menu-focus={menuFocus === ALPHA_CARDS.indexOf(card) ? "true" : undefined}
                aria-selected={selected}
                className={`group relative flex flex-col overflow-hidden rounded-xl border-2 bg-bg/90 text-left transition duration-150 ${menuFocus === ALPHA_CARDS.indexOf(card) ? "ring-4 ring-white/90 ring-offset-2 ring-offset-ink " : ""}${
                      selected ? "cs-card-active -translate-y-0.5" : "border-border/80 hover:-translate-y-0.5 hover:border-fg/60"
                    }`}
                    style={
                      selected
                        ? {
                            borderColor: card.primary,
                            boxShadow: `0 0 22px ${card.primary}66, 4px 4px 0 #0E0D18`,
                          }
                        : { boxShadow: "3px 3px 0 #0E0D18" }
                    }
                  >
                    <div className="relative aspect-square w-full overflow-hidden bg-ink">
                      <img
                        src={card.portrait}
                        alt={card.label}
                        className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                      />
                      <span
                        className="absolute top-1.5 right-1.5 rounded border border-ink px-1.5 py-0.5 font-display text-[10px] font-black text-ink"
                        style={{ backgroundColor: card.primary }}
                      >
                        {card.key}
                      </span>
                      {selected ? (
                        <span
                          className="absolute bottom-1.5 left-1.5 -skew-x-6 rounded border border-ink px-2 py-0.5 font-display text-[10px] font-black tracking-wider text-ink uppercase"
                          style={{ backgroundColor: card.secondary }}
                        >
                          ACTIVE
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-2.5">
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display text-sm font-black tracking-wider text-fg">
                            {card.label}
                          </span>
                          <span
                            className="inline-block size-2.5 rounded-full border border-ink"
                            style={{
                              backgroundColor: card.primary,
                              boxShadow: `0 0 8px ${card.primary}`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] font-bold" style={{ color: card.secondary }}>
                          {card.nickname}
                        </p>
                      </div>
                      <p className="mt-1.5 border-t border-border/50 pt-1 text-[10px] font-semibold text-muted">
                        {entry ? entry.gear.slice(0, 2).map((g) => GEAR[g].label).join(" · ") : card.styleTag}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Controls bar + Primary CTA */}
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-muted" data-input-profile={inputProfile}>
                <span className="font-bold text-fg">{prompts.menuNav}</span> choose ·{" "}
                <span className="font-bold text-fg">{prompts.riderSwap}</span> rider ·{" "}
                <span className="font-bold text-fg">{prompts.gear}</span> gear ·{" "}
                <span className="font-bold text-fg">{prompts.confirm}</span>{" "}
                {phase === "pause" ? "resume" : "ride"}
                {phase === "pause" ? (
                  <>
                    {" "}· <span className="font-bold text-fg">{prompts.back}</span> resume
                  </>
                ) : null}
                <span className="mx-1.5 text-border">|</span>
                <span className="font-bold text-fg">{prompts.move}</span> carve ·{" "}
                <span className="font-bold text-fg">{prompts.jump}</span> jump ·{" "}
                <span className="font-bold text-fg">{prompts.trick}</span> flip ·{" "}
                <span className="font-bold text-fg">{prompts.grind}</span> grind/manual ·{" "}
                <span className="font-bold text-fg">{prompts.spray}</span> spray ·{" "}
                <span className="font-bold text-fg">{prompts.boost}</span> boost ·{" "}
                <span className="font-bold text-fg">{prompts.camera}</span> camera ·{" "}
                <span className="font-bold text-fg">{prompts.pause}</span> pause
                <span className="ml-1.5 text-[10px] tracking-wider uppercase opacity-70">
                  ({prompts.device}
                  {padConnected && inputProfile === "keyboard" ? " · controller connected" : ""})
                </span>
              </p>
              <button
                type="button"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primaryHex}, ${activePalette.sparkHex})`,
                  boxShadow: `0 0 20px ${activePalette.primaryHex}66, 4px 4px 0 #0E0D18`,
                }}
                onClick={begin}
                data-menu-focus={menuFocus === 5 ? "true" : undefined}
                className={`flex h-12 shrink-0 -skew-x-6 items-center justify-center gap-2 rounded-xl border-2 border-ink px-7 font-display text-base font-black tracking-wider text-ink uppercase transition hover:brightness-110 ${menuFocus === 5 ? "ring-4 ring-white outline-offset-2" : ""}`}
              >
                <span className="flex skew-x-6 items-center gap-2">
                  <Play className="size-4 fill-current" />
                  {phase === "pause" ? "Resume Ride" : `Ride as ${activeEntry.name}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Controller hot-plug notification */}
      {padNotice ? (
        <div
          role="status"
          className="cs-ink-panel pointer-events-none absolute top-20 left-1/2 z-40 -translate-x-1/2 -skew-x-6 rounded-lg px-4 py-1.5 font-display text-[11px] font-black tracking-wider uppercase"
          style={{ borderColor: activePalette.primaryHex, color: activePalette.coreHex }}
        >
          <span className="inline-block skew-x-6">{padNotice}</span>
        </div>
      ) : null}

      {/* Gameplay control prompts — auto-switch with the active input device */}
      {playing && inputProfile !== "keyboard" ? (
        <div
          data-input-profile={inputProfile}
          className="cs-ink-panel pointer-events-none absolute right-3 bottom-3 z-20 hidden -skew-x-6 rounded-xl px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase sm:right-5 sm:bottom-4 md:block"
        >
          <span className="flex skew-x-6 flex-wrap justify-end gap-x-2 gap-y-0.5 text-muted">
            <span><b className="text-fg">{prompts.jump}</b> jump</span>
            <span><b className="text-fg">{prompts.trick}</b> flip</span>
            <span><b className="text-fg">{prompts.grind}</b> grind</span>
            <span><b className="text-fg">{prompts.spray}</b> spray</span>
            <span><b className="text-fg">{prompts.boost}</b> boost</span>
            <span><b className="text-fg">{prompts.riderSwap}</b> rider</span>
            <span><b className="text-fg">{prompts.gear}</b> gear</span>
            <span><b className="text-fg">{prompts.camera}</b> camera</span>
            <span><b className="text-fg">{prompts.pause}</b> pause</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * WebDemo audio = Audio Director's engine (assets/audio/CyberSkateAudio.js, docs/AUDIO_SPEC.md §5).
 * Hybrid mode: samples from /assets/audio/ (audio-manifest.json, OGG preferred) with per-cue
 * procedural synth fallback, so the demo always has sound. Exports keep the original
 * audio.ts API (unlockAudio / tone / playFx / updateAudioFromSim) plus the engine for zone/music/police hooks.
 *
 * Alpha sprint (Audio Director): every one-shot — sim.fx (boot playFx), sim state edges (engine
 * updateFromSim), sim.events (GameplayEvents) and Pod 4 motion events (rider.onMotionEvents ->
 * frame.events, ANIMATION_SPEC.md §8) — passes through one dedupe gate installed on engine.play,
 * so an action reported by several sources plays once.
 */
import CyberSkateAudio from "@studio-audio/CyberSkateAudio.js";
import type { Sim } from "./sim";
import { assetUrl } from "./assets";

type AnyEngine = ReturnType<typeof CyberSkateAudio.create> & Record<string, any>;
type PlayOpts = { volume?: number; rate?: number; pan?: number; force?: boolean };

/** Alpha mix: music sits behind gameplay SFX, ambient is a bed, SFX lead. */
export const ALPHA_MIX = { master: 0.9, sfx: 0.8, music: 0.38, ambient: 0.21 } as const;
export const AUDIO_BASE_URL = assetUrl("/assets/audio/");

export const audio = CyberSkateAudio.create({ mode: "hybrid", baseUrl: AUDIO_BASE_URL }) as AnyEngine;
if (typeof window !== "undefined") audio.autoUnlock();

/* ------------------------------------------------------------------ state */
// Audio clock (falls back to wall clock before the context exists) so hitches/slow frames keep windows honest.
const now = () =>
  audio.ctx ? audio.ctx.currentTime * 1000 : typeof performance !== "undefined" ? performance.now() : Date.now();

const stats = {
  manifestLoaded: false,
  manifestAssets: 0,
  samplesLoaded: 0,
  limiter: false,
  played: {} as Record<string, number>,
  deduped: 0,
  handled: {} as Record<string, number>,
  unknownEvents: {} as Record<string, number>,
};
const lastFam = new Map<string, number>();
const lastFamId = new Map<string, string>();
let duckUntil = 0;
let duckLevel = 1;
let pausedApplied = false;
let spraying = false;
let spraySeenAt = 0;

const ctxRunning = () => !!audio.ctx && audio.ctx.state === "running";

/* ------------------------------------------------------ dedupe + ducking */
/** Cues that describe the same action share a family and suppress each other across sources. */
const FAMILY: Record<string, string> = {
  jump: "jump",
  land: "land",
  land_heavy: "land",
  bail: "bail",
  rail_land: "rail_land",
  trick_complete: "trick_complete",
  combo_up: "combo_up",
  combo_bank: "combo_bank",
  combo_break: "combo_break",
  graffiti_spray: "spray",
  graffiti_tag_complete: "spray_done",
  boost: "boost",
  vehicle_boost_rev: "boost",
  trick_flip: "trick",
  air_whoosh: "air_whoosh",
  mission_start: "mission_start",
  unlock: "unlock",
};
const FAMILY_WINDOW_MS: Record<string, number> = {
  jump: 220,
  land: 220,
  bail: 500,
  rail_land: 260,
  trick_complete: 160,
  combo_up: 120,
  combo_bank: 400,
  combo_break: 400,
  spray: 600,
  spray_done: 500,
  boost: 350,
  trick: 150,
  air_whoosh: 450,
  mission_start: 1500,
  unlock: 1500,
};
const DUCK: Record<string, [number, number]> = {
  // cue: [music multiplier, hold ms]
  bail: [0.45, 1100],
  graffiti_spray: [0.7, 900],
  police_alert: [0.55, 1400],
  police_caught: [0.45, 1600],
  trick_complete: [0.85, 250],
  combo_bank: [0.7, 900],
  territory_captured: [0.6, 1500],
  mission_complete: [0.6, 1800],
  mission_start: [0.7, 1200],
};

const rawPlay: (id: string, opts?: PlayOpts) => unknown = audio.play.bind(audio);

function gate(id: string): boolean {
  const fam = FAMILY[id];
  if (!fam) return true;
  const t = now();
  const prev = lastFam.get(fam);
  // Heavy landing upgrade: sim.fx only says "land"; if the motion clip reports land_impact_heavy
  // right after, let the heavy variant through once (it replaces the tail of the light land).
  if (id === "land_heavy" && prev !== undefined && lastFamId.get(fam) === "land" && t - prev < 260) {
    lastFamId.set(fam, id);
    return true;
  }
  if (id === "land" && prev !== undefined && lastFamId.get(fam) === "land_heavy" && t - prev < FAMILY_WINDOW_MS.land) {
    stats.deduped++;
    return false;
  }
  if (prev !== undefined && t - prev < FAMILY_WINDOW_MS[fam]) {
    stats.deduped++;
    return false;
  }
  lastFam.set(fam, t);
  lastFamId.set(fam, id);
  return true;
}

/** Single choke point: engine internals call this.play, so every source is deduped here. */
audio.play = (id: string, opts: PlayOpts = {}) => {
  if (!gate(id)) return null;
  const r = rawPlay(id, opts);
  stats.played[id] = (stats.played[id] ?? 0) + 1;
  if (DUCK[id]) duckMusic(DUCK[id][0], DUCK[id][1]);
  return r;
};

function duckMusic(level: number, holdMs: number) {
  const t = now();
  if (t < duckUntil) duckLevel = Math.min(duckLevel, level);
  else duckLevel = level;
  duckUntil = Math.max(duckUntil, t + holdMs);
  applyMusicGain(0.06);
}
function musicTarget() {
  const base = audio.busLevels?.music ?? ALPHA_MIX.music;
  let duck = 1;
  if (now() < duckUntil) duck = duckLevel;
  else duckLevel = 1;
  return base * duck * (pausedApplied ? 0.35 : 1);
}
function applyMusicGain(tc = 0.25) {
  if (!ctxRunning() || !audio.buses?.music) return;
  audio.buses.music.gain.setTargetAtTime(musicTarget(), audio.ctx.currentTime, tc);
}

/* ------------------------------------------------------- master limiter */
/** master -> engine glue compressor -> [limiter] -> destination. Keeps stacked cues from clipping. */
function installLimiter() {
  const ctx: AudioContext | null = audio.ctx;
  if (!ctx || stats.limiter || !audio.buses?.master) return;
  try {
    const master: GainNode = audio.buses.master;
    // The glue compressor is master's only output; reroute it through a limiter.
    // AudioNode has no output list, so find it by temporarily probing: we instead rebuild the tail.
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -1.5;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.001;
    lim.release.value = 0.08;
    const glue = (audio as any).__glue as DynamicsCompressorNode | undefined;
    if (glue) {
      glue.disconnect();
      glue.connect(lim);
    } else {
      // Can't see the glue node: add the limiter in front by re-routing master through it, then to a
      // gentle glue stage of our own.
      const glue2 = ctx.createDynamicsCompressor();
      glue2.threshold.value = -10;
      glue2.knee.value = 8;
      glue2.ratio.value = 4;
      glue2.attack.value = 0.003;
      glue2.release.value = 0.2;
      master.disconnect();
      master.connect(glue2);
      glue2.connect(lim);
    }
    lim.connect(ctx.destination);
    stats.limiter = true;
  } catch {
    /* keep engine default chain */
  }
}

function applyMix() {
  if (!ctxRunning()) return;
  (Object.keys(ALPHA_MIX) as (keyof typeof ALPHA_MIX)[]).forEach((b) => audio.setBusVolume(b, ALPHA_MIX[b]));
  applyMusicGain(0.05);
}

function afterUnlock() {
  installLimiter();
  applyMix();
}

/* ------------------------------------------------ legacy API (unchanged) */
let started = false;
export function unlockAudio() {
  void audio.unlock().then(() => {
    afterUnlock();
    if (started) return;
    started = true;
    audio.setZone("nightmarket");
    audio.setMusic("downtown");
    applyMusicGain(0.05);
  });
}

export function tone(freq: number, dur: number, type: OscillatorType, gain = 0.05) {
  audio.tone(freq, dur, type, gain);
}

/** boot.ts calls this for sim.fx (jump / land / bail). Deduped against frame.events + sim.events. */
export function playFx(kind: string) {
  audio.playFx(kind);
}

/** Legacy per-step hook (kept for compatibility). */
export function updateAudioFromSim(sim: Sim) {
  updateWebDemoAudio(sim, 1 / 60);
}

/* ------------------------------------------------------ init / preload */
export type InitAudioOptions = { baseUrl?: string; zone?: string; music?: string };
let initPromise: Promise<boolean> | null = null;
/** Preload audio-manifest.json + samples from /assets/audio/. Never throws: procedural synth is the fallback. */
export function initWebDemoAudio(options: InitAudioOptions = {}): Promise<boolean> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      await audio.unlock();
    } catch {
      /* autoplay gated */
    }
    afterUnlock();
    try {
      const man = await audio.loadManifest((options.baseUrl ?? AUDIO_BASE_URL) + "audio-manifest.json");
      stats.manifestLoaded = true;
      stats.manifestAssets = man?.assets?.length ?? 0;
      stats.samplesLoaded = Object.keys(audio.buffers ?? {}).length;
    } catch {
      stats.manifestLoaded = false; // procedural fallback
    }
    if (!started) {
      started = true;
      audio.setZone(options.zone ?? "nightmarket");
      audio.setMusic(options.music ?? "downtown");
    }
    applyMusicGain(0.05);
    return stats.manifestLoaded;
  })();
  return initPromise;
}

/* --------------------------------------------------- frame.events map */
export type FrameEvent = string | { type: string; id?: string; value?: number };

let lastSparkAt = 0;
function spark(volume = 0.7, rate = 1) {
  const t = now();
  if (t - lastSparkAt < 170) return;
  lastSparkAt = t;
  audio.play("rail_spark", { volume, rate });
}

function count(name: string) {
  stats.handled[name] = (stats.handled[name] ?? 0) + 1;
}

/** Pod 4 motion events (ANIMATION_SPEC §8) + generic gameplay cue names. */
function dispatchMotion(name: string): boolean {
  count(name);
  if (name.startsWith("enter:")) return true; // clip-change marker, silent
  switch (name) {
    case "pop":
    case "jump":
    case "hop_pop":
      audio.play("jump");
      return true;
    case "pop_anticipation":
    case "pop_apex":
    case "hop_preload":
    case "hop_tuck":
    case "air_drift":
    case "grab_release":
    case "signature_pose":
    case "celebrate_peak":
    case "land_compress_max":
    case "land_recover":
    case "bike_land_recover":
    case "slide_stop":
    case "board_grab":
    case "getup_ready":
    case "push_foot_lift":
    case "footstep_L":
    case "footstep_R":
    case "pedal_down_L":
    case "pedal_down_R":
    case "wheelie_balance":
      return true; // recognised, intentionally silent (continuous loops carry these)
    case "trick":
    case "trick_flick":
      audio.play("trick_flip");
      return true;
    case "catch":
      audio.play("trick_flip", { volume: 0.4, rate: 0.8 });
      return true;
    case "grab_start":
      audio.play("trick_flip", { volume: 0.5, rate: 0.7 });
      return true;
    case "trick_complete":
      audio.play("trick_complete");
      return true;
    case "rail_lock":
    case "grind_start":
      audio.play("rail_land");
      return true;
    case "grind_spark":
    case "grind_loop_scrape":
      spark(0.6);
      return true;
    case "slide_scrape":
      spark(0.45, 0.8);
      return true;
    case "grind_end":
      return true; // grind loop stop is driven by the sim mode edge
    case "wall_ride":
    case "wall_drive_pump":
      spark(0.4, 0.7);
      return true;
    case "landing":
    case "land":
    case "land_impact":
    case "bike_land_impact":
      audio.play("land");
      return true;
    case "land_impact_heavy":
    case "land_heavy":
      audio.play("land_heavy");
      return true;
    case "suspension_bottom_out":
      audio.play("land", { volume: 0.45, rate: 0.7 });
      return true;
    case "bail":
    case "bail_impact":
      audio.play("bail");
      return true;
    case "board_detach":
      audio.play("rail_land", { volume: 0.35, rate: 1.3, force: true });
      return true;
    case "body_ground_hit":
      audio.play("land", { volume: 0.55, rate: 0.6, force: true });
      return true;
    case "boost":
      audio.playBoost();
      return true;
    case "graffiti_spray":
    case "spray":
    case "spray_hiss_start":
      audio.play("graffiti_spray");
      audio.startSpray(0.12);
      spraying = true;
      spraySeenAt = now();
      return true;
    case "spray_shake":
      audio.play("spray_can_shake");
      return true;
    case "spray_complete":
      audio.stopSpray(true);
      spraying = false;
      return true;
    case "combo_up":
      audio.play("combo_up");
      return true;
    case "combo_break":
      audio.play("combo_break");
      return true;
    case "combo_bank":
      audio.play("combo_bank");
      return true;
    case "police_alert":
      audio.play("police_alert");
      return true;
    case "push_foot_plant":
    case "blade_push_L":
    case "blade_push_R":
      audio.play("push", { volume: 0.55 });
      return true;
    case "brake_skid":
      spark(0.6, 0.6);
      return true;
    case "interact_contact":
      audio.play("ui_click");
      return true;
    case "gear_switch":
      audio.play("gear_switch");
      return true;
    default:
      return false;
  }
}

/** sim.events entries ({type,id,value}, GameplayEvents.h names). Loops stay owned by sim state edges. */
const GP_SILENT = new Set([
  "COMBO_START",
  "MANUAL_START",
  "MANUAL_END",
  "SPRAY_PROGRESS",
  "TERRITORY_CHANGED",
  "GRIND_END",
  "WALLRIDE_END",
  "OBJECTIVE_PROGRESS",
  "PED_PANIC",
  "PED_CHEER",
  "SQUAD_SPAWN",
  "SQUAD_DESPAWN",
  "FACTION_OBSERVE",
  "FACTION_PROGRESS",
]);
function dispatchGameplay(e: { type: string; id?: string; value?: number }): boolean {
  const t = e.type;
  count(t);
  switch (t) {
    case "AIR_START":
      audio.play("jump");
      if ((e.value ?? 0) >= 0.8 || e.id === "big") audio.play("air_whoosh");
      return true;
    case "LAND":
      audio.play((e.value ?? 0) >= 2.5 || e.id === "heavy" ? "land_heavy" : "land");
      return true;
    case "BAIL":
      audio.play("bail");
      return true;
    case "TRICK":
      audio.play("trick_complete");
      return true;
    case "COMBO_EXTEND":
      audio.play("combo_up", { rate: Math.pow(2, Math.min(e.value || 1, 10) / 12), force: true });
      return true;
    case "COMBO_BANKED":
      audio.play("combo_bank");
      return true;
    case "COMBO_LOST":
      audio.play("combo_break");
      return true;
    case "GRIND_START":
      audio.play("rail_land");
      return true;
    case "WALLRIDE_START":
      audio.play("rail_land", { rate: 0.6, volume: 0.45 });
      return true;
    case "SPRAY_START":
      audio.play("spray_can_shake");
      audio.play("graffiti_spray");
      audio.startSpray(0.3);
      spraying = true;
      spraySeenAt = now();
      return true;
    case "SPRAY_COMPLETE":
      audio.stopSpray(false);
      spraying = false;
      audio.play("graffiti_tag_complete");
      return true;
    case "DECAL_PLACE":
      audio.play("graffiti_tag_complete");
      return true;
    case "SPRAY_CANCEL":
      audio.stopSpray(false);
      spraying = false;
      return true;
    case "HEAT_UP":
    case "CHASE_START": {
      const before = audio.heat;
      audio.handleEvent(t, e.id, e.value);
      if (audio.heat > before && audio.heat >= 2) duckMusic(0.55, 1400);
      return true;
    }
    case "FACTION_ENCOUNTER":
    case "FACTION_CHALLENGE":
      audio.play("mission_start");
      return true;
    default:
      if (GP_SILENT.has(t)) return true;
      
      audio.handleEvent(t, e.id, e.value);
      return true;
  }
}

function dispatchOne(ev: FrameEvent): boolean {
  if (typeof ev === "string") {
    if (/^[A-Z][A-Z_0-9]+$/.test(ev)) return dispatchGameplay({ type: ev });
    return dispatchMotion(ev);
  }
  if (ev && typeof ev === "object" && typeof ev.type === "string") return dispatchGameplay(ev);
  return false;
}

/** Dispatch a batch of frame.events (strings) and/or gameplay events ({type,id,value}). Returns # recognised. */
export function subscribeToFrameEvents(events: readonly FrameEvent[] | null | undefined): number {
  if (!events || !events.length) return 0;
  let ok = 0;
  for (const ev of events) {
    if (dispatchOne(ev)) ok++;
    else {
      const k = typeof ev === "string" ? ev : String((ev as { type?: unknown })?.type);
      stats.unknownEvents[k] = (stats.unknownEvents[k] ?? 0) + 1;
    }
  }
  return ok;
}
/** Alias matching the Pod 4 naming. */
export const handleAnimEvents = subscribeToFrameEvents;

/** Matches rider.onMotionEvents: poseRider calls it with frame.events whenever non-empty. */
export function onMotionEvents(events: string[], _frame?: unknown) {
  subscribeToFrameEvents(events);
}

/** Attach the motion-event hook to the rider rig (idempotent; keeps any other pod's hook chained). */
export function attachMotionAudio(rider: { onMotionEvents: ((events: string[], frame: any) => void) | null }) {
  const prev = rider.onMotionEvents;
  if (prev === onMotionEvents || (prev as any)?.__audioChained) return;
  if (!prev) {
    rider.onMotionEvents = onMotionEvents;
    return;
  }
  const chained = (events: string[], frame: any) => {
    prev(events, frame);
    onMotionEvents(events, frame);
  };
  (chained as any).__audioChained = true;
  rider.onMotionEvents = chained;
}

/* -------------------------------------------------------- per-frame */
let lastEventsRef: unknown = null;
let prevPhase: string | null = null;

/**
 * Call once per fixed sim step. Drives continuous loops (roll / grind / wall-ride / police siren /
 * district music + ambient) through the engine's sim state edges, dispatches sim.fx + sim.events,
 * and optionally a frame.events batch. All one-shots are deduplicated.
 */
export function updateWebDemoAudio(
  sim: Sim,
  _dt = 1 / 60,
  frameEvents?: readonly FrameEvent[] | null,
  phase?: string,
) {
  if (phase != null) setPhaseAudio(phase);
  if (!ctxRunning()) return;
  if (!stats.limiter) afterUnlock();
  const s = sim as Sim & { events?: { type: string; id?: string; value?: number }[]; fx?: string };
  // sim.fx jump/land/bail: boot.ts also calls playFx(sim.fx) for these; the dedupe gate collapses the pair.
  audio.updateFromSim(sim, { handleFx: false });
  if (s.fx === "boost") audio.playBoost();
  if (s.events && s.events !== lastEventsRef && s.events.length) {
    lastEventsRef = s.events;
    subscribeToFrameEvents(s.events);
  }
  if (frameEvents && frameEvents.length) subscribeToFrameEvents(frameEvents);
  if (spraying && now() - spraySeenAt > 4000) {
    audio.stopSpray(false);
    spraying = false;
  }
  applyMusicGain(0.25);
}

/** Pause menu: pause_open/close + music duck; resume on play. */
export function setPhaseAudio(phase: string) {
  if (phase === prevPhase) return;
  const wasPaused = prevPhase === "pause";
  prevPhase = phase;
  if (!ctxRunning()) return;
  if (phase === "pause") {
    pausedApplied = true;
    rawPlay("pause_open");
    audio.pauseRoll?.();
    audio.stopGrind();
    audio.stopWallRide();
  } else if (wasPaused && phase === "play") {
    pausedApplied = false;
    rawPlay("pause_close");
  }
  applyMusicGain(0.1);
}

/* -------------------------------------------------------- HUD controls */
export function setAudioVolume(bus: string, v: number) {
  audio.setBusVolume(bus, Math.max(0, Math.min(1, v)));
  if (bus === "music") applyMusicGain(0.03);
}
export function setAudioMuted(muted: boolean) {
  audio.setMuted(muted);
}
export function getAudioState() {
  return {
    ready: ctxRunning(),
    muted: !!audio.muted,
    buses: { ...(audio.busLevels ?? {}) },
    zone: audio.zone ?? null,
    music: audio.music?.state ?? null,
    heat: audio.heat ?? 0,
    manifestLoaded: stats.manifestLoaded,
    manifestAssets: stats.manifestAssets,
    samplesLoaded: stats.samplesLoaded,
    limiter: stats.limiter,
    played: { ...stats.played },
    deduped: stats.deduped,
    handled: { ...stats.handled },
    unknownEvents: { ...stats.unknownEvents },
    activeLoops: Object.keys(audio.loops ?? {}),
  };
}

if (typeof window !== "undefined") {
  (window as any).__cyberSkateAudio = { getAudioState, setAudioVolume, setAudioMuted, subscribeToFrameEvents, audio };
}

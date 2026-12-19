import type { MotionFrame } from "@studio-rig/motion-fluidity.ts";
import { Ev, type GameplayEvent } from "./gameplay/events.ts";
import type { VfxKind, VfxSink } from "./vfx.ts";

export interface AudioSink {
  play(id: string, opts?: { volume?: number; rate?: number; pan?: number; force?: boolean }): void;
  playFx(kind: string): void;
  handleEvent(type: string, id?: string, value?: number): void;
}

export type EventRouterCallbacks = {
  onShake?: (amount: number) => void;
  getPosition: () => { x: number; y: number; z: number };
  getColor?: () => string | number | undefined;
};

export type DispatchedCue = {
  source: "motion" | "gameplay" | "simfx";
  event: string;
  audio?: string;
  vfx?: VfxKind;
};

/**
 * Unified, deduplicated event bridge connecting Pod 4 `frame.events`, gameplay `sim.events`,
 * and `sim.fx` to WebDemo's Audio engine and Neon VFX rig.
 * - Safe when AudioContext is suspended or in headless Node tests (errors caught, never throws).
 * - Deduplicates overlapping categories (jump, land, bail, grind, trick, spray) within a single frame.
 */
export function createEventRouter(audio: AudioSink, vfx: VfxSink, cb: EventRouterCallbacks) {
  const firedThisFrame = new Set<string>();
  const log: DispatchedCue[] = [];

  function safeAudio(fn: () => void) {
    try {
      fn();
    } catch {
      /* AudioContext may be suspended or unavailable in headless environments */
    }
  }

  function record(cue: DispatchedCue) {
    log.push(cue);
    if (log.length > 64) log.shift();
  }

  function once(category: string): boolean {
    if (firedThisFrame.has(category)) return false;
    firedThisFrame.add(category);
    return true;
  }

  function beginFrame() {
    firedThisFrame.clear();
  }

  /** Route Pod 4 MotionFluidityController `frame.events` to audio & VFX. */
  function handleMotionEvents(events: string[], frame: MotionFrame) {
    const pos = cb.getPosition();
    const color = cb.getColor?.();
    for (const ev of events) {
      if (ev === "pop" || ev === "hop_pop" || ev === "enter:jump") {
        if (once("jump")) {
          safeAudio(() => audio.playFx("jump"));
          vfx.trigger("jump", pos.x, pos.y + 0.1, pos.z, 1, color);
          record({ source: "motion", event: ev, audio: "jump", vfx: "jump" });
        }
      } else if (ev === "land_impact" || ev === "land_impact_heavy" || ev === "bike_land_impact") {
        if (once("land")) {
          const heavy = ev === "land_impact_heavy" || frame.impact >= 0.7;
          const intensity = Math.max(0.5, Math.min(2, 0.6 + frame.impact * 1.1));
          const cue = heavy ? "land_heavy" : "land";
          safeAudio(() => audio.play(cue, { volume: Math.min(1, 0.65 + frame.impact * 0.35) }));
          vfx.trigger("land", pos.x, pos.y + 0.05, pos.z, intensity, color);
          cb.onShake?.(heavy ? 0.09 : 0.045);
          record({ source: "motion", event: ev, audio: cue, vfx: "land" });
        }
      } else if (ev === "rail_lock" || ev.startsWith("enter:grind")) {
        if (once("grind")) {
          safeAudio(() => audio.play("rail_land", { volume: 0.85 }));
          vfx.trigger("grind", pos.x, pos.y + 0.06, pos.z, 1.1);
          record({ source: "motion", event: ev, audio: "rail_land", vfx: "grind" });
        }
      } else if (ev === "grind_loop_scrape" || ev === "slide_scrape" || ev === "wall_drive_pump") {
        if (once("spark")) {
          safeAudio(() => audio.play("rail_spark", { volume: 0.45 }));
          vfx.trigger("spark", pos.x, pos.y + 0.06, pos.z, 0.7);
          record({ source: "motion", event: ev, audio: "rail_spark", vfx: "spark" });
        }
      } else if (ev.startsWith("enter:trick")) {
        if (once("trick")) {
          safeAudio(() => audio.playFx("trick"));
          vfx.trigger("trick", pos.x, pos.y + 0.45, pos.z, 1.1, color);
          record({ source: "motion", event: ev, audio: "trick", vfx: "trick" });
        }
      } else if (ev === "spray_hiss_start" || ev === "enter:spray") {
        if (once("spray")) {
          safeAudio(() => audio.playFx("spray"));
          vfx.trigger("spray", pos.x, pos.y + 1.1, pos.z, 1, color);
          record({ source: "motion", event: ev, audio: "spray", vfx: "spray" });
        }
      } else if (ev === "spray_shake") {
        safeAudio(() => audio.play("spray_can_shake", { volume: 0.7 }));
        vfx.trigger("spray", pos.x, pos.y + 1.1, pos.z, 0.6, color);
        record({ source: "motion", event: ev, audio: "spray_can_shake", vfx: "spray" });
      } else if (ev === "bail_impact" || ev === "enter:crash") {
        if (once("bail")) {
          safeAudio(() => audio.playFx("bail"));
          vfx.trigger("bail", pos.x, pos.y + 0.4, pos.z, 1.3);
          cb.onShake?.(0.12);
          record({ source: "motion", event: ev, audio: "bail", vfx: "bail" });
        }
      } else if (ev === "push_foot_plant" || ev === "blade_push_L" || ev === "blade_push_R") {
        safeAudio(() => audio.play("push", { volume: 0.45 }));
        record({ source: "motion", event: ev, audio: "push" });
      } else {
        // Non-SFX animation markers (enter:coast, land_recover, footstep_L, etc.) — no-op cleanly
        record({ source: "motion", event: ev });
      }
    }
  }

  /** Route GameplaySession `sim.events` to audio & VFX. */
  function handleGameplayEvents(events: GameplayEvent[]) {
    const pos = cb.getPosition();
    const color = cb.getColor?.();
    for (const ev of events) {
      let handledAudio = false;
      let vfxKind: VfxKind | undefined;
      switch (ev.type) {
        case Ev.Trick:
          if (once("trick")) {
            safeAudio(() => audio.handleEvent(ev.type, ev.id, ev.value));
            handledAudio = true;
            vfxKind = "trick";
            vfx.trigger("trick", pos.x, pos.y + 0.45, pos.z, 1, color);
          }
          break;
        case Ev.GrindStart:
          if (once("grind")) {
            safeAudio(() => audio.handleEvent(ev.type, ev.id, ev.value));
            handledAudio = true;
            vfxKind = "grind";
            vfx.trigger("grind", pos.x, pos.y + 0.06, pos.z, 1);
          }
          break;
        case Ev.AirStart:
          if (once("jump")) {
            safeAudio(() => audio.handleEvent(ev.type, ev.id, ev.value));
            handledAudio = true;
            vfxKind = "jump";
            vfx.trigger("jump", pos.x, pos.y + 0.1, pos.z, 1, color);
          }
          break;
        case Ev.Land:
          if (once("land")) {
            safeAudio(() => audio.handleEvent(ev.type, ev.id, ev.value));
            handledAudio = true;
            vfxKind = "land";
            vfx.trigger("land", pos.x, pos.y + 0.05, pos.z, Math.max(0.7, Math.min(2, ev.value / 10 || 1)), color);
          }
          break;
        case Ev.Bail:
          if (once("bail")) {
            safeAudio(() => audio.handleEvent(ev.type, ev.id, ev.value));
            handledAudio = true;
            vfxKind = "bail";
            vfx.trigger("bail", pos.x, pos.y + 0.4, pos.z, 1.3);
            cb.onShake?.(0.12);
          }
          break;
        case Ev.SprayStart:
        case Ev.SprayProgress:
          if (once("spray")) {
            if (ev.type === Ev.SprayStart) {
              safeAudio(() => audio.handleEvent(ev.type, ev.id, ev.value));
              handledAudio = true;
            }
            vfxKind = "spray";
            vfx.trigger("spray", pos.x, pos.y + 1.1, pos.z, 0.9, color);
          }
          break;
        case Ev.SprayComplete:
        case Ev.DecalPlace:
          if (once("tag_complete")) {
            safeAudio(() => audio.handleEvent(ev.type, ev.id, ev.value));
            handledAudio = true;
            vfxKind = "tag_complete";
            vfx.trigger("tag_complete", pos.x, pos.y + 1.1, pos.z, 1.4, color);
          }
          break;
        default:
          safeAudio(() => audio.handleEvent(ev.type, ev.id, ev.value));
          handledAudio = true;
          break;
      }
      if (handledAudio || vfxKind) {
        record({ source: "gameplay", event: ev.type, audio: handledAudio ? ev.type : undefined, vfx: vfxKind });
      }
    }
  }

  /** Route legacy `sim.fx` edge strings ("jump", "land", "bail", "spark") when not already fired this frame. */
  function handleSimFx(fx: string) {
    if (!fx) return;
    const pos = cb.getPosition();
    const color = cb.getColor?.();
    if (fx === "spark") {
      if (once("spark")) {
        vfx.trigger("spark", pos.x, pos.y + 0.06, pos.z, 0.65);
        record({ source: "simfx", event: fx, vfx: "spark" });
      }
      return;
    }
    if (once(fx)) {
      safeAudio(() => audio.playFx(fx));
      const vfxKind: VfxKind =
        fx === "jump" ? "jump" : fx === "land" ? "land" : fx === "bail" ? "bail" : "trick";
      vfx.trigger(vfxKind, pos.x, pos.y + (fx === "land" ? 0.05 : 0.35), pos.z, 1, color);
      if (fx === "land") cb.onShake?.(0.05);
      if (fx === "bail") cb.onShake?.(0.11);
      record({ source: "simfx", event: fx, audio: fx, vfx: vfxKind });
    }
  }

  return {
    beginFrame,
    handleMotionEvents,
    handleGameplayEvents,
    handleSimFx,
    recent: log,
  };
}

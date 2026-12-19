import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { unlockAudio } from "@/game/audio";
import type { ControlState } from "@/game/sim";
import type { HudNodes, Phase } from "@/game/boot";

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
  const [phase, setPhase] = useState<Phase>("start");
  const [best, setBest] = useState(0);

  useEffect(() => {
    try {
      const n = Number(localStorage.getItem("cyberskate-best"));
      if (Number.isFinite(n)) setBest(n);
    } catch {
      /* ignore */
    }
  }, []);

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
    if (!canvas || !score || !mult || !speed || !state || !balance || !balanceFill || !bestNode || !trick) return;

    const hud: HudNodes = { score, mult, speed, state, balance, balanceFill, best: bestNode, trick };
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

  const playing = phase === "play";

  return (
    <div
      ref={rootRef}
      className="relative h-dvh w-full touch-none overflow-hidden bg-bg text-fg select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      <div className="safe-top pointer-events-none absolute inset-x-0 top-0 z-10 px-4">
        <div className="flex items-start justify-between gap-3 pr-14">
          <div>
            <p className="font-display text-xs tracking-widest text-primary">CYBERSKATE</p>
            <p className="font-display text-3xl leading-none">
              <span ref={scoreRef} />
            </p>
            <p className="text-sm text-muted">
              best <span ref={bestRef} />
            </p>
            <div className="mt-2 w-28">
              <p className="text-xs tracking-widest text-muted">BOOST</p>
              <div ref={balanceRef} className="h-1.5 overflow-hidden rounded-full bg-surface">
                <div ref={balanceFillRef} className="h-full w-full origin-left bg-primary" />
              </div>
            </div>
          </div>
          <div className="text-right">
            <span ref={multRef} className="font-display text-2xl text-accent" />
            <p className="text-sm text-muted">
              <span ref={speedRef} />
              <span> spd</span>
            </p>
            <p ref={stateRef} className="font-display text-sm tracking-wide text-primary" />
          </div>
        </div>
        {playing ? (
          <button
            type="button"
            className="pointer-events-auto absolute top-0 right-4 flex size-12 items-center justify-center rounded-full border border-border bg-surface text-fg"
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

      <p
        ref={trickRef}
        className="pointer-events-none absolute top-28 left-1/2 z-10 w-[min(92vw,40rem)] -translate-x-1/2 text-center font-display text-xl tracking-wide text-accent"
      />

      {phase !== "play" ? (
        <div className="absolute inset-x-0 top-[18%] z-20 flex justify-center px-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-surface/95 p-5">
            <p className="font-display text-sm tracking-widest text-primary">NIGHT MARKET LOT</p>
            <h1 className="font-display text-4xl leading-none">Ride the lot</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              WASD to carve. Space jumps. F flips in the air — hold A or D for a different flip, Shift for a 360 flip. Land clean to bank it. E grinds, and holding E on the ground manuals so the combo stays alive. A sloppy spin bails.
            </p>
            <p className="mt-2 text-sm text-muted">Best {best}</p>
            <button
              type="button"
              className="mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary font-display text-lg text-bg"
              onClick={begin}
            >
              {phase === "pause" ? <Play className="size-5" /> : null}
              {phase === "pause" ? "Resume" : "Start"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

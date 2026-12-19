// Typings for the Audio Director's engine (assets/audio/CyberSkateAudio.js, docs/AUDIO_SPEC.md §5).
declare module "@studio-audio/CyberSkateAudio.js" {
  export interface CyberSkateAudioEngine {
    autoUnlock(target?: EventTarget): void;
    unlock(): Promise<void>;
    play(id: string, opts?: { volume?: number; rate?: number; pan?: number; force?: boolean }): void;
    playFx(kind: string): void;
    tone(freq: number, dur: number, type?: OscillatorType, gain?: number): void;
    setZone(zone: string): void;
    setMusic(state: string | null, fadeSec?: number): void;
    setPoliceHeat(level: number | string): void;
    selectCharacter(name: string): void;
    handleEvent(type: string, id?: string, value?: number): void;
    updateFromSim(sim: unknown, opts?: { handleFx?: boolean }): void;
    setMuted(muted: boolean): void;
    setPaused(paused: boolean): void;
    setBusVolume(bus: string, v: number): void;
  }
  const CyberSkateAudio: {
    create(opts?: {
      mode?: "procedural" | "hybrid" | "samples";
      baseUrl?: string;
      manifestUrl?: string;
      preferOgg?: boolean;
    }): CyberSkateAudioEngine;
    readonly instance: CyberSkateAudioEngine;
  };
  export default CyberSkateAudio;
}

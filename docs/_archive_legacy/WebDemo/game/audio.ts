// FILE: WebDemo/game/audio.ts
let audioCtx: AudioContext | null = null;

export function unlockAudio() {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") void audioCtx.resume();
}

export function tone(freq: number, dur: number, type: OscillatorType, gain = 0.05) {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + dur);
}

export function playFx(kind: string) {
  if (kind === "jump") tone(520, 0.12, "square", 0.04);
  else if (kind === "land") tone(180, 0.08, "triangle", 0.05);
  else if (kind === "bail") tone(90, 0.22, "sawtooth", 0.05);
  else if (kind === "boost") tone(740, 0.1, "square", 0.035);
}

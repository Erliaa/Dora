// Dora's sounds (design board « Impostazioni › Suoni », set « Vetro »): short, soft glass tones synthesised with Web
// Audio, so no file ships with the app. Only important moments make a sound: a calendar event, an AI limit about
// to reset, a renewal, a prayer time, a file landing on the shelf, an update ready. Settings › Suoni turns them off
// or down; Do not disturb silences everything but the critical ones.

import { getHub } from "../engine/DataHub";

export type SoundKind = "notify" | "calendar" | "ai" | "critical" | "drop" | "done";

/** Notes (Hz) and when each starts (s): a rising pair, three rising notes, a falling drop… */
const SHAPES: Record<SoundKind, Array<[freq: number, at: number]>> = {
  notify: [[880, 0], [1318.5, 0.09]],
  calendar: [[659.3, 0], [880, 0.12], [1174.7, 0.24]],
  ai: [[987.8, 0], [1318.5, 0.11]],
  critical: [[1046.5, 0], [784, 0.16], [1046.5, 0.32]],
  drop: [[1174.7, 0], [740, 0.07]],
  done: [[784, 0], [1174.7, 0.1]],
};

let ctx: AudioContext | null = null;

export function playSound(kind: SoundKind): void {
  const s = getHub().settings;
  // A window that has not loaded the settings yet plays at the defaults.
  if (s?.soundsEnabled === false) return;
  if (s?.doNotDisturb && kind !== "critical") return;
  const volume = Math.min(1, Math.max(0, s?.soundVolume ?? 0.6));
  if (volume === 0) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime + 0.01;
    const master = ctx.createGain();
    master.gain.value = 0.22 * volume;
    master.connect(ctx.destination);
    for (const [freq, at] of SHAPES[kind]) {
      // A sine with a quiet octave on top, fast attack and a glassy exponential tail.
      for (const [mult, level] of [[1, 1], [2, 0.18]] as const) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq * mult;
        gain.gain.setValueAtTime(0.0001, now + at);
        gain.gain.exponentialRampToValueAtTime(level, now + at + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.55);
        osc.connect(gain).connect(master);
        osc.start(now + at);
        osc.stop(now + at + 0.6);
      }
    }
  } catch {
    // No audio device: silence is fine.
  }
}

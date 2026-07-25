/**
 * Tiny Web Audio API sound-effect kit — every sound is synthesized on the
 * fly with oscillators/gain envelopes, so there are no external audio
 * assets to ship or fetch. Shared by the AI Assistant widget and the
 * Admin/Operator panels for consistent, subtle UI feedback sounds.
 */

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) sharedCtx = new Ctor();
  if (sharedCtx.state === "suspended") sharedCtx.resume().catch(() => {});
  return sharedCtx;
}

interface ToneOptions {
  freq: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  delay?: number;
  glideTo?: number;
}

function playTone({ freq, duration, type = "sine", gain = 0.06, delay = 0, glideTo }: ToneOptions) {
  const ctx = getCtx();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, glideTo), start + duration);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

/** Soft upward "pop"/whoosh — used when the chat panel opens. */
export function playOpenSound() {
  playTone({ freq: 340, glideTo: 620, duration: 0.16, type: "sine", gain: 0.05 });
}

/** Quick downward whoosh — used when the chat panel closes. */
export function playCloseSound() {
  playTone({ freq: 480, glideTo: 260, duration: 0.13, type: "sine", gain: 0.045 });
}

/** Gentle two-tone "ding" — used when a new message is received. */
export function playNotifySound() {
  playTone({ freq: 880, duration: 0.12, type: "sine", gain: 0.055 });
  playTone({ freq: 1320, duration: 0.16, type: "sine", gain: 0.045, delay: 0.06 });
}

/** Light outgoing "swoosh" — used when the user sends a message. */
export function playSendSound() {
  playTone({ freq: 500, glideTo: 900, duration: 0.09, type: "triangle", gain: 0.035 });
}

/** Bright confirmation chime — used for successful admin/operator actions. */
export function playSuccessSound() {
  playTone({ freq: 660, duration: 0.1, type: "sine", gain: 0.05 });
  playTone({ freq: 990, duration: 0.14, type: "sine", gain: 0.045, delay: 0.08 });
}

/** Low double-buzz — used for errors, rejections, or holds. */
export function playErrorSound() {
  playTone({ freq: 220, duration: 0.11, type: "sawtooth", gain: 0.04 });
  playTone({ freq: 180, duration: 0.14, type: "sawtooth", gain: 0.04, delay: 0.1 });
}

/** Short neutral click — used for generic admin/operator button presses. */
export function playClickSound() {
  playTone({ freq: 720, duration: 0.05, type: "square", gain: 0.02 });
}

/** Warm alert tone — used for warnings (e.g. fair-share over-quota holds). */
export function playWarningSound() {
  playTone({ freq: 520, duration: 0.1, type: "triangle", gain: 0.045 });
  playTone({ freq: 420, duration: 0.14, type: "triangle", gain: 0.04, delay: 0.09 });
}

/** Bright ascending 3-note chime — used when a background job finishes successfully. */
export function playJobCompleteSound() {
  playTone({ freq: 523.25, duration: 0.12, type: "sine", gain: 0.05 }); // C5
  playTone({ freq: 659.25, duration: 0.12, type: "sine", gain: 0.05, delay: 0.11 }); // E5
  playTone({ freq: 783.99, duration: 0.22, type: "sine", gain: 0.055, delay: 0.22 }); // G5
}

/** Descending buzzer — used when a background job fails during execution. */
export function playJobFailedSound() {
  playTone({ freq: 300, duration: 0.15, type: "sawtooth", gain: 0.05 });
  playTone({ freq: 220, duration: 0.15, type: "sawtooth", gain: 0.05, delay: 0.13 });
  playTone({ freq: 130, duration: 0.28, type: "sawtooth", gain: 0.05, delay: 0.26 });
}

/** Soft rising sparkle chime — used for the boot splash → operator login handoff. */
export function playLoginChime() {
  playTone({ freq: 440, duration: 0.1, type: "sine", gain: 0.045 });
  playTone({ freq: 660, duration: 0.1, type: "sine", gain: 0.045, delay: 0.09 });
  playTone({ freq: 880, duration: 0.18, type: "sine", gain: 0.05, delay: 0.18 });
}

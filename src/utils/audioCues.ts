/**
 * Shared, lazily-initialized Web Audio module used by LiveTimerBar & BiteSizeDrawerModal
 * so the app only ever owns a single AudioContext (preventing browser context limit exhaustion).
 *
 * Uses a piercing dual-oscillator (triangle + square octave harmonic) routed through a
 * DynamicsCompressorNode at full gain (1.0) so cues cut cleanly through gym music.
 */

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

export type TimerCueType = 'countdown' | 'switch' | 'finish';

let sharedCtx: AudioContext | null = null;
let sharedCompressor: DynamicsCompressorNode | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx || sharedCtx.state === 'closed') {
      sharedCtx = new AudioCtx();
      sharedCompressor = null;
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function getCompressor(ctx: AudioContext): DynamicsCompressorNode {
  if (sharedCompressor) return sharedCompressor;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.setValueAtTime(-18, ctx.currentTime);
  comp.knee.setValueAtTime(10, ctx.currentTime);
  comp.ratio.setValueAtTime(12, ctx.currentTime);
  comp.attack.setValueAtTime(0.001, ctx.currentTime);
  comp.release.setValueAtTime(0.12, ctx.currentTime);
  comp.connect(ctx.destination);
  sharedCompressor = comp;
  return comp;
}

/** Call inside a user gesture (e.g. Start tap) so iOS/Android unlock Web Audio cleanly. */
export function primeAudio(): void {
  getAudioContext();
}

/** Piercing dual-oscillator note: triangle fundamental + square octave harmonic at full gain (1.0). */
function shrillNote(
  ctx: AudioContext,
  freq: number,
  start: number,
  durationSec: number,
  peak = 1.0
): void {
  const comp = getCompressor(ctx);
  const attack = 0.004;
  const end = start + durationSec;

  const spawn = (f: number, wave: OscillatorType, level: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(f, start);
    gain.gain.setValueAtTime(0.0008, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, level), start + attack);
    gain.gain.setValueAtTime(Math.max(0.001, level), Math.max(start + attack, end - 0.025));
    gain.gain.exponentialRampToValueAtTime(0.0008, end);
    osc.connect(gain);
    gain.connect(comp);
    osc.start(start);
    osc.stop(end + 0.02);
  };

  spawn(freq, 'triangle', peak);
  spawn(freq * 2, 'square', peak * 0.5);
}

function triggerHaptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or restricted vibration APIs
  }
}

/**
 * Plays a differentiated shrill audio cue + haptic pattern:
 * - 'countdown': Crisp 110ms shrill pip (1568 Hz + 3136 Hz octave harmonic)
 * - 'switch':    Piercing double-chirp (1760 Hz -> 2349 Hz, 150ms each) + [120, 60, 120] haptic
 * - 'finish':    Triple-blast (1568 Hz -> 2093 Hz -> 2637 Hz, final held 650ms) + [250, 80, 250, 80, 400] haptic
 */
export function playTimerCue(type: TimerCueType): void {
  try {
    const ctx = getAudioContext();
    if (ctx) {
      const now = ctx.currentTime + 0.01;
      if (type === 'countdown') {
        shrillNote(ctx, 1568, now, 0.11, 1.0);
      } else if (type === 'switch') {
        shrillNote(ctx, 1760, now, 0.15, 1.0);
        shrillNote(ctx, 2349, now + 0.17, 0.15, 1.0);
      } else {
        shrillNote(ctx, 1568, now, 0.16, 1.0);
        shrillNote(ctx, 2093, now + 0.19, 0.16, 1.0);
        shrillNote(ctx, 2637, now + 0.38, 0.65, 1.0);
      }
    }
  } catch {
    // Ignore audio context restrictions if not interacted yet
  }

  if (type === 'finish') {
    triggerHaptic([250, 80, 250, 80, 400]);
  } else if (type === 'switch') {
    triggerHaptic([120, 60, 120]);
  } else {
    triggerHaptic(45);
  }
}

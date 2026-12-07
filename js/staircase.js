import { freqToMidi, midiToFreq } from './notes.js';

export const STAIRCASE = {
  start: 12,
  min: 0.5,
  max: 15,
  shrink: 0.8,
  grow: 1.35,
};

export function nextInterval(current, correct, options = STAIRCASE) {
  const min = options.min ?? STAIRCASE.min;
  const max = options.max ?? STAIRCASE.max;
  const factor = correct ? (options.shrink ?? STAIRCASE.shrink) : (options.grow ?? STAIRCASE.grow);
  const value = Math.min(max, Math.max(min, current * factor));
  return Math.round(value * 10) / 10;
}

export function formatSemitones(value) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function difficultyPhrase(semitones) {
  if (semitones >= 10) return '很大，很容易分辨';
  if (semitones >= 5) return '比较大';
  if (semitones >= 2) return '中等';
  if (semitones >= 1) return '较小';
  return '很小，要仔细听';
}

/**
 * 在适合手机喇叭的范围内挑两个音。较低的音对齐到音名，音程按半音数（可以是小数）。
 * @param {number} semitones
 * @param {() => number} [random]
 */
export function pickTonePair(semitones, random = Math.random) {
  const minHz = midiToFreq(53); // F3
  const maxHz = midiToFreq(76); // E5
  const ratio = 2 ** (semitones / 12);
  const lowMax = Math.max(minHz, maxHz / ratio);
  const u = clamp01(random());
  const rawLow = minHz * (lowMax / minHz) ** u;
  let lower = midiToFreq(Math.round(freqToMidi(rawLow)));
  let higher = lower * ratio;
  if (higher > maxHz) {
    higher = maxHz;
    lower = higher / ratio;
  }
  if (lower < minHz) {
    lower = minHz;
    higher = Math.min(maxHz, lower * ratio);
  }
  const firstIsHigher = random() < 0.5;
  if (firstIsHigher) {
    return { firstHz: higher, secondHz: lower, higher: 'first' };
  }
  return { firstHz: lower, secondHz: higher, higher: 'second' };
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

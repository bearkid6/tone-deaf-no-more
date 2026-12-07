import { freqToMidi, midiToFreq } from './notes.js';

/**
 * 根据测到的最低、最高和舒服音，给出跟唱时先用的一段。
 * 跨度够大时去掉两头各约四分之一，避免一上来就顶到测出来的极限。
 * 舒服音始终留在建议音区里。
 */
export function recommendPracticeRange(lowHz, highHz, comfortHz) {
  let lowMidi = Math.round(freqToMidi(lowHz));
  let highMidi = Math.round(freqToMidi(highHz));
  if (highMidi < lowMidi) {
    const swap = lowMidi;
    lowMidi = highMidi;
    highMidi = swap;
  }
  const comfortMidi = Math.min(highMidi, Math.max(lowMidi, Math.round(freqToMidi(comfortHz))));
  const span = highMidi - lowMidi;
  let practiceLow = lowMidi;
  let practiceHigh = highMidi;
  if (span >= 7) {
    const cut = Math.floor(span * 0.25);
    practiceLow = lowMidi + cut;
    practiceHigh = highMidi - cut;
  }
  if (practiceHigh < practiceLow) {
    practiceLow = lowMidi;
    practiceHigh = highMidi;
  }
  practiceLow = Math.min(practiceLow, comfortMidi);
  practiceHigh = Math.max(practiceHigh, comfortMidi);

  return {
    lowMidi,
    highMidi,
    comfortMidi,
    practiceLowMidi: practiceLow,
    practiceHighMidi: practiceHigh,
    lowHz: midiToFreq(lowMidi),
    highHz: midiToFreq(highMidi),
    comfortHz: midiToFreq(comfortMidi),
    practiceLowHz: midiToFreq(practiceLow),
    practiceHighHz: midiToFreq(practiceHigh),
  };
}

/** 跟唱页的起始目标音：有音域就用舒服音，否则用中央 C。 */
export function defaultTargetMidi(range) {
  if (!range || !Number.isInteger(range.comfortMidi)) return 60;
  const low = Number.isInteger(range.practiceLowMidi) ? range.practiceLowMidi : range.comfortMidi;
  const high = Number.isInteger(range.practiceHighMidi) ? range.practiceHighMidi : range.comfortMidi;
  return Math.min(high, Math.max(low, range.comfortMidi));
}

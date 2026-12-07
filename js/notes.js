/** 音名、音分和唱高唱低的换算。不依赖浏览器。 */

export const A4_HZ = 440;
export const IN_TUNE_CENTS = 20;
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function freqToMidi(freq) {
  return 69 + 12 * Math.log2(freq / A4_HZ);
}

export function midiToFreq(midi) {
  return A4_HZ * 2 ** ((midi - 69) / 12);
}

/** 正数表示 freq 比 refFreq 高。一个半音是 100 音分，一个八度是 1200 音分。 */
export function centsBetween(freq, refFreq) {
  return 1200 * Math.log2(freq / refFreq);
}

export function formatNoteName(name, octave) {
  if (name.length === 2 && name[1] === '#') return `升${name[0]}${octave}`;
  return `${name}${octave}`;
}

export function formatSignedCents(cents) {
  const rounded = Math.round(cents);
  if (rounded > 0) return `+${rounded}`;
  return String(rounded);
}

/**
 * @param {number} freq
 * @returns {{ name: string, octave: number, midi: number, frequency: number, cents: number, label: string }|null}
 * cents 是相对最近音名的偏差，唱高为正。恰好在两个音正中间时，归到更高的那个音。
 */
export function freqToNote(freq) {
  if (!Number.isFinite(freq) || freq <= 0) return null;
  const midiFloat = freqToMidi(freq);
  const midi = Math.round(midiFloat);
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  const frequency = midiToFreq(midi);
  return {
    name,
    octave,
    midi,
    frequency,
    cents: centsBetween(freq, frequency),
    label: formatNoteName(name, octave),
  };
}

/**
 * @param {number|null|undefined} cents 相对目标音的偏差
 * @param {number} [tolerance]
 */
export function singingFeedback(cents, tolerance = IN_TUNE_CENTS) {
  if (!Number.isFinite(cents)) {
    return { level: 'none', title: '还没听到稳定的音', centsText: '' };
  }
  const centsText = `${formatSignedCents(cents)} 音分`;
  if (Math.abs(cents) <= tolerance) {
    return { level: 'ok', title: '准了', centsText };
  }
  if (cents > 0) {
    return {
      level: 'sharp',
      title: cents > 100 ? '唱高了不少' : '唱高了',
      centsText,
    };
  }
  return {
    level: 'flat',
    title: cents < -100 ? '唱低了不少' : '唱低了',
    centsText,
  };
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  A4_HZ,
  centsBetween,
  formatNoteName,
  formatSignedCents,
  freqToMidi,
  freqToNote,
  midiToFreq,
  singingFeedback,
} from '../js/notes.js';

test('A4 是 440 Hz，中央 C 是 C4', () => {
  assert.equal(midiToFreq(69), A4_HZ);
  assert.ok(Math.abs(midiToFreq(60) - 261.625565) < 1e-4);
  assert.equal(freqToNote(440).label, 'A4');
  assert.ok(Math.abs(freqToNote(440).cents) < 1e-6);
  assert.equal(freqToNote(midiToFreq(60)).label, 'C4');
  assert.equal(freqToNote(midiToFreq(61)).label, '升C4');
  assert.equal(formatNoteName('F#', 3), '升F3');
});

test('八度是 1200 音分，半音是 100 音分', () => {
  assert.ok(Math.abs(centsBetween(880, 440) - 1200) < 1e-6);
  assert.ok(Math.abs(centsBetween(midiToFreq(70), midiToFreq(69)) - 100) < 1e-6);
  assert.ok(Math.abs(centsBetween(415, 440)) > 90);
  assert.ok(centsBetween(415, 440) < 0);
});

test('音名取最近的音，正中间归到更高的音', () => {
  const slightlySharp = freqToNote(440 * 2 ** (30 / 1200));
  assert.equal(slightlySharp.label, 'A4');
  assert.ok(Math.abs(slightlySharp.cents - 30) < 1e-6);

  const halfway = freqToNote(440 * 2 ** (50 / 1200));
  assert.equal(halfway.label, '升A4');
  assert.ok(Math.abs(halfway.cents + 50) < 1e-6);

  assert.equal(freqToNote(0), null);
  assert.equal(freqToNote(-10), null);
  assert.equal(freqToNote(Number.NaN), null);
});

test('唱高、唱低和准了的文字', () => {
  assert.equal(singingFeedback(8).level, 'ok');
  assert.equal(singingFeedback(8).title, '准了');
  assert.equal(singingFeedback(-20).title, '准了');
  assert.equal(singingFeedback(21).title, '唱高了');
  assert.equal(singingFeedback(21).level, 'sharp');
  assert.equal(singingFeedback(-40).title, '唱低了');
  assert.equal(singingFeedback(180).title, '唱高了不少');
  assert.equal(singingFeedback(-150).title, '唱低了不少');
  assert.equal(singingFeedback(null).level, 'none');
  assert.equal(formatSignedCents(12.4), '+12');
  assert.equal(formatSignedCents(-7.6), '-8');
});

test('频率和 MIDI 可以来回换算', () => {
  for (const midi of [48, 57, 60, 69, 76, 81]) {
    const freq = midiToFreq(midi);
    assert.ok(Math.abs(freqToMidi(freq) - midi) < 1e-9);
    assert.equal(freqToNote(freq).midi, midi);
  }
});

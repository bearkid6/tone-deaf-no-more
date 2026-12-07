import assert from 'node:assert/strict';
import { test } from 'node:test';
import { midiToFreq } from '../js/notes.js';
import { defaultTargetMidi, recommendPracticeRange } from '../js/vocal-range.js';

test('音域够宽时，建议音区去掉两头并包含舒服音', () => {
  const range = recommendPracticeRange(midiToFreq(52), midiToFreq(72), midiToFreq(55));
  assert.equal(range.lowMidi, 52);
  assert.equal(range.highMidi, 72);
  assert.equal(range.comfortMidi, 55);
  assert.ok(range.practiceLowMidi <= 55);
  assert.ok(range.practiceHighMidi < 72);
  assert.ok(range.practiceLowMidi > 52);
  assert.ok(range.practiceLowHz < range.practiceHighHz);
});

test('音域窄时保留整段', () => {
  const range = recommendPracticeRange(midiToFreq(60), midiToFreq(64), midiToFreq(62));
  assert.equal(range.practiceLowMidi, 60);
  assert.equal(range.practiceHighMidi, 64);
});

test('最低和最高填反了也能排好', () => {
  const range = recommendPracticeRange(midiToFreq(70), midiToFreq(50), midiToFreq(60));
  assert.equal(range.lowMidi, 50);
  assert.equal(range.highMidi, 70);
  assert.ok(range.practiceLowMidi <= range.comfortMidi);
  assert.ok(range.practiceHighMidi >= range.comfortMidi);
});

test('没有音域测试时，跟唱默认中央 C', () => {
  assert.equal(defaultTargetMidi(null), 60);
  const range = recommendPracticeRange(midiToFreq(52), midiToFreq(72), midiToFreq(55));
  assert.equal(defaultTargetMidi(range), range.comfortMidi);
});

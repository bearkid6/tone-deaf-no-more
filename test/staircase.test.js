import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centsBetween } from '../js/notes.js';
import { difficultyPhrase, nextInterval, pickTonePair } from '../js/staircase.js';

test('答对缩小音程，答错放大，并停在上下限', () => {
  assert.ok(nextInterval(12, true) < 12);
  assert.ok(nextInterval(4, false) > 4);
  assert.equal(nextInterval(0.5, true), 0.5);
  assert.equal(nextInterval(15, false), 15);
  assert.equal(difficultyPhrase(12), '很大，很容易分辨');
  assert.equal(difficultyPhrase(0.5), '很小，要仔细听');
});

test('两个音的音程和谁更高是对的', () => {
  const values = [0.2, 0.9];
  let i = 0;
  const random = () => values[i++];
  const pair = pickTonePair(7, random);
  const higherHz = pair.higher === 'first' ? pair.firstHz : pair.secondHz;
  const lowerHz = pair.higher === 'first' ? pair.secondHz : pair.firstHz;
  assert.ok(higherHz > lowerHz);
  assert.ok(Math.abs(centsBetween(higherHz, lowerHz) - 700) < 1.5);
  assert.ok(lowerHz >= 160 && higherHz <= 700);
});

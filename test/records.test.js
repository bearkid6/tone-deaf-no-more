import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDiscrimination,
  addSingSession,
  chartSeries,
  emptyState,
  localDateKey,
  normalizeState,
  practiceStreak,
  shiftDateKey,
} from '../js/records.js';

test('连续练习天数：今天没练则从昨天往回数', () => {
  let state = emptyState();
  state = addDiscrimination(state, '2026-12-05', true);
  state = addDiscrimination(state, '2026-12-06', false);
  assert.equal(practiceStreak(state, '2026-12-07'), 2);
  state = addDiscrimination(state, '2026-12-07', true);
  assert.equal(practiceStreak(state, '2026-12-07'), 3);
  state = addDiscrimination(state, '2026-12-03', true);
  assert.equal(practiceStreak(state, '2026-12-07'), 3);
});

test('正确率折线按天对齐，没有练习的日子是空的', () => {
  let state = emptyState();
  state = addDiscrimination(state, '2026-12-07', true);
  state = addDiscrimination(state, '2026-12-07', false);
  state = addSingSession(state, '2026-12-06', { inTuneTicks: 1, voicedTicks: 4 });
  const series = chartSeries(state, '2026-12-07', 3);
  assert.deepEqual(
    series.map((point) => point.date),
    ['2026-12-05', '2026-12-06', '2026-12-07'],
  );
  assert.equal(series[0].discrimination, null);
  assert.equal(series[1].sing, 0.25);
  assert.equal(series[2].discrimination, 0.5);
  assert.equal(series[2].count, 2);
});

test('坏掉的存档会规整成空记录，而不是抛错', () => {
  const state = normalizeState({
    version: 1,
    days: { 'not-a-date': { discrimination: { total: 3 } }, '2026-01-02': null },
    vocalRange: { lowMidi: 70, highMidi: 60 },
  });
  assert.deepEqual(state.days['2026-01-02'].discrimination, { correct: 0, total: 0 });
  assert.equal(state.days['not-a-date'], undefined);
  assert.equal(state.vocalRange, null);
});

test('本地日期键用年月日，不带时区换算后的前一天', () => {
  const key = localDateKey(new Date(2026, 11, 7, 23, 30));
  assert.equal(key, '2026-12-07');
  assert.equal(shiftDateKey(key, -1), '2026-12-06');
  assert.equal(shiftDateKey('2026-03-01', -1), '2026-02-28');
});

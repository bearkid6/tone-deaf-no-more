import { drawAccuracyChart } from './chart.js';
import { freqToNote, midiToFreq } from './notes.js';
import {
  accuracyOfDay,
  chartSeries,
  clearStoredState,
  dayHasPractice,
  loadState,
  localDateKey,
  practiceCount,
  practiceStreak,
} from './records.js';

const streakNum = document.querySelector('#streak-num');
const streakText = document.querySelector('#streak-text');
const totalEl = document.querySelector('#total');
const rangeEl = document.querySelector('#range-summary');
const canvas = document.querySelector('#chart');
const emptyEl = document.querySelector('#chart-empty');
const tableBody = document.querySelector('#log');
const emptyLog = document.querySelector('#log-empty');
const clearBtn = document.querySelector('#clear');

function formatDay(key) {
  const [year, month, day] = key.split('-');
  return `${year}年${Number(month)}月${Number(day)}日`;
}

function percent(value) {
  if (value == null) return '—';
  return `${Math.round(value * 100)}%`;
}

function noteAt(midi) {
  return freqToNote(midiToFreq(midi)).label;
}

function render() {
  const state = loadState();
  const today = localDateKey();
  const streak = practiceStreak(state, today);
  const practicedToday = dayHasPractice(state.days[today]);
  streakNum.textContent = String(streak);
  if (streak === 0) {
    streakText.textContent = '还没有连续练习。今天练一次，就从第 1 天开始。';
  } else if (practicedToday) {
    streakText.textContent = '已经连续练习这么多天，包含今天。';
  } else {
    streakText.textContent = `今天还没练。再练一次，就会变成 ${streak + 1} 天。`;
  }

  let total = 0;
  for (const day of Object.values(state.days)) total += practiceCount(day);
  totalEl.textContent = total === 0 ? '还没有练习次数。' : `累计练习 ${total} 次。高低辨别每一题算 1 次，跟唱每唱一段算 1 次，音域测试每完成一次算 1 次。`;

  if (state.vocalRange) {
    const vocal = state.vocalRange;
    rangeEl.textContent = `保存的音域大约是 ${noteAt(vocal.lowMidi)} 到 ${noteAt(vocal.highMidi)}。跟唱页默认用 ${noteAt(vocal.practiceLowMidi)} 到 ${noteAt(vocal.practiceHighMidi)}。`;
  } else {
    rangeEl.textContent = '还没有音域结果。做一次音域测试后，跟唱页会改用那段音区。';
  }

  const series = chartSeries(state, today, 14);
  const hasLine = series.some((point) => point.discrimination != null || point.sing != null);
  emptyEl.hidden = hasLine;
  canvas.hidden = !hasLine;
  if (hasLine) {
    window.requestAnimationFrame(() => drawAccuracyChart(canvas, series));
  }

  tableBody.replaceChildren();
  const dates = Object.keys(state.days)
    .filter((key) => dayHasPractice(state.days[key]))
    .sort()
    .reverse();
  emptyLog.hidden = dates.length > 0;
  for (const date of dates) {
    const day = state.days[date];
    const accuracy = accuracyOfDay(day);
    const discrimination =
      day.discrimination.total > 0
        ? `${day.discrimination.correct}/${day.discrimination.total}（${percent(accuracy.discrimination)}）`
        : '—';
    const sing = accuracy.sing == null ? '—' : percent(accuracy.sing);
    const row = document.createElement('tr');
    for (const text of [formatDay(date), String(practiceCount(day)), discrimination, sing]) {
      const cell = document.createElement('td');
      cell.textContent = text;
      row.append(cell);
    }
    tableBody.append(row);
  }
}

clearBtn.addEventListener('click', () => {
  const ok = window.confirm('确定清空这台设备上的练习记录和音域结果吗？清空后不能恢复。');
  if (!ok) return;
  try {
    clearStoredState();
  } catch {
    streakText.textContent = '没有清空成功。浏览器可能禁止了本地存储。';
    return;
  }
  render();
});

let resizeTimer = 0;
window.addEventListener('resize', () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(render, 150);
});

render();

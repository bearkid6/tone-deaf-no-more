/** 练习记录的纯计算，以及 localStorage 读写。导入本文件不会立刻碰 localStorage。 */

export const STORAGE_KEY = 'tone-deaf-no-more-v1';

export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

export function emptyState() {
  return { version: 1, days: {}, vocalRange: null };
}

export function emptyDay() {
  return {
    discrimination: { correct: 0, total: 0 },
    sing: { inTuneTicks: 0, voicedTicks: 0, sessions: 0 },
    rangeSessions: 0,
  };
}

export function dayHasPractice(day) {
  if (!day) return false;
  return (
    (day.discrimination?.total ?? 0) > 0 ||
    (day.sing?.sessions ?? 0) > 0 ||
    (day.sing?.voicedTicks ?? 0) > 0 ||
    (day.rangeSessions ?? 0) > 0
  );
}

export function practiceCount(day) {
  if (!day) return 0;
  return (day.discrimination?.total ?? 0) + (day.sing?.sessions ?? 0) + (day.rangeSessions ?? 0);
}

function ratio(part, total) {
  if (!total) return null;
  return Math.max(0, Math.min(1, part / total));
}

export function accuracyOfDay(day) {
  if (!day) return { discrimination: null, sing: null };
  return {
    discrimination: ratio(day.discrimination?.correct ?? 0, day.discrimination?.total ?? 0),
    sing: ratio(day.sing?.inTuneTicks ?? 0, day.sing?.voicedTicks ?? 0),
  };
}

/** 今天练过从今天往回数；今天还没练，就从昨天往回数。 */
export function practiceStreak(state, todayKey) {
  const done = new Set(
    Object.keys(state.days ?? {}).filter((key) => dayHasPractice(state.days[key])),
  );
  let cursor = todayKey;
  if (!done.has(cursor)) cursor = shiftDateKey(cursor, -1);
  let streak = 0;
  while (done.has(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

export function chartSeries(state, todayKey, days = 14) {
  const points = [];
  for (let ago = days - 1; ago >= 0; ago -= 1) {
    const date = shiftDateKey(todayKey, -ago);
    const day = state.days?.[date];
    const accuracy = accuracyOfDay(day);
    points.push({
      date,
      count: practiceCount(day),
      discrimination: accuracy.discrimination,
      sing: accuracy.sing,
    });
  }
  return points;
}

function cloneState(state) {
  return {
    version: 1,
    vocalRange: state.vocalRange ? { ...state.vocalRange } : null,
    days: Object.fromEntries(
      Object.entries(state.days ?? {}).map(([key, day]) => [key, normalizeDay(day)]),
    ),
  };
}

function ensureDay(state, dateKey) {
  if (!state.days[dateKey]) state.days[dateKey] = emptyDay();
  return state.days[dateKey];
}

export function addDiscrimination(state, dateKey, correct) {
  const next = cloneState(state);
  const day = ensureDay(next, dateKey);
  day.discrimination.total += 1;
  if (correct) day.discrimination.correct += 1;
  return next;
}

export function addSingSession(state, dateKey, { inTuneTicks = 0, voicedTicks = 0 } = {}) {
  const next = cloneState(state);
  const day = ensureDay(next, dateKey);
  day.sing.sessions += 1;
  day.sing.inTuneTicks += inTuneTicks;
  day.sing.voicedTicks += voicedTicks;
  return next;
}

export function addRangeSession(state, dateKey) {
  const next = cloneState(state);
  const day = ensureDay(next, dateKey);
  day.rangeSessions += 1;
  return next;
}

export function setVocalRange(state, range) {
  const next = cloneState(state);
  next.vocalRange = range;
  return next;
}

export function normalizeState(raw) {
  const state = emptyState();
  if (!raw || typeof raw !== 'object') return state;
  state.vocalRange = normalizeRange(raw.vocalRange);
  if (raw.days && typeof raw.days === 'object') {
    for (const [key, day] of Object.entries(raw.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
      state.days[key] = normalizeDay(day);
    }
  }
  return state;
}

function normalizeDay(day) {
  return {
    discrimination: {
      correct: nonNegativeInt(day?.discrimination?.correct),
      total: nonNegativeInt(day?.discrimination?.total),
    },
    sing: {
      inTuneTicks: nonNegativeInt(day?.sing?.inTuneTicks),
      voicedTicks: nonNegativeInt(day?.sing?.voicedTicks),
      sessions: nonNegativeInt(day?.sing?.sessions),
    },
    rangeSessions: nonNegativeInt(day?.rangeSessions),
  };
}

function normalizeRange(range) {
  if (!range || typeof range !== 'object') return null;
  const keys = ['lowMidi', 'highMidi', 'comfortMidi', 'practiceLowMidi', 'practiceHighMidi'];
  for (const key of keys) {
    if (!Number.isInteger(range[key])) return null;
  }
  if (range.highMidi < range.lowMidi) return null;
  if (range.practiceHighMidi < range.practiceLowMidi) return null;
  return {
    lowMidi: range.lowMidi,
    highMidi: range.highMidi,
    comfortMidi: range.comfortMidi,
    practiceLowMidi: range.practiceLowMidi,
    practiceHighMidi: range.practiceHighMidi,
    lowHz: Number(range.lowHz),
    highHz: Number(range.highHz),
    comfortHz: Number(range.comfortHz),
    practiceLowHz: Number(range.practiceLowHz),
    practiceHighHz: Number(range.practiceHighHz),
    updatedAt: typeof range.updatedAt === 'string' ? range.updatedAt : '',
  };
}

function nonNegativeInt(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    return normalizeState(JSON.parse(raw));
  } catch {
    return emptyState();
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function clearStoredState() {
  localStorage.removeItem(STORAGE_KEY);
}

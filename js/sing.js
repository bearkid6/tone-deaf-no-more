import { ensureAudioContext, playReference } from './audio.js';
import { showFeedback } from './feedback.js';
import { startPitchMonitor } from './monitor.js';
import {
  IN_TUNE_CENTS,
  centsBetween,
  freqToNote,
  midiToFreq,
  singingFeedback,
} from './notes.js';
import { volumeLabel } from './pitch.js';
import { addSingSession, loadState, localDateKey, saveState } from './records.js';
import { defaultTargetMidi } from './vocal-range.js';

const VIEW_SEMITONES = 4;
const HISTORY_SEC = 8;

const targetEl = document.querySelector('#target-note');
const rangeEl = document.querySelector('#range-note');
const feedbackEl = document.querySelector('#feedback');
const volumeEl = document.querySelector('#volume');
const readingEl = document.querySelector('#reading');
const canvas = document.querySelector('#pitch-canvas');
const listenBtn = document.querySelector('#listen');
const startBtn = document.querySelector('#start');
const downBtn = document.querySelector('#down');
const upBtn = document.querySelector('#up');

const range = loadState().vocalRange;
const bounds = range
  ? { low: range.practiceLowMidi, high: range.practiceHighMidi }
  : { low: 55, high: 67 };

let targetMidi = defaultTargetMidi(range);
let monitor = null;
let listening = false;
let opening = false;
let holdingReference = false;
let points = [];
let inTuneTicks = 0;
let voicedTicks = 0;
let lastAnnouncement = '';

function targetFrequency() {
  return midiToFreq(targetMidi);
}

function noteLabel(midi) {
  return freqToNote(midiToFreq(midi)).label;
}

function renderTarget() {
  targetEl.textContent = noteLabel(targetMidi);
  downBtn.disabled = targetMidi <= bounds.low;
  upBtn.disabled = targetMidi >= bounds.high;
  if (range) {
    rangeEl.textContent =
      bounds.low === bounds.high
        ? `按你的音域测试，跟唱先用 ${noteLabel(bounds.low)}。`
        : `按你的音域测试，跟唱先用 ${noteLabel(bounds.low)} 到 ${noteLabel(bounds.high)}。`;
  } else {
    rangeEl.textContent = '还没做音域测试，先在 G3 到 G4 里选。做完音域测试后，这里会改成你的音区。';
  }
}

function showPitch(level, title, detail) {
  showFeedback(feedbackEl, level, title, detail);
}

function draw(now) {
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 320;
  const height = canvas.clientHeight || 260;
  if (width < 10) return;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const pad = 14;
  const yFor = (semitones) => {
    const clamped = Math.max(-VIEW_SEMITONES, Math.min(VIEW_SEMITONES, semitones));
    return pad + ((VIEW_SEMITONES - clamped) / (VIEW_SEMITONES * 2)) * (height - pad * 2);
  };
  const band = IN_TUNE_CENTS / 100;
  ctx.fillStyle = '#d5f0e2';
  const bandTop = yFor(band);
  ctx.fillRect(0, bandTop, width, yFor(-band) - bandTop);

  ctx.strokeStyle = '#e4ddd2';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  for (const semis of [-2, -1, 1, 2]) {
    const y = yFor(semis);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = '#0f6e6a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, yFor(0));
  ctx.lineTo(width, yFor(0));
  ctx.stroke();

  const start = now - HISTORY_SEC;
  const xFor = (t) => ((t - start) / HISTORY_SEC) * width;
  const target = targetFrequency();
  let prev = null;
  ctx.lineWidth = 2.4;
  for (const point of points) {
    if (point.t < start || point.freq == null) {
      prev = null;
      continue;
    }
    if (prev) {
      const cents = centsBetween(point.freq, target);
      ctx.strokeStyle = Math.abs(cents) <= IN_TUNE_CENTS ? '#1b7f4e' : cents > 0 ? '#c2410c' : '#1d4e89';
      ctx.beginPath();
      ctx.moveTo(xFor(prev.t), yFor(12 * Math.log2(prev.freq / target)));
      ctx.lineTo(xFor(point.t), yFor(12 * Math.log2(point.freq / target)));
      ctx.stroke();
    }
    prev = point;
  }
}

function announce(level, title, detail) {
  const key = `${level}|${title}|${detail}`;
  if (key === lastAnnouncement) return;
  lastAnnouncement = key;
  showPitch(level, title, detail);
}

function onFrame(frame) {
  if (holdingReference) {
    if (points.length && points[points.length - 1].freq != null) {
      points.push({ t: frame.time, freq: null });
    }
    draw(frame.time);
    return;
  }
  volumeEl.textContent = `音量：${volumeLabel(frame.rms)}`;
  const target = targetFrequency();
  const targetName = freqToNote(target).label;
  if (frame.frequency) {
    const cents = centsBetween(frame.frequency, target);
    const feedback = singingFeedback(cents);
    const sung = freqToNote(frame.frequency);
    voicedTicks += 1;
    if (feedback.level === 'ok') inTuneTicks += 1;
    points.push({ t: frame.time, freq: frame.frequency });
    readingEl.textContent = `目标 ${targetName} · 你的音 ${sung.label} · ${feedback.centsText}`;
    announce(feedback.level, feedback.title, `你的音 ${sung.label}`);
  } else {
    points.push({ t: frame.time, freq: null });
    readingEl.textContent = `目标 ${targetName}`;
    const hint =
      frame.reason === 'quiet'
        ? '用「啊」轻轻哼住目标音，不必很大声。'
        : '听到声音了，但音高还不稳。试着在同一个高度上停一会儿。';
    announce('none', '还没听到稳定的音', hint);
  }
  const cutoff = frame.time - HISTORY_SEC;
  while (points.length && points[0].t < cutoff) points.shift();
  draw(frame.time);
}

function rememberSession() {
  if (voicedTicks <= 0) return;
  try {
    saveState(addSingSession(loadState(), localDateKey(), { inTuneTicks, voicedTicks }));
  } catch {
    showPitch('sharp', '这次的记录没存上', '浏览器不允许写入本地存储。刷新后这一轮可能不在记录里。');
  }
}

function stopListening() {
  if (!listening && !monitor) return;
  if (monitor) monitor.stop();
  monitor = null;
  listening = false;
  startBtn.textContent = '开始跟唱';
  rememberSession();
  inTuneTicks = 0;
  voicedTicks = 0;
}

function shiftTarget(delta) {
  const next = Math.min(bounds.high, Math.max(bounds.low, targetMidi + delta));
  if (next === targetMidi) return;
  targetMidi = next;
  points = [];
  renderTarget();
  draw(performance.now() / 1000);
}

listenBtn.addEventListener('click', async () => {
  const ctx = ensureAudioContext();
  if (!ctx) {
    showPitch('flat', '这个浏览器发不出声音', '请换较新的 Chrome、Edge、Firefox 或 Safari。');
    return;
  }
  listenBtn.disabled = true;
  holdingReference = true;
  try {
    await playReference(ctx, targetFrequency());
  } catch {
    showPitch('flat', '目标音没播出来', '再点一次「听目标音」。');
  }
  holdingReference = false;
  listenBtn.disabled = false;
});

startBtn.addEventListener('click', () => {
  if (listening) {
    stopListening();
    return;
  }
  if (opening) return;
  opening = true;
  const pending = startPitchMonitor(onFrame);
  startBtn.disabled = true;
  pending.then((handle) => {
    opening = false;
    startBtn.disabled = false;
    if (handle.error) {
      showPitch('flat', '麦克风没打开', handle.error);
      return;
    }
    monitor = handle;
    listening = true;
    inTuneTicks = 0;
    voicedTicks = 0;
    points = [];
    lastAnnouncement = '';
    startBtn.textContent = '停止跟唱';
    showPitch('none', '正在听', '对着麦克风哼目标音。绿色区域里表示偏差大约在 20 音分以内。');
  });
});

downBtn.addEventListener('click', () => shiftTarget(-1));
upBtn.addEventListener('click', () => shiftTarget(1));
window.addEventListener('pagehide', stopListening);
window.addEventListener('resize', () => draw(performance.now() / 1000));

renderTarget();
showPitch('none', '先听目标音', '听完再点「开始跟唱」。建议戴耳机，免得麦克风收到喇叭里的声音。');
draw(performance.now() / 1000);

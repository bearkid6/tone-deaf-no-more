import { showFeedback } from './feedback.js';
import { startPitchMonitor } from './monitor.js';
import { centsBetween, freqToMidi, freqToNote, midiToFreq } from './notes.js';
import { stablePitch, volumeLabel } from './pitch.js';
import { addRangeSession, loadState, localDateKey, saveState, setVocalRange } from './records.js';
import { recommendPracticeRange } from './vocal-range.js';

const COPY = {
  comfort: {
    title: '先找一个不费力的音',
    body: '用「啊」哼一个你觉得轻松的音，停在同一个高度大约半秒。用说话时的音高就行，不用找某个特定的音，也不用很大声。',
  },
  low: {
    title: '慢慢往下滑到最低',
    body: '从刚才的音出发，慢慢降低。低到还发得出的地方停住，再稳住大约半秒。觉得紧就不要再往下了。',
  },
  high: {
    title: '再慢慢唱到最高',
    body: '回到刚才不费力的音，再一点点升高。在还比较稳的地方停住，稳住大约半秒。喉咙发紧就停。',
  },
};

const stepList = ['comfort', 'low', 'high', 'result'];
const titleEl = document.querySelector('#step-title');
const bodyEl = document.querySelector('#step-body');
const feedbackEl = document.querySelector('#feedback');
const nowEl = document.querySelector('#now');
const volumeEl = document.querySelector('#volume');
const extremesEl = document.querySelector('#extremes');
const canvas = document.querySelector('#range-canvas');
const micBtn = document.querySelector('#mic');
const captionEl = document.querySelector('#range-caption');
const actionsEl = document.querySelector('#range-actions');
const nextBtn = document.querySelector('#next');
const retryBtn = document.querySelector('#retry');
const resultEl = document.querySelector('#result');
const stepItems = [...document.querySelectorAll('#steps li')];

const MIN_MIDI = 40;
const MAX_MIDI = 84;
const MAX_FROM_COMFORT_CENTS = 2400;

let step = 'comfort';
let monitor = null;
let listening = false;
let opening = false;
let lastAnnouncement = '';
let recent = [];
let trace = [];
let latestStable = null;
let comfortHz = null;
let lowHz = null;
let highHz = null;
let saved = false;

function labelFor(hz) {
  if (!hz) return '还没有';
  return freqToNote(hz)?.label ?? '还没有';
}

function renderSteps() {
  const index = stepList.indexOf(step);
  stepItems.forEach((item, itemIndex) => {
    item.classList.toggle('current', itemIndex === index);
    item.classList.toggle('done', itemIndex < index);
  });
}

function renderCopy() {
  renderSteps();
  const onResult = step === 'result';
  titleEl.hidden = onResult;
  bodyEl.hidden = onResult;
  canvas.hidden = onResult;
  extremesEl.hidden = onResult;
  nowEl.hidden = onResult;
  volumeEl.hidden = onResult;
  feedbackEl.hidden = onResult;
  micBtn.hidden = onResult;
  nextBtn.hidden = onResult;
  retryBtn.hidden = onResult;
  captionEl.hidden = onResult;
  actionsEl.hidden = onResult;
  resultEl.hidden = !onResult;
  nextBtn.textContent = step === 'high' ? '看结果' : '这一步可以了';
  if (!onResult) {
    titleEl.textContent = COPY[step].title;
    bodyEl.textContent = COPY[step].body;
  }
  extremesEl.textContent = `舒服的音：${labelFor(comfortHz)} · 目前最低：${labelFor(lowHz)} · 目前最高：${labelFor(highHz)}`;
  nextBtn.disabled = !canAdvance();
}

function canAdvance() {
  if (step === 'comfort') return latestStable != null;
  if (step === 'low') return lowHz != null;
  if (step === 'high') return highHz != null;
  return false;
}

function announce(level, title, detail) {
  const key = `${level}|${title}|${detail}`;
  if (key === lastAnnouncement) return;
  lastAnnouncement = key;
  showFeedback(feedbackEl, level, title, detail);
}

function draw(now) {
  if (canvas.hidden) return;
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 320;
  const height = canvas.clientHeight || 260;
  if (width < 10) return;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const pad = { left: 36, right: 10, top: 12, bottom: 12 };
  const yFor = (midi) => {
    const clamped = Math.max(MIN_MIDI, Math.min(MAX_MIDI, midi));
    const ratio = (clamped - MIN_MIDI) / (MAX_MIDI - MIN_MIDI);
    return pad.top + (1 - ratio) * (height - pad.top - pad.bottom);
  };

  ctx.font = '12px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", "WenQuanYi Micro Hei", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5c534c';
  ctx.strokeStyle = '#e4ddd2';
  for (const midi of [48, 60, 72]) {
    const y = yFor(midi);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(freqToNote(midiToFreq(midi)).label, pad.left - 6, y);
  }

  const start = now - 8;
  const xFor = (t) => pad.left + ((t - start) / 8) * (width - pad.left - pad.right);
  ctx.strokeStyle = '#0f6e6a';
  ctx.lineWidth = 2;
  let prev = null;
  for (const point of trace) {
    if (point.t < start || point.freq == null) {
      prev = null;
      continue;
    }
    if (prev) {
      ctx.beginPath();
      ctx.moveTo(xFor(prev.t), yFor(freqToMidi(prev.freq)));
      ctx.lineTo(xFor(point.t), yFor(freqToMidi(point.freq)));
      ctx.stroke();
    }
    prev = point;
  }
}

function considerStable(stable) {
  if (comfortHz && Math.abs(centsBetween(stable, comfortHz)) > MAX_FROM_COMFORT_CENTS && step !== 'comfort') {
    return;
  }
  latestStable = stable;
  if (step === 'low') lowHz = lowHz == null ? stable : Math.min(lowHz, stable);
  if (step === 'high') highHz = highHz == null ? stable : Math.max(highHz, stable);
}

function onFrame(frame) {
  volumeEl.textContent = `音量：${volumeLabel(frame.rms)}`;
  nowEl.textContent = frame.frequency ? `当前：${labelFor(frame.frequency)}` : '当前：—';
  if (frame.frequency) {
    recent.push({ t: frame.time, freq: frame.frequency });
    trace.push({ t: frame.time, freq: frame.frequency });
  } else {
    trace.push({ t: frame.time, freq: null });
  }
  const cutoff = frame.time - 1.2;
  while (recent.length && recent[0].t < cutoff) recent.shift();
  while (trace.length && trace[0].t < frame.time - 8) trace.shift();

  const stable = stablePitch(recent, frame.time);
  if (stable) considerStable(stable);

  if (!frame.frequency) {
    announce(
      'none',
      '还没听到稳定的音',
      frame.reason === 'quiet' ? '靠近一点，用「啊」轻轻哼住。' : '有声音，但高度还在变。在一个音上停大约半秒。',
    );
  } else if (stable && step === 'comfort') {
    announce('ok', `稳住了：${labelFor(stable)}`, '如果这个音舒服，就点「这一步可以了」。');
  } else if (stable && step === 'low') {
    const delta = comfortHz ? centsBetween(lowHz, comfortHz) : 0;
    const detail =
      delta < -50
        ? '还可以再低一点，或者就停在这里进入下一步。'
        : delta > 50
          ? '这比起点更高。最低音要再往下滑。'
          : '这和起点差不多。可以再往下滑一点，也可以就把它当作最低。';
    announce(delta < -50 ? 'ok' : 'none', `目前最低：${labelFor(lowHz)}`, detail);
  } else if (stable && step === 'high') {
    const delta = comfortHz ? centsBetween(highHz, comfortHz) : 0;
    const detail =
      delta > 50
        ? '还可以再高一点，或者就停在这里看结果。'
        : delta < -50
          ? '这比起点更低。最高音要再往上唱。'
          : '这和起点差不多。可以再往上一点，也可以就把它当作最高。';
    announce(delta > 50 ? 'ok' : 'none', `目前最高：${labelFor(highHz)}`, detail);
  } else {
    announce('none', '还没稳住', '在同一个高度上再停一会儿。');
  }

  renderCopy();
  draw(frame.time);
}

function stopMic() {
  if (monitor) monitor.stop();
  monitor = null;
  listening = false;
  micBtn.textContent = '开始';
}

function startMic() {
  if (opening || listening) return;
  opening = true;
  const pending = startPitchMonitor(onFrame);
  micBtn.disabled = true;
  pending.then((handle) => {
    opening = false;
    micBtn.disabled = false;
    if (handle.error) {
      showFeedback(feedbackEl, 'flat', '麦克风没打开', handle.error);
      lastAnnouncement = '';
      return;
    }
    monitor = handle;
    listening = true;
    micBtn.textContent = '停止';
    lastAnnouncement = '';
    showFeedback(feedbackEl, 'none', '正在听', COPY[step].body);
  });
}

function go(nextStep) {
  step = nextStep;
  recent = [];
  latestStable = null;
  lastAnnouncement = '';
  if (step === 'result') {
    stopMic();
    finish();
  }
  renderCopy();
  window.requestAnimationFrame(() => draw(performance.now() / 1000));
}

function finish() {
  const low = lowHz ?? comfortHz;
  const high = highHz ?? comfortHz;
  const comfort = comfortHz ?? low;
  const recommended = recommendPracticeRange(low, high, comfort);
  const lowName = labelFor(midiToFreq(recommended.lowMidi));
  const highName = labelFor(midiToFreq(recommended.highMidi));
  const comfortName = labelFor(midiToFreq(recommended.comfortMidi));
  const practiceLow = labelFor(midiToFreq(recommended.practiceLowMidi));
  const practiceHigh = labelFor(midiToFreq(recommended.practiceHighMidi));
  const practiceLine =
    recommended.practiceLowMidi === recommended.practiceHighMidi
      ? `建议跟唱先用：${practiceLow}`
      : `建议跟唱先用：${practiceLow} 到 ${practiceHigh}`;
  const span = recommended.highMidi - recommended.lowMidi;
  const narrow =
    span < 3 ? '测到的高低差得不多。可以再测一次，也可以先在这个音附近跟唱。' : '';

  resultEl.replaceChildren();
  const heading = document.createElement('h2');
  heading.textContent = '这次测到的音域';
  const list = document.createElement('ul');
  for (const line of [
    `最低音：${lowName}`,
    `最高音：${highName}`,
    `舒服的音：${comfortName}`,
    practiceLine,
  ]) {
    const item = document.createElement('li');
    item.textContent = line;
    list.append(item);
  }
  const note = document.createElement('p');
  note.textContent = narrow
    ? narrow
    : '两边测到的是边界。建议先在中间这一段跟唱，不必一上来就顶到最高或最低。';
  const actions = document.createElement('div');
  actions.className = 'actions';
  const singLink = document.createElement('a');
  singLink.className = 'btn';
  singLink.href = 'sing.html';
  singLink.textContent = '去跟唱这个音区';
  const again = document.createElement('button');
  again.className = 'btn secondary';
  again.type = 'button';
  again.textContent = '重新测一次';
  again.addEventListener('click', () => {
    comfortHz = null;
    lowHz = null;
    highHz = null;
    recent = [];
    trace = [];
    latestStable = null;
    saved = false;
    lastAnnouncement = '';
    resultEl.hidden = true;
    go('comfort');
    showFeedback(feedbackEl, 'none', '重新开始', '点「开始」，再哼一个不费力的音。');
  });
  actions.append(singLink, again);
  resultEl.append(heading, list, note, actions);

  if (!saved) {
    try {
      const stored = { ...recommended, updatedAt: new Date().toISOString() };
      const today = localDateKey();
      saveState(setVocalRange(addRangeSession(loadState(), today), stored));
      saved = true;
    } catch {
      const warn = document.createElement('p');
      warn.textContent = '这次没能写进本机记录，跟唱页暂时还会用原来的音区。';
      resultEl.append(warn);
    }
  }
}

micBtn.addEventListener('click', () => {
  if (listening) {
    stopMic();
    showFeedback(feedbackEl, 'none', '已经停止', '点「开始」可以继续听。');
    return;
  }
  if (step === 'result') return;
  startMic();
});

nextBtn.addEventListener('click', () => {
  if (!canAdvance()) return;
  if (step === 'comfort') {
    comfortHz = latestStable;
    go('low');
    return;
  }
  if (step === 'low') {
    go('high');
    return;
  }
  if (step === 'high') go('result');
});

retryBtn.addEventListener('click', () => {
  recent = [];
  latestStable = null;
  if (step === 'comfort') comfortHz = null;
  if (step === 'low') lowHz = null;
  if (step === 'high') highHz = null;
  showFeedback(feedbackEl, 'none', '这一步重新来', COPY[step].body);
  renderCopy();
});

window.addEventListener('pagehide', stopMic);
window.addEventListener('resize', () => draw(performance.now() / 1000));

renderCopy();
showFeedback(feedbackEl, 'none', '准备好了', '点「开始」之后才会使用麦克风。找一个安静的地方，声音不用大。');
draw(performance.now() / 1000);

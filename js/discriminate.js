import { ensureAudioContext, playTwoTones } from './audio.js';
import { showFeedback } from './feedback.js';
import { formatSignedCents, freqToNote } from './notes.js';
import { addDiscrimination, loadState, localDateKey, saveState } from './records.js';
import {
  STAIRCASE,
  difficultyPhrase,
  formatSemitones,
  nextInterval,
  pickTonePair,
} from './staircase.js';

const playBtn = document.querySelector('#play');
const againBtn = document.querySelector('#again');
const firstBtn = document.querySelector('#choose-first');
const secondBtn = document.querySelector('#choose-second');
const difficultyEl = document.querySelector('#difficulty');
const accuracyEl = document.querySelector('#accuracy');
const feedbackEl = document.querySelector('#feedback');

let interval = STAIRCASE.start;
let correct = 0;
let total = 0;
let pair = null;
let phase = 'ready';

function describe(hz) {
  const note = freqToNote(hz);
  if (!note) return '未知';
  if (Math.abs(note.cents) <= 8) return note.label;
  return `${note.label}（${formatSignedCents(note.cents)} 音分）`;
}

function renderStats() {
  difficultyEl.textContent = `当前音程：${formatSemitones(interval)} 个半音（${difficultyPhrase(interval)}）`;
  accuracyEl.textContent =
    total === 0
      ? '这一轮还没有作答'
      : `这一轮正确率 ${Math.round((correct / total) * 100)}%（${correct}/${total}）`;
}

function setPhase(next) {
  phase = next;
  const choosing = phase === 'choose';
  playBtn.disabled = phase === 'playing' || choosing;
  againBtn.disabled = !choosing;
  firstBtn.disabled = !choosing;
  secondBtn.disabled = !choosing;
  playBtn.textContent = phase === 'result' ? '下一题' : '播放两个音';
}

async function playCurrent() {
  const ctx = ensureAudioContext();
  if (!ctx) {
    showFeedback(
      feedbackEl,
      'flat',
      '这个浏览器发不出声音',
      '请换较新的 Chrome、Edge、Firefox 或 Safari，然后再点一次播放。',
    );
    setPhase('ready');
    return;
  }
  setPhase('playing');
  showFeedback(feedbackEl, 'none', '正在播放', '先听完两个音，再选哪一个更高。');
  try {
    await playTwoTones(ctx, pair.firstHz, pair.secondHz);
  } catch {
    showFeedback(feedbackEl, 'flat', '播放失败了', '再点一次「播放两个音」试试。');
    setPhase('ready');
    return;
  }
  if (phase !== 'playing') return;
  setPhase('choose');
  showFeedback(feedbackEl, 'none', '哪一个更高？', '点下面的按钮，也可以按键盘上的 1 或 2。');
}

function beginRound() {
  pair = pickTonePair(interval);
  playCurrent();
}

function answer(which) {
  if (phase !== 'choose' || !pair) return;
  const right = which === pair.higher;
  total += 1;
  if (right) correct += 1;
  interval = nextInterval(interval, right);
  let saved = true;
  try {
    saveState(addDiscrimination(loadState(), localDateKey(), right));
  } catch {
    saved = false;
  }
  const higherText = pair.higher === 'first' ? '第一个' : '第二个';
  const detail = `更高的是${higherText}。第一个大约是 ${describe(pair.firstHz)}，第二个大约是 ${describe(pair.secondHz)}。`;
  showFeedback(
    feedbackEl,
    right ? 'ok' : 'sharp',
    right ? '答对了' : '答错了',
    saved ? detail : `${detail} 这一题没能写进本机记录。`,
  );
  setPhase('result');
  renderStats();
}

playBtn.addEventListener('click', () => {
  if (phase === 'playing' || phase === 'choose') return;
  beginRound();
});

againBtn.addEventListener('click', () => {
  if (phase !== 'choose') return;
  playCurrent();
});

firstBtn.addEventListener('click', () => answer('first'));
secondBtn.addEventListener('click', () => answer('second'));

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === '1') answer('first');
  if (event.key === '2') answer('second');
});

renderStats();
setPhase('ready');

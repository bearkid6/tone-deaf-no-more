import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centsBetween } from '../js/notes.js';
import { detectPitch, stablePitch, volumeLabel } from '../js/pitch.js';

function sine(freq, sampleRate, length, amplitude = 0.5, phase = 0) {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = amplitude * Math.sin(2 * Math.PI * freq * (i / sampleRate) + phase);
  }
  return out;
}

function harmonic(freq, sampleRate, length) {
  const out = new Float32Array(length);
  const partials = [0.55, 0.28, 0.14, 0.07];
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    let value = 0;
    for (let p = 0; p < partials.length; p++) {
      value += partials[p] * Math.sin(2 * Math.PI * freq * (p + 1) * t);
    }
    out[i] = value;
  }
  return out;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function assertCents(actual, expected, limit, message) {
  assert.ok(actual, message ?? '应检测到音高');
  const cents = Math.abs(centsBetween(actual, expected));
  assert.ok(
    cents <= limit,
    `${message ?? ''} 期望 ${expected} Hz，得到 ${actual} Hz，偏差 ${cents.toFixed(2)} 音分`,
  );
}

test('合成正弦波的音高误差在 5 音分以内', () => {
  const cases = [
    [48000, 82.41],
    [48000, 110],
    [48000, 146.83],
    [48000, 196],
    [48000, 220],
    [48000, 261.63],
    [48000, 329.63],
    [48000, 440],
    [48000, 523.25],
    [48000, 880],
    [44100, 196],
    [44100, 440],
    [44100, 523.25],
  ];
  for (const [sampleRate, freq] of cases) {
    const result = detectPitch(sine(freq, sampleRate, 4096), sampleRate);
    assert.equal(result.reason, 'ok', `${freq} Hz @ ${sampleRate}`);
    assertCents(result.frequency, freq, 5, `${freq} Hz @ ${sampleRate}`);
    assert.ok(result.confidence > 0.8);
  }
});

test('带谐波的音检测的是基频，不是高一个八度', () => {
  for (const freq of [130.81, 196, 261.63, 392]) {
    const result = detectPitch(harmonic(freq, 48000, 4096), 48000);
    assert.equal(result.reason, 'ok');
    assertCents(result.frequency, freq, 8, `谐波 ${freq} Hz`);
  }
});

test('比目标高 15 音分的正弦，测出来也大约高 15 音分', () => {
  const target = 440;
  const sung = target * 2 ** (15 / 1200);
  const result = detectPitch(sine(sung, 48000, 4096), 48000);
  const cents = centsBetween(result.frequency, target);
  assert.ok(Math.abs(cents - 15) < 5, `偏差 ${cents}`);
});

test('静音、很轻的声音和直流不报告音高', () => {
  const silent = detectPitch(new Float32Array(4096), 48000);
  assert.equal(silent.frequency, null);
  assert.equal(silent.reason, 'quiet');

  const quiet = detectPitch(sine(440, 48000, 4096, 0.001), 48000);
  assert.equal(quiet.frequency, null);
  assert.equal(quiet.reason, 'quiet');

  const dc = new Float32Array(4096).fill(0.4);
  const flat = detectPitch(dc, 48000);
  assert.equal(flat.frequency, null);
});

test('白噪声不报告音高', () => {
  const random = mulberry32(7);
  const noise = new Float32Array(4096);
  for (let i = 0; i < noise.length; i++) noise[i] = (random() * 2 - 1) * 0.25;
  const result = detectPitch(noise, 48000);
  assert.equal(result.frequency, null);
  assert.equal(result.reason, 'aperiodic');
});

test('音量描述按均方根分档', () => {
  assert.equal(volumeLabel(0.001), '几乎没声音');
  assert.equal(volumeLabel(0.012), '有点轻，可以靠近一点');
  assert.equal(volumeLabel(0.05), '音量合适');
  assert.equal(volumeLabel(0.4), '有点响，离麦克风远一点');
});

test('约 0.5 秒内音高站得住才算稳定', () => {
  const steady = [];
  for (let i = 0; i < 10; i++) {
    steady.push({ t: i * 0.05, freq: 220 + (i % 2) * 0.4 });
  }
  const found = stablePitch(steady, 0.5);
  assert.ok(found);
  assert.ok(Math.abs(centsBetween(found, 220)) < 10);

  const short = steady.slice(0, 4);
  assert.equal(stablePitch(short, 0.2), null);

  const gliding = [];
  for (let i = 0; i < 10; i++) gliding.push({ t: i * 0.05, freq: 200 * 2 ** (i / 12) });
  assert.equal(stablePitch(gliding, 0.5), null);

  const burst = [];
  for (let i = 0; i < 10; i++) burst.push({ t: 0.4 + i * 0.01, freq: 220 });
  assert.equal(stablePitch(burst, 0.5), null);
});

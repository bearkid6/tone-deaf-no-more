/**
 * 音高检测（YIN）
 *
 * 步骤来自 de Cheveigné 与 Kawahara 2002 年发表的 YIN：
 * 差分函数、累积均值归一化、绝对阈值、抛物线插值。
 * 这是按论文步骤写的独立实现，用来在浏览器里本地估计基频。
 */

const DEFAULTS = {
  threshold: 0.15,
  rmsThreshold: 0.008,
  minFreq: 65,
  maxFreq: 1000,
};

/**
 * 去掉直流并计算均方根。均方根用来判断这段声音是不是太轻。
 * @param {ArrayLike<number>} input
 */
export function removeDc(input) {
  const n = input.length;
  if (n === 0) return { samples: new Float32Array(0), rms: 0 };
  let mean = 0;
  for (let i = 0; i < n; i++) mean += input[i];
  mean /= n;
  const samples = new Float32Array(n);
  let energy = 0;
  for (let i = 0; i < n; i++) {
    const value = input[i] - mean;
    samples[i] = value;
    energy += value * value;
  }
  return { samples, rms: Math.sqrt(energy / n) };
}

/**
 * @param {ArrayLike<number>} input 时域采样，大约在 -1 到 1
 * @param {number} sampleRate
 * @param {{ threshold?: number, rmsThreshold?: number, minFreq?: number, maxFreq?: number }} [options]
 * @returns {{ frequency: number|null, confidence: number, rms: number, reason: 'ok'|'quiet'|'aperiodic'|'range' }}
 */
export function detectPitch(input, sampleRate, options = {}) {
  const threshold = options.threshold ?? DEFAULTS.threshold;
  const rmsThreshold = options.rmsThreshold ?? DEFAULTS.rmsThreshold;
  const minFreq = options.minFreq ?? DEFAULTS.minFreq;
  const maxFreq = options.maxFreq ?? DEFAULTS.maxFreq;

  const { samples, rms } = removeDc(input);
  if (samples.length < 64 || rms < rmsThreshold) {
    return { frequency: null, confidence: 0, rms, reason: 'quiet' };
  }

  const half = Math.floor(samples.length / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(half - 1, Math.floor(sampleRate / minFreq));
  if (!(maxTau > minTau)) {
    return { frequency: null, confidence: 0, rms, reason: 'range' };
  }

  const cmnd = cumulativeMeanNormalizedDifference(samples, half, maxTau);
  let tau = firstDipBelow(cmnd, minTau, maxTau, threshold);
  if (tau < 0) {
    return { frequency: null, confidence: 0, rms, reason: 'aperiodic' };
  }
  tau = preferClearerFundamental(cmnd, tau, maxTau, threshold);

  const better = parabolicTau(cmnd, tau, maxTau);
  const frequency = sampleRate / better;
  const confidence = clamp01(1 - cmnd[tau]);
  if (frequency < minFreq || frequency > maxFreq || !Number.isFinite(frequency)) {
    return { frequency: null, confidence, rms, reason: 'range' };
  }
  return { frequency, confidence, rms, reason: 'ok' };
}

function cumulativeMeanNormalizedDifference(samples, half, maxTau) {
  const difference = new Float64Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const delta = samples[i] - samples[i + tau];
      sum += delta * delta;
    }
    difference[tau] = sum;
  }

  const cmnd = new Float64Array(maxTau + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    running += difference[tau];
    cmnd[tau] = running === 0 ? 1 : (difference[tau] * tau) / running;
  }
  return cmnd;
}

function firstDipBelow(cmnd, minTau, maxTau, threshold) {
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 <= maxTau && cmnd[tau + 1] < cmnd[tau]) tau += 1;
      return tau;
    }
  }
  return -1;
}

/**
 * 半周期有时也会浅浅地低于阈值，从而把音高估高一个八度。
 * 只有更长的周期明显更「干净」时才改用它；纯正弦在两个周期上都接近 0，不会被改掉。
 */
function preferClearerFundamental(cmnd, tau, maxTau, threshold) {
  const start = Math.max(tau + 1, Math.round(tau * 1.8));
  const end = Math.min(maxTau - 1, Math.round(tau * 2.2));
  if (end <= start) return tau;

  let best = -1;
  let bestValue = Infinity;
  for (let t = start; t <= end; t++) {
    if (cmnd[t] < bestValue) {
      bestValue = cmnd[t];
      best = t;
    }
  }
  if (best < 0) return tau;
  const isLocalMin = cmnd[best] <= cmnd[best - 1] && cmnd[best] <= cmnd[best + 1];
  if (isLocalMin && bestValue < threshold && bestValue + 0.02 < cmnd[tau]) {
    while (best + 1 <= maxTau && cmnd[best + 1] < cmnd[best]) best += 1;
    return best;
  }
  return tau;
}

function parabolicTau(cmnd, tau, maxTau) {
  const x0 = cmnd[tau - 1];
  const x1 = cmnd[tau];
  const x2 = tau + 1 <= maxTau ? cmnd[tau + 1] : x1;
  const denom = 2 * x1 - x2 - x0;
  if (denom === 0) return tau;
  const delta = (x2 - x0) / (2 * denom);
  if (delta <= -1 || delta >= 1) return tau;
  return tau + delta;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

/** 给界面用的音量描述。阈值和 detectPitch 的静音门限对齐。 */
export function volumeLabel(rms) {
  if (rms < 0.008) return '几乎没声音';
  if (rms < 0.02) return '有点轻，可以靠近一点';
  if (rms < 0.25) return '音量合适';
  return '有点响，离麦克风远一点';
}

/**
 * 判断最近一小段音高是否站得住。音域测试里「稳住约 0.5 秒」用这个判断。
 * @param {{ t: number, freq: number }[]} points 按时间递增，t 单位秒
 * @param {number} now
 * @param {{ windowSec?: number, maxSpreadCents?: number, minCount?: number }} [options]
 * @returns {number|null} 稳定段的中位频率
 */
export function stablePitch(points, now, options = {}) {
  const windowSec = options.windowSec ?? 0.5;
  const maxSpreadCents = options.maxSpreadCents ?? 40;
  const minCount = options.minCount ?? 6;
  const minSpanSec = options.minSpanSec ?? 0.4;
  const windowed = [];
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!point || !Number.isFinite(point.freq) || point.freq <= 0) continue;
    if (point.t > now || now - point.t > windowSec) continue;
    windowed.push(point);
  }
  if (windowed.length < minCount) return null;
  windowed.sort((a, b) => a.t - b.t);
  const span = windowed[windowed.length - 1].t - windowed[0].t;
  if (span < minSpanSec) return null;
  const freqs = windowed.map((point) => point.freq).sort((a, b) => a - b);
  const low = freqs[0];
  const high = freqs[freqs.length - 1];
  const spread = Math.abs(1200 * Math.log2(high / low));
  if (spread > maxSpreadCents) return null;
  return freqs[Math.floor(freqs.length / 2)];
}

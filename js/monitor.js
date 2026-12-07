import { detectPitch } from './pitch.js';
import { connectAnalyser, ensureAudioContext, openMicrophone, stopStream } from './audio.js';

/**
 * 从点击事件里调用。回调大约每 50ms 一次。
 * @param {(frame: { frequency: number|null, confidence: number, rms: number, reason: string, time: number }) => void} onFrame
 */
export function startPitchMonitor(onFrame) {
  const ctx = ensureAudioContext();
  if (!ctx) {
    return Promise.resolve({
      error: '这个浏览器没有 Web Audio，没法分析声音。请换较新的 Chrome、Edge、Firefox 或 Safari。',
      stop() {},
    });
  }

  return openMicrophone().then(({ stream, message }) => {
    if (!stream) {
      return {
        error: message,
        stop() {},
      };
    }
    const input = connectAnalyser(ctx, stream);
    let stopped = false;
    let last = 0;

    function tick(now) {
      if (stopped) return;
      if (now - last >= 50) {
        last = now;
        input.analyser.getFloatTimeDomainData(input.buffer);
        const result = detectPitch(input.buffer, ctx.sampleRate);
        onFrame({
          frequency: result.frequency,
          confidence: result.confidence,
          rms: result.rms,
          reason: result.reason,
          time: now / 1000,
        });
      }
      window.requestAnimationFrame(tick);
    }

    window.requestAnimationFrame(tick);
    return {
      error: '',
      context: ctx,
      stop() {
        if (stopped) return;
        stopped = true;
        input.close();
        stopStream(stream);
      },
    };
  });
}

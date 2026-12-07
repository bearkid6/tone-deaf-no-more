/** 浏览器发声和麦克风。只在用户点击之后调用。 */

let audioCtx = null;

export function ensureAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx) audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    // resume() 要在点击回调里触发。这里不 await，好让后面的 getUserMedia 还留在同一次点击里。
    audioCtx.resume();
  }
  return audioCtx;
}

export function micErrorMessage(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return '没有拿到麦克风权限。请在浏览器里允许这个网站使用麦克风，然后点重试。iPhone 可以到「设置 → Safari → 麦克风」里查看。';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '没有找到可用的麦克风。请确认设备有麦克风，并且没有被系统关掉。';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return '麦克风暂时打不开，可能正被别的应用占用。关掉占用麦克风的应用后再试。';
  }
  if (name === 'SecurityError') {
    return '浏览器出于安全原因没有打开麦克风。请用 https 打开，或在电脑上通过 http://localhost 打开。';
  }
  return '打开麦克风时出错了。可以换一个较新的浏览器再试，或检查系统是否允许浏览器使用麦克风。';
}

/**
 * 必须从点击事件里同步调用，这样 iOS Safari 才会弹出麦克风权限。
 * 用 ideal 而不是强制关闭处理，避免有的浏览器直接拒绝整次请求。
 * 只发起一次 getUserMedia，第二次调用往往已经不在同一次点击里。
 */
export function openMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.resolve({
      stream: null,
      message: '当前页面不能使用麦克风。请用 https 打开；在自己电脑上运行时，请通过 http://localhost 打开，不要直接双击 HTML 文件。',
    });
  }
  const pending = navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: { ideal: false },
      noiseSuppression: { ideal: false },
      autoGainControl: { ideal: false },
    },
  });
  return pending.then(
    (stream) => ({ stream, message: '' }),
    (error) => ({ stream: null, message: micErrorMessage(error) }),
  );
}

export function stopStream(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}

export function connectAnalyser(ctx, stream) {
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0;
  source.connect(analyser);
  return {
    analyser,
    buffer: new Float32Array(analyser.fftSize),
    close() {
      source.disconnect();
    },
  };
}

/** 几个正弦叠加，听起来比单正弦柔和一点，包络避免咔哒声。 */
export function playSoftTone(ctx, frequency, when, duration = 0.7) {
  const master = ctx.createGain();
  master.connect(ctx.destination);
  const attack = 0.03;
  const release = Math.min(0.09, duration / 3);
  const peak = 0.18;
  const holdUntil = Math.max(attack + 0.02, duration - release);
  master.gain.setValueAtTime(0.0001, when);
  master.gain.exponentialRampToValueAtTime(peak, when + attack);
  master.gain.exponentialRampToValueAtTime(peak, when + holdUntil);
  master.gain.exponentialRampToValueAtTime(0.0001, when + duration);

  const partials = [1, 0.28, 0.1, 0.04];
  for (let i = 0; i < partials.length; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency * (i + 1), when);
    gain.gain.setValueAtTime(partials[i], when);
    osc.connect(gain);
    gain.connect(master);
    const last = i === partials.length - 1;
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
      if (last) master.disconnect();
    };
    osc.start(when);
    osc.stop(when + duration + 0.03);
  }
}

export function playTwoTones(ctx, firstHz, secondHz) {
  const tone = 0.65;
  const gap = 0.28;
  const start = ctx.currentTime + 0.06;
  playSoftTone(ctx, firstHz, start, tone);
  playSoftTone(ctx, secondHz, start + tone + gap, tone);
  return wait(tone * 2 + gap + 0.12);
}

export function playReference(ctx, frequency) {
  const duration = 0.9;
  playSoftTone(ctx, frequency, ctx.currentTime + 0.05, duration);
  return wait(duration + 0.1);
}

function wait(seconds) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, seconds * 1000);
  });
}

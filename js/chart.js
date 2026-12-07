/**
 * 画最近若干天的正确率。没有引入图表库。
 * @param {HTMLCanvasElement} canvas
 * @param {{ date: string, discrimination: number|null, sing: number|null }[]} points
 */
export function drawAccuracyChart(canvas, points) {
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 320;
  const height = canvas.clientHeight || 240;
  if (width < 20 || height < 20) return;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const pad = { left: 40, right: 10, top: 14, bottom: 32 };
  const plotW = Math.max(1, width - pad.left - pad.right);
  const plotH = Math.max(1, height - pad.top - pad.bottom);
  const xAt = (index) => {
    if (points.length <= 1) return pad.left + plotW / 2;
    return pad.left + (index / (points.length - 1)) * plotW;
  };
  const yAt = (ratio) => pad.top + (1 - ratio) * plotH;

  ctx.strokeStyle = '#e4ddd2';
  ctx.fillStyle = '#5c534c';
  ctx.lineWidth = 1;
  ctx.font = '12px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", "WenQuanYi Micro Hei", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const mark of [0, 0.5, 1]) {
    const y = yAt(mark);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(`${Math.round(mark * 100)}%`, pad.left - 6, y);
  }

  strokeSeries(ctx, points, 'discrimination', '#0f6e6a', xAt, yAt);
  strokeSeries(ctx, points, 'sing', '#b45309', xAt, yAt);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#5c534c';
  const step = points.length > 10 ? 2 : 1;
  points.forEach((point, index) => {
    if (index % step !== 0 && index !== points.length - 1) return;
    ctx.fillText(point.date.slice(5).replace('-', '/'), xAt(index), height - pad.bottom + 8);
  });
}

function strokeSeries(ctx, points, key, color, xAt, yAt) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  let drawing = false;
  points.forEach((point, index) => {
    const value = point[key];
    if (value == null || !Number.isFinite(value)) {
      drawing = false;
      return;
    }
    const x = xAt(index);
    const y = yAt(Math.max(0, Math.min(1, value)));
    if (!drawing) {
      ctx.moveTo(x, y);
      drawing = true;
    } else {
      ctx.lineTo(x, y);
    }
  });
  ctx.stroke();

  points.forEach((point, index) => {
    const value = point[key];
    if (value == null || !Number.isFinite(value)) return;
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(xAt(index), yAt(Math.max(0, Math.min(1, value))), 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
}

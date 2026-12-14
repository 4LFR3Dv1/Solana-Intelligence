import { clamp } from './series.js';
import { curveAt, tangent } from './curve.js';

export function geometry(width, height, lanes) {
  const compact = width < 510;
  const left = compact ? 14 : 24,
    right = width - (compact ? 93 : 126);
  const top = 16,
    bottom = Math.max(16, height - 16);
  const row = (bottom - top) / Math.max(1, lanes.length);
  const x = (t) => left + t * (right - left);
  const mid = (i) => top + row * (i + 0.5);
  const y = (lane, i, value) =>
    mid(i) +
    (lane.low === lane.high
      ? 0
      : (0.5 - (value - lane.low) / (lane.high - lane.low)) * row * (lanes.length === 1 ? 0.76 : 0.61));
  return { left, right, top, bottom, row, mid, x, y, width, height };
}

// Each segment stays between the two observed prices. No overshooting splines.
function trace(ctx, points, spread = 0, fillTo = null) {
  ctx.beginPath();
  let prev, first;
  function close() {
    if (prev && fillTo !== null) {
      ctx.lineTo(prev.x, fillTo);
      ctx.lineTo(first.x, fillTo);
      ctx.closePath();
    }
    prev = null;
  }
  const ys = points.map((p) => (p ? p.y + spread * p.w : null));
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p) {
      close();
      continue;
    }
    const y = ys[i];
    if (!prev) {
      ctx.moveTo(p.x, y);
      first = p;
    } else {
      const k = (p.x - prev.x) / 3;
      ctx.bezierCurveTo(prev.x + k, prev.y + tangent(ys, i - 1) / 3, p.x - k, y - tangent(ys, i) / 3, p.x, y);
    }
    prev = { x: p.x, y };
  }
  close();
}
function bloom(ctx, x, y, r, color) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, color + '55');
  glow.addColorStop(1, color + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
function surface(canvas, g) {
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(g.width * scale),
    h = Math.round(g.height * scale);
  if (!w || !h) return;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const c = canvas.getContext('2d');
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.clearRect(0, 0, g.width, g.height);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  return c;
}
function grid(c, g) {
  for (let i = 0; i <= 8; i++) {
    const x = g.x(i / 8);
    c.strokeStyle = i === 8 ? '#c6bff34d' : i % 2 ? '#d5c8ff0a' : '#d5c8ff16';
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, g.height);
    c.stroke();
  }
}
function head(c, g, l, p, center, showLeader = true) {
  const color = l.color;
  bloom(c, p.x, p.y, clamp(g.row * 0.46, 18, 62), color);
  if (showLeader) {
    c.strokeStyle = color + '50';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(g.right + 4, p.y);
    c.lineTo(g.right + 10, center);
    c.stroke();
  }
  c.beginPath();
  c.arc(p.x, p.y, 4.3, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  c.beginPath();
  c.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
  c.fillStyle = '#fff';
  c.fill();
}
// Keep departing strokes in their original lanes as the selected line expands.
function depart(c, from, previous, lanes, blend) {
  c.save();
  c.globalAlpha = (1 - blend) ** 3;
  for (const [i, l] of previous.entries()) {
    if (lanes.some((next) => next.asset.id === l.asset.id)) continue;
    const n = l.values.length - 1;
    trace(
      c,
      l.values.map((v, j) =>
        v == null
          ? null
          : {
              x: from.x(n ? j / n : 1),
              y: from.y(l, i, v),
              w: 0,
            },
      ),
    );
    c.strokeStyle = c.shadowColor = l.color;
    c.shadowBlur = 7;
    c.lineWidth = 1.7;
    c.stroke();
  }
  c.restore();
}
export function paint(canvas, g, lanes, selected, focus, previous = null, blend = 1, layer = false) {
  const c = surface(canvas, g);
  if (!c) return;
  if (!layer) grid(c, g);
  const from = previous && blend < 1 ? geometry(g.width, g.height, previous) : null;
  if (from) depart(c, from, previous, lanes, blend);
  for (const [i, l] of lanes.entries()) {
    const oldIndex = from ? previous.findIndex((o) => o.asset.id === l.asset.id) : -1;
    const old = previous?.[oldIndex];
    const opacity = from && !old ? blend : 1;
    const n = l.values.length - 1;
    const points = l.values.map((v, j) => {
      if (!v) return null;
      const t = n ? j / n : 1;
      let y = g.y(l, i, v);
      const prior = old && curveAt(old.values, t);
      if (prior != null) {
        const a = from.y(old, oldIndex, prior);
        y = a + (y - a) * blend;
      }
      return {
        x: g.x(t),
        y,
        w: Math.min(36, g.row * 0.24) * Math.sin(t * Math.PI) * (0.6 + 0.4 * Math.cos(t * 9 + i * 4)),
      };
    });
    const center = old ? from.mid(oldIndex) * (1 - blend) + g.mid(i) * blend : g.mid(i);
    c.save();
    c.globalAlpha = opacity;
    c.strokeStyle = '#e6dfff12';
    c.setLineDash([2, 6]);
    c.beginPath();
    c.moveTo(g.left, center);
    c.lineTo(g.right, center);
    c.stroke();
    c.setLineDash([]);
    if (focus) {
      for (const ratio of [0.12, 0.31, 0.69, 0.88]) {
        const y = g.top + ratio * g.row;
        c.strokeStyle = '#d2ccff0f';
        c.beginPath();
        c.moveTo(g.left, y);
        c.lineTo(g.right, y);
        c.stroke();
      }
    }
    const shown = points;
    const color = l.color;
    if (l.benchmark) {
      const { values, color: secondary } = l.benchmark;
      const baseline = g.y(l, i, l.values[0]);
      c.save();
      c.setLineDash([3, 5]);
      c.strokeStyle = '#e4dcff56';
      c.beginPath();
      c.moveTo(g.left, baseline);
      c.lineTo(g.right, baseline);
      c.stroke();
      const peer = values.map((v, j) => (v ? { x: g.x(j / n), y: g.y(l, i, v), w: 0 } : null));
      trace(c, peer);
      c.setLineDash([7, 4]);
      c.strokeStyle = secondary;
      c.lineWidth = 1.8;
      c.shadowColor = secondary;
      c.shadowBlur = 6;
      c.stroke();
      const tip = peer[n];
      if (tip && !layer) {
        c.beginPath();
        c.arc(tip.x, tip.y, 3.5, 0, Math.PI * 2);
        c.fillStyle = secondary;
        c.fill();
      }
      c.restore();
    }
    const row = old ? from.row * (1 - blend) + g.row * blend : g.row;
    const base = center + row / 2;
    const fade = c.createLinearGradient(0, base - row, 0, base);
    fade.addColorStop(0, color + '47');
    fade.addColorStop(0.65, color + '13');
    fade.addColorStop(1, color + '00');
    trace(c, shown, 0, base);
    c.fillStyle = fade;
    c.fill();
    c.globalCompositeOperation = 'lighter';
    // Faint filaments form a tapered halo along the measured center line.
    if (!focus) {
      for (let r = 1; r <= 10; r++) {
        c.globalAlpha = (1 - r / 12) * 0.19 * opacity;
        trace(c, shown, r / 10);
        c.lineWidth = 0.75;
        c.strokeStyle = color;
        c.stroke();
      }
    }
    const strength = opacity * (l.asset.symbol === selected ? 1 : 0.77);
    const weight = 1.3 + l.weight * 1.15;
    trace(c, shown);
    const edge = c.createLinearGradient(g.left, 0, g.right, 0);
    edge.addColorStop(0, color + 'ac');
    edge.addColorStop(0.58, color);
    edge.addColorStop(0.94, color);
    edge.addColorStop(1, '#f8f7ff');
    for (const [thickness, alpha] of [
      [17, 0.022],
      [9, 0.048],
      [5, 0.08],
      [weight, 0.94],
    ]) {
      c.lineWidth = thickness;
      c.strokeStyle = thickness > 3 ? color : edge;
      c.globalAlpha = alpha * strength * (thickness > 3 ? 0.6 + l.energy : 1);
      c.stroke();
    }
    c.globalAlpha = 0.38 * strength;
    c.lineWidth = 0.65;
    c.strokeStyle = '#ffffff';
    c.stroke();
    c.globalAlpha = opacity;
    for (let j = 0; j < shown.length; j++) {
      const p = shown[j];
      if (!p) continue;
      if (!shown[j - 1] && !shown[j + 1]) {
        c.fillStyle = color;
        c.beginPath();
        c.arc(p.x, p.y, 2, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (shown[n] && !layer) head(c, g, l, shown[n], center);
    c.restore();
  }
}

// Cache the expensive strokes once. Clipping a complete curve also prevents the
// last segment from changing shape as the next price comes into view.
export function replayRenderer(canvas, g, lanes, selected, focus) {
  const layer = document.createElement('canvas');
  paint(layer, g, lanes, selected, focus, null, 1, true);
  return (fraction) => {
    const c = surface(canvas, g);
    if (!c) return;
    grid(c, g);
    const x = g.x(fraction);
    c.save();
    c.beginPath();
    c.rect(0, 0, x, g.height);
    c.clip();
    c.drawImage(layer, 0, 0, g.width, g.height);
    const light = c.createLinearGradient(x - 90, 0, x, 0);
    light.addColorStop(0, '#9282ff00');
    light.addColorStop(1, '#b69afe18');
    c.fillStyle = light;
    c.fillRect(x - 90, 0, 90, g.height);
    c.restore();
    for (const [i, l] of lanes.entries()) {
      const v = curveAt(l.values, fraction);
      if (v !== null) head(c, g, l, { x, y: g.y(l, i, v) }, g.mid(i), false);
      if (l.benchmark) {
        const peer = curveAt(l.benchmark.values, fraction);
        if (peer == null) continue;
        c.fillStyle = l.benchmark.color;
        c.beginPath();
        c.arc(x, g.y(l, i, peer), 3.5, 0, Math.PI * 2);
        c.fill();
      }
    }
  };
}

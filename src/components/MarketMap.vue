<template>
  <div ref="host" class="market-map" data-testid="market-map">
    <canvas
      ref="canvasRef" role="img" aria-label="Assets by 24-hour momentum and volume. Use the Focus asset selector or Discover to select a token."
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @pointerleave="onLeave"
      @wheel.prevent="onWheel"
      @dblclick="onDoubleClick"
    ></canvas>

    <div class="caption cap-x">← 24h momentum →</div>
    <div class="caption cap-y">↑ Volume</div>
    <div class="zoom" role="group" aria-label="Radar zoom">
      <button aria-label="Zoom out" @click="zoom(0.8)"><Minus :size="14" /></button>
      <button :aria-label="'Reset view '+zoomLabel" data-hint="Reset view" @click="reset">{{ zoomLabel }}</button>
      <button aria-label="Zoom in" @click="zoom(1.25)"><Plus :size="14" /></button>
    </div>

    <div
      v-if="hovered"
      class="tooltip"
      :style="{
        left: 'clamp(100px, ' + hovered.screenX + 'px, 100% - 100px)',
        top: (hovered.screenY > 150 ? hovered.screenY - 136 : hovered.screenY + 30) + 'px',
      }"
    >
      <b>{{ hovered.symbol }}</b>
      <span>{{ hovered.name }}</span>
      <span>{{ price(hovered.price) }} · {{ pct(hovered.change24h) }}</span>
      <span
        >score {{ hovered.score?.toFixed(1) ?? '--'
        }}<template v-if="Number.isFinite(hovered.rvol)">
          · RVOL {{ hovered.rvol.toFixed(2) }}×</template
        ></span
      >
      <em>{{ sectorOf(hovered) }}</em>
    </div>

    <p v-if="!assets.length" class="empty">No visible assets. Check your market selection.</p>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { Minus, Plus } from 'lucide-vue-next';
import { setPointAnchor, pointAnchors, bumpLayout } from '../rover.js';
import { sectorOf } from '../sectors.js';
import { icons } from '../icons.js';
import { prefs } from '../presence.js';

const props = defineProps({
  assets: { type: Array, default: () => [] },
  events: { type: Array, default: () => [] },
  focusedSymbol: { type: String, default: null },
});
const emit = defineEmits(['select']);

const host = ref(null);
const canvasRef = ref(null);
let ctx = null;
let frame = 0;
let width = 0;
let height = 0;
const nodes = shallowRef([]);
const labels = [];
const hovered = ref(null);
const camera = ref({ scale: 1, x: 0, y: 0 });
let drag = null;

const zoomLabel = computed(() => `${camera.value.scale.toFixed(1)}×`);

const eventBySymbol = computed(() => {
  const map = new Map();
  for (const event of props.events) {
    const current = map.get(event.symbol);
    if (!current || event.quality > current.quality) map.set(event.symbol, event);
  }
  return map;
});

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

function layout() {
  const list = props.assets ?? [];
  const events = eventBySymbol.value;
  const compact = list.length <= 10;
  const padX = Math.min(width * 0.16, compact ? 78 : 46);
  const padY = Math.min(height * 0.22, compact ? 67 : 45);
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2 - 22);
  const density = clamp(Math.sqrt((width * height) / Math.max(1, list.length)) / 74, 0.68, 1.16);

  const byMomentum = [...list].sort((a, b) => (Number(a.change24h) || 0) - (Number(b.change24h) || 0));
  const byVolume = [...list].sort((a, b) => (Number(a.volume24h) || 0) - (Number(b.volume24h) || 0));
  const rankMomentum = new Map(
    byMomentum.map((a, i) => [a.symbol, list.length === 1 ? 0.5 : i / (list.length - 1)]),
  );
  const rankVolume = new Map(
    byVolume.map((a, i) => [a.symbol, list.length === 1 ? 0.5 : i / (list.length - 1)]),
  );

  const laid = list.map((asset) => {
    const anchorX = padX + (rankMomentum.get(asset.symbol) ?? 0.5) * innerW;
    const anchorY = padY + (1 - (rankVolume.get(asset.symbol) ?? 0.5)) * innerH;
    const event = events.get(asset.symbol) ?? null;
    const cap = Number.isFinite(asset.marketCap) ? asset.marketCap : 0;
    const radius =
      density * ((compact ? 16 : 8) + clamp(Math.log10(1 + cap / 1e7) * 2, 0, 9) + (event ? 1 : 0));
    return { ...asset, anchorX, anchorY, x: anchorX, y: anchorY, radius, event };
  });

  // Soft collision relaxation: keeps the semantic rank axes but stops clustering.
  for (let iteration = 0; iteration < 65; iteration++) {
    for (let i = 0; i < laid.length; i++) {
      for (let j = i + 1; j < laid.length; j++) {
        const a = laid[i];
        const b = laid[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        const minDistance = a.radius + b.radius + (compact ? 36 : 13) * density;
        if (distance === 0) {
          dx = 0.5;
          dy = 0.5;
          distance = 0.7;
        }
        if (distance < minDistance) {
          const push = ((minDistance - distance) / distance) * 0.5;
          a.x -= dx * push;
          a.y -= dy * push;
          b.x += dx * push;
          b.y += dy * push;
        }
      }
    }
    for (const node of laid) {
      node.x += (node.anchorX - node.x) * 0.014;
      node.y += (node.anchorY - node.y) * 0.014;
      node.x = clamp(node.x, 30, Math.max(30, width - 30));
      node.y = clamp(node.y, 40, Math.max(40, height - 55));
    }
  }

  clearAnchors();
  nodes.value = laid;
  hovered.value = null;
  scheduleDraw();
}

function clearAnchors() {
  for (const node of nodes.value) pointAnchors.delete(`asset:${node.symbol}`);
}

function resize() {
  const canvas = canvasRef.value;
  const rect = host.value.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (width !== rect.width || height !== rect.height) reset();
  width = rect.width;
  height = rect.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  layout();
}

const pictures = new Map();
function logo(symbol) {
  const src = icons[symbol];
  if (!src) return;
  if (pictures.get(symbol)?.src !== src) {
    const img = new Image();
    img.onload = scheduleDraw;
    img.src = src;
    pictures.set(symbol, img);
  }
  return pictures.get(symbol);
}
function scheduleDraw() {
  if (!frame && canvasRef.value) frame = requestAnimationFrame(draw);
}
function circle(x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
}
function draw() {
  frame = 0;
  if (!ctx || !canvasRef.value) return;
  ctx.clearRect(0, 0, width, height);
  const styles = getComputedStyle(host.value);
  const color = (name) => styles.getPropertyValue('--' + name).trim();
  const signal = color('signal'),
    gain = color('gain'),
    loss = color('loss');
  const { scale, x: dx, y: dy } = camera.value;
  const centerX = (width / 2) * scale + dx,
    centerY = ((height - 22) / 2) * scale + dy;
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#b4dbff10';
  for (let i = 1; i <= 5; i++) {
    circle(centerX, centerY, i * Math.max(width, height) * 0.13 * scale);
    ctx.stroke();
  }
  const active = props.focusedSymbol;
  const points = nodes.value
    .map((n) => ({
      ...n,
      x: n.x * scale + dx,
      y: n.y * scale + dy,
      r: n.radius * Math.sqrt(scale) + (n.symbol === active ? 3 : 0),
      priority:
        n.symbol === active
          ? Infinity
          : hovered.value?.symbol === n.symbol
            ? 1e6
            : n.radius + (n.event ? 3 : 0),
    }))
    .filter((p) => p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height)
    .sort((a, b) => a.priority - b.priority);
  const selected = points.find((n) => n.symbol === active);
  if (selected) {
    ctx.save();
    ctx.strokeStyle = signal;
    ctx.globalAlpha = 0.4;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(0, selected.y);
    ctx.lineTo(width, selected.y);
    ctx.moveTo(selected.x, 0);
    ctx.lineTo(selected.x, height);
    ctx.stroke();
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const occupied = [];
  for (const p of points) {
    const { x, y, r, symbol } = p;
    const accent =
      symbol === active ? signal : !Number.isFinite(p.change24h) ? '#9caec2' : p.change24h < 0 ? loss : gain;
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = symbol === active ? 1 : 0.78;
    ctx.lineWidth = symbol === active ? 2 : 1;
    circle(x, y, r + 2);
    ctx.stroke();
    if (p.event || symbol === active || hovered.value?.symbol === symbol) {
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 6;
      circle(x, y, r + 6);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    circle(x, y, r);
    ctx.fillStyle = '#1b2a3d';
    ctx.fill();
    ctx.clip();
    const img = logo(symbol);
    if (img?.naturalWidth) ctx.drawImage(img, x - r, y - r, 2 * r, 2 * r);
    else {
      ctx.fillStyle = accent;
      ctx.font = `bold ${Math.round(r)}px system-ui`;
      ctx.fillText(symbol[0], x, y);
    }
    ctx.restore();
    occupied.push([x - r - 4, y - r - 4, x + r + 4, y + r + 4]);
  }
  labels.length = 0;
  // Reserve space for the axes and controls before placing high-priority labels.
  occupied.push([0, 0, 84, 24], [0, height - 31, width, height]);
  for (const { x, y, r, symbol, change24h } of points.reverse()) {
    const focus = symbol === active;
    const text = (focus && width > 460) || nodes.value.length <= 8 ? `${symbol}  ${pct(change24h)}` : symbol;
    ctx.font = `600 ${focus ? 12 : 11}px system-ui`;
    const half = Math.ceil(ctx.measureText(text).width / 2) + 5;
    const spots = [
      [clamp(x, half + 3, width - half - 3), y + r + 16],
      [clamp(x, half + 3, width - half - 3), y - r - 16],
      [x + r + half + 6, y],
      [x - r - half - 6, y],
    ];
    const spot = spots.find(
      ([a, b]) =>
        a - half > 0 &&
        a + half < width &&
        b > 10 &&
        b < height - 10 &&
        !occupied.some(
          ([l, t, right, bottom]) => a + half > l && a - half < right && b + 10 > t && b - 10 < bottom,
        ),
    );
    if (!spot && !focus) continue;
    const [a, b] = spot ?? [clamp(x, half, width - half), y > height / 2 ? y - r - 16 : y + r + 16];
    occupied.push([a - half, b - 10, a + half, b + 10]);
    ctx.fillStyle = focus ? signal : '#0a111de6';
    ctx.beginPath();
    ctx.roundRect(a - half, b - 9, half * 2, 18, 5);
    ctx.fill();
    ctx.fillStyle = focus ? '#080d14' : '#d8e2ee';
    ctx.fillText(text, a, b);
    labels.push({ symbol, x: a, y: b, half });
  }
  publishAnchors();
}

const toWorld = (clientX, clientY) => {
  const rect = canvasRef.value.getBoundingClientRect();
  return {
    x: (clientX - rect.left - camera.value.x) / camera.value.scale,
    y: (clientY - rect.top - camera.value.y) / camera.value.scale,
  };
};

function hitTest(clientX, clientY) {
  const point = toWorld(clientX, clientY);
  const { x, y, scale } = camera.value;
  const label = labels.find(
    (l) => Math.abs(point.x * scale + x - l.x) <= l.half && Math.abs(point.y * scale + y - l.y) <= 10,
  );
  if (label) return nodes.value.find((n) => n.symbol === label.symbol);
  let best = null;
  let bestDistance = Infinity;
  for (const node of nodes.value) {
    const distance = Math.hypot(node.x - point.x, node.y - point.y);
    if (
      distance < bestDistance &&
      distance * camera.value.scale <= Math.max(16, node.radius * Math.sqrt(camera.value.scale) + 5)
    ) {
      best = node;
      bestDistance = distance;
    }
  }
  return best;
}

function onDown(event) {
  if (event.button !== 0) return;
  drag = {
    startX: event.clientX,
    startY: event.clientY,
    originX: camera.value.x,
    originY: camera.value.y,
    moved: false,
    node: hitTest(event.clientX, event.clientY),
  };
  canvasRef.value.setPointerCapture(event.pointerId);
  canvasRef.value.style.cursor = 'grabbing';
}

function onMove(event) {
  if (drag) {
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved) {
      hovered.value = null;
      camera.value = {
        ...camera.value,
        x: clamp(drag.originX + dx, width * (0.2 - camera.value.scale), width * 0.8),
        y: clamp(drag.originY + dy, height * (0.2 - camera.value.scale), height * 0.8),
      };
      return;
    }
  }
  const node = hitTest(event.clientX, event.clientY);
  if (node) {
    hovered.value = {
      ...node,
      screenX: node.x * camera.value.scale + camera.value.x,
      screenY: node.y * camera.value.scale + camera.value.y,
    };
    if (!drag) canvasRef.value.style.cursor = 'pointer';
  } else {
    hovered.value = null;
    if (!drag) canvasRef.value.style.cursor = 'grab';
  }
}

function onUp(event) {
  if (!drag) return;
  const wasClick = !drag.moved && event.type !== 'pointercancel';
  const node = drag.node;
  drag = null;
  canvasRef.value.style.cursor = 'grab';
  if (event.pointerType === 'touch') onLeave();
  if (wasClick && node) emit('select', node.symbol);
}

function onLeave() {
  hovered.value = null;
  if (canvasRef.value) canvasRef.value.style.cursor = 'grab';
}

function onWheel(event) {
  const rect = canvasRef.value.getBoundingClientRect();
  const cursorX = event.clientX - rect.left;
  const cursorY = event.clientY - rect.top;
  zoom(Math.exp(-event.deltaY * 0.0012), cursorX, cursorY);
}
function reset() {
  camera.value = { scale: 1, x: 0, y: 0 };
}
function zoom(factor, cursorX = width / 2, cursorY = height / 2) {
  hovered.value = null;
  const previous = camera.value;
  const nextScale = clamp(previous.scale * factor, 0.7, 5);
  if (nextScale === previous.scale) return;
  const worldX = (cursorX - previous.x) / previous.scale;
  const worldY = (cursorY - previous.y) / previous.scale;
  camera.value = {
    scale: nextScale,
    x: cursorX - worldX * nextScale,
    y: cursorY - worldY * nextScale,
  };
}

function onDoubleClick(event) {
  const node = hitTest(event.clientX, event.clientY);
  if (!node) return reset();
  const scale = Math.min(5, camera.value.scale * 1.6);
  camera.value = { scale, x: width / 2 - node.x * scale, y: height / 2 - node.y * scale };
}

function publishAnchors() {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const { scale, x: camX, y: camY } = camera.value;
  for (const node of nodes.value) {
    setPointAnchor(`asset:${node.symbol}`, {
      x: rect.left + node.x * scale + camX,
      y: rect.top + node.y * scale + camY,
    });
  }
  bumpLayout();
}

let observer = null;
onMounted(() => {
  observer = new ResizeObserver(resize);
  observer.observe(host.value);
});
onUnmounted(() => {
  cancelAnimationFrame(frame);
  clearAnchors();
  observer?.disconnect();
});

watch(() => [props.assets, props.events], layout);
watch(
  () => props.focusedSymbol,
  (symbol) => {
    const node = nodes.value.find((n) => n.symbol === symbol);
    const { x, y, scale } = camera.value;
    if (
      node &&
      (node.x * scale + x < 24 ||
        node.x * scale + x > width - 24 ||
        node.y * scale + y < 24 ||
        node.y * scale + y > height - 36)
    ) {
      camera.value = { scale, x: width / 2 - node.x * scale, y: height / 2 - node.y * scale };
    }
    scheduleDraw();
  },
);
watch([camera, () => hovered.value?.symbol, () => prefs.value.color], scheduleDraw, { flush: 'post' });
watch(icons, scheduleDraw);

const price = (value) =>
  !Number.isFinite(value) ? '--' : value >= 1 ? `$${value.toFixed(2)}` : `$${value.toPrecision(4)}`;
const pct = (value) => (Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(2)}%` : '--');
</script>

<style scoped>
.market-map {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background:
    radial-gradient(ellipse at center, #13233865, transparent 78%),
    radial-gradient(#93b7de22 0.8px, transparent 1px) center/22px 22px,
    var(--night);
}
canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: grab;
}
.caption {
  position: absolute;
  font: 11px var(--ui);
  color: var(--muted);
  pointer-events: none;
}
.cap-x {
  left: 14px;
  bottom: 12px;
}
.cap-y {
  left: 14px;
  top: 6px;
}
.zoom {
  position: absolute;
  right: 14px;
  bottom: 5px;
  display: flex;
  align-items: center;
  border-radius: 8px;
  background: var(--panel);
  border: 1px solid var(--line);
}
.zoom button {
  display: grid;
  place-items: center;
  height: 29px;
  min-width: 30px;
  font: 11px var(--font-mono);
  border: none;
  background: none;
  color: var(--muted);
  cursor: pointer;
}
.zoom button:hover {
  color: var(--signal);
}
.tooltip {
  position: absolute;
  transform: translateX(-50%);
  width: 184px;
  overflow: hidden;
  border-radius: 10px;
  display: grid;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  background: var(--panel);
  box-shadow: var(--depth-panel);
  font-size: 11px;
  line-height: 1.4;
  color: var(--muted);
  pointer-events: none;
  white-space: nowrap;
  z-index: 5;
}
.tooltip b {
  font-size: 10px;
  letter-spacing: 0.1em;
  color: var(--brand-ink);
}
.tooltip em {
  font-style: normal;
  font-size: 8px;
  letter-spacing: 0.14em;
  color: var(--dim);
}
.tooltip span {
  color: var(--muted);
}
.empty {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  margin: 0;
  font-size: 10px;
  letter-spacing: 0.14em;
  color: var(--dim);
}
</style>

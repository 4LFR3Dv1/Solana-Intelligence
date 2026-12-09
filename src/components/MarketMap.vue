<template>
  <div ref="host" class="market-map" data-testid="market-map">
    <canvas
      ref="canvasRef"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @pointerleave="onLeave"
      @wheel.prevent="onWheel"
      @dblclick="onDoubleClick"
    ></canvas>

    <div class="caption cap-x">less momentum · 24h · more momentum</div>
    <div class="caption cap-y">higher volume ↑</div>
    <div class="zoom">{{ zoomLabel }}</div>

    <div v-if="hovered" class="tooltip" :style="{ left: hovered.screenX + 'px', top: hovered.screenY + 'px' }">
      <b>{{ hovered.symbol }}</b>
      <span>{{ hovered.name }}</span>
      <span>{{ price(hovered.price) }} · {{ pct(hovered.change24h) }}</span>
      <span>score {{ hovered.score?.toFixed(1) ?? '--' }}<template v-if="Number.isFinite(hovered.rvol)"> · RVOL {{ hovered.rvol.toFixed(2) }}×</template></span>
      <em>{{ sectorOf(hovered) }}</em>
    </div>

    <p v-if="!assets.length" class="empty">Waiting for the market…</p>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { setPointAnchor } from '../rover.js';
import { SECTOR_COLORS, sectorOf } from '../sectors.js';

const props = defineProps({
  assets: { type: Array, default: () => [] },
  events: { type: Array, default: () => [] },
  focusedSymbol: { type: String, default: null },
});
const emit = defineEmits(['select', 'focus-vector']);

const host = ref(null);
const canvasRef = ref(null);
let ctx = null;
let frame = 0;
let width = 0;
let height = 0;
let started = 0;

/** Stable per-symbol phase so breathing never syncs into a mechanical blink. */
const hash = (text) => {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0) / 4294967295;
};

const nodes = ref([]);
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
  const padX = 90;
  const padY = 80;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);

  const byMomentum = [...list].sort((a, b) => (Number(a.change24h) || 0) - (Number(b.change24h) || 0));
  const byVolume = [...list].sort((a, b) => (Number(a.volume24h) || 0) - (Number(b.volume24h) || 0));
  const rankMomentum = new Map(byMomentum.map((a, i) => [a.symbol, i / Math.max(1, list.length - 1)]));
  const rankVolume = new Map(byVolume.map((a, i) => [a.symbol, i / Math.max(1, list.length - 1)]));

  const laid = list.map(asset => {
    const anchorX = padX + (rankMomentum.get(asset.symbol) ?? 0.5) * innerW;
    const anchorY = padY + (1 - (rankVolume.get(asset.symbol) ?? 0.5)) * innerH;
    const event = events.get(asset.symbol) ?? null;
    const cap = Number.isFinite(asset.marketCap) ? asset.marketCap : 0;
    const radius = clamp(2.2 + Math.sqrt(cap / 1e9) * 0.7, 2.2, 7) + (event ? 1.4 : 0);
    return { ...asset, sector: sectorOf(asset), anchorX, anchorY, x: anchorX, y: anchorY, radius, event, phase: hash(asset.symbol) * Math.PI * 2 };
  });

  // Soft collision relaxation: keeps the semantic rank axes but stops clustering.
  for (let iteration = 0; iteration < 240; iteration++) {
    for (let i = 0; i < laid.length; i++) {
      for (let j = i + 1; j < laid.length; j++) {
        const a = laid[i];
        const b = laid[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        const minDistance = a.radius + b.radius + 26;
        if (distance === 0) { dx = 0.5; dy = 0.5; distance = 0.7; }
        if (distance < minDistance) {
          const push = ((minDistance - distance) / distance) * 0.5;
          a.x -= dx * push; a.y -= dy * push;
          b.x += dx * push; b.y += dy * push;
        }
      }
    }
    for (const node of laid) {
      node.x += (node.anchorX - node.x) * 0.014;
      node.y += (node.anchorY - node.y) * 0.014;
      node.x = clamp(node.x, 30, Math.max(30, width - 30));
      node.y = clamp(node.y, 40, Math.max(40, height - 40));
    }
  }

  nodes.value = laid;
}

let stars = [];
function seedStars() {
  stars = Array.from({ length: 420 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: Math.random() * 1.2 + 0.25,
    phase: Math.random() * Math.PI * 2,
    speed: 0.25 + Math.random() * 0.9,
  }));
}

function resize() {
  const element = host.value;
  const canvas = canvasRef.value;
  if (!element || !canvas) return;
  const rect = element.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = rect.width;
  height = rect.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!stars.length) seedStars();
  layout();
}

const color = node => {
  if (!node.event) return `rgba(${SECTOR_COLORS[node.sector] ?? SECTOR_COLORS.other},`;
  return node.event.type === 'volume_surge' ? 'rgba(183,255,95,' : 'rgba(246,189,96,';
};

function drawGalaxy(t) {
  ctx.fillStyle = '#02070c';
  ctx.fillRect(0, 0, width, height);

  const nebulas = [
    { x: width * 0.22, y: height * 0.28, r: Math.max(width, height) * 0.55, rgb: '76,58,120', a: 0.12 },
    { x: width * 0.78, y: height * 0.68, r: Math.max(width, height) * 0.5, rgb: '28,86,110', a: 0.1 },
    { x: width * 0.55, y: height * 0.15, r: Math.max(width, height) * 0.35, rgb: '40,70,120', a: 0.07 },
  ];
  for (const nebula of nebulas) {
    const g = ctx.createRadialGradient(nebula.x, nebula.y, 0, nebula.x, nebula.y, nebula.r);
    g.addColorStop(0, `rgba(${nebula.rgb},${nebula.a})`);
    g.addColorStop(1, `rgba(${nebula.rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  const px = camera.value.x * 0.06;
  const py = camera.value.y * 0.06;
  for (const star of stars) {
    const alpha = 0.12 + 0.35 * (0.5 + 0.5 * Math.sin(t * star.speed + star.phase));
    ctx.fillStyle = `rgba(226,238,250,${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(star.x * width + px, star.y * height + py, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHalos(t) {
  const groups = new Map();
  for (const node of nodes.value) {
    if (node.sector === 'other') continue;
    if (!groups.has(node.sector)) groups.set(node.sector, []);
    groups.get(node.sector).push(node);
  }
  for (const [sector, members] of groups) {
    if (members.length < 2) continue;
    const cx = members.reduce((sum, n) => sum + n.anchorX, 0) / members.length;
    const cy = members.reduce((sum, n) => sum + n.anchorY, 0) / members.length;
    const radius = Math.max(...members.map(n => Math.hypot(n.anchorX - cx, n.anchorY - cy))) + 55;
    const rgb = SECTOR_COLORS[sector] ?? SECTOR_COLORS.other;
    const pulse = 0.085 + 0.02 * Math.sin(t * 0.5 + cx * 0.01);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    g.addColorStop(0, `rgba(${rgb},${pulse.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(${rgb},${(pulse * 0.5).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function draw(time) {
  if (!ctx) { frame = requestAnimationFrame(draw); return; }
  if (!started) started = time;
  const t = (time - started) / 1000;
  const { scale, x: camX, y: camY } = camera.value;

  drawGalaxy(t);

  ctx.save();
  ctx.translate(camX, camY);
  ctx.scale(scale, scale);
  drawHalos(t);

  for (const node of nodes.value) {
    const isFocus = node.symbol === props.focusedSymbol;
    const isHover = hovered.value?.symbol === node.symbol;
    const speed = node.event ? 2.6 : 0.7;
    const breath = Math.sin(t * speed + node.phase) * (node.event ? 1.4 : 0.6);
    const driftX = Math.sin(t * 0.22 + node.phase) * 4;
    const driftY = Math.cos(t * 0.19 + node.phase * 1.3) * 3;
    node.x += (node.anchorX + driftX - node.x) * 0.02;
    node.y += (node.anchorY + driftY - node.y) * 0.02;
    const radius = node.radius + breath + (isFocus ? 2.2 : 0);

    if (node.event) {
      const halo = ((t * 0.55 + node.phase) % 1);
      ctx.beginPath();
      ctx.strokeStyle = `${color(node)}${(0.32 * (1 - halo)).toFixed(3)})`;
      ctx.lineWidth = 1 / scale;
      ctx.arc(node.x, node.y, radius + halo * 26, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.fillStyle = `${color(node)}${node.event ? 0.95 : 0.5})`;
    ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
    ctx.fill();

    if (node.event || isFocus || isHover) {
      ctx.beginPath();
      ctx.strokeStyle = isFocus ? 'rgba(234,242,239,.9)' : `${color(node)}0.9)`;
      ctx.lineWidth = (isFocus ? 1.4 : 1) / scale;
      ctx.arc(node.x, node.y, radius + (isFocus ? 6 : 3.5), 0, Math.PI * 2);
      ctx.stroke();
    }

    if (node.event || isFocus) {
      ctx.fillStyle = isFocus ? 'rgba(234,242,239,.85)' : 'rgba(156,181,166,.66)';
      ctx.font = `${(isFocus ? 10 : 9) / scale}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(node.symbol, node.x, node.y + radius + 6);
    }
  }

  ctx.restore();
  frame = requestAnimationFrame(draw);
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
  let best = null;
  let bestDistance = 20 / camera.value.scale;
  for (const node of nodes.value) {
    const distance = Math.hypot(node.x - point.x, node.y - point.y);
    if (distance < bestDistance) { best = node; bestDistance = distance; }
  }
  return best;
}

function onDown(event) {
  if (event.button !== 0) return;
  const rect = canvasRef.value.getBoundingClientRect();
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
      camera.value = {
        ...camera.value,
        x: clamp(drag.originX + dx, -width * camera.value.scale * 0.5, width * camera.value.scale * 0.5),
        y: clamp(drag.originY + dy, -height * camera.value.scale * 0.5, height * camera.value.scale * 0.5),
      };
      return;
    }
  }
  const node = hitTest(event.clientX, event.clientY);
  if (node) {
    const rect = canvasRef.value.getBoundingClientRect();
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
  const wasClick = !drag.moved;
  const node = drag.node;
  drag = null;
  canvasRef.value.style.cursor = 'grab';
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
  const previous = camera.value;
  const nextScale = clamp(previous.scale * Math.exp(-event.deltaY * 0.0012), 0.7, 5);
  if (nextScale === previous.scale) return;
  const worldX = (cursorX - previous.x) / previous.scale;
  const worldY = (cursorY - previous.y) / previous.scale;
  camera.value = {
    scale: nextScale,
    x: cursorX - worldX * nextScale,
    y: cursorY - worldY * nextScale,
  };
  requestAnimationFrame(publishAnchors);
}

function onDoubleClick(event) {
  const node = hitTest(event.clientX, event.clientY);
  if (!node) {
    camera.value = { scale: 1, x: 0, y: 0 };
    return;
  }
  camera.value = { scale: Math.min(3, camera.value.scale * 1.6), x: 0, y: 0 };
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
  const focused = nodes.value.find(node => node.symbol === props.focusedSymbol);
  if (focused) {
    emit('focus-vector', {
      symbol: focused.symbol,
      x: clamp(((focused.x * scale + camX) - width / 2) / (width / 2), -1, 1),
      y: clamp(((focused.y * scale + camY) - height / 2) / (height / 2), -1, 1),
    });
  }
}

let observer = null;
onMounted(() => {
  resize();
  observer = new ResizeObserver(() => { resize(); publishAnchors(); });
  if (host.value) observer.observe(host.value);
  frame = requestAnimationFrame(draw);
  setTimeout(publishAnchors, 150);
  if (canvasRef.value) canvasRef.value.style.cursor = 'grab';
});
onUnmounted(() => {
  cancelAnimationFrame(frame);
  observer?.disconnect();
});

watch(() => [props.assets, props.events, props.focusedSymbol], () => {
  layout();
  requestAnimationFrame(publishAnchors);
});
watch(camera, () => requestAnimationFrame(publishAnchors), { deep: true });

const price = value => !Number.isFinite(value) ? '--' : value >= 1 ? `$${value.toFixed(2)}` : `$${value.toPrecision(4)}`;
const pct = value => Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(2)}%` : '--';
</script>

<style scoped>
.market-map{position:absolute;inset:0;overflow:hidden;background:#02070c}
canvas{display:block;width:100%;height:100%;touch-action:none}
.caption{position:absolute;font-size:8px;letter-spacing:.18em;text-transform:uppercase;color:var(--dim);pointer-events:none}
.cap-x{left:50%;bottom:14px;transform:translateX(-50%)}
.cap-y{left:14px;top:14px}
.zoom{position:absolute;right:16px;bottom:14px;font-size:9px;letter-spacing:.12em;color:var(--dim);pointer-events:none}
.tooltip{position:absolute;transform:translate(-50%,-140%);display:grid;gap:2px;padding:8px 10px;border:1px solid var(--line);background:var(--panel);box-shadow:var(--depth-panel);font-size:9px;line-height:1.4;color:var(--muted);pointer-events:none;white-space:nowrap;z-index:5}
.tooltip b{font-size:10px;letter-spacing:.1em;color:var(--brand-ink)}
.tooltip em{font-style:normal;font-size:8px;letter-spacing:.14em;color:var(--dim)}
.tooltip span{color:var(--muted)}
.empty{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);margin:0;font-size:10px;letter-spacing:.14em;color:var(--dim)}
</style>

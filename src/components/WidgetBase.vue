<template>
  <section
    ref="panel"
    class="widget"
    :data-widget="widgetId"
    :data-xenos-anchor="'panel:' + widgetId"
    :style="position"
  >
    <header
      @pointerdown="start"
      @pointermove="move"
      @pointerup="stop"
      @pointercancel="stop"
      @lostpointercapture="stop"
    >
      <span>{{ title }}</span
      ><button type="button" @pointerdown.stop @click="$emit('close')" :aria-label="'Close ' + title">
        ×
      </button>
    </header>
    <div class="widget-body"><slot /></div>
  </section>
</template>
<script setup>
import { prefs, updateWidget } from '../presence.js';
import { watch } from 'vue';
import { ref, computed, onMounted, onUnmounted } from 'vue';
const props = defineProps({
  title: { type: String, required: true },
  widgetId: { type: String, required: true },
  initialX: { type: Number, default: 20 },
  initialY: { type: Number, default: 200 },
  anchor: { type: String, default: 'left' },
});
defineEmits(['close']);
const panel = ref(null),
  x = ref(null),
  y = ref(null);
let drag = null;
const position = computed(() => ({
  left: x.value === null ? (props.anchor === 'left' ? props.initialX + 'px' : 'auto') : x.value + 'px',
  right: x.value === null && props.anchor === 'right' ? props.initialX + 'px' : 'auto',
  top: (y.value ?? props.initialY) + 'px',
}));
function clamp(px, py) {
  const el = panel.value,
    parent = el?.parentElement;
  if (!parent || !el) return;
  const rect = parent.getBoundingClientRect();
  x.value = Math.max(0, Math.min(rect.width - el.offsetWidth, px));
  y.value = Math.max(0, Math.min(rect.height - el.offsetHeight, py));
}
function start(e) {
  if (e.pointerType === 'touch' || e.button !== 0 || matchMedia('(max-width: 900px)').matches) return;
  const el = panel.value,
    rect = el.parentElement.getBoundingClientRect(),
    box = el.getBoundingClientRect();
  drag = { id: e.pointerId, cx: e.clientX, cy: e.clientY, x: box.left - rect.left, y: box.top - rect.top };
  e.currentTarget.setPointerCapture(e.pointerId);
  e.preventDefault();
}
function move(e) {
  if (drag?.id === e.pointerId) clamp(drag.x + e.clientX - drag.cx, drag.y + e.clientY - drag.cy);
}
function stop(e) {
  if (drag?.id === e.pointerId) {
    drag = null;
    const el = panel.value,
      host = el.parentElement;
    if (x.value !== null)
      updateWidget(props.widgetId, x.value / host.clientWidth, y.value / host.clientHeight);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }
}

let observer;
function restore() {
  const p = prefs.value.positions[props.widgetId],
    host = panel.value?.parentElement;
  if (!host || drag) return;
  if (p) clamp(p.x * host.clientWidth, p.y * host.clientHeight);
  else {
    x.value = null;
    y.value = null;
  }
}
watch(() => prefs.value.positions, restore);
onMounted(() => {
  observer = new ResizeObserver(restore);
  observer.observe(panel.value.parentElement);
  restore();
});
onUnmounted(() => observer.disconnect());
</script>
<style scoped>
.widget {
  position: absolute;
  width: 200px;
  box-sizing: border-box;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 2px;
  padding: 12px;
  color: var(--ink);
  pointer-events: auto;
  box-shadow: var(--depth-panel);
  font: 11px/1.5 var(--font-mono);
  backdrop-filter: blur(10px);
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 380px);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: grab;
  touch-action: none;
  border-bottom: 1px solid var(--line);
  padding-bottom: 8px;
  margin-bottom: 12px;
  font-size: 0.55rem;
  letter-spacing: 0.14em;
  color: var(--muted);
  text-transform: uppercase;
  flex: none;
}
.widget-body {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
}


header button {
  padding: 0 4px;
  background: transparent;
  border: 0;
  color: var(--dim);
  font-size: 12px;
  line-height: 1;
}
header button:hover {
  color: var(--signal);
}
@media (max-width: 900px) {
  .widget {
    position: relative;
    left: auto !important;
    right: auto !important;
    top: auto !important;
    flex: 0 0 min(220px, 75vw);
    scroll-snap-align: start;
    max-height: 205px;
  }
  header {
    cursor: default;
    touch-action: auto;
  }
}
</style>

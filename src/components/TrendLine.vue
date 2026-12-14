<script setup>
import { computed, ref } from 'vue';
import { usd } from '../presence.js';

const props = defineProps({ series: Array, large: Boolean, label: String });
const cursor = ref(null);
const points = computed(() => {
  const values = (props.series ?? []).filter(Number.isFinite);
  if (values.length < 2) return [];
  const low = Math.min(...values),
    high = Math.max(...values);
  return values.map((value, i) => ({
    value,
    x: (100 * i) / (values.length - 1),
    y: high === low ? 30 : 54 - (48 * (value - low)) / (high - low),
  }));
});
const line = computed(() => points.value.map((p) => p.x + ',' + p.y).join(' '));
const falling = computed(() => points.value.at(-1)?.value < points.value[0]?.value);
const selected = computed(() => points.value[cursor.value] ?? points.value.at(-1));
function inspect(e) {
  if (!props.large) return;
  const rect = e.currentTarget.getBoundingClientRect();
  cursor.value = Math.round(
    Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * (points.value.length - 1),
  );
}
</script>
<template>
  <div
    v-if="points.length"
    class="trend"
    :class="{ large, falling }"
    @pointermove="inspect"
    @pointerleave="cursor = null"
    @pointerdown="inspect"
  >
    <div v-if="large" class="trend-legend">
      <span>7D price · USD</span>
      <span
        >{{ cursor === null ? 'Last sample' : 'Sample ' + (cursor + 1) }} · {{ usd(selected.value) }}</span
      >
    </div>
    <div
      class="plot"
      role="img"
      :aria-label="label + ' over seven days, ' + usd(points[0].value) + ' to ' + usd(points.at(-1).value)"
    >
      <svg viewBox="0 0 100 60" preserveAspectRatio="none">
        <polygon :points="'0,60 ' + line + ' 100,60'" fill="currentColor" opacity=".18" />
        <polyline
          :points="line"
          fill="none"
          vector-effect="non-scaling-stroke"
          stroke="currentColor"
          stroke-linejoin="round"
          :stroke-width="large ? 1.9 : 1.3"
        />
        <path
          v-if="large && cursor !== null"
          :d="'M' + selected.x + ' 0v60'"
          vector-effect="non-scaling-stroke"
          stroke="currentColor"
          stroke-dasharray="3 3"
        />
      </svg>
      <i v-if="large" :style="{ left: selected.x + '%', top: (selected.y / 60) * 100 + '%' }"></i>
    </div>
  </div>
</template>
<style scoped>
.trend {
  color: var(--gain);
  min-width: 0;
}
.falling {
  color: var(--loss);
}
.plot {
  position: relative;
  height: 31px;
}
svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
polygon {
  mask-image: linear-gradient(black, transparent);
}
.large {
  padding: 2px 4px 12px;
}
.large .plot {
  height: 105px;
  background: repeating-linear-gradient(0deg, var(--line) 0 1px, transparent 1px 26px);
  cursor: crosshair;
}
.trend-legend {
  display: flex;
  justify-content: space-between;
  font: 10px var(--font-mono);
  color: var(--muted);
  margin: 2px 0 12px;
}
.plot i {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 5px color-mix(in srgb, currentColor 18%, transparent);
}
</style>

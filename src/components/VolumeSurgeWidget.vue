<template>
  <WidgetBase title="MARKET PULSE" widget-id="volume_surge" :initial-x="20" :initial-y="380" @close="$emit('close')">
    <div class="pulse">
      <div class="pulse-row">
        <span>Breadth</span>
        <b>{{ breadth }}%</b>
      </div>
      <div class="bar"><i :style="{ width: breadth + '%' }"></i></div>

      <div class="pulse-row">
        <span>Avg RVOL</span>
        <b>{{ averageRvol }}×</b>
      </div>
      <div class="pulse-row">
        <span>Surges</span>
        <b :class="{ hot: surges > 0 }">{{ surges }}</b>
      </div>

      <div class="divider"></div>

      <div class="pulse-row">
        <span>Top mover</span>
        <b>{{ topMover.symbol ?? '--' }} <em :class="dir(topMover.change24h)">{{ pct(topMover.change24h) }}</em></b>
      </div>
      <div class="pulse-row">
        <span>Volume leader</span>
        <b>{{ volumeLeader.symbol ?? '--' }} <em>{{ volumeShare }}%</em></b>
      </div>
      <div class="pulse-row">
        <span>Universe</span>
        <b>{{ assets.length }}</b>
      </div>
    </div>
  </WidgetBase>
</template>

<script setup>
import { computed } from 'vue';
import WidgetBase from './WidgetBase.vue';

const props = defineProps({
  opportunities: { type: Array, default: () => [] },
});
defineEmits(['close']);

const assets = computed(() => props.opportunities ?? []);
const priced = computed(() => assets.value.filter(asset => Number.isFinite(asset.change24h)));

const breadth = computed(() => {
  if (!priced.value.length) return 0;
  return Math.round((priced.value.filter(asset => asset.change24h >= 0).length / priced.value.length) * 100);
});

const deep = computed(() => assets.value.filter(asset => Number.isFinite(asset.rvol)));
const averageRvol = computed(() => {
  if (!deep.value.length) return '--';
  return (deep.value.reduce((sum, asset) => sum + asset.rvol, 0) / deep.value.length).toFixed(2);
});
const surges = computed(() => assets.value.filter(asset => Number.isFinite(asset.rvol) && asset.rvol >= 2).length);

const topMover = computed(() => {
  if (!priced.value.length) return {};
  return [...priced.value].sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))[0];
});

const volumeLeader = computed(() => {
  const list = assets.value.filter(asset => Number.isFinite(asset.volume24h));
  if (!list.length) return {};
  return [...list].sort((a, b) => b.volume24h - a.volume24h)[0];
});
const volumeShare = computed(() => {
  const total = assets.value.reduce((sum, asset) => sum + (asset.volume24h ?? 0), 0);
  if (!total || !volumeLeader.value.volume24h) return '--';
  return ((volumeLeader.value.volume24h / total) * 100).toFixed(1);
});

const pct = value => Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(2)}%` : '--';
const dir = value => ({ up: (value ?? 0) >= 0, down: (value ?? 0) < 0 });
</script>

<style scoped>
.pulse{display:flex;flex-direction:column;gap:7px}
.pulse-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.pulse-row span{font-size:.48rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.pulse-row b{font-family:var(--font-display);font-size:1rem;font-weight:400;letter-spacing:.02em;color:var(--brand-ink)}
.pulse-row b.hot{color:var(--signal)}
.pulse-row em{font-style:normal;font-family:var(--font-mono);font-size:.5rem;margin-left:4px}
.pulse-row em.up{color:var(--signal)}
.pulse-row em.down{color:var(--danger)}
.bar{height:4px;background:rgba(156,181,166,.14)}
.bar i{display:block;height:100%;background:var(--signal-soft)}
.divider{height:1px;background:var(--line);margin:3px 0}
</style>

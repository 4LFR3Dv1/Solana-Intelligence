<template>
  <aside class="watchlist">
    <header>
      <span>Watchlist</span><small>{{ assets.length }}</small>
      <button @click="sorting = (sorting + 1) % 3" :data-hint="'Sort by ' + sorts[(sorting + 1) % 3].label">
        <ArrowDownWideNarrow :size="15" />{{ sorts[sorting].label }}
      </button>
    </header>
    <ol role="presentation">
      <li
        v-for="a in ordered"
        :key="a.id"
        role="button"
        tabindex="0"
        :aria-pressed="a.symbol === selected"
        :class="{ active: a.symbol === selected }"
        :data-xenos-anchor="'asset:' + a.symbol"
        @keydown.enter="select(a)"
        @keydown.space.prevent="select(a)"
        @click="select(a)"
      >
        <img
          v-if="icons[a.symbol] && !failed[a.symbol]"
          class="icon"
          :src="icons[a.symbol]"
          alt=""
          @error="failed[a.symbol] = true"
        />
        <span v-else class="icon monogram">{{ a.symbol.slice(0, 2) }}</span>
        <span class="ticker"
          ><strong class="sym">{{ a.symbol }}</strong
          ><small>{{ a.name }}</small></span
        >
        <TrendLine :series="a.sparkline" :label="a.symbol" />
        <span class="value"
          ><strong>{{ price(a.price) }}</strong
          ><small :class="{ gain: a.change24h > 0, loss: a.change24h < 0 }">{{
            pct(a.change24h)
          }}</small></span
        >
      </li>
    </ol>
    <p v-if="!assets.length">Waiting for watchlist prices…</p>
  </aside>
</template>
<script setup>
import { computed, reactive, ref } from 'vue';
import { ArrowDownWideNarrow } from 'lucide-vue-next';
import { icons } from '../icons.js';
import { assets as market, state, dispatch } from '../state.js';
import { prefs, pct, usd } from '../presence.js';
import TrendLine from './TrendLine.vue';
const assets = computed(() =>
  market.value.filter((a) => !prefs.value.assets.length || prefs.value.assets.includes(a.id)),
);
const selected = computed(() => state.value.focus || assets.value[0]?.symbol);
const failed = reactive({});
const sorting = ref(0);
const sorts = [
  { key: 'score', label: 'Score' },
  { key: 'change24h', label: '24h' },
  { key: 'volume24h', label: 'Volume' },
];
const ordered = computed(() => {
  const key = sorts[sorting.value].key;
  return [...assets.value].sort((a, b) => (b[key] ?? -Infinity) - (a[key] ?? -Infinity));
});
function select(a) {
  dispatch({ type: 'focus_asset', symbol: a.symbol });
}
const price = (v) => (v > 0 && v < 1 ? '$' + v.toPrecision(4) : usd(v));
</script>
<style scoped>
.watchlist {
  grid-row: 2;
  grid-column: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--panel);
  overflow: hidden;
}
header {
  display: flex;
  align-items: center;
  gap: 9px;
  font: 600 15px var(--ui);
  padding: 15px 16px;
  border-bottom: 1px solid var(--line);
}
header small {
  font: 11px var(--font-mono);
  padding: 3px 6px;
  border-radius: 5px;
  background: #ffffff09;
  color: var(--muted);
}
header button {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
  background: none;
  border: none;
  padding: 4px 0;
  font: 12px var(--ui);
  margin-left: auto;
}
header button:hover {
  color: var(--signal);
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
  overflow: auto;
  overscroll-behavior: contain;
}
li {
  display: grid;
  grid-template-columns: 28px minmax(48px, 1fr) minmax(26px, 0.8fr) minmax(78px, auto);
  align-items: center;
  gap: 9px;
  padding: 14px 14px;
  min-height: 68px;
  cursor: pointer;
  border-bottom: 1px solid var(--line);
}
li:hover {
  background: #ffffff05;
}
li.active {
  box-shadow: inset 3px 0 var(--signal);
  background: color-mix(in srgb, var(--signal) 6%, transparent);
}
.icon {
  width: 28px;
  height: 28px;
  border-radius: 50%;
}
.monogram {
  display: grid;
  place-items: center;
  background: #243339;
  font-size: 11px;
}
.ticker,
.value {
  display: grid;
  gap: 4px;
}
.value {
  text-align: right;
}
strong {
  font: 500 12px var(--font-mono);
}
.sym {
  font: 600 13px var(--ui);
}
small,
p {
  font: 11px var(--ui);
  color: var(--muted);
}
.value small {
  font: 11px var(--font-mono);
}
.ticker > * {
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
}
.gain {
  color: var(--gain);
}
.loss {
  color: var(--loss);
}
p {
  padding: 0 15px;
}
@media (max-width: 900px) {
  .watchlist {
    display: none;
  }
}
</style>

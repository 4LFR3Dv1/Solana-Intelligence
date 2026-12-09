<template>
  <aside class="watchlist">
    <header>
      <span>Watchlist</span>
      <small>{{ assets.length }} assets</small>
    </header>

    <ol>
      <li
        v-for="asset in ordered"
        :key="asset.symbol"
        :class="{ active: asset.symbol === state.focus }"
        :data-xenos-anchor="'asset:' + asset.symbol"
        @click="select(asset)"
      >
        <div class="row-top">
          <img v-if="icons[asset.symbol] && !failed[asset.symbol]" class="icon" :src="icons[asset.symbol]" alt="" @error="failed[asset.symbol] = true" />
          <span v-else class="icon monogram">{{ asset.symbol.slice(0, 2) }}</span>
          <span class="sym">{{ asset.symbol }}</span>
          <span class="price">{{ price(asset.price) }}</span>
          <span class="chg" :class="{ up: (asset.change24h ?? 0) >= 0, down: (asset.change24h ?? 0) < 0 }">{{ pct(asset.change24h) }}</span>
        </div>

        <svg class="spark" viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true">
          <polyline :points="spark(asset)" />
        </svg>

        <div class="row-bot">
          <span v-if="Number.isFinite(asset.rvol)">RVOL {{ asset.rvol.toFixed(2) }}×</span>
          <span v-else>VOL {{ usd(asset.volume24h) }}</span>
          <span v-if="Number.isFinite(asset.liquidityUsd)">LIQ {{ usd(asset.liquidityUsd) }}</span>
          <span v-else>7D {{ pct(asset.change7d) }}</span>
          <span class="score">{{ asset.score?.toFixed(1) ?? '--' }}</span>
        </div>
      </li>
    </ol>
  </aside>
</template>

<script setup>
import { computed, reactive } from 'vue';
import { icons } from '../icons.js';
import { assets as assetsRef, state, dispatch } from '../state.js';

const assets = computed(() => assetsRef.value ?? []);
const failed = reactive({});
const ordered = computed(() => [...assets.value].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)));

function select(asset) {
  dispatch({ type: 'focus_asset', symbol: asset.symbol });
}

const price = value => !Number.isFinite(value) ? '--' : value >= 1 ? `$${value.toFixed(2)}` : `$${value.toPrecision(4)}`;
const pct = value => Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(2)}%` : '--';
const usd = value => !Number.isFinite(value) ? '--' : value >= 1e9 ? `$${(value / 1e9).toFixed(2)}B` : value >= 1e6 ? `$${(value / 1e6).toFixed(1)}M` : `$${Math.round(value).toLocaleString('en-US')}`;

function spark(asset) {
  const series = asset.sparkline ?? [];
  if (series.length < 2) return '';
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;
  return series.map((value, index) => {
    const x = (index / (series.length - 1)) * 100;
    const y = 20 - ((value - min) / span) * 18;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}
</script>

<style scoped>
.watchlist{grid-row:2;grid-column:1;display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--line);background:var(--panel);backdrop-filter:blur(10px)}
@media(max-width:900px){.watchlist{display:none}}
.watchlist header{display:flex;align-items:baseline;justify-content:space-between;padding:12px 14px;border-bottom:1px solid var(--line);font-size:.55rem;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.watchlist header small{color:var(--dim);font-size:.5rem}
ol{list-style:none;margin:0;padding:0;overflow-y:auto;min-height:0}
li{padding:10px 14px;border-bottom:1px solid rgba(156,181,166,.08);cursor:pointer;transition:background var(--motion-instant) linear}
li:hover{background:rgba(183,255,95,.04)}
li.active{background:rgba(183,255,95,.07);box-shadow:inset 2px 0 0 var(--signal)}
.row-top{display:flex;align-items:baseline;gap:8px}
.sym{font-size:.62rem;letter-spacing:.12em;color:var(--brand-ink)}
.icon{width:14px;height:14px;border-radius:50%;flex:none;display:inline-grid;place-items:center;object-fit:cover}
.monogram{font-size:7px;letter-spacing:0;color:var(--dim);border:1px solid var(--line)}
.price{margin-left:auto;font-family:var(--font-display);font-size:1rem;color:var(--ink);font-variant-numeric:tabular-nums}
.chg{font-size:.55rem;font-variant-numeric:tabular-nums}
.chg.up{color:var(--signal)}
.chg.down{color:var(--danger)}
.spark{display:block;width:100%;height:22px;margin:5px 0 3px}
.spark polyline{fill:none;stroke:var(--signal-soft);stroke-width:1;vector-effect:non-scaling-stroke}
.row-bot{display:flex;gap:10px;font-size:.48rem;letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}
.row-bot .score{margin-left:auto;color:var(--brand-accent);font-family:var(--font-display);font-size:.8rem;letter-spacing:.02em}
</style>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { fetchGlobal } from '../data/market.js';
import { autonomy } from '../autonomy.js';

const global = ref(null);
const error = ref(null);
let timer = null;

async function load() {
  try {
    global.value = await fetchGlobal();
    error.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  }
}

onMounted(() => {
  load();
  timer = setInterval(load, 5 * 60_000);
});
onUnmounted(() => clearInterval(timer));

const fmtUsd = value => {
  if (!Number.isFinite(value)) return '--';
  return value >= 1e12 ? `$${(value / 1e12).toFixed(2)}T` : value >= 1e9 ? `$${(value / 1e9).toFixed(1)}B` : `$${(value / 1e6).toFixed(1)}M`;
};
const pct = value => Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(1)}%` : '--';
const timeLabel = computed(() => global.value?.fetchedAt ? new Date(global.value.fetchedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '--:--');
</script>

<template>
  <header class="global-strip">
    <div class="brand">
      <span :class="{muted:!global||error}" class="pulse" aria-hidden="true"></span>
      <small>{{ error ? 'Offline' : global ? 'Live · '+timeLabel : 'Syncing' }}</small>
    </div>

    <a
      v-if="autonomy.telegram?.botUsername"
      class="telegram"
      :href="`https://t.me/${autonomy.telegram.botUsername}`"
      target="_blank"
      rel="noreferrer"
    >
      <span>Telegram</span> @{{ autonomy.telegram.botUsername }}<em v-if="autonomy.telegram.subscribers"> · {{ autonomy.telegram.subscribers }}</em>
    </a>

    <dl class="metrics">
      <div><dt>Market cap</dt><dd>{{ fmtUsd(global?.marketCap) }}</dd></div>
      <div><dt>Volume 24h</dt><dd>{{ fmtUsd(global?.volume24h) }}</dd></div>
      <div><dt>BTC dominance</dt><dd>{{ Number.isFinite(global?.btcDominance) ? global.btcDominance.toFixed(1)+'%' : '—' }}</dd></div>
      <div><dt>Assets</dt><dd>{{ global?.activeCryptos ?? '--' }}</dd></div>
    </dl>

    <div v-if="global?.trending?.length" class="trending">
      <span class="lbl">Trending</span>
      <span v-for="coin in (global?.trending ?? []).slice(0, 3)" :key="coin.id" class="coin">
        {{ coin.symbol }}
        <b :class="{ up: (coin.change24h ?? 0) >= 0, down: (coin.change24h ?? 0) < 0 }">{{ pct(coin.change24h) }}</b>
      </span>
    </div>
  </header>
</template>

<style scoped>
.global-strip{grid-row:1;grid-column:1/-1;display:flex;align-items:center;gap:28px;padding:10px 20px;border-bottom:1px solid var(--line);background:var(--panel);backdrop-filter:blur(12px);font-size:11px}
.brand{display:flex;align-items:center;gap:9px;letter-spacing:.14em}
.brand strong{font-weight:500;color:var(--brand-ink)}
.brand small{color:var(--muted);font-size:.5rem;letter-spacing:.12em}
.telegram{display:flex;align-items:center;gap:6px;color:var(--dim);font-size:.5rem;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;border-bottom:1px solid transparent;white-space:nowrap}
.telegram span{color:var(--muted)}
.telegram em{font-style:normal;color:var(--signal)}
.telegram:hover{color:var(--signal);border-bottom-color:var(--line-hot)}
@media(max-width:1100px){.telegram{display:none}}
.pulse{width:7px;height:7px;border-radius:50%;background:var(--signal);box-shadow:0 0 8px var(--signal);animation:pulse 2s ease-in-out infinite}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.45}}
.metrics{display:flex;gap:26px;margin:0;margin-left:auto}
.metrics div{display:flex;flex-direction:column;gap:2px}
dt{font-size:.48rem;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
dd{margin:0;font-family:var(--font-display);font-size:1.05rem;letter-spacing:.03em;color:var(--brand-ink);font-variant-numeric:tabular-nums}
.trending{display:flex;align-items:center;gap:12px;color:var(--muted);font-size:.55rem;letter-spacing:.1em;text-transform:uppercase}
.trending .lbl{color:var(--dim)}
.trending .coin{color:var(--ink)}
.trending b{font-weight:400;margin-left:3px}
.trending b.up{color:var(--signal)}
.trending b.down{color:var(--danger)}
@media(max-width:1100px){.trending{display:none}}
@media(max-width:900px){.metrics{gap:14px}.brand small{display:none}}
</style>

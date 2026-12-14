<script setup>
import { computed, ref } from 'vue';
import { Search, Plus, Check, ArrowRight } from 'lucide-vue-next';
import { assets, state, dispatch } from '../state.js';
import { icons } from '../icons.js';
import { open, prefs, patchPrefs, pending, usd, pct } from '../presence.js';
import TrendLine from './TrendLine.vue';
const query = ref('');
const order = ref('Movers');
const orders = ['Movers', 'Volume', 'Gainers', 'Losers'];
const all = computed(() => !prefs.value.assets.length);
const rows = computed(() => {
  const text = query.value.trim().toLowerCase();
  const valid = assets.value.filter((a) =>
    (a.name + ' ' + a.symbol + ' ' + a.id).toLowerCase().includes(text),
  );
  const metric = (a) => {
    if (order.value === 'Volume') return a.volume24h ?? -Infinity;
    if (!Number.isFinite(a.change24h)) return -Infinity;
    return order.value === 'Movers'
      ? Math.abs(a.change24h)
      : order.value === 'Losers'
        ? -a.change24h
        : a.change24h;
  };
  return valid.sort((a, b) => metric(b) - metric(a));
});
function inspect(a) {
  dispatch({ type: 'focus_asset', symbol: a.symbol });
  open();
}
</script>
<template>
  <h2>Discover</h2>
  <p>Explore the Solana market. Select an asset to focus your agent, or add it to your watchlist.</p>
  <label class="find-market"
    ><Search :size="18" /><input
      type="search"
      data-initial-focus
      v-model="query"
      placeholder="Search tokens"
      aria-label="Search tokens"
  /></label>
  <div class="si-segments" role="group" aria-label="Sort assets">
    <button v-for="label in orders" :key="label" :aria-pressed="order === label" @click="order = label">
      {{ label }}
    </button>
  </div>
  <div class="si-row">
    <small>{{ rows.length }} assets · 24h</small
    ><button @click="open('setup')">Edit watchlist <ArrowRight :size="14" /></button>
  </div>
  <small v-if="all">Your watchlist includes the full market.</small>
  <div class="discover-list">
    <p v-if="!rows.length">
      {{
        query
          ? 'No assets found. Try another name or symbol.'
          : state.status === 'error'
            ? 'Market unavailable.'
            : 'Loading prices…'
      }}
    </p>
    <div v-for="a in rows" :key="a.id" class="market-row">
      <button class="asset-select" @click="inspect(a)" :data-hint="'Inspect ' + a.symbol">
        <img v-if="icons[a.symbol]" alt="" width="29" height="29" :src="icons[a.symbol]" /><b v-else>{{
          a.symbol.slice(0, 2)
        }}</b>
        <span
          >{{ a.symbol }}<small>{{ a.name }}</small></span
        >
        <TrendLine :series="a.sparkline" :label="a.symbol" />
        <span
          >{{ usd(a.price)
          }}<small :class="{ gain: a.change24h > 0, loss: a.change24h < 0 }">{{
            pct(a.change24h)
          }}</small></span
        >
      </button>
      <button
        v-if="!all"
        class="asset-add"
        :aria-label="(prefs.assets.includes(a.id) ? 'Watching ' : 'Watch ') + a.symbol"
        :disabled="pending || prefs.assets.includes(a.id) || prefs.assets.length >= 100"
        @click="patchPrefs({ assets: [...prefs.assets, a.id] })"
      >
        <Check v-if="prefs.assets.includes(a.id)" :size="15" /><Plus v-else :size="15" />
      </button>
    </div>
  </div>
  <small>CoinGecko · Price changes over 24 hours · Charts over 7 days</small>
</template>

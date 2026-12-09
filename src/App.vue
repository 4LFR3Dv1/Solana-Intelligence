<template>
  <main class="workspace">
    <GlobalStrip />
    <Watchlist />
    <AlertsPanel :events="events" />

    <div v-if="!assets.length && state.status!=='error'" class="notice" data-testid="market-loading">
      Syncing with CoinGecko…
    </div>
    <div v-else-if="state.status==='error'" class="notice notice-error" data-testid="market-error">
      Market unavailable: {{ state.error }} · last read {{ fetchedLabel }}
    </div>

    <section class="field">
      <div class="island">
        <DynamicIsland
          :snapshot="state"
          :assets="assets"
          :count="visible.length"
          :reference="reference?.price ?? 0"
          :fetched-at="state.fetchedAt"
          :attention="attention"
          @focus="focus"
          @show-evidence="open('asset_evidence')"
        />
      </div>

      <div class="toolbar">
        <span data-testid="market-context">{{ state.focus||'Market' }} · {{ visible.length }} assets</span>
      </div>

      <section class="stage" data-testid="workspace-stage">
        <MarketMap :assets="assets" :events="events" :focused-symbol="state.focus" @select="focus" @focus-vector="attention = $event" />
        <div class="widget-tray">
          <VolumeSurgeWidget v-if="state.widgets.includes('volume_surge')" :opportunities="assets" @close="close('volume_surge')"/>
          <EvidenceWidget v-if="state.widgets.includes('asset_evidence')&&state.finding" :finding="state.finding" @close="close('asset_evidence')"/>
        </div>
      </section>

      <footer>SI-03 · CoinGecko pro-api · observation and evidence, not trading signals</footer>
    </section>

    <DossierPanel :symbol="focusSymbol" :asset="focusAsset" :finding="state.finding" :events="events" />
    <XenosLayer :events="events" />
  </main>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import MarketMap from './components/MarketMap.vue';
import DynamicIsland from './components/DynamicIsland.vue';
import VolumeSurgeWidget from './components/VolumeSurgeWidget.vue';
import EvidenceWidget from './components/EvidenceWidget.vue';
import GlobalStrip from './components/GlobalStrip.vue';
import Watchlist from './components/Watchlist.vue';
import AlertsPanel from './components/AlertsPanel.vue';
import DossierPanel from './components/DossierPanel.vue';
import XenosLayer from './components/XenosLayer.vue';
import { assets, state, visible, reference, dispatch, start, stop } from './state.js';
import { fetchEvents } from './data/market.js';
import { loadIcons } from './icons.js';
import { startAutonomy, stopAutonomy } from './autonomy.js';

const attention = shallowRef(null);
const events = ref([]);
let eventsTimer = null;

async function loadEvents() {
  try {
    const data = await fetchEvents();
    events.value = data.events ?? [];
  } catch {
    events.value = [];
  }
}

const focusSymbol = computed(() => state.value.focus || assets.value[0]?.symbol || 'SOL');
const focusAsset = computed(() => assets.value.find(asset => asset.symbol === focusSymbol.value) ?? null);

const fetchedLabel = computed(() => {
  const at = state.value.fetchedAt;
  if (!at) return 'no read';
  return new Date(at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
});

function focus(asset) {
  const symbol = typeof asset === 'string' ? asset : asset?.symbol;
  if (symbol) dispatch({ type: 'focus_asset', symbol });
}
function open(widget) { dispatch({ type: 'open_widget', widget }); }
function close(widget) { dispatch({ type: 'close_widget', widget }); }

let iconsLoadedAt = 0;
watch(assets, list => {
  if (!list.length) return;
  if (Date.now() - iconsLoadedAt < 30 * 60_000) return;
  iconsLoadedAt = Date.now();
  loadIcons(list.map(asset => asset.symbol));
}, { immediate: true });

onMounted(() => {
  start();
  loadEvents();
  startAutonomy();
  eventsTimer = setInterval(loadEvents, 60_000);
});
onUnmounted(() => {
  stop();
  stopAutonomy();
  clearInterval(eventsTimer);
});
</script>

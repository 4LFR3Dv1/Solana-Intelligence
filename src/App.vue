<template>
  <div class="si-root" :style="{ '--signal': palette[prefs.color] }">
    <ConfirmAction />
    <div v-if="!ready" class="notice">Opening workspace…</div>
    <Presence
      v-else
      @revisit="flow?.revisit($event)"
      :symbol="focusSymbol"
      :events="events"
      :replay="inReplay"
    />
    <div v-if="ready && !me && !target" class="guest-terminal" :inert="!!pane">
      <header><Brand /><button @click="open('wallet')">Wallet</button><button @click="open('setup')">Sign in or join ↗</button></header>
      <GuestMarket v-if="assets.length" :coins="assets.slice(0, 8)" :images="icons"
        :active="assets.slice(0,8).find(a=>a.id===guestAsset) || assets[0]"
        :stamp="state.fetchedAt" @select="guestAsset=$event.id" />
      <p v-else>{{state.status==='error' ? 'Market data unavailable. Retrying…' : 'Loading Market Flow…'}}</p>
      <footer>Guest view · Sign in to save research or trade. · <a href="https://www.coingecko.com/">Data provided by CoinGecko ↗</a></footer>
    </div>
    <main
      v-if="ready && me && !target"
      class="workspace"
      :class="[layout, { 'wide-flow': wide }]"
      :inert="!!pane"
    >
      <GlobalStrip />
      <Watchlist v-if="shown('watch')" />
      <AlertsPanel v-if="shown('alerts')" :events="events" />

      <div v-if="!assets.length && state.status !== 'error'" class="notice" data-testid="market-loading">
        Syncing with CoinGecko…
      </div>
      <div v-else-if="state.status === 'error'" class="notice notice-error" data-testid="market-error">
        Market unavailable: {{ state.error }} · last read {{ fetchedLabel }}
      </div>

      <section class="field" :class="{ 'has-pulse': shown('volume_surge'), 'in-replay': inReplay }">
        <div class="island">
          <DynamicIsland
            ref="agent"
            :snapshot="state"
            :active-asset="focusAsset"
            :watchlist="watched"
            :fetched-at="state.fetchedAt"
            :insight="insight"
            :replay="inReplay"
          />
        </div>

        <div class="toolbar">
          <h1>Market Flow</h1>
          <button
            class="flow-expand"
            :aria-label="wide ? 'Restore panels' : 'Expand Market Flow'"
            :data-hint="wide ? 'Restore panels' : 'Expand Market Flow'"
            @click="wide = !wide"
          >
            <Minimize2 v-if="wide" :size="16" /><Maximize2 v-else :size="16" />
          </button>
          <span class="scope" data-testid="market-context"
            >{{ state.focus || 'Market' }} · {{ watched.length }} assets</span
          >
          <ChoiceMenu label="Focus asset" :options="assets.map(a=>[a.symbol,a.symbol])" v-if="assets.length"

            :model-value="focusSymbol"
            @change="focus($event)" />
          <button
            v-if="prefs.investigate && focusAsset && !inReplay"
            data-hint="Review market evidence and optional on-chain data"
            @click="open('research')"
          >
            Investigate {{ focusAsset.symbol }}
          </button>
        </div>

        <section class="stage" data-testid="workspace-stage">
          <MarketFlow
            ref="flow"
            :assets="flowAssets"
            :records="me.items"
            :fetched-at="state.fetchedAt"
            :offline="state.status === 'error'"
            @insight="insight = $event"
            @ask="agent?.askAbout($event)"
            @replay="inReplay = $event"
            :events="events"
            :focused-symbol="focusSymbol"
            @select="focus"
          />
          <div class="widget-tray" v-show="!inReplay">
            <VolumeSurgeWidget
              v-if="shown('volume_surge')"
              :opportunities="watched"
              @close="close('volume_surge')"
            />
            <EvidenceWidget
              v-if="shown('asset_evidence') && state.widgets.includes('asset_evidence') && state.finding"
              :finding="state.finding"
              @close="close('asset_evidence')"
            />
          </div>
        </section>

        <footer>
          <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">Data provided by CoinGecko ↗</a>
        </footer>
      </section>

      <DossierPanel
        v-if="shown('dossier')"
        :symbol="focusSymbol"
        :asset="focusAsset"
        :finding="state.finding"
        :events="events"
      />
      <XenosLayer />
    </main>
  </div>
</template>

<script setup>
import ChoiceMenu from "./design/ChoiceMenu.vue";
import ConfirmAction from "./design/ConfirmAction.vue";
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Minimize2, Maximize2 } from 'lucide-vue-next';
import Presence from './components/Presence.vue';
import { palette } from './preferences.js';
import { me, pane, ready, boot, prefs, patchPrefs, target, refreshSpace, open } from './presence.js';
import { restoreConversation } from './conversation.js';
import MarketFlow from './components/MarketFlow.vue';
import DynamicIsland from './components/DynamicIsland.vue';
import VolumeSurgeWidget from './components/VolumeSurgeWidget.vue';
import EvidenceWidget from './components/EvidenceWidget.vue';
import GlobalStrip from './components/GlobalStrip.vue';
import Watchlist from './components/Watchlist.vue';
import AlertsPanel from './components/AlertsPanel.vue';
import DossierPanel from './components/DossierPanel.vue';
import XenosLayer from './components/XenosLayer.vue';
import { assets, state, dispatch, start, stop } from './state.js';
import { fetchEvents } from './data/market.js';
import { loadIcons, icons } from './icons.js';
import GuestMarket from './components/GuestMarket.vue';
import Brand from './design/Brand.vue';
const guestAsset = ref('solana');
watch([assets, pane, ready], ([list, modal, initialized]) => {
  if (initialized && !target && !me.value && !modal) loadIcons(list.slice(0,8).map(a=>a.symbol));
});
import { startAutonomy, stopAutonomy } from './autonomy.js';

const wide = ref(false);
function restorePanels(e) {
  if (
    e.key === 'Escape' &&
    !pane.value &&
    !e.defaultPrevented &&
    !e.target.closest('.market-flow .flow-note,.market-flow .flow-help')
  )
    wide.value = false;
}
const flow = ref(),
  agent = ref(),
  insight = ref(''),
  inReplay = ref(false);
const allEvents = ref([]);
const watched = computed(() =>
  prefs.value.assets.length ? assets.value.filter((a) => prefs.value.assets.includes(a.id)) : assets.value,
);
const events = computed(() =>
  allEvents.value.filter((e) => watched.value.some((a) => a.symbol === e.symbol)),
);
const shown = (id) => prefs.value.widgets.includes(id);
const layout = computed(() => ({
  'si-reverse': prefs.value.mirror,
  'si-no-left': !shown('watch') && !shown('alerts'),
  'si-no-right': !shown('dossier'),
  'si-no-watch': !shown('watch'),
  'si-no-alerts': !shown('alerts'),
}));
let refreshTimer;
let eventsTimer = null;

async function loadEvents() {
  try {
    const data = await fetchEvents();
    allEvents.value = data.events ?? [];
  } catch {
    allEvents.value = [];
  }
}

watch(
  () => prefs.value.assets.join(','),
  () => {
    if (state.value.focus && !watched.value.some((a) => a.symbol === state.value.focus))
      dispatch({ type: 'reset_view' });
  },
);
const focusSymbol = computed(
  () => state.value.focus || watched.value[0]?.symbol || assets.value[0]?.symbol || 'SOL',
);
const focusAsset = computed(() => assets.value.find((asset) => asset.symbol === focusSymbol.value) ?? null);

const flowAssets = computed(() =>
  focusAsset.value && !watched.value.includes(focusAsset.value)
    ? [focusAsset.value, ...watched.value]
    : watched.value,
);
const fetchedLabel = computed(() => {
  const at = state.value.fetchedAt;
  if (!at) return 'no read';
  return new Date(at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
});

function focus(asset) {
  const symbol = typeof asset === 'string' ? asset : asset?.symbol;
  if (symbol) dispatch({ type: 'focus_asset', symbol });
}
function close(widget) {
  patchPrefs({ widgets: prefs.value.widgets.filter((id) => id !== widget) });
}

let iconsLoadedAt = 0;
watch(
  [assets, () => me.value?.handle],
  ([list, handle]) => {
    if (!handle || target || !list.length) return;
    if (Date.now() - iconsLoadedAt < 30 * 60_000) return;
    iconsLoadedAt = Date.now();
    loadIcons(list.map((asset) => asset.symbol));
  },
  { immediate: true },
);

watch([() => prefs.value.monitor, () => prefs.value.investigate, () => me.value?.handle], () => {
  stopAutonomy();
  if (me.value && !target && prefs.value.monitor && prefs.value.investigate) startAutonomy();
});
onMounted(async () => {
  window.addEventListener('keydown', restorePanels);
  start();
  await boot();
  if (!me.value || target) return;
  restoreConversation(me.value.handle);
  refreshTimer = setInterval(() => {
    if (!pane.value) refreshSpace().catch(() => {});
  }, 60000);
  loadEvents();
  eventsTimer = setInterval(loadEvents, 60_000);
});
onUnmounted(() => {
  window.removeEventListener('keydown', restorePanels);
  stop();
  stopAutonomy();
  clearInterval(eventsTimer);
  clearInterval(refreshTimer);
});
</script>

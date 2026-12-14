<template>
  <aside class="alerts">
    <header>
      <span>Market alerts</span>
      <small>{{ events.length }} active</small>
    </header>

    <p v-if="!events.length" class="empty">No recent alerts for these assets.</p>

    <ol v-else role="presentation">
      <li v-for="event in events" :key="event.id" role="button" tabindex="0" @click="select(event)" @keydown.enter="select(event)" @keydown.space.prevent="select(event)">
        <div class="line">
          <b class="sym">{{ event.symbol }}</b>
          <span class="type">{{ label(event.type) }}</span>
          <span class="mag" :class="{loss:event.type==='momentum' && event.reason?.change24h<0}">{{ magnitude(event) }}</span>
        </div>
        <div class="meta">
          <span>{{ reason(event) }}</span>
          <span>{{ time(event.lastSeen) }}</span>
        </div>
      </li>
    </ol>
  </aside>
</template>

<script setup>
import {dispatch,assets} from '../state.js';
function select(e){if (assets.value.some(a=>a.symbol===e.symbol)) dispatch({type:'focus_asset',symbol:e.symbol})}
import { computed } from 'vue';

const props = defineProps({ events: { type: Array, default: () => [] } });
const events = computed(() => props.events ?? []);

const label = type => ({ volume_surge: 'VOLUME', momentum: 'MOMENTUM', liquidity_shift: 'LIQUIDITY' }[type] ?? type);
const magnitude = event => event.type === 'volume_surge'
  ? `${event.magnitude.toFixed(2)}×`
  : `${event.magnitude.toFixed(2)}%`;
const reason = event => {
  if (event.type === 'volume_surge') return `vol ${event.reason?.rvol?.toFixed(2)}× vs 7d avg`;
  if (event.type === 'momentum') return `24h ${event.reason?.change24h?.toFixed(2)}% ${event.reason?.direction}`;
  if (event.type === 'liquidity_shift') return `liq ${event.reason?.delta}%`;
  return '';
};
const time = iso => iso ? new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '--:--';
</script>

<style scoped>
.alerts{grid-row:3;grid-column:1;display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--line);border-top:1px solid var(--line);background:var(--panel);backdrop-filter:blur(10px)}
.alerts header{display:flex;align-items:baseline;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--line);font-size:.55rem;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.alerts header small{color:var(--dim);font-size:.5rem}
.empty{margin:0;padding:14px;font-size:.58rem;color:var(--dim)}
ol{list-style:none;margin:0;padding:0;overflow-y:auto}
li{padding:9px 14px;border-bottom:1px solid rgba(156,181,166,.08)}
.line{display:flex;align-items:baseline;gap:8px}
.sym{font-size:.6rem;letter-spacing:.12em;color:var(--brand-ink)}
.type{font-size:.46rem;letter-spacing:.12em;color:var(--muted);border:1px solid var(--line);padding:1px 4px}
.mag{margin-left:auto;font-family:var(--font-display);font-size:.95rem;color:var(--signal)}
.meta{display:flex;justify-content:space-between;gap:10px;margin-top:3px;font-size:.46rem;letter-spacing:.06em;color:var(--dim)}
.mag.loss{color:var(--loss)}
@media(max-width:900px){.alerts{display:none}}
</style>

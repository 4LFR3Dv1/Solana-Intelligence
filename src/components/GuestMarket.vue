<script setup>
import MarketFlow from './MarketFlow.vue';
import AgentIdentity from './AgentIdentity.vue';
import { palette } from '../preferences.js';
const props = defineProps({ coins: Array, active: Object, stamp: String, images: Object, color: {type:String,default:'Iris'} });
defineEmits(['select']);
const price = n => Number.isFinite(n) ? n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumSignificantDigits:6}) : '—';
const pct = n => Number.isFinite(n) ? (n>0?'+':'')+n.toFixed(2)+'%' : '—';
</script>
<template>
  <div class="guest-market" :style="{'--signal':palette[props.color]}">
    <aside>
      <strong>Watchlist</strong>
      <button v-for="a in coins" :key="a.id" :aria-pressed="active.id===a.id" @click="$emit('select',a)">
        <b>{{a.symbol}}</b><span :class="{loss:a.change24h<0}">{{pct(a.change24h)}}</span>
      </button>
    </aside>
    <div class="guest-board shared-flow">
      <div class="guest-title"><strong>Market Flow</strong><span>{{active.symbol}} · {{price(active.price)}}</span></div>
      <MarketFlow profile preview :assets="coins" :images="images" :focused-symbol="active.symbol"
        :fetched-at="stamp || ''" @select="$emit('select',$event)" />
      <div class="guest-note">
        <AgentIdentity :color="color" :presence="{expression:'observing',label:'Market snapshot'}"/>
        <div><b>Xenos</b><p>{{active.symbol}} · {{pct(active.change24h)}} over 24h
          <template v-if="Number.isFinite(active.rvol)"> · {{active.rvol.toFixed(2)}}× average volume</template>
        </p></div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.guest-market{display:grid;grid-template-columns:210px minmax(0,1fr);background:#100f17;color:#f8f6ff;gap:1px;font:14px var(--sans);container-type:inline-size}
aside{padding:20px 12px;border-right:1px solid #ffffff15;overflow:auto}
aside strong{display:block;padding:0 10px 18px}
.guest-market aside button{color:inherit;display:flex;align-items:center;justify-content:space-between;gap:12px;border:0;background:none;padding:14px 10px;border-radius:12px;cursor:pointer;font:inherit;width:100%}
.guest-market aside button:is(:hover,[aria-pressed=true]){background:#ffffff10}
aside span{color:#7cebc6;font-size:12px}
aside .loss{color:#ff9aab}
.guest-market .guest-board{margin:0;border:0;min-width:0;background:transparent;padding:0}
.guest-title,.guest-note{display:flex;align-items:center;gap:12px;padding:14px 18px;flex-wrap:wrap}
.guest-title{justify-content:space-between;font-size:18px}
.guest-title span{font-size:14px;color:var(--signal)}
.guest-note{background:#ffffff07;border:1px solid #ffffff13;border-radius:18px;margin:8px 14px 14px;flex-wrap:nowrap}
.guest-note p{margin:3px 0 0;color:#cbc6dc;font-size:13px}
@media(max-width:950px){
.guest-market{grid-template-columns:minmax(0,1fr)}
aside{display:flex;gap:4px;padding:6px}
aside strong{display:none}
.guest-market aside button{width:auto;flex:none;gap:6px;padding:10px}
.guest-title{font-size:16px;padding:10px 12px;gap:5px}
.guest-note{padding:9px;margin:6px}
}
</style>

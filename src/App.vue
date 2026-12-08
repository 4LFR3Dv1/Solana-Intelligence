<template>
  <main class="workspace">
    <div class="banner">SOLANA INTELLIGENCE · OFFLINE LAB · SYNTHETIC DATA · READ ONLY</div>
    <div class="island"><DynamicIsland :snapshot="state" :assets="assets" :count="visible.length" :reference="assets[0].current_price" :attention="attention" @focus="focus" @investigate="investigate" @show-evidence="open('asset_evidence')"/></div>
    <div class="toolbar">
      <span data-testid="market-context">{{ state.focus||'Mercado' }} · {{ visible.length }} ativos</span>
      <button @click="dispatch({type:'reset_view'})">Todos</button>
      <button @click="dispatch({type:'filter_market',filter:'surge'})">Surges</button>
      <button @click="open('volume_surge')">Volume surge</button>
    </div>
    <section class="stage" data-testid="workspace-stage">
      <RadarCanvas :opportunities="visible" :focused-symbol="state.focus" :btc-price="assets[0].current_price" :btc-change="0" @blip-click="focus" @focus-vector="attention=$event"/>
      <div class="widget-tray">
        <VolumeSurgeWidget v-if="state.widgets.includes('volume_surge')" :opportunities="assets" @filter-surge="dispatch({type:'filter_market',filter:'surge'})" @close="close('volume_surge')"/>
        <EvidenceWidget v-if="state.widgets.includes('asset_evidence')&&state.finding" :finding="state.finding" @close="close('asset_evidence')"/>
      </div>
    </section>
    <footer>SI-02.1 · Xenos · composição histórica adaptada · investigação determinística, não sinais de trading</footer>
  </main>
</template>
<script setup>
import {shallowRef} from 'vue';
import RadarCanvas from './components/RadarCanvas.vue';
import DynamicIsland from './components/DynamicIsland.vue';
import VolumeSurgeWidget from './components/VolumeSurgeWidget.vue';
import EvidenceWidget from './components/EvidenceWidget.vue';
import {assets,state,visible,dispatch,investigate} from './state.js';
const attention=shallowRef(null); // Ephemeral canvas geometry; never a second cognitive store.
function focus(asset){const symbol=typeof asset==='string'?asset:asset?.symbol;if(symbol)dispatch({type:'focus_asset',symbol})}
function open(widget){dispatch({type:'open_widget',widget})}
function close(widget){dispatch({type:'close_widget',widget})}
</script>

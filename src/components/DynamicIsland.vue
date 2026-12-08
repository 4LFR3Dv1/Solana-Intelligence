<template>
  <header class="tactical-island" :class="{'is-expanded':expanded,'is-idle':idle}" :data-phase="snapshot.phase" data-testid="living-island" @pointerenter="enter" @pointerleave="leave">
    <div class="island-bar">
      <span class="island-brand"><span class="radar-pulse" aria-hidden="true"></span><span>SNE <span class="brand-long">INTELLIGENCE</span></span></span>
      <span class="island-phase" role="status">{{ phaseText }}</span>
      <span class="island-market">{{ count }} ALVOS · SOL ${{ reference.toFixed(0) }} SIM</span>
      <button class="island-toggle" type="button" :aria-expanded="expanded" @click="toggle">{{ expanded?'Recolher':'Expandir' }}</button>
    </div>
    <div v-if="expanded" class="island-expanded">
      <form class="island-actions" @submit.prevent="$emit('investigate',selected)" @focusin="pin">
        <label for="island-asset">ATIVO</label>
        <select id="island-asset" v-model="selected" @change="$emit('focus',selected)">
          <option v-for="asset in assets" :key="asset.symbol" :value="asset.symbol">{{ asset.symbol }}</option>
        </select>
        <button type="submit" :disabled="snapshot.phase==='investigating'">Investigar</button>
        <button v-if="snapshot.finding" type="button" @click="$emit('show-evidence')">Evidência</button>
        <span v-if="snapshot.finding" class="finding-summary">{{ snapshot.finding.symbol }} · RVOL {{ snapshot.finding.rvol.toFixed(1) }}x · {{ snapshot.finding.anomaly?'anomalia simulada':'sem anomalia' }}</span>
        <span v-else class="finding-summary">Analista determinístico · sem inferência</span>
      </form>
    </div>
  </header>
</template>
<script setup>
import {ref,computed,watch,onMounted,onUnmounted} from 'vue';
const props=defineProps({snapshot:{type:Object,required:true},assets:{type:Array,required:true},count:{type:Number,required:true},reference:{type:Number,required:true}});
defineEmits(['focus','investigate','show-evidence']);
const expanded=ref(false),idle=ref(false),pinned=ref(false),selected=ref(props.assets[0]?.symbol);
let timer;
const phaseText=computed(()=>({observing:'OBSERVANDO',investigating:'INVESTIGANDO',finding:'DESCOBERTA',error:'FALHA'}[props.snapshot.phase]||'OBSERVANDO')+' · SIM');
function armIdle(){clearTimeout(timer);idle.value=false;if(!expanded.value&&props.snapshot.phase==='observing')timer=setTimeout(()=>idle.value=true,5000)}
function enter(e){if(e.pointerType==='mouse'){expanded.value=true;armIdle()}}
function leave(e){if(e.pointerType==='mouse'&&!pinned.value&&props.snapshot.phase==='observing'){expanded.value=false;armIdle()}}
function toggle(){expanded.value=!expanded.value;pinned.value=expanded.value;armIdle()}
function pin(){pinned.value=true}
watch(()=>props.snapshot.focus,symbol=>{if(symbol)selected.value=symbol});
watch(()=>props.snapshot.phase,phase=>{if(phase!=='observing')expanded.value=true;else if(!pinned.value)expanded.value=false;armIdle()});
onMounted(armIdle);onUnmounted(()=>clearTimeout(timer));
</script>
<style scoped>
.tactical-island{width:min(96vw,600px);border:1px solid #00ff41;background:rgba(0,20,10,.95);border-radius:28px;box-shadow:0 8px 32px #000b,0 0 34px #00ff4140;transition:width .4s ease,border-radius .4s;max-width:100%;overflow:hidden;position:relative;font-family:'Share Tech Mono',monospace}
.tactical-island.is-expanded{width:min(96vw,940px);border-radius:12px}
.tactical-island.is-idle{width:min(92vw,360px);box-shadow:0 0 12px #00ff4122}
.island-bar{display:flex;align-items:center;gap:12px;min-height:48px;padding:7px 16px;white-space:nowrap;overflow-x:auto}
.island-brand{display:flex;align-items:center;gap:9px;font-size:14px;font-weight:bold;letter-spacing:1px;color:#00ff41}
.radar-pulse{display:inline-block;position:relative;width:26px;height:26px;border-radius:8px;background:#00ff41;flex:none;box-shadow:0 0 14px #00ff4166}
.radar-pulse::before,.radar-pulse::after{content:'';position:absolute;inset:5px;border:1px solid #002b12;border-radius:50%}
.radar-pulse::after{inset:10px;background:#002b12}
.is-idle .radar-pulse{background:transparent;box-shadow:none;border:1px solid #00ff41}
.is-idle .radar-pulse::before{border-color:#00ff41;animation:pulse 2s ease-out infinite}
@keyframes pulse{0%{transform:scale(.5);opacity:1}100%{transform:scale(1.7);opacity:0}}
.island-phase{font-size:11px;color:#a3ffc1}
.island-market{font-size:10px;color:#68ba83;margin-left:auto}
.island-toggle{flex:none;font-size:10px;padding:6px 9px}
.island-expanded{padding:0 14px 12px}
.island-actions{display:flex;align-items:center;gap:9px;overflow-x:auto;white-space:nowrap;min-width:0;padding-top:10px;border-top:1px solid #00ff4129}
.island-actions label{font-size:10px;color:#8cbd9b}
.finding-summary{font-size:11px;color:#a3ffc1}
.is-idle .island-market,.is-idle .brand-long{display:none}
@media(max-width:640px){.brand-long,.island-market{display:none}.island-bar{padding:7px 10px;gap:8px}.island-toggle{margin-left:auto}.island-actions{padding-bottom:5px}}
@media(prefers-reduced-motion:reduce){.tactical-island,.radar-pulse::before{transition:none;animation:none}}
</style>

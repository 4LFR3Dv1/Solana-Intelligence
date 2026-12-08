<template>
  <section ref="panel" class="widget" :data-widget="widgetId" :style="position">
    <header @pointerdown="start" @pointermove="move" @pointerup="stop" @pointercancel="stop" @lostpointercapture="stop">
      <span>{{ title }}</span><button type="button" @pointerdown.stop @click="$emit('close')" :aria-label="'Fechar '+title">×</button>
    </header>
    <slot/>
  </section>
</template>
<script setup>
import {ref,computed,onMounted,onUnmounted} from 'vue';
const props=defineProps({title:{type:String,required:true},widgetId:{type:String,required:true},initialX:{type:Number,default:20},initialY:{type:Number,default:200},anchor:{type:String,default:'left'}});
defineEmits(['close']);
const panel=ref(null),x=ref(null),y=ref(null);
let drag=null;
const position=computed(()=>({left:x.value===null?(props.anchor==='left'?props.initialX+'px':'auto'):x.value+'px',right:x.value===null&&props.anchor==='right'?props.initialX+'px':'auto',top:(y.value??props.initialY)+'px'}));
function clamp(px,py){const el=panel.value,parent=el?.parentElement;if(!parent||!el)return;const rect=parent.getBoundingClientRect();x.value=Math.max(0,Math.min(rect.width-el.offsetWidth,px));y.value=Math.max(0,Math.min(rect.height-el.offsetHeight,py))}
function start(e){if(e.pointerType==='touch'||e.button!==0||matchMedia('(max-width: 900px)').matches)return;const el=panel.value,rect=el.parentElement.getBoundingClientRect(),box=el.getBoundingClientRect();drag={id:e.pointerId,cx:e.clientX,cy:e.clientY,x:box.left-rect.left,y:box.top-rect.top};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault()}
function move(e){if(drag?.id===e.pointerId)clamp(drag.x+e.clientX-drag.cx,drag.y+e.clientY-drag.cy)}
function stop(e){if(drag?.id===e.pointerId){drag=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)}}
function resize(){if(x.value!==null&&y.value!==null)clamp(x.value,y.value)}
onMounted(()=>window.addEventListener('resize',resize));onUnmounted(()=>window.removeEventListener('resize',resize));
</script>
<style scoped>
.widget{position:absolute;width:200px;box-sizing:border-box;background:#001a0bee;border:1px solid #00ff4160;border-radius:8px;padding:12px;color:#00ff41;pointer-events:auto;box-shadow:0 0 18px #00ff411a;font:11px 'Share Tech Mono',monospace}
header{display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:grab;touch-action:none;border-bottom:1px solid #00ff4130;padding-bottom:8px;margin-bottom:12px}
header button{padding:2px 7px;background:transparent;border:0}
@media(max-width:900px){.widget{position:relative;left:auto!important;right:auto!important;top:auto!important;flex:0 0 min(220px,75vw);scroll-snap-align:start}header{cursor:default;touch-action:auto}}
</style>

<template>
  <div class="xenos-layer" aria-hidden="true">
    <svg v-if="tether" class="tether" :viewBox="`0 0 ${viewport.w} ${viewport.h}`" preserveAspectRatio="none">
      <line :x1="position.x" :y1="position.y" :x2="tether.x" :y2="tether.y" />
      <circle :cx="tether.x" :cy="tether.y" r="3" />
    </svg>

    <span
      v-if="pulse"
      class="pulse"
      :style="{ transform: `translate3d(${pulse.x}px, ${pulse.y}px, 0)` }"
    ></span>

    <AgentIdentity
      class="rover"
      :class="{ docked, traveling: !docked, patrolling: patrol }"
      :presence="presence"
      :style="{ transform: `translate3d(${position.x}px, ${position.y}px, 0)` }"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import AgentIdentity from './AgentIdentity.vue';
import { derivePresence } from '../agent-presence.js';
import { resolveAnchor, rover, setPointAnchor, layoutTick } from '../rover.js';
import { state } from '../state.js';
import { messages } from '../conversation.js';

const props = defineProps({ events: { type: Array, default: () => [] } });
const position = ref({ x: 0, y: 0 });
const target = ref(null);
const pulse = ref(null);
const viewport = ref({ w: 1024, h: 768 });
const patrolIndex = ref(0);
const docked = computed(() => rover.value.mode === 'docked');
const patrol = computed(() => rover.value.mode === 'patrol');
const tether = computed(() => {
  if (docked.value || !target.value || target.value.patrol) return null;
  return { x: target.value.x, y: target.value.y };
});

const presence = computed(() => derivePresence(state.value, false, null));

function desiredTarget() {
  const snapshot = state.value;
  if (snapshot.phase === 'investigating' && snapshot.focus) return { name: `asset:${snapshot.focus}`, label: snapshot.focus, attach: true };
  if (snapshot.phase === 'finding' && snapshot.widgets.includes('asset_evidence')) return { name: 'panel:asset_evidence', label: snapshot.finding?.symbol ?? snapshot.focus, attach: true };
  if (snapshot.phase === 'observing' && !messages.value.length) {
    const candidates = [...props.events]
      .filter(event => event?.symbol)
      .sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0))
      .slice(0, 4);
    if (candidates.length) {
      const event = candidates[patrolIndex.value % candidates.length];
      return { name: `asset:${event.symbol}`, label: event.symbol, attach: false, patrol: true };
    }
  }
  return { name: 'dock', label: '', attach: false };
}

let frame = 0;
function measure() {
  viewport.value = { w: window.innerWidth, h: window.innerHeight };
  const wanted = desiredTarget();
  const anchor = resolveAnchor(wanted.name);
  target.value = anchor ? { ...anchor, name: wanted.name, label: wanted.label, attach: wanted.attach } : null;

  if (!anchor) {
    rover.value = { mode: 'docked', target: null, label: '' };
    return;
  }
  const entity = wanted.name.startsWith('panel:') && anchor.rect
    ? { x: anchor.rect.left + 23, y: anchor.rect.top - 20 }
    : wanted.name.startsWith('asset:')
      ? { x: anchor.x, y: anchor.y - 34 }
      : { x: anchor.x, y: anchor.y };
  const tetherPoint = wanted.name.startsWith('panel:') && anchor.rect
    ? { x: anchor.rect.left + 23, y: anchor.rect.top }
    : { x: anchor.x, y: anchor.y };
  target.value = { ...anchor, x: tetherPoint.x, y: tetherPoint.y, name: wanted.name, label: wanted.label, attach: wanted.attach, patrol: Boolean(wanted.patrol) };
  position.value = entity;
  const isDock = wanted.name === 'dock';
  rover.value = {
    mode: isDock ? 'docked' : wanted.patrol ? 'patrol' : 'attached',
    target: wanted.name,
    label: wanted.label || '',
  };
}

function schedule(animate = true) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    measure();
    if (animate) {
      const anchor = resolveAnchor(desiredTarget().name);
      if (anchor) {
        pulse.value = { x: anchor.x - 18, y: anchor.y - 18 };
        setTimeout(() => { pulse.value = null; }, 700);
      }
    }
  });
}

function onResize() { schedule(false); }

let dockTimer = null;
function watchDock() {
  if (resolveAnchor('dock')) return;
  measure();
  dockTimer = setTimeout(watchDock, 150);
}

let patrolTimer = null;
function schedulePatrol() {
  clearInterval(patrolTimer);
  patrolTimer = setInterval(() => {
    if (state.value.phase !== 'observing' || messages.value.length) return;
    if (!props.events.length) return;
    patrolIndex.value += 1;
    nextTick(() => schedule(false));
  }, 9_000);
}

watch(
  [() => state.value.phase, () => state.value.focus, () => state.value.widgets.join('|'), () => state.value.finding?.id],
  () => { nextTick(() => schedule(true)); },
);

watch(() => messages.value.length, () => { nextTick(() => schedule(false)); });
watch(() => props.events.map(event => event.id).join('|'), () => { nextTick(() => schedule(false)); });
watch(layoutTick, () => { nextTick(() => schedule(false)); });
watch(() => state.value.status, () => { nextTick(() => schedule(false)); });

onMounted(() => {
  measure();
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onResize, true);
  // The island declares its socket; wait one frame so layout is settled.
  requestAnimationFrame(() => schedule(false));
  watchDock();
  schedulePatrol();
});

onUnmounted(() => {
  cancelAnimationFrame(frame);
  clearTimeout(dockTimer);
  clearInterval(patrolTimer);
  window.removeEventListener('resize', onResize);
  window.removeEventListener('scroll', onResize, true);
});

defineExpose({ setPointAnchor });
</script>

<style scoped>
.xenos-layer{position:fixed;inset:0;z-index:60;pointer-events:none}
.tether{position:fixed;inset:0;width:100%;height:100%;overflow:visible}
.tether line{stroke:var(--line-hot);stroke-width:1;stroke-dasharray:2 5}
.tether circle{fill:var(--signal)}
.pulse{position:absolute;top:0;left:0;width:36px;height:36px;border:1px solid var(--signal);border-radius:50%;animation:pulse-ring .7s ease-out forwards}
@keyframes pulse-ring{from{opacity:.9;scale:.6}to{opacity:0;scale:1.6}}
.rover{position:absolute;top:0;left:0;margin:-23px 0 0 -23px;transition:transform var(--motion-deliberate) var(--ease-enter);will-change:transform}
.rover.traveling{filter:drop-shadow(0 0 6px rgba(183,255,95,.35))}
.rover.patrolling{transition-duration:4.5s;opacity:.88}
@media(prefers-reduced-motion:reduce){.rover{transition:none}.pulse{animation:none}}
</style>

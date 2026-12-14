<script setup>
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';
import { flowSpeech, layoutTick, resolveAnchor } from '../rover.js';
import { pane, prefs } from '../presence.js';
import { sending } from '../conversation.js';
import { clamp } from '../flow/series.js';

const props = defineProps({ position: Object, viewport: Object, docked: Boolean, flying: Boolean });
const emit = defineEmits(['speaking']);
const message = shallowRef(null),
  bubble = ref(null),
  bounds = shallowRef(null);
let delay, lifetime;
function clear() {
  clearTimeout(delay);
  clearTimeout(lifetime);
  message.value = null;
  emit('speaking', false);
}
function blocked() {
  return (
    document.hidden ||
    pane.value ||
    sending.value ||
    !prefs.value.investigate ||
    document.querySelector('.tactical-island.is-expanded')
  );
}
function measure() {
  const el = bubble.value;
  const dock = resolveAnchor('dock');
  const area = document.querySelector('.workspace .field')?.getBoundingClientRect();
  if (!el || !area || !dock) return;
  const plot = document.querySelector('.workspace .flow-plot')?.getBoundingClientRect();
  bounds.value = {
    w: el.offsetWidth,
    h: el.offsetHeight,
    area,
    dock,
    plot,
    note: document.querySelector('.workspace .flow-note')?.getBoundingClientRect(),
  };
}
// Each observation is announced once. Give the agent time to land and let fast
// scrubbing settle before showing or announcing the new context.
watch(
  flowSpeech,
  (cue) => {
    clear();
    if (!cue || blocked()) return;
    delay = setTimeout(
      async () => {
        if (blocked()) return;
        emit('speaking', true);
        // Let the parent start a flight before mounting a bubble at the old socket.
        await nextTick();
        if (flowSpeech.value !== cue || blocked()) return;
        message.value = cue;
        await nextTick();
        measure();
        lifetime = setTimeout(clear, Math.max(4700, cue.text.length * 85));
      },
      cue.kind === 'signal' ? 280 : 510,
    );
  },
  { immediate: true, flush: 'post' },
);
watch(
  [
    layoutTick,
    pane,
    sending,
    () => prefs.value.investigate,
    () => props.viewport,
    () => props.docked,
    () => props.flying,
  ],
  () => {
    if (blocked()) clear();
    else if (message.value) measure();
  },
  { flush: 'post' },
);
document.addEventListener('visibilitychange', clear);
onUnmounted(() => {
  clear();
  document.removeEventListener('visibilitychange', clear);
});

const placement = computed(() => {
  if (!bounds.value || props.flying) return null;
  const { w, h, area, dock, note, plot } = bounds.value;
  const { x, y } = props.docked ? dock : props.position;
  const left = clamp(x - w * 0.4, area.left + 10, area.right - w - 10);
  const top = y - h - 31;
  const tail = clamp(x - left, 18, w - 18);
  const overlaps = (a, b) =>
    note && a + w > note.left - 6 && a < note.right + 6 && b + h > note.top - 6 && b < note.bottom + 6;
  const ceiling = plot?.top ?? area.top;
  if ((props.docked || top >= ceiling) && !overlaps(left, top))
    return { left: left + 'px', top: top + 'px', '--tip': tail + 'px', '--edge': 'bottom' };
  const right = x + 31;
  const side = right + w < area.right - 7 ? 'left' : 'right';
  const a = side === 'left' ? right : x - 31 - w;
  const b = Math.max(y - h / 2, ceiling);
  if (a > area.left + 5 && b < y && !overlaps(a, b))
    return { left: a + 'px', top: b + 'px', '--edge': side, '--side-tip': Math.max(14, y - b) + 'px' };
  const below = y + 31;
  if (below + h < area.bottom && !overlaps(left, below))
    return { left: left + 'px', top: below + 'px', '--tip': tail + 'px', '--edge': 'top' };
  return null;
});
</script>

<template>
  <span role="status" class="speech-status" aria-atomic="true">{{
    message ? prefs.name + ' · ' + message.text : ''
  }}</span>
  <Transition name="utterance">
    <div
      v-if="message && !flying"
      :key="message.text"
      aria-hidden="true"
      ref="bubble"
      class="speech"
      :style="placement ?? { visibility: 'hidden' }"
      :data-edge="placement?.['--edge']"
    >
      <div class="voice" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <span>{{ message.text }}</span>
    </div>
  </Transition>
</template>

<style scoped>
.speech-status {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.speech {
  --glass: color-mix(in srgb, var(--signal) 25%, #fff);
  position: absolute;
  display: flex;
  gap: 10px;
  align-items: center;
  max-width: min(247px, 68vw);
  width: max-content;
  padding: 11px 15px 11px 13px;
  border-radius: 18px;
  background: var(--glass);
  color: #211a30;
  font: 640 13px/1.38 var(--sans);
  letter-spacing: -0.018em;
  overflow-wrap: anywhere;
  transform-origin: var(--tip, 50%) bottom;
  box-shadow:
    inset 0 1px #ffffffce,
    0 8px 22px #03020a66,
    0 0 30px color-mix(in srgb, var(--signal) 18%, transparent);
}
.speech::before {
  content: '';
  position: absolute;
  width: 13px;
  height: 13px;
  rotate: 45deg;
  background: var(--glass);
  border-radius: 3px;
  bottom: -5px;
  left: calc(var(--tip) - 6px);
}
.speech[data-edge='left'] {
  transform-origin: left center;
}
.speech[data-edge='right'] {
  transform-origin: right center;
}
.speech[data-edge='top'] {
  transform-origin: var(--tip) top;
}
.speech[data-edge='top']::before {
  top: -5px;
  bottom: auto;
}
.speech[data-edge='left']::before {
  left: -5px;
  top: calc(var(--side-tip) - 6px);
}
.speech[data-edge='right']::before {
  left: auto;
  right: -5px;
  top: calc(var(--side-tip) - 6px);
}
.voice {
  display: flex;
  gap: 2px;
  align-items: center;
  color: color-mix(in srgb, var(--signal) 43%, #1f1437);
}
.voice i {
  width: 2px;
  height: 6px;
  border-radius: 3px;
  background: currentColor;
  animation: talk 0.48s ease-in-out 6 alternate;
}
.voice i:nth-child(2),
.voice i:nth-child(4) {
  height: 12px;
  animation-delay: -0.3s;
}
.voice i:nth-child(3) {
  height: 17px;
  animation-delay: -0.65s;
}
@keyframes talk {
  0% {
    scale: 1 0.35;
  }
  60% {
    scale: 1 1.13;
  }
  100% {
    scale: 1 0.6;
  }
}
.utterance-enter-active {
  animation: utter 0.4s var(--ease-soft);
}
.utterance-leave-active {
  transition:
    opacity 0.16s ease,
    scale 0.16s ease;
}
.utterance-leave-to {
  opacity: 0;
  scale: 0.95;
}
@keyframes utter {
  from {
    opacity: 0;
    scale: 0.72;
  }
  65% {
    opacity: 1;
    scale: 1.035;
  }
  to {
    scale: 1;
  }
}
@media (max-width: 500px) {
  .speech {
    max-width: min(185px, 57vw);
    font-size: 12px;
    padding: 9px 11px;
    gap: 7px;
    border-radius: 15px;
  }
}
</style>

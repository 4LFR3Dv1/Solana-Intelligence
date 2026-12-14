<template>
  <div class="xenos-layer">
    <XenosSpeech
      :position="position"
      :docked="docked"
      :flying="flying"
      :viewport="viewport"
      @speaking="speaking = $event"
    />
    <svg
      v-if="tether"
      aria-hidden="true"
      class="tether"
      :viewBox="`0 0 ${viewport.w} ${viewport.h}`"
      preserveAspectRatio="none"
    >
      <path
        :d="`M ${position.x} ${position.y} Q ${position.x + 9} ${(position.y + tether.y) / 2} ${tether.x} ${tether.y}`"
      />
      <circle :cx="tether.x" :cy="tether.y" r="3" />
      <circle
        v-if="gesture === 'examining' || tether.peak"
        :key="tether.peak ? 'peak' : tether.x"
        class="touch-ring"
        :cx="tether.x"
        :cy="tether.y"
        r="7"
      />
    </svg>

    <Teleport defer to=".xenos-socket" :disabled="!docked">
      <AgentIdentity
        class="rover"
        :class="{ docked, traveling: !docked, speaking }"
        :aria-hidden="!docked"
        :data-action="gesture"
        :presence="presence"
        :name="prefs.name"
        :color="prefs.color"
        :style="
          docked
            ? null
            : {
                translate: `calc(${position.x}px - 50%) calc(${position.y}px - 50%)`,
                '--tilt': (tether?.tilt ?? 0) + 'deg',
              }
        "
      />
    </Teleport>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import AgentIdentity from './AgentIdentity.vue';
import XenosSpeech from './XenosSpeech.vue';
import { derivePresence } from '../agent-presence.js';
import { resolveAnchor, rover, layoutTick, flowPoint, flowSpeech } from '../rover.js';
import { prefs, pane } from '../presence.js';
import { sending } from '../conversation.js';
import { state } from '../state.js';

const motion = matchMedia('(prefers-reduced-motion: reduce)');
const position = ref({ x: 0, y: 0 });
const viewport = ref({ w: innerWidth, h: innerHeight });
const docked = computed(() => rover.value.mode === 'docked');
const gesture = ref('resting');
const flying = ref(false);
const speaking = ref(false);
const noticed = ref(null);
const tether = computed(() => (docked.value || flying.value ? null : (flowPoint.value ?? noticed.value)));
const presence = computed(() => {
  const base = derivePresence(state.value, false, null);
  return {
    ...base,
    label:
      {
        examining: 'Inspecting ' + (flowPoint.value?.symbol ?? 'a sample'),
        following: 'Following replay',
        paused: 'Replay paused',
        thinking: 'Checking evidence',
        noticing: 'Looking at ' + noticed.value?.symbol,
        listening: 'Listening',
      }[gesture.value] ?? base.label,
  };
});

let raf = 0,
  flight = null;
const dock = () => resolveAnchor('dock');
function rest() {
  cancelAnimationFrame(raf);
  flight = null;
  flying.value = false;
  if (!docked.value) rover.value = { mode: 'docked', target: null, label: '' };
}
// The same character leaves its socket, arcs to the evidence and returns.
// A moving destination stays attached to the same flight, even during replay.
function tick(now) {
  if (!flight) return;
  const { start, origin, destination, duration, home, arc } = flight;
  const t = Math.min(1, Math.max(0, (now - start) / duration));
  const k = t * t * (3 - 2 * t);
  position.value = {
    x: origin.x + (destination.x - origin.x) * k,
    y: origin.y + (destination.y - origin.y) * k - 4 * arc * k * (1 - k),
  };
  if (t < 1) {
    raf = requestAnimationFrame(tick);
    return;
  }
  if (home) {
    rest();
    return;
  }
  flight = null;
  flying.value = false;
}
function travel(to, home, symbol, continuous) {
  if (flight && flight.home === home && flight.symbol === symbol) {
    flight.destination = to;
    return;
  }
  const origin = docked.value ? dock() : position.value;
  if (!origin) return;
  const distance = Math.hypot(to.x - origin.x, to.y - origin.y);
  cancelAnimationFrame(raf);
  if (!home && (docked.value || rover.value.label !== symbol)) {
    rover.value = { mode: 'attached', target: 'cursor', label: symbol };
  }
  if (!home && (continuous || distance < 4) && !docked.value) {
    flight = null;
    flying.value = false;
    position.value = to;
    return;
  }
  position.value = { x: origin.x, y: origin.y };
  flight = {
    start: performance.now(),
    origin,
    destination: to,
    home,
    symbol,
    duration: Math.min(home ? 350 : 480, 190 + distance * 0.5),
    arc: Math.min(54, distance * 0.12, Math.max(0, Math.min(origin.y, to.y) - 30)),
  };
  flying.value = true;
  raf = requestAnimationFrame(tick);
}
function follow() {
  const expanded = !!document.querySelector('.tactical-island.is-expanded');
  if (motion.matches || pane.value || !prefs.value.investigate || document.hidden) {
    gesture.value = 'resting';
    rest();
    return;
  }
  const subject = state.value.phase === 'investigating' && state.value.focus;
  const anchor = subject && resolveAnchor('asset:' + subject);
  // A fresh alert can draw the character's attention without changing the user's focus.
  const symbol = speaking.value && prefs.value.monitor && flowSpeech.value?.attention;
  const signal = symbol && !anchor && !flowPoint.value && resolveAnchor('asset:' + symbol);
  noticed.value = signal ? { ...signal, dy: -34, action: 'noticing', symbol } : null;
  const p =
    flowPoint.value ??
    (anchor ? { ...anchor, dy: -34, action: 'examining', symbol: subject } : noticed.value);
  const previous = gesture.value;
  if (!p || expanded || sending.value) {
    gesture.value = sending.value ? 'thinking' : expanded ? 'listening' : 'resting';
    if (!docked.value) {
      const anchor = dock();
      if (anchor) travel(anchor, true, '', false);
      else rest();
    }
    return;
  }
  gesture.value = p.action;
  const nearby = Math.hypot(position.value.x - p.x, position.value.y - p.y - p.dy) < 85;
  const continuous =
    !docked.value &&
    previous === p.action &&
    (p.action === 'following' || (nearby && ['paused', 'attending'].includes(p.action))) &&
    rover.value.label === p.symbol;
  travel({ x: Math.max(21, p.x), y: p.y + p.dy }, false, p.symbol, continuous);
}
function resize() {
  viewport.value = { w: innerWidth, h: innerHeight };
  follow();
}
watch(
  [flowPoint, layoutTick, speaking, pane, sending, () => prefs.value.investigate, () => state.value.phase],
  follow,
  { flush: 'post' },
);
onMounted(() => {
  follow();
  motion.addEventListener('change', follow);
  document.addEventListener('visibilitychange', follow);
  window.addEventListener('resize', resize);
});
onUnmounted(() => {
  rest();
  motion.removeEventListener('change', follow);
  document.removeEventListener('visibilitychange', follow);
  window.removeEventListener('resize', resize);
});
</script>

<style scoped>
.xenos-layer {
  position: fixed;
  inset: 0;
  z-index: 60;
  pointer-events: none;
}
.tether {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.tether path {
  stroke: var(--signal);
  stroke-opacity: 0.7;
  stroke-width: 1;
  fill: none;
  stroke-dasharray: 2 4;
}
.tether circle {
  fill: var(--signal);
}
.tether .touch-ring {
  fill: none;
  stroke: var(--signal);
  stroke-width: 1px;
  transform-origin: center;
  transform-box: fill-box;
  animation: reach 0.84s ease-out forwards;
}
@keyframes reach {
  from {
    scale: 0.5;
    opacity: 1;
  }
  to {
    scale: 2.6;
    opacity: 0;
  }
}
.rover.docked {
  display: block;
  pointer-events: none;
  width: 48px;
  height: 48px;
}
.rover.traveling {
  position: absolute;
  top: 0;
  left: 0;
  translate: -50% -50%;
  width: 40px;
  height: 40px;
  filter: drop-shadow(0 6px 9px #07041080) drop-shadow(0 0 6px var(--signal-soft));
  will-change: translate;
  transition: rotate 0.22s ease-out;
}
.rover[data-action='examining'],
.rover[data-action='noticing'] {
  animation: curious 0.55s var(--ease-soft);
}
.rover[data-action='following'] {
  rotate: calc(6deg + var(--tilt, 0deg));
}
.rover[data-action='paused'] {
  rotate: -8deg;
}
.rover[data-action='listening'] {
  animation: greet 0.56s var(--ease-soft);
}
.rover[data-action='thinking']::before {
  content: '';
  position: absolute;
  inset: -2px;
  border-radius: 50%;
  border: 1px solid transparent;
  border-top-color: var(--signal);
  border-right-color: var(--signal-soft);
  animation: ponder 1.15s linear infinite;
}
.rover.docked {
  position: relative;
}
.rover.speaking::after {
  content: '';
  position: absolute;
  inset: 1px;
  border-radius: 50%;
  border: 1px solid var(--signal);
  animation: voice-wave 0.85s ease-out 2 both;
}
@keyframes voice-wave {
  from {
    opacity: 0.68;
    scale: 0.74;
  }
  to {
    opacity: 0;
    scale: 1.56;
  }
}
@keyframes curious {
  0% {
    rotate: 0deg;
  }
  60% {
    rotate: -16deg;
    scale: 1.13;
  }
  100% {
    rotate: 0deg;
  }
}
@keyframes greet {
  0% {
    rotate: 12deg;
  }
  35% {
    rotate: -9deg;
    scale: 1.09;
  }
  100% {
    rotate: 0deg;
  }
}
@keyframes ponder {
  to {
    rotate: 360deg;
  }
}
</style>

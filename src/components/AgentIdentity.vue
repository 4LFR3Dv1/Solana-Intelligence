<template>
  <svg
    ref="root"
    class="xenos"
    viewBox="0 0 64 64"
    role="img"
    :aria-label="'Xenos — ' + presence.label"
    data-testid="agent-identity"
    :data-identity="XENOS_IDENTITY.id"
    :data-expression="presence.expression"
    :data-target="presence.looking ? presence.focus : ''"
    :style="{ '--gaze-x': presence.gazeX + 'px', '--gaze-y': presence.gazeY + 'px' }"
  >
    <title>{{ 'Xenos — ' + presence.label }}</title>

    <defs>
      <radialGradient id="xenos-aura" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="currentColor" stop-opacity=".28" />
        <stop offset="60%" stop-color="currentColor" stop-opacity=".08" />
        <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
      </radialGradient>
      <linearGradient id="xenos-wing" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="currentColor" stop-opacity=".95" />
        <stop offset="100%" stop-color="currentColor" stop-opacity=".25" />
      </linearGradient>
    </defs>

    <circle class="aura" cx="32" cy="32" r="30" fill="url(#xenos-aura)" />

    <g class="orbit orbit-a">
      <path d="M32 6 A26 26 0 0 1 58 32" />
      <path d="M32 58 A26 26 0 0 1 6 32" />
    </g>
    <g class="orbit orbit-b">
      <circle cx="32" cy="32" r="23" />
    </g>

    <g class="petals">
      <path v-for="index in 6" :key="index" class="petal" :style="{ '--i': index - 1 }" d="M32 15.5 C34.6 19.4 34.2 25.6 32 28.5 C29.8 25.6 29.4 19.4 32 15.5 Z" />
    </g>

    <g class="sparks">
      <circle v-for="index in 4" :key="index" class="spark" :style="{ '--i': index - 1 }" cx="32" cy="8" r="1.1" />
    </g>

    <g class="shell">
      <path class="frame" d="M32 17.5 L44.5 24.5 V39.5 L32 46.5 L19.5 39.5 V24.5 Z" />
      <path class="face" d="M32 22.5 L39.5 26.8 V37.2 L32 41.5 L24.5 37.2 V26.8 Z" />
      <g class="gaze">
        <ellipse class="eye" cx="32" cy="30.5" rx="3.9" ry="2.9" />
        <circle class="pupil" cx="32" cy="30.5" r="1.15" />
        <path class="mouth" d="M30 36.2 Q32 37.3 34 36.2" />
      </g>
      <path class="crest" d="M30 19.6 H34" />
    </g>

    <g class="marks">
      <path d="M32 1 L33.6 4 L32 7 L30.4 4 Z" />
      <path d="M32 57 L33.6 60 L32 63 L30.4 60 Z" />
      <path d="M1 32 L4 30.4 L7 32 L4 33.6 Z" />
      <path d="M57 32 L60 30.4 L63 32 L60 33.6 Z" />
    </g>
  </svg>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { XENOS_IDENTITY } from '../agent-presence.js';

const props = defineProps({ presence: { type: Object, required: true } });

const root = ref(null);
let frame = 0;
let startedAt = 0;
let blinkAt = 0;
let scanning = 0;
const pointer = { x: -999, y: -999, active: false };

const expression = computed(() => props.presence.expression);

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

function onPointerMove(event) {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.active = true;
}
function onPointerLeave() {
  pointer.active = false;
  pointer.x = -999;
  pointer.y = -999;
}

function tick(now) {
  const element = root.value;
  if (!element) { frame = requestAnimationFrame(tick); return; }
  if (!startedAt) { startedAt = now; blinkAt = now + 2600; }

  const t = (now - startedAt) / 1000;
  const rect = element.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  let lookX = 0;
  let lookY = 0;
  let near = 0;
  if (pointer.active) {
    const dx = pointer.x - cx;
    const dy = pointer.y - cy;
    const distance = Math.hypot(dx, dy);
    near = clamp(1 - distance / 190, 0, 1);
    lookX = clamp(dx / 90, -1, 1) * (0.45 + near * 0.55);
    lookY = clamp(dy / 90, -1, 1) * (0.45 + near * 0.55);
  }

  element.style.setProperty('--look-x', lookX.toFixed(3));
  element.style.setProperty('--look-y', lookY.toFixed(3));
  element.style.setProperty('--near', near.toFixed(3));

  if (now > blinkAt) {
    element.classList.add('is-blinking');
    setTimeout(() => element.classList.remove('is-blinking'), 140);
    blinkAt = now + 2800 + Math.random() * 3400;
  }

  if (!scanning && now > 9000 && Math.random() < 0.004) {
    scanning = now + 1800;
    element.classList.add('is-scanning');
  }
  if (scanning && now > scanning) {
    scanning = 0;
    element.classList.remove('is-scanning');
  }

  frame = requestAnimationFrame(tick);
}

onMounted(() => {
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerleave', onPointerLeave);
  frame = requestAnimationFrame(tick);
});
onUnmounted(() => {
  cancelAnimationFrame(frame);
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerleave', onPointerLeave);
});
</script>

<style scoped>
.xenos{
  --body: var(--signal);
  --core: var(--brand-ink);
  --look-x: 0;
  --look-y: 0;
  --near: 0;
  width: 52px;
  height: 52px;
  display: block;
  flex: none;
  overflow: visible;
  color: var(--body);
}
.aura{opacity:.55;transition:opacity .4s ease}
.orbit{fill:none;stroke:currentColor;stroke-width:.7;transform-box:view-box;transform-origin:center}
.orbit-a{opacity:.35;animation:spin 26s linear infinite}
.orbit-b{opacity:.16;transform:rotate(18deg);animation:spin 40s linear infinite reverse}
.orbit-b circle{stroke-dasharray:1 6}
.petals{transform-box:view-box;transform-origin:center;animation:spin 18s linear infinite}
.petal{fill:url(#xenos-wing);stroke:currentColor;stroke-width:.4;transform-box:view-box;transform-origin:32px 32px;transform:rotate(calc(var(--i) * 60deg)) translateY(calc(-1.5px - var(--near) * 1.6px));animation:petal 4.2s ease-in-out infinite;animation-delay:calc(var(--i) * -.7s)}
.sparks{transform-box:view-box;transform-origin:center;animation:spin 12s linear infinite}
.spark{fill:currentColor;opacity:.5;transform-box:view-box;transform-origin:32px 32px;transform:rotate(calc(var(--i) * 90deg)) translateY(calc(-2px - var(--near) * 2px));animation:spark 2.6s ease-in-out infinite;animation-delay:calc(var(--i) * -.5s)}
.shell{transform-box:view-box;transform-origin:center}
.frame{fill:rgba(3,16,10,.92);stroke:currentColor;stroke-width:1}
.face{fill:#03100a;stroke:currentColor;stroke-width:.5;opacity:.9}
.crest{stroke:var(--core);stroke-width:1.4;stroke-linecap:round}
.gaze{transform:translate(calc(var(--look-x) * 3.2px), calc(var(--look-y) * 2.4px));transition:transform .28s cubic-bezier(.2,.8,.2,1)}
.eye{fill:var(--core);transition:transform .12s ease}
.pupil{fill:#03100a}
.mouth{fill:none;stroke:var(--core);stroke-width:.9;stroke-linecap:round;opacity:.75}
.marks{fill:currentColor;opacity:0;transform-box:view-box;transform-origin:center;transition:opacity .3s}
.marks path{transform:scale(.85)}
.is-blinking .eye{transform:scaleY(.12)}
.is-blinking .pupil{transform:scaleY(.12)}

/* expressions */
.xenos[data-expression="resting"]{--body:var(--signal-soft);opacity:.72}
.xenos[data-expression="resting"] .petals{animation-duration:34s}
.xenos[data-expression="resting"] .aura{opacity:.3}
.xenos[data-expression="observing"] .petals{animation-duration:22s}
.xenos[data-expression="attending"] .petals{animation-duration:14s}
.xenos[data-expression="attending"] .orbit-a{opacity:.6}
.xenos[data-expression="investigating"]{--body:var(--signal)}
.xenos[data-expression="investigating"] .petals{animation-duration:4.5s}
.xenos[data-expression="investigating"] .orbit-a{opacity:.75;animation-duration:9s}
.xenos[data-expression="investigating"] .aura{opacity:.85;animation:aura-pulse 1.6s ease-in-out infinite}
.xenos[data-expression="investigating"] .frame{animation:shell-contract 1.6s ease-in-out infinite}
.xenos[data-expression="finding"]{--body:var(--signal);--core:#f4ffe1}
.xenos[data-expression="finding"] .petals{animation-duration:3.2s}
.xenos[data-expression="finding"] .marks{opacity:.95}
.xenos[data-expression="finding"] .aura{opacity:1;animation:aura-pulse 1.1s ease-in-out infinite}
.xenos[data-expression="finding"] .shell{animation:burst .9s cubic-bezier(.2,.8,.2,1)}
.xenos[data-expression="resolved"]{--body:var(--signal-soft);--core:var(--brand-ink)}
.xenos[data-expression="dialogue"]{--body:var(--signal);--core:var(--brand-ink)}
.xenos[data-expression="resolved"] .petals{animation-duration:12s}
.xenos[data-expression="error"],.xenos[data-expression="unavailable"]{--body:var(--dim);--core:#c9bda6}
.xenos[data-expression="error"] .petals,.xenos[data-expression="unavailable"] .petals{animation-duration:40s}
.xenos[data-expression="error"] .aura,.xenos[data-expression="unavailable"] .aura{opacity:.18}
.xenos[data-expression="error"] .shell,.xenos[data-expression="unavailable"] .shell{transform:scale(.9) translateY(1.5px)}
.xenos[data-expression="error"] .eye,.xenos[data-expression="unavailable"] .eye{transform:scaleY(.3)}
.xenos[data-expression="error"] .mouth,.xenos[data-expression="unavailable"] .mouth{transform:rotate(4deg) translateY(1px);opacity:.4}

@keyframes spin{to{transform:rotate(360deg)}}
@keyframes petal{0%,100%{scale:1}50%{scale:1.12}}
@keyframes spark{0%,100%{opacity:.25}50%{opacity:.85}}
@keyframes aura-pulse{0%,100%{opacity:.55}50%{opacity:.95}}
@keyframes shell-contract{0%,100%{transform:scale(1)}50%{transform:scale(.94)}}
@keyframes burst{0%{transform:scale(1)}35%{transform:scale(1.18)}100%{transform:scale(1)}}

@media(prefers-reduced-motion:reduce){
  .xenos *{animation:none!important;transition:none!important}
}
@media(max-width:640px){.xenos{width:38px;height:38px}}
</style>

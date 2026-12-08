<template>
  <svg class="xenos" viewBox="0 0 64 64" role="img" :aria-label="'Xenos — '+presence.label" data-testid="agent-identity"
    :data-identity="XENOS_IDENTITY.id" :data-expression="presence.expression" :data-target="presence.looking?presence.focus:''"
    :style="{'--gaze-x':presence.gazeX+'px','--gaze-y':presence.gazeY+'px'}">
    <title>{{ 'Xenos — '+presence.label }}</title>
    <g class="orbit" fill="none" stroke="currentColor" stroke-width="1.25">
      <path d="M8 24 A25 25 0 0 1 24 8 M40 8 A25 25 0 0 1 56 24 M56 40 A25 25 0 0 1 40 56 M24 56 A25 25 0 0 1 8 40"/>
      <circle cx="32" cy="32" r="28" stroke-dasharray="1 7" opacity=".35"/>
    </g>
    <g class="body">
      <g class="wing nw"><path d="M13 12 H24 L29 17 L23 24 H12 V17 Z"/><path class="wing-cut" d="M17 16 H23 L25 18 L21 21 H16 Z"/></g>
      <g class="wing ne"><path d="M51 12 H40 L35 17 L41 24 H52 V17 Z"/><path class="wing-cut" d="M47 16 H41 L39 18 L43 21 H48 Z"/></g>
      <g class="wing sw"><path d="M13 52 H24 L29 47 L23 40 H12 V47 Z"/><path class="wing-cut" d="M17 48 H23 L25 46 L21 43 H16 Z"/></g>
      <g class="wing se"><path d="M51 52 H40 L35 47 L41 40 H52 V47 Z"/><path class="wing-cut" d="M47 48 H41 L39 46 L43 43 H48 Z"/></g>
      <path class="shell" d="M27 17 H37 L47 27 V37 L37 47 H27 L17 37 V27 Z"/>
      <path class="face" d="M27 22 H37 L42 27 V37 L37 42 H27 L22 37 V27 Z"/>
      <g class="gaze">
        <g class="eyes"><rect x="26" y="27" width="4" height="7" rx="1.4"/><rect x="34" y="27" width="4" height="7" rx="1.4"/></g>
        <path class="mouth" d="M29 37 H35" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </g>
      <path class="core-mark" d="M30 19 H34" stroke="#e2fff1" stroke-width="1.5" stroke-linecap="round"/>
    </g>
    <g class="finding-marks" fill="currentColor"><path d="M32 2 L34 5 L32 8 L30 5 Z M32 56 L34 59 L32 62 L30 59 Z M2 32 L5 30 L8 32 L5 34 Z M56 32 L59 30 L62 32 L59 34 Z"/></g>
  </svg>
</template>
<script setup>
import { XENOS_IDENTITY } from '../agent-presence.js';
defineProps({presence:{type:Object,required:true}});
</script>
<style scoped>
.xenos{width:46px;height:46px;display:block;flex:none;color:#50f29a;overflow:visible;--body:#42df85;--core:#b7ffe0}
.body,.orbit,.wing,.gaze,.eyes,.mouth,.finding-marks{transform-box:view-box;transform-origin:center;transition:transform .32s cubic-bezier(.2,.8,.2,1),opacity .25s ease,fill .25s ease}
.orbit{opacity:.28}.wing{fill:var(--body)}.wing-cut{fill:#082a1c;opacity:.85}.shell{fill:var(--body);stroke:var(--core);stroke-width:.8}.face{fill:#072318}.eyes{fill:var(--core);transform-origin:32px 30.5px}.mouth{opacity:.8}.gaze{transform:translate(var(--gaze-x),var(--gaze-y))}
.finding-marks{opacity:0;transform:scale(.8)}
.xenos[data-expression="observing"] .body{animation:breathe 5s ease-in-out infinite}
.xenos[data-expression="resting"] .body{transform:scale(.86);opacity:.58;animation:breathe 7s ease-in-out infinite}
.xenos[data-expression="resting"] .eyes{transform:scaleY(.22)}
.xenos[data-expression="resting"] .orbit{opacity:.12}
.xenos[data-expression="attending"] .orbit{opacity:.65;transform:rotate(15deg)}
.xenos[data-expression="attending"] .nw{transform:translate(-1px,-1px)}.xenos[data-expression="attending"] .se{transform:translate(1px,1px)}
.xenos[data-expression="investigating"] .orbit{opacity:.85;animation:scan 2.4s linear infinite}
.xenos[data-expression="investigating"] .nw{transform:translate(2px,2px)}.xenos[data-expression="investigating"] .ne{transform:translate(-2px,2px)}.xenos[data-expression="investigating"] .sw{transform:translate(2px,-2px)}.xenos[data-expression="investigating"] .se{transform:translate(-2px,-2px)}
.xenos[data-expression="investigating"] .eyes{transform:scaleY(.65)}
.xenos[data-expression="finding"]{color:#a4ffd8;--body:#5ff5b0;--core:#e2fff1}
.xenos[data-expression="finding"] .nw{transform:translate(-3px,-3px)}.xenos[data-expression="finding"] .ne{transform:translate(3px,-3px)}.xenos[data-expression="finding"] .sw{transform:translate(-3px,3px)}.xenos[data-expression="finding"] .se{transform:translate(3px,3px)}
.xenos[data-expression="finding"] .finding-marks{opacity:1;transform:scale(1)}
.xenos[data-expression="finding"] .orbit,.xenos[data-expression="resolved"] .orbit{opacity:.75}
.xenos[data-expression="resolved"] .eyes{transform:scaleY(.85)}
.xenos[data-expression="error"],.xenos[data-expression="unavailable"]{color:#b5a99a;--body:#7e7668;--core:#f0d8b4}
.xenos[data-expression="error"] .body,.xenos[data-expression="unavailable"] .body{transform:scale(.9);opacity:.65}
.xenos[data-expression="error"] .eyes,.xenos[data-expression="unavailable"] .eyes{transform:scaleY(.28)}
@keyframes breathe{0%,100%{translate:0 0}50%{translate:0 -1.5px}}
@keyframes scan{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.xenos,.xenos *{animation:none!important;transition:none!important}}
@media(max-width:640px){.xenos{width:34px;height:34px}}
</style>

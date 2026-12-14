<script setup>
import { computed } from 'vue';
import { XENOS_IDENTITY } from '../agent-presence.js';
const props = defineProps({
  name: { type: String, default: 'Xenos' },
  presence: { type: Object, required: true },
  color: { type: String, default: 'Iris' },
  size: { type: Number, default: 112 },
});
const source = computed(() => '/brand/xenos-' + props.size + '.webp');
const angle = computed(() => ({ Lime: -168, Tide: -107, Ember: 108, Iris: 0 })[props.color] || 0);
</script>
<template>
  <span
    class="xenos"
    role="img"
    :aria-label="name + ' · ' + presence.label"
    :data-identity="XENOS_IDENTITY.id"
    data-testid="agent-identity"
    :data-expression="presence.expression"
    :style="{ '--tone': angle + 'deg' }"
  >
    <img
      :src="source"
      :srcset="size === 1000 ? '/brand/xenos-480.webp 480w, /brand/xenos-1000.webp 1000w' : undefined"
      :sizes="size === 1000 ? '(max-width:725px) min(55vw,273px), min(31vw,470px)' : undefined"
      alt=""
      :width="size"
      :height="size"
      draggable="false"
      :fetchpriority="size === 1000 ? 'high' : 'auto'"
    />
  </span>
</template>
<style scoped>
.xenos {
  display: inline-grid;
  place-items: center;
  width: 46px;
  height: 46px;
  flex: none;
  line-height: 0;
}
.xenos img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: hue-rotate(var(--tone));
  transition: filter var(--glide) var(--ease-soft);
  animation: si-float 6s ease-in-out infinite;
}
.xenos[data-expression='investigating'] img {
  filter: hue-rotate(var(--tone)) drop-shadow(0 0 6px var(--signal));
  animation-duration: 1.6s;
}
.xenos[data-expression='attending'] img {
  rotate: -6deg;
}
.xenos[data-expression='error'] img {
  filter: hue-rotate(var(--tone)) saturate(0.5);
}
.xenos[data-expression='finding'] img {
  filter: hue-rotate(var(--tone)) drop-shadow(0 0 8px var(--signal));
}
</style>

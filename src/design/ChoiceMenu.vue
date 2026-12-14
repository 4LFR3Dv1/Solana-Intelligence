<script setup>
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
import { Check, ChevronDown } from 'lucide-vue-next';

const props = defineProps({
  label: { type: String, required: true },
  options: { type: Array, required: true },
  disabled: Boolean,
});
const model = defineModel();
const emit = defineEmits(['change']);
const trigger = ref(null),
  list = ref(null),
  expanded = ref(false),
  active = ref(0),
  position = ref({});
const id = 'choices-' + useId();
const selected = computed(() => props.options.findIndex(([value]) => value === model.value));
const valueText = computed(() => props.options[selected.value]?.[1] ?? 'Choose…');
let buffer = '',
  last = 0;
function place() {
  const el = trigger.value;
  if (!el || !list.value) return;
  const r = el.getBoundingClientRect();
  const width = Math.min(
    innerWidth - 24,
    Math.max(r.width, props.options.some((o) => String(o[1]).length > 14) ? 286 : 186),
  );
  const below = innerHeight - r.bottom - 18,
    above = r.top - 18;
  const up = below < Math.min(304, props.options.length * 42 + 16) && above > below;
  position.value = {
    width: width + 'px',
    left: Math.max(12, Math.min(r.left, innerWidth - width - 12)) + 'px',
    maxHeight: Math.min(304, Math.max(56, up ? above : below)) + 'px',
    ...(up ? { bottom: innerHeight - r.top + 6 + 'px' } : { top: r.bottom + 6 + 'px' }),
    '--choice-color': getComputedStyle(el).getPropertyValue('--signal').trim() || '#c3adff',
  };
}
function move(index) {
  active.value = Math.min(Math.max(index, 0), props.options.length - 1);
  nextTick(() => list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' }));
}
function close() {
  expanded.value = false;
  buffer = '';
}
function outside(e) {
  if (!list.value?.contains(e.target) && !trigger.value?.contains(e.target)) close();
}
function scrolled(e) {
  if (!list.value?.contains(e.target)) close();
}
function cleanup() {
  window.removeEventListener('pointerdown', outside, true);
  window.removeEventListener('scroll', scrolled, true);
  window.removeEventListener('resize', place);
}
onBeforeUnmount(cleanup);
watch(expanded, async (shown) => {
  cleanup();
  if (!shown) return;
  await nextTick();
  if (!list.value) return;
  place();
  move(active.value);
  window.addEventListener('pointerdown', outside, true);
  window.addEventListener('scroll', scrolled, true);
  window.addEventListener('resize', place);
});
watch(
  () => props.disabled,
  (v) => {
    if (v) close();
  },
);
watch(
  () => props.options.length,
  (n) => {
    if (!n) close();
    else if (expanded.value) move(active.value);
  },
);
function show() {
  if (props.disabled || !props.options.length) return;
  trigger.value.focus({ preventScroll: true });
  active.value = Math.max(0, selected.value);
  expanded.value = true;
}
function pick(i) {
  const row = props.options[i];
  close();
  if (row && model.value !== row[0]) {
    model.value = row[0];
    emit('change', row[0]);
  }
  trigger.value?.focus({ preventScroll: true });
}
function key(e) {
  if (e.ctrlKey || e.metaKey || e.isComposing) return;
  if (e.key === 'Tab') {
    close();
    return;
  }
  if (e.key === 'Escape' && !expanded.value) return;
  const printable = e.key.length === 1 && e.key !== ' ';
  if (!printable && !['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape') return close();
  if (e.key === 'Enter' || e.key === ' ') return expanded.value ? pick(active.value) : show();
  if (!expanded.value) show();
  if (printable) {
    const now = Date.now();
    buffer = (now - last < 600 ? buffer : '') + e.key.toLowerCase();
    last = now;
    const index = props.options.findIndex((o) => String(o[1]).toLowerCase().startsWith(buffer));
    if (index >= 0) move(index);
  } else
    move(
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? props.options.length - 1
          : active.value + (e.key === 'ArrowDown' ? 1 : -1),
    );
}
</script>
<template>
  <button
    type="button"
    class="si-choice"
    role="combobox"
    ref="trigger"
    :aria-label="label"
    :disabled="disabled || !options.length"
    aria-haspopup="listbox"
    :aria-expanded="expanded"
    :aria-controls="expanded ? id : undefined"
    :aria-activedescendant="expanded ? id + '-' + active : undefined"
    @keydown="key"
    @click.stop="expanded ? close() : show()"
    @blur="close"
  >
    <span>{{ valueText }}</span
    ><ChevronDown :size="15" aria-hidden="true" />
  </button>
  <Teleport to="body">
    <div
      v-if="expanded"
      ref="list"
      class="si-choice-list"
      :style="position"
      :id="id"
      role="listbox"
      :aria-label="label"
      @mousedown.prevent
      @click.stop
    >
      <div
        v-for="([value, title], i) in options"
        :key="i"
        :id="id + '-' + i"
        role="option"
        :aria-selected="selected === i"
        :class="{ highlight: active === i }"
        :data-value="value"
        @pointermove="active = i"
        @click="pick(i)"
      >
        <span>{{ title }}</span
        ><Check v-if="selected === i" :size="16" />
      </div>
    </div>
  </Teleport>
</template>

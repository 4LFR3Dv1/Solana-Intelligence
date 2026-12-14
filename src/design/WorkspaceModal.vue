<script setup>
import { X } from 'lucide-vue-next';
defineProps({ panel: String });
defineEmits(['close']);
</script>
<template>
  <Transition
    name="si-modal"
    @before-leave="
      (el) => {
        el.inert = true;
      }
    "
  >
    <div v-if="panel" class="si-backdrop si-ui" @click.self="$emit('close')">
      <section
        :key="panel"
        class="si-sheet"
        :data-panel="panel"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        :aria-label="panel"
      >
        <header class="si-row">
          <slot name="identity" />
          <button type="button" @click="$emit('close')" aria-label="Close" data-hint="Close (Esc)">
            <X :size="17" />
          </button>
        </header>
        <slot />
      </section>
    </div>
  </Transition>
</template>

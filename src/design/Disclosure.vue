<script setup>
import { ref, useId } from 'vue';
import { ChevronDown } from 'lucide-vue-next';
defineProps({ title: String });
const open = ref(false),
  id = useId();
</script>
<template>
  <div class="si-disclosure" :class="{ expanded: open }">
    <button type="button" :aria-expanded="open" :aria-controls="id" @click="open = !open">
      {{ title }}<ChevronDown :size="16" />
    </button>
    <div :id="id" v-show="open" class="si-disclosed"><slot /></div>
  </div>
</template>

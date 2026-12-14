<script setup>
import { ref, onBeforeUnmount, nextTick } from 'vue';
import { confirmAction } from './confirm.js';
import AgentIdentity from '../components/AgentIdentity.vue';
const dialog = ref(null),
  current = ref(null);
let resolve;
function finish(ok) {
  dialog.value?.close();
  current.value = null;
  resolve?.(ok);
  resolve = null;
}
confirmAction.open = async (request, done) => {
  if (resolve) return done(false);
  current.value = request;
  resolve = done;
  await nextTick();
  dialog.value?.showModal();
};
onBeforeUnmount(() => {
  finish(false);
  delete confirmAction.open;
});
</script>
<template>
  <dialog
    ref="dialog"
    class="si-confirm"
    aria-labelledby="confirm-heading"
    aria-describedby="confirm-detail"
    @cancel.prevent="finish(false)"
    @keydown.stop
    @click.self="finish(false)"
  >
    <section v-if="current">
      <AgentIdentity :presence="{ label: 'Review', expression: 'attending' }" />
      <h2 id="confirm-heading">{{ current.title }}</h2>
      <p id="confirm-detail">{{ current.message }}</p>
      <footer>
        <button type="button" autofocus @click="finish(false)">Cancel</button>
        <button type="button" class="approve" @click="finish(true)">{{ current.action }}</button>
      </footer>
    </section>
  </dialog>
</template>

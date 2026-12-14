import { watch, onMounted, onUnmounted, nextTick } from 'vue';
import { pane, me, target, pending, open } from '../presence.js';

// The nav and the workspace are inert while a sheet is open.
export function useDialog() {
  let trigger;
  const dialog = () => document.querySelector('.si-ui:not([inert]) [role="dialog"]');
  const controls = () =>
    [
      ...(dialog()?.querySelectorAll(
        'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
      ) ?? []),
    ].filter((el) => el.getClientRects().length);
  const focus = () => {
    const root = dialog();
    (root?.querySelector('[data-initial-focus]') ?? root)?.focus({ preventScroll: true });
  };
  function keyboard(e) {
    if (e.defaultPrevented || e.isComposing) return;
    if (!pane.value) {
      if (
        e.key === '/' &&
        me.value &&
        !target &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        !e.target.closest('input,textarea,select,[contenteditable]')
      ) {
        e.preventDefault();
        open('discover');
      }
      return;
    }
    if (e.key === 'Escape' && !pending.value) open();
    if (e.key !== 'Tab') return;
    const items = controls();
    const first = items[0],
      last = items.at(-1);
    if (!first) return;
    if (e.shiftKey && (e.target === first || e.target === dialog())) {
      e.preventDefault();
      last.focus();
    }
    if (!e.shiftKey && e.target === last) {
      e.preventDefault();
      first.focus();
    }
  }
  watch(
    pane,
    async (next, prev) => {
      if (!prev) trigger = document.activeElement;
      await nextTick();
      if (next) focus();
      else if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      else document.querySelector('.si-nav button')?.focus({ preventScroll: true });
    },
    { flush: 'sync' },
  );
  onMounted(() => {
    if (pane.value) focus();
    window.addEventListener('keydown', keyboard);
  });
  onUnmounted(() => window.removeEventListener('keydown', keyboard));
}

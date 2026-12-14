// One floating layer for all routes, including controls added after navigation.
export function installHints() {
  const tip = document.createElement('div');
  tip.id = 'si-hint';
  tip.hidden = true;
  document.body.append(tip);
  let anchor,
    timer,
    problem = false,
    previous;
  function clear() {
    clearTimeout(timer);
    if (anchor) {
      if (previous) anchor.setAttribute('aria-describedby', previous);
      else anchor.removeAttribute('aria-describedby');
    }
    anchor = null;
    problem = false;
    tip.hidden = true;
  }
  function show(el, text, invalid = false) {
    if (!el.isConnected || !text) return;
    clear();
    anchor = el;
    problem = invalid;
    previous = el.getAttribute('aria-describedby');
    el.setAttribute('aria-describedby', [previous, tip.id].filter(Boolean).join(' '));
    tip.className = invalid ? 'si-hint problem' : 'si-hint';
    tip.setAttribute('role', invalid ? 'alert' : 'tooltip');
    tip.textContent = text;
    tip.hidden = false;
    const rect = el.getBoundingClientRect();
    const x = rect.left + (rect.width - tip.offsetWidth) / 2;
    const top = rect.top - tip.offsetHeight - 9;
    tip.style.left = Math.max(8, Math.min(x, innerWidth - tip.offsetWidth - 8)) + 'px';
    tip.style.top = (top > 8 ? top : rect.bottom + 9) + 'px';
  }
  function hint(event) {
    if (problem || event.pointerType === 'touch') return;
    const el = event.target.closest('[data-hint]');
    if (!el || el === anchor) return;
    clear();
    timer = setTimeout(() => show(el, el.dataset.hint), 430);
  }
  function leave(event) {
    const el = event.target.closest('[data-hint]');
    if (!problem && el && !el.contains(event.relatedTarget)) clear();
  }
  document.addEventListener('pointerover', hint);
  document.addEventListener('pointerout', leave);
  document.addEventListener('focusin', hint);
  document.addEventListener('focusout', clear);
  document.addEventListener('pointerdown', clear, true);
  document.addEventListener('keydown', clear, true);
  document.addEventListener('input', clear, true);
  window.addEventListener('resize', clear);
  window.addEventListener('scroll', clear, true);
  let firstInvalid = null;
  document.addEventListener(
    'invalid',
    (e) => {
      const field = e.target;
      if (!field.form || !field.closest('#app')) return;
      e.preventDefault();
      if (firstInvalid) return;
      firstInvalid = field;
      requestAnimationFrame(() => {
        firstInvalid = null;
        if (!field.isConnected || field.validity.valid) return;
        const v = field.validity;
        const message = v.valueMissing
          ? field.type === 'checkbox'
            ? 'Confirm this choice to continue.'
            : 'Complete this field to continue.'
          : v.tooShort
            ? 'Enter at least ' + field.minLength + ' characters.'
            : v.patternMismatch
              ? field.dataset.hint || 'Use the format shown below.'
              : field.validationMessage;
        field.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        field.focus({ preventScroll: true });
        requestAnimationFrame(() => {
          if (document.activeElement === field && !field.validity.valid) show(field, message, true);
        });
      });
    },
    true,
  );
}

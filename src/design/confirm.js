export function confirmAction(title, message, action) {
  return new Promise((resolve) => {
    if (!confirmAction.open) return resolve(false);
    confirmAction.open({ title, message, action }, resolve);
  });
}

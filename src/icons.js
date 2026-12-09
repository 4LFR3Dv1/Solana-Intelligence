import { reactive } from 'vue';

export const icons = reactive({});
let loading = null;

export async function loadIcons(symbols) {
  if (!symbols?.length || loading) return loading;
  loading = (async () => {
    try {
      const res = await fetch(`/api/icons?symbols=${symbols.join(',')}`);
      if (!res.ok) return;
      const data = await res.json();
      Object.assign(icons, data);
    } catch { /* icons are cosmetic */ }
    finally { loading = null; }
  })();
  return loading;
}

export const iconFor = (symbol, fallback = true) => icons[symbol] ?? (fallback ? `/api/icon/${symbol}` : null);

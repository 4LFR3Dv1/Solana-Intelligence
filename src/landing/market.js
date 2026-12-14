import { ref, computed, onMounted, onUnmounted } from 'vue';
const examples = [
  [
    'solana',
    'SOL',
    'Solana',
    140,
    3.28,
    [128, 129, 126, 134, 133, 135, 132, 135, 136, 134, 138, 136, 142, 140],
  ],
  [
    'jupiter-exchange-solana',
    'JUP',
    'Jupiter',
    0.62,
    -1.71,
    [0.67, 0.68, 0.66, 0.67, 0.64, 0.62, 0.61, 0.62, 0.63, 0.64, 0.63, 0.62, 0.61, 0.62],
  ],
  [
    'bonk',
    'BONK',
    'Bonk',
    0.0000215,
    5.32,
    [18, 17, 18, 19, 17, 17, 18, 19, 21, 19, 20, 20, 22, 21.5].map((v) => v / 1e6),
  ],
  [
    'raydium',
    'RAY',
    'Raydium',
    2.41,
    2.07,
    [2.25, 2.22, 2.26, 2.22, 2.32, 2.3, 2.4, 2.32, 2.35, 2.42, 2.39, 2.41],
  ],
  [
    'jito-governance-token',
    'JTO',
    'Jito',
    1.87,
    -2.84,
    [2, 1.94, 1.88, 1.95, 2, 1.9, 1.82, 1.85, 1.91, 1.89, 1.87],
  ],
].map(([id, symbol, name, price, change24h, sparkline]) => ({
  id,
  symbol,
  name,
  price,
  change24h,
  sparkline,
}));
export const money = (v) =>
  Number.isFinite(v)
    ? v < 1
      ? '$' + v.toPrecision(4)
      : v.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
    : '—';
export const change = (v) => (Number.isFinite(v) ? (v > 0 ? '+' : '') + v.toFixed(2) + '%' : '—');
export function useMarket() {
  const coins = ref(examples),
    icons = ref({}),
    asOf = ref(null),
    selected = ref('solana');
  const active = computed(() => coins.value.find((a) => a.id === selected.value) ?? coins.value[0]);
  const controller = new AbortController();
  async function read(path) {
    const res = await fetch(path, { credentials: 'omit', signal: controller.signal });
    if (!res.ok) throw new Error('No snapshot');
    return res.json();
  }
  onMounted(async () => {
    try {
      const preferred = examples.map((e) => e.id).join(',');
      const snapshot = await read('/api/market?preview=' + encodeURIComponent(preferred));
      const ordered = snapshot.assets;
      if (!ordered.length || !snapshot.fetchedAt) return;
      coins.value = ordered;
      asOf.value = snapshot.fetchedAt;
      icons.value = await read(
        '/api/icons?symbols=' + encodeURIComponent(ordered.map((c) => c.symbol).join(',')),
      );
    } catch {
      /* Illustrative mode remains available when market data is unavailable. */
    }
  });
  onUnmounted(() => controller.abort());
  return { coins, active, icons, asOf, selected };
}

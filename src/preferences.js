export const palette = { Lime: '#b7ff5f', Tide: '#55ebcd', Iris: '#be9cff', Ember: '#ffa67b' };
export const voices = ['Brief', 'Analytical', 'Beginner'];
export const modules = {
  watch: 'Watchlist',
  alerts: 'Market alerts',
  dossier: 'Asset dossier',
  volume_surge: 'Market pulse',
  asset_evidence: 'Investigation evidence',
};
export const defaults = () => ({
  name: 'Xenos',
  color: 'Iris',
  voice: 'Brief',
  bio: '',
  assets: ['solana', 'jupiter-exchange-solana', 'bonk'],
  widgets: Object.keys(modules),
  positions: {},
  mirror: false,
  monitor: true,
  investigate: true,
  researchCap: 0,
  tradeCap: 0,
  assist: true,
  threshold: 4,
});

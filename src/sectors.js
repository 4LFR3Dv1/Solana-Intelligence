export const SECTOR_COLORS = {
  defi: '137,187,182',
  meme: '246,189,96',
  lst: '183,255,95',
  infra: '154,167,255',
  other: '156,181,166',
};

export const SECTOR_LABELS = {
  defi: 'DEFI',
  meme: 'MEME',
  lst: 'LST',
  infra: 'INFRA',
  other: 'OTHER',
};

const MAP = {
  SOL: 'infra', PYTH: 'infra', JTO: 'lst', STRK: 'infra', LINK: 'infra', INJ: 'defi',
  JUP: 'defi', RAY: 'defi', ORCA: 'defi', AAVE: 'defi', ENA: 'defi', CRV: 'defi', LDO: 'defi',
  BONK: 'meme', WIF: 'meme', TRUMP: 'meme', PENGU: 'meme', PUMP: 'meme', POPCAT: 'meme', FARTCOIN: 'meme',
  MSOL: 'lst', JITOSOL: 'lst', BSOL: 'lst', JUPSOL: 'lst', INF: 'lst',
};

export function sectorOf(asset) {
  return asset?.sector ?? MAP[(asset?.symbol || '').toUpperCase()] ?? 'other';
}

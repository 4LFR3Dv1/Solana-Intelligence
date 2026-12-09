export const SURGE_THRESHOLD = 2;
export const isSurge = asset => Number.isFinite(asset.rvol) && asset.rvol >= SURGE_THRESHOLD;

export const initialState = () => ({
  focus: null,
  filter: 'all',
  widgets: ['volume_surge'],
  phase: 'observing',
  status: 'loading',
  fetchedAt: null,
  error: null,
  investigation: null,
  finding: null,
});

const allowedWidgets = new Set(['volume_surge', 'asset_evidence']);

function clearFinding(state) {
  state.phase = 'observing';
  state.investigation = null;
  state.finding = null;
  state.widgets = state.widgets.filter(id => id !== 'asset_evidence');
}

export function transition(state, command, assets) {
  if (!command || typeof command !== 'object' || Array.isArray(command)) throw Error('Invalid command');
  const next = { ...state, widgets: [...state.widgets] };
  const assetFor = symbol => {
    const asset = assets.find(a => a.symbol === symbol);
    if (!asset) throw Error('Unknown asset');
    return asset;
  };

  switch (command.type) {
    case 'apply_snapshot':
      if (typeof command.fetchedAt !== 'string') throw Error('Invalid snapshot');
      next.status = 'ready';
      next.error = null;
      next.fetchedAt = command.fetchedAt;
      if (next.phase === 'error') next.phase = 'observing';
      if (next.focus && !assets.some(a => a.symbol === next.focus)) { clearFinding(next); next.focus = null; }
      break;

    case 'market_error':
      next.status = 'error';
      next.error = String(command.error || 'market unavailable').slice(0, 240);
      if (next.phase === 'investigating') { next.investigation = null; next.phase = 'error'; }
      break;

    case 'focus_asset':
      assetFor(command.symbol);
      if (next.focus !== command.symbol) clearFinding(next);
      next.focus = command.symbol;
      if (!next.finding) next.phase = 'observing';
      break;

    case 'filter_market':
      if (!['all', 'surge'].includes(command.filter)) throw Error('Unknown filter');
      if (next.filter !== command.filter || next.focus !== null) clearFinding(next);
      next.filter = command.filter;
      next.focus = null;
      break;

    case 'reset_view':
      clearFinding(next);
      next.focus = null;
      next.filter = 'all';
      break;

    case 'return_to_island':
      if (next.phase === 'finding') next.phase = 'dialogue';
      break;

    case 'open_widget':
      if (!allowedWidgets.has(command.widget)) throw Error('Unknown widget');
      if (command.widget === 'asset_evidence' && !next.finding) throw Error('No finding');
      if (!next.widgets.includes(command.widget)) next.widgets.push(command.widget);
      break;

    case 'close_widget':
      if (!allowedWidgets.has(command.widget)) throw Error('Unknown widget');
      next.widgets = next.widgets.filter(id => id !== command.widget);
      break;

    case 'start_investigation':
      assetFor(command.symbol);
      if (typeof command.requestId !== 'string' || !command.requestId || command.requestId.length > 100) throw Error('Invalid request');
      clearFinding(next);
      next.focus = command.symbol;
      next.filter = 'all';
      next.phase = 'investigating';
      next.error = null;
      next.investigation = { id: command.requestId, symbol: command.symbol };
      break;

    case 'resolve_investigation': {
      if (next.phase !== 'investigating' || next.investigation?.id !== command.requestId) throw Error('Stale investigation');
      const evidence = command.finding;
      if (!evidence || evidence.symbol !== next.investigation.symbol) throw Error('Mismatched evidence');
      if (evidence.rvol != null && (!Number.isFinite(evidence.rvol) || evidence.rvol < 0)) throw Error('Invalid evidence');
      if (!Number.isFinite(evidence.price) || evidence.price < 0) throw Error('Invalid evidence');
      if (typeof evidence.source !== 'string' || !evidence.source) throw Error('Evidence without source');
      if (typeof evidence.fetchedAt !== 'string' || Number.isNaN(Date.parse(evidence.fetchedAt))) throw Error('Evidence without timestamp');
      next.finding = {
        id: next.investigation.id,
        symbol: evidence.symbol,
        name: evidence.name ?? evidence.symbol,
        rvol: Number.isFinite(evidence.rvol) ? evidence.rvol : null,
        price: evidence.price,
        change24h: Number.isFinite(evidence.change24h) ? evidence.change24h : null,
        threshold: Number.isFinite(evidence.rvol) ? SURGE_THRESHOLD : null,
        anomaly: Number.isFinite(evidence.rvol) && evidence.rvol >= SURGE_THRESHOLD,
        source: evidence.source,
        fetchedAt: evidence.fetchedAt,
        liquidityUsd: Number.isFinite(evidence.liquidityUsd) ? evidence.liquidityUsd : null,
        volumeLast24h: Number.isFinite(evidence.volumeLast24h) ? evidence.volumeLast24h : null,
        volumeAvg7d: Number.isFinite(evidence.volumeAvg7d) ? evidence.volumeAvg7d : null,
        sources: Array.isArray(evidence.sources) ? evidence.sources.slice(0, 4) : [],
        trace: Array.isArray(evidence.trace) ? evidence.trace.slice(0, 24) : [],
        news: Array.isArray(evidence.news) ? evidence.news.slice(0, 6) : [],
        observationId: typeof evidence.observationId === 'string' ? evidence.observationId : null,
        model: typeof evidence.model === 'string' ? evidence.model : null,
        document: evidence.document && Array.isArray(evidence.document.blocks) ? evidence.document : null,
        runId: typeof evidence.runId === 'string' ? evidence.runId : null,
        usage: evidence.usage ?? null,
        durationMs: Number.isFinite(evidence.durationMs) ? evidence.durationMs : null,
      };
      next.phase = 'finding';
      next.investigation = null;
      if (!next.widgets.includes('asset_evidence')) next.widgets.push('asset_evidence');
      break;
    }

    case 'fail_investigation':
      if (next.phase !== 'investigating' || next.investigation?.id !== command.requestId) throw Error('Stale investigation');
      clearFinding(next);
      next.phase = 'error';
      next.error = String(command.error || 'investigation failed').slice(0, 240);
      break;

    default:
      throw Error('Unsupported command');
  }
  return next;
}

export const visibleAssets = (state, assets) => state.filter === 'surge' ? assets.filter(isSurge) : assets;

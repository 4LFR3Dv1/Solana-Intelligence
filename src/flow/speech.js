// Short observations use the same samples as the evidence card. Never quote a
// position interpolated between two prices on the canvas.
export function describeMove(symbol, delta, voice, peak = false, span = 'this interval') {
  if (!symbol || !Number.isFinite(delta)) return '';
  const size = Math.abs(delta);
  const amount = size > 0 && size < 0.005 ? 'under 0.01%' : size.toFixed(2) + '%';
  const direction = delta > 0 ? 'up' : 'down';
  if (!size) return symbol + ' was flat ' + span + '.';
  if (voice === 'Beginner') {
    return symbol + ' went ' + direction + ' by ' + amount + ' ' + span + '.';
  }
  if (voice === 'Analytical') {
    return (
      symbol +
      ' ' +
      (size < 0.005 ? direction + ' ' : delta > 0 ? '+' : '−') +
      amount +
      ' · ' +
      (peak ? 'largest historical interval move' : span) +
      '.'
    );
  }
  if (peak) return 'There it is! ' + symbol + ' went ' + direction + ' ' + amount + ' in one step.';
  return symbol + ' moved ' + direction + ' ' + amount + ' ' + span + '.';
}

export function describeSignal(event) {
  const reason = event?.reason;
  if (event?.type === 'volume_surge' && Number.isFinite(reason?.rvol))
    return 'Volume is ' + reason.rvol.toFixed(2) + '× the seven-day average';
  const delta = event?.type === 'liquidity_shift' ? reason?.delta : (reason?.change24h ?? event?.change24h);
  if (!Number.isFinite(delta)) return '';
  const pct = (delta >= 0 ? '+' : '') + delta.toFixed(2) + '%';
  if (event.type === 'liquidity_shift') return 'Liquidity ' + pct;
  return event.type === 'momentum' ? pct + ' over 24h' : '';
}

export function describeReceipt(record, voice) {
  if (!record?.symbol) return '';
  const { symbol, kind, strategy: s, microUSDC } = record;
  if (kind === 'strategy' && Number.isFinite(s?.value) && Number.isFinite(s.threshold)) {
    const reading = s.value.toFixed(2) + s.unit;
    const limit = s.threshold + s.unit;
    if (voice === 'Beginner')
      return (
        symbol +
        ' · ' +
        s.name +
        ' measured ' +
        reading +
        '. Your rule ' +
        (s.met ? 'reached ' : 'stayed below ') +
        limit +
        '.'
      );
    if (voice === 'Analytical')
      return symbol + ' · ' + s.name + ' ' + reading + (s.met ? ' ≥ ' : ' < ') + limit + ' · CoinGecko.';
    return (
      symbol + ' · ' + s.name + ' ' + reading + '. ' + (s.met ? 'Threshold reached.' : 'Below ' + limit + '.')
    );
  }
  if (kind === 'dataPurchase' && record.signature && Number.isSafeInteger(microUSDC)) {
    return (
      symbol +
      ' · ' +
      microUSDC / 1e6 +
      ' USDC confirmed. ' +
      (record.evidence ? 'I saved the data.' : 'Data missing. Check your receipt.')
    );
  }
  if (kind === 'swap' && record.signature) return symbol + ' swap finalized. I saved the Solana receipt.';
  return '';
}

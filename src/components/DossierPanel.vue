<template>
  <aside class="dossier">
    <header class="asset-bar">
      <img v-if="icons[symbol] && !failed[symbol]" class="asset-icon" :src="icons[symbol]" alt="" @error="failed[symbol] = true" />
      <span v-else class="asset-icon monogram">{{ symbol.slice(0, 2) }}</span>
      <div class="asset-meta">
        <strong>{{ detail?.asset.name ?? symbol }}</strong>
        <span>{{ symbol }}<template v-if="detail?.asset.rank"> · #{{ detail.asset.rank }}</template></span>
      </div>
    </header>

    <nav class="tabs">
      <button v-for="tab in tabs" :key="tab.id" :class="{ active: active === tab.id }" @click="active = tab.id">{{ tab.label }}</button>
    </nav>

    <div class="body">
      <p v-if="error" class="empty">{{ error }}</p>
      <p v-else-if="!detail" class="empty">Loading {{ symbol }}…</p>

      <template v-else>
        <div class="asset-head">
          <div class="price">{{ price(detail.asset.price) }}</div>
          <div class="delta" :class="dir(detail.asset.change24h)">{{ pct(detail.asset.change24h) }}</div>
          <div class="rank">#{{ detail.asset.rank ?? '--' }}</div>
        </div>

        <section v-if="active === 'market'" class="pane">
          <div class="grid">
            <div><span>7d</span><b :class="dir(detail.asset.change7d)">{{ pct(detail.asset.change7d) }}</b></div>
            <div><span>30d</span><b :class="dir(detail.asset.change30d)">{{ pct(detail.asset.change30d) }}</b></div>
            <div><span>Market cap</span><b>{{ usd(detail.asset.marketCap) }}</b></div>
            <div><span>FDV</span><b>{{ usd(detail.asset.fdv) }}</b></div>
            <div><span>24h volume</span><b>{{ usd(detail.asset.volume24h) }}</b></div>
            <div><span>RVOL</span><b>{{ (detail.rvol ?? detail.asset.rvol)?.toFixed(2) ?? '--' }}×</b></div>
            <div><span>Liquidity</span><b>{{ usd(detail.asset.liquidityUsd) }}</b></div>
            <div><span>Liq / mcap</span><b>{{ ratio(detail.asset.liquidityUsd, detail.asset.marketCap) }}</b></div>
            <div><span>Circulating</span><b>{{ supply(detail.asset.circulating) }}</b></div>
            <div><span>Total supply</span><b>{{ supply(detail.asset.totalSupply) }}</b></div>
            <div><span>ATH</span><b>{{ price(detail.asset.ath) }}</b></div>
            <div><span>From ATH</span><b :class="dir(detail.asset.athChange)">{{ pct(detail.asset.athChange) }}</b></div>
          </div>

          <div class="bars">
            <div class="bar-row">
              <span>7d range</span>
              <div class="bar"><i :style="{ left: rangePosition + '%' }"></i></div>
              <small>{{ price(range.low) }}–{{ price(range.high) }}</small>
            </div>
            <div class="bar-row">
              <span>From ATH</span>
              <div class="bar"><i :style="{ width: fromAth + '%' }"></i></div>
              <small>{{ pct(detail.asset.athChange) }}</small>
            </div>
            <div class="bar-row">
              <span>Supply</span>
              <div class="bar"><i :style="{ width: supplyPct + '%' }"></i></div>
              <small>{{ supplyPct.toFixed(0) }}% of total</small>
            </div>
          </div>

          <section class="viz">
            <div class="viz-card">
              <h3 class="pane-title">Momentum</h3>
              <div v-for="row in momentumRows" :key="row.label" class="mo">
                <span>{{ row.label }}</span>
                <div class="mo-track">
                  <i :class="row.dir" :style="row.style"></i>
                  <b class="mo-zero"></b>
                </div>
                <em :class="row.dir">{{ row.text }}</em>
              </div>
            </div>

            <div class="viz-card">
              <h3 class="pane-title">RVOL</h3>
              <svg viewBox="0 0 160 46" class="rvol" preserveAspectRatio="none">
                <rect x="0" y="18" width="160" height="6" fill="rgba(156,181,166,.14)" />
                <rect x="0" y="18" :width="rvolWidth" height="6" fill="var(--signal-soft)" />
                <line x1="106.6" y1="11" x2="106.6" y2="31" stroke="var(--line-hot)" />
                <text x="106.6" y="42" text-anchor="middle" class="viz-tick">2×</text>
              </svg>
              <div class="viz-foot">{{ rvolValue.toFixed(2) }}× vs 7d average</div>
            </div>

            <div class="viz-card">
              <h3 class="pane-title">Supply</h3>
              <svg viewBox="0 0 60 60" class="donut">
                <circle cx="30" cy="30" r="24" class="donut-track" />
                <circle cx="30" cy="30" r="24" class="donut-fill" :stroke-dasharray="donutDash + ' 150.8'" transform="rotate(-90 30 30)" />
                <text x="30" y="33" text-anchor="middle" class="donut-label">{{ supplyPct.toFixed(0) }}%</text>
              </svg>
              <div class="viz-foot">{{ supply(detail.asset.circulating) }} / {{ supply(detail.asset.totalSupply) }}</div>
            </div>
          </section>

          <div class="ribbon">
            <h3 class="pane-title">Position</h3>
            <div class="ribbon-track">
              <i class="marker" :style="{ left: rangePosition + '%' }"></i>
            </div>
            <div class="ribbon-labels">
              <span>{{ price(range.low) }}</span>
              <span>ATH {{ price(detail.asset.ath) }} · {{ pct(detail.asset.athChange) }}</span>
              <span>{{ price(range.high) }}</span>
            </div>
          </div>

          <section class="about-block">
            <div class="about-text">
              <h3 class="pane-title">About</h3>
              <p class="about">{{ detail.about?.description || 'No description available.' }}</p>
              <div v-if="detail.about?.categories?.length" class="chips">
                <span v-for="category in detail.about.categories" :key="category">{{ category }}</span>
              </div>
            </div>
            <div class="about-side">
              <h3 class="pane-title">Know more</h3>
              <dl class="tech">
                <div v-if="detail.asset.rank"><dt>Rank</dt><dd>#{{ detail.asset.rank }}</dd></div>
                <div v-if="detail.asset.tokenAddress"><dt>Contract</dt><dd class="mono">{{ short(detail.asset.tokenAddress) }}</dd></div>
                <div v-if="detail.asset.id"><dt>CoinGecko</dt><dd class="mono">{{ detail.asset.id }}</dd></div>
                <div v-if="detail.about?.genesis"><dt>Genesis</dt><dd>{{ detail.about.genesis }}</dd></div>
                <div v-if="detail.about?.hashing"><dt>Hashing</dt><dd>{{ detail.about.hashing }}</dd></div>
                <div v-if="Number.isFinite(detail.about?.developer?.stars)"><dt>Stars</dt><dd>{{ compact(detail.about.developer.stars) }}</dd></div>
                <div v-if="Number.isFinite(detail.about?.developer?.forks)"><dt>Forks</dt><dd>{{ compact(detail.about.developer.forks) }}</dd></div>
                <div v-if="Number.isFinite(detail.about?.developer?.commits4w)"><dt>Commits 4w</dt><dd>{{ compact(detail.about.developer.commits4w) }}</dd></div>
                <div v-if="Number.isFinite(detail.about?.community?.twitter)"><dt>X followers</dt><dd>{{ compact(detail.about.community.twitter) }}</dd></div>
                <div v-if="Number.isFinite(detail.about?.community?.reddit)"><dt>Reddit</dt><dd>{{ compact(detail.about.community.reddit) }}</dd></div>
              </dl>
              <div class="links">
                <a v-if="detail.about?.homepage" :href="detail.about.homepage" target="_blank" rel="noreferrer">Site</a>
                <a v-if="detail.about?.whitepaper" :href="detail.about.whitepaper" target="_blank" rel="noreferrer">Docs</a>
                <a v-if="detail.about?.github" :href="detail.about.github" target="_blank" rel="noreferrer">GitHub</a>
                <a v-if="detail.about?.twitter" :href="'https://x.com/' + detail.about.twitter" target="_blank" rel="noreferrer">X</a>
              </div>
            </div>
          </section>
        </section>

        <section v-else-if="active === 'chart'" class="pane">
          <svg
            v-if="candles.length"
            class="chart"
            viewBox="0 0 320 170"
            preserveAspectRatio="none"
            data-testid="ohlc"
            @wheel.prevent="onChartWheel"
            @pointerdown="onChartDown"
            @pointerup="onChartUp"
            @pointercancel="onChartUp"
            @pointermove="onChartMove"
            @pointerleave="onChartLeave"
            @dblclick="onChartReset"
          >
            <text class="axis-label" x="272" y="12">{{ price(chartRange.max) }}</text>
            <text class="axis-label" x="272" y="82">{{ price((chartRange.max + chartRange.min) / 2) }}</text>
            <text class="axis-label" x="272" y="142">{{ price(chartRange.min) }}</text>

            <g class="candles">
              <g v-for="(candle, index) in candles" :key="index">
                <line :x1="candle.x" :x2="candle.x" :y1="candle.high" :y2="candle.low" />
                <rect :x="candle.x - 1.5" :y="candle.top" :width="3" :height="candle.body" :class="candle.up ? 'up' : 'down'" />
              </g>
            </g>
            <polyline class="ema fast" :points="ema8Points" />
            <polyline class="ema slow" :points="ema21Points" />
            <line class="last" :x1="8" :x2="268" :y1="lastY" :y2="lastY" />
            <text class="last-label" x="272" :y="lastY + 3">{{ price(lastClose) }}</text>
            <g v-if="activeCandle">
              <line class="cross" :x1="activeCandle.x" :x2="activeCandle.x" y1="6" y2="146" />
              <circle class="cursor" :cx="activeCandle.x" :cy="activeCandle.closeY" r="2" />
            </g>
          </svg>
          <p v-else class="empty">{{ detailLoading ? 'Loading chart…' : 'No OHLC for ' + symbol + '.' }}</p>

          <div v-if="detail.ohlc.length" class="grid chart-stats">
            <div><span>7d high</span><b>{{ price(range.high) }}</b></div>
            <div><span>7d low</span><b>{{ price(range.low) }}</b></div>
            <div><span>Range</span><b>{{ pct(((range.high - range.low) / range.low) * 100) }}</b></div>
            <div><span>EMA8</span><b>{{ price(emaFull[8]?.[emaFull[8].length - 1]) }}</b></div>
          </div>

          <div class="chart-tools">
            <span>{{ viewCount }} candles</span>
            <span>scroll to zoom · drag to pan · dbl-click reset</span>
          </div>

          <div v-if="activeCandle" class="ohlc">
            <span><i>O</i>{{ price(activeCandle.open) }}</span>
            <span><i>H</i>{{ price(activeCandle.high) }}</span>
            <span><i>L</i>{{ price(activeCandle.low) }}</span>
            <span><i>C</i>{{ price(activeCandle.close) }}</span>
          </div>

          <div v-if="volumes.length" class="volume-strip">
            <span class="lbl">14d volume</span>
            <svg viewBox="0 0 320 42" preserveAspectRatio="none">
              <rect v-for="(bar, index) in volumes" :key="index" :x="bar.x" :y="bar.y" :width="bar.width" :height="bar.height" :class="{ avg: bar.avg }" />
            </svg>
            <span class="avg-line">avg {{ usd(detail.volumeAvg7d) }}</span>
          </div>

          <p class="legend"><span class="dot fast"></span>EMA8 <span class="dot slow"></span>EMA21</p>

          <dl class="tech levels">
            <div><dt>To 7d high</dt><dd>{{ pct(((detail.asset.price - range.high) / range.high) * 100) }}</dd></div>
            <div><dt>To 7d low</dt><dd>{{ pct(((detail.asset.price - range.low) / range.low) * 100) }}</dd></div>
            <div><dt>From ATH</dt><dd>{{ pct(detail.asset.athChange) }}</dd></div>
            <div><dt>RVOL</dt><dd>{{ (detail.rvol ?? detail.asset.rvol)?.toFixed(2) ?? '--' }}×</dd></div>
          </dl>

          <div v-if="closes.length > 15" class="viz">
            <div class="viz-card">
              <h3 class="pane-title">RSI 14</h3>
              <svg viewBox="0 0 160 50" class="mini" preserveAspectRatio="none">
                <line class="band" x1="0" y1="12" x2="160" y2="12" />
                <line class="band" x1="0" y1="35" x2="160" y2="35" />
                <polyline class="rsi-line" :points="rsiPoints" />
              </svg>
              <div class="viz-foot">last {{ rsiLast.toFixed(1) }} · bands 70 / 30</div>
            </div>

            <div class="viz-card">
              <h3 class="pane-title">Drawdown 7d</h3>
              <svg viewBox="0 0 160 50" class="mini" preserveAspectRatio="none">
                <path class="dd-area" :d="drawdownPath" />
                <polyline class="dd-line" :points="drawdownPoints" />
              </svg>
              <div class="viz-foot">max {{ maxDrawdown.toFixed(2) }}% from peak</div>
            </div>
          </div>

          <div v-if="profileRows.length" class="viz">
            <div class="viz-card viz-wide">
              <h3 class="pane-title">Volume profile · 7d</h3>
              <div class="vprofile">
                <div v-for="(bin, index) in profileRows" :key="index" class="vp-row">
                  <span>{{ price(bin.price) }}</span>
                  <div class="vp-track"><i :class="{ current: bin.current }" :style="{ width: bin.width + '%' }"></i></div>
                  <em>{{ compact(bin.volume) }}</em>
                </div>
              </div>
            </div>
          </div>

        </section>

        <section v-else-if="active === 'pools'" class="pane">
          <div v-if="detail.pools.length" class="grid">
            <div><span>Pools</span><b>{{ detail.pools.length }}</b></div>
            <div><span>Reserve</span><b>{{ usd(poolsTotalReserve) }}</b></div>
            <div><span>24h volume</span><b>{{ usd(poolsTotalVolume) }}</b></div>
            <div><span>Top share</span><b>{{ topPoolShare }}%</b></div>
          </div>
          <div v-if="detail.pools.length" class="viz">
            <div class="viz-card viz-wide">
              <h3 class="pane-title">Reserve by DEX</h3>
              <div class="donut-row">
                <svg viewBox="0 0 60 60" class="donut">
                  <circle cx="30" cy="30" r="24" class="donut-track" />
                  <circle
                    v-for="segment in dexSegments"
                    :key="segment.label"
                    cx="30"
                    cy="30"
                    r="24"
                    class="donut-fill"
                    :stroke="segment.color"
                    :stroke-dasharray="segment.dash"
                    :stroke-dashoffset="segment.offset"
                    transform="rotate(-90 30 30)"
                  />
                </svg>
                <ul class="legend-list">
                  <li v-for="segment in dexSegments" :key="segment.label">
                    <i :style="{ background: segment.color }"></i>
                    <span>{{ segment.label }}</span>
                    <b>{{ segment.share.toFixed(0) }}%</b>
                    <em>{{ usd(segment.value) }}</em>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <p v-if="!detail.pools.length" class="empty">No Solana pools found.</p>
          <ul v-else class="pools">
            <li v-for="(pool, index) in detail.pools" :key="index">
              <div class="pool-top"><b>{{ pool.name }}</b><span>{{ pool.dex }}</span></div>
              <div class="depth"><i :style="{ width: poolShare(pool) + '%' }"></i></div>
              <div class="pool-bot">
                <span>reserve {{ usd(pool.reserveUsd) }}</span>
                <span>vol {{ usd(pool.volume24h) }}</span>
                <span :class="dir(pool.priceChange24h)">{{ pct(pool.priceChange24h) }}</span>
              </div>
            </li>
          </ul>
        </section>

        <section v-else-if="active === 'markets'" class="pane">
          <div v-if="detail.tickers.length" class="grid">
            <div><span>Exchanges</span><b>{{ detail.tickers.length }}</b></div>
            <div><span>Shown volume</span><b>{{ usd(tickersTotal) }}</b></div>
            <div><span>Top exchange</span><b>{{ detail.tickers[0]?.exchange ?? '--' }}</b></div>
            <div><span>Spread green</span><b>{{ trustPct.green.toFixed(0) }}%</b></div>
          </div>
          <div v-if="detail.tickers.length" class="viz">
            <div class="viz-card viz-wide">
              <h3 class="pane-title">Volume by exchange</h3>
              <div class="donut-row">
                <svg viewBox="0 0 60 60" class="donut">
                  <circle cx="30" cy="30" r="24" class="donut-track" />
                  <circle
                    v-for="segment in exchangeSegments"
                    :key="segment.label"
                    cx="30"
                    cy="30"
                    r="24"
                    class="donut-fill"
                    :stroke="segment.color"
                    :stroke-dasharray="segment.dash"
                    :stroke-dashoffset="segment.offset"
                    transform="rotate(-90 30 30)"
                  />
                </svg>
                <ul class="legend-list">
                  <li v-for="segment in exchangeSegments" :key="segment.label">
                    <i :style="{ background: segment.color }"></i>
                    <span>{{ segment.label }}</span>
                    <b>{{ segment.share.toFixed(0) }}%</b>
                  </li>
                </ul>
              </div>
            </div>

            <div class="viz-card viz-wide">
              <h3 class="pane-title">Spread quality</h3>
              <div class="trust-bar">
                <i class="green" :style="{ width: trustPct.green + '%' }"></i>
                <i class="yellow" :style="{ width: trustPct.yellow + '%' }"></i>
                <i class="red" :style="{ width: trustPct.red + '%' }"></i>
              </div>
              <div class="trust-legend">
                <span class="green">green {{ trustCounts.green }}</span>
                <span class="yellow">yellow {{ trustCounts.yellow }}</span>
                <span class="red">red {{ trustCounts.red }}</span>
              </div>
            </div>
            <div class="viz-card viz-wide">
              <h3 class="pane-title">Price spread</h3>
              <div class="ribbon-track small">
                <i class="marker" :style="{ left: spreadPosition + '%' }"></i>
              </div>
              <div class="ribbon-labels">
                <span>{{ price(priceSpread.min) }}</span>
                <span>spread {{ spreadPct }}%</span>
                <span>{{ price(priceSpread.max) }}</span>
              </div>
            </div>
          </div>

          <p v-if="!detail.tickers.length" class="empty">No tickers.</p>
          <ul v-else class="tickers">
            <li v-for="(ticker, index) in detail.tickers" :key="index">
              <div class="tick-top">
                <b>{{ ticker.exchange }}</b>
                <span>{{ ticker.pair }}</span>
                <em>{{ price(ticker.price) }}</em>
              </div>
              <div class="share"><i :style="{ width: tickerShare(ticker) + '%' }"></i></div>
              <div class="tick-bot"><span>{{ usd(ticker.volume) }}</span><span>{{ tickerShare(ticker).toFixed(0) }}% of shown volume</span></div>
            </li>
          </ul>
        </section>

        <section v-else class="pane">
          <template v-if="finding?.document">
            <p class="hypothesis">{{ finding.document.hypothesis }}</p>
            <div class="receipt">
              <div><span>Duration</span><b>{{ durationLabel }}</b></div>
              <div><span>Calls</span><b>{{ finding.trace?.length ?? 0 }}</b></div>
              <div><span>Trace</span><b>{{ traceMs }} ms</b></div>
              <div><span>Model</span><b>{{ shortModel(finding.model) }}</b></div>
              <div><span>Tokens</span><b>{{ usageLabel }}</b></div>
              <div><span>Observation</span><b>{{ finding.observationId ?? '--' }}</b></div>
            </div>

            <ul v-if="finding.trace?.length" class="trace">
              <li v-for="(call, index) in finding.trace.slice(0, 12)" :key="index">
                <span class="n">{{ index + 1 }}</span>
                <span class="cache" :class="call.cache">{{ call.cache }}</span>
                <span class="ep" :title="endpointLabel(call)">{{ call.endpoint }}</span>
                <span class="ms">{{ call.ms }} ms</span>
                <span class="status">{{ call.status ?? '--' }}</span>
              </li>
            </ul>
            <p v-if="(finding.trace?.length ?? 0) > 12" class="trace-more">+{{ finding.trace.length - 12 }} more calls</p>

            <dl>
              <div v-for="block in finding.document.blocks.filter(b => b.type === 'metric')" :key="block.id">
                <dt>{{ block.label }}<small v-if="block.source" class="metric-source">{{ block.source }}</small></dt>
                <dd>{{ metric(block) }}</dd>
              </div>
            </dl>
            <p class="sources">{{ finding.source }} · {{ finding.runId }}</p>

            <template v-if="finding.news?.length">
              <h3 class="pane-title">Context</h3>
              <ul class="news">
                <li v-for="(item, index) in finding.news.slice(0, 4)" :key="index">
                  <a v-if="item.url" :href="item.url" target="_blank" rel="noreferrer">{{ item.title }}</a>
                  <span v-else>{{ item.title }}</span>
                  <small>{{ item.source }}<template v-if="item.publishedAt"> · {{ newsTime(item.publishedAt) }}</template></small>
                </li>
              </ul>
            </template>
          </template>

          <div v-else class="empty-block">
            <p class="empty-title">No live finding in this session</p>
            <p class="empty">Ask Xenos in the island about {{ symbol }}. Completed runs stay in the journal.</p>
          </div>
          <template v-if="runs.length">
            <h3 class="pane-title">Journal</h3>
            <ul class="runs">
              <li v-for="run in runs" :key="run.runId">
                <div class="run-line">
                  <span class="run-kind">{{ run.kind }}</span>
                  <span class="run-status" :class="run.status">{{ run.status }}</span>
                  <span class="run-time">{{ runTime(run.startedAt) }}</span>
                </div>
                <p v-if="run.hypothesis" class="run-hypothesis">{{ run.hypothesis }}</p>
                <div v-else-if="run.error" class="run-error">{{ run.error }}</div>
                <div class="run-meta">
                  <span>{{ run.runId }}</span>
                  <span v-if="run.usage">{{ run.usage.input_tokens }} in / {{ run.usage.output_tokens }} out</span>
                </div>
              </li>
            </ul>
          </template>

          <template v-if="assetEvents.length">
            <h3 class="pane-title">Recognition</h3>
            <dl class="tech">
              <div v-for="event in assetEvents" :key="event.id">
                <dt>{{ event.type.replace('_', ' ') }}</dt>
                <dd>{{ event.magnitude.toFixed(2) }} · {{ eventTime(event.lastSeen) }}</dd>
              </div>
            </dl>
          </template>
        </section>
      </template>
    </div>
  </aside>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { icons } from '../icons.js';
import { fetchAssetDetail, fetchRuns, fetchAbout } from '../data/market.js';

const props = defineProps({
  symbol: { type: String, required: true },
  asset: { type: Object, default: null },
  finding: { type: Object, default: null },
  events: { type: Array, default: () => [] },
});

const lazy = ref(null);
const aboutInfo = ref(null);
const error = ref(null);
const active = ref('market');
const activeCandle = ref(null);
const failed = reactive({});
const view = ref({ start: 0, end: 0 });
const runs = ref([]);
const detailLoading = ref(false);
let lazySymbol = null;
let chartDrag = null;

const detail = computed(() => {
  const base = props.asset ?? null;
  if (!base) return lazy.value;
  return {
    asset: base,
    about: aboutInfo.value ?? base.about ?? lazy.value?.about ?? null,
    ohlc: lazy.value?.ohlc ?? [],
    pools: lazy.value?.pools ?? [],
    tickers: lazy.value?.tickers ?? [],
    rvol: lazy.value?.rvol ?? base.rvol ?? null,
    volumeAvg7d: lazy.value?.volumeAvg7d ?? null,
    volumeSeries: lazy.value?.volumeSeries ?? [],
    volumeProfile: lazy.value?.volumeProfile ?? [],
  };
});

const tabs = computed(() => [
  { id: 'market', label: 'Market' },
  { id: 'chart', label: 'Chart' },
  { id: 'pools', label: 'Pools' },
  { id: 'markets', label: 'Markets' },
  { id: 'evidence', label: 'Evidence' },
]);

const traceMs = computed(() => (props.finding?.trace ?? []).reduce((sum, call) => sum + (Number(call.ms) || 0), 0));
const usageLabel = computed(() => {
  const usage = props.finding?.usage;
  if (!usage) return '--';
  return `${usage.input_tokens ?? '--'} in / ${usage.output_tokens ?? '--'} out`;
});
const durationLabel = computed(() => {
  const ms = props.finding?.durationMs;
  if (!Number.isFinite(ms) || ms <= 0) return '--';
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms / 1000)}s`;
});
const shortModel = value => value ? String(value).split('/').pop() : '--';
const endpointLabel = call => `${call.endpoint}${call.query ? `?${call.query}` : ''}`;
const newsTime = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '--' : date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

async function loadAbout() {
  const symbol = props.symbol;
  const data = await fetchAbout(symbol).catch(() => null);
  if (data && props.symbol === symbol) aboutInfo.value = data.about ?? null;
}

async function loadRuns() {
  const symbol = props.symbol;
  const data = await fetchRuns(symbol).catch(() => ({ runs: [] }));
  if (props.symbol === symbol) runs.value = data.runs ?? [];
}

async function ensureDetail() {
  if (lazySymbol === props.symbol) return;
  detailLoading.value = true;
  try {
    const data = await fetchAssetDetail(props.symbol);
    if (data.asset.symbol !== props.symbol) return;
    lazy.value = data;
    lazySymbol = props.symbol;
    const count = data.ohlc?.length ?? 0;
    view.value = { start: 0, end: Math.max(0, count - 1) };
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    detailLoading.value = false;
  }
}

watch(() => props.symbol, () => {
  lazy.value = null;
  lazySymbol = null;
  aboutInfo.value = null;
  runs.value = [];
  activeCandle.value = null;
  view.value = { start: 0, end: 0 };
  error.value = null;
  loadAbout();
  loadRuns();
  if (['chart', 'pools', 'markets'].includes(active.value)) ensureDetail();
}, { immediate: true });

watch(active, tab => {
  if (['chart', 'pools', 'markets'].includes(tab)) ensureDetail();
});

const price = value => !Number.isFinite(value) ? '--' : value >= 1 ? `$${value.toFixed(2)}` : `$${value.toPrecision(4)}`;
const pct = value => Number.isFinite(value) ? `${value >= 0 ? '+' : ''}${value.toFixed(2)}%` : '--';
const usd = value => {
  if (!Number.isFinite(value)) return '--';
  return value >= 1e12 ? `$${(value / 1e12).toFixed(2)}T` : value >= 1e9 ? `$${(value / 1e9).toFixed(2)}B` : value >= 1e6 ? `$${(value / 1e6).toFixed(1)}M` : `$${Math.round(value).toLocaleString('en-US')}`;
};
const supply = value => Number.isFinite(value)
  ? value >= 1e9 ? `${(value / 1e9).toFixed(2)}B` : value >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : value.toLocaleString('en-US')
  : '--';
const dir = value => ({ up: (value ?? 0) >= 0, down: (value ?? 0) < 0 });
const ratio = (a, b) => Number.isFinite(a) && Number.isFinite(b) && b > 0 ? `${((a / b) * 100).toFixed(2)}%` : '--';
const short = value => typeof value === 'string' && value.length > 12 ? value.slice(0, 6) + '...' + value.slice(-6) : value;
const compact = value => !Number.isFinite(value) ? '--' : value >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : value >= 1e3 ? `${(value / 1e3).toFixed(1)}k` : String(value);
const metric = block => {
  const value = block.value;
  if (typeof value !== 'number') return String(value ?? '--');
  if (block.unit === 'USD') return usd(value);
  if (block.unit === '%') return `${value.toFixed(2)}%`;
  if (block.unit === 'x') return `${value.toFixed(2)}×`;
  return String(value);
};

const rvolValue = computed(() => Number(detail.value?.rvol ?? detail.value?.asset?.rvol ?? 0) || 0);
const rvolWidth = computed(() => Math.min(160, Math.max(0, (rvolValue.value / 3) * 160)));
const donutDash = computed(() => (supplyPct.value / 100) * 150.8);
const momentumRows = computed(() => {
  const asset = detail.value?.asset ?? {};
  const rows = [
    { label: '1h', value: asset.change1h },
    { label: '24h', value: asset.change24h },
    { label: '7d', value: asset.change7d },
    { label: '30d', value: asset.change30d },
  ];
  const max = Math.max(1, ...rows.map(row => Math.abs(Number(row.value) || 0)));
  return rows.map(row => {
    const value = Number(row.value) || 0;
    const half = Math.min(50, (Math.abs(value) / max) * 50);
    return {
      label: row.label,
      dir: value >= 0 ? 'up' : 'down',
      text: Number.isFinite(row.value) ? `${value >= 0 ? '+' : ''}${value.toFixed(2)}%` : '--',
      style: value >= 0 ? { left: '50%', width: half + '%' } : { right: '50%', width: half + '%' },
    };
  });
});

const closes = computed(() => (detail.value?.ohlc ?? []).map(row => row[4]).filter(Number.isFinite));

const rsiSeries = computed(() => {
  const list = closes.value;
  const period = 14;
  if (list.length <= period) return [];
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const delta = list[i] - list[i - 1];
    if (delta >= 0) gains += delta; else losses -= delta;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  const value = () => avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  const out = [{ index: period, rsi: value() }];
  for (let i = period + 1; i < list.length; i++) {
    const delta = list[i] - list[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(delta, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-delta, 0)) / period;
    out.push({ index: i, rsi: value() });
  }
  return out;
});

const rsiPoints = computed(() => {
  const series = rsiSeries.value;
  const count = Math.max(1, closes.value.length - 1);
  return series.map(point => {
    const x = (point.index / count) * 160;
    const y = 47 - (Math.min(100, Math.max(0, point.rsi)) / 100) * 42;
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
});
const rsiLast = computed(() => rsiSeries.value.length ? rsiSeries.value[rsiSeries.value.length - 1].rsi : 0);

const drawdownSeries = computed(() => {
  let peak = 0;
  return closes.value.map((close, index) => {
    peak = Math.max(peak, close);
    return { index, value: peak ? ((close / peak) - 1) * 100 : 0 };
  });
});
const maxDrawdown = computed(() => drawdownSeries.value.length ? Math.min(...drawdownSeries.value.map(point => point.value)) : 0);
const drawdownPoints = computed(() => {
  const series = drawdownSeries.value;
  const count = Math.max(1, series.length - 1);
  const worst = Math.min(-1, ...series.map(point => point.value));
  return series.map(point => {
    const x = (point.index / count) * 160;
    const y = 6 + (point.value / worst) * 40;
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
});
const drawdownPath = computed(() => {
  const points = drawdownPoints.value;
  if (!points) return '';
  return 'M0,6 L' + points.split(' ').join(' L') + ' L160,6 Z';
});

const range = computed(() => {
  const rows = detail.value?.ohlc ?? [];
  if (!rows.length) return { low: null, high: null };
  return {
    low: Math.min(...rows.map(r => r[3])),
    high: Math.max(...rows.map(r => r[2])),
  };
});
const rangePosition = computed(() => {
  const { low, high } = range.value;
  const current = detail.value?.asset.price;
  if (!Number.isFinite(low) || !Number.isFinite(high) || high === low || !Number.isFinite(current)) return 50;
  return Math.min(100, Math.max(0, ((current - low) / (high - low)) * 100));
});
const fromAth = computed(() => {
  const change = detail.value?.asset.athChange;
  return Number.isFinite(change) ? Math.min(100, Math.max(0, 100 + change)) : 0;
});
const supplyPct = computed(() => {
  const circulating = detail.value?.asset.circulating;
  const total = detail.value?.asset.totalSupply ?? detail.value?.asset.maxSupply;
  if (!Number.isFinite(circulating) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.min(100, (circulating / total) * 100);
});

/* ---------- chart view (pan / zoom) ---------- */

const rows = computed(() => detail.value?.ohlc ?? []);

const viewRange = computed(() => {
  const count = rows.value.length;
  if (!count) return { start: 0, end: 0 };
  const start = Math.min(Math.max(0, view.value.start), count - 1);
  const end = Math.min(Math.max(0, view.value.end), count - 1);
  return { start: Math.min(start, end), end: Math.max(start, end) };
});

const viewCount = computed(() => viewRange.value.end - viewRange.value.start + 1);
const chartRows = computed(() => rows.value.slice(viewRange.value.start, viewRange.value.end + 1));

const chartRange = computed(() => {
  const list = chartRows.value;
  if (!list.length) return { min: 0, max: 1 };
  return {
    min: Math.min(...list.map(row => row[3])),
    max: Math.max(...list.map(row => row[2])),
  };
});

const yScale = value => {
  const { min, max } = chartRange.value;
  const span = max - min || 1;
  return 140 - ((value - min) / span) * 128;
};

const candles = computed(() => {
  const list = chartRows.value;
  if (!list.length) return [];
  return list.map((row, index) => {
    const [, open, high, low, close] = row;
    const top = yScale(Math.max(open, close));
    const bottom = yScale(Math.min(open, close));
    return {
      x: 10 + (index / Math.max(1, list.length - 1)) * 256,
      high: yScale(high),
      low: yScale(low),
      top,
      body: Math.max(1, bottom - top),
      up: close >= open,
      closeY: yScale(close),
      open, highPrice: high, lowPrice: low, close,
    };
  });
});

const lastClose = computed(() => {
  const list = chartRows.value;
  return list.length ? list[list.length - 1][4] : detail.value?.asset.price;
});
const lastY = computed(() => yScale(lastClose.value));

const emaFull = computed(() => {
  const list = rows.value;
  if (!list.length) return { 8: [], 21: [] };
  const calc = period => {
    const k = 2 / (period + 1);
    let previous = list[0][4];
    return list.map((row, index) => {
      previous = index === 0 ? row[4] : row[4] * k + previous * (1 - k);
      return previous;
    });
  };
  return { 8: calc(8), 21: calc(21) };
});

const emaPoints = period => {
  const full = emaFull.value[period];
  const list = chartRows.value;
  const start = viewRange.value.start;
  if (!list.length || !full.length) return '';
  return list.map((_, index) => {
    const x = 10 + (index / Math.max(1, list.length - 1)) * 256;
    return `${x.toFixed(1)},${yScale(full[start + index]).toFixed(1)}`;
  }).join(' ');
};
const ema8Points = computed(() => emaPoints(8));
const ema21Points = computed(() => emaPoints(21));

function onChartWheel(event) {
  const count = rows.value.length;
  if (count < 8) return;
  const current = viewRange.value;
  const size = current.end - current.start + 1;
  const rect = event.currentTarget.getBoundingClientRect();
  const relative = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  const anchor = current.start + Math.round(relative * (size - 1));
  const nextSize = Math.min(count, Math.max(8, Math.round(size * Math.exp(event.deltaY * 0.0012))));
  let nextStart = anchor - Math.round(relative * (nextSize - 1));
  nextStart = Math.min(Math.max(0, nextStart), count - nextSize);
  view.value = { start: nextStart, end: nextStart + nextSize - 1 };
  activeCandle.value = null;
}

function onChartDown(event) {
  if (event.button !== 0) return;
  chartDrag = { x: event.clientX, start: viewRange.value.start, end: viewRange.value.end };
  event.currentTarget.setPointerCapture(event.pointerId);
}

function onChartUp() {
  chartDrag = null;
}

function onChartLeave() {
  chartDrag = null;
  activeCandle.value = null;
}

function onChartMove(event) {
  const list = chartRows.value;
  if (!list.length || !candles.value.length) return;
  const rect = event.currentTarget.getBoundingClientRect();

  if (chartDrag) {
    const count = rows.value.length;
    const size = chartDrag.end - chartDrag.start + 1;
    const delta = Math.round(((event.clientX - chartDrag.x) / rect.width) * size * 1.4);
    let nextStart = chartDrag.start - delta;
    nextStart = Math.min(Math.max(0, nextStart), Math.max(0, count - size));
    view.value = { start: nextStart, end: nextStart + size - 1 };
    return;
  }

  const relative = (event.clientX - rect.left) / rect.width;
  const index = Math.min(list.length - 1, Math.max(0, Math.round(relative * (list.length - 1))));
  const candle = candles.value[index];
  activeCandle.value = {
    x: candle.x,
    open: candle.open,
    high: candle.highPrice,
    low: candle.lowPrice,
    close: candle.close,
    closeY: candle.closeY,
  };
}

function onChartReset() {
  const count = rows.value.length;
  view.value = { start: 0, end: Math.max(0, count - 1) };
  activeCandle.value = null;
}

const volumes = computed(() => {
  const series = (detail.value?.volumeSeries ?? []).map(point => point[1]);
  if (!series.length) return [];
  const avg = detail.value?.volumeAvg7d ?? 0;
  const max = Math.max(...series, avg) || 1;
  const width = 320 / series.length;
  return series.map((value, index) => {
    const height = (value / max) * 36;
    return { x: index * width + 1, y: 40 - height, width: Math.max(1, width - 2), height, avg: value <= avg };
  });
});

const poolsTotalReserve = computed(() => (detail.value?.pools ?? []).reduce((sum, pool) => sum + (pool.reserveUsd ?? 0), 0));
const poolsTotalVolume = computed(() => (detail.value?.pools ?? []).reduce((sum, pool) => sum + (pool.volume24h ?? 0), 0));
const topPoolShare = computed(() => {
  const list = detail.value?.pools ?? [];
  if (!list.length || !poolsTotalReserve.value) return 0;
  return Math.round((Math.max(...list.map(pool => pool.reserveUsd ?? 0)) / poolsTotalReserve.value) * 100);
});
const tickersTotal = computed(() => (detail.value?.tickers ?? []).reduce((sum, ticker) => sum + (ticker.volume ?? 0), 0));
const averageTrust = computed(() => {
  const list = (detail.value?.tickers ?? []).filter(ticker => Number.isFinite(ticker.trust));
  if (!list.length) return '--';
  return (list.reduce((sum, ticker) => sum + ticker.trust, 0) / list.length).toFixed(1);
});
const assetEvents = computed(() => (props.events ?? []).filter(event => event.symbol === props.symbol));
const eventTime = iso => iso ? new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '--:--';
const runTime = iso => iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '--';

const SEGMENT_COLORS = ['var(--signal)', 'var(--brand-accent)', 'var(--amber)', 'var(--signal-soft)', 'var(--dim)'];
const CIRC = 150.8;

const segmentsOf = (entries) => {
  const total = entries.reduce((sum, entry) => sum + entry.value, 0) || 1;
  let offset = 0;
  return entries.map((entry, index) => {
    const share = (entry.value / total) * 100;
    const length = (share / 100) * CIRC;
    const segment = {
      label: entry.label,
      value: entry.value,
      share,
      color: SEGMENT_COLORS[index % SEGMENT_COLORS.length],
      dash: length.toFixed(2) + ' ' + (CIRC - length).toFixed(2),
      offset: (-offset).toFixed(2),
    };
    offset += length;
    return segment;
  });
};

const dexSegments = computed(() => {
  const groups = new Map();
  for (const pool of detail.value?.pools ?? []) {
    const key = pool.dex ?? 'unknown';
    groups.set(key, (groups.get(key) ?? 0) + (pool.reserveUsd ?? 0));
  }
  return segmentsOf([...groups.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value));
});

const exchangeSegments = computed(() => {
  const groups = new Map();
  for (const ticker of detail.value?.tickers ?? []) {
    const key = ticker.exchange ?? 'unknown';
    groups.set(key, (groups.get(key) ?? 0) + (ticker.volume ?? 0));
  }
  return segmentsOf([...groups.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 5));
});

const priceSpread = computed(() => {
  const prices = (detail.value?.tickers ?? []).map(ticker => ticker.price).filter(Number.isFinite);
  if (!prices.length) return { min: null, max: null };
  return { min: Math.min(...prices), max: Math.max(...prices) };
});
const spreadPct = computed(() => {
  const { min, max } = priceSpread.value;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0) return '--';
  return (((max - min) / min) * 100).toFixed(2);
});
const spreadPosition = computed(() => {
  const { min, max } = priceSpread.value;
  const current = detail.value?.asset.price;
  if (!Number.isFinite(min) || !Number.isFinite(max) || max === min || !Number.isFinite(current)) return 50;
  return Math.min(100, Math.max(0, ((current - min) / (max - min)) * 100));
});

const profileRows = computed(() => {
  const bins = detail.value?.volumeProfile ?? [];
  if (!bins.length) return [];
  const max = Math.max(...bins.map(bin => bin.volume)) || 1;
  const current = Number(detail.value?.asset?.price);
  let closest = -1;
  let distance = Infinity;
  bins.forEach((bin, index) => {
    const gap = Math.abs(bin.price - current);
    if (gap < distance) { distance = gap; closest = index; }
  });
  return bins.map((bin, index) => ({ ...bin, width: Math.max(1, (bin.volume / max) * 100), current: index === closest }));
});

const trustCounts = computed(() => {
  const counts = { green: 0, yellow: 0, red: 0 };
  for (const ticker of detail.value?.tickers ?? []) {
    let bucket = null;
    if (Number.isFinite(ticker.spread)) bucket = ticker.spread < 0.05 ? 'green' : ticker.spread < 0.2 ? 'yellow' : 'red';
    else if (typeof ticker.trust === 'string' && ['green', 'yellow', 'red'].includes(ticker.trust.toLowerCase())) bucket = ticker.trust.toLowerCase();
    if (bucket) counts[bucket] += 1;
  }
  return counts;
});
const trustTotal = computed(() => trustCounts.value.green + trustCounts.value.yellow + trustCounts.value.red || 1);
const trustPct = computed(() => ({
  green: (trustCounts.value.green / trustTotal.value) * 100,
  yellow: (trustCounts.value.yellow / trustTotal.value) * 100,
  red: (trustCounts.value.red / trustTotal.value) * 100,
}));

const poolShare = pool => {
  const max = Math.max(...(detail.value?.pools ?? []).map(p => p.reserveUsd ?? 0), 1);
  return Math.min(100, ((pool.reserveUsd ?? 0) / max) * 100);
};
const tickerShare = ticker => {
  const total = (detail.value?.tickers ?? []).reduce((sum, t) => sum + (t.volume ?? 0), 0) || 1;
  return Math.min(100, ((ticker.volume ?? 0) / total) * 100);
};
</script>

<style scoped>
.dossier{grid-row:2 / 4;grid-column:3;display:flex;flex-direction:column;min-height:0;border-left:1px solid var(--line);background:var(--panel);backdrop-filter:blur(10px)}
.dossier header{display:flex;align-items:baseline;justify-content:space-between;padding:12px 14px;border-bottom:1px solid var(--line);font-size:.55rem;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.dossier header .sym{display:flex;align-items:center;gap:6px;color:var(--signal)}
.dossier header .sym img{width:16px;height:16px;border-radius:50%}
.tabs{display:flex;border-bottom:1px solid var(--line)}
.tabs button{flex:1;padding:8px 4px;background:transparent;border:0;border-bottom:2px solid transparent;color:var(--muted);font-size:.5rem;letter-spacing:.1em;text-transform:uppercase;border-radius:0}
.tabs button:hover{color:var(--ink)}
.tabs button.active{color:var(--signal);border-bottom-color:var(--signal);background:rgba(183,255,95,.045)}
.body{display:flex;flex-direction:column;flex:1;overflow-y:auto;min-height:0;padding:12px 14px 16px}
.empty{margin:6px 0;font-size:.58rem;color:var(--dim)}
.asset-head{display:flex;align-items:baseline;gap:10px;margin-bottom:10px}
.asset-head .price{font-family:var(--font-display);font-size:1.9rem;line-height:1;color:var(--brand-ink);letter-spacing:.02em}
.asset-head .delta{font-size:.62rem}
.asset-head .rank{margin-left:auto;font-size:.5rem;letter-spacing:.1em;color:var(--dim)}
.up{color:var(--signal)}
.down{color:var(--danger)}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:var(--line);border:1px solid var(--line)}
.grid div{display:flex;flex-direction:column;gap:3px;padding:7px 8px;background:var(--panel)}
.grid span{font-size:.46rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.grid b{font-family:var(--font-display);font-size:.98rem;font-weight:400;letter-spacing:.02em;color:var(--brand-ink)}
.bars{display:grid;gap:9px;margin-top:12px}
.bar-row{display:grid;grid-template-columns:4.6rem 1fr auto;align-items:center;gap:8px}
.bar-row>span{font-size:.46rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.bar-row small{font-size:.46rem;color:var(--dim);font-variant-numeric:tabular-nums}
.bar{position:relative;height:5px;background:rgba(156,181,166,.14)}
.bar i{position:absolute;top:0;bottom:0;left:0;background:var(--signal-soft);max-width:100%}
.bar-row:first-child .bar i{width:2px;left:0;background:var(--brand-ink)}
.chart{display:block;width:100%;height:190px;flex:none;cursor:crosshair;touch-action:none}
.candles line{stroke:var(--dim);stroke-width:1}
.candles rect.up{fill:var(--signal)}
.candles rect.down{fill:var(--danger)}
.ema{fill:none;stroke-width:1;vector-effect:non-scaling-stroke}
.ema.fast{stroke:var(--signal)}
.ema.slow{stroke:var(--brand-accent);opacity:.8}
.last{stroke:var(--dim);stroke-dasharray:2 3;stroke-width:1}
.last-label{fill:var(--muted);font-size:8px;font-family:var(--font-mono)}
.axis-label{fill:var(--dim);font-size:7px;font-family:var(--font-mono)}
.cross{stroke:var(--line-hot);stroke-width:1;stroke-dasharray:2 3}
.cursor{fill:var(--brand-ink)}
.chart-tools{display:flex;justify-content:space-between;gap:8px;font-size:.46rem;letter-spacing:.06em;text-transform:uppercase;color:var(--dim);padding:2px 0}
.ohlc{display:flex;gap:10px;padding:4px 0;font-size:.5rem;color:var(--muted);font-variant-numeric:tabular-nums}
.ohlc i{font-style:normal;color:var(--dim);margin-right:3px;letter-spacing:.1em}
.volume-strip{margin-top:6px}
.volume-strip .lbl{display:block;font-size:.46rem;letter-spacing:.12em;text-transform:uppercase;color:var(--dim);margin-bottom:3px}
.volume-strip svg{display:block;width:100%;height:42px}
.volume-strip rect{fill:var(--signal-soft);opacity:.8}
.volume-strip rect.avg{fill:var(--dim);opacity:.7}
.volume-strip .avg-line{display:block;font-size:.46rem;color:var(--dim);text-align:right}
.legend{display:flex;align-items:center;gap:6px;margin:6px 0 0;font-size:.46rem;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.legend .dot{width:6px;height:2px;display:inline-block}
.legend .dot.fast{background:var(--signal)}
.legend .dot.slow{background:var(--brand-accent)}
.pools{list-style:none;margin:0;padding:0}
.pools li{padding:9px 0;border-bottom:1px solid rgba(156,181,166,.08)}
.pool-top{display:flex;gap:8px;align-items:baseline}
.pool-top b{font-size:.58rem;letter-spacing:.06em;color:var(--brand-ink)}
.pool-top span{margin-left:auto;font-size:.46rem;letter-spacing:.1em;color:var(--dim);text-transform:uppercase}
.depth{height:3px;margin:6px 0 5px;background:rgba(156,181,166,.12)}
.depth i{display:block;height:100%;background:var(--signal-soft)}
.pool-bot{display:flex;gap:10px;font-size:.5rem;color:var(--muted)}
.pool-bot .up{color:var(--signal)}
.pool-bot .down{color:var(--danger)}
.tickers{list-style:none;margin:0;padding:0}
.tickers li{padding:8px 0;border-bottom:1px solid rgba(156,181,166,.08)}
.tick-top{display:flex;align-items:baseline;gap:8px}
.tick-top b{font-size:.56rem;letter-spacing:.06em;color:var(--brand-ink)}
.tick-top span{font-size:.46rem;color:var(--dim);letter-spacing:.08em}
.tick-top em{margin-left:auto;font-style:normal;font-family:var(--font-display);font-size:.9rem;color:var(--ink)}
.share{height:3px;margin:5px 0;background:rgba(156,181,166,.12)}
.share i{display:block;height:100%;background:var(--brand-accent)}
.tick-bot{display:flex;justify-content:space-between;font-size:.46rem;color:var(--dim)}
.about{margin:0 0 10px;font-size:.6rem;line-height:1.6;color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:10px}
.chips span{font-size:.46rem;letter-spacing:.08em;text-transform:uppercase;color:var(--brand-accent);border:1px solid var(--line);padding:2px 5px}
.tech{margin:0 0 10px}
.tech div{display:grid;grid-template-columns:4.4rem minmax(0,1fr);gap:8px;padding:5px 0;border-bottom:1px solid rgba(156,181,166,.08)}
.tech dt{font-size:.46rem;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.tech dd{margin:0;font-size:.55rem;color:var(--ink);overflow-wrap:anywhere}
.tech .mono{font-family:var(--font-mono);font-size:.5rem;color:var(--brand-accent)}
.links{display:flex;gap:8px;flex-wrap:wrap}
.links a{font-size:.5rem;letter-spacing:.1em;text-transform:uppercase;color:var(--signal);text-decoration:none;border-bottom:1px solid var(--line-hot);padding-bottom:1px}
.links a:hover{color:var(--brand-ink)}
.hypothesis{margin:0 0 8px;font-size:.62rem;line-height:1.55;color:var(--ink);border-left:1px solid var(--line-hot);padding-left:8px}
.sources{margin:8px 0 0;font-size:.48rem;color:var(--dim);letter-spacing:.06em}

.asset-bar{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--line)}
.asset-icon{width:44px;height:44px;border-radius:50%;flex:none;object-fit:cover;border:1px solid var(--line);background:var(--surface-2)}
.asset-icon.monogram{border-radius:6px;display:grid;place-items:center;font-size:.7rem;letter-spacing:.1em;color:var(--dim)}
.asset-meta{display:flex;flex-direction:column;gap:2px;min-width:0}
.asset-meta strong{font-family:var(--font-display);font-size:1.25rem;font-weight:400;letter-spacing:.04em;color:var(--brand-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.asset-meta span{font-size:.5rem;letter-spacing:.14em;color:var(--muted);text-transform:uppercase}
.pane-title{margin:0 0 6px;font-size:.5rem;letter-spacing:.16em;text-transform:uppercase;color:var(--dim);font-weight:400}
.source-note{margin:12px 0 0;font-size:.46rem;letter-spacing:.06em;line-height:1.6;color:var(--dim)}

.about-block{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px;margin-top:14px;padding-top:12px;border-top:1px solid var(--line);flex:1;min-height:0}
.about-block>*{min-height:0;overflow-y:auto;padding-right:4px}
.pane{display:flex;flex-direction:column;flex:1;min-height:0}
.about-block .pane-title{margin-bottom:6px}
.about-block .about{font-size:.55rem;line-height:1.55;margin-bottom:8px;padding-right:4px}
.about-block .tech div{grid-template-columns:3.6rem minmax(0,1fr)}
.about-block .links{margin-top:8px}

.empty-block{margin:2px 0 6px}
.empty-title{margin:0 0 4px;font-size:.6rem;letter-spacing:.1em;text-transform:uppercase;color:var(--brand-accent)}
.chart-stats{margin:8px 0 2px}
.levels{margin-top:8px}
.pools .tickers{margin-top:10px}

.runs{list-style:none;margin:0 0 12px;padding:0}
.runs li{padding:7px 0;border-bottom:1px solid rgba(156,181,166,.08)}
.run-line{display:flex;align-items:baseline;gap:8px;font-size:.5rem;letter-spacing:.08em;text-transform:uppercase}
.run-kind{color:var(--brand-accent)}
.run-status{color:var(--signal)}
.run-status.failed{color:var(--danger)}
.run-time{margin-left:auto;color:var(--dim)}
.run-hypothesis{margin:4px 0 0;font-size:.55rem;line-height:1.5;color:var(--muted)}
.run-error{margin:4px 0 0;font-size:.52rem;color:var(--danger)}
.run-meta{display:flex;justify-content:space-between;gap:8px;margin-top:3px;font-size:.44rem;color:var(--dim)}

.viz{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px;flex:none}
.viz-card{border:1px solid var(--line);padding:8px;min-width:0}
.mo{display:grid;grid-template-columns:2rem minmax(0,1fr) 3.4rem;align-items:center;gap:6px;padding:2px 0}
.mo>span{font-size:.46rem;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.mo em{font-style:normal;font-size:.5rem;text-align:right;font-variant-numeric:tabular-nums}
.mo em.up{color:var(--signal)}
.mo em.down{color:var(--danger)}
.mo-track{position:relative;height:4px;background:rgba(156,181,166,.1)}
.mo-track i{position:absolute;top:0;bottom:0}
.mo-track i.up{background:var(--signal-soft)}
.mo-track i.down{background:rgba(255,104,95,.75)}
.mo-zero{position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--dim)}
.rvol{display:block;width:100%;height:46px}
.viz-tick{fill:var(--dim);font-size:8px;font-family:var(--font-mono)}
.viz-foot{margin-top:4px;font-size:.46rem;color:var(--dim);letter-spacing:.06em}
.donut{display:block;width:56px;height:56px;margin:0 auto}
.donut-track{fill:none;stroke:rgba(156,181,166,.15);stroke-width:6}
.donut-fill{fill:none;stroke:var(--signal);stroke-width:6;stroke-linecap:butt}
.donut-label{fill:var(--brand-ink);font-size:11px;font-family:var(--font-display)}
.ribbon{margin-top:12px}
.ribbon-track{position:relative;height:6px;margin:6px 0 4px;background:linear-gradient(90deg,rgba(255,104,95,.5),rgba(156,181,166,.2),rgba(183,255,95,.5))}
.ribbon-track .marker{position:absolute;top:-4px;width:2px;height:14px;background:var(--brand-ink);box-shadow:0 0 6px var(--brand-ink)}
.ribbon-labels{display:flex;justify-content:space-between;gap:8px;font-size:.46rem;color:var(--dim);font-variant-numeric:tabular-nums}

.viz-wide{grid-column:1 / -1}
.donut-row{display:flex;align-items:center;gap:12px}
.donut-row .donut{flex:none}
.legend-list{list-style:none;margin:0;padding:0;flex:1;min-width:0}
.legend-list li{display:flex;align-items:center;gap:6px;padding:2px 0;font-size:.48rem;color:var(--muted)}
.legend-list i{width:7px;height:7px;flex:none}
.legend-list span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;letter-spacing:.06em;text-transform:uppercase}
.legend-list b{margin-left:auto;color:var(--brand-ink);font-weight:400}
.legend-list em{font-style:normal;color:var(--dim);min-width:3.4rem;text-align:right}
.ribbon-track.small{height:4px;margin:8px 0 4px}

.mini{display:block;width:100%;height:54px}
.band{stroke:rgba(156,181,166,.18);stroke-width:1;stroke-dasharray:2 3}
.rsi-line{fill:none;stroke:var(--signal);stroke-width:1;vector-effect:non-scaling-stroke}
.dd-area{fill:rgba(255,104,95,.14)}
.dd-line{fill:none;stroke:var(--danger);stroke-width:1;vector-effect:non-scaling-stroke}

.vprofile{display:flex;flex-direction:column;gap:2px}
.vp-row{display:grid;grid-template-columns:3.6rem minmax(0,1fr) 2.6rem;align-items:center;gap:6px}
.vp-row span{font-size:.44rem;color:var(--dim);font-variant-numeric:tabular-nums;text-align:right}
.vp-row em{font-style:normal;font-size:.44rem;color:var(--dim);text-align:right}
.vp-track{height:6px;background:rgba(156,181,166,.08)}
.vp-track i{display:block;height:100%;background:var(--signal-soft);opacity:.75}
.vp-track i.current{background:var(--signal);opacity:1;box-shadow:0 0 6px var(--signal)}
.trust-bar{display:flex;height:8px;margin:4px 0 6px;background:rgba(156,181,166,.1)}
.trust-bar i{display:block;height:100%}
.trust-bar .green{background:var(--signal)}
.trust-bar .yellow{background:var(--amber)}
.trust-bar .red{background:var(--danger)}
.trust-legend{display:flex;gap:10px;font-size:.46rem;letter-spacing:.06em;text-transform:uppercase}
.trust-legend span{color:var(--dim)}
.trust-legend .green{color:var(--signal)}
.trust-legend .yellow{color:var(--amber)}
.trust-legend .red{color:var(--danger)}
.receipt{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px;margin-top:12px;padding-top:8px;border-top:1px solid var(--line)}
.receipt div{display:flex;align-items:baseline;justify-content:space-between;gap:6px;min-width:0}
.receipt span{font-size:.44rem;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.receipt b{font-size:.48rem;font-weight:400;color:var(--muted);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:9rem}
.metric-source{display:block;margin-top:1px;font-size:.4rem;letter-spacing:.03em;color:var(--dim);text-transform:none}
.trace{list-style:none;margin:6px 0 0;padding:0;max-height:180px;overflow-y:auto;flex:none}
.trace li{display:grid;grid-template-columns:1rem 2.1rem minmax(0,1fr) 3rem 2rem;gap:5px;align-items:baseline;padding:3px 0;border-bottom:1px solid rgba(156,181,166,.08);font-size:.44rem}
.trace .n{color:var(--dim)}
.trace .cache{font-size:.4rem;letter-spacing:.06em;text-transform:uppercase;color:var(--dim)}
.trace .cache.live{color:var(--signal)}
.trace .ep{font-family:var(--font-mono);color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.trace .ms,.trace .status{text-align:right;color:var(--dim);font-variant-numeric:tabular-nums}
.trace-more{margin:3px 0 0;font-size:.44rem;color:var(--dim)}
.news{list-style:none;margin:4px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.news li{display:flex;flex-direction:column;gap:2px;padding-left:8px;border-left:1px solid var(--line)}
.news a,.news span{color:var(--ink);text-decoration:none;font-size:.55rem;line-height:1.4}
.news a:hover{color:var(--signal)}
.news small{font-size:.44rem;color:var(--dim);letter-spacing:.04em}
@media(max-width:1100px){.dossier{display:none}}
</style>

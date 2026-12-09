<template>
  <WidgetBase title="ASSET EVIDENCE" widget-id="asset_evidence" anchor="right" :initial-y="300" @close="$emit('close')">
    <div class="evidence" data-testid="finding" :data-symbol="finding.symbol" :data-request="finding.id" :data-source="finding.source" :data-run="finding.runId">
      <div class="evidence-head">
        <strong>{{ finding.symbol }}</strong>
        <span class="state" :class="{ hot: finding.anomaly }">{{ stateLabel }}</span>
      </div>

      <div class="evidence-number">{{ rvolLabel }}<small v-if="Number.isFinite(finding.rvol)">×</small></div>
      <div v-if="Number.isFinite(finding.rvol)" class="evidence-threshold">RVOL · threshold ≥ {{ finding.threshold }}×</div>
      <div v-else class="evidence-threshold">RVOL unavailable · shallow feed</div>
      <p class="evidence-verdict">{{ finding.anomaly ? 'Volume surge confirmed' : Number.isFinite(finding.rvol) ? 'Volume within normal range' : 'Volume evidence unavailable' }}</p>

      <template v-if="finding.document">
        <p v-if="finding.document.hypothesis" class="hypothesis" data-testid="hypothesis">{{ finding.document.hypothesis }}</p>

        <dl v-if="metricBlocks.length" class="metrics" data-testid="agent-metrics">
          <div v-for="block in metricBlocks" :key="block.id">
            <dt>{{ block.label }}</dt>
            <dd>{{ formatMetric(block) }}</dd>
          </div>
        </dl>

        <svg v-if="bars.length" class="spark" viewBox="0 0 180 44" role="img" aria-label="14-day volume series" data-testid="agent-chart">
          <rect v-for="(bar, index) in bars" :key="index" :x="bar.x" :y="bar.y" :width="bar.width" :height="bar.height" />
        </svg>
      </template>

      <dl v-else class="metrics">
        <div><dt>Price</dt><dd>{{ formatPrice(finding.price) }}</dd></div>
        <div v-if="finding.change24h!==null"><dt>24h</dt><dd>{{ finding.change24h.toFixed(2) }}%</dd></div>
        <div v-if="finding.liquidityUsd"><dt>Liquidity</dt><dd>{{ formatUsd(finding.liquidityUsd) }}</dd></div>
      </dl>

      <footer class="evidence-foot">
        <span>{{ finding.source }} · {{ fetchedLabel }}</span>
        <span v-if="finding.runId">{{ finding.runId }}</span>
        <span v-if="finding.sources.length">{{ finding.sources.length }} CoinGecko sources</span>
        <span v-if="callCount">{{ callCount }} calls / {{ traceMs }} ms</span>
      </footer>
    </div>
  </WidgetBase>
</template>
<script setup>
import { computed } from 'vue';
import WidgetBase from './WidgetBase.vue';

const props = defineProps({ finding: { type: Object, required: true } });
defineEmits(['close']);

const fetchedLabel = computed(() => props.finding.fetchedAt ? new Date(props.finding.fetchedAt).toLocaleString('en-US') : 'no timestamp');
const callCount = computed(() => props.finding.trace?.length ?? 0);
const traceMs = computed(() => (props.finding.trace ?? []).reduce((sum, call) => sum + (Number(call.ms) || 0), 0));
const rvolLabel = computed(() => Number.isFinite(props.finding.rvol) ? props.finding.rvol.toFixed(2) : '--');
const stateLabel = computed(() => {
  if (!Number.isFinite(props.finding.rvol)) return 'NO RVOL';
  return props.finding.anomaly ? 'SURGE' : 'QUIET';
});
const metricBlocks = computed(() => (props.finding.document?.blocks ?? []).filter(block => block.type === 'metric').slice(0, 8));
const chart = computed(() => (props.finding.document?.blocks ?? []).find(block => block.type === 'chart') ?? null);
const bars = computed(() => {
  const points = chart.value?.points ?? [];
  if (!points.length) return [];
  const max = Math.max(...points.map(point => point.usd ?? 0)) || 1;
  const gap = 2;
  const width = (180 - gap * (points.length - 1)) / points.length;
  return points.map((point, index) => {
    const height = Math.max(2, Math.round(((point.usd ?? 0) / max) * 40));
    return { x: index * (width + gap), y: 44 - height, width, height };
  });
});

const formatPrice = value => value >= 1 ? `$${value.toFixed(2)}` : `$${value.toPrecision(4)}`;
const formatUsd = value => value >= 1e9 ? `$${(value / 1e9).toFixed(2)}B` : value >= 1e6 ? `$${(value / 1e6).toFixed(1)}M` : `$${Math.round(value).toLocaleString('en-US')}`;
const formatMetric = block => {
  const value = block.value;
  if (typeof value !== 'number') return String(value ?? '—');
  if (block.unit === 'USD') return value >= 1 ? formatUsd(value) : `$${value.toPrecision(4)}`;
  if (block.unit === '%') return `${value.toFixed(2)}%`;
  if (block.unit === 'x') return `${value.toFixed(2)}×`;
  return String(value);
};
</script>
<style scoped>
.evidence{display:flex;flex-direction:column;gap:8px}
.evidence-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.evidence-head strong{font-family:var(--font-display);font-size:1.35rem;font-weight:500;letter-spacing:.06em;color:var(--brand-ink)}
.state{font-size:.48rem;letter-spacing:.14em;color:var(--muted);border:1px solid var(--line);padding:2px 5px;border-radius:2px}
.state.hot{color:var(--signal);border-color:var(--line-hot)}
.evidence-number{font-family:var(--font-display);font-size:2.7rem;font-weight:400;line-height:1;color:var(--signal);letter-spacing:.02em}
.evidence-number small{font-size:1.2rem;color:var(--signal-soft);margin-left:2px}
.evidence-threshold{font-size:.5rem;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
.evidence-verdict{margin:0;font-size:.62rem;color:var(--brand-accent)}
.hypothesis{margin:2px 0 0;padding-left:8px;border-left:1px solid var(--line-hot);font-size:.65rem;line-height:1.55;color:var(--ink)}
.metrics{display:grid;gap:0;margin:4px 0 0}
.metrics div{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:baseline;padding:5px 0;border-bottom:1px solid rgba(156,181,166,.08)}
.metrics div:last-child{border-bottom:0}
dt{font-size:.5rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
dd{margin:0;font-family:var(--font-display);font-size:1.05rem;letter-spacing:.03em;color:var(--brand-ink);font-variant-numeric:tabular-nums}
.spark{display:block;width:100%;height:44px;margin:4px 0 2px}
.spark rect{fill:var(--signal)}
.evidence-foot{display:grid;gap:2px;padding-top:6px;border-top:1px solid var(--line);font-size:.48rem;line-height:1.5;letter-spacing:.06em;color:var(--dim);overflow-wrap:anywhere}
</style>

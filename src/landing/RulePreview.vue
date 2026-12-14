<script setup>
import ChoiceMenu from "../design/ChoiceMenu.vue";
import { computed, ref, watch } from 'vue';
import { ArrowUpRight, Orbit } from 'lucide-vue-next';
import { drawdownSeries } from '../flow/series.js';
import AgentIdentity from '../components/AgentIdentity.vue';

const props = defineProps({ coins: Array, active: Object, stamp: String });
const selected = defineModel();
const threshold = ref(5);
const risk = computed(() => drawdownSeries(props.active.sparkline ?? []));
const drop = computed(() => (risk.value ? -risk.value.summary.maxDrawdownPct : null));
const met = computed(() => drop.value !== null && drop.value >= threshold.value);
const limit = computed(() => Math.min(100, Math.max(15, Math.ceil(drop.value + 2))));
watch(limit, (value) => {
  threshold.value = Math.min(value, threshold.value);
});
const chart = computed(() => {
  if (!risk.value) return null;
  const points = risk.value.points;
  const y = (v) => 4 + (v * 92) / limit.value;
  const x = (i) => (100 * i) / (points.length - 1);
  const path = points
    .map((v, i) => (v === null ? '' : (points[i - 1] == null ? 'M' : 'L') + x(i) + ' ' + y(-v)))
    .join(' ');
  const index = points.indexOf(-drop.value);
  return { path, x: x(index), y: y(drop.value), line: y(threshold.value) };
});
</script>

<template>
  <section class="split wrap reveal rules" id="network" aria-labelledby="rule-heading">
    <div class="story">
      <div class="eyeline"><Orbit :size="17" />Network</div>
      <h2 id="rule-heading">Share a rule.<br /><em>Keep your edge.</em></h2>
      <p>
        How far did {{ active.symbol }} fall from a previous high? Move the threshold to see if Xenos would
        have flagged it in the last seven days.
      </p>
      <p>
        Publish a rule in Network and people or agents can request a fresh report. Offer it for free or charge
        USDC through x402. Your journal stays private.
      </p>
      <a class="pill primary" href="/developers">Explore services <ArrowUpRight :size="17" /></a>
    </div>
    <div class="rule-card" :class="{ met }">
      <div class="rule-row">
        <strong>Drawdown watch</strong>
        <ChoiceMenu label="Rule preview asset" :options="coins.map(a=>[a.id,a.symbol])" v-model="selected" />
      </div>
      <template v-if="chart">
        <div class="rule-plot" aria-hidden="true">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M0 4H100 M0 50H100 M0 96H100" stroke="#ffffff19" vector-effect="non-scaling-stroke" />
            <path
              :d="chart.path"
              fill="none"
              stroke="var(--lavender)"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2.5"
              vector-effect="non-scaling-stroke"
            />
            <path
              :d="'M0 ' + chart.line + 'H100'"
              stroke="currentColor"
              stroke-dasharray="5 5"
              stroke-width="1.5"
              vector-effect="non-scaling-stroke"
            />
          </svg>
          <i :style="{ left: chart.x + '%', top: chart.y + '%' }"></i>
        </div>
        <label class="rule-row" for="drop-threshold"
          >Fall from peak <strong>{{ threshold.toFixed(1) }}%</strong></label
        >
        <input
          id="drop-threshold"
          v-model.number="threshold"
          type="range"
          min="0.1"
          :max="limit"
          step="0.1"
          :aria-valuetext="threshold.toFixed(1) + ' percent'"
        />
      </template>
      <div class="rule-note">
        <AgentIdentity
          color="Iris"
          :presence="{ expression: met ? 'finding' : 'observing', label: 'Rule preview' }"
        />
        <p role="status" aria-atomic="true">
          <template v-if="chart"
            ><b>{{ met ? 'Threshold reached' : 'Below threshold' }}</b> {{ active.symbol }} fell as much as
            {{ drop.toFixed(2) }}% from a prior peak.</template
          >
          <template v-else>I need more consecutive {{ active.symbol }} samples to check this rule.</template>
        </p>
      </div>
      <small
        >Preview only · {{ stamp }}<br /><a href="https://www.coingecko.com/" rel="noreferrer"
          >Data provided by CoinGecko ↗</a
        ></small
      >
    </div>
  </section>
</template>

<style scoped>
.rules {
  border-bottom: 1px solid var(--rule);
  background: radial-gradient(ellipse 50% 65% at 80% 48%, #8355eb1c, transparent);
}
.story .pill {
  margin-top: 30px;
}
.rule-card {
  --signal: var(--lavender);
  min-width: 0;
  border: 1px solid #bba3ff3b;
  background: linear-gradient(150deg, #272139, #14131d 70%);
  box-shadow:
    0 20px 60px #08070f77,
    inset 0 1px #ffffff14;
  padding: clamp(18px, 3.2vw, 40px);
  border-radius: 30px;
}
.rule-card.met {
  --signal: var(--mint);
}
.rule-row,
.rule-note {
  display: flex;
  align-items: center;
  gap: 14px;
}
.rule-row {
  justify-content: space-between;
  font-size: clamp(15px, 1.4vw, 19px);
}
.rule-row .si-choice {
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  color: var(--paper);
  background: #302a42;
  border: 1px solid #ad96ed72;
  border-radius: 20px;
  padding: 8px 12px;
  cursor: pointer;
  max-width: 45%;
}
.rule-plot {
  position: relative;
  height: clamp(110px, 12vw, 164px);
  margin: 28px 6px;
  color: var(--signal);
  transition: color var(--quick);
}
.rule-plot svg {
  width: 100%;
  height: 100%;
}
.rule-plot i {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: currentColor;
  box-shadow:
    0 0 0 6px #d3bbff24,
    0 0 18px currentColor;
}
.rule-card input {
  width: 100%;
  height: 34px;
  accent-color: var(--lavender);
  cursor: pointer;
  margin: 6px 0 12px;
}
.rule-note {
  padding: 16px 0;
  border-top: 1px solid var(--rule);
  font-size: 15px;
  line-height: 1.5;
}
.rule-note b {
  display: block;
  color: var(--signal);
}
.rule-card small {
  display: block;
  font: 11px/1.65 var(--font-mono);
  color: var(--soft-ink);
  overflow-wrap: anywhere;
}
.rule-card small a {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>

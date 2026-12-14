<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import {
  ArrowUpRight,
  Copy,
  Check,
  Network,
  Activity,
  Waves,
  ChartNoAxesCombined,
  ShieldCheck,
  ReceiptText,
  ArrowRight,
  Terminal,
} from 'lucide-vue-next';
import Brand from '../design/Brand.vue';
import { appURL } from '../routes.js';

const props = defineProps({ explorer: Boolean });
const data = ref(null),
  busy = ref(false),
  error = ref(''),
  chosen = ref('investigations'),
  tab = ref('HTTP');
const coin = ref('solana'),
  peer = ref('bonk'),
  copy = ref('');
const api = '/api/x402/v1/';
const icons = { investigations: Activity, correlation: Network, liquidity: Waves, risk: ChartNoAxesCombined };
const descriptions = {
  investigations: 'See the largest price move, downside and available liquidity indicators in one report.',
  correlation: 'Compare paired log returns for two assets over seven days. The latest quote is excluded.',
  liquidity: 'Compare reported reserves with 24-hour volume. This ratio cannot predict execution prices.',
  risk: 'Measure the largest peak-to-trough decline and worst observed interval over seven days.',
};
const requestedService=new URLSearchParams(location.search).get('service');
if(requestedService && Object.hasOwn(descriptions,requestedService))chosen.value=requestedService;
const directory = ref(null),
  search = ref(''),
  networkError = ref(''),
  loadingNetwork = ref(false);
const deepLink = new URLSearchParams(location.search).get('strategy');
const selected = computed(
  () =>
    data.value?.services?.find((s) => s.id === chosen.value) ??
    directory.value?.listings.find((s) => s.service === chosen.value),
);
async function loadNetwork(offset = 0, id = null) {
  loadingNetwork.value = true;
  networkError.value = '';
  if (chosen.value.startsWith('network/') || id) chosen.value = '';
  try {
    const params = id
      ? new URLSearchParams({ id })
      : new URLSearchParams({ q: search.value, offset: String(offset) });
    const r = await fetch(api + 'network?' + params, { cache: 'no-store', credentials: 'omit' });
    if (!r.ok) throw Error();
    directory.value = await r.json();
    if (id) chosen.value = 'network/' + id;
  } catch {
    directory.value = null;
    networkError.value = id ? 'This strategy is unavailable.' : 'Could not load creator services.';
  } finally {
    loadingNetwork.value = false;
  }
}
const price = (n) => (Number(n) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 });
const cluster = (n) => (n?.startsWith('solana:5ey') ? 'Mainnet' : 'Devnet');
const example = computed(() => {
  if (!selected.value) return '';
  const id = chosen.value;
  const valid = (v) => /^[a-z0-9_-]{1,100}$/.test(v);
  const params = {
    coin: selected.value.coin ?? coin.value,
    ...(id === 'correlation' ? { peer: peer.value } : {}),
  };
  if (!Object.values(params).every(valid) || params.coin === params.peer) return '';
  if (tab.value === 'MCP')
    return JSON.stringify({ name: 'si_preview', arguments: { service: id, ...params } }, null, 2);
  if (tab.value === 'TypeScript')
    return [
      "import { intelligence, recoveryKey } from './sdk/index.ts'",
      '',
      'const client = intelligence(config)',
      'const order = {',
      "  service: '" + id + "',",
      ...Object.entries(params).map(([k, v]) => '  ' + k + ": '" + v + "',"),
      '  key: recoveryKey()',
      '} as const',
      'const quote = await client.request(order)',
      'console.log(quote.status)',
    ].join('\n');
  return [
    'key=$(openssl rand -hex 32)',
    "curl -i '" + location.origin + api + id + "'",
    "  -H 'Content-Type: application/json'",
    '  -H "Idempotency-Key: $key"',
    "  -d '" + JSON.stringify(params) + "'",
  ]
    .map((line, i) => (i > 0 && i < 4 ? line + ' ' + String.fromCharCode(92) : line))
    .join('\n');
});
watch(example, () => (copy.value = ''));
async function clipboard() {
  try {
    await navigator.clipboard.writeText(example.value);
    copy.value = 'Copied';
  } catch {
    copy.value = 'Select the example to copy';
  }
}
async function load() {
  busy.value = true;
  error.value = '';
  try {
    const res = await fetch(api + (props.explorer ? 'explorer' : 'services'), {
      cache: 'no-store',
      credentials: 'omit',
    });
    if (!res.ok) throw Error();
    data.value = await res.json();
    if (!props.explorer) await loadNetwork(0, deepLink);
  } catch {
    error.value = 'Could not reach the intelligence service.';
  } finally {
    busy.value = false;
  }
}
onMounted(load);
</script>

<template>
  <div class="portal">
    <header>
      <Brand />
      <nav aria-label="Developer resources">
        <a href="/developers" :aria-current="!explorer ? 'page' : undefined">Developers</a>
        <a href="/explorer" :aria-current="explorer ? 'page' : undefined">Explorer</a>
      </nav>
      <a class="action" :href="appURL">Launch app <ArrowUpRight :size="17" /></a>
    </header>
    <main>
      <section class="intro">
        <small><i />Solana <span>/</span> USDC <span>/</span> x402 v2</small>
        <h1>
          {{ explorer ? 'Payment' : 'Research' }} <em>{{ explorer ? 'Explorer' : 'API' }}</em>
        </h1>
        <p v-if="explorer">
          Finalized payments that buyers chose to share. Each receipt links to its Solana transaction.
        </p>
        <p v-else>
          Choose a service and build a request. Your agent can review the price before it signs a payment.
        </p>
      </section>
      <div class="status" v-if="error" role="alert">{{ error }}<button @click="load">Retry</button></div>
      <p v-else-if="!data" role="status">Loading…</p>
      <template v-else-if="explorer">
        <section class="box receipts">
          <div class="status">
            <h2>Published receipts</h2>
            <button :disabled="busy" @click="load">{{ busy ? 'Refreshing…' : 'Refresh' }}</button>
          </div>
          <div class="totals" v-for="row in data.totals" :key="row.network">
            <strong>{{ cluster(row.network) }}</strong> · {{ row.count }} payments ·
            {{ price(row.amount) }} USDC
          </div>
          <div class="empty" v-if="!data.receipts.length">
            <ReceiptText :size="40" />
            <h3>No public receipts yet</h3>
            <p>
              Receipts start private. A buyer can sign a separate message to publish a receipt and withdraw it
              later.
            </p>
            <a href="/developers">Explore services <ArrowRight :size="16" /></a>
          </div>
          <a
            class="tx"
            v-for="row in data.receipts"
            :key="row.transactionId"
            target="_blank"
            rel="noreferrer"
            :href="
              'https://explorer.solana.com/tx/' +
              row.transactionId +
              (cluster(row.network) === 'Devnet' ? '?cluster=devnet' : '')
            "
          >
            <span
              >{{ row.service.startsWith('network/') ? 'Network strategy' : row.service }}
              <small>{{ new Date(row.at).toLocaleString() }}</small></span
            >
            <span
              >{{ cluster(row.network) }} <small>Slot {{ row.slot }}</small></span
            >
            <strong>{{ price(row.amount) }} USDC</strong><ArrowUpRight :size="18" />
          </a>
        </section>
        <p class="fine">
          Withdrawing a receipt removes it from this list. Solana transactions remain public.
        </p>
      </template>
      <template v-else>
        <div class="status">
          <span>{{
            data.enabled ? cluster(data.network) + ' · Sales enabled' : 'Preview · Sales disabled'
          }}</span>
          <a :href="api + 'openapi.json'">OpenAPI <ArrowUpRight :size="16" /></a>
        </div>
        <div class="columns">
          <section class="options" aria-label="Research services">
            <button
              v-for="service in data.services"
              :key="service.id"
              @click="chosen = service.id"
              :aria-pressed="chosen === service.id"
            >
              <span class="illustration"><component :is="icons[service.id]" :size="21" /></span>
              <span
                >{{ service.name }}<small>/{{ service.id }}</small></span
              >
              <b>{{ price(service.amount) }}<small>USDC</small></b>
            </button>
            <div class="creator-options">
              <form @submit.prevent="loadNetwork()">
                <label
                  >Network strategies<input
                    v-model.trim="search"
                    type="search"
                    maxlength="64"
                    placeholder="Asset or @handle"
                /></label>
                <button :disabled="loadingNetwork">Find</button>
              </form>
              <small role="alert" v-if="networkError">{{ networkError }}</small>
              <small v-if="!loadingNetwork && !directory?.listings.length && !networkError"
                >No matching strategies.</small
              >
              <button
                v-for="s in directory?.listings"
                :key="s.id"
                :aria-pressed="chosen === s.service"
                @click="chosen = s.service"
              >
                <span
                  >{{ s.symbol }} · {{ s.name
                  }}<small>@{{ s.owner }} · {{ s.threshold }}{{ s.unit }}</small></span
                >
                <b
                  >{{ Number(s.amount) ? price(s.amount) : 'Free'
                  }}<small v-if="Number(s.amount)">USDC</small></b
                >
              </button>
              <button v-if="directory?.next" :disabled="loadingNetwork" @click="loadNetwork(directory.next)">
                Next results
              </button>
            </div>
          </section>
          <section class="box builder" v-if="selected">
            <h2><Terminal :size="19" /> {{ selected.name }}</h2>
            <template v-if="selected.owner">
              <p>
                {{ selected.agent }} by @{{ selected.owner }} · {{ selected.symbol }} ≥ {{ selected.threshold
                }}{{ selected.unit }}
              </p>
              <small>{{
                !selected.available
                  ? 'Preview only. Sales unavailable.'
                  : Number(selected.amount)
                    ? 'Verify the creator address independently before approval.'
                    : 'Free strategy. Returns a report without a payment challenge.'
              }}</small>
            </template>
            <p v-else>{{ descriptions[chosen] }}</p>
            <div class="fields">
              <label v-if="selected.owner">CoinGecko asset ID<input readonly :value="selected.coin" /></label>
              <label v-else
                >CoinGecko asset ID<input
                  v-model.trim="coin"
                  maxlength="100"
                  autocomplete="off"
                  spellcheck="false"
              /></label>
              <label v-if="chosen === 'correlation'"
                >Peer asset ID<input
                  v-model.trim="peer"
                  maxlength="100"
                  autocomplete="off"
                  spellcheck="false"
              /></label>
            </div>
            <div class="editor">
              <div class="tabs">
                <button
                  v-for="name in ['HTTP', 'TypeScript', 'MCP']"
                  :aria-pressed="tab === name"
                  @click="tab = name"
                  :key="name"
                >
                  {{ name }}
                </button>
                <button @click="clipboard" :disabled="!example" aria-label="Copy example">
                  <Check v-if="copy === 'Copied'" :size="16" /><Copy v-else :size="16" />
                </button>
              </div>
              <pre v-if="example"><code>{{example}}</code></pre>
              <p v-else>Use distinct IDs with lowercase letters, numbers, hyphens or underscores.</p>
              <small v-if="copy" role="status">{{ copy }}</small>
            </div>
            <small v-if="tab === 'HTTP'">Run in a POSIX shell. Store the key privately for recovery.</small>
            <small v-else-if="tab === 'MCP'"
              >Call this tool from a client connected to node sdk/mcp.mjs.</small
            >
            <small v-else>Use Node 24 with a trusted signer, RPC, recipient and payment cap in config.</small>
          </section>
        </div>
        <section class="guide">
          <h2><ShieldCheck :size="22" /> What happens next</h2>
          <p>
            <b>402</b> Review the amount, network, recipient and expiry in the offer. A disabled service
            returns 503.
          </p>
          <p>
            <b>202</b> Confirmation is pending. Repeat the same request with its original Idempotency-Key and
            no new signature.
          </p>
          <p>
            <b>200</b> Read the report and receipt. Check the sources, time of observation and limitations
            before acting.
          </p>
        </section>
      </template>
    </main>
  </div>
</template>
<style scoped>
.portal {
  min-height: 100dvh;
  background: radial-gradient(ellipse at 23% -12%, #392a61a1, transparent 52%), var(--night);
  padding: 0 max(20px, 5vw) 72px;
  color: var(--paper);
}
header,
main {
  max-width: 1140px;
  margin: auto;
}
header,
nav,
a,
button,
.status,
.tabs,
.fields,
h2,
.intro small {
  display: flex;
  align-items: center;
  gap: 10px;
}
header {
  height: 85px;
  border-bottom: 1px solid var(--rule);
  justify-content: space-between;
}
nav {
  gap: 26px;
}
a,
button {
  color: inherit;
  text-decoration: none;
  font: 650 14px var(--sans);
  cursor: pointer;
  transition:
    background 0.2s,
    border-color 0.2s,
    color 0.2s;
}
button {
  border: 0;
  background: none;
  padding: 8px;
}
button:hover,
a:hover,
a[aria-current] {
  color: var(--lavender);
}
button:disabled {
  cursor: default;
  opacity: 0.55;
}
.action {
  background: var(--lavender);
  color: #151120;
  padding: 12px 18px;
  border-radius: 30px;
}
.action:hover {
  color: #151120;
  background: #ded5ff;
}
main {
  animation: si-enter 0.48s var(--ease-soft);
}
.intro {
  padding: clamp(36px, 6vh, 78px) 0 28px;
}
.intro small {
  color: var(--mint);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.intro small span {
  color: #9c8fc3;
}
.intro i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--mint);
  box-shadow: 0 0 14px var(--mint);
}
h1 {
  font-size: clamp(44px, 6vw, 84px);
  letter-spacing: -0.073em;
  line-height: 1.07;
  margin: 16px 0;
}
em {
  font-style: normal;
  color: var(--lavender);
}
h2,
h3,
p {
  margin: 0;
}
h2,
h3 {
  font-size: 21px;
  letter-spacing: -0.04em;
}
h2 svg,
.empty svg {
  color: var(--lavender);
}
p {
  color: var(--soft-ink);
  font: 500 15px/1.6 var(--sans);
}
.intro p {
  max-width: 630px;
  font-size: 18px;
}
small,
code,
pre,
.status,
.guide b {
  font: 500 12px/1.6 var(--font-mono);
}
small {
  display: block;
  color: var(--soft-ink);
}
.status {
  justify-content: space-between;
  padding: 12px 0;
  gap: 8px;
  flex-wrap: wrap;
  color: var(--lavender);
}
.status a {
  font-size: 13px;
}
.columns {
  display: grid;
  grid-template-columns: 0.83fr 1.17fr;
  gap: 24px;
}
.columns > *,
.fields label,
.editor,
.options button span {
  min-width: 0;
}
.options {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.creator-options {
  grid-column: 1/-1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 400px;
  overflow-y: auto;
  padding: 5px;
}
.creator-options form {
  display: flex;
  align-items: end;
  gap: 10px;
}
.creator-options form label {
  min-width: 0;
}
.options .creator-options button {
  padding: 11px 16px;
  border-radius: 14px;
  overflow-wrap: anywhere;
}
.builder,
.tx {
  overflow-wrap: anywhere;
}
.options button,
.box {
  border-radius: 23px;
  background: #191820c9;
  border: 1px solid var(--rule);
}
.options button {
  text-align: left;
  gap: 15px;
  padding: 22px;
  font-size: 16px;
  letter-spacing: -0.025em;
}
.options button:hover {
  border-color: #bda9ff60;
}
.options [aria-pressed='true'] {
  background: linear-gradient(115deg, #372c51, #22202f);
  border-color: #aa92f5;
}
.illustration {
  display: grid;
  place-items: center;
  background: #ffffff0e;
  border-radius: 15px;
  color: var(--lavender);
  width: 46px;
  height: 46px;
  flex: none;
}
.options [aria-pressed='true'] .illustration {
  color: var(--night);
  background: var(--lavender);
}
.options b {
  margin-left: auto;
  text-align: right;
  font: 500 17px var(--font-mono);
}
.options small {
  margin-top: 3px;
  letter-spacing: 0;
}
.box {
  padding: 26px;
  background: linear-gradient(140deg, #1e1d29, #13131b);
  box-shadow:
    inset 0 1px #ffffff08,
    0 22px 62px #04040b52;
}
.builder {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
label {
  flex: 1;
  font-size: 12px;
  color: var(--soft-ink);
}
input {
  display: block;
  width: 100%;
  margin-top: 6px;
  padding: 10px 13px;
  background: #100f16;
  border: 1px solid #ffffff24;
  border-radius: 11px;
  color: var(--paper);
  font: 14px var(--font-mono);
}
.editor {
  background: #0d0c13;
  border-radius: 15px;
  border: 1px solid var(--rule);
  overflow: hidden;
}
.tabs {
  gap: 3px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--rule);
}
.tabs button {
  font-size: 12px;
  border-radius: 8px;
  color: var(--soft-ink);
}
.tabs button:last-child {
  margin-left: auto;
}
.tabs [aria-pressed='true'] {
  color: var(--paper);
  background: #352e49;
}
pre,
.editor p,
.editor small {
  margin: 0;
  padding: 17px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--mint);
}
.guide,
.receipts {
  margin-top: 26px;
}
.guide {
  max-width: 800px;
  display: grid;
  gap: 10px;
}
.guide b {
  display: inline-block;
  padding-right: 10px;
  color: var(--mint);
}
.empty {
  padding: 58px 0;
  text-align: center;
  display: grid;
  justify-items: center;
  gap: 15px;
  max-width: 430px;
  margin: auto;
}
.empty a {
  color: var(--lavender);
}
.tx {
  display: grid;
  grid-template-columns: 1fr 1fr auto 20px;
  border-top: 1px solid var(--rule);
  padding: 16px 0;
}
.totals {
  padding: 10px 0;
  color: var(--mint);
}
.fine {
  margin-top: 20px;
}
@media (max-width: 850px) {
  .columns {
    grid-template-columns: 1fr;
  }
  .options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .options button {
    padding: 14px;
    font-size: 14px;
  }
  .illustration {
    display: none;
  }
}
@media (max-width: 670px) {
  header {
    flex-wrap: wrap;
    height: auto;
    padding: 16px 0;
    gap: 18px;
  }
  nav {
    order: 3;
    width: 100%;
  }
  .action {
    font-size: 12px;
    padding: 9px 12px;
  }
  .portal :deep(.wordmark b) {
    font-size: 15px;
  }
  .options {
    display: flex;
    gap: 7px;
  }
  .options button {
    padding: 12px 16px;
    border-radius: 16px;
  }
  .illustration {
    display: grid;
    width: 34px;
    height: 34px;
    border-radius: 10px;
  }
  .options b {
    font-size: 14px;
  }
  .box {
    padding: 16px;
  }
  .intro p {
    font-size: 16px;
  }
  .tx {
    grid-template-columns: 1fr auto;
  }
  .tx > svg {
    display: none;
  }
  input {
    font-size: 16px;
  }
  .fields {
    align-items: end;
  }
}
@media (max-width: 395px) {
  .portal :deep(.wordmark b) {
    font-size: 14px;
  }
  .portal :deep(.wordmark img) {
    width: 23px;
  }
  .action svg,
  .illustration {
    display: none;
  }
  .options button {
    font-size: 13px;
  }
  .tabs button {
    padding: 7px 5px;
  }
  .action {
    padding: 8px;
  }
  .status {
    font-size: 11px;
  }
}
</style>

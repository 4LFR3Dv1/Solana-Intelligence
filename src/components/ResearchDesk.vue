<script setup>
import Funds from './Funds.vue';
import Disclosure from '../design/Disclosure.vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { ArrowUpRight, Bookmark, Database, ShieldCheck } from 'lucide-vue-next';
import { me, prefs, pane, open, pending, submit, task, info, research, usd, pct, time } from '../presence.js';
import { icons } from '../icons.js';
import { signWalletTransaction } from '../wallet-sign.js';
import TrendLine from './TrendLine.vue';

const funds = ref(null);
const props = defineProps({ asset: Object });
const asset = props.asset;
const report = ref(null),
  offer = ref(null),
  loading = ref(true),
  failure = ref(''),
  stage = ref('');
const now = ref(Date.now());
let active = true,
  timer;
const findings = computed(() => report.value?.findings);
const left = computed(() =>
  offer.value ? Math.max(0, Math.ceil((offer.value.expires - now.value) / 1000)) : 0,
);
const usdc = (n) => (n / 1000000).toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' USDC';
const current = () => active && pane.value === 'research' && prefs.value.investigate;
onMounted(async () => {
  timer = setInterval(() => (now.value = Date.now()), 1000);
  try {
    report.value = await submit('analyze', { coin: asset.id });
  } catch (e) {
    failure.value = e.message;
  } finally {
    loading.value = false;
  }
});
onUnmounted(() => {
  active = false;
  clearInterval(timer);
});

function quote() {
  task(async () => {
    stage.value = 'Checking CoinGecko pricing…';
    try {
      offer.value = await submit('offerData', { coin: asset.id });
      now.value = Date.now();
    } finally {
      stage.value = '';
    }
  });
}
function save() {
  if (!report.value) return research(asset.id);
  task(async () => {
    await submit('saveReport', { id: report.value.id });
    if (!current()) return;
    open('profile');
    info.value = 'Market evidence saved privately';
  });
}
function pay() {
  task(async () => {
    const id = offer.value.id;
    try {
      stage.value = 'Preparing one USDC transfer…';
      const prepared = await submit('prepareData', { id });
      if (!current() || prepared.address !== me.value.wallet) return;
      stage.value = 'Waiting for your wallet…';
      const signed = await signWalletTransaction(prepared.address, prepared.transaction);
      if (!current()) return;
      stage.value = 'Checking delivery and Solana finality…';
      const result = await submit('purchaseData', { id, signed });
      if (!current()) return;
      open('profile');
      info.value =
        result.state === 'delivered'
          ? 'On-chain evidence saved privately.'
          : 'Review your payment status in the journal.';
    } catch (e) {
      offer.value = null;
      throw e;
    } finally {
      stage.value = '';
    }
  });
}
</script>
<template>
  <div class="si-row">
    <div class="token">
      <img v-if="icons[asset.symbol]" alt="" :src="icons[asset.symbol]" />
      <h2>{{ asset.symbol }} research</h2>
    </div>
    <a class="included" href="https://www.coingecko.com/" target="_blank" rel="noreferrer"
      >Data provided by CoinGecko ↗</a
    >
  </div>
  <section class="observations">
    <div class="si-row">
      <div>
        <strong>{{ usd(report?.price ?? asset.price) }}</strong>
        <p>{{ pct(report ? report.change24h : asset.change24h) }} · 24h</p>
      </div>
      <TrendLine :series="asset.sparkline" :label="asset.symbol" />
    </div>
    <p v-if="loading" role="status">{{ prefs.name }} is checking the evidence…</p>
    <p v-else-if="failure">{{ failure }}</p>
    <template v-else>
      <div v-if="findings.largestMove" class="si-row">
        <span>Largest interval move · 7d</span><b>{{ pct(findings.largestMove.changePct) }}</b>
      </div>
      <div v-if="findings.downside" class="si-row">
        <span>Largest peak-to-trough loss</span><b>{{ pct(findings.downside.maxDrawdownPct) }}</b>
      </div>
      <div v-if="findings.liquidity" class="si-row">
        <span>24h volume / reserves</span><b>{{ findings.liquidity.turnoverToReserve.toFixed(2) }}×</b>
      </div>
      <Disclosure title="Sources and limitations">
        <small>CoinGecko · {{ time(report.asOf) }}</small>
        <p v-for="text in report.limitations" :key="text">{{ text }}</p>
      </Disclosure>
    </template>
    <button class="si-primary" :disabled="pending || loading" @click="save">
      <Bookmark :size="15" />{{ report ? 'Save market evidence' : 'Save latest market facts' }}
    </button>
  </section>
  <section class="provider">
    <div class="si-row">
      <strong><Database :size="16" /> CoinGecko on-chain</strong><small>x402 · Optional</small>
    </div>
    <p>
      Request a fresh DEX price, 24h volume and reported reserves for this mint. Some fields may be
      unavailable.
    </p>
    <small
      >On-chain data provided by
      <a href="https://www.geckoterminal.com/" target="_blank" rel="noreferrer">GeckoTerminal ↗</a></small
    >
    <button v-if="!offer || !left" :disabled="pending" @click="quote">
      {{ offer ? 'Refresh price' : 'Check data price' }}<ArrowUpRight :size="15" />
    </button>
    <template v-else>
      <div class="si-row">
        <strong>{{ usdc(offer.amount) }}</strong
        ><small>{{ left }}s · Solana mainnet</small>
      </div>
      <small>Mint · {{ offer.mint }}<br />Recipient · {{ offer.recipient }}</small>
      <p v-if="!offer.enabled">Price preview only. Data purchases are disabled on this server.</p>
      <button v-else-if="!offer.cap" @click="open('setup')">Set data limit in Customize</button>
      <p v-else-if="offer.remaining < offer.amount">
        Your remaining 24h allowance is {{ usdc(offer.remaining) }}.
      </p>
      <button v-else-if="!me.wallet" @click="open('wallet')">Verify wallet</button>
      <template v-else>
        <Funds @snapshot="funds = $event" :address="me.wallet" compact :required-usdc="offer.amount" />
        <small>From {{ me.wallet }} · {{ usdc(offer.remaining) }} available within your 24h limit.</small>
        <button
          :disabled="
            pending || funds?.address !== me.wallet || Math.round(Number(funds.usdc) * 1e6) < offer.amount
          "
          @click="pay"
        >
          <ShieldCheck :size="15" />Review {{ usdc(offer.amount) }} in wallet
        </button>
      </template>
    </template>
    <small role="status">{{
      stage || 'Checking the price is free. Every payment needs your signature.'
    }}</small>
  </section>
</template>
<style scoped>
.token,
.provider strong {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.token img {
  width: 35px;
  height: 35px;
  border-radius: 50%;
}
.token h2 {
  font-size: clamp(21px, 4vw, 28px);
  overflow-wrap: anywhere;
}
.included {
  font-size: 11px;
  font-weight: 700;
  color: var(--signal);
  background: var(--glow);
  padding: 6px 10px;
  border-radius: 50px;
}
.observations,
.provider {
  display: grid;
  gap: 13px;
  min-width: 0;
}
.observations > .si-row:first-child {
  padding: 16px;
  background: linear-gradient(108deg, var(--glow), transparent);
  border-radius: 16px;
  border: 1px solid var(--edge);
}
.observations strong {
  font: 650 21px var(--sans);
  overflow-wrap: anywhere;
}
.observations .trend {
  width: 40%;
  flex: none;
}
.observations .si-row span,
.provider p,
details {
  font-size: 13px;
  color: var(--soft);
}
.observations b {
  font: 550 13px var(--font-mono);
}
summary {
  cursor: pointer;
  color: var(--signal);
}
details p {
  margin-top: 6px;
}
.provider {
  border-top: 1px solid var(--edge);
  padding-top: 17px;
}
.provider .si-row {
  flex-wrap: wrap;
}
.provider small {
  overflow-wrap: anywhere;
}
</style>

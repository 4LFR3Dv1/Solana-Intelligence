<script setup>
import { computed, ref, watch, onUnmounted } from 'vue';
import { me, prefs, submit, usd, trade, open } from '../presence.js';
import { assets } from '../state.js';
const emit = defineEmits(['snapshot']);
const props = defineProps({
  address: String,
  compact: Boolean,
  requiredUsdc: Number,
  input: [String, Number],
  symbol: String,
  cost: Number,
});
const data = ref(null),
  loading = ref(false),
  failed = ref(false);
const inventory = ref(null),
  scanning = ref(false),
  limit = ref(15);
const tokens = computed(() =>
  (inventory.value?.tokens ?? [])
    .map((t) => {
      const asset = assets.value.find((a) => a.tokenAddress === t.mint);
      const price = t.stable ? 1 : asset?.price;
      return {
        ...t,
        label: t.stable || asset?.symbol || 'Unknown token',
        value: Number.isFinite(price) ? Number(t.quantity) * price : null,
      };
    })
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
);
async function scan(address, id) {
  scanning.value = true;
  try {
    const r = await submit('inventory', { address });
    if (id === serial && r.address === props.address) inventory.value = r;
  } catch {
    if (id === serial) inventory.value = null;
  } finally {
    if (id === serial) scanning.value = false;
  }
}
const price = computed(() => assets.value.find((a) => a.id === 'solana')?.price);
const total = computed(
  () => Number(data.value.usdt) + Number(data.value.usdc) + Number(data.value.sol) * price.value,
);
const available = computed(() =>
  Math.min(Number(data.value.usdc), (me.value?.dataPurchases?.remaining ?? 0) / 1e6),
);
watch(data, (value) => emit('snapshot', value));
let serial = 0;
async function refresh() {
  const id = ++serial;
  failed.value = false;
  loading.value = true;
  const address = props.address;
  if (!props.compact) void scan(address, id);
  try {
    const r = await submit('balances', { address });
    if (id === serial && r.address === props.address) data.value = r;
  } catch {
    if (id === serial) {
      data.value = null;
      failed.value = true;
    }
  } finally {
    if (id === serial) loading.value = false;
  }
}
watch(
  () => props.address,
  () => {
    data.value = null;
    inventory.value = null;
    limit.value = 15;
    refresh();
  },
  { immediate: true },
);
const timer = setInterval(() => {
  if (!document.hidden && !loading.value) refresh();
}, 60000);
onUnmounted(() => {
  serial++;
  clearInterval(timer);
});
</script>
<template>
  <section class="funds" aria-label="Solana mainnet balances">
    <div class="si-row">
      <b>Mainnet · Wallet</b
      ><button :disabled="loading || scanning" @click="refresh">
        {{ loading || scanning ? 'Checking…' : 'Refresh balances' }}
      </button>
    </div>
    <small v-if="failed" role="status"
      >Balance unavailable. Check the linked account and retry. Paper cash cannot fund a swap.</small
    >
    <template v-if="!compact">
      <div v-if="data" class="si-row">
        <b>Native SOL</b><strong>{{ data.sol }} SOL</strong>
      </div>
      <small v-if="scanning" role="status">Reading SPL and Token-2022 accounts…</small>
      <small v-else-if="!inventory" role="status">Token list unavailable. Refresh to retry.</small>
      <template v-if="inventory">
        <b>Token holdings · {{ tokens.length }}</b>
        <small v-if="inventory.partial">Partial list. Some accounts could not be read.</small>
        <small v-else-if="!tokens.length">No funded token accounts on this Solana address.</small>
        <article v-for="t in tokens.slice(0, limit)" :key="t.mint" class="holding">
          <div class="si-row wrap">
            <b>{{ t.label }}</b
            ><strong>{{ t.quantity }}</strong>
          </div>
          <small
            >{{ t.program }} · {{ t.accounts }} account(s) {{ t.frozen ? ' · Includes frozen funds' : '' }}
            {{ t.value == null ? ' · Unpriced' : ' · ≈ ' + usd(t.value) }}</small
          >
          <a :href="'https://explorer.solana.com/address/' + t.mint" target="_blank" rel="noreferrer"
            >{{ t.mint }} ↗</a
          >
        </article>
        <button v-if="limit < tokens.length" @click="limit += 15">Show more tokens</button>
      </template>
    </template>
    <template v-if="data">
      <div v-if="!compact" class="si-row">
        <small>Route balances · SOL and associated USDT / USDC only</small>
        <strong v-if="Number.isFinite(total)">≈ {{ usd(total) }}</strong>
      </div>
      <div class="tokens">
        <div v-for="key in ['sol', 'usdt', 'usdc']" :key="key">
          <small>{{ key.toUpperCase() }}</small
          ><b>{{ data[key] }}</b>
        </div>
      </div>
      <small
        >{{ new Date(data.at).toLocaleTimeString() }} · Slot {{ data.slot }} · Associated token
        accounts</small
      >
      <p v-if="!compact">
        <small
          >CoinGecko prices where available. USDT and USDC estimated at $1. Route balances overlap with
          holdings above.</small
        >
      </p>
      <small
        v-if="
          input &&
          ['SOL', 'USDC', 'USDT'].includes(symbol) &&
          Number(data[symbol.toLowerCase()]) < Number(input)
        "
        >Insufficient {{ symbol }} for this route.</small
      >
      <small v-if="cost != null && data.lamports < cost + (symbol === 'SOL' ? Math.round(input * 1e9) : 0)"
        >Insufficient SOL for this amount and network costs.</small
      >
      <p class="guidance">
        <b>{{ prefs.name }}</b> ·
        <template v-if="!data.hasUsdc && (!symbol || symbol === 'USDT' || symbol === 'SOL')"
          >Receiving USDC requires {{ data.rent / 1e9 }} SOL for a token account plus fees.
          <template v-if="data.lamports <= data.rent">Your SOL cannot cover both.</template>
        </template>
        <template v-else-if="!data.lamports">You need SOL for network fees.</template>
        <template v-else-if="Number(data.usdt) > 0 && !Number(data.usdc)"
          >USDT needs a separate conversion before a USDC payment.</template
        >
        <template v-else>Keep SOL for fees. Check the final costs in your wallet.</template>
      </p>
      <template v-if="me && requiredUsdc && Math.round(Number(data.usdc) * 1e6) < requiredUsdc">
        <small>Insufficient USDC. After converting, request a fresh data offer.</small>
        <button v-if="prefs.assist && Number(data.usdt) > 0" @click="trade('tether')">
          Review USDT → USDC
        </button>
      </template>
      <template v-if="me && !compact">
        <div class="si-row">
          <span>Per trade</span><b>{{ prefs.tradeCap ? usd(prefs.tradeCap / 100) : 'No extra cap' }}</b>
        </div>
        <div class="si-row">
          <span>Data · funded allowance (24h)</span><b>{{ available }} USDC</b>
        </div>
        <small
          >Limited by wallet USDC and your data allowance. Each transaction needs a signature. External swaps
          can exceed your app limit.</small
        >
        <div class="si-line wrap">
          <button @click="open('setup')">Customize limits</button>
          <button v-if="prefs.assist && Number(data.usdt) > 0" class="si-primary" @click="trade('tether')">
            Review USDT → USDC
          </button>
        </div>
      </template>
      <button v-if="!me" @click="open('setup')">Sign in to set limits and review trades</button>
    </template>
  </section>
</template>
<style scoped>
.funds {
  background: linear-gradient(125deg, #bda9ff12, #7cebc606);
  border: 1px solid #ffffff1c;
  border-radius: 19px;
  padding: 16px;
  display: grid;
  gap: 12px;
  min-width: 0;
}
.holding {
  border-top: 1px solid #ffffff20;
  padding-top: 10px;
  display: grid;
  gap: 4px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.holding a {
  font: 12px/1.5 monospace;
  color: var(--signal);
}
.tokens {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(82px, 1fr));
  gap: 10px;
}
.tokens b {
  display: block;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.guidance b {
  color: var(--signal);
}
</style>

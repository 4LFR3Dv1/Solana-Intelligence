<script setup>
import Disclosure from '../design/Disclosure.vue';
const positions = computed(() =>
  me.value.holdings.map((h) => {
    const asset = assets.value.find((a) => a.id === h.coin);
    return { ...h, label: asset?.symbol ?? h.coin, value: asset?.price * h.quantity };
  }),
);
const portfolio = computed(() => positions.value.reduce((sum, h) => sum + h.value, me.value.cents / 100));

import Funds from './Funds.vue';
import ChoiceMenu from '../design/ChoiceMenu.vue';
import { computed, ref, onUnmounted, watch, nextTick } from 'vue';
import { assets } from '../state.js';
import { signWalletTransaction } from '../wallet-sign.js';
import {
  me,
  prefs,
  task,
  submit,
  pending,
  selected,
  copyPost,
  usd,
  pct,
  time,
  open,
  info,
} from '../presence.js';
const coin = ref(copyPost.value?.coin ?? selected.value ?? assets.value[0]?.id);
watch(assets, (rows) => {
  if (!coin.value && rows.length) coin.value = rows[0].id;
});
const converting = computed(() => coin.value === 'tether');
watch(coin, () => {
  if (converting.value) side.value = 'sell';
});
const side = ref(copyPost.value?.side ?? (converting.value ? 'sell' : 'buy')),
  amount = ref(''),
  quote = ref(null),
  route = ref(null),
  swapPanel = ref(null),
  handoff = ref(null),
  now = ref(Date.now());
const timer = setInterval(() => (now.value = Date.now()), 500);
onUnmounted(() => clearInterval(timer));
watch([coin, side, amount], () => {
  route.value = null;
  quote.value = null;
  handoff.value = null;
});
const funds = ref(null);
const budget = computed(() => {
  if (!funds.value || funds.value.address !== me.value.wallet) return null;
  const symbol = converting.value ? 'usdt' : side.value === 'buy' ? 'usdc' : null;
  if (!symbol) return null;
  const [whole, fraction = ''] = funds.value[symbol].split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2));
  return Math.min(cents, prefs.value.tradeCap || 100000000) / 100;
});
const reviewPanel = ref(null);
const left = computed(() => Math.max(0, Math.ceil((quote.value?.expires - now.value) / 1000)));
const valid = computed(() => Math.max(0, Math.ceil((route.value?.expires - now.value) / 1000)));
const inputSymbol = computed(() =>
  side.value === 'buy' ? 'USDC' : converting.value ? 'USDT' : quote.value?.symbol,
);
const outputSymbol = computed(() => (side.value === 'buy' ? quote.value?.symbol : 'USDC'));
const asset = computed(() =>
  converting.value ? { id: 'tether', symbol: 'USDT' } : assets.value.find((a) => a.id === coin.value),
);
const exceedsFunds = computed(
  () => budget.value !== null && quote.value?.cents > Math.round(budget.value * 100),
);
const insufficientSol = computed(
  () =>
    funds.value?.address === me.value.wallet &&
    route.value?.wire &&
    funds.value.lamports <
      route.value.fee +
        route.value.rent +
        (inputSymbol.value === 'SOL' ? Math.round(route.value.input * 1e9) : 0),
);
const overCap = computed(() => prefs.value.tradeCap > 0 && quote.value?.cents > prefs.value.tradeCap);
function review() {
  task(async () => {
    route.value = null;
    quote.value = null;
    const copy = copyPost.value;
    quote.value = await submit('review', {
      coin: coin.value,
      side: side.value,
      amount: amount.value,
      copy: copy ? { owner: copy.owner, id: copy.id } : null,
    });
    now.value = Date.now();
    await nextTick();
    reviewPanel.value?.focus({ preventScroll: true });
    reviewPanel.value?.scrollIntoView({ block: 'nearest' });
  });
}
function priceRoute(simulate = false) {
  task(async () => {
    route.value = null;
    route.value = await submit(simulate ? 'simulateSwap' : 'quoteSwap', { id: quote.value.id });
    now.value = Date.now();
    await nextTick();
    swapPanel.value?.focus({ preventScroll: true });
    swapPanel.value?.scrollIntoView({ block: 'start' });
  });
}
function signSwap() {
  task(async () => {
    const current = route.value;
    if (!current?.wire || quote.value.wallet !== me.value.wallet || Date.now() >= current.expires)
      throw Error('Review expired or wallet changed.');
    const signed = await signWalletTransaction(quote.value.wallet, current.wire);
    route.value = null;
    quote.value = null;
    const result = await submit('submitSwap', { id: current.id, signed });
    open('profile');
    info.value =
      result.state === 'finalized'
        ? 'Swap finalized on Solana'
        : result.state === 'failed'
          ? 'Swap failed on Solana'
          : 'Awaiting Solana finality. Check your journal before trading again.';
  });
}
function confirm(mode) {
  task(async () => {
    const result = await submit('confirm', { id: quote.value.id, mode });
    quote.value = null;
    if (result.link) handoff.value = result;
    else {
      open('profile');
      info.value = 'Paper trade recorded privately';
    }
  });
}
</script>
<template>
  <h2>{{ copyPost ? 'Review a copy' : 'Assisted trade' }}</h2>
  <Funds
    v-if="me.wallet && !handoff"
    :address="me.wallet"
    @snapshot="funds = $event"
    compact
    :input="route?.input"
    :symbol="inputSymbol"
    :cost="route?.wire ? route.fee + route.rent : null"
  />
  <template v-if="!me.wallet && !handoff">
    <small
      >Solana mainnet · Connect a wallet to see available funds. You can review prices without
      connecting.</small
    >
    <button @click="open('wallet')">Connect wallet</button>
  </template>
  <p v-if="!prefs.assist">Trade preparation is disabled. Enable it under Agent in settings.</p>
  <template v-else-if="handoff">
    <p>
      Open the pair in Jupiter and enter your own amount. Check the route, price impact, fees, minimum
      received and active wallet before signing there.
    </p>
    <code>{{ me.wallet }}</code>
    <a class="si-primary" :href="handoff.link" rel="noreferrer" target="_blank">Open Jupiter ↗</a>
    <p>This handoff is pending. Return to your journal to verify the final signature.</p>
    <button @click="open('profile')">Open journal</button>
  </template>
  <template v-else>
    <p v-if="copyPost">
      From @{{ copyPost.owner }} · {{ copyPost.kind === 'paper' ? 'Paper trade' : 'Recorded swap' }} ·
      {{ time(copyPost.at) }}. Choose your own size.
    </p>
    <label
      >Asset<ChoiceMenu
        label="Asset"
        :options="[...assets.map((a) => [a.id, a.symbol + ' · ' + a.name]), ['tether', 'USDT → USDC']]"
        v-model="coin"
        :disabled="!!copyPost || pending"
    /></label>
    <div v-if="!converting" class="si-line trade-side">
      <button
        v-for="v in ['buy', 'sell']"
        :key="v"
        :aria-pressed="side === v"
        :disabled="!!copyPost || pending"
        @click="side = v"
      >
        {{ v === 'buy' ? 'Buy' : 'Sell' }}
      </button>
      <small>{{ usd(asset?.price) }} · CoinGecko</small>
    </div>
    <label
      >{{ converting ? 'USDT to convert · 1 minimum' : 'Size in USD'
      }}<input
        class="trade-size"
        v-model="amount"
        :disabled="pending"
        placeholder="0.00"
        inputmode="decimal"
        type="text"
    /></label>
    <template v-if="budget !== null">
      <div class="si-row">
        <small>Wallet budget · {{ budget }} {{ converting ? 'USDT' : 'USDC' }}</small>
        <button v-if="budget >= 1" :disabled="pending" @click="amount = budget.toFixed(2)">Use budget</button>
        <button
          v-else-if="!converting && Number(funds.usdt) >= 1 && !copyPost"
          :disabled="pending"
          @click="
            coin = 'tether';
            amount = '';
          "
        >
          Convert USDT
        </button>
      </div>
      <small v-if="Number(amount) > budget">Above your wallet budget. You can still preview the price.</small>
    </template>
    <button :class="{ 'si-primary': !quote }" :disabled="!amount || !asset || pending" @click="review">
      {{ quote ? 'Refresh price' : 'Review trade' }}
    </button>
    <section
      v-if="quote"
      ref="reviewPanel"
      tabindex="-1"
      aria-label="Review price and confirm"
      class="si-card quote-review"
    >
      <progress :value="left" max="60" aria-label="Reference price validity" />
      <p v-if="!left">This price expired. Refresh it before confirming.</p>
      <div class="si-row">
        <b>{{ prefs.name }} · {{ quote.symbol }}</b
        ><small>{{ left }}s left</small>
      </div>
      <p v-if="quote.copy">
        Original {{ usd(quote.copy.price) }} · now {{ pct((quote.price / quote.copy.price - 1) * 100) }} from
        entry
      </p>
      <div class="si-row">
        Reference price <b>{{ usd(quote.price) }}</b>
      </div>
      <div class="si-row">
        {{ converting ? 'You pay · USDT' : 'Estimated tokens' }} <b>{{ quote.quantity.toPrecision(7) }}</b>
      </div>
      <div class="si-row">
        24h move <b>{{ pct(quote.change24h) }}</b>
      </div>
      <div class="si-row">
        Pool reserves <b>{{ usd(quote.liquidityUsd) }}</b>
      </div>
      <p>
        {{
          !quote.liquidityUsd
            ? 'Liquidity could not be verified.'
            : quote.cents / 100 > quote.liquidityUsd * 0.01
              ? 'This size exceeds 1% of reported reserves. Slippage may be substantial.'
              : 'Reported reserves are spread across pools. Check actual price impact on the route.'
        }}
      </p>
      <small>CoinGecko · {{ time(quote.observedAt) }} · estimates exclude slippage and fees.</small>
      <code v-if="quote.mint">{{ quote.mint }}</code>
      <p v-if="overCap">Above your {{ usd(prefs.tradeCap / 100) }} trade limit. Preview only.</p>
      <button v-if="quote.mint" :disabled="!left || pending" @click="priceRoute()">
        {{ route ? 'Refresh Jupiter quote' : 'Get Jupiter quote' }}
      </button>
      <section v-if="route" ref="swapPanel" class="swap-route" tabindex="-1" aria-label="Jupiter quote">
        <div class="si-row">
          <strong>Jupiter · {{ route.wire ? 'Simulated' : 'Preview' }}</strong>
          <small>{{ valid ? valid + 's left' : 'Expired' }}</small>
        </div>
        <div class="swap-amount">
          <small>You pay</small>
          <b>{{ route.input }} {{ inputSymbol }}</b>
          <small>{{ route.wire ? 'Simulation returned' : 'Estimated receive' }}</small>
          <b>{{ route.simulated ?? route.output }} {{ outputSymbol }}</b>
        </div>
        <small>{{ route.route.join(' · ') }}</small>
        <div class="si-row">
          Minimum received <b>{{ route.minimum }} {{ outputSymbol }}</b>
        </div>
        <div class="si-row">
          Price impact <b>{{ pct(route.impact) }}</b>
        </div>
        <div class="si-row">
          Slippage limit <b>{{ route.slippageBps / 100 }}%</b>
        </div>
        <div class="si-row">
          Jupiter fee <b>{{ route.feeBps / 100 }}%</b>
        </div>
        <p v-if="route.blocked">
          High risk · impact exceeds 2% or the route differs from the market reference by over 5%. Signing
          disabled.
        </p>
        <template v-if="route.wire">
          <div class="si-row">
            Network fee <b>{{ route.fee / 1e9 }} SOL</b>
          </div>
          <div class="si-row">
            Account rent <b>{{ route.rent / 1e9 }} SOL</b>
          </div>
          <small
            >Confirm the mint, minimum and wallet. A mainnet swap is irreversible. Failed transactions can
            still incur network fees.</small
          >
          <code>{{ quote.wallet }}</code>
          <button
            class="si-primary"
            :disabled="
              !valid || pending || me.wallet !== quote.wallet || overCap || exceedsFunds || insufficientSol
            "
            @click="signSwap"
          >
            Sign &amp; send · {{ route.input }} {{ inputSymbol }}
          </button>
        </template>
        <template v-else>
          <small>Preview excludes network fees and rent. No wallet address was shared.</small>
          <template
            v-if="
              route.canSimulate && !overCap && (budget === null || quote.cents <= Math.round(budget * 100))
            "
          >
            <small
              >Simulation sends your public address to Jupiter and the RPC provider. The new route may
              differ.</small
            >
            <button :disabled="!valid || pending" @click="priceRoute(true)">
              Simulate with linked wallet
            </button>
          </template>
          <small v-else-if="me.wallet && !route.blocked">Native signing unavailable in this workspace.</small>
        </template>
      </section>
      <small v-if="quote.mint && me.wallet"
        >Your verified wallet · {{ me.wallet.slice(0, 6) }}…{{ me.wallet.slice(-6) }}</small
      >
      <button
        v-if="me.wallet && quote.mint"
        :disabled="pending || !left || overCap || exceedsFunds"
        @click="confirm('jupiter')"
      >
        {{ converting ? 'Prepare USDT → USDC on Jupiter' : 'Prepare ' + side + ' on Jupiter · USDC' }}
      </button>

      <small v-else-if="!quote.mint">Swap unavailable without a verified Solana mint.</small>
      <Disclosure v-if="!converting" title="Practice portfolio · Simulation">
        <h3>Paper portfolio</h3>
        <div class="si-stats">
          <div>
            <strong>{{ usd(portfolio) }}</strong
            >Estimated total
          </div>
          <div>
            <strong>{{ usd(me.cents / 100) }}</strong
            >Simulated cash
          </div>
        </div>
        <small v-if="!Number.isFinite(portfolio)"
          >At least one holding has no current market price. Total unavailable.</small
        >
        <small v-else>Simulated cash plus holdings at CoinGecko reference prices.</small>
        <div class="si-row" v-for="r in positions" :key="r.coin">
          <b>{{ r.label }}</b> <small>{{ r.quantity.toPrecision(7) }}</small
          ><b>{{ usd(r.value) }}</b>
        </div>
        <button v-if="!converting" :disabled="pending || !left" class="si-primary" @click="confirm('paper')">
          Confirm paper {{ side }} · {{ usd(quote.cents / 100) }}
        </button>
        <small v-if="!converting">Simulation · {{ usd(me.cents / 100) }} in paper cash</small>
      </Disclosure>
    </section>
    <small v-if="!asset">This asset is outside the current market. A live reference is required.</small>
  </template>
</template>
<style scoped>
.swap-route {
  display: grid;
  gap: 11px;
  min-width: 0;
  border-block: 1px solid var(--edge);
  padding-block: 16px;
  overflow-wrap: anywhere;
}
.swap-route .si-row b {
  text-align: right;
}
.swap-amount {
  display: grid;
  padding: 15px;
  gap: 4px;
  background: linear-gradient(135deg, #a18be321, #68efda0c);
  border-radius: 13px;
}
.swap-amount b {
  font-size: 20px;
  font-variant-numeric: tabular-nums;
}
.swap-amount b + small {
  margin-top: 10px;
}
</style>

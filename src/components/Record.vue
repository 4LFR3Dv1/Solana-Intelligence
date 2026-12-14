<script setup>
import Disclosure from "../design/Disclosure.vue";
import {confirmAction} from "../design/confirm.js";
import { ref, computed } from 'vue';
import {
  me,
  task,
  submit,
  pending,
  trade,
  profileLink,
  usd,
  pct,
  time,
  shareLink,
  prefs,
  info,
} from '../presence.js';
const props = defineProps({ item: Object, own: Boolean });
const signature = ref('');
const post = computed(() => props.item);
const titles = {
  move: 'Price alert',
  paper: 'Paper trade',
  swap: 'Verified swap',
  investigation: 'Research',
  dataPurchase: 'Private data receipt',
  strategy: 'Private strategy result',
  handoff: 'Jupiter handoff',
  follow: 'New post',
};
const path = computed(() => profileLink(post.value.owner, post.value.id));
function publish() {
  task(async () => {
    if (
      !post.value.shared &&
      !(await confirmAction('Publish record?',
        'Publish this record including its displayed amounts and any transaction signature? A public signature can reveal your wallet.', 'Publish record'))
    )
      return;
    await submit('share', { id: post.value.id, value: !post.value.shared });
  });
}
function verify() {
  task(async () => {
    await submit('reconcile', { id: post.value.id, signature: signature.value.trim() });
    info.value = 'Finalized swap verified';
  });
}
</script>
<template>
  <article class="si-card" :id="'post-' + post.id">
    <div class="si-row">
      <span class="si-kicker">{{ titles[post.kind] }}</span
      ><small>{{ time(post.at) }}</small>
    </div>
    <a v-if="post.kind === 'follow'" :href="profileLink(post.target, post.post)"
      >@{{ post.target }} published {{ post.symbol }} ↗</a
    >
    <template v-else>
      <h3>
        {{ post.side?.toUpperCase() }} {{ post.symbol }}
        <span v-if="post.cents">{{ usd(post.cents / 100) }}</span>
      </h3>
      <p v-if="post.kind === 'move'">
        {{ pct(post.delta) }} since {{ time(post.since) }} · {{ usd(post.from) }} → {{ usd(post.price) }} ·
        CoinGecko
      </p>
      <template v-else-if="post.kind === 'strategy'">
        <small v-if="post.automatic">Delegated watch · threshold alert</small>
        <strong
          >{{ post.strategy.name }} ·
          {{ post.strategy.met ? 'Threshold reached' : 'Below threshold' }}</strong
        >
        <p>
          {{ post.strategy.agent }} by @{{ post.strategy.owner }} measured {{ post.strategy.value.toFixed(2)
          }}{{ post.strategy.unit }} against {{ post.strategy.threshold }}{{ post.strategy.unit }}.
        </p>
        <small
          >CoinGecko · {{ time(post.observedAt) }} ·
          {{ post.microUSDC ? post.microUSDC / 1e6 + ' USDC · Finalized' : 'Free' }}</small
        >
        <Disclosure title="Evidence and limitations">
          <p v-if="post.analysis.findings.downside">
            7d drawdown {{ pct(post.analysis.findings.downside.maxDrawdownPct) }}
          </p>
          <p v-if="post.analysis.findings.liquidity">
            Volume / reserves {{ post.analysis.findings.liquidity.turnoverToReserve.toFixed(2) }}× ·
            {{ post.analysis.findings.liquidity.volumeScope }}
          </p>
          <p v-if="post.analysis.findings.volumeVsSevenDayMean != null">
            Volume vs. 7d mean {{ post.analysis.findings.volumeVsSevenDayMean.toFixed(2) }}×
          </p>
          <p v-for="note in post.analysis.limitations" :key="note">{{ note }}</p>
          <a :href="post.analysis.sources[0].url" target="_blank" rel="noreferrer">CoinGecko ↗</a>
        </Disclosure>
      </template>
      <template v-else-if="post.kind === 'dataPurchase'">
        <p>CoinGecko x402 · {{ post.microUSDC / 1000000 }} USDC · Finalized</p>
        <template v-if="post.evidence">
          <p>On-chain price {{ usd(post.evidence.price) }} · Reserves {{ usd(post.evidence.reserves) }}</p>
          <small v-if="post.evidence.turnover != null"
            >24h volume / reserves · {{ post.evidence.turnover.toFixed(2) }}×</small
          >
        </template>
        <p v-else>Data unavailable. Keep this receipt for support.</p>
      </template>
      <template v-else-if="post.kind === 'investigation'">
        <p>{{ post.symbol }} at {{ usd(post.price) }} · {{ pct(post.change24h) }} over 24h.</p>
        <p v-if="post.rvol != null">
          Volume is {{ post.rvol.toFixed(2) }}× its seven-day average.
          {{ post.rvol >= 2 ? 'Above the 2× surge threshold.' : 'Below the 2× surge threshold.' }}
        </p>
        <p v-if="post.liquidityUsd">Reported reserves {{ usd(post.liquidityUsd) }}.</p>
        <Disclosure title="Private analysis · 7 days" v-if="own && post.analysis">
          <p v-if="post.analysis.findings.largestMove">
            Largest interval move {{ pct(post.analysis.findings.largestMove.changePct) }}
          </p>
          <p v-if="post.analysis.findings.downside">
            Largest peak-to-trough loss {{ pct(post.analysis.findings.downside.maxDrawdownPct) }}
          </p>
          <p v-if="post.analysis.findings.liquidity">
            Volume / reserves {{ post.analysis.findings.liquidity.turnoverToReserve.toFixed(2) }}×
          </p>
          <small v-for="note in post.analysis.limitations" :key="note">{{ note }} </small>
        </Disclosure>
        <small v-if="post.rvol == null && !post.liquidityUsd"
          >Volume baseline and reserves unavailable.</small
        >
      </template>
      <p v-else>{{ post.quantity.toPrecision(7) }} {{ post.symbol }} · {{ usd(post.price) }} per token</p>
      <template v-if="post.kind === 'swap' && post.slot">
        <p>
          {{ post.input }} {{ post.side === 'buy' ? 'USDC' : post.symbol }} → {{ post.output }}
          {{ post.side === 'buy' ? post.symbol : 'USDC' }}
        </p>
        <small
          >Finalized · slot {{ post.slot }} · network {{ post.feeLamports / 1e9 }} SOL · rent
          {{ post.rentLamports / 1e9 }} SOL</small
        >
        <small>The signature links to a public wallet.</small>
      </template>
      <small v-else-if="post.kind === 'swap'"
        >Net wallet change in USDC. SOL totals may include rent. The signature links to a public
        wallet.</small
      >
      <small v-if="post.kind === 'paper'">Simulated at market reference · excludes fees and slippage</small>
      <a
        v-if="post.signature"
        :href="
          'https://explorer.solana.com/tx/' +
          post.signature +
          (post.network?.startsWith('solana:EtWTR') ? '?cluster=devnet' : '')
        "
        target="_blank"
        rel="noreferrer"
        >View on Solana ↗</a
      >
      <a
        v-if="post.source === 'CoinGecko'"
        :href="'https://www.coingecko.com/en/coins/' + encodeURIComponent(post.coin)"
        target="_blank"
        rel="noreferrer"
        >CoinGecko · {{ time(post.observedAt) }} ↗</a
      >
      <template v-if="post.kind === 'handoff'">
        <small
          >Pending · Jupiter v6 only. Paste a finalized signature for the verified wallet and pair.</small
        >
        <a :href="post.link" target="_blank" rel="noreferrer">Open pair ↗</a>
        <input v-model="signature" placeholder="Transaction signature" aria-label="Transaction signature" />
        <button :disabled="pending || !signature" @click="verify">Check on Solana</button>
      </template>
      <div class="si-line wrap">
        <button v-if="own && post.attention" @click="task(() => submit('dismiss', { id: post.id }))">
          Dismiss
        </button>
        <button
          v-if="own && me.visible && ['investigation', 'paper', 'swap'].includes(post.kind)"
          @click="publish"
        >
          {{ post.shared ? 'Withhold' : 'Publish' }}
        </button>
        <button v-if="!own || post.shared" @click="shareLink(path)">Copy link</button>
        <button
          v-if="me && prefs.assist && post.kind !== 'handoff'"
          @click="trade(post.coin, !own && post.side ? post : null)"
        >
          {{ !own && post.side ? 'Review copy' : 'Trade' }}
        </button>
      </div>
    </template>
  </article>
</template>

<script setup>
import ChoiceMenu from "../design/ChoiceMenu.vue";
import Disclosure from "../design/Disclosure.vue";
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { ArrowUpRight, CircleDollarSign, Plus, Search, Users, Orbit, ArrowLeft } from 'lucide-vue-next';
import {
  me,
  prefs,
  pane,
  submit,
  open,
  refreshSpace,
  info,
  pending,
  task,
  time,
  profileLink,
  visitor,
} from '../presence.js';
import { assets } from '../state.js';
import { signWalletTransaction } from '../wallet-sign.js';
import AgentIdentity from './AgentIdentity.vue';

const props = defineProps({ focus: String });
const hours = ref(24);
const params=new URLSearchParams(location.search);
const page = ref(params.get('studio')==='1'?'Studio':'Browse'),
  query = ref(props.focus ?? ''),
  directory = ref(null),
  offset = ref(0),
  listing = ref(null),
  order = ref(null),
  now = ref(Date.now()),
  coin = ref('solana'),
  rule = ref('drawdown'),
  threshold = ref(10),
  amount = ref(0),
  consent = ref(false),
  loading = ref(false),
  failure = ref('');
const choices = {
  drawdown: {
    title: 'Drawdown watch',
    unit: '%',
    initial: 10,
    description: 'Largest loss from a previous peak in seven days',
  },
  turnover: {
    title: 'Liquidity turnover',
    unit: '×',
    initial: 2,
    description: '24h volume divided by reported reserves',
  },
  volume: {
    title: 'Volume surge',
    unit: '×',
    initial: 2,
    description: '24h volume divided by the seven-day mean',
  },
};
const dashboard = computed(() => directory.value?.dashboard);
const asset = computed(() => assets.value.find((a) => a.id === coin.value));
const left = computed(() => Math.max(0, Math.ceil((order.value?.expires - now.value) / 1000)));
const price = (n) =>
  Number(n) ? (Number(n) / 1000000).toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' USDC' : 'Free';
const dev = (network) => network?.startsWith('solana:EtWTR');
const explorer = (id, network) =>
  'https://explorer.solana.com/tx/' + id + (dev(network) ? '?cluster=devnet' : '');
watch(rule, (r) => (threshold.value = choices[r].initial));
watch([rule, coin, threshold, amount, () => me.value?.wallet], () => (consent.value = false));
let seq = 0;
async function load(start = 0) {
  const generation = ++seq;
  failure.value = '';
  loading.value = true;
  try {
    const result = await submit('network', { query: query.value, offset: start });
    if (seq !== generation) return;
    directory.value = result;
    offset.value = start;
  } catch (e) {
    if (seq === generation) failure.value = e.message;
  } finally {
    if (seq === generation) loading.value = false;
  }
}
const timer = setInterval(() => (now.value = Date.now()), 1000);
onUnmounted(() => {
  clearInterval(timer);
  seq++;
});
onMounted(async()=>{
  await load();
  const id=params.get('service');
  if(id && directory.value) {
    try { listing.value=(await submit('network',{id})).listings[0]; }
    catch(e){failure.value=e.message;}
  }
});
function indexing(){
  task(async()=>{
    await submit('indexProfile',{value:!dashboard.value.indexed});
    await load();
  });
}
function reset(tab) {
  order.value = null;
  listing.value = null;
  page.value = tab;
  consent.value = false;
}
function publish() {
  task(async () => {
    if (!consent.value) return;
    await submit('publishService', {
      coin: coin.value,
      rule: rule.value,
      amount: amount.value,
      threshold: threshold.value,
      recipient: amount.value ? me.value.wallet : null,
      network: directory.value?.network ?? null,
    });
    reset('Studio');
    query.value = '';
    await load();
    info.value = 'Strategy published in Network';
  });
}
function withdraw(id) {
  task(async () => {
    await submit('withdrawService', { id });
    if (visitor.value?.handle === me.value.handle)
      visitor.value.listings = visitor.value.listings.filter((x) => x.id !== id);
    await load();
    info.value = 'Service withdrawn. Existing deliveries remain accessible.';
  });
}
function changeWatch(id, revoke = false) {
  task(async () => {
    await submit(revoke ? 'revokeWatch' : 'watchService', { id, hours: hours.value });
    reset('Studio');
    await load();
    info.value = revoke
      ? 'Watch revoked'
      : prefs.value.name + ' will check this rule for ' + hours.value + ' hours.';
  });
}
async function finish(result) {
  if (pane.value !== 'network') return;
  if (result.state === 'settlement_pending') {
    reset('Studio');
    await load();
    info.value = 'Payment pending. Check finality in your studio.';
    return;
  }
  open('profile');
  info.value = 'Strategy result saved privately';
}
function prepare() {
  task(async () => {
    const result = await submit('prepareService', { id: listing.value.id });
    if (result.state === 'free') {
      await refreshSpace();
      return finish(result);
    }
    if (
      result.amount !== listing.value.amount ||
      result.address !== me.value.wallet ||
      result.network !== directory.value.network
    )
      throw Error('Service terms changed. Refresh Network.');
    order.value = result;
  });
}
function purchase() {
  task(async () => {
    const r = order.value;
    if (!r || !left.value || r.address !== me.value.wallet || !prefs.value.investigate)
      throw Error('Check the offer and wallet.');
    const signed = await signWalletTransaction(r.address, r.transaction, r.chain);
    if (pane.value !== 'network' || order.value?.id !== r.id) return;
    order.value = null;
    await finish(await submit('purchaseService', { id: r.id, signed }));
  });
}
</script>
<template>
  <div class="network">
    <div class="si-row">
      <h2>Network</h2>
      <button @click="open('following')" :disabled="pending"><Users :size="15" /> Following</button>
    </div>
    <div class="net-tabs" v-if="!listing">
      <button
        v-for="tab in ['Browse', 'Studio', 'Publish']"
        :key="tab"
        :disabled="pending"
        :aria-pressed="tab === page"
        @click="
          reset(tab);
          load();
        "
      >
        <Orbit v-if="tab === 'Browse'" :size="15" /><CircleDollarSign
          v-else-if="tab === 'Studio'"
          :size="15"
        /><Plus v-else :size="15" />{{ tab }}
      </button>
    </div>
    <p v-if="failure" role="alert">{{ failure }} <button @click="load()">Retry</button></p>
    <template v-if="listing">
      <button class="back" :disabled="pending" @click="reset('Browse')">
        <ArrowLeft :size="14" /> All strategies
      </button>
      <a :href="'/developers?strategy=' + listing.id" target="_blank" rel="noreferrer"
        >Use this strategy via API ↗</a
      >
      <section class="net-banner">
        <span class="si-kicker">{{ listing.agent }} · @{{ listing.owner }}</span>
        <h3>{{ listing.symbol }} · {{ listing.name }}</h3>
        <p>{{ choices[listing.rule].description }} ≥ {{ listing.threshold }}{{ listing.unit }}</p>
        <strong>{{ price(listing.amount) }}</strong>
      </section>
      <p>
        {{ prefs.name }} will check the rule against current CoinGecko observations. Only you can see the
        result in your journal. This service cannot place a trade.
      </p>
      <p v-if="!prefs.investigate">Enable investigations under Customize to use this service.</p>
      <p v-else-if="!listing.available">Sales are disabled on this server.</p>
      <button v-else-if="Number(listing.amount) && !me.wallet" @click="open('wallet')">
        Verify a wallet
      </button>
      <template v-else-if="order">
        <div class="si-row">
          <b>{{ order.chain === 'solana:devnet' ? 'Devnet · test USDC' : 'Solana mainnet' }}</b
          ><small>{{ left ? left + 's left' : 'Expired' }}</small>
        </div>
        <small>100% to @{{ listing.owner }} · verified address</small><code>{{ order.payTo }}</code>
        <small>From your linked wallet</small><code>{{ order.address }}</code>
        <small
          >Observed {{ time(order.asOf) }} · This wallet signature pays once. Network purchases are separate
          from the CoinGecko data allowance.</small
        >
        <Disclosure title="Report fingerprint · SHA-256">
          <code>{{ order.reportHash }}</code>
        </Disclosure>
        <button v-if="left" class="si-primary" :disabled="pending" @click="purchase">
          Sign &amp; pay {{ price(order.amount) }}
        </button>
        <button v-else :disabled="pending" @click="prepare">Refresh offer</button>
      </template>
      <button v-else class="si-primary" :disabled="pending" @click="prepare">
        {{ Number(listing.amount) ? 'Review payment' : 'Run free strategy' }}
      </button>
      <section
        v-if="!Number(listing.amount) && dashboard?.monitoring && prefs.monitor && prefs.investigate"
        class="si-card"
      >
        <h3>Delegate to {{ prefs.name }}</h3>
        <small
          >Check only this rule. Alert me when it first matches or crosses back above the threshold. No
          payments or trades.</small
        >
        <button v-if="dashboard.watches.some((w) => w.listing === listing.id)" @click="reset('Studio')">
          Manage watch
        </button>
        <template v-else>
          <label
            >Watch duration<ChoiceMenu label="Watch duration" :options="[[1,'1 hour'],[24,'24 hours'],[168,'7 days']]" v-model="hours" /></label
          >
          <button :disabled="pending" @click="changeWatch(listing.id)">Start watch</button>
        </template>
      </section>
    </template>
    <template v-else-if="page === 'Browse'">
      <form class="net-search" @submit.prevent="load()">
        <input
          v-model="query"
          aria-label="Find strategies"
          maxlength="64"
          placeholder="Search by asset, agent or @handle"
        />
        <button :disabled="pending || loading" aria-label="Search Network"><Search :size="18" /></button>
      </form>
      <p v-if="loading" role="status">Loading public strategies…</p>
      <template v-else-if="directory">
        <section v-if="!directory.listings.length" class="net-banner">
          <span class="si-kicker">{{ query ? 'No matches' : 'Creator tools' }}</span>
          <h3>{{ query ? 'Try another search' : 'Give your agent a public strategy.' }}</h3>
          <p v-if="!query">
            Choose a market signal, set a threshold and let other people or agents run the check.
          </p>
          <button
            v-if="query"
            @click="
              query = '';
              load();
            "
          >
            Clear search
          </button>
          <button v-else @click="reset('Publish')">Create a strategy <ArrowUpRight :size="15" /></button>
        </section>
        <article class="si-card net-listing" v-for="item in directory.listings" :key="item.id">
          <div class="si-row">
            <a class="net-agent" :href="profileLink(item.owner)">
              <AgentIdentity :name="item.agent" :presence="{ expression: 'observing', label: 'Creator' }" />
              <span
                >{{ item.agent }}<small>@{{ item.owner }} ↗</small></span
              >
            </a>
            <b>{{ price(item.amount) }}</b>
          </div>
          <h3>{{ item.symbol }} · {{ item.name }}</h3>
          <p>{{ choices[item.rule].description }} ≥ {{ item.threshold }}{{ item.unit }}</p>
          <small v-if="!item.available">Sales disabled · preview only</small>
          <button v-if="me.handle === item.owner" @click="reset('Studio')">Manage in Studio</button>
          <button v-else @click="listing = item">Review strategy <ArrowUpRight :size="15" /></button>
        </article>
        <div class="si-line" v-if="offset || directory.next">
          <button v-if="offset" @click="load(offset - 40)">Previous</button>
          <button v-if="directory.next" @click="load(directory.next)">Next</button>
        </div>
      </template>
    </template>
    <template v-else-if="page === 'Publish'">
      <p v-if="!me.visible">
        Publish your profile to list a strategy. <button @click="open('profile')">Review profile</button>
      </p>
      <p v-else-if="!prefs.investigate">Enable investigations to publish a strategy.</p>
      <form class="net-form" v-else @submit.prevent="publish">
        <label
          >Asset<ChoiceMenu label="Asset" :options="assets.map(a=>[a.id,a.symbol+' · '+a.name])" v-model="coin" /></label
        >
        <label
          >Strategy<ChoiceMenu label="Strategy" :options="Object.entries(choices).map(([k,opt])=>[k,opt.title])" v-model="rule" /></label
        >
        <div class="net-fields">
          <label
            >Threshold ({{ choices[rule].unit }})<input
              type="number"
              v-model.number="threshold"
              required
              step="0.1"
              min="0.1"
              max="100"
          /></label>
          <label
            >Price per run<ChoiceMenu label="Price per run" :options="[0,10000,25000,50000,100000,250000].map(n=>[n,price(n)])" v-model="amount" /></label
          >
        </div>
        <section class="net-banner">
          <span class="si-kicker">{{ prefs.name }} · @{{ me.handle }}</span>
          <h3>{{ asset?.symbol }} · {{ choices[rule].title }}</h3>
          <p>{{ choices[rule].description }} ≥ {{ threshold }}{{ choices[rule].unit }}</p>
          <b>{{ price(amount) }}</b>
        </section>
        <template v-if="amount">
          <p v-if="!me.wallet">Link a verified wallet for paid services.</p>
          <template v-else>
            <small>100% to your verified wallet. Payers will see this address.</small>
            <code>{{ me.wallet }}</code>
            <p v-if="!directory?.network">Preview only. Republish on an enabled server to accept payments.</p>
            <p v-else>
              {{ dev(directory.network) ? 'Devnet · test payments' : 'Solana mainnet · real payments' }}
            </p>
          </template>
        </template>
        <label class="net-consent"
          ><input type="checkbox" v-model="consent" required />Publish this rule, asset, agent and price on my
          profile and in the public API.</label
        >
        <button class="si-primary" :disabled="pending || !consent || !asset || (!!amount && !me.wallet)">
          Publish strategy
        </button>
      </form>
    </template>
    <template v-else-if="dashboard">
      <section class="net-banner">
        <span class="si-kicker">Finalized revenue</span>
        <h3 v-if="!dashboard.totals.length">0 USDC</h3>
        <div v-for="row in dashboard.totals" :key="row.network">
          <h3>{{ price(row.amount) }}</h3>
          <small>{{ dev(row.network) ? 'Devnet · test' : 'Mainnet' }} · {{ row.sales }} sales</small>
        </div>
        <small>100% paid directly to your verified wallet. Pending payments are excluded.</small>
      </section>
      <section class="si-card" v-for="r in dashboard.pending" :key="r.id">
        <b>Pending · {{ r.symbol }} · {{ price(r.amount) }}</b>
        <small>Purchase from @{{ r.creator }}. Checking never submits another payment.</small>
        <button
          :disabled="pending"
          @click="task(async () => finish(await submit('recoverService', { id: r.id })))"
        >
          Check finality
        </button>
      </section>
      <h3 v-if="dashboard.watches.length">Delegated watches</h3>
      <div v-for="w in dashboard.watches" :key="w.id" class="si-card">
        <b>{{ w.symbol }} · {{ choices[w.rule].title }} · @{{ w.owner }}</b>
        <small
          >Expires {{ time(w.expires) }} ·
          {{ w.observed ? 'Last observation ' + time(w.observed) : 'No observation yet' }}</small
        >
        <small v-if="!dashboard.monitoring">Server monitoring disabled.</small>
        <button :disabled="pending" @click="changeWatch(w.id, true)">Revoke watch</button>
      </div>
      <p>Allow search engines to index your public profile, current and future public services and shared investigations.</p>
      <button :disabled="pending || !me.visible" @click="indexing">{{dashboard.indexed?'Remove from directory':'Enable public indexing'}}</button>
      <h3>My strategies · {{ dashboard.listings.length }}</h3>
      <button v-if="!dashboard.listings.length" @click="reset('Publish')">Create a strategy</button>
      <div class="si-row wrap" v-for="item in dashboard.listings" :key="item.id">
        <div>
          <strong>{{ item.symbol }} · {{ item.name }}</strong
          ><small>{{ item.threshold }}{{ item.unit }} · {{ price(item.amount) }}</small>
        </div>
        <button :disabled="pending" @click="withdraw(item.id)">Withdraw listing</button>
      </div>
      <h3 v-if="dashboard.history.length">Latest sales</h3>
      <a
        v-for="r in dashboard.history"
        :key="r.signature"
        :href="explorer(r.signature, r.network)"
        rel="noreferrer"
        target="_blank"
      >
        {{ r.symbol }} · {{ price(r.amount) }} · {{ time(r.at) }} ↗
      </a>
    </template>
  </div>
</template>
<style scoped>
.network,
.net-form,
.net-banner {
  display: flex;
  flex-direction: column;
  gap: 15px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.net-tabs,
.net-fields,
.net-search {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.net-tabs button {
  padding-inline: 5px;
}
.net-search {
  grid-template-columns: minmax(0, 1fr) auto;
}
.net-fields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.net-fields label,
.net-fields input,
.net-fields .si-choice {
  min-width: 0;
}
.net-banner {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 21px;
  padding: 23px;
  align-items: flex-start;
  background: radial-gradient(ellipse at right bottom, var(--glow), transparent 74%), #1c1927;
  border: 1px solid color-mix(in srgb, var(--signal) 28%, transparent);
}
.net-banner::before {
  content: '';
  position: absolute;
  right: -120px;
  bottom: -125px;
  z-index: -1;
  width: 330px;
  height: 270px;
  background: repeating-radial-gradient(
    ellipse at center,
    transparent 0 10px,
    color-mix(in srgb, var(--signal) 14%, transparent) 11px,
    transparent 12px 16px
  );
  transform: rotate(-35deg);
  mask-image: linear-gradient(90deg, transparent, black);
}
.net-banner h3 {
  font-size: clamp(21px, 4vw, 29px);
  letter-spacing: -0.045em;
  line-height: 1.12;
  margin: 0;
  max-width: 19ch;
}
.net-banner p {
  max-width: 34ch;
}
.net-consent,
.net-agent {
  display: flex;
  align-items: center;
  gap: 10px;
}
.net-form label.net-consent {
  flex-direction: row;
  font-size: 13px;
  line-height: 1.5;
}
.net-consent input {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
}
.net-agent {
  font-weight: 650;
  min-width: 0;
}
.net-listing b {
  flex-shrink: 0;
  color: var(--signal);
}
.network small {
  display: block;
}
.net-listing h3 {
  font-size: 19px;
  letter-spacing: -0.025em;
}
.back {
  align-self: flex-start;
}
@media (max-width: 500px) {
  .net-tabs svg {
    display: none;
  }
  .net-fields {
    grid-template-columns: 1fr;
  }
  .net-banner {
    padding: 16px;
  }
}
</style>

<script setup>
import WorkspaceModal from '../design/WorkspaceModal.vue';
import ChoiceMenu from '../design/ChoiceMenu.vue';
import { confirmAction } from '../design/confirm.js';
import { computed, ref, watch } from 'vue';
import {
  Settings2,
  Activity,
  Wallet as WalletIcon,
  User,
  ArrowLeftRight,
  X,
  Users,
  ExternalLink,
  ScanLine,
  Search,
  LockKeyhole,
  Globe2,
  Copy,
} from 'lucide-vue-next';
import {
  me,
  prefs,
  pane,
  open,
  error,
  pending,
  task,
  submit,
  info,
  trade,
  refreshSpace,
  visitor,
  profileLink,
  attention,
  fresh,
  target,
  shareLink,
  research,
  route,
  usd,
  pct,
} from '../presence.js';
import MarketFlow from './MarketFlow.vue';
import Brand from '../design/Brand.vue';
import { appURL } from '../routes.js';
import { assets } from '../state.js';
import { palette, modules } from '../preferences.js';
import Wallet from './Wallet.vue';
import Watchlist from './Watchlist.vue';
import AlertsPanel from './AlertsPanel.vue';
import DossierPanel from './DossierPanel.vue';
import { state } from '../state.js';
import Trade from './Trade.vue';
import Record from './Record.vue';
import { useDialog } from '../design/dialog.js';
import Discover from './Discover.vue';
import Network from './Network.vue';
import ResearchDesk from './ResearchDesk.vue';
import Setup from './Setup.vue';
import AgentIdentity from './AgentIdentity.vue';
const props = defineProps({ symbol: String, events: Array, replay: Boolean });
const emit = defineEmits(['revisit']);
const rewind = computed(() =>
  fresh.value
    .filter((r) => r.coin && Date.now() - r.at <= 7 * 86400000 && assets.value.some((a) => a.id === r.coin))
    .at(-1),
);
function revisit() {
  const item = rewind.value;
  open();
  emit('revisit', item);
}
const publicFocus = ref(''),
  overlay = ref(false);
const publicLines = computed(() => {
  const coins = new Set([...publicCoins.value, ...visitor.value.posts.map((r) => r.coin)]);
  return assets.value.filter((a) => coins.has(a.id));
});
const publicEntries = computed(() =>
  overlay.value && me.value ? [...visitor.value.posts, ...me.value.items] : visitor.value.posts,
);
const handle = ref('');
function logout() {
  task(async () => {
    const key = 'si:chat:v4:' + me.value.handle;
    await submit('logout');
    try {
      sessionStorage.removeItem(key);
    } finally {
      location.href = appURL;
    }
  });
}
function visit() {
  location.href = profileLink(handle.value.replace(/^@/, '').toLowerCase());
}
function locationPath() {
  return location.pathname;
}

const posts = computed(() => me.value?.items.filter((r) => r.kind !== 'follow') ?? []);
const recap = computed(() => {
  const changes = fresh.value
    .filter((r) => r.kind === 'move')
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const follows = fresh.value.filter((r) => r.kind === 'follow').length;
  const line = changes.length
    ? changes[0].symbol + ' made the largest recorded move (' + pct(changes[0].delta) + '). '
    : '';
  return (
    line +
    (follows
      ? follows + ' new shared ' + (follows === 1 ? 'post' : 'posts') + ' from people you follow.'
      : '')
  );
});
const hasUpdates = computed(() => new Set([...fresh.value, ...attention.value].map((r) => r.id)).size);
const coin = computed(() => assets.value.find((a) => a.symbol === props.symbol));
const publicCoins = computed(() =>
  visitor.value.layout.assets.length ? visitor.value.layout.assets : assets.value.map((a) => a.id),
);
const publicAssets = computed(() =>
  publicCoins.value.map((id) => assets.value.find((a) => a.id === id) ?? { id, symbol: id }),
);
const publish = () =>
  task(async () => {
    if (
      !(await confirmAction(
        me.value.visible ? 'Withhold profile?' : 'Publish profile?',
        me.value.visible
          ? 'Withhold the profile and all its posts?'
          : 'Publish your handle, bio, agent style, watchlist and canvas? Records remain private until individually published.',
        me.value.visible ? 'Withhold profile' : 'Publish profile',
      ))
    )
      return;
    await submit('visible', { value: !me.value.visible });
  });
function follow(who, value) {
  task(async () => {
    await submit('follow', { target: who, value });
    if (visitor.value?.handle === who) visitor.value.following = value;
  });
}
function clone() {
  task(async () => {
    if (
      !(await confirmAction(
        'Clone workspace?',
        'Replace your watchlist, theme and widget layout with this public layout?',
        'Clone workspace',
      ))
    )
      return;
    await submit('clone', { target, revision: me.value.revision });
    location.href = appURL;
  });
}

useDialog();
watch(pane, async (name) => {
  if (['profile', 'activity', 'following'].includes(name)) {
    try {
      await refreshSpace();
    } catch (e) {
      error.value = e.message;
    }
  }
});
</script>
<template>
  <div
    v-if="target"
    :inert="!!pane"
    class="si-visit si-ui"
    :style="{ '--signal': palette[visitor?.layout.color] }"
  >
    <div class="si-public">
      <div class="si-row">
        <Brand /><a :href="appURL">{{ me ? 'My Market Flow' : 'Create workspace' }} ↗</a>
      </div>
      <template v-if="visitor">
        <section class="si-public-id">
          <AgentIdentity
            :presence="{ expression: 'observing', gazeX: 0, gazeY: 0, label: 'Profile' }"
            :name="visitor.name"
            :color="visitor.layout.color"
            :size="480"
          />
          <div>
            <span class="si-kicker">{{ visitor.name }} · {{ visitor.voice }}</span>
            <h1>@{{ visitor.handle }}</h1>
            <p>{{ visitor.bio }}</p>
          </div>
        </section>
        <div class="si-line wrap">
          <template v-if="me && me.handle !== target">
            <button class="si-primary" @click="follow(target, !visitor.following)">
              {{ visitor.following ? 'Unfollow' : 'Follow' }}
            </button>
            <button @click="clone"><Copy :size="15" /> Clone workspace</button>
          </template>
          <button v-else-if="!me" @click="open('setup')" class="si-primary">
            Sign in to follow or clone
          </button>
          <button @click="shareLink(locationPath())">Copy link</button>
          <a v-if="route[2]" :href="profileLink(target)">All posts ↗</a>
        </div>
        <p v-if="!pane && info">{{ info }}</p>
        <section v-if="visitor.listings?.length">
          <h3>Agent strategies</h3>
          <div class="si-row wrap" v-for="item in visitor.listings" :key="item.id">
            <strong>{{ item.symbol }} · {{ item.name }} ≥ {{ item.threshold }}{{ item.unit }}</strong>
            <small
              >{{ Number(item.amount) ? Number(item.amount) / 1e6 + ' USDC' : 'Free'
              }}{{ item.available ? '' : ' · preview only' }}</small
            >
          </div>
          <button @click="open(me ? 'network' : 'setup')">
            {{ me ? 'View in Network' : 'Sign in to run a strategy' }}
          </button>
        </section>
        <section class="shared-flow" v-if="publicLines.length">
          <div class="si-row">
            <h3>Market Flow</h3>
            <ChoiceMenu
              label="Profile asset"
              :options="[['', 'All assets'], ...publicLines.map((a) => [a.symbol, a.symbol])]"
              v-model="publicFocus"
            />
            <label v-if="me && me.handle !== target"
              ><input type="checkbox" v-model="overlay" /> Overlay my journal</label
            >
          </div>
          <MarketFlow
            profile
            :assets="publicLines"
            :focused-symbol="publicFocus"
            :records="publicEntries"
            :fetched-at="state.fetchedAt"
            :offline="state.status === 'error'"
            @select="publicFocus = $event.symbol"
          />
        </section>
        <div class="si-columns">
          <section>
            <h3>Shared activity</h3>
            <p v-if="!visitor.posts.length">No shared records yet.</p>
            <Record v-for="r in visitor.posts" :key="r.id" :item="r" />
          </section>
          <section>
            <h3>Public watchlist</h3>
            <div class="si-row si-asset" v-for="a in publicAssets" :key="a.id">
              <strong>{{ a.symbol }}</strong
              ><span>{{ usd(a.price) }}</span
              ><small>{{ pct(a.change24h) }}</small>
            </div>
            <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer"
              >Data provided by CoinGecko ↗</a
            >
            <h3>Canvas</h3>
            <p>Market Flow · {{ visitor.layout.widgets.map((w) => modules[w]).join(' · ') }}</p>
          </section>
        </div>
      </template>
      <h2 v-else>Profile or post unavailable</h2>
      <p v-if="!pane && error" role="alert">{{ error }}</p>
    </div>
  </div>
  <nav v-else-if="me" :inert="!!pane" class="si-nav si-ui" aria-label="Workspace">
    <Brand />
    <button @click="open('discover')" data-hint="Discover" aria-label="Discover" aria-keyshortcuts="/">
      <Search /><span>Discover</span>
    </button>
    <button @click="open('profile')" :aria-label="'@' + me.handle + ' · Profile and journal'" data-hint="Profile and journal">
      <User /> <span>@{{ me.handle }}</span>
    </button>
    <button @click="open('activity')" :aria-label="hasUpdates ? 'Activity' + hasUpdates : 'Activity'" data-hint="Activity">
      <Activity /> <span>Activity</span><b v-if="hasUpdates">{{ hasUpdates }}</b>
    </button>
    <button @click="open('network')" aria-label="Network" data-hint="Network">
      <Users /><span>Network</span>
    </button>
    <button
      v-if="prefs.widgets.some((w) => ['watch', 'alerts', 'dossier'].includes(w))"
      class="si-panels"
      @click="open('panels')"
      aria-label="Market panels"
      data-hint="Market panels"
    >
      <ScanLine />
    </button>
    <button @click="open('setup')" aria-label="Customize" data-hint="Customize">
      <Settings2 /><span>Customize</span>
    </button>
    <button @click="open('wallet')" :aria-label="me.wallet ? me.wallet.slice(0,4) + '…' + me.wallet.slice(-4) + ' Wallet' : 'Wallet'" data-hint="Wallet">
      <WalletIcon />
      <span>{{ me.wallet ? me.wallet.slice(0, 4) + '…' + me.wallet.slice(-4) : 'Wallet' }}</span>
    </button>
    <button @click="trade(coin?.id)" class="si-primary" :aria-label="replay ? 'Trade live' : 'Trade'" data-hint="Trade">
      <ArrowLeftRight />{{ replay ? 'Trade live' : 'Trade' }}
    </button>
  </nav>
  <Setup v-if="pane === 'setup'" />
  <WorkspaceModal :panel="(pane === 'wallet' || (me && pane !== 'setup')) ? pane : ''" @close="open()">
    <template #identity>
      <span class="si-kicker si-line"
        ><AgentIdentity
          :name="prefs.name"
          :color="prefs.color"
          :presence="{ expression: 'observing', label: 'Personal agent' }"
        /><strong>{{ prefs.name }}</strong
        ><span v-if="me">@{{ me.handle }}</span></span
      >
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="info" class="si-info">{{ info }}</p>
    <section v-if="pane === 'panels'" class="si-market-panels">
      <Watchlist v-if="prefs.widgets.includes('watch')" />
      <AlertsPanel v-if="prefs.widgets.includes('alerts')" :events="events" />
      <DossierPanel
        v-if="prefs.widgets.includes('dossier')"
        :symbol="symbol"
        :asset="coin"
        :finding="state.finding"
        :events="events"
      />
    </section>
    <Discover v-if="pane === 'discover'" />
    <Network v-if="pane === 'network'" :focus="visitor?.handle" />
    <ResearchDesk v-if="pane === 'research' && coin" :asset="coin" :key="coin.id" />
    <Trade v-if="pane === 'trade'" />
    <Wallet v-if="pane === 'wallet'" />
    <template v-if="pane === 'profile'">
      <div class="si-row wrap">
        <h2>@{{ me.handle }}</h2>
        <small class="si-line"
          ><Globe2 v-if="me.visible" :size="14" /><LockKeyhole v-else :size="14" />{{
            me.visible ? 'Public' : 'Private'
          }}</small
        >
      </div>
      <p>{{ prefs.bio || 'Edit your bio and preferences in Customize.' }}</p>
      <div class="si-line wrap">
        <button class="si-primary" @click="publish">
          {{ me.visible ? 'Withhold profile' : 'Publish profile' }}
        </button>
        <button v-if="me.visible" @click="shareLink(profileLink(me.handle))">Copy profile link</button>
        <a v-if="me.visible" :href="profileLink(me.handle)">View <ExternalLink :size="13" /></a>
        <button @click="logout">Sign out</button>
      </div>
      <small>{{
        me.visible
          ? 'Your layout, watchlist and bio are public. Publish individual records below.'
          : 'Private profile. Only you can access the journal.'
      }}</small>
      <h3>My journal</h3>
      <div v-for="order in me.swaps" :key="order.id" class="si-card">
        <strong>{{ order.symbol }} · Jupiter</strong>
        <p v-if="order.state === 'failed'">Failed on Solana. Network fees may apply.</p>
        <template v-else>
          <p v-if="order.state === 'unresolved'">
            Blockhash expired. No record found in RPC history. Verify the signature and balances before
            trading again.
          </p>
          <p v-else>Awaiting confirmation. Check this signature before placing another order.</p>
          <button :disabled="pending" @click="task(() => submit('checkSwap', { id: order.id }))">
            Check finality
          </button>
        </template>
        <a :href="'https://explorer.solana.com/tx/' + order.signature" rel="noreferrer" target="_blank"
          >View on Solana ↗</a
        >
      </div>
      <div v-for="order in me.dataPurchases?.orders" :key="order.id" class="si-card">
        <strong>{{ order.symbol }} · {{ order.amount / 1000000 }} USDC</strong>
        <p v-if="order.state === 'paid_missing_data'">
          Payment confirmed. No valid data returned. Keep the receipt for support.
        </p>
        <template v-else>
          <p>Waiting for finality. Checking never submits another payment.</p>
          <button :disabled="pending" @click="task(() => submit('recoverData', { id: order.id }))">
            Check payment
          </button>
        </template>
      </div>
      <button v-if="prefs.investigate && coin" @click="research(coin.id)" :disabled="pending">
        Investigate {{ coin.symbol }} & save evidence
      </button>
      <p v-if="!posts.length">Saved research and trade receipts will appear here.</p>
      <Record v-for="r in posts" :key="r.id" :item="r" own />
    </template>
    <template v-if="pane === 'activity'">
      <h2>Welcome back.</h2>
      <div class="si-stats">
        <div>
          <strong>{{ attention.length }}</strong
          >Needs attention
        </div>
        <div>
          <strong>{{ fresh.length }}</strong
          >New records
        </div>
      </div>
      <button v-if="rewind" @click="revisit">Replay from {{ rewind.symbol }} activity</button>
      <p v-if="recap">{{ prefs.name }} · {{ recap }}</p>
      <p v-if="!prefs.monitor">Price monitoring paused.</p>
      <p v-else-if="me.monitoring.count">
        Tracking moves of ±{{ prefs.threshold }}% from the last recorded baseline.
        {{ me.monitoring.count }} assets have a reference price.
      </p>
      <p v-else>Waiting for the first market observation.</p>
      <h3>Needs attention · {{ attention.length }}</h3>
      <Record v-for="r in attention" :key="r.id" :item="r" own />
      <div class="si-row">
        <h3>Since your last review · {{ fresh.length }}</h3>
        <button v-if="fresh.length" @click="task(() => submit('seen', { seq: fresh[0].seq }))">
          Mark seen
        </button>
      </div>
      <small v-if="!fresh.length">No new records.</small>
      <Record v-for="r in fresh.filter((r) => !r.attention)" :key="r.id" :item="r" own />
    </template>
    <template v-if="pane === 'following'">
      <h2>Following</h2>
      <button @click="open('network')">Explore Network</button>
      <p>Open a public profile to see shared research, follow its owner or clone their layout.</p>
      <form class="si-line" @submit.prevent="visit">
        <input
          v-model="handle"
          data-initial-focus
          placeholder="@handle"
          aria-label="Find profile"
          required
          pattern="@?[a-zA-Z][a-zA-Z0-9_]{2,23}"
        /><button>Visit</button>
      </form>
      <div v-for="t in me.following" class="si-row" :key="t">
        <a :href="profileLink(t)">@{{ t }}</a
        ><button @click="follow(t, false)">Unfollow</button>
      </div>
      <p v-if="!me.feed.length">Follow public profiles to see their shared investigations and trades here.</p>
      <section v-for="r in me.feed" :key="r.id">
        <a :href="profileLink(r.owner, r.id)">@{{ r.owner }} ↗</a><Record :item="r" />
      </section>
    </template>
  </WorkspaceModal>
  <p v-if="error && !pane && !target" role="alert" class="si-toast" @click="error = ''">{{ error }}</p>
</template>

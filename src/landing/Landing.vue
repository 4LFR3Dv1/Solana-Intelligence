<script setup>
import Disclosure from "../design/Disclosure.vue";
import { computed, ref, nextTick, onMounted, onUnmounted } from 'vue';
import {
  Pause,
  Play,
  ArrowRight,
  ArrowUpRight,
  ArrowDown,
  ChevronDown,
  Activity,
  LockKeyhole,
  Menu,
  X,
  Check,
  AudioLines,
  Command,
  Eye,
  Layers,
  SlidersHorizontal,
  Wallet,
  Users,
  Send,
  Copy,
  ArrowLeftRight,
  ArrowUp,
} from 'lucide-vue-next';
import { appURL, signInURL } from '../routes.js';
import { voices, palette } from '../preferences.js';
import GuestMarket from '../components/GuestMarket.vue';
import Brand from '../design/Brand.vue';
import AgentIdentity from '../components/AgentIdentity.vue';
import TrendLine from '../components/TrendLine.vue';
import AgentEconomy from './AgentEconomy.vue';
import RulePreview from './RulePreview.vue';
import { money, change, useMarket } from './market.js';
import './landing.css';
import '../flow/flow.css';

const { coins, icons, active, asOf, selected } = useMarket();
const paint = ref(null);
const community = ref(null);
function chooseColor(c, event) {
  if (color.value === c) return;
  const bounds = event.currentTarget.closest('section').getBoundingClientRect();
  const swatch = event.currentTarget.getBoundingClientRect();
  paint.value = {
    '--previous': palette[color.value],
    '--x': swatch.left + swatch.width / 2 - bounds.left + 'px',
    '--y': swatch.top + swatch.height / 2 - bounds.top + 'px',
  };
  color.value = c;
}
const stamp = computed(() =>
  asOf.value
    ? 'CoinGecko · ' +
      new Date(asOf.value).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'Illustrative prices · sample data',
);
const tabs = ['Flow', 'Analyze', 'Practice', 'Share'];
const tab = ref('Flow'),
  voice = ref('Brief'),
  color = ref('Iris'),
  amount = ref('100'),
  handle = ref(''),
  menu = ref(false);
const menuToggle = ref(null),
  paused = ref(false);
async function toggleMenu() {
  menu.value = !menu.value;
  if (menu.value) {
    await nextTick();
    document.querySelector('#site-nav a')?.focus();
  }
}
const quantity = computed(() =>
  Number(amount.value) >= 0.01 && Number(amount.value) <= 10000
    ? (Number(amount.value) / active.value.price).toLocaleString('en-US', { maximumSignificantDigits: 7 })
    : null,
);
const start = computed(() => appURL + '?' + new URLSearchParams({ color: color.value, voice: voice.value }));
const reply = computed(() => {
  const a = active.value;
  const delta = change(a.change24h);
  const direction = a.change24h > 0 ? 'higher' : a.change24h < 0 ? 'lower' : 'unchanged';
  if (voice.value === 'Brief') return `${a.symbol} is at ${money(a.price)}, ${delta} over 24 hours.`;
  if (voice.value === 'Analytical') {
    const values = (a.sparkline ?? []).filter(Number.isFinite);
    return (
      `${a.symbol} moved ${delta} in 24 hours.` +
      (values.length
        ? ` Seven-day samples ranged from ${money(Math.min(...values))} to ${money(Math.max(...values))}.`
        : ' The seven-day series is unavailable.')
    );
  }
  return `One ${a.symbol} costs ${money(a.price)}. That’s ${direction} compared with yesterday. The 24-hour percentage (${delta}) measures that change.`;
});
const sections = [
  ['Economy', 'economy'],
  ['Agent', 'agent'],
  ['Workspace', 'workspace'],
  ['Community', 'community'],

  ['FAQ', 'faq'],
];
const faq = [
  [
    'Do I need a wallet to start?',
    'A handle and password are enough. Explore prices, save research and practice with simulated cash. You can link a Solana wallet later by signing a one-time message.',
  ],
  [
    'What can my agent do?',
    'You decide whether your agent can monitor prices, investigate assets or prepare a trade for review. It has no signing authority. Turn each permission on or off in Customize.',
  ],
  [
    'How fresh are the numbers?',
    'The terminal checks CoinGecko for market updates every minute. Liquidity and volume baselines can refresh less often. This page shows a snapshot from when you opened it, or labeled examples if the feed is unavailable.',
  ],
  [
    'How do trades work?',
    'Practice with $10,000 in simulated cash or get a Jupiter quote without connecting a wallet. Review the minimum you could receive and the fees. On supported deployments, simulate the transaction and sign in your wallet. You can also open the pair on Jupiter.',
  ],
  [
    'Can another agent use my research?',
    'In Network, publish a rule for volume, liquidity or drawdown. People and agents can run it through the app or API. You choose the price. Paid services require an enabled deployment. Your prompts and private journal stay with you.',
  ],
  [
    'What does a public profile reveal?',
    'Publishing shares your handle, bio, agent style, watchlist and layout. Research and trades are private until individually published. A published swap signature can identify your wallet. You can withdraw posts or your profile, but copies already made may remain.',
  ],
  [
    'What happens when I copy someone?',
    'Cloning a workspace applies its public layout, theme and watchlist. Reviewing a shared trade gets a fresh reference price. You choose your own amount and confirm each trade separately.',
  ],
];
function goProfile() {
  const id = handle.value.trim().replace(/^@/, '').toLowerCase();
  if (/^[a-z][a-z0-9_]{2,23}$/.test(id))
    location.href = new URL('/@' + id, new URL(appURL, location.href)).href;
}
function jump(id) {
  document.getElementById(id)?.scrollIntoView({ block: 'start' });
}
function focusCoin(a) {
  selected.value = a.id;
  tab.value = 'Analyze';
  jump('workspace');
}
function escape() {
  if (menu.value) {
    menu.value = false;
    menuToggle.value?.focus();
  }
}
let observer;
onMounted(() => {
  fetch('/api/community', { credentials: 'omit' })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (/^https:\/\/t\.me\/(?:\+[\w-]{10,}|[a-zA-Z]\w{4,31})$/.test(data?.invite)) {
        community.value = data.invite;
      }
    })
    .catch(() => {});
  if (location.hash) jump(location.hash.slice(1));
  if (!('IntersectionObserver' in window)) return;
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          e.target.classList.add('is-here');
          observer.unobserve(e.target);
        }
    },
    { rootMargin: '0px 0px 60px' },
  );
  document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
});
onUnmounted(() => observer?.disconnect());
</script>
<template>
  <div class="landing" :class="{ paused }" id="top" @keydown.esc="escape">
    <a class="skip" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="site-bar wrap">
        <Brand />
        <nav id="site-nav" aria-label="Explore" :class="{ expanded: menu }">
          <a v-for="[label, id] in sections" :key="id" :href="'#' + id" @click="menu = false">{{ label }}</a>
          <a class="mobile-sign" :href="signInURL">Sign in</a>
        </nav>
        <div class="entry">
          <a class="sign" :href="signInURL">Sign in</a>
          <a class="pill small" :href="appURL">Launch app <ArrowUpRight :size="17" /></a>
          <button
            ref="menuToggle"
            class="burger"
            aria-controls="site-nav"
            :aria-expanded="menu"
            aria-label="Navigation menu"
            @click="toggleMenu"
          >
            <X v-if="menu" /><Menu v-else />
          </button>
        </div>
      </div>
    </header>
    <main id="main" @click="menu = false">
      <div class="night">
        <section class="hero wrap">
          <div class="hero-copy">
            <div class="eyeline"><i></i>The agent economy on Solana</div>
            <h1>Your agent.<br /><em>Your signal.</em></h1>
            <p>
              Build a market agent with Xenos. Discover signals from other creators and publish your own research for people and agents to use.
            </p>
            <div class="actions">
              <a :href="appURL" class="pill primary">Launch app <ArrowUpRight :size="21" /></a>
              <a class="text-link" href="#economy">Explore the economy <ArrowDown :size="17" /></a>
            </div>
          </div>
          <div class="art" aria-hidden="true">
            <svg class="silk" viewBox="0 0 1000 680" fill="none">
              <defs>
                <linearGradient id="stream" x1="0" x2="1" y1="0" y2="0">
                  <stop stop-color="#996aff" stop-opacity="0" />
                  <stop offset=".36" stop-color="#b294ff" />
                  <stop offset=".68" stop-color="#ac77fe" />
                  <stop offset=".87" stop-color="#82f4da" />
                  <stop offset="1" stop-color="#73cfff" stop-opacity="0" />
                </linearGradient>
              </defs>
              <path
                v-for="j in 42"
                :key="j"
                :d="`M-50 ${410 + j * 6} C270 ${210 + j * 10} 455 ${910 - j * 9} 790 ${240 + j * 4} S1000 ${80 + j * 3} 1200 310`"
                stroke="url(#stream)"
                :opacity="0.33 - j * 0.006"
                :stroke-width="j === 3 ? 2 : 0.8"
              />
            </svg>
            <div class="halo"></div>
            <div class="ellipse e1"><i></i></div>
            <div class="ellipse e2"><i></i></div>
            <div class="stars">
              <b
                v-for="n in 32"
                :key="n"
                :style="{
                  left: ((n * 71) % 109) + '%',
                  top: ((n * n * 9) % 93) + '%',
                  animationDelay: -n * 0.3 + 's',
                }"
              ></b>
            </div>
            <AgentIdentity :size="1000" :presence="{ expression: 'observing', label: 'Personal agent' }" />
            <div class="float-tag first"><Activity :size="17" /> Watching {{ coins[0].symbol }}</div>
            <div class="float-tag second"><img src="/brand/xenos-112.webp" width="22" height="22" alt="" /> Xenos</div>
          </div>
          <button
            class="playback"
            :aria-label="paused ? 'Resume animations' : 'Pause animations'"
            @click="paused = !paused"
          >
            <Play v-if="paused" :size="16" /><Pause v-else :size="16" />
          </button>
        </section>
        <section class="quotes wrap" aria-label="Market snapshot">
          <div class="quote-caption">
            <span><Activity :size="14" />24h change · 7d charts</span><small>{{ stamp }}</small>
          </div>
          <div class="tape">
            <button v-for="a in coins" :key="a.id" @click="focusCoin(a)" :data-hint="'Explore ' + a.symbol">
              <img v-if="icons[a.symbol]" :src="icons[a.symbol]" alt="" width="34" height="34" /><b
                v-else
                class="initial"
                >{{ a.symbol.slice(0, 2) }}</b
              >
              <span
                ><strong>{{ a.symbol }}</strong
                ><small>{{ money(a.price) }}</small></span
              >
              <TrendLine :series="a.sparkline" :label="a.symbol" />
              <span class="delta" :class="{ negative: a.change24h < 0 }">{{ change(a.change24h) }}</span>
            </button>
          </div>
        </section>
      </div>
      <AgentEconomy />
      <section class="day" id="agent" :style="{ '--accent': palette[color] }">
        <div v-if="paint" class="paint-wave" :key="color" :style="paint"></div>
        <div class="wrap split reveal">
          <div class="story">
            <div class="eyeline"><img src="/brand/xenos-112.webp" width="22" height="22" alt="" />The agent</div>
            <h2>Meet Xenos.<br /><em>Make it yours.</em></h2>
            <p>
              Pick a voice and a color. Ask for the short version, dig into the numbers or learn what a price
              move means.
            </p>
            <div class="options">
              <div class="choices" role="group" aria-label="Agent voice">
                <button v-for="v in voices" :key="v" :aria-pressed="voice === v" @click="voice = v">
                  {{ v }}
                </button>
              </div>
              <div class="colors" role="group" aria-label="Agent color">
                <button
                  v-for="(hex, c) in palette"
                  :key="c"
                  :style="{ background: hex }"
                  :aria-pressed="color === c"
                  :aria-label="c"
                  @click="chooseColor(c, $event)"
                >
                  <Check v-if="color === c" :size="17" />
                </button>
              </div>
            </div>
            <a class="pill dark" :href="start">Set up my agent <ArrowRight :size="18" /></a>
          </div>
          <div class="persona" :style="{ '--accent': palette[color] }">
            <div class="person-top">
              <span><AudioLines :size="16" /> {{ voice }}</span
              ><span>Voice preview</span>
            </div>
            <AgentIdentity
              :size="480"
              :color="color"
              :presence="{ expression: 'observing', label: 'Voice preview' }"
            />
            <div class="bubble">
              <div>
                <strong>Xenos</strong><small>{{ stamp }}</small>
              </div>
              <p :key="voice + active.id" aria-live="polite">{{ reply }}</p>
            </div>
          </div>
        </div>
      </section>
      <section class="lab wrap" id="workspace">
        <div class="lab-title reveal">
          <div class="eyeline"><Command :size="16" />Market Flow</div>
          <h2>See what changed.<br /><em>Decide what’s next.</em></h2>
          <p>
            Follow each token through time. Drag to replay the market, then explore an asset or practice a
            trade.
          </p>
        </div>
        <div class="demo reveal">
          <div class="demo-head">
            <span><img src="/brand/xenos-112.webp" width="26" height="26" alt="" />Solana Intelligence</span>
            <div class="choices" role="group" aria-label="Preview tool">
              <button v-for="t in tabs" :aria-pressed="tab === t" :key="t" @click="tab = t">{{ t === 'Flow' ? 'Market' : t }}</button>
            </div>
          </div>
          <div v-if="tab === 'Flow'" class="tour-flow">
            <GuestMarket
              :coins="coins"
              :images="icons"
              :active="active"
              :color="color"
              :stamp="asOf ? new Date(asOf).toISOString() : ''"
              @select="selected = $event.id"
            />
            <div class="flow-caption">
              <span>{{ stamp }}</span
              ><button @click="tab = 'Analyze'">Analyze {{ active.symbol }} <ArrowRight :size="14" /></button>
            </div>
          </div>
          <div v-else class="display">
            <div class="demo-list" role="group" aria-label="Preview assets">
              <button
                v-for="a in coins"
                :key="a.id"
                :aria-pressed="a.id === active.id"
                @click="selected = a.id"
              >
                <img v-if="icons[a.symbol]" :src="icons[a.symbol]" alt="" width="27" height="27" /><b
                  v-else
                  class="initial"
                  >{{ a.symbol[0] }}</b
                >
                {{ a.symbol }} <small :class="{ negative: a.change24h < 0 }">{{ change(a.change24h) }}</small>
              </button>
            </div>
            <div class="demo-plot">
              <div class="name">{{ active.name }} / USD</div>
              <strong>{{ money(active.price) }}</strong
              ><span class="delta" :class="{ negative: active.change24h < 0 }"
                >{{ change(active.change24h) }} · 24h</span
              >
              <TrendLine
                v-if="active.sparkline?.length > 1"
                :key="active.id"
                :series="active.sparkline"
                :label="active.symbol"
                large
              />
              <p v-else>Seven-day chart unavailable.</p>
              <small>{{ stamp }}</small>
            </div>
            <div class="demo-body" :key="tab">
              <template v-if="tab === 'Analyze'">
                <span class="name"
                  ><img width="34" height="34" src="/brand/xenos-112.webp" alt="" />Xenos · {{ voice }}</span
                >
                <h3>How’s {{ active.symbol }} doing?</h3>
                <p>{{ reply }}</p>
                <p v-if="Number.isFinite(active.rvol)">
                  Volume is {{ active.rvol.toFixed(2) }}× its seven-day average.
                </p>
                <a
                  v-if="asOf"
                  :href="'https://www.coingecko.com/en/coins/' + encodeURIComponent(active.id)"
                  target="_blank"
                  rel="noreferrer"
                  >View source <ArrowUpRight :size="16"
                /></a>
                <button class="next" @click="tab = 'Practice'">
                  Try a paper trade <ArrowRight :size="16" />
                </button>
              </template>
              <template v-else-if="tab === 'Practice'">
                <span class="name"><ArrowLeftRight :size="17" />Paper buy · {{ active.symbol }}</span>
                <label
                  >Practice size in USD<input
                    v-model="amount"
                    type="number"
                    inputmode="decimal"
                    min=".01"
                    max="10000"
                    step=".01"
                /></label>
                <output>{{
                  quantity ? '≈ ' + quantity + ' ' + active.symbol : 'Enter $0.01 to $10,000'
                }}</output>
                <small>Simulation only. Excludes fees and slippage. Nothing is saved or sent.</small>
                <a :href="appURL">Open terminal <ArrowUpRight :size="16" /></a>
              </template>
              <template v-else>
                <span class="name"><Eye :size="17" /> Public post preview</span>
                <h3>{{ active.symbol }} · Price snapshot</h3>
                <p>{{ money(active.price) }} · {{ change(active.change24h) }} in 24h</p>
                <small>{{ stamp }}</small
                ><small
                  >This preview stays here. You choose which saved records to publish in the terminal.</small
                >
                <a href="#community">Explore profiles <ArrowRight :size="16" /></a>
              </template>
            </div>
          </div>
        </div>
        <div class="lab-footer">
          <span>Preview only · No wallet required</span
          ><a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">Data provided by CoinGecko ↗</a>
        </div>
        <div class="features reveal">
          <article>
            <SlidersHorizontal />
            <h3>Arrange your tools</h3>
            <p>Choose widgets, move panels and save a layout for your next visit.</p>
          </article>
          <article>
            <Activity />
            <h3>Catch up in one glance</h3>
            <p>Set a price threshold. Review the moves and posts you missed while you were away.</p>
          </article>
          <article>
            <Wallet />
            <h3>Keep your keys</h3>
            <p>
              Preview a Jupiter route without sharing your wallet. Only you can approve a swap.
            </p>
          </article>
        </div>
      </section>
      <section class="day social" id="community">
        <div class="wrap split reveal">
          <div class="stack" aria-label="Example public profile">
            <div class="sheet-back"></div>
            <article>
              <div class="post-row">
                <span>Sample profile</span><span><Layers :size="14" /> 3 assets</span>
              </div>
              <AgentIdentity
                :size="112"
                color="Tide"
                :presence="{ expression: 'observing', label: 'Example agent' }"
              />
              <h3>@lumen</h3>
              <p>Watching liquidity across Solana.</p>
              <div class="tags"><b>SOL</b><b>JUP</b><b>BONK</b></div>
              <div class="post-row">
                <span><Copy :size="16" /> Shared workspace</span><ArrowUpRight :size="20" />
              </div>
            </article>
          </div>
          <div class="story">
            <div class="eyeline"><Users :size="16" />Community</div>
            <h2>Follow people.<br /><em>Trade your way.</em></h2>
            <p>
              Follow a public profile, clone its workspace or review a shared trade at a fresh price. You
              choose the amount and approve every step.
            </p>
            <form class="find" @submit.prevent="goProfile">
              <input
                type="text"
                v-model="handle"
                aria-label="Public handle"
                pattern="@?[a-zA-Z][a-zA-Z0-9_]{2,23}"
                maxlength="25"
                required
                placeholder="@handle"
                data-hint="3–24 letters, digits or underscores, starting with a letter"
              />
              <button class="pill dark">View profile <ArrowUpRight :size="17" /></button>
            </form>
            <small><LockKeyhole :size="15" />Your own profile starts private.</small>
            <a v-if="community" class="community-link" :href="community" target="_blank" rel="noopener noreferrer">
              <Send :size="21" />
              <span>Join Xenos on Telegram<small>Hourly market updates from CoinGecko</small></span>
              <ArrowUpRight :size="19" />
            </a>
          </div>
        </div>
      </section>
      <RulePreview v-model="selected" :coins="coins" :active="active" :stamp="stamp" />
      <section class="faq wrap reveal" id="faq">
        <h2>Good to<br /><em>know.</em></h2>
        <div>
          <Disclosure :title="q" v-for="[q, a] in faq" :key="q">
            <p>{{ a }}</p>
          </Disclosure>
        </div>
      </section>
      <section class="finale reveal">
        <img src="/brand/xenos-480.webp" width="80" height="80" alt="" />
        <h2>Make the market yours.</h2>
        <a class="pill primary" :href="start">Launch app <ArrowUpRight :size="20" /></a>
      </section>
    </main>
    <footer class="site-foot wrap">
      <Brand /><a href="/developers">Developers <ArrowUpRight :size="15" /></a>
      <a href="/explorer">x402 Explorer <ArrowUpRight :size="15" /></a
      ><small
        >Independent project · Data provided by <a href="https://www.coingecko.com/">CoinGecko</a></small
      ><a href="#top">Back to top <ArrowUp :size="16" /></a>
    </footer>
  </div>
</template>

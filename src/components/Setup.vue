<script setup>
import ChoiceMenu from '../design/ChoiceMenu.vue';
import { computed, ref } from 'vue';
import Brand from '../design/Brand.vue';
import { homeURL } from '../routes.js';
import { ArrowRight, Check, Settings2, Search, X } from 'lucide-vue-next';
import { assets } from '../state.js';
import { defaults, modules, palette, voices } from '../preferences.js';
import { me, prefs, pending, task, submit, save, open, error, target } from '../presence.js';
import AgentIdentity from './AgentIdentity.vue';

const editing = !!me.value;
const draft = ref(editing ? { ...defaults(), ...JSON.parse(JSON.stringify(prefs.value)) } : defaults());
const options = new URLSearchParams(location.search);
if (!editing && !target) {
  if (Object.hasOwn(palette, options.get('color'))) draft.value.color = options.get('color');
  if (voices.includes(options.get('voice'))) draft.value.voice = options.get('voice');
}
const login = ref(!!target || (!editing && options.get('mode') === 'login')),
  handle = ref(me.value?.handle ?? ''),
  password = ref(''),
  step = ref(editing ? 1 : 0),
  search = ref('');
const labels = ['Identity', 'Markets', 'Agent', 'Canvas'];
const headings = ['Make it yours.', 'Choose your market.', 'Meet your analyst.', 'Arrange your space.'];
const active = computed(() => draft.value);
const fallback = [
  ['solana', 'SOL', 'Solana'],
  ['jupiter-exchange-solana', 'JUP', 'Jupiter'],
  ['bonk', 'BONK', 'Bonk'],
  ['jito-governance-token', 'JTO', 'Jito'],
  ['raydium', 'RAY', 'Raydium'],
  ['pyth-network', 'PYTH', 'Pyth Network'],
  ['meteora', 'MET', 'Meteora'],
  ['orca', 'ORCA', 'Orca'],
].map(([id, symbol, name]) => ({ id, symbol, name }));
const choices = computed(() => {
  const list = assets.value.length ? [...assets.value] : [...fallback];
  for (const id of draft.value.assets)
    if (!list.some((a) => a.id === id)) list.push({ id, symbol: id, name: 'Outside current market' });
  return list.filter((a) => (a.symbol + ' ' + a.name).toLowerCase().includes(search.value.toLowerCase()));
});
function toggle(list, id) {
  if (list.includes(id)) list.splice(list.indexOf(id), 1);
  else list.push(id);
}
async function next(event) {
  const quick = event.submitter?.value === 'default';
  if (!quick && !login.value && !editing && step.value < 3) {
    step.value++;
    return;
  }
  await task(async () => {
    if (editing) {
      await save(draft.value);
      open();
      return;
    }
    try {
      await submit(login.value ? 'login' : 'register', {
        handle: handle.value.toLowerCase().trim(),
        password: password.value,
        prefs: quick
          ? {
              ...defaults(),
              assets: [],
              bio: draft.value.bio,
              color: draft.value.color,
              voice: draft.value.voice,
            }
          : draft.value,
      });
      location.replace(location.pathname + (/[?&](service=|studio=1)/.test(location.search) ? location.search : ''));
    } catch (e) {
      step.value = 0;
      throw e;
    }
  });
}
</script>
<template>
  <div
    class="si-start si-ui"
    :class="{ 'guest-setup': !editing && !target }"
    :style="{ '--signal': palette[active.color] }"
    @click.self="!pending && !editing && !target && open()"
  >
    <div class="si-frame" role="dialog" tabindex="-1" aria-modal="true" aria-label="Workspace setup">
      <aside class="si-art">
        <Brand />
        <div class="orbit-stage">
          <i v-for="n in 4" :key="n" :style="{ width: n * 21 + 12 + '%' }"></i>
          <span
            v-for="(id, i) in (active.assets.length ? active.assets : choices.map((a) => a.id)).slice(0, 6)"
            :key="id"
            :style="{
              transform:
                'rotate(' +
                ((i * 360) / Math.min(6, active.assets.length || choices.length) - 72) +
                'deg) translateX(var(--radius)) rotate(' +
                (72 - (i * 360) / Math.min(6, active.assets.length || choices.length)) +
                'deg)',
            }"
          >
            {{ (choices.find((a) => a.id === id)?.symbol ?? id).slice(0, 7).toUpperCase() }}</span
          >
          <AgentIdentity
            :presence="{ expression: 'observing', gazeX: 0, gazeY: 0, label: 'Ready' }"
            :name="active.name"
            :color="active.color"
            :size="480"
          />
        </div>
        <div class="si-art-title">
          <small>MARKET FLOW</small>
          <h2>{{ active.name || 'Xenos' }}</h2>
          <span>{{ active.voice }} · {{ active.assets.length || 'All' }} assets</span>
        </div>
      </aside>
      <form class="si-form" @submit.prevent="next">
        <div class="si-row">
          <span class="si-kicker">{{
            editing
              ? 'Workspace settings'
              : login
                ? 'Your workspace'
                : 'First visit  /  0' + (step + 1) + ' of 04'
          }}</span>
          <button type="button" v-if="editing || target" aria-label="Close" @click="open()">
            <X :size="17" />
          </button>
          <button
            type="button"
            v-if="!editing"
            @click="
              login = !login;
              step = 0;
              error = '';
            "
          >
            {{ login ? 'New account' : 'Sign in' }}
          </button>
        </div>
        <nav v-if="!login" class="si-steps">
          <button
            type="button"
            v-for="(label, i) in labels"
            :class="{ current: i === step }"
            :key="label"
            :disabled="!editing && i > step"
            @click="step = i"
          >
            {{ label }}
          </button>
        </nav>
        <a v-if="!editing && !target" :href="homeURL" class="si-back-home">← Home</a>
        <h1 :key="step + String(login)">{{ login ? 'Welcome back.' : headings[step] }}</h1>
        <template v-if="step === 0">
          <p>
            {{
              login
                ? 'Sign in to restore Market Flow and private activity.'
                : 'Your workspace starts private. You decide what other people see.'
            }}
          </p>
          <label
            >Handle
            <input
              v-model="handle"
              :disabled="editing"
              required
              pattern="[A-Za-z][A-Za-z0-9_]{2,23}"
              maxlength="24"
              :aria-describedby="!editing && !login ? 'handle-format' : undefined"
              placeholder="your_handle"
              autocomplete="username"
          /></label>
          <small id="handle-format" v-if="!editing && !login"
            >3–24 letters, digits or underscores. Start with a letter.</small
          >
          <label v-if="!editing"
            >Password<input
              v-model="password"
              type="password"
              minlength="10"
              maxlength="128"
              required
              :autocomplete="login ? 'current-password' : 'new-password'"
              placeholder="At least 10 characters"
          /></label>
          <label v-if="!login"
            >Bio · optional<input v-model="active.bio" maxlength="120" placeholder="What are you following?"
          /></label>
        </template>
        <template v-if="step === 1">
          <p>
            Your watchlist sets the scope of Market Flow and price alerts. Clear the selection for the full
            market.
          </p>
          <div class="si-line">
            <Search :size="17" /><input
              v-model="search"
              placeholder="Search assets"
              aria-label="Search assets"
              @keydown.enter.prevent
            /><button type="button" @click="active.assets = []">All assets</button>
          </div>
          <p v-if="!choices.length">No matching assets.</p>
          <div class="si-coins">
            <button
              type="button"
              v-for="a in choices"
              :key="a.id"
              :aria-label="a.symbol + ' ' + a.name"
              :data-hint="a.id"
              :aria-pressed="active.assets.includes(a.id)"
              @click="toggle(active.assets, a.id)"
            >
              <span
                >{{ a.symbol }}<small>{{ a.name }}</small></span
              ><Check v-if="active.assets.includes(a.id)" :size="16" />
            </button>
          </div>
        </template>
        <template v-if="step === 2">
          <label>Agent name<input required v-model="active.name" maxlength="18" /></label>
          <div class="si-line">
            <button
              v-for="(hex, name) in palette"
              :key="name"
              type="button"
              :aria-label="name"
              :aria-pressed="active.color === name"
              @click="active.color = name"
            >
              <b class="si-dot" :style="{ background: hex }"></b>
            </button>
          </div>
          <label
            >Voice<ChoiceMenu label="Voice" :options="voices.map((v) => [v, v])" v-model="active.voice"
          /></label>
          <label class="si-check"
            ><input type="checkbox" v-model="active.monitor" /> Watch prices in the background
            <ChoiceMenu
              label="Move threshold"
              :options="[2, 4, 8, 12].map((n) => [n, '±' + n + '%'])"
              v-model="active.threshold"
              :disabled="!active.monitor"
          /></label>
          <label class="si-check"
            ><input type="checkbox" v-model="active.investigate" /> Investigate and answer questions</label
          >
          <label class="si-check"
            ><input type="checkbox" v-model="active.assist" /> Prepare trades for my review</label
          >
          <label class="si-check"
            >Per trade · USD size (USDT at $1)
            <ChoiceMenu
              label="Per-trade limit"
              :options="
                [0, 100, 200, 500, 1000, 2500, 5000, 10000, 50000].map((n) => [
                  n,
                  n ? '$' + n / 100 : 'No cap',
                ])
              "
              :model-value="active.tradeCap ?? 0"
              @update:model-value="active.tradeCap = $event"
            />
          </label>
          <label class="si-check"
            >Data purchases · 24h
            <ChoiceMenu
              label="Data purchase limit"
              :options="
                [0, 5000, 25000, 100000, 500000, 1000000].map((n) => [n, n ? n / 1000000 + ' USDC' : 'Off'])
              "
              v-model="active.researchCap"
              :disabled="!active.investigate"
            />
          </label>
          <small
            >Each payment and swap needs a wallet signature. Limits apply inside this app. Pending payments
            count toward the data limit.</small
          >
        </template>
        <template v-if="step === 3">
          <p>
            Keep the default layout or choose your widgets. Drag floating panels on desktop to save their
            positions.
          </p>
          <label class="si-check" v-for="(title, id) in modules" :key="id"
            ><input type="checkbox" v-model="active.widgets" :value="id" />{{ title }}</label
          >
          <label class="si-check"
            ><input type="checkbox" v-model="active.mirror" /> Swap desktop side panels</label
          >
          <button
            type="button"
            @click="
              active.widgets = Object.keys(modules);
              active.mirror = false;
              active.positions = {};
            "
          >
            <Settings2 :size="14" /> Reset layout
          </button>
        </template>
        <p v-if="error" role="alert">{{ error }}</p>
        <div class="si-actions">
          <button type="button" v-if="step && !editing" @click="step--">Back</button>
          <button class="si-primary" :disabled="pending">
            {{ editing ? 'Save changes' : login ? 'Sign in' : step === 3 ? 'Create workspace' : 'Continue' }}
            <ArrowRight :size="17" />
          </button>
          <button v-if="!step && !editing && !login" value="default" :disabled="pending">
            Use default layout
          </button>
        </div>
        <button
          type="button"
          v-if="!editing && !target"
          class="guest-skip"
          :disabled="pending"
          @click="open()"
        >
          Explore without an account ↗
        </button>
      </form>
    </div>
  </div>
</template>

<template>
  <section
    class="tactical-island"
    :class="{ 'is-expanded': expanded }"
    :data-phase="snapshot.phase"
    data-testid="living-island"
    :aria-label="prefs.name + ' assistant'"
    @keydown.esc.stop="close"
  >
    <div class="island-status">
      <button
        ref="toggleEl"
        class="agent-toggle"
        :aria-expanded="expanded"
        aria-controls="agent-chat"
        @click="expanded ? close() : open()"
      >
        <span class="xenos-socket" data-xenos-anchor="dock" aria-hidden="true"></span>
        <span class="identity"
          ><strong>{{ prefs.name }}</strong
          ><small
            >{{ status }}<template v-if="expanded"> · {{ prefs.voice }}</template></small
          ></span
        >
        <span v-if="!expanded" class="prompt" :data-hint="preview">{{ preview }}</span>
        <ChevronDown v-if="expanded" :size="18" /><ArrowUpRight v-else :size="18" />
      </button>
      <button
        v-if="expanded && messages.length"
        data-hint="Clear chat"
        aria-label="Clear chat"
        :disabled="sending"
        class="clear"
        @click="reset"
      >
        <Trash2 :size="15" />
      </button>
    </div>
    <div v-show="expanded" id="agent-chat" class="island-chat" data-testid="island-chat">
      <div ref="threadEl" class="island-thread" data-testid="island-thread" role="log">
        <div v-if="insight && prefs.investigate" class="flow-context">
          {{ insight }}<small v-if="replay"> · Chat and trade use current data.</small>
        </div>
        <div v-if="!messages.length" class="intro">
          <template v-if="!prefs.investigate">Investigations paused. Enable them in Customize.</template>
          <template v-else-if="activeAsset && Number.isFinite(activeAsset.price)">
            <span
              >{{ symbol }} is trading at
              <strong>{{ formatBlock({ value: activeAsset.price, unit: 'USD' }) }}</strong
              ><template v-if="Number.isFinite(activeAsset.change24h)"
                >,
                <strong :class="activeAsset.change24h < 0 ? 'loss' : 'gain'">{{
                  activeAsset.change24h === 0
                    ? 'unchanged'
                    : (activeAsset.change24h < 0 ? 'down ' : 'up ') +
                      Math.abs(activeAsset.change24h).toFixed(2) +
                      '%'
                }}</strong>
                over 24 hours</template
              >.</span
            >
            <span v-if="comparison">{{ ' ' + comparison }}</span>
            <small>CoinGecko · {{ timeLabel }} · {{ watchlist.length }} assets in Market Flow</small>
          </template>
          <template v-else>Ask about an asset or the overall market.</template>
        </div>
        <div v-for="message in messages" :key="message.id" class="msg" :class="message.role">
          <template v-if="message.role === 'user'">
            <span class="msg-user">{{ message.text }}</span>
          </template>
          <template v-else-if="message.streaming">
            <p class="msg-text msg-streaming">{{ message.text }}</p>
          </template>
          <template v-else-if="message.error">
            <span class="msg-error">{{ message.error }}</span>
          </template>
          <template v-else>
            <div class="reply-by">
              {{ prefs.name }} · {{ message.document.symbol || message.symbol || 'Market' }}
              <span v-if="message.auto"> · Automatic update</span>
              <time v-if="message.document.fetchedAt"> · {{ formatTime(message.document.fetchedAt) }}</time>
            </div>
            <p
              v-if="
                message.document.hypothesis && !message.document.blocks.some((block) => block.type === 'text')
              "
              class="msg-text"
            >
              {{ message.document.hypothesis }}
            </p>
            <template v-for="block in message.document.blocks" :key="block.id">
              <p v-if="block.type === 'text'" class="msg-text">{{ block.content }}</p>
              <button
                v-else-if="block.type === 'metric'"
                type="button"
                class="chip chip-link"
                :data-hint="sourceLabel(block)"
                @click.stop="cite(message, block)"
              >
                {{ block.label }} {{ formatBlock(block) }}
              </button>
              <button
                v-else-if="block.type === 'chart' && block.points?.length"
                type="button"
                class="volume-chart"
                :data-hint="sourceLabel(block)"
                @click="cite(message, block)"
              >
                <span>Volume · USD</span>
                <svg
                  viewBox="0 0 280 64"
                  preserveAspectRatio="none"
                  role="img"
                  :aria-label="message.document.symbol + ' volume history in USD'"
                >
                  <g v-for="(point, index) in volumePoints(block)" :key="index">
                    <rect
                      :x="point.x"
                      :width="point.width"
                      :height="point.height"
                      :y="64 - point.height"
                      rx="2" :data-hint="formatTime(point.t) + ' · ' + formatBlock({ value: point.usd, unit: 'USD' })" />
                  </g>
                </svg>
                <small>{{ formatTime(block.points[0].t) }} – {{ formatTime(block.points.at(-1).t) }}</small>
              </button>
            </template>
            <div v-if="citation?.messageId === message.id" class="msg-citation">
              <div class="citation-head">{{ citationSource(message) }}</div>
            </div>
            <small v-if="message.document" class="msg-delivery">Data provided by <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">CoinGecko ↗</a></small>
            <p v-if="message.delivery" class="msg-delivery">
              {{ deliveryText(message.delivery) }}
              <a
                v-if="message.delivery.botUsername"
                :href="`https://t.me/${message.delivery.botUsername}`"
                target="_blank"
                rel="noreferrer"
                >Connect Telegram</a
              >
            </p>
          </template>
        </div>
        <div v-if="sending" class="msg agent thinking">
          <span>{{ prefs.name }} is reading {{ pending?.symbol ?? 'the market' }}.</span>
          <small v-if="stageText" class="thinking-stage">{{ stageText }}</small>
        </div>
      </div>

      <div v-if="prefs.investigate && !sending" class="questions">
        <button v-for="q in suggestions" :key="q.label" @click="prepare(q.text)">{{ q.label }}</button>
      </div>
      <form class="island-composer" @submit.prevent="submit">
        <textarea
          ref="inputEl"
          v-model="draft"
          class="island-input"
          rows="1"
          :disabled="sending || !prefs.investigate"
          :placeholder="'Ask ' + prefs.name + '…'"
          :aria-label="'Message ' + prefs.name"
          @input="resizeInput"
          @keydown.enter.exact="onEnter"
        ></textarea>
        <button
          type="submit"
          aria-label="Send message"
          :disabled="!draft.trim() || sending || !prefs.investigate"
        >
          <ArrowUp :size="18" />
        </button>
      </form>
    </div>
  </section>
</template>

<script setup>
import { ArrowUp, ArrowUpRight, ChevronDown, Trash2 } from 'lucide-vue-next';
import { prefs, usd } from '../presence.js';
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { messages, sending, pending, send, clearConversation } from '../conversation.js';
import { bumpLayout } from '../rover.js';

const props = defineProps({
  snapshot: { type: Object, required: true },
  activeAsset: Object,
  insight: String,
  replay: Boolean,
  watchlist: { type: Array, required: true },
  fetchedAt: String,
});
const expanded = ref(false);
const draft = ref('');
const threadEl = ref(null);
const inputEl = ref(null);
const toggleEl = ref(null);
const symbol = computed(() => props.activeAsset?.symbol);
const formatTime = (at) =>
  new Date(at).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
const timeLabel = computed(() => (props.fetchedAt ? formatTime(props.fetchedAt) : 'Time unavailable'));
const comparison = computed(() => {
  const change = props.activeAsset?.change24h;
  if (!Number.isFinite(change)) return '';
  const peers = props.watchlist.filter((a) => a.symbol !== symbol.value && Number.isFinite(a.change24h));
  if (!peers.length) return '';
  const beaten = peers.filter((a) => a.change24h < change).length;
  if (peers.length === 1) {
    const diff = change - peers[0].change24h;
    return Math.abs(diff) < 0.01
      ? `Its return matched ${peers[0].symbol} to within 0.01 percentage points.`
      : `It finished ${Math.abs(diff).toFixed(2)} percentage points ${diff > 0 ? 'ahead of' : 'behind'} ${peers[0].symbol}.`;
  }
  if (peers.every((a) => a.change24h > change)) return 'It had the lowest 24h return in your watchlist.';
  if (beaten === peers.length) return 'It had the highest 24h return in your watchlist.';
  if (prefs.value.voice === 'Beginner')
    return `Its price change was better than ${beaten} of the ${peers.length} other assets in your watchlist.`;
  const summary = `It outperformed ${beaten} of ${peers.length} other tracked assets.`;
  if (prefs.value.voice !== 'Analytical') return summary;
  const mean = peers.reduce((sum, a) => sum + a.change24h, 0) / peers.length;
  return `${summary} The others averaged ${mean.toFixed(2)}% over 24 hours.`;
});
function volumePoints(block) {
  const step = 280 / block.points.length;
  const max = Math.max(1, ...block.points.map((pt) => pt.usd));
  return block.points.map((pt, i) => ({
    ...pt,
    x: i * step,
    width: step * 0.8,
    height: (pt.usd / max) * 64,
  }));
}
const status = computed(() => {
  if (!prefs.value.investigate) return 'Paused';
  if (sending.value) return 'Analyzing…';
  if (props.snapshot.status === 'error') return 'Offline';
  if (props.replay) return 'Replay · ' + symbol.value;
  if (props.snapshot.phase === 'investigating') return 'Investigating';
  return symbol.value ? `Focus · ${symbol.value}` : 'Market';
});
const preview = computed(() =>
  !prefs.value.investigate
    ? 'Enable in Customize'
    : draft.value ||
      (sending.value
        ? stageText.value || 'Checking evidence…'
        : messages.value.length
          ? 'Resume conversation'
          : props.insight || `Ask about ${symbol.value || 'the market'}…`),
);
const suggestions = computed(() => [
  ...(symbol.value
    ? [
        {
          label: `Explain ${symbol.value}`,
          text: `What changed for ${symbol.value} over the last 24 hours? Use the available evidence.`,
        },
        { label: 'Check volume', text: `How does ${symbol.value} volume compare to its 7-day average?` },
      ]
    : []),
  { label: 'Market breadth', text: 'How broad is the market move today?' },
]);
const stageText = computed(() => pending.value?.stage ? 'Checking market data…' : '');
const durationLabel = (ms) => {
  if (!Number.isFinite(ms) || ms <= 0) return '--';
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms / 1000)}s`;
};
function scrollEnd() {
  const el = threadEl.value;
  if (el) el.scrollTop = el.scrollHeight;
}
watch(expanded, () => nextTick(bumpLayout));
function open() {
  expanded.value = true;
  nextTick(() => {
    resizeInput();
    scrollEnd();
    if (!matchMedia('(pointer:coarse)').matches) inputEl.value?.focus({ preventScroll: true });
  });
}
function close() {
  expanded.value = false;
  nextTick(() => toggleEl.value?.focus({ preventScroll: true }));
}
function prepare(text) {
  draft.value = text;
  nextTick(() => {
    resizeInput();
    inputEl.value?.focus();
  });
}
function askAbout(text) {
  if (!prefs.value.investigate || sending.value) return;
  open();
  const previous = draft.value.trim();
  prepare(previous && !previous.includes(text) ? previous + '\n' + text : previous || text);
}
defineExpose({ askAbout });
function reset() {
  citation.value = null;
  clearConversation();
  inputEl.value?.focus();
}
function onEnter(e) {
  if (e.isComposing) return;
  e.preventDefault();
  submit();
}
async function submit() {
  const text = draft.value.trim();
  if (!text || sending.value || !prefs.value.investigate) return;
  draft.value = '';
  const result = send(text, symbol.value);
  await nextTick();
  resizeInput();
  scrollEnd();
  await result;
  if (expanded.value && document.activeElement === document.body)
    inputEl.value?.focus({ preventScroll: true });
}
function resizeInput() {
  const element = inputEl.value;
  if (!element) return;
  element.style.height = 'auto';
  element.style.height = `${Math.min(96, Math.max(36, element.scrollHeight))}px`;
}
const sourceLabel = () => 'CoinGecko · Market data';
const citation = ref(null);
function cite(message, block) {
  const same = citation.value?.messageId === message.id && citation.value?.blockId === block.id;
  citation.value = same ? null : { messageId: message.id, blockId: block.id };
  nextTick(() => threadEl.value?.querySelector('.msg-citation')?.scrollIntoView({ block: 'nearest' }));
}
function citationBlock(message) {
  return message.document?.blocks?.find((block) => block.id === citation.value?.blockId) ?? null;
}
function citationSource(message) {
  const block = citationBlock(message);
  return block ? sourceLabel(block) : 'source';
}
function deliveryText(delivery) {
  if (!delivery) return '';
  if (delivery.configured === false) return 'Telegram is not configured.';
  if (delivery.total && delivery.sent)
    return `Published to ${delivery.sent} Telegram ${delivery.sent === 1 ? 'chat' : 'chats'}.`;
  if (delivery.reason === 'no_subscribers') return 'Telegram connected, but no subscribers yet.';
  if (delivery.reason === 'publish_failed') return 'Telegram publication failed.';
  return 'Publication pending.';
}
function formatBlock(block) {
  const value = block.value;
  if (typeof value !== 'number') return String(value ?? '—');
  if (block.unit === 'USD') {
    if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
    if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
    return value >= 1 ? usd(value) : `$${value.toPrecision(4)}`;
  }
  if (block.unit === '%') return `${value.toFixed(2)}%`;
  if (block.unit === 'x') return `${value.toFixed(2)}×`;
  return String(value);
}
watch(messages, () => {
  const el = threadEl.value;
  if (el && el.scrollHeight - el.clientHeight - el.scrollTop < 60) nextTick(scrollEnd);
});
let observer;
onMounted(() => {
  observer = new ResizeObserver(bumpLayout);
  observer.observe(toggleEl.value.closest('.tactical-island'));
});
onUnmounted(() => observer?.disconnect());
</script>

<style scoped>
.tactical-island {
  width: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: linear-gradient(115deg, color-mix(in srgb, var(--signal) 5%, #1d1b28), #191823 62%);
  border: 1px solid color-mix(in srgb, var(--signal) 28%, #213047);
  border-radius: 16px;
  box-shadow: 0 8px 28px #0005;
  font: 14px/1.55 var(--ui);
  overflow: hidden;
}
button {
  display: flex;
  align-items: center;
  background: transparent;
  border: 0;
  letter-spacing: normal;
  border-radius: 8px;
  padding: 6px;
}
button:focus-visible,
textarea:focus-visible {
  outline: 2px solid var(--signal);
  outline-offset: -2px;
}
button:disabled {
  cursor: default;
}
.island-status {
  display: flex;
  align-items: center;
  padding: 5px 12px;
  gap: 8px;
  min-height: 64px;
}
.xenos-socket {
  width: 44px;
  height: 46px;
  flex: none;
  display: grid;
  place-content: center;
  margin-right: -7px;
}
.reply-by {
  color: var(--signal);
  font: 500 11px var(--font-mono);
  margin-bottom: 7px;
}
.reply-by time {
  color: var(--muted);
}
.volume-chart {
  display: grid;
  gap: 6px;
  text-align: left;
  width: 100%;
  color: var(--muted);
  font-size: 12px;
  margin-top: 6px;
  background: var(--surface-2);
}
.volume-chart svg {
  width: 100%;
  height: 64px;
  fill: var(--signal);
}
.volume-chart:hover {
  outline: 1px solid var(--line-hot);
}
.agent-toggle {
  -webkit-tap-highlight-color: transparent;
  flex: 1;
  min-width: 0;
  gap: 18px;
  text-align: left;
  padding: 3px;
}
.agent-toggle > svg:not(.xenos) {
  margin-left: auto;
  flex: none;
  color: var(--signal);
}
.identity {
  display: grid;
  min-width: 0;
  max-width: 45%;
}
.is-expanded .identity {
  max-width: 75%;
}
.intro {
  line-height: 1.6;
}
.is-expanded .agent-toggle {
  gap: 15px;
}
.is-expanded .agent-toggle .identity strong {
  font-size: 16px;
}
.island-status .clear:hover {
  color: var(--loss);
}
.identity strong,
.prompt,
.identity small {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.identity strong {
  font-size: 15px;
}
.identity small {
  color: var(--signal);
  font-size: 11px;
}
.prompt {
  color: var(--muted);
  border-left: 1px solid var(--line);
  padding-left: 18px;
}
.agent-toggle:hover .prompt {
  color: var(--ink);
}
.island-chat {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-top: 1px solid var(--line);
  background: #17161e;
}
.island-thread {
  display: flex;
  flex-direction: column;
  gap: 15px;
  max-height: 42dvh;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 18px;
  overflow-wrap: anywhere;
}
.intro small,
.thinking-stage {
  display: block;
  margin-top: 5px;
  color: var(--muted);
}
.loss,
.msg-error {
  color: var(--loss);
}
.gain {
  color: var(--gain);
}
.msg.user {
  align-self: flex-end;
  max-width: 90%;
  background: #302b42;
  padding: 8px 14px;
  border-radius: 14px 14px 3px;
  white-space: pre-wrap;
}
.msg-text {
  white-space: pre-wrap;
  margin: 0 0 7px;
}
.msg:empty,
.msg-streaming:empty {
  display: none;
}
.thinking,
.msg-delivery a {
  color: var(--signal);
}
.msg-citation,
.msg-run,
.msg-delivery {
  margin-top: 10px;
  color: var(--muted);
  font-size: 12px;
}
.msg-run summary {
  cursor: pointer;
}
.msg-citation {
  padding: 10px;
  background: var(--surface-1);
  border-radius: 8px;
}
.citation-head {
  color: var(--signal);
}
.citation-row {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) auto 28px;
  gap: 6px;
  font: 11px/1.6 var(--font-mono);
}
.questions {
  display: flex;
  gap: 6px;
  padding: 6px 14px;
  overflow-x: auto;
  flex: none;
}
.questions button,
.chip-link {
  display: inline-flex;
  border: 1px solid var(--line);
  font-size: 12px;
  color: var(--muted);
  padding: 6px 10px;
  background: var(--surface-2);
  border-radius: 18px;
}
.chip-link {
  white-space: normal;
  margin: 2px;
  color: var(--signal);
}
.questions button:hover,
.chip-link:hover {
  color: var(--signal);
  border-color: var(--signal);
}
.island-composer {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  margin: 7px 12px 12px;
  padding: 6px;
  border-radius: 12px;
  background: var(--night);
  border: 1px solid var(--line);
}
.island-composer:focus-within {
  border-color: var(--signal);
}
.island-composer button {
  background: var(--signal);
  color: #09121e;
  padding: 9px;
}
.island-input {
  min-width: 0;
  flex: 1;
  min-height: 36px;
  max-height: 96px;
  resize: none;
  line-height: 20px;
  background: none;
  border: none;
  outline: none !important;
  box-shadow: none;
}
@media (max-width: 600px) {
  .agent-toggle {
    gap: 10px;
  }
  .prompt {
    padding-left: 10px;
    font-size: 13px;
  }
  .island-status {
    padding: 4px 9px;
    gap: 4px;
  }
  .island-input {
    font-size: 16px;
  }
  .questions {
    padding: 4px 8px;
  }
  .questions button {
    font-size: 11px;
    padding: 6px 8px;
  }
}
</style>

<template>
  <header
    ref="islandRef"
    class="tactical-island"
    :class="{ 'is-expanded': expanded, 'is-idle': idle }"
    :data-phase="snapshot.phase"
    data-testid="living-island"
    @mouseenter="enter"
    @mouseleave="leave"
    @click="toggle"
    @keydown.enter.self.prevent="toggle"
    @keydown.space.self.prevent="toggle"
    tabindex="0"
    role="region"
    :aria-label="`Xenos island — ${presence.label}`"
  >
    <span class="xenos-socket" :class="{ 'at-expanded': expanded }" data-xenos-anchor="dock" aria-hidden="true"></span>

    <div v-show="!expanded" class="island-collapsed">
      <span class="logo-text">XENOS</span>
      <span class="island-phase">{{ phaseText }}</span>
      <span class="island-market">{{ priceLabel }}</span>
    </div>

    <div v-show="expanded" class="island-expanded" @click.stop>
      <div class="island-status" role="status">
        <span>{{ phaseText }}</span>
        <span class="island-dot" aria-hidden="true"></span>
        <span>{{ statusLabel }} · {{ timeLabel }}</span>
        <span v-if="away" class="island-away">AWAY · {{ snapshot.focus }}</span>
      </div>

      <div class="island-chat" data-testid="island-chat">
        <div ref="threadEl" class="island-thread" data-testid="island-thread">
          <p v-if="!messages.length" class="thread-hint">Ask about any asset. The map follows the answer.</p>
          <div v-for="message in messages" :key="message.id" class="msg" :class="message.role">
            <template v-if="message.role === 'user'">
              <span class="msg-user">{{ message.text }}</span>
            </template>
            <template v-else-if="message.streaming">
              <p class="msg-text msg-streaming">{{ message.text }}<span class="stream-caret"></span></p>
            </template>
            <template v-else-if="message.error">
              <span class="msg-error">{{ message.error }}</span>
            </template>
            <template v-else>
              <span v-if="message.auto" class="msg-auto">UNPROMPTED</span>
              <p v-if="message.document.hypothesis && !message.document.blocks.some(block => block.type === 'text')" class="msg-text">{{ message.document.hypothesis }}</p>
              <template v-for="block in message.document.blocks" :key="block.id">
                <p v-if="block.type === 'text'" class="msg-text">{{ block.content }}</p>
                <button v-else-if="block.type === 'metric'" type="button" class="chip chip-link" :title="sourceLabel(block)" @click.stop="cite(message, block)">{{ block.label }} {{ formatBlock(block) }}</button>
              </template>
              <div v-if="citation?.messageId === message.id" class="msg-citation">
                <div class="citation-head">{{ citationSource(message) }}</div>
                <div v-for="(call, index) in citationRows(message)" :key="index" class="citation-row">
                  <span class="cache" :class="call.cache">{{ call.cache }}</span>
                  <span class="ep" :title="citationEndpoint(call)">{{ call.endpoint }}</span>
                  <span class="ms">{{ call.ms }} ms</span>
                  <span class="status">{{ call.status ?? '--' }}</span>
                </div>
                <div v-if="!citationRows(message).length" class="citation-empty">No matching call in this run.</div>
              </div>
              <div v-if="message.stages?.length" class="msg-stages">
                <span v-for="(stage, index) in message.stages" :key="index">{{ stageLabel(stage) }}</span>
              </div>
              <div v-if="message.runId || message.trace?.length" class="msg-run">
                <span v-if="message.trace?.length">{{ message.trace.length }} calls · {{ messageTraceMs(message) }} ms</span>
                <span v-if="message.durationMs">{{ durationLabel(message.durationMs) }} run</span>
                <span v-if="message.news?.length">{{ message.news.length }} headlines</span>
                <span v-if="message.model">{{ shortModel(message.model) }}</span>
                <span v-if="message.runId">{{ message.runId }}</span>
              </div>
              <p v-if="message.delivery" class="msg-delivery">
                {{ deliveryText(message.delivery) }}
                <a v-if="message.delivery.botUsername" :href="`https://t.me/${message.delivery.botUsername}`" target="_blank" rel="noreferrer">Connect Telegram</a>
              </p>
            </template>
          </div>
          <div v-if="sending" class="msg agent thinking">
            <span>Xenos is reading {{ pending?.symbol ?? 'the market' }}.</span>
            <small v-if="stageText" class="thinking-stage">{{ stageText }}</small>
          </div>
        </div>

        <form class="island-composer" @submit.prevent="submit" @click="focusComposer">
          <textarea
            ref="inputEl"
            v-model="draft"
            class="island-input"
            rows="2"
            :disabled="sending"
            placeholder="Ask Xenos…"
            aria-label="Message Xenos"
            @input="resizeInput"
            @keydown.enter.exact.prevent="submit"
          ></textarea>
          <span class="composer-hint" aria-hidden="true">↵</span>
        </form>
      </div>
    </div>
  </header>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { derivePresence } from '../agent-presence.js';
import { messages, sending, pending, send } from '../conversation.js';
import { bumpLayout } from '../rover.js';

const props = defineProps({
  snapshot: { type: Object, required: true },
  assets: { type: Array, required: true },
  count: { type: Number, required: true },
  reference: { type: Number, required: true },
  fetchedAt: { type: String, default: null },
  attention: { type: Object, default: null },
});
defineEmits(['focus', 'show-evidence']);

const expanded = ref(false);
const idle = ref(false);
const pinned = ref(false);
const draft = ref('');
const threadEl = ref(null);
const inputEl = ref(null);
let timer;

const presence = computed(() => derivePresence(props.snapshot, idle.value, props.attention));
const phaseText = computed(() => ({
  resting: 'RESTING',
  observing: 'OBSERVING',
  attending: 'ATTENDING',
  investigating: 'INVESTIGATING',
  finding: 'ANOMALY',
  resolved: 'NO ANOMALY',
  dialogue: 'RETURNED',
  error: 'FAILURE',
  unavailable: 'UNAVAILABLE',
}[presence.value.expression] ?? 'OBSERVING'));
const stageLabel = stage => {
  if (!stage) return '';
  if (stage.stage === 'observation') return `observation frozen · ${stage.calls ?? 0} calls · ${stage.headlines ?? 0} headlines`;
  if (stage.stage === 'queued') return 'waiting for the LLMRouter';
  if (stage.stage === 'router') return `LLMRouter · ${stage.model ?? 'model'}`;
  if (stage.stage === 'compiled') return `compiling · ${stage.blocks ?? 0} blocks`;
  return '';
};
const stageText = computed(() => stageLabel(pending.value?.stage));
const durationLabel = ms => {
  if (!Number.isFinite(ms) || ms <= 0) return '--';
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms / 1000)}s`;
};
const statusLabel = computed(() => props.snapshot.status === 'ready' ? 'LIVE' : props.snapshot.status === 'error' ? 'ERROR' : 'SYNC');
const away = computed(() => props.snapshot.phase === 'investigating' || (props.snapshot.phase === 'finding' && props.snapshot.widgets.includes('asset_evidence')));
const autonomous = computed(() => String(props.snapshot.investigation?.id ?? '').startsWith('auto_'));
watch([expanded, idle], () => bumpLayout());
const focusAsset = computed(() => (props.assets ?? []).find(asset => asset.symbol === props.snapshot.focus));
const priceLabel = computed(() => {
  const value = Number(focusAsset.value?.price ?? props.reference);
  if (!Number.isFinite(value) || value <= 0) return '--';
  return value >= 1 ? `$${value.toFixed(2)}` : `$${value.toPrecision(4)}`;
});
const timeLabel = computed(() => props.fetchedAt ? new Date(props.fetchedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '--:--');

async function submit() {
  const text = draft.value.trim();
  if (!text || sending.value) return;
  // A conversation is global: keep the island open across focus changes.
  pinned.value = true;
  expanded.value = true;
  draft.value = '';
  await nextTick();
  resizeInput();
  inputEl.value?.focus();
  send(text);
}
function focusComposer() {
  if (!sending.value) inputEl.value?.focus();
}
function resizeInput() {
  const element = inputEl.value;
  if (!element) return;
  element.style.height = 'auto';
  element.style.height = `${Math.min(96, Math.max(52, element.scrollHeight))}px`;
}
const messageTraceMs = message => (message.trace ?? []).reduce((sum, call) => sum + (Number(call.ms) || 0), 0);
const shortModel = value => value ? String(value).split('/').pop() : '';
const sourceLabel = block => [block.source, block.source_ref].filter(Boolean).join(' · ');
const citation = ref(null);
function cite(message, block) {
  const same = citation.value?.messageId === message.id && citation.value?.blockId === block.id;
  citation.value = same ? null : { messageId: message.id, blockId: block.id };
  nextTick(() => {
    if (threadEl.value) threadEl.value.scrollTop = threadEl.value.scrollHeight;
  });
}
function citationBlock(message) {
  return message.document?.blocks?.find(block => block.id === citation.value?.blockId) ?? null;
}
function citationSource(message) {
  const block = citationBlock(message);
  return block ? sourceLabel(block) : 'source';
}
function citationEndpoint(call) {
  return `${call.endpoint}${call.query ? `?${call.query}` : ''}`;
}
function citationRows(message) {
  if (citation.value?.messageId !== message.id) return [];
  const block = citationBlock(message);
  if (!block) return [];
  const source = block.source ?? block.source_ref ?? '';
  const rows = message.trace ?? [];
  if (/market_chart/.test(source)) return rows.filter(call => String(call.endpoint).includes('/market_chart'));
  if (/onchain/.test(source)) return rows.filter(call => String(call.endpoint).includes('/onchain'));
  if (/\/coins\/markets/.test(source)) return rows.filter(call => call.endpoint === '/coins/markets');
  if (/\/global/.test(source)) return rows.filter(call => call.endpoint === '/global');
  return rows;
}
function deliveryText(delivery) {
  if (!delivery) return '';
  if (delivery.configured === false) return 'Telegram is not configured.';
  if (delivery.total && delivery.sent) return `Published to ${delivery.sent} Telegram ${delivery.sent === 1 ? 'chat' : 'chats'}.`;
  if (delivery.reason === 'no_subscribers') return 'Telegram connected, but no subscribers yet.';
  if (delivery.reason === 'publish_failed') return 'Telegram publication failed.';
  return 'Publication pending.';
}
function formatBlock(block) {
  const value = block.value;
  if (typeof value !== 'number') return String(value ?? '—');
  if (block.unit === 'USD') return value >= 1e9 ? `$${(value / 1e9).toFixed(2)}B` : value >= 1e6 ? `$${(value / 1e6).toFixed(1)}M` : value >= 1 ? `$${value.toFixed(2)}` : `$${value.toPrecision(4)}`;
  if (block.unit === '%') return `${value.toFixed(2)}%`;
  if (block.unit === 'x') return `${value.toFixed(2)}×`;
  return String(value);
}
function armIdle() {
  clearTimeout(timer);
  idle.value = false;
  if (!expanded.value && props.snapshot.phase === 'observing') timer = setTimeout(() => { idle.value = true; }, 5000);
}
function enter() {
  if (!expanded.value) expanded.value = true;
  armIdle();
}
function leave() {
  if (!pinned.value && !messages.value.length && props.snapshot.phase === 'observing') expanded.value = false;
  armIdle();
}
function toggle() {
  expanded.value = !expanded.value;
  pinned.value = expanded.value;
  armIdle();
}

watch(messages, async () => {
  await nextTick();
  if (threadEl.value) threadEl.value.scrollTop = threadEl.value.scrollHeight;
}, { deep: true });
watch(() => props.snapshot.phase, phase => {
  if (phase === 'investigating' && autonomous.value && !pinned.value && !messages.value.length) {
    // Leave the field visible while Xenos is traveling and tethered to the event.
    expanded.value = false;
  } else if (phase !== 'observing') {
    expanded.value = true;
  } else if (!pinned.value && !messages.value.length) {
    expanded.value = false;
  }
  armIdle();
});

onMounted(armIdle);
onUnmounted(() => clearTimeout(timer));
</script>

<style scoped>
.tactical-island{position:relative;z-index:20;max-width:100%;background:var(--panel);backdrop-filter:blur(18px);border:1px solid var(--line);font-family:var(--font-mono);transition:all var(--motion-standard) var(--ease-enter);box-shadow:var(--depth-panel),var(--depth-signal);overflow:hidden;cursor:pointer}
.tactical-island:focus-visible{outline:2px solid var(--signal);outline-offset:3px}
.tactical-island:not(.is-expanded){width:min(88vw,460px);height:50px;border-radius:25px}
.tactical-island.is-expanded{width:min(95vw,760px);border-radius:6px;cursor:default}
.tactical-island.is-idle:not(.is-expanded){width:min(52vw,260px);height:40px;border-radius:20px;opacity:.86;box-shadow:0 4px 16px var(--surface-1),0 0 20px var(--line-hot)}
.tactical-island.is-idle .island-market{display:none}
.tactical-island.is-idle .logo-text{font-size:11px;letter-spacing:1.2px}
.tactical-island.is-idle .xenos-socket{transform:translateY(-50%) scale(.86);opacity:.3}
.tactical-island.is-idle .xenos-socket.at-expanded{transform:scale(.86);opacity:.3}

.xenos-socket{position:absolute;left:9px;top:50%;transform:translateY(-50%);width:52px;height:52px;border:1px dashed var(--line);border-radius:12px;opacity:.5;z-index:2;pointer-events:none}
.xenos-socket.at-expanded{top:12px;transform:none;left:12px}
.island-away{margin-left:auto;color:var(--signal);font-size:.5rem;letter-spacing:.14em;text-transform:uppercase}
.msg-auto{display:inline-block;margin-bottom:4px;color:var(--signal);font-size:.48rem;letter-spacing:.16em;text-transform:uppercase}
.thinking-stage{display:block;margin-top:3px;color:var(--dim);font-size:.48rem;letter-spacing:.05em}
.msg-run{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;padding-top:5px;border-top:1px solid var(--line);font-size:.48rem;letter-spacing:.05em;color:var(--dim)}
.msg-run span{white-space:nowrap}
.msg-run span:first-child{color:var(--signal-soft)}
.msg-stages{display:flex;flex-direction:column;gap:2px;margin-top:5px;padding-left:7px;border-left:1px solid var(--line);font-size:.44rem;letter-spacing:.04em;color:var(--dim)}
.msg-delivery{margin:6px 0 0;color:var(--dim);font-size:.5rem;letter-spacing:.06em}
.msg-delivery a{margin-left:6px;color:var(--brand-accent);text-decoration:none;border-bottom:1px solid var(--line-hot)}

.island-collapsed{display:flex;align-items:center;gap:10px;padding:0 1rem 0 60px;height:100%}
.logo-text{font-weight:500;font-size:13px;color:var(--signal);letter-spacing:.18em}
.island-phase{font-size:10px;color:var(--brand-accent);letter-spacing:1px}
.island-market{margin-left:auto;font-family:var(--font-display);font-size:1.1rem;letter-spacing:.04em;color:var(--ink)}

.island-expanded{padding:1.1rem 1.25rem 1.1rem 64px;display:flex;flex-direction:column;gap:.8rem}
.island-status{display:flex;align-items:center;gap:8px;font-size:10px;color:var(--brand-accent);letter-spacing:1px}
.island-dot{width:4px;height:4px;border-radius:50%;background:var(--line-hot)}

.island-chat{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:4px;background:var(--panel);overflow:hidden}
.island-thread{display:flex;flex-direction:column;gap:7px;max-height:330px;min-height:56px;overflow-y:auto;padding:10px 10px 6px}
.thread-hint{margin:0;font-size:11px;color:var(--dim)}
.msg{font-size:11px;line-height:1.45}
.msg.user{align-self:flex-end;background:var(--surface-2);border:1px solid var(--line-hot);border-radius:4px;padding:5px 9px;max-width:88%}
.msg.agent{align-self:flex-start;color:var(--ink)}
.msg.thinking{color:var(--brand-accent);font-style:italic}
.msg-text{margin:0 0 4px}
.msg-streaming{white-space:pre-wrap}
.stream-caret{display:inline-block;width:1px;height:11px;margin-left:1px;vertical-align:-1px;background:var(--signal);animation:stream-blink 1s steps(1) infinite}
@keyframes stream-blink{0%,45%{opacity:1}46%,100%{opacity:0}}
.msg-error{color:var(--danger)}
.msg-user{color:var(--brand-ink)}
.chip{display:inline-block;margin:2px 4px 0 0;padding:2px 6px;border:1px solid var(--line);border-radius:2px;font-size:10px;letter-spacing:.04em;color:var(--brand-accent);background:transparent}
.chip-link{cursor:pointer}
.chip-link:hover{border-color:var(--line-hot);color:var(--brand-ink)}
.msg-citation{margin-top:6px;padding:6px;border:1px solid var(--line);background:rgba(2,8,13,.55)}
.citation-head{margin-bottom:4px;font-size:.44rem;letter-spacing:.08em;text-transform:uppercase;color:var(--signal-soft)}
.citation-row{display:grid;grid-template-columns:2rem minmax(0,1fr) 3rem 2rem;gap:5px;align-items:baseline;padding:2px 0;border-bottom:1px solid rgba(156,181,166,.08);font-size:.44rem;color:var(--dim)}
.citation-row .cache{text-transform:uppercase}
.citation-row .cache.live{color:var(--signal)}
.citation-row .ep{font-family:var(--font-mono);color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.citation-row .ms,.citation-row .status{text-align:right;font-variant-numeric:tabular-nums}
.citation-empty{font-size:.46rem;color:var(--dim)}

.island-composer{display:flex;align-items:flex-end;gap:8px;padding:8px;border-top:1px solid var(--line);background:var(--surface-1)66;cursor:text}
.island-input{flex:1;min-height:52px;max-height:96px;resize:none;padding:9px 10px;font-family:inherit;font-size:12px;line-height:1.45;background:var(--surface-1);border:1px solid var(--line);border-radius:2px;color:var(--ink)}
.island-input::placeholder{color:var(--line-hot)}
.island-input:focus-visible{outline:2px solid var(--signal);outline-offset:1px}
.composer-hint{color:var(--line-hot);font-size:12px;padding-bottom:8px}

@media(max-width:640px){
  .tactical-island:not(.is-expanded){width:calc(100vw - 2rem)}
  .tactical-island.is-expanded{width:calc(100vw - 1rem)}
  .island-expanded{padding:.9rem .9rem .9rem 56px}
  .island-market{display:none}
  .island-thread{max-height:44vh}
}
@media(prefers-reduced-motion:reduce){.tactical-island{transition:none;animation:none}}
</style>

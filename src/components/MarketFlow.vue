<script setup>
import ChoiceMenu from "../design/ChoiceMenu.vue";
import { computed, ref, shallowRef, onMounted, onUnmounted, watch, nextTick } from 'vue';
import {
  Waves,
  Scan,
  History,
  Play,
  Pause,
  SkipBack,
  ArrowLeftRight,
  Info,
  X,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  MessageCircle,
  GitCompareArrows,
} from 'lucide-vue-next';
import {
  clamp,
  change,
  DAY,
  lanes,
  markers,
  peerAverage,
  relativeSeries,
  series,
  windows,
} from '../flow/series.js';
import { geometry, paint, replayRenderer } from '../flow/paint.js';
import { curveAt } from '../flow/curve.js';
import { icons } from '../icons.js';
import { setPointAnchor, pointAnchors, bumpLayout, flowPoint, flowSpeech } from '../rover.js';
import { describeMove, describeSignal, describeReceipt } from '../flow/speech.js';
import { usd, pct, time, trade, prefs, pane, open, me } from '../presence.js';

const props = defineProps({
  assets: Array,
  focusedSymbol: String,
  events: { type: Array, default: () => [] },
  records: { type: Array, default: () => [] },
  fetchedAt: String,
  profile: Boolean,
  offline: Boolean,
  preview: Boolean,
  images: Object,
});
const emit = defineEmits(['select', 'insight', 'replay', 'ask']);
const root = ref(),
  plot = ref(),
  canvas = ref(),
  width = ref(0),
  height = ref(0);
const solo = ref(false);
const compareId = ref('');
const mode = ref('Flow'),
  days = ref(3),
  order = ref('Volume'),
  help = ref(false);
const modes = [
  ['Flow', Waves],
  ['Focus', Scan],
  ['Replay', History],
];
const frozen = shallowRef(null),
  cursor = ref(1),
  playing = ref(false),
  hot = ref(null),
  selected = shallowRef(null);
const replay = computed(() => mode.value === 'Replay');
const held = computed(() => frozen.value ?? selected.value?.snapshot);
const current = computed(() => held.value?.assets ?? props.assets);
const active = computed(
  () => current.value.find((a) => a.symbol === props.focusedSymbol) ?? current.value[0],
);
const limit = computed(() =>
  solo.value ? 1 : clamp(Math.floor((height.value - 16) / 73), 2, width.value < 510 ? 4 : 6),
);
const options = computed(() => {
  if (!solo.value || !active.value) return [];
  const prices = series(active.value, days.value);
  return current.value.filter(
    (a) => a.id !== active.value.id && relativeSeries(prices, series(a, days.value)),
  );
});
const lines = computed((prior) => {
  const visible = lanes(current.value, active.value?.symbol, days.value, order.value, limit.value);
  // Preserve a token's color while the selection or sorting changes.
  const old = new Map(prior?.map((l) => [l.asset.id, l.color]));
  const retained = new Set(visible.map((l) => old.get(l.asset.id)));
  const spare = visible.map((l) => l.color).filter((c) => !retained.has(c));
  const result = visible.map((l) => ({ ...l, color: old.get(l.asset.id) ?? spare.shift() }));
  const other = options.value.find((a) => a.id === compareId.value);
  if (other && result.length === 1) {
    const l = result[0];
    const prices = series(other, days.value);
    const relative = relativeSeries(l.values, prices);
    if (relative)
      result[0] = {
        ...l,
        low: relative.low,
        high: relative.high,
        benchmark: {
          ...relative,
          prices,
          symbol: other.symbol,
          color: l.color === '#56e6c1' ? '#bda9ff' : '#56e6c1',
        },
      };
  }
  return result;
});
const main = computed(() => lines.value.find((l) => l.asset.id === active.value?.id));
const benchmark = computed(() => main.value?.benchmark);
const g = computed(() => geometry(width.value, height.value, lines.value));
const end = computed(() => held.value?.end ?? (Date.parse(props.fetchedAt) || Date.now()));
const updated = computed(() =>
  Boolean(held.value && props.fetchedAt && Date.parse(props.fetchedAt) > held.value.end),
);
const recordCutoff = computed(
  () => frozen.value?.cutoff ?? Math.max(end.value, ...props.records.map((r) => r.at)),
);
const start = computed(() => end.value - days.value * DAY);
const steps = computed(() => Math.max(1, ...lines.value.map((l) => l.values.length - 1)));
const until = computed(() => (replay.value ? cursor.value : 1));
const position = computed(() => item.value?.fraction ?? hot.value?.fraction ?? until.value);
const guidePosition = computed(() => hot.value?.raw ?? position.value);
const guideValue = (l) => (hot.value ? curveAt(l.values, guidePosition.value) : sample(l));
const atWindow = computed(() => ({
  primary: change(sample(main.value), main.value.values[0]),
  secondary: benchmark.value
    ? change(benchmark.value.prices[index(main.value, position.value)], benchmark.value.prices[0])
    : null,
}));
const at = (t) => start.value + t * days.value * DAY;
const dateLabel = (t, short = false) =>
  new Date(at(t)).toLocaleString(
    'en-US',
    short && days.value > 1
      ? { month: 'short', day: 'numeric' }
      : short
        ? { hour: '2-digit', minute: '2-digit', hour12: false }
        : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
  );
const scaleTicks = computed(() => (width.value < 480 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]));
// Replay reveals continuous geometry. Never publish an interpolated or future quote.
const index = (l, t) =>
  replay.value ? Math.floor(t * (l.values.length - 1) + 1e-9) : Math.round(t * (l.values.length - 1));
const sample = (l, t = position.value) => (l.values.length === 1 && t < 1 ? null : l.values[index(l, t)]);
const valueLabel = (v) =>
  v && v < 0.0001 ? '$' + v.toExponential(2) : v && v < 1 ? '$' + v.toPrecision(4) : usd(v);
const percent = (l) =>
  !replay.value && !hot.value && days.value === 1 ? l.asset.change24h : change(sample(l), l.values[0]);
const offsets = (l, i, t, v = sample(l, t)) => ({
  left: g.value.x(t) + 'px',
  top: g.value.y(l, i, v) + 'px',
});
const activity = (l) => (held.value?.events ?? props.events).find((e) => e.symbol === l.asset.symbol);
const observed = computed(() => item.value && !item.value.record && !item.value.event);
const movement = computed(() => {
  const entry = item.value;
  if (!observed.value) return null;
  const j = index(entry.l, entry.fraction);
  const current = entry.l.values[j],
    previous = entry.l.values[j - 1];
  const delta = change(current, previous);
  const peer = benchmark.value;
  const mean = peer ? change(peer.prices[j], peer.prices[j - 1]) : peerAverage(lines.value, entry.l, j);
  return { current, previous, delta, mean, j, spread: delta !== null && mean !== null ? delta - mean : null };
});
function stepSample(by) {
  if (!observed.value) return;
  const l = main.value;
  const j = clamp(movement.value.j + by, 0, l.values.length - 1);
  inspect(l, lines.value.indexOf(l), {
    title: 'Price sample',
    fraction: j / Math.max(1, l.values.length - 1),
  });
}
function ask() {
  const e = item.value;
  const m = movement.value;
  if (!e || !prefs.value.investigate) return;
  const context = e.event
    ? evidence(e.event)
    : 'around ' +
      dateLabel(e.fraction) +
      ' (approximate local time), ' +
      valueLabel(m.current) +
      (m.delta === null ? '' : ' (' + pct(m.delta) + ' from the previous sample)') +
      (m.mean === null
        ? ''
        : ', compared with ' +
          pct(m.mean) +
          ' for ' +
          (benchmark.value?.symbol ?? 'the other visible assets on average'));
  emit(
    'ask',
    e.l.asset.symbol + ' · ' + context + '. What can the available market data tell us about this move?',
  );
}
const comparison = computed(() => {
  const m = movement.value;
  if (!m || m.spread === null) return '';
  const peer = benchmark.value?.symbol ?? 'peers';
  if (Math.abs(m.spread) < 0.005) return 'Matched ' + peer + ' within 0.01 pp';
  return Math.abs(m.spread).toFixed(2) + ' pp ' + (m.spread > 0 ? 'above ' : 'below ') + peer;
});
const reference = computed(() =>
  lines.value.find((l) => l.asset.symbol !== active.value?.symbol && l.corr !== null),
);
const timeline = computed(() =>
  lines.value
    .flatMap((l, i) => {
      const records = markers(
        frozen.value?.records ?? props.records,
        l.asset,
        start.value,
        end.value,
        recordCutoff.value,
      )
        .filter((m) => m.fraction <= until.value)
        .map((m) => ({ ...m, l, i }));
      return records;
    })
    .sort((a, b) => a.record.at - b.record.at),
);
const groups = computed(() => {
  const result = [];
  for (const m of timeline.value) {
    const group = result.find(
      (b) => b.i === m.i && Math.abs(g.value.x(b.fraction) - g.value.x(m.fraction)) < 26,
    );
    if (group) group.items.push(m);
    else result.push({ ...m, items: [m] });
  }
  return result;
});
const insight = computed(() => {
  const l = main.value;
  if (!l) return '';
  const symbol = l.asset.symbol;
  if (benchmark.value && !selected.value) {
    const peer = benchmark.value;
    const j = index(l, until.value);
    return (
      symbol +
      ' ' +
      pct(change(l.values[j], l.values[0])) +
      ' · ' +
      peer.symbol +
      ' ' +
      pct(change(peer.prices[j], peer.prices[0])) +
      ' since the first sample'
    );
  }
  if (replay.value)
    return 'Replay · ' + symbol + ' ' + valueLabel(sample(l, cursor.value)) + ' · ≈ ' + displayTime.value;
  if (!selected.value && order.value === 'Together' && reference.value) {
    const peer = reference.value;
    return (
      symbol + ' / ' + peer.asset.symbol + ' · ' + days.value + 'd return correlation ' + peer.corr.toFixed(2)
    );
  }
  if (selected.value && selected.value.l.asset.id === l.asset.id) {
    const entry = item.value;
    if (entry.record) return symbol + ' · ' + entry.title + ' · ' + time(entry.record.at);
    if (entry.event) return symbol + ' · ' + evidence(entry.event);
    return symbol + ' · ' + valueLabel(sample(l, entry.fraction)) + ' · ≈ ' + dateLabel(entry.fraction);
  }
  if (activity(l)) return symbol + ' · ' + eventName(activity(l)) + ' · inspect the signal';
  if (l.peak)
    return (
      symbol +
      ' moved ' +
      pct(l.peak.delta) +
      ' in one interval · ≈ ' +
      dateLabel(l.peak.index / (l.values.length - 1))
    );
  return symbol + ' · Waiting for more samples';
});
function evidence(e) {
  return describeSignal(e) || eventName(e);
}
const eventName = (e) => e.type.replaceAll('_', ' ').toLowerCase();
const point = ref(0);
const item = computed(() => selected.value?.items?.[point.value] ?? selected.value);
const modeLabel = computed(() =>
  props.preview && !props.fetchedAt
    ? 'Example'
    : replay.value
      ? 'Replay'
      : props.offline
        ? 'Last read'
        : selected.value
          ? 'Pinned'
          : 'Latest',
);
let timer, observer, animation, renderReplay;
const speed = ref(1);
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = ref(motionQuery.matches);
const sampleTime = computed(() => Math.floor(cursor.value * steps.value + 1e-9) / steps.value);
const timeFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const displayTime = computed(() => timeFormatter.format(at(sampleTime.value)));
const selectedRow = computed(() => lines.value.indexOf(main.value));
// Only publish changes of context. Hover and animation frames never restart speech.
const replayPeak = computed(() => {
  const line = main.value;
  return playing.value && line?.peak && index(line, cursor.value) === line.peak.index ? line.peak : null;
});
const pausedStep = computed(() => (replay.value && !playing.value ? sampleTime.value : null));
let introduced = false;
const announced = new Set();
function commentOnFlow() {
  if (props.profile || props.preview) return;
  const l = main.value;
  const symbol = l?.asset.symbol;
  const voice = prefs.value.voice;
  function say(text, kind = 'notice', attention = null) {
    flowSpeech.value = text ? { text, kind, attention, symbol } : null;
  }
  if (!l || help.value || props.offline || !prefs.value.investigate || pane.value || document.hidden)
    return say('');
  const entry = item.value;
  if (entry?.record)
    return say(
      describeReceipt(entry.record, voice) || 'I found a journal entry for ' + entry.l.asset.symbol + '.',
    );
  if (entry?.event) return say(entry.l.asset.symbol + ' · ' + evidence(entry.event) + '.', 'signal');
  if (entry) {
    const m = movement.value;
    const peak = m.j === entry.l.peak?.index;
    return say(describeMove(entry.l.asset.symbol, m.delta, voice, peak), peak ? 'signal' : 'notice');
  }
  if (replay.value) {
    if (replayPeak.value) return say(describeMove(symbol, replayPeak.value.delta, voice, true), 'signal');
    if (playing.value) {
      if (flowSpeech.value?.kind !== 'signal' || flowSpeech.value.symbol !== symbol || cursor.value === 0)
        say('I’ll follow ' + symbol + ' on this replay.', 'replay');
      return;
    }
    const j = index(l, cursor.value);
    return say(describeMove(symbol, change(sample(l), l.values[j - 1]), voice), 'replay');
  }
  const receipt = props.records.find(
    (r) =>
      r.id &&
      !announced.has(r.id) &&
      r.at > Date.now() - 120000 &&
      r.owner === me.value?.handle &&
      describeReceipt(r, voice) &&
      lines.value.some((line) => line.asset.id === r.coin),
  );
  if (receipt) {
    for (const r of props.records) if (r.id && describeReceipt(r, voice)) announced.add(r.id);
    return say(describeReceipt(receipt, voice), receipt.strategy?.met ? 'signal' : 'notice', receipt.symbol);
  }
  if (mode.value === 'Focus') {
    if (benchmark.value)
      return say('I’ve set ' + symbol + ' and ' + benchmark.value.symbol + ' to start at 0%.');
    return say(
      describeMove(
        symbol,
        change(sample(l, 1), l.values[0]),
        voice,
        false,
        'over ' + days.value + (days.value === 1 ? ' day' : ' days'),
      ),
    );
  }
  if (!prefs.value.monitor || hot.value) return say('');
  const recent = props.events.filter((e) => e.id && !announced.has(e.id) && describeSignal(e));
  const alert = recent.find((e) => lines.value.some((l) => l.asset.symbol === e.symbol)) ?? recent[0];
  for (const event of props.events) announced.add(event.id);
  if (alert) {
    introduced = true;
    return say(alert.symbol + ' caught my eye. ' + describeSignal(alert) + '.', 'signal', alert.symbol);
  }
  if (!introduced && Number.isFinite(l.asset.change24h)) {
    introduced = true;
    return say(describeMove(symbol, l.asset.change24h, voice, false, 'over 24h'));
  }
  say('');
}
const signalIds = computed(() =>
  !replay.value && !item.value && mode.value === 'Flow' ? props.events.map((e) => e.id).join(',') : '',
);
watch(
  [
    mode,
    item,
    help,
    playing,
    pausedStep,
    replayPeak,
    compareId,
    days,
    () => active.value?.id,
    signalIds,
    () => props.offline,
    () => prefs.value.monitor,
    () =>
      !pane.value &&
      !props.profile &&
      !props.preview &&
      props.records.find((r) => ['strategy', 'dataPurchase', 'swap'].includes(r.kind))?.id,
  ],
  commentOnFlow,
  { immediate: true, flush: 'post' },
);
watch(
  () => !!hot.value,
  (over) => {
    if (over && !props.profile && !props.preview) flowSpeech.value = null;
  },
);
const ambience = computed(() => ({
  '--flow-light': main.value?.color ?? '#b39aff',
  '--drift-x': (hot.value && !reduced.value ? (hot.value.raw - 0.5) * 14 : 0) + 'px',
  '--drift-y': (hot.value && !reduced.value ? (hot.value.vertical - 0.5) * 9 : 0) + 'px',
  '--light-level': g.value.mid(Math.max(0, selectedRow.value)) + 'px',
  '--light-radius': Math.max(90, g.value.row * 1.4) + 'px',
}));
function preference() {
  reduced.value = motionQuery.matches;
  if (reduced.value) stop();
}
let anchorKeys = [];
function stop() {
  cancelAnimationFrame(timer);
  playing.value = false;
}
function dismiss(event) {
  if (help.value || selected.value || replay.value) event.preventDefault();
  if (help.value || selected.value) {
    help.value = false;
    selected.value = null;
    return;
  }
  if (replay.value) switchMode(solo.value ? 'Focus' : 'Flow');
}
function seek(t, continuous = false) {
  stop();
  hot.value = null;
  selected.value = null;
  cursor.value = clamp(continuous && !reduced.value ? t : Math.round(t * steps.value) / steps.value, 0, 1);
}
function navigateTimeline(e) {
  stop();
  const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (!direction) return;
  e.preventDefault();
  const step = cursor.value * steps.value;
  seek((direction > 0 ? Math.floor(step + 1e-9) + 1 : Math.ceil(step - 1e-9) - 1) / steps.value);
}
function play() {
  if (playing.value) {
    stop();
    return;
  }
  selected.value = null;
  help.value = false;
  if (cursor.value >= 1) cursor.value = 0;
  playing.value = true;
  let last = performance.now(),
    progress = cursor.value;
  const duration = clamp(steps.value * 370, 8500, 21000);
  function tick(now) {
    if (!playing.value) return;
    progress = Math.min(1, progress + (Math.max(0, Math.min(90, now - last)) * speed.value) / duration);
    last = now;
    cursor.value = reduced.value ? Math.floor(progress * steps.value) / steps.value : progress;
    if (progress >= 1) stop();
    else timer = requestAnimationFrame(tick);
  }
  timer = requestAnimationFrame(tick);
}
function switchMode(next, t) {
  const heldSample = selected.value?.snapshot;
  stop();
  selected.value = null;
  hot.value = null;
  help.value = false;
  if (next === 'Replay') {
    if (!frozen.value)
      frozen.value = heldSample
        ? { ...heldSample, records: props.records, cutoff: recordCutoff.value }
        : {
            assets: props.assets,
            records: props.records,
            end: end.value,
            cutoff: recordCutoff.value,
          };
    seek(t ?? 0, !!drag);
  } else {
    solo.value = next === 'Focus';
    if (!solo.value) compareId.value = '';
    frozen.value = null;
    cursor.value = 1;
  }
  mode.value = next;
  if (next === 'Replay' && t == null && !reduced.value) play();
}
function choose(l) {
  emit('select', l.asset);
}
function inspect(l, i, entry) {
  stop();
  hot.value = null;
  help.value = false;
  point.value = 0;
  const snapshot = held.value ?? { assets: props.assets, events: props.events, end: end.value };
  selected.value = { l, i, ...entry, snapshot };
  choose(l);
  if (!root.value.querySelector('.flow-detail')?.contains(document.activeElement)) {
    nextTick(() => root.value?.querySelector('.flow-detail')?.focus({ preventScroll: true }));
  }
}
function closeEvidence() {
  const trigger = root.value.querySelector('.flow-tag[aria-pressed="true"]');
  selected.value = null;
  trigger?.focus({ preventScroll: true });
}
async function showRecord(r) {
  if (!props.profile) open('profile');
  await nextTick();
  const el = document.getElementById('post-' + r.id);
  if (el) {
    el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center' });
  }
}
function setDays(d) {
  if (days.value === d) return;
  days.value = d;
  if (!options.value.some((a) => a.id === compareId.value)) compareId.value = '';
  hot.value = null;
  selected.value = null;
  stop();
}
function zoom(e) {
  if (props.profile || e.ctrlKey || e.metaKey || !e.deltaY) return;
  e.preventDefault();
  setDays(windows[clamp(windows.indexOf(days.value) + Math.sign(e.deltaY), 0, windows.length - 1)]);
}
let drag;
function hit(e) {
  const rect = canvas.value.getBoundingClientRect(),
    box = g.value;
  const i = clamp(Math.floor((e.clientY - rect.top - box.top) / box.row), 0, lines.value.length - 1);
  const l = lines.value[i];
  const t = clamp((e.clientX - rect.left - box.left) / (box.right - box.left), 0, 1);
  return {
    i,
    l,
    raw: t,
    vertical: (e.clientY - rect.top) / rect.height,
    fraction: Math.round(t * steps.value) / steps.value,
  };
}
function down(e) {
  if (!e.isPrimary || e.button !== 0 || !lines.value.length) return;
  drag = { x: e.clientX, id: e.pointerId, moved: false };
  canvas.value.setPointerCapture(e.pointerId);
}
function move(e) {
  if (!lines.value.length) return;
  const h = hit(e);
  if (drag && drag.id === e.pointerId) {
    if (Math.abs(e.clientX - drag.x) > 5) drag.moved = true;
    if (drag.moved) {
      if (!replay.value) switchMode('Replay', h.raw);
      else seek(h.raw, true);
    }
  } else if (e.pointerType === 'mouse' && !replay.value && !selected.value) hot.value = h;
}
function up(e) {
  if (!drag || drag.id !== e.pointerId) return;
  const h = hit(e);
  if (!drag.moved && h.l) {
    if (replay.value) seek(h.fraction);
    else inspect(h.l, h.i, { fraction: h.fraction, title: 'Price sample' });
  }
  drag = null;
}
function clearAnchors() {
  for (const k of anchorKeys) pointAnchors.delete(k);
  anchorKeys = [];
}
function draw(old) {
  if (!canvas.value || !width.value || !height.value) return;
  cancelAnimationFrame(animation);
  const box = g.value,
    rows = lines.value;
  clearAnchors();
  if (replay.value) {
    renderReplay = replayRenderer(canvas.value, box, rows, active.value?.symbol, solo.value);
    renderReplay(until.value);
    return;
  }
  renderReplay = null;
  if (!props.profile) {
    const rect = canvas.value.getBoundingClientRect();
    rows.forEach((l, i) => {
      const v = sample(l, until.value);
      if (!v) return;
      const key = 'asset:' + l.asset.symbol;
      setPointAnchor(key, { x: rect.left + box.x(until.value), y: rect.top + box.y(l, i, v) });
      anchorKeys.push(key);
    });
    bumpLayout();
  }
  const animate =
    old?.length &&
    !replay.value &&
    !document.hidden &&
    !reduced.value &&
    rows.some((l) =>
      old.some(
        (o) =>
          o.asset.id === l.asset.id &&
          (o.values.length !== l.values.length ||
            o.low !== l.low ||
            o.high !== l.high ||
            old.indexOf(o) !== rows.indexOf(l) ||
            old.length !== rows.length ||
            o.values.some((v, j) => v !== l.values[j])),
      ),
    );
  const began = performance.now();
  function frame() {
    const k = animate && !reduced.value ? Math.min(1, (performance.now() - began) / 570) : 1;
    const mix = k * k * k * (10 - 15 * k + 6 * k * k);
    paint(canvas.value, box, rows, active.value?.symbol, solo.value, old, mix);
    if (k < 1) animation = requestAnimationFrame(frame);
  }
  frame();
}
function locateAgent() {
  if (props.profile) return;
  const l = main.value;
  if (!l || help.value || !canvas.value || (!replay.value && !selected.value && mode.value !== 'Focus')) {
    flowPoint.value = null;
    return;
  }
  const t = guidePosition.value;
  const v = replay.value ? curveAt(l.values, t) : guideValue(l);
  if (!v) {
    flowPoint.value = null;
    return;
  }
  const rect = canvas.value.getBoundingClientRect();
  const box = g.value;
  const row = lines.value.indexOf(l);
  const y = box.y(l, row, v);
  const x = box.x(t);
  const note = root.value.querySelector('.flow-note')?.getBoundingClientRect();
  const dy = replay.value ? -Math.min(36, Math.max(17, y - 7)) : y < 53 ? 34 : -34;
  if (
    note &&
    rect.left + x > note.left - 20 &&
    rect.left + x < note.right + 20 &&
    rect.top + y + dy > note.top - 20 &&
    rect.top + y + dy < note.bottom + 20
  ) {
    flowPoint.value = null;
    return;
  }
  // Lean into the local slope. Read only the part of the stroke already revealed.
  const behind = t - 6 / Math.max(1, box.right - box.left);
  const trail = playing.value ? curveAt(l.values, behind) : null;
  const tilt = trail == null ? 0 : Math.atan2(y - box.y(l, row, trail), 6) * 11;
  flowPoint.value = {
    x: rect.left + x,
    y: rect.top + y,
    dy,
    tilt,
    peak: playing.value && l.peak?.index === index(l, t),
    action: replay.value
      ? playing.value
        ? 'following'
        : 'paused'
      : selected.value
        ? 'examining'
        : 'attending',
    symbol: l.asset.symbol,
  };
}
function revisit(record) {
  const asset = props.assets.find((a) => a.id === record.coin);
  if (!asset) return;
  emit('select', asset);
  switchMode('Flow');
  days.value = 7;
  nextTick(() => {
    switchMode('Replay', (record.at - start.value) / (end.value - start.value));
    if (cursor.value < 1 && !reduced.value) play();
  });
}
defineExpose({ revisit });
watch([lines, width, height, guidePosition, item, help, mode, playing], locateAgent, { flush: 'post' });
watch([lines, width, height, replay, reduced], ([next], [prev]) => draw(prev === next ? null : prev), {
  flush: 'post',
});
watch(
  until,
  (t) => {
    if (replay.value) renderReplay?.(t);
  },
  { flush: 'post' },
);
watch(insight, (v) => emit('insight', v), { immediate: true });
watch(replay, (v) => emit('replay', v));
watch(
  () => props.focusedSymbol,
  (s) => {
    if (!options.value.some((a) => a.id === compareId.value)) compareId.value = '';
    if (selected.value?.l.asset.symbol !== s) selected.value = null;
    if (replay.value && !current.value.some((a) => a.symbol === s)) switchMode('Flow');
  },
);
watch(
  () =>
    props.assets
      .map((a) => a.id)
      .sort()
      .join(','),
  () => {
    if (!replay.value || !props.assets.some((a) => a.symbol === active.value?.symbol)) switchMode('Flow');
  },
);
watch(
  () => props.fetchedAt,
  (next, prev) => {
    if (props.preview && !prev && next) switchMode('Flow');
  },
);
watch(
  () => props.records,
  () => {
    if (props.profile) {
      selected.value = null;
      if (replay.value) switchMode('Flow');
    } else if (item.value?.record && !props.records.some((r) => r.id === item.value.record.id))
      selected.value = null;
  },
);
watch(pane, (v) => {
  if (v) stop();
});
function visibility() {
  if (document.hidden) stop();
}
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    width.value = Math.round(entry.contentRect.width);
    height.value = Math.round(entry.contentRect.height);
  });
  observer.observe(plot.value);
  motionQuery.addEventListener('change', preference);
  document.addEventListener('visibilitychange', visibility);
});
onUnmounted(() => {
  if (!props.profile && !props.preview) {
    flowPoint.value = null;
    flowSpeech.value = null;
  }
  stop();
  motionQuery.removeEventListener('change', preference);
  renderReplay = null;
  observer?.disconnect();
  cancelAnimationFrame(animation);
  clearAnchors();
  document.removeEventListener('visibilitychange', visibility);
});
</script>

<template>
  <section
    class="market-flow"
    ref="root"
    data-testid="market-flow"
    :class="{
      publicflow: profile,
      replaying: replay,
      'is-solo': solo,
      'is-running': playing,
      'has-pin': !!item,
    }"
    :style="ambience"
    aria-label="Market Flow"
    @keydown.esc="dismiss($event)"
  >
    <div class="flow-head">
      <div class="flow-modes">
        <button
          v-for="[label, icon] in modes"
          :key="label"
          :aria-pressed="mode === label"
          @click="switchMode(label)"
        >
          <component :is="icon" :size="15" />{{ label }}
        </button>
      </div>
      <div class="flow-windows">
        <button v-for="d in windows" :key="d" :aria-pressed="d === days" @click="setDays(d)">
          {{ d === 1 ? '24H' : d + 'D' }}
        </button>
      </div>
      <button
        class="flow-info"
        data-hint="How to read Market Flow"
        aria-label="How to read Market Flow"
        :aria-expanded="help"
        @click="
          help = !help;
          selected = null;
          stop();
        "
      >
        <Info :size="16" />
      </button>
    </div>
    <div class="flow-sub" :class="{ 'focus-bar': solo && !replay }">
      <template v-if="replay">
        <button aria-label="Restart replay" @click="seek(0)"><SkipBack :size="13" /></button>
        <button :aria-label="playing ? 'Pause replay' : 'Play replay'" @click="play">
          <Pause v-if="playing" :size="14" /><Play v-else :size="14" />
        </button>
        <span class="play-time">≈ {{ displayTime }}</span>
        <button
          class="pace"
          :aria-label="'Replay speed ' + speed + '×'"
          data-hint="Replay speed"
          @click="speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1"
        >
          {{ speed }}×
        </button>
        <button class="latest" @click="switchMode(solo ? 'Focus' : 'Flow')">Exit replay</button>
      </template>
      <template v-else-if="mode === 'Focus' && main">
        <span class="flow-key" :style="{ '--key': main.color }"
          >{{ main.asset.symbol }} <strong>{{ pct(atWindow.primary) }}</strong></span
        >
        <template v-if="benchmark">
          <span class="flow-key second" :style="{ '--key': benchmark.color }"
            >{{ benchmark.symbol }} <strong>{{ pct(atWindow.secondary) }}</strong></span
          >
          <span class="key-caption">Return since first sample</span>
        </template>
        <span v-else class="key-caption"
          >Low {{ valueLabel(main.low) }} · High {{ valueLabel(main.high) }}</span
        >
        <label class="flow-pair" v-if="options.length">
          <GitCompareArrows :size="15" />
          <ChoiceMenu label="Compare with" :options="[['','Compare'],...options.map(a=>[a.id,a.symbol])]" v-model="compareId"

            @change="
              selected = null;
              hot = null;
            " />
        </label>
      </template>
      <template v-else>
        <ChoiceMenu label="Group flows by" :options="[['Volume',assets.some(a=>Number.isFinite(a.volume24h))?'Volume':'Default'],['Movers','Movers'],['Together','Correlation']]" v-model="order" @change="selected = null" />
        <span v-if="order === 'Together'">vs {{ active?.symbol }} · {{ days }}d returns</span>
        <span v-else
          >{{ lines.length }} of {{ assets.length }} · {{ days === 1 ? '24h' : days + 'd' }} change</span
        >
      </template>
      <span
        v-if="!replay && !solo"
        :data-hint="fetchedAt ? 'CoinGecko · ' + time(end) : 'Illustrative prices'"
        class="flow-now"
        :class="{ offline }"
        ><i />{{ modeLabel }}</span
      >
    </div>
    <div ref="plot" class="flow-plot">
      <div class="flow-depth" aria-hidden="true"><div class="lane-light"></div></div>
      <canvas
        ref="canvas"
        role="img"
        :aria-label="'Price paths by time. ' + insight"
        @wheel="zoom"
        @pointerdown="down"
        @pointerup="up"
        @pointermove="move"
        @pointercancel="
          drag = null;
          hot = null;
        "
        @pointerleave="hot = null"
      />
      <div v-if="!lines.length" class="flow-empty">Waiting for market data</div>
      <template v-if="mode === 'Focus' && main && main.high !== main.low">
        <small
          v-for="(v, j) in [main.high, main.low]"
          :key="j"
          class="flow-limit"
          :style="{ top: g.y(main, 0, v) + 'px' }"
          >{{ benchmark ? pct(change(v, main.values[0])) : valueLabel(v) }}</small
        >
      </template>
      <div
        v-if="hot || replay || item"
        class="flow-guide"
        :class="{ locked: !!item }"
        :style="{ left: g.x(guidePosition) + 'px' }"
      >
        <span v-if="hot" :style="{ transform: 'translateX(' + -position * 100 + '%)' }"
          >≈ {{ dateLabel(position) }}</span
        >
      </div>
      <span
        v-if="benchmark && !replay && guideValue(benchmark)"
        class="flow-dot peer-dot"
        :style="{
          '--track': benchmark.color,
          left: g.x(guidePosition) + 'px',
          top: g.y(main, 0, guideValue(benchmark)) + 'px',
        }"
      />
      <div class="return-key" v-if="benchmark && replay">
        <span :style="{ color: main.color }">{{ main.asset.symbol }} {{ pct(atWindow.primary) }}</span>
        <span :style="{ color: benchmark.color }">{{ benchmark.symbol }} {{ pct(atWindow.secondary) }}</span>
      </div>
      <template v-for="(l, i) in lines" :key="l.asset.id">
        <button
          class="flow-tag"
          :style="{ '--track': l.color, top: g.mid(i) + 'px' }"
          :data-hint="'Focus ' + l.asset.symbol"
          :aria-pressed="l.asset.id === active?.id"
          @click="
            choose(l);
            if (!replay) switchMode('Focus');
          "
        >
          <span
            ><img
              v-if="(images ?? icons)[l.asset.symbol]"
              alt=""
              :src="(images ?? icons)[l.asset.symbol]"
            /><i v-else />{{ l.asset.symbol }}</span
          >
          <strong v-if="hot || replay || item || mode === 'Focus'">{{ valueLabel(sample(l)) }}</strong>
          <strong v-else-if="order === 'Together'">{{
            l.asset.id === active?.id ? 'Reference' : l.corr === null ? 'No match' : 'r ' + l.corr.toFixed(2)
          }}</strong>
          <strong v-else>{{ pct(percent(l)) }}</strong>
        </button>
        <span
          v-if="!replay && sample(l, 1)"
          class="flow-beacon"
          :key="l.asset.id + end"
          :style="{ '--track': l.color, ...offsets(l, i, 1) }"
        />
        <span
          v-if="(hot || item) && guideValue(l)"
          class="flow-dot"
          :style="{ '--track': l.color, ...offsets(l, i, guidePosition, guideValue(l)) }"
        />
        <span
          v-if="l.values.length <= 1 || l.low === null"
          class="flow-empty"
          :style="{ top: g.mid(i) + 'px' }"
          >No price history</span
        >
        <button
          v-if="!replay && l.peak"
          class="flow-peak"
          :style="{ '--track': l.color, ...offsets(l, i, l.peak.index / (l.values.length - 1)) }"
          :aria-label="'Inspect ' + l.asset.symbol + ' move ' + pct(l.peak.delta)"
          @click="
            inspect(l, i, {
              fraction: l.peak.index / (l.values.length - 1),
              title: 'Largest interval move',
              delta: l.peak.delta,
            })
          "
        >
          <i />
        </button>
        <button
          v-if="!replay && activity(l)"
          class="flow-event"
          :style="{ '--track': l.color, ...offsets(l, i, 1) }"
          :aria-label="'Inspect ' + l.asset.symbol + ' signal !'"
          @click="inspect(l, i, { fraction: 1, title: eventName(activity(l)), event: activity(l) })"
        >
          !
        </button>
      </template>
      <button
        class="flow-entry"
        v-for="m in groups"
        :key="m.record.id"
        :aria-label="'Open ' + m.l.asset.symbol + ' ' + m.title + ' · ' + m.items.length"
        :style="{ left: g.x(m.fraction) + 'px', top: g.mid(m.i) + g.row * 0.33 + 'px' }"
        @click="inspect(m.l, m.i, m)"
      >
        <BookOpen :size="13" /><sup v-if="m.items.length > 1">{{ m.items.length }}</sup>
      </button>
      <div v-if="help" class="flow-note flow-help">
        <button class="dismiss" aria-label="Close guide" @click="help = false"><X :size="15" /></button>
        <b>Reading Market Flow</b>
        <p>
          Each lane scales to its own price range. Compare returns using the numbers on the right. Select a
          ticker to focus, or drag across time to replay.
        </p>
        <p>
          In Focus, choose Compare to add a dashed line. Both returns start at 0%. A gap of 1 pp means one
          percentage point.
        </p>
        <p>
          Line width ranks current 24h volume. Glow follows relative volume or absolute 24h change. Both
          describe the snapshot, even in replay.
        </p>
        <p>
          Diamonds mark the largest interval change before the latest quote. Books mark journal entries.
          Correlation uses paired log returns, with at least eight matching intervals.
        </p>
        <small
          >CoinGecko · 7d series. Sample times are approximate. The endpoint is the latest quoted
          price.</small
        >
      </div>
      <div
        v-else-if="item"
        class="flow-note flow-detail"
        tabindex="-1"
        :style="{ '--track': main?.color }"
        @keydown.left.prevent="stepSample(-1)"
        @keydown.right.prevent="stepSample(1)"
        :class="{
          opposite: width > 730 && item.fraction < 0.55,
          above:
            item.i >= lines.length / 2 ||
            (mode === 'Focus' && sample(item.l, item.fraction) < (item.l.high + item.l.low) / 2),
        }"
        role="region"
        aria-label="Flow evidence"
      >
        <button class="dismiss" aria-label="Close evidence" @click="closeEvidence"><X :size="15" /></button>
        <div class="pin-title">
          <i />{{ item.l.asset.symbol }} <span>{{ item.title }}</span>
        </div>
        <small class="pin-update" v-if="updated" role="status">New data available · Close to refresh</small>
        <p v-if="item.record">
          {{ time(item.record.at) }} · {{ item.record.side?.toUpperCase() }}
          {{ describeReceipt(item.record, prefs.voice) || valueLabel(item.record.price) }}
          <span v-if="profile"
            >@{{ item.record.owner }}
            {{
              item.record.owner === me?.handle && item.record.shared === false ? '· Private overlay' : ''
            }}</span
          >
        </p>
        <p v-else-if="item.event">
          {{ valueLabel(item.event.price) }} · {{ evidence(item.event) }} · detected
          {{ time(item.event.firstSeen) }}
        </p>
        <template v-else>
          <div class="pin-step">
            <button aria-label="Previous sample" :disabled="!movement.j" @click="stepSample(-1)">
              <ChevronLeft :size="14" />
            </button>
            <span aria-live="polite">≈ {{ dateLabel(item.fraction) }}</span>
            <button
              aria-label="Next sample"
              :disabled="movement.j >= item.l.values.length - 1"
              @click="stepSample(1)"
            >
              <ChevronRight :size="14" />
            </button>
          </div>
          <div class="pin-price" aria-live="polite">
            <small v-if="movement.previous">{{ valueLabel(movement.previous) }} → </small>
            <strong>{{ valueLabel(movement.current) }}</strong>
            <span v-if="movement.delta !== null" :class="{ negative: movement.delta < 0 }">{{
              pct(movement.delta)
            }}</span>
          </div>
          <div v-if="comparison" class="flow-compare">
            <span>{{ benchmark?.symbol || 'Peer mean' }} {{ pct(movement.mean) }}</span
            ><span>{{ comparison }}</span>
          </div>
        </template>
        <div class="flow-actions">
          <template v-if="item.record">
            <button v-if="point" aria-label="Previous entry" @click="point--">
              <ChevronLeft :size="15" />
            </button>
            <button v-if="!profile || item.record.shared === undefined" @click="showRecord(item.record)">
              Open record
            </button>
            <button v-if="point + 1 < selected.items.length" aria-label="Next entry" @click="point++">
              <ChevronRight :size="15" />
            </button>
          </template>
          <button v-else-if="!solo" @click="switchMode('Focus')">Focus</button>
          <button @click="switchMode('Replay', item.fraction)">Replay here</button>
          <button
            v-if="!profile && prefs.investigate && !item.record && (item.event || movement?.current)"
            class="ask-point"
            :data-hint="'Ask ' + prefs.name"
            @click="ask"
          >
            <MessageCircle :size="14" /> Ask
          </button>
          <button v-if="!profile && !replay && prefs.assist" @click="trade(item.l.asset.id)">
            <ArrowLeftRight :size="14" />Trade now
          </button>
        </div>
      </div>
    </div>
    <div class="flow-foot">
      <div class="flow-axis" :style="{ left: g.left + 'px', width: g.right - g.left + 'px' }">
        <input
          v-if="replay"
          type="range"
          aria-label="Replay position"
          :aria-valuetext="displayTime"
          :step="reduced ? 1 : 'any'"
          min="0"
          :max="steps"
          :value="reduced ? Math.round(cursor * steps) : cursor * steps"
          @pointerdown="stop"
          @keydown="navigateTimeline"
          @input="seek(+$event.target.value / steps, true)"
        />
        <span
          v-for="t in scaleTicks"
          :key="t"
          :style="{ left: t * 100 + '%', transform: 'translateX(' + -t * 100 + '%)' }"
          >{{ t === 1 ? 'Snapshot' : dateLabel(t, true) }}</span
        >
      </div>
      <small>≈ {{ days === 1 ? '24 hours' : days + ' days' }}</small>
    </div>
  </section>
</template>

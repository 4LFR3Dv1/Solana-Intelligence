import { METRIC_REFS, resolveMetric } from './context.mjs';

export const SCHEMA = 'si.investigation.v1';
const MAX_BLOCKS = 12;
const MAX_TEXT = 1200;
const MAX_COMMANDS = 4;

export class CompileError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

export function stripToJson(text) {
  if (typeof text !== 'string') throw new CompileError('not_text');
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) throw new CompileError('not_json', 'no JSON object found');
  return body.slice(start, end + 1);
}

const ALLOWED_COMMANDS = {
  focus_asset: (command, observation) => {
    if (command.symbol !== observation.symbol) throw new CompileError('command_symbol_mismatch');
    return { type: 'focus_asset', symbol: observation.symbol };
  },
  filter_market: (command) => {
    if (!['all', 'surge'].includes(command.filter)) throw new CompileError('command_filter_invalid');
    return { type: 'filter_market', filter: command.filter };
  },
  open_widget: (command) => {
    if (!['volume_surge', 'asset_evidence'].includes(command.widget)) throw new CompileError('command_widget_invalid');
    return { type: 'open_widget', widget: command.widget };
  },
};

const shortString = (value, max, code) => {
  if (typeof value !== 'string' || !value.trim()) throw new CompileError(code);
  const text = value.trim();
  if (text.length > max) throw new CompileError(code, `longer than ${max}`);
  return text;
};

export function compileInvestigation(raw, observation, { now = () => new Date().toISOString() } = {}) {
  if (!observation?.observationId) throw new CompileError('missing_observation');

  const doc = typeof raw === 'string'
    ? (() => {
        try {
          return JSON.parse(stripToJson(raw));
        } catch (error) {
          if (error instanceof CompileError) throw error;
          throw new CompileError('invalid_json', error.message.slice(0, 120));
        }
      })()
    : raw;
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new CompileError('not_object');
  if (doc.schema !== SCHEMA) throw new CompileError('schema_mismatch', String(doc.schema));
  if (doc.symbol !== observation.symbol) throw new CompileError('symbol_mismatch');

  const hypothesis = doc.hypothesis === undefined ? null : shortString(doc.hypothesis, 600, 'hypothesis_invalid');

  if (hypothesis && /\d/.test(hypothesis)) throw new CompileError('numeric_narrative');
  const inputBlocks = Array.isArray(doc.blocks) ? doc.blocks : [];
  if (!inputBlocks.length) throw new CompileError('blocks_missing');
  if (inputBlocks.length > MAX_BLOCKS) throw new CompileError('blocks_too_many');

  const seen = new Set();
  const blocks = inputBlocks.map((block, index) => {
    const id = shortString(block?.id ?? `b${index + 1}`, 32, 'block_id_invalid');
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new CompileError('block_id_invalid', id);
    if (seen.has(id)) throw new CompileError('block_id_duplicate', id);
    seen.add(id);

    if (block.type === 'text') {
      if (/\d/.test(block.content)) throw new CompileError('numeric_narrative');
      return { id, type: 'text', content: shortString(block.content, MAX_TEXT, 'text_invalid') };
    }

    if (block.type === 'metric') {
      const resolved = resolveMetric(observation, block.source_ref);
      if (!resolved) throw new CompileError('source_ref_unknown', String(block.source_ref));
      return {
        id,
        type: 'metric',
        source_ref: block.source_ref,
        source: resolved.source ?? null,
        label: resolved.label,
        unit: resolved.unit,
        value: resolved.value,
      };
    }

    if (block.type === 'chart') {
      if (block.source_ref !== 'obs:series') throw new CompileError('source_ref_unknown', String(block.source_ref));
      if (!observation.series?.length) throw new CompileError('series_empty');
      const variant = block.variant === 'line' ? 'line' : 'bar';
      return { id, type: 'chart', variant, source_ref: 'obs:series', source: '/coins/{id}/market_chart', x: 't', y: 'usd', points: observation.series };
    }

    throw new CompileError('block_type_unknown', String(block.type));
  });

  const inputCommands = Array.isArray(doc.commands) ? doc.commands : [];
  if (inputCommands.length > MAX_COMMANDS) throw new CompileError('commands_too_many');
  const commands = inputCommands.map(command => {
    const handler = ALLOWED_COMMANDS[command?.type];
    if (!Object.hasOwn(ALLOWED_COMMANDS,command?.type)) throw new CompileError('command_unknown', String(command?.type));
    return handler(command, observation);
  });

  return {
    schema: SCHEMA,
    symbol: observation.symbol,
    observationId: observation.observationId,
    fetchedAt: observation.fetchedAt,
    hypothesis,
    blocks,
    commands,
    compiledAt: now(),
    usedRefs: [...new Set(blocks.filter(b => b.source_ref).map(b => b.source_ref))],
    availableRefs: Object.keys(METRIC_REFS),
  };
}

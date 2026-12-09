import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { buildPrompt } from '../server/agent/investigate.mjs';
import { compileInvestigation } from '../server/agent/compile.mjs';
import { completeAgent } from '../server/agent.mjs';
import { appendRun } from '../server/agent/journal.mjs';

const dir = join(process.cwd(), '.si', 'runs');
const files = (await readdir(dir)).filter(f => f.endsWith('.jsonl')).sort();
const lines = (await readFile(join(dir, files.at(-1)), 'utf8')).trim().split('\n').reverse();
const record = lines.map(line => JSON.parse(line)).find(item => item.status === 'failed');
if (!record) {
  console.log(JSON.stringify({ status: 'nothing_to_recover' }));
  process.exit(0);
}

console.log(JSON.stringify({ recovering: record.runId, key: record.idempotencyKey }));
const prompt = buildPrompt(record.observation);
try {
  const completion = await completeAgent(prompt, {
    maxOutputTokens: 1600,
    idempotencyKey: record.idempotencyKey,
    timeoutMs: 90_000,
  });
  const document = compileInvestigation(completion.text, record.observation);
  const next = {
    ...record,
    status: 'completed',
    recovered: true,
    completedAt: new Date().toISOString(),
    responseId: completion.id,
    route: completion.route,
    principal: completion.principal,
    model: completion.model,
    usage: completion.usage,
    document,
  };
  delete next.error;
  const file = await appendRun(next);
  console.log(JSON.stringify({ status: 'recovered', runId: record.runId, recovered: completion.recovered, usage: completion.usage, file }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ status: 'failed', code: error.code ?? null, message: String(error.message ?? error) }, null, 2));
  process.exitCode = 1;
}

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function runsFor(symbol, owner) {
  const dir = process.env.SI_RUNS_PATH || join(process.cwd(), '.si', 'runs');
  try {
    const files = (await readdir(dir)).filter(name => name.endsWith('.jsonl')).sort().slice(-4);
    const runs = [];
    for (const file of files) {
      const lines = (await readFile(join(dir, file), 'utf8')).trim().split('\n');
      for (const line of lines) {
        try {
          const record = JSON.parse(line);
          if (!owner || record.owner !== owner) continue;
          if ((record.symbol || '').toUpperCase() !== symbol.toUpperCase()) continue;
          runs.push({
            runId: record.runId,
            kind: record.kind ?? 'investigation',
            status: record.status,
            startedAt: record.startedAt ?? record.completedAt ?? null,
            completedAt: record.completedAt ?? null,
            usage: record.usage ?? null,
            model: record.model ?? null,
            hypothesis: record.document?.hypothesis?.slice(0, 140) ?? null,
            error: record.error ?? null,
          });
        } catch { /* skip malformed line */ }
      }
    }
    return runs
      .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
      .slice(0, 12);
  } catch {
    return [];
  }
}

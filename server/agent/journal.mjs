import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const RUNS_DIR = process.env.SI_RUNS_PATH || join(process.cwd(), '.si', 'runs');

export async function appendRun(record) {
  await mkdir(RUNS_DIR, { recursive: true, mode: 0o700 });
  const day = new Date().toISOString().slice(0, 10);
  const file = join(RUNS_DIR, `${day}.jsonl`);
  await appendFile(file, `${JSON.stringify(record)}\n`, { mode: 0o600 });
  return file;
}

export const runsDir = RUNS_DIR;

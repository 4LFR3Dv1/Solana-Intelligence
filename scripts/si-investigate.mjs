import { investigate } from '../server/agent/investigate.mjs';

const symbol = (process.argv[2] || 'JUP').toUpperCase();
try {
  const result = await investigate(symbol);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'failed', code: error.code ?? null, message: String(error.message ?? error) }, null, 2));
  process.exitCode = 1;
}

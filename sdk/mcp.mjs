import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';

const origin = new URL(process.env.SI_API_ORIGIN || 'http://127.0.0.1:4173');
if (
  origin.protocol !== 'https:' &&
  !(origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))
)
  throw Error('Use HTTPS or a loopback API');
const api = origin.origin + '/api/x402/v1/';
const server = new McpServer({ name: 'solana-intelligence', version: '1.0.0' });
const output = (value, isError = false) => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
  isError,
});
async function read(path) {
  const response = await fetch(api + path, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  return output(await response.json(), !response.ok);
}
for (const [path, description] of [
  ['services', 'List available x402 research services and prices in micro-USDC (1,000,000 per USDC). Use si_preview for an asset-specific offer.'],
  ['explorer', 'List finalized Solana receipts explicitly published by payers. Private transactions and pending payments are excluded.'],
]) {
  server.registerTool('si_' + path, { description, annotations: { readOnlyHint: true } }, () => read(path));
}
const coin = z.string().regex(/^[a-z0-9_-]{1,100}$/);
server.registerTool(
  'si_network',
  {
    description: 'Search public creator strategies by creator, ticker or rule. Returns listings with prices in micro-USDC. Use a listing ID with si_preview to check an offer.',
    inputSchema: {
      q: z.string().max(64).default('').describe('Creator, ticker or rule to find. Leave empty to browse.'),
      offset: z.number().int().min(0).max(1000000).default(0).describe('Number of listings to skip, starting at zero.'),
    },
    annotations: { readOnlyHint: true },
  },
  ({ q, offset }) => read('network?' + new URLSearchParams({ q, offset: String(offset) })),
);
server.registerTool(
  'si_preview',
  {
    description:
      'Check availability and price for a CoinGecko asset ID. This creates a disposable unsigned quote. Use the TypeScript SDK for approval and purchase.',
    inputSchema: {
      service: z.union([
        z.enum(['investigations', 'risk', 'liquidity', 'correlation']),
        z.string().regex(/^network\/[0-9a-f-]{36}$/),
      ]).describe('Built-in service name or network/ followed by a public listing UUID.'),
      coin: coin.describe('Exact CoinGecko ID such as solana.'),
      peer: coin.optional().describe('Second, distinct CoinGecko ID for correlation only.'),
    },
    annotations: { destructiveHint: false },
  },
  async ({ service, ...input }) => {
    const r = await fetch(api + service, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomBytes(32).toString('hex') },
      body: JSON.stringify(input),
    });
    if (r.status === 200 && service.startsWith('network/')) {
      const data = await r.json();
      if (data.status === 'free') return output({ ...data, charged: false });
    }
    if (r.status !== 402) return output({ status: r.status, message: 'No offer available' }, true);
    const { expires, asOf } = await r.json();
    const { accepts } = JSON.parse(Buffer.from(r.headers.get('payment-required'), 'base64').toString());
    const { amount, network, asset, payTo } = accepts[0];
    return output({
      service,
      ...input,
      expires,
      asOf,
      amount,
      network,
      asset,
      payTo,
      unit: 'micro-USDC',
      charged: false,
    });
  },
);
await server.connect(new StdioServerTransport());

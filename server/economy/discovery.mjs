import bs58 from 'bs58';
import { check } from '../space.mjs';
import { signedBy, validSignature } from './solana.mjs';
import { catalog } from './intelligence.mjs';

export function publicReceipts(s) {
  s.db.exec(`CREATE TABLE IF NOT EXISTS receipt_consent(
    order_id TEXT PRIMARY KEY REFERENCES service_orders(id),
    revision INTEGER NOT NULL, published INTEGER NOT NULL, proof TEXT, updated INTEGER NOT NULL)`);
  function policy(row) {
    const current = s.one('SELECT revision,published FROM receipt_consent WHERE order_id=?', row.id);
    const revision = current?.revision ?? 0;
    return {
      revision,
      published: !!current?.published,
      statement: [
        'Solana Intelligence receipt publication',
        row.offer.resource.url,
        'Order ' + row.id,
        'Network ' + row.receipt.network,
        'Transaction ' + row.receipt.transaction,
        'Publish this service, amount, time and transaction on the public Explorer.',
        'The transaction reveals wallet addresses. No transfer is authorized.',
        'Revision ' + revision,
      ].join('\n'),
    };
  }
  function change(row, input) {
    check(row?.state === 'delivered' && input?.id === row.id, 'Receipt unavailable', 404);
    return s.atomic(() => {
      const current = policy(row);
      check(
        typeof input.publish === 'boolean' && input.revision === current.revision,
        'Receipt changed',
        409,
      );
      if (input.publish)
        check(
          validSignature(input.signature) &&
            signedBy(Buffer.from(current.statement), row.receipt.payer, bs58.decode(input.signature)),
          'Payer consent required',
          403,
        );
      s.run(
        `INSERT INTO receipt_consent(order_id,revision,published,proof,updated)
        VALUES(?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET revision=excluded.revision,
        published=excluded.published,proof=excluded.proof,updated=excluded.updated`,
        row.id,
        current.revision + 1,
        Number(input.publish),
        input.publish ? input.signature : null,
        Date.now(),
      );
      return policy(row);
    });
  }
  function list() {
    const source = `FROM receipt_consent c JOIN service_orders o ON o.id=c.order_id
      JOIN service_ledger l ON l.order_id=c.order_id AND l.event='settled'
      WHERE c.published=1 AND o.state='delivered' AND l.chain_tx=o.signature`;
    const totals = s.many(`SELECT json_extract(o.receipt,'$.network') AS network, count(*) AS count,
      CAST(sum(CAST(json_extract(o.receipt,'$.amount') AS INTEGER)) AS TEXT) AS amount ${source} GROUP BY network`);
    const receipts = s.many(`SELECT o.service,l.at,l.chain_tx AS transactionId,
      json_extract(o.receipt,'$.network') AS network,json_extract(o.receipt,'$.amount') AS amount,
      json_extract(o.receipt,'$.slot') AS slot ${source} ORDER BY l.seq DESC LIMIT 50`);
    return { currency: 'USDC', decimals: 6, totals, receipts };
  }
  return { policy, change, list };
}

const reply = (description, header) => ({
  description,
  ...(header ? { headers: { [header]: { schema: { type: 'string' } } } } : {}),
  content: { 'application/json': { schema: { type: 'object' } } },
});
const key = {
  in: 'header',
  name: 'Idempotency-Key',
  required: true,
  description: 'Private bearer recovery key. Generate 32 random bytes once per purchase.',
  schema: { type: 'string', pattern: '^[0-9a-f]{64}$' },
};
const jsonBody = (properties, required) => ({
  required: true,
  content: {
    'application/json': { schema: { type: 'object', properties, required, additionalProperties: false } },
  },
});
const path = '/api/x402/v1/';
export function spec() {
  const paths = {};
  for (const [service, item] of Object.entries(catalog)) {
    const fields = Object.fromEntries(
      item.requires.map((k) => [
        k,
        { type: 'string', pattern: '^[a-z0-9_-]{1,100}$', description: 'CoinGecko asset ID' },
      ]),
    );
    paths[path + service] = {
      post: {
        summary: item.name,
        operationId: service,
        'x-price-micro-usdc': item.amount,
        parameters: [
          key,
          {
            in: 'header',
            name: 'PAYMENT-SIGNATURE',
            required: false,
            schema: { type: 'string' },
            description: 'Base64 x402 v2 exact Solana payment payload, only after approval.',
          },
        ],
        requestBody: jsonBody(fields, item.requires),
        responses: {
          200: reply('Verified payment and frozen report', 'PAYMENT-RESPONSE'),
          202: reply('Awaiting independent confirmation. Retry without signing.', 'Retry-After'),
          402: reply('Quote and report hash', 'PAYMENT-REQUIRED'),
          409: reply('Key conflict or insufficient data'),
          410: reply('Offer expired'),
          503: reply('Provider unavailable or sales disabled'),
          default: reply('Request rejected'),
        },
      },
    };
  }
  for (const [id, title] of [
    ['services', 'Discover services and prices'],
    ['explorer', 'List consented finalized receipts'],
  ])
    paths[path + id] = { get: { summary: title, operationId: id, responses: { 200: reply(title) } } };
  paths[path + 'network'] = {
    get: {
      summary: 'Discover published creator strategies',
      operationId: 'network',
      parameters: [
        { name: 'q', in: 'query', schema: { type: 'string', maxLength: 64 } },
        { name: 'id', in: 'query', schema: { type: 'string', format: 'uuid' } },
        { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 1000000 } },
      ],
      responses: { 200: reply('Listings, amounts in micro-USDC, availability, and next offset') },
    },
  };
  const base = paths[path + 'investigations'].post;
  paths[path + 'network/{id}'] = {
    post: {
      summary: 'Run a creator strategy for its listed asset',
      operationId: 'runStrategy',
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ...base.parameters,
      ],
      requestBody: base.requestBody,
      responses: {
        ...base.responses,
        200: reply('Free result or paid delivery with PAYMENT-RESPONSE'),
        404: reply('Listing withdrawn'),
      },
    },
  };
  paths[path + 'publication'] = {
    post: {
      summary: 'Publish with payer consent or withdraw a receipt',
      parameters: [key],
      requestBody: jsonBody(
        {
          id: { type: 'string', format: 'uuid' },
          revision: { type: 'integer', minimum: 0 },
          publish: { type: 'boolean' },
          signature: {
            type: 'string',
            description:
              'For publication only. Base58 Ed25519 signature of the exact UTF-8 publication.statement from delivery.',
          },
        },
        ['id', 'revision', 'publish'],
      ),
      responses: { 200: reply('Current policy'), default: reply('Invalid or stale authorization') },
    },
  };
  return { openapi: '3.1.0', info: { title: 'Solana Intelligence', version: '1.0.0' }, paths };
}

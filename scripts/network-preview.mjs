import { randomBytes } from 'node:crypto';
const origin = new URL(process.env.SI_API_ORIGIN || 'http://127.0.0.1:4173');
if (
  origin.protocol !== 'https:' &&
  !(origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))
)
  throw Error('Use HTTPS or a loopback server');
const url = origin.origin + '/api/x402/v1/network';
const options = { redirect: 'error', signal: AbortSignal.timeout(25000) };
let offset = 0,
  free;
do {
  const response = await fetch(url + '?offset=' + offset, options);
  if (!response.ok) throw Error('Network unavailable');
  const page = await response.json();
  free = page.listings.find((s) => s.amount === '0' && s.available);
  if (page.next === null) break;
  if (!Number.isSafeInteger(page.next) || page.next <= offset) throw Error('Invalid cursor');
  offset = page.next;
} while (!free);
if (!free) {
  console.log('No free listing yet. Publish a free strategy under Network to try this example.');
} else {
  if (!/^[0-9a-f-]{36}$/.test(free.id)) throw Error('Invalid listing ID');
  const r = await fetch(url + '/' + free.id, {
    ...options,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomBytes(32).toString('hex') },
    body: JSON.stringify({ coin: free.coin }),
  });
  const result = await r.json();
  if (
    !r.ok ||
    result.status !== 'free' ||
    result.report?.service !== 'network/' + free.id ||
    result.report.coin !== free.coin
  )
    throw Error('Free listing changed or unavailable');
  console.log(JSON.stringify(result.report, null, 2));
}

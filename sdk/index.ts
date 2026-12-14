import { createHash, randomBytes } from 'node:crypto';
import { x402Client } from '@x402/core/client';
import {
  decodePaymentRequiredHeader,
  decodePaymentResponseHeader,
  encodePaymentSignatureHeader,
} from '@x402/core/http';
import { ExactSvmScheme } from '@x402/svm/exact/client';
import {
  SOLANA_DEVNET_CAIP2,
  SOLANA_MAINNET_CAIP2,
  USDC_DEVNET_ADDRESS,
  USDC_MAINNET_ADDRESS,
} from '@x402/svm';
import { isAddress } from '@solana/kit';

export type Order = (
  | { service: 'investigations' | 'risk' | 'liquidity'; coin: string }
  | { service: 'correlation'; coin: string; peer: string }
  | { service: `network/${string}`; coin: string }
) & { key: string };
export type Config = {
  origin: string;
  cluster: 'devnet' | 'mainnet';
  recipient: string;
  rpcUrl: string;
  signer: ConstructorParameters<typeof ExactSvmScheme>[0];
  maxMicroUSDC: bigint;
};
export type Review = {
  id: string;
  service: string;
  coin: string;
  peer?: string;
  amount: string;
  network: string;
  payTo: string;
  reportHash: string;
  expires: number;
};
export type Delivery = {
  status: 'delivered';
  id: string;
  publication: { revision: number; published: boolean; statement: string };
  report: {
    version: number;
    coin: string;
    symbol: string;
    service: string;
    asOf: string;
    findings: Record<string, unknown>;
    strategy?: {
      owner: string;
      agent: string;
      name: string;
      rule: string;
      value: number;
      unit: string;
      threshold: number;
      met: boolean;
    };
    sources: unknown[];
    limitations: string[];
  };
  receipt: {
    transaction: string;
    amount: string;
    network: string;
    asset: string;
    payTo: string;
    payer: string;
    reportHash: string;
    slot: number;
  };
};
type Pending = { status: 'settlement_pending'; id: string };
const clusters = {
  devnet: { network: SOLANA_DEVNET_CAIP2, mint: USDC_DEVNET_ADDRESS },
  mainnet: { network: SOLANA_MAINNET_CAIP2, mint: USDC_MAINNET_ADDRESS },
};
function endpoint(input: string) {
  const u = new URL(input);
  if (
    u.username ||
    u.password ||
    !(
      u.protocol === 'https:' ||
      (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname))
    )
  )
    throw Error('Use HTTPS or a local test server');
  return u;
}
export const recoveryKey = () => randomBytes(32).toString('hex');

export function intelligence(config: Config) {
  const { signer, recipient, maxMicroUSDC } = config;
  if (!isAddress(recipient) || typeof maxMicroUSDC !== 'bigint' || maxMicroUSDC < 0n)
    throw Error('Invalid purchase policy');
  const { network, mint } = clusters[config.cluster];
  const base = endpoint(config.origin).origin + '/api/x402/v1/';
  const client = new x402Client().register(
    network as `solana:${string}`,
    new ExactSvmScheme(signer, {
      rpcUrl: endpoint(config.rpcUrl).href,
      transactionVersions: [0],
    }),
  );
  const allowed = (amount: string) => /^[1-9][0-9]{0,15}$/.test(amount) && BigInt(amount) <= maxMicroUSDC;
  async function services() {
    const r = await fetch(base + 'services', { redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw Error('Catalog unavailable');
    return r.json();
  }
  async function networkServices(q = '', offset = 0) {
    const r = await fetch(base + 'network?' + new URLSearchParams({ q, offset: String(offset) }), {
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw Error('Network unavailable');
    return r.json();
  }
  async function request(
    order: Order,
    approve?: (offer: Readonly<Review>) => Promise<boolean>,
  ): Promise<
    Delivery | Pending | { status: 'quoted'; review: Review } | { status: 'free'; report: Delivery['report'] }
  > {
    const { service, key, ...params } = order;
    if (
      (!['investigations', 'risk', 'correlation', 'liquidity'].includes(service) &&
        !/^network\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(service)) ||
      !/^[a-f0-9]{64}$/.test(key)
    )
      throw Error('Invalid service or key');
    const url = base + service;
    const send = (signature?: string) =>
      fetch(url, {
        redirect: 'error',
        method: 'POST',
        signal: AbortSignal.timeout(45000),
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
          ...(signature ? { 'PAYMENT-SIGNATURE': signature } : {}),
        },
        body: JSON.stringify(params),
      });
    let r = await send();
    let review: Review | undefined;
    if (r.status === 402) {
      const offer = decodePaymentRequiredHeader(r.headers.get('payment-required') ?? '');
      const req = offer.accepts[0];
      const details = await r.json();
      if (
        offer.x402Version !== 2 ||
        offer.resource.url !== url ||
        offer.accepts.length !== 1 ||
        req.scheme !== 'exact' ||
        req.network !== network ||
        req.payTo !== recipient ||
        req.asset !== mint ||
        !allowed(req.amount) ||
        typeof req.extra?.feePayer !== 'string' ||
        !isAddress(req.extra.feePayer) ||
        typeof req.extra?.memo !== 'string' ||
        !/^si:[0-9a-f]{64}$/.test(req.extra.memo) ||
        Object.keys(req.extra).some((k) => !['feePayer', 'memo', 'transactionVersions'].includes(k)) ||
        JSON.stringify(req.extra.transactionVersions) !== '[0]' ||
        !Number.isSafeInteger(details.expires) ||
        details.expires <= Date.now() ||
        !/^[0-9a-f]{64}$/.test(details.reportHash)
      )
        throw Error('Unacceptable payment terms');
      review = Object.freeze({
        ...params,
        service,
        id: details.id,
        network,
        payTo: recipient,
        amount: req.amount,
        expires: details.expires,
        reportHash: details.reportHash,
      });
      if (!approve || (await approve(review)) !== true) return { status: 'quoted', review };
      if (Date.now() >= review.expires) throw Error('Offer expired');
      const signed = await client.createPaymentPayload(offer);
      if (Date.now() >= review.expires) throw Error('Offer expired before submission');
      r = await send(encodePaymentSignatureHeader(signed));
    }
    if (r.status === 202) return { status: 'settlement_pending', id: (await r.json()).id };
    if (r.status !== 200) throw Error('Service returned HTTP ' + r.status);
    const result = (await r.json()) as Delivery | { status: 'free'; report: Delivery['report'] };
    if (result.status === 'free') {
      if (
        review ||
        !service.startsWith('network/') ||
        result.report?.coin !== params.coin ||
        result.report?.service !== service ||
        !result.report.strategy
      )
        throw Error('Unexpected free report');
      return result;
    }
    const payment = decodePaymentResponseHeader(r.headers.get('payment-response') ?? '');
    const { report, receipt } = result;
    if (
      result.status !== 'delivered' ||
      !payment.success ||
      payment.network !== network ||
      payment.transaction !== receipt.transaction ||
      receipt.payer !== signer.address ||
      receipt.network !== network ||
      receipt.asset !== mint ||
      receipt.payTo !== recipient ||
      !allowed(receipt.amount) ||
      report.coin !== params.coin ||
      report.service !== service ||
      (review &&
        (result.id !== review.id ||
          receipt.reportHash !== review.reportHash ||
          receipt.amount !== review.amount)) ||
      createHash('sha256').update(JSON.stringify(report)).digest('hex') !== receipt.reportHash
    )
      throw Error('Receipt or report mismatch');
    return result;
  }
  return { services, networkServices, request };
}

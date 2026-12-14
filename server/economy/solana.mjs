import { createPublicKey, verify } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import bs58 from 'bs58';
import {
  getAddressEncoder,
  getCompiledTransactionMessageDecoder,
  getProgramDerivedAddress,
  getTransactionDecoder,
  isAddress,
} from '@solana/kit';
import { HTTPFacilitatorClient } from '@x402/core/http';
import {
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  COMPUTE_BUDGET_PROGRAM_ADDRESS,
  MEMO_PROGRAM_ADDRESS,
  TOKEN_PROGRAM_ADDRESS,
  SOLANA_DEVNET_CAIP2,
  SOLANA_MAINNET_CAIP2,
  USDC_DEVNET_ADDRESS,
  USDC_MAINNET_ADDRESS,
  DEFAULT_MAX_COMPUTE_UNITS,
  MAX_COMPUTE_UNIT_PRICE_MICROLAMPORTS,
} from '@x402/svm';
import { check } from '../space.mjs';
import { digest } from './intelligence.mjs';

const encode = getAddressEncoder();
export const networks = {
  devnet: { network: SOLANA_DEVNET_CAIP2, asset: USDC_DEVNET_ADDRESS },
  mainnet: { network: SOLANA_MAINNET_CAIP2, asset: USDC_MAINNET_ADDRESS },
};
export function validSignature(tx) {
  return typeof tx === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(tx) && bs58.decode(tx).length === 64;
}
export async function tokenAccount(owner, mint) {
  const [ata] = await getProgramDerivedAddress({
    programAddress: ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
    seeds: [owner, TOKEN_PROGRAM_ADDRESS, mint].map((a) => encode.encode(a)),
  });
  return ata;
}
// The four-instruction profile requires an existing receiver ATA. No wallet can
// silently add account creation costs to an accepted service price.
export async function checkRecipient(config, owner) {
  const account = await tokenAccount(owner, config.asset);
  const [genesis, response] = await Promise.all([
    config.rpc('getGenesisHash', []),
    config.rpc('getAccountInfo', [account, { encoding: 'base64', commitment: 'finalized' }]),
  ]);
  const row = response?.value;
  const data = Buffer.from(row?.data?.[0] ?? '', 'base64');
  check(
    typeof genesis === 'string' &&
      'solana:' + genesis.slice(0, 32) === config.network &&
      row?.owner === TOKEN_PROGRAM_ADDRESS &&
      data.length === 165 &&
      data[108] === 1 &&
      bs58.encode(data.subarray(0, 32)) === config.asset &&
      bs58.encode(data.subarray(32, 64)) === owner,
    'A verified USDC token account is required to receive payments.',
    409,
  );
}
export function signedBy(message, key, signature) {
  const ed = createPublicKey({
    format: 'der',
    type: 'spki',
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), bs58.decode(key)]),
  });
  return signature && verify(null, message, ed, signature);
}

// The seller accepts a deliberately narrow x402 v2 profile: one checked USDC
// transfer from a standard wallet, with a seller memo binding the exact order.
export async function inspectPayment(payload, offer, { unsignedFor, randomMemo = false } = {}) {
  const req = offer.accepts[0];
  check(
    payload?.x402Version === 2 &&
      isDeepStrictEqual(payload.accepted, req) &&
      payload.resource?.url === offer.resource.url,
    'Offer mismatch',
    409,
  );
  const wire = payload.payload?.transaction;
  check(typeof wire === 'string' && wire.length <= 1644, 'Invalid payment transaction');
  try {
    const bytes = Buffer.from(wire, 'base64');
    check(bytes.length <= 1232 && bytes.toString('base64') === wire);
    const tx = getTransactionDecoder().decode(bytes);
    const m = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
    const [sponsor, payer] = m.staticAccounts;
    check(
      m.version === 0 &&
        !m.addressTableLookups?.length &&
        m.header.numSignerAccounts === 2 &&
        sponsor === req.extra.feePayer &&
        !tx.signatures[sponsor] &&
        payer !== req.payTo &&
        payer !== sponsor,
    );
    if (unsignedFor) check(payer === unsignedFor && !tx.signatures[payer]);
    else check(signedBy(tx.messageBytes, payer, tx.signatures[payer]));
    const ops = m.instructions.map((ix) => ({
      program: m.staticAccounts[ix.programAddressIndex],
      keys: Array.from(ix.accountIndices ?? [], (i) => m.staticAccounts[i]),
      data: Buffer.from(ix.data ?? []),
    }));
    check(ops.length === 4);
    const [limit, price, transfer, memo] = ops;
    check([limit, price].every((ix) => ix.program === COMPUTE_BUDGET_PROGRAM_ADDRESS && !ix.keys.length));
    check(
      limit.data.length === 5 &&
        limit.data[0] === 2 &&
        limit.data.readUInt32LE(1) <= DEFAULT_MAX_COMPUTE_UNITS,
    );
    check(
      price.data.length === 9 &&
        price.data[0] === 3 &&
        price.data.readBigUInt64LE(1) <= BigInt(MAX_COMPUTE_UNIT_PRICE_MICROLAMPORTS),
    );
    const source = await tokenAccount(payer, req.asset),
      destination = await tokenAccount(req.payTo, req.asset);
    check(
      transfer.program === TOKEN_PROGRAM_ADDRESS &&
        isDeepStrictEqual(transfer.keys, [source, req.asset, destination, payer]),
    );
    check(
      transfer.data.length === 10 &&
        transfer.data[0] === 12 &&
        transfer.data[9] === 6 &&
        transfer.data.readBigUInt64LE(1) === BigInt(req.amount),
    );
    check(memo.program === MEMO_PROGRAM_ADDRESS && !memo.keys.length);
    if (randomMemo) check(/^[a-f0-9]{32}$/.test(memo.data.toString()));
    else check(memo.data.equals(Buffer.from(req.extra.memo)));
    return {
      payer,
      memo: memo.data.toString(),
      message: digest(tx.messageBytes),
      source: m.staticAccounts.indexOf(source),
      destination: m.staticAccounts.indexOf(destination),
    };
  } catch {
    check(false, 'Invalid signed payment for this offer', 400);
  }
}

export async function reconcilePayment(rpc, row) {
  const { offer, proof } = row;
  const req = offer.accepts[0];
  const genesis = await rpc('getGenesisHash', []);
  check(
    typeof genesis === 'string' && 'solana:' + genesis.slice(0, 32) === req.network,
    'Wrong settlement network',
    503,
  );
  const candidates = row.signature
    ? [row.signature]
    : (await rpc('getSignaturesForAddress', [proof.payer, { limit: 100, commitment: 'finalized' }]))
        .filter((entry) => !entry.err && entry.memo?.endsWith(proof.memo))
        .slice(0, 5)
        .map((entry) => entry.signature);
  for (const sig of candidates) {
    if (!validSignature(sig)) continue;
    const hit = await rpc('getTransaction', [
      sig,
      { encoding: 'base64', commitment: 'finalized', maxSupportedTransactionVersion: 0 },
    ]);
    if (!hit || hit.meta?.err !== null || !Number.isSafeInteger(hit.slot)) continue;
    const tx = getTransactionDecoder().decode(Buffer.from(hit.transaction[0], 'base64'));
    if (digest(tx.messageBytes) !== proof.message || bs58.encode(tx.signatures[req.extra.feePayer]) !== sig)
      continue;
    if (![proof.payer, req.extra.feePayer].every((key) => signedBy(tx.messageBytes, key, tx.signatures[key])))
      continue;
    function delta(index, owner) {
      const balances = [hit.meta.preTokenBalances, hit.meta.postTokenBalances].map((set) =>
        set?.find(
          (b) =>
            b.accountIndex === index &&
            b.mint === req.asset &&
            b.owner === owner &&
            b.uiTokenAmount.decimals === 6,
        ),
      );
      if (balances.some((b) => !b)) return null;
      return BigInt(balances[1].uiTokenAmount.amount) - BigInt(balances[0].uiTokenAmount.amount);
    }
    if (
      delta(proof.source, proof.payer) !== -BigInt(req.amount) ||
      delta(proof.destination, req.payTo) !== BigInt(req.amount)
    )
      continue;
    return {
      transaction: sig,
      slot: hit.slot,
      network: req.network,
      payer: proof.payer,
      amount: req.amount,
      asset: req.asset,
      payTo: req.payTo,
    };
  }
  return null;
}

export function fromEnvironment(env = process.env) {
  const mode = env.SI_X402_NETWORK;
  if (!mode || mode === 'off') return null;
  check(Object.hasOwn(networks, mode), 'Invalid SI_X402_NETWORK');
  const payTo = env.SI_X402_RECIPIENT;
  const origin = new URL(env.SI_X402_ORIGIN);
  const facilitator = new URL(env.SI_X402_FACILITATOR);
  const endpoint = new URL(env.SI_X402_RPC);
  check(
    isAddress(payTo) &&
      [facilitator, endpoint, origin].every(
        (url) => url.protocol === 'https:' && !url.username && !url.password,
      ),
    'Invalid x402 configuration',
  );
  const auth = env.SI_X402_FACILITATOR_TOKEN;
  const headers = { Authorization: 'Bearer ' + auth };
  const client = new HTTPFacilitatorClient({
    url: facilitator.href.replace(/\/$/, ''),
    timeoutMs: 12000,
    ...(auth
      ? { createAuthHeaders: async () => ({ verify: headers, settle: headers, supported: headers }) }
      : {}),
  });
  return {
    ...networks[mode],
    origin: origin.origin,
    payTo,
    client,
    rpcUrl: endpoint.href,
    rpc: solanaRpc(endpoint),
  };
}

export function solanaRpc(endpoint) {
  return async (method, params) => {
    const response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    const body = await response.json();
    if (!response.ok || body.error) throw Error('Settlement observation unavailable');
    return body.result;
  };
}

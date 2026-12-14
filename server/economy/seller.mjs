import { randomUUID } from 'node:crypto';
import { creatorNetwork, networkPath } from './network.mjs';
import { networkCheckout } from './checkout.mjs';
import { isAddress } from '@solana/kit';
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from '@x402/core/http';
import { check } from '../space.mjs';
import { catalog, digest, investigate, parameters } from './intelligence.mjs';
import { publicReceipts, spec } from './discovery.mjs';
import {
  fromEnvironment,
  inspectPayment,
  reconcilePayment,
  validSignature,
  checkRecipient,
} from './solana.mjs';

const prefix = '/api/x402/v1/';
const RETRY = { 'Retry-After': '5' };
const pending = (id) => ({
  status: 202,
  headers: RETRY,
  body: {
    id,
    status: 'settlement_pending',
    next: 'Retry the same request and Idempotency-Key without another signature.',
  },
});
const decode = (row) =>
  row && {
    ...row,
    offer: JSON.parse(row.offer),
    proof: JSON.parse(row.proof),
    receipt: JSON.parse(row.receipt),
  };

export function economyApi({
  space: s,
  snapshot,
  liquidityOf,
  throttle,
  config = fromEnvironment(),
  clock = Date.now,
}) {
  s.db.exec(`
    CREATE TABLE IF NOT EXISTS service_orders (
      id TEXT PRIMARY KEY, recovery TEXT UNIQUE NOT NULL, request_hash TEXT NOT NULL,
      service TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('quoted','pending','delivered','expired')),
      offer TEXT NOT NULL, report TEXT, proof TEXT, message_hash TEXT UNIQUE,
      signature TEXT, receipt TEXT);
    CREATE TABLE IF NOT EXISTS service_ledger (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL REFERENCES service_orders(id),
      event TEXT NOT NULL, at INTEGER NOT NULL, chain_tx TEXT UNIQUE,
      UNIQUE(order_id,event));
    CREATE INDEX IF NOT EXISTS service_expiry ON service_orders(state,expires);
  `);
  const publication = publicReceipts(s);
  const networkMarket = creatorNetwork({ space: s, config, snapshot, liquidityOf, clock });
  function record(id, event, tx = null) {
    s.run('INSERT INTO service_ledger(order_id,event,at,chain_tx) VALUES(?,?,?,?)', id, event, clock(), tx);
  }
  function lookup(recovery) {
    return decode(s.one('SELECT * FROM service_orders WHERE recovery=?', recovery));
  }
  function services() {
    return {
      version: 1,
      x402Version: 2,
      network: config?.network ?? null,
      enabled: !!config,
      currency: 'USDC',
      decimals: 6,
      services: Object.entries(catalog).map(([id, item]) => ({
        id,
        ...item,
        method: 'POST',
        path: prefix + id,
      })),
    };
  }
  async function quote(service, body, key, hash, listing, customer) {
    check(config, 'Paid services disabled', 503);
    const { client, network, asset, origin } = config;
    const payTo = listing?.recipient ?? config.payTo;
    await checkRecipient(config, payTo);
    const supported = await client.getSupported();
    const kind = supported.kinds.find(
      (k) =>
        k.x402Version === 2 &&
        k.scheme === 'exact' &&
        k.network === network &&
        (k.extra?.transactionVersions ?? [0]).includes(0),
    );
    const feePayer = kind?.extra?.feePayer;
    check(
      typeof feePayer === 'string' && isAddress(feePayer) && feePayer !== payTo,
      'No compatible Solana facilitator',
      503,
    );
    // Prepare and freeze the contracted output before offering it for payment.
    const report = JSON.stringify(
      listing
        ? await networkMarket.run(listing)
        : await investigate(service, body, { snapshot, liquidityOf, clock }),
    );
    const id = randomUUID(),
      created = clock(),
      expires = created + 90000;
    const resource = {
      url: origin + prefix + service,
      description: listing ? 'Strategy by @' + listing.owner : catalog[service].name,
      mimeType: 'application/json',
    };
    const extra = {
      feePayer,
      transactionVersions: [0],
      memo: 'si:' + digest([id, hash, digest(report), expires].join(':')),
    };
    const offer = {
      x402Version: 2,
      resource,
      accepts: [
        {
          scheme: 'exact',
          network,
          asset,
          payTo,
          amount: listing ? String(listing.amount) : catalog[service].amount,
          maxTimeoutSeconds: 90,
          extra,
        },
      ],
    };
    return s.atomic(() => {
      if (!lookup(key)) {
        if (listing) networkMarket.get(listing.id);
        s.run(
          `INSERT INTO service_orders(id,recovery,request_hash,service,created,expires,state,offer,report)
          VALUES(?,?,?,?,?,?,'quoted',?,?)`,
          id,
          key,
          hash,
          service,
          created,
          expires,
          JSON.stringify(offer),
          report,
        );
        record(id, 'quoted');
        if (listing) {
          const binding = customer ? networkMarket.authorize(customer, listing) : null;
          s.run(
            'INSERT INTO contracts(order_id,listing,customer,revision,wallet) VALUES(?,?,?,?,?)',
            id,
            listing.id,
            customer ?? null,
            binding?.revision ?? null,
            binding?.address ?? null,
          );
        }
      }
      return lookup(key);
    });
  }
  function deliver(row) {
    const receipt = row.receipt;
    const { transaction, network, payer, amount } = receipt;
    const header = encodePaymentResponseHeader({ success: true, transaction, network, payer, amount });
    return {
      status: 200,
      headers: { 'PAYMENT-RESPONSE': header },
      body: {
        id: row.id,
        status: 'delivered',
        receipt,
        report: JSON.parse(row.report),
        publication: publication.policy(row),
      },
    };
  }
  async function recover(row) {
    if (row.state === 'delivered') return deliver(row);
    if (config?.network !== row.offer.accepts[0].network) return pending(row.id);
    let evidence;
    try {
      evidence = await reconcilePayment(config.rpc, row);
    } catch {
      return pending(row.id);
    }
    if (!evidence) return pending(row.id);
    return s.atomic(() => {
      const latest = lookup(row.recovery);
      if (latest.state === 'delivered') return deliver(latest);
      const receipt = {
        ...evidence,
        at: clock(),
        reportHash: digest(row.report),
        authorization: row.proof.message,
      };
      record(row.id, 'settled', evidence.transaction);
      s.run(
        "UPDATE service_orders SET state='delivered',receipt=?,signature=? WHERE id=?",
        JSON.stringify(receipt),
        evidence.transaction,
        row.id,
      );
      record(row.id, 'delivered');
      const contract = s.one('SELECT * FROM contracts WHERE order_id=?', row.id);
      if (contract?.customer) {
        const ref = networkMarket.save(contract.customer, JSON.parse(row.report), row.id, receipt);
        s.run('UPDATE contracts SET record=? WHERE order_id=?', ref, row.id);
      }
      return deliver(lookup(row.recovery));
    });
  }
  async function purchase(service, input, secret, signed, customer) {
    const listingId = networkPath.exec(service)?.[1];
    const body = parameters(listingId ? 'investigations' : service, input);
    check(
      typeof secret === 'string' && /^[a-f0-9]{64}$/.test(secret),
      'Use a private random 32-byte Idempotency-Key encoded as lowercase hex',
    );
    const key = digest(secret);
    const hash = digest(JSON.stringify({ service, body }));
    let row = lookup(key);
    if (!row) {
      check(!signed, 'Original offer and recovery key required', 409);
      const listing = listingId ? networkMarket.get(listingId) : null;
      if (listing) {
        check(listing.coin === body.coin, 'Asset mismatch', 409);
        if (listing.amount) check(config && listing.network === config.network, 'Sales unavailable', 503);
        if (!listing.amount) {
          const auth = customer ? networkMarket.authorize(customer, listing) : null;
          const report = await networkMarket.run(listing);
          networkMarket.get(listing.id);
          if (customer) {
            const current = networkMarket.authorize(customer, listing);
            check(auth.revision === current.revision, 'Permissions changed', 409);
            networkMarket.save(customer, report, listing.id);
          }
          return { status: 200, headers: {}, body: { status: 'free', report } };
        }
        if (customer) networkMarket.authorize(customer, listing);
      }
      row = await quote(service, body, key, hash, listing, customer);
    }
    check(row.request_hash === hash, 'Key already bound to another request', 409);
    return processOrder(row, signed);
  }
  async function processOrder(row, signed) {
    const key = row.recovery,
      service = row.service;
    if (row.state === 'delivered' || row.state === 'pending') return recover(row);
    check(
      row.state === 'quoted' && clock() < row.expires,
      'Offer expired. Request a fresh quote with a new key.',
      410,
    );
    const req = row.offer.accepts[0];
    function activeTerms(proof) {
      const id = networkPath.exec(service)?.[1];
      if (!id) return config?.payTo === req.payTo;
      const listing = networkMarket.get(id);
      const contract = s.one('SELECT * FROM contracts WHERE order_id=?', row.id);
      check(contract?.listing === id, 'Contract unavailable', 409);
      if (contract.customer) {
        networkMarket.checkCustomer(contract, listing);
        if (proof)
          check(
            contract.prepared === proof.message && contract.wallet === proof.payer,
            'Signed terms changed',
            409,
          );
      }
      return (
        listing.network === req.network &&
        listing.recipient === req.payTo &&
        String(listing.amount) === req.amount
      );
    }
    check(
      config &&
        config.network === req.network &&
        activeTerms() &&
        row.offer.resource.url === config.origin + prefix + service,
      'Service unavailable for this offer',
      503,
    );
    if (!signed) {
      return {
        status: 402,
        headers: { 'PAYMENT-REQUIRED': encodePaymentRequiredHeader(row.offer) },
        body: {
          id: row.id,
          expires: row.expires,
          reportHash: digest(row.report),
          asOf: JSON.parse(row.report).asOf,
        },
      };
    }
    let payload;
    try {
      payload = decodePaymentSignatureHeader(signed);
    } catch {
      check(false, 'Malformed payment signature');
    }
    const proof = await inspectPayment(payload, row.offer);
    check(activeTerms(proof), 'Invalid contract', 409);
    const canonical = {
      x402Version: 2,
      resource: row.offer.resource,
      accepted: req,
      payload: { transaction: payload.payload.transaction },
    };
    const verified = await config.client.verify(canonical, req);
    check(verified.isValid === true && verified.payer === proof.payer, 'Payment verification failed', 400);
    // Commit the right to submit once, even across workers. Never call settle
    // again after a crash, timeout or an ambiguous facilitator response.
    const won = s.atomic(() => {
      check(clock() < row.expires, 'Offer expired', 410);
      check(activeTerms(proof), 'Contract withdrawn', 409);
      const result = s.run(
        `UPDATE service_orders SET state='pending',proof=?,message_hash=?
        WHERE id=? AND state='quoted'`,
        JSON.stringify(proof),
        proof.message,
        row.id,
      );
      if (!result.changes) return false;
      record(row.id, 'authorized');
      return true;
    });
    if (!won) return recover(lookup(key));
    try {
      const claim = await config.client.settle(canonical, req);
      if (
        claim.success === true &&
        claim.network === req.network &&
        claim.payer === proof.payer &&
        validSignature(claim.transaction)
      ) {
        s.run(
          "UPDATE service_orders SET signature=? WHERE id=? AND state='pending'",
          claim.transaction,
          row.id,
        );
      }
    } catch {
      // Recover by the signed memo, including when the facilitator lost its response.
    }
    return recover(lookup(key));
  }

  async function handle(req, res, url, send, read) {
    try {
      const service = url.pathname.slice(prefix.length);
      if (service === 'services' && req.method === 'GET') return send(res, 200, services());
      if (service === 'network' && req.method === 'GET')
        return send(
          res,
          200,
          networkMarket.browse(
            null,
            url.searchParams.get('q') ?? '',
            Number(url.searchParams.get('offset') ?? 0),
            url.searchParams.get('id'),
          ),
        );
      if (service === 'openapi.json' && req.method === 'GET') return send(res, 200, spec());
      if (service === 'explorer' && req.method === 'GET') return send(res, 200, publication.list());
      check(req.method === 'POST', 'Method not allowed', 405);
      throttle('economy:' + req.socket.remoteAddress, 60);
      let input;
      try {
        input = JSON.parse(await read(req, 1024));
      } catch {
        check(false, 'Invalid JSON body');
      }
      if (service === 'publication') {
        const secret = req.headers['idempotency-key'];
        check(typeof secret === 'string' && /^[a-f0-9]{64}$/.test(secret), 'Invalid key');
        return send(res, 200, publication.change(lookup(digest(secret)), input));
      }
      const now = clock();
      s.run(
        "UPDATE service_orders SET state='expired', report=NULL WHERE state='quoted' AND expires<=?",
        now,
      );
      const result = await purchase(
        service,
        input,
        req.headers['idempotency-key'],
        req.headers['payment-signature'],
      );
      for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
      return send(res, result.status, result.body);
    } catch (e) {
      const status = Number.isInteger(e.status) && e.status >= 400 && e.status < 600 ? e.status : 503;
      return send(res, status, {
        error: status >= 500 ? 'Service unavailable. Retry with the original key.' : e.message,
      });
    }
  }
  const checkout = networkCheckout({
    s,
    market: networkMarket,
    purchase,
    processOrder,
    lookup,
    clock,
    config,
  });
  return { handle, services, purchase, market: networkMarket, checkout };
}

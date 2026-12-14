import { randomBytes } from 'node:crypto';
import { createNoopSigner } from '@solana/kit';
import { ExactSvmScheme } from '@x402/svm/exact/client';
import { encodePaymentSignatureHeader } from '@x402/core/http';
import { check } from '../space.mjs';
import { digest } from './intelligence.mjs';
import { inspectPayment, networks } from './solana.mjs';

export function networkCheckout({ s, market, purchase, processOrder, lookup, clock, config }) {
  function find(customer, id) {
    const c = s.one(
      `SELECT c.*, o.recovery FROM contracts c JOIN service_orders o ON o.id=c.order_id
      WHERE c.customer=? AND c.order_id=?`,
      customer,
      id,
    );
    check(c, 'Order unavailable', 404);
    return { contract: c, row: lookup(c.recovery) };
  }
  async function prepare(customer, id) {
    const listing = market.get(id);
    const original = market.authorize(customer, listing);
    const secret = randomBytes(32).toString('hex');
    const result = await purchase('network/' + id, { coin: listing.coin }, secret, undefined, customer);
    if (result.status === 200) return { state: 'free', report: result.body.report };
    const { contract, row } = find(customer, result.body.id);
    check(
      contract.wallet === original.address && contract.revision === original.revision,
      'Wallet or permissions changed',
      409,
    );
    const client = new ExactSvmScheme(createNoopSigner(contract.wallet), {
      rpcUrl: config.rpcUrl,
      transactionVersions: [0],
    });
    const accepted = row.offer.accepts[0];
    const { payload } = await client.createPaymentPayload(2, accepted);
    const proof = await inspectPayment(
      { x402Version: 2, resource: row.offer.resource, accepted, payload },
      row.offer,
      { unsignedFor: contract.wallet },
    );
    s.atomic(() => {
      market.checkCustomer(contract, market.get(id));
      check(row.expires > clock(), 'Quote expired', 409);
      check(lookup(row.recovery)?.state === 'quoted', 'Order superseded', 409);
      check(
        !s.one(
          `SELECT 1 FROM contracts c JOIN service_orders o ON o.id=c.order_id
        WHERE customer=? AND listing=? AND o.state='pending'`,
          customer,
          id,
        ),
        'Resolve the pending payment first',
        409,
      );
      s.run(
        `UPDATE service_orders SET state='expired', report=NULL WHERE state='quoted' AND id!=?
        AND id IN (SELECT order_id FROM contracts WHERE customer=?)`,
        row.id,
        customer,
      );
      check(
        s.run('UPDATE contracts SET prepared=? WHERE order_id=? AND prepared IS NULL', proof.message, row.id)
          .changes,
        'Order superseded',
        409,
      );
    });
    return {
      id: row.id,
      state: 'ready',
      amount: accepted.amount,
      network: accepted.network,
      chain: accepted.network === networks.devnet.network ? 'solana:devnet' : 'solana:mainnet',
      payTo: accepted.payTo,
      expires: row.expires,
      asOf: result.body.asOf,
      address: contract.wallet,
      transaction: payload.transaction,
      reportHash: result.body.reportHash,
    };
  }
  async function resolve(customer, id, signed) {
    const { row } = find(customer, id);
    let signature;
    if (row.state === 'quoted') {
      check(typeof signed === 'string' && signed.length <= 1644, 'Sign the reviewed purchase first', 409);
      signature = encodePaymentSignatureHeader({
        x402Version: 2,
        resource: row.offer.resource,
        accepted: row.offer.accepts[0],
        payload: { transaction: signed },
      });
    }
    const { body } = await processOrder(row, signature);
    return { state: body.status, id: row.id };
  }
  return { prepare, resolve };
}

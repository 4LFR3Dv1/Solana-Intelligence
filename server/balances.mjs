import { tokenAccount, solanaRpc } from './economy/solana.mjs';
import { network, tokenBalance, units } from './jupiter.mjs';
import { USDC, USDT } from './trades.mjs';
import { check } from './space.mjs';
import { isAddress } from '@solana/kit';

const defaults = solanaRpc(process.env.SI_SOLANA_RPC || 'https://api.mainnet-beta.solana.com');
export async function balances(address, rpc = defaults) {
  check(typeof address === 'string' && isAddress(address), 'Invalid Solana address');
  const [usd, tether] = await Promise.all([USDC, USDT].map((m) => tokenAccount(address, m)));
  await network(rpc);
  const { value, context } = await rpc('getMultipleAccounts', [
    [address, usd, tether],
    { encoding: 'base64', commitment: 'confirmed' },
  ]);
  check(
    Array.isArray(value) && value.length === 3 && Number.isSafeInteger(context?.slot),
    'Incomplete balance snapshot',
    502,
  );
  const [account, c, t] = value;
  const lamports = account === null ? 0 : account?.lamports;
  check(
    (account === null || account?.owner === '11111111111111111111111111111111') &&
      Number.isSafeInteger(lamports) &&
      lamports >= 0,
    'Unsupported Solana account',
    409,
  );
  const rent =
    c === null ? await rpc('getMinimumBalanceForRentExemption', [165, { commitment: 'confirmed' }]) : 0;
  check(
    Number.isSafeInteger(rent) && rent >= 0 && (c !== null || rent > 0),
    'Account reserve unavailable',
    502,
  );
  return {
    address,
    slot: context.slot,
    at: Date.now(),
    sol: units(lamports, 9),
    usdc: units(c === null ? 0n : tokenBalance(c, address, USDC), 6),
    usdt: units(t === null ? 0n : tokenBalance(t, address, USDT), 6),
    hasUsdc: c !== null,
    rent,
    lamports,
  };
}

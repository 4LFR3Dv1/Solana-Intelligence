import { tokenAccount, solanaRpc } from './economy/solana.mjs';
import { network, tokenBalance, units } from './jupiter.mjs';
import { USDC, USDT } from './trades.mjs';
import { check } from './space.mjs';
import { isAddress } from '@solana/kit';
import { TOKEN_PROGRAM_ADDRESS } from '@x402/svm';

const programs = [TOKEN_PROGRAM_ADDRESS, 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
export async function inventory(address, rpc = defaults) {
  check(typeof address === 'string' && isAddress(address), 'Invalid Solana address');
  await network(rpc);
  const groups = await Promise.allSettled(
    programs.map(async (programId) => {
      const { value, context } = await rpc('getTokenAccountsByOwner', [
        address,
        { programId },
        { encoding: 'jsonParsed', commitment: 'confirmed' },
      ]);
      check(Array.isArray(value) && Number.isSafeInteger(context?.slot));
      const seen = new Set();
      const rows = new Map();
      let incomplete = false;
      for (const { pubkey, account } of value) {
        const info = account?.data?.parsed?.info;
        const amount = info?.tokenAmount;
        if (
          seen.has(pubkey) ||
          !isAddress(pubkey) ||
          account?.owner !== programId ||
          info?.owner !== address ||
          !isAddress(info?.mint) ||
          typeof amount?.amount !== 'string' ||
          !/^\d{1,20}$/.test(amount.amount) ||
          !Number.isInteger(amount.decimals) ||
          amount.decimals < 0 ||
          amount.decimals > 255
        ) {
          incomplete = true;
          continue;
        }
        seen.add(pubkey);
        if (BigInt(amount.amount) === 0n) continue;
        const row = rows.get(info.mint) ?? {
          mint: info.mint,
          decimals: amount.decimals,
          raw: 0n,
          accounts: 0,
          frozen: false,
        };
        check(row.decimals === amount.decimals);
        row.raw += BigInt(amount.amount);
        row.accounts++;
        row.frozen ||= info.state === 'frozen';
        rows.set(info.mint, row);
      }
      return {
        incomplete,
        tokens: [...rows.values()].map(({ raw, decimals, ...row }) => ({
          ...row,
          quantity: units(raw, decimals),
          program: programId === programs[0] ? 'SPL' : 'Token-2022',
          stable: row.mint === USDC ? 'USDC' : row.mint === USDT ? 'USDT' : null,
        })),
      };
    }),
  );
  check(
    groups.some((g) => g.status === 'fulfilled'),
    'Token inventory unavailable',
    503,
  );
  return {
    address,
    partial: groups.some((g) => g.status === 'rejected' || g.value.incomplete),
    tokens: groups.flatMap((g) => (g.status === 'fulfilled' ? g.value.tokens : [])),
  };
}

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

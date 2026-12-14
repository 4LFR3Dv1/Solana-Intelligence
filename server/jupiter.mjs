import bs58 from 'bs58';
import {
  appendTransactionMessageInstructions,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createTransactionMessage,
  getTransactionEncoder,
  isAddress,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit';
import {
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS as ATA,
  TOKEN_PROGRAM_ADDRESS as TOKEN,
  COMPUTE_BUDGET_PROGRAM_ADDRESS as COMPUTE,
} from '@x402/svm';
import { SOL, USDC } from './trades.mjs';
import { check } from './space.mjs';
import { tokenAccount, networks } from './economy/solana.mjs';

const SYSTEM = '11111111111111111111111111111111';
const JUPITER = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const SLIPPAGE = 50;
const amount = (n) => typeof n === 'string' && /^[1-9]\d{0,19}$/.test(n) && BigInt(n) < 2n ** 64n;
const money = (n) => Number.isSafeInteger(n) && n >= 0;
export const units = (n, d) => {
  const value = String(n).padStart(d + 1, '0');
  return d ? (value.slice(0, -d) + '.' + value.slice(-d)).replace(/\.?0+$/, '') : value;
};
export async function network(rpc) {
  const genesis = await rpc('getGenesisHash', []);
  check('solana:' + genesis?.slice(0, 32) === networks.mainnet.network, 'Expected Solana mainnet', 503);
}
async function decimalsOf(mint, rpc) {
  if (mint === SOL) return 9;
  const { value } = await rpc('getAccountInfo', [mint, { encoding: 'base64', commitment: 'confirmed' }]);
  const data = Buffer.from(value?.data?.[0] ?? '', 'base64');
  check(
    value?.owner === TOKEN && data.length === 82 && data[45] === 1 && data[44] <= 12,
    'This route requires a verified SPL Token mint.',
    409,
  );
  return data[44];
}
// Sell sizes use the exact decimal representation of the reviewed USD reference, rounded down.
function sellAtoms(q, decimals) {
  const [price, e] = String(q.price).split('e');
  const scale = decimals + (price.split('.')[1]?.length ?? 0) - Number(e ?? 0);
  return (
    (BigInt(q.cents) * 10n ** BigInt(Math.max(0, scale))) /
    (100n * BigInt(price.replace('.', '')) * 10n ** BigInt(Math.max(0, -scale)))
  ).toString();
}
export async function jupiterQuote(q, { rpc, env, request }, build = false) {
  const decimals = await decimalsOf(q.mint, rpc);
  const buy = q.side === 'buy';
  const inputMint = buy ? USDC : q.mint,
    outputMint = buy ? q.mint : USDC;
  const input = buy ? String(q.cents * 10000) : (q.exactInput ?? sellAtoms(q, decimals));
  check(amount(input), 'Size outside token precision or limits.');
  const params = new URLSearchParams({ inputMint, outputMint, amount: input, slippageBps: String(SLIPPAGE) });
  if (build) {
    params.set('taker', q.wallet);
    params.set('maxAccounts', '32');
  }
  const url = 'https://api.jup.ag/swap/v2/' + (build ? 'build' : 'order') + '?' + params;
  const response = await request(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: env.SI_JUPITER_API_KEY ? { 'x-api-key': env.SI_JUPITER_API_KEY } : {},
  });
  check(response.ok, 'Jupiter route unavailable. Try a different size or refresh.', 502);
  const data = await response.json();
  const { inAmount, outAmount, otherAmountThreshold: minimum, slippageBps, routePlan } = data;
  const impact =
    typeof data.priceImpact === 'number'
      ? data.priceImpact
      : typeof data.priceImpactPct === 'string' && data.priceImpactPct.trim()
        ? Number(data.priceImpactPct) * 100
        : NaN;
  const feeBps = data.feeBps ?? data.platformFee?.feeBps ?? 0;
  check(
    !data.error &&
      data.inputMint === inputMint &&
      data.outputMint === outputMint &&
      data.swapMode === 'ExactIn' &&
      inAmount === input &&
      amount(outAmount) &&
      amount(minimum) &&
      money(slippageBps) &&
      slippageBps <= SLIPPAGE &&
      Number.isFinite(impact) &&
      BigInt(minimum) <= BigInt(outAmount) &&
      BigInt(minimum) >= (BigInt(outAmount) * BigInt(10000 - slippageBps)) / 10000n &&
      money(feeBps) &&
      feeBps <= 100 &&
      Array.isArray(routePlan) &&
      routePlan.length > 0 &&
      routePlan.length <= 32 &&
      routePlan.every((i) => typeof i?.swapInfo?.label === 'string' && i.swapInfo.label.length <= 80),
    'Jupiter returned an unexpected pair, amount or route.',
    409,
  );
  // /build may round up one atomic unit. Display and verify the conservative
  // floor encoded by the route's quoted amount and basis points.
  const floor = (BigInt(outAmount) * BigInt(10000 - slippageBps)) / 10000n;
  if (build)
    check(
      floor > 0n && BigInt(minimum) <= floor + 1n,
      'The quoted minimum differs from the route limit.',
      409,
    );
  const limit = build ? String(floor) : minimum;
  const outDecimals = buy ? decimals : 6;
  const output = units(outAmount, outDecimals);
  const gap =
    (Number(output) / (buy ? q.quantity : q.exactInput ? q.price * q.quantity : q.cents / 100) - 1) * 100;
  const summary = {
    input: units(input, buy ? 6 : decimals),
    output,
    minimum: units(limit, outDecimals),
    slippageBps,
    impact,
    feeBps,
    gap,
    route: [...new Set(routePlan.map((i) => i.swapInfo.label))],
    blocked: Math.abs(impact) > 2 || Math.abs(gap) > 5,
  };
  return { summary, data, limits: { inputMint, outputMint, input, minimum: limit, decimals } };
}

const meta = (address, role = 0) => ({ address, role });
const ix = (programAddress, accounts, data) => ({ programAddress, accounts, data: Uint8Array.from(data) });
const createAccount = (owner, ata, mint) =>
  ix(ATA, [meta(owner, 3), meta(ata, 1), meta(owner), meta(mint), meta(SYSTEM), meta(TOKEN)], [1]);
function swapIx(order, q, source, destination) {
  const { data, limits } = order;
  const swap = data.swapInstruction;
  const bytes = Buffer.from(swap?.data ?? '', 'base64');
  const { inputMint, outputMint } = limits;
  // Jupiter v6 route_v2 has fixed ExactIn fields before its variable route plan.
  const required = [
    q.wallet,
    source,
    destination,
    inputMint,
    outputMint,
    TOKEN,
    TOKEN,
    JUPITER,
    'D8cy77BBepLMngZx6ZukaTff5hCt1HrWyKk3Hnd9oitf',
    JUPITER,
  ];
  check(
    swap?.programId === JUPITER &&
      !data.tipInstruction &&
      !data.otherInstructions?.length &&
      bytes.length >= 35 &&
      bytes.subarray(0, 8).toString('hex') === 'bb64facc31c4af14' &&
      bytes.readBigUInt64LE(8) === BigInt(limits.input) &&
      bytes.readBigUInt64LE(16) === BigInt(data.outAmount) &&
      bytes.readUInt16LE(24) === data.slippageBps &&
      bytes.readUInt32LE(26) === 0 &&
      bytes.readUInt32LE(30) === data.routePlan.length &&
      order.summary.feeBps === 0 &&
      required.every((key, i) => swap.accounts[i]?.pubkey === key) &&
      swap.accounts[0].isSigner &&
      !swap.accounts[0].isWritable &&
      swap.accounts[1].isWritable &&
      swap.accounts[2].isWritable &&
      swap.accounts.every(
        (a, i) =>
          isAddress(a.pubkey) &&
          (!i || !a.isSigner) &&
          (!a.isWritable || (a.pubkey !== q.wallet && a.pubkey !== inputMint && a.pubkey !== outputMint)),
      ),
    'Unsupported Jupiter route. Refresh or use the external handoff.',
    409,
  );
  return ix(
    JUPITER,
    swap.accounts.map((a) => meta(a.pubkey, (a.isSigner ? 2 : 0) + (a.isWritable ? 1 : 0))),
    bytes,
  );
}
export function tokenBalance(account, owner, mint) {
  const data = Buffer.from(account?.data?.[0] ?? '', 'base64');
  check(
    account?.owner === TOKEN &&
      data.length === 165 &&
      data[108] === 1 &&
      bs58.encode(data.subarray(0, 32)) === mint &&
      bs58.encode(data.subarray(32, 64)) === owner &&
      data.readUInt32LE(72) === 0 &&
      data.readUInt32LE(129) === 0,
    'Invalid or delegated token account. Use a standard token account.',
    409,
  );
  return data.readBigUInt64LE(64);
}
function tokenDelta(before, after, q, mint) {
  if (mint === SOL) {
    check(before == null && after == null, 'This route requires an unused wrapped SOL account.', 409);
    return null;
  }
  return tokenBalance(after, q.wallet, mint) - (before ? tokenBalance(before, q.wallet, mint) : 0n);
}
function lookupData(keys, rows) {
  // Resolve table contents independently. Never compress with addresses supplied by the router.
  return Object.fromEntries(
    keys.map((key, i) => {
      const row = rows[i],
        bytes = Buffer.from(row?.data?.[0] ?? '', 'base64');
      check(
        row?.owner === 'AddressLookupTab1e1111111111111111111111111' &&
          bytes.length >= 56 &&
          (bytes.length - 56) % 32 === 0 &&
          bytes.readUInt32LE(0) === 1 &&
          bytes.readBigUInt64LE(4) === 2n ** 64n - 1n,
        'Inactive Solana lookup table',
        409,
      );
      return [
        key,
        Array.from({ length: (bytes.length - 56) / 32 }, (_, j) =>
          bs58.encode(bytes.subarray(56 + j * 32, 88 + j * 32)),
        ),
      ];
    }),
  );
}
export async function simulate(q, order, rpc) {
  const { inputMint, outputMint, input, minimum } = order.limits;
  const owner = q.wallet;
  const [source, destination] = await Promise.all([inputMint, outputMint].map((m) => tokenAccount(owner, m)));
  const swap = swapIx(order, q, source, destination);
  const tables = Object.keys(order.data.addressesByLookupTableAddress ?? {});
  check(tables.length <= 12 && tables.every((a) => isAddress(a)), 'Unsupported route tables');
  const addresses = [owner, source, destination];
  const opts = { encoding: 'base64', commitment: 'confirmed' };
  const [snapshot, { value: lifetime }] = await Promise.all([
    rpc('getMultipleAccounts', [[...addresses, ...tables], opts]),
    rpc('getLatestBlockhash', [{ commitment: 'confirmed' }]),
  ]);
  const [wallet, from, to, ...rows] = snapshot.value;
  check(wallet?.owner === SYSTEM && money(wallet.lamports), 'Unfunded wallet', 409);
  check(
    inputMint === SOL ? !from : tokenBalance(from, owner, inputMint) >= BigInt(input),
    'Check your input balance and wrapped SOL account.',
    409,
  );
  if (outputMint === SOL) check(!to, 'Close your existing wrapped SOL account before using this route.', 409);
  else if (to) tokenBalance(to, owner, outputMint);
  // Build only the required setup/cleanup locally. Never forward provider tips, setup or arbitrary instructions.
  const instructions = [
    ix(COMPUTE, [], [2, 0xc0, 0x5c, 0x15, 0]),
    ix(COMPUTE, [], [3, 0x10, 0x27, 0, 0, 0, 0, 0, 0]),
  ];
  if (inputMint === SOL) {
    const send = Buffer.alloc(12);
    send.writeUInt32LE(2);
    send.writeBigUInt64LE(BigInt(input), 4);
    instructions.push(
      createAccount(owner, source, SOL),
      ix(SYSTEM, [meta(owner, 3), meta(source, 1)], send),
      ix(TOKEN, [meta(source, 1)], [17]),
    );
  }
  if (!to) instructions.push(createAccount(owner, destination, outputMint));
  instructions.push(swap);
  if (q.mint === SOL)
    instructions.push(
      ix(TOKEN, [meta(inputMint === SOL ? source : destination, 1), meta(owner, 1), meta(owner, 2)], [9]),
    );
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(owner, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(lifetime, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
    (m) => compressTransactionMessageUsingAddressLookupTables(m, lookupData(tables, rows)),
  );
  const tx = compileTransaction(msg);
  const bytes = Buffer.from(getTransactionEncoder().encode(tx));
  check(bytes.length <= 1232, 'Route too large. Try another route.', 409);
  const wire = bytes.toString('base64');
  const [{ value: fee }, { value: result }, rent] = await Promise.all([
    rpc('getFeeForMessage', [Buffer.from(tx.messageBytes).toString('base64'), { commitment: 'confirmed' }]),
    rpc('simulateTransaction', [
      wire,
      {
        ...opts,
        sigVerify: false,
        accounts: { encoding: 'base64', addresses },
        minContextSlot: snapshot.context.slot,
      },
    ]),
    !to && outputMint !== SOL ? rpc('getMinimumBalanceForRentExemption', [165]) : 0,
  ]);
  check(
    result?.err === null &&
      result.accounts?.length === 3 &&
      money(fee) &&
      fee <= 25000 &&
      money(rent) &&
      rent <= 3000000,
    'Simulation failed or exceeded the fee limit. Refresh your review.',
    409,
  );
  const [post, a, b] = result.accounts;
  check(post?.owner === SYSTEM && money(post.lamports), 'Unexpected wallet state', 409);
  const change = BigInt(post.lamports) - BigInt(wallet.lamports) + BigInt(fee + rent);
  const paid = tokenDelta(from, a, q, inputMint) ?? change;
  const received = tokenDelta(to, b, q, outputMint) ?? change;
  check(
    paid === -BigInt(input) && received >= BigInt(minimum) && (q.mint === SOL || change === 0n),
    'Simulated wallet changes do not match the route.',
    409,
  );
  return {
    wire,
    fee,
    rent,
    lastBlock: lifetime.lastValidBlockHeight,
    simulated: units(received, q.side === 'buy' ? order.limits.decimals : 6),
  };
}

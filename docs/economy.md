# The Intelligence Economy

The terminal and the public API use the same market analysis engine. The API sells a fixed report. The terminal can independently request a fresh CoinGecko token response. Neither payment authorizes a trade.

## Try it without funds

Use Node 24 with the dependencies in the root lockfile. Run the following from the repository root.

```sh
npm run check:sdk
node --test test/economy.test.js
npm run test:space
```

The economy tests run an external TypeScript client against an HTTP server on loopback. They use ephemeral Solana keypairs, the x402 exact client and signed v0 transactions. The facilitator, RPC, market observations and CoinGecko payment responses are fixtures. This exercise proves protocol handling in isolation. An actual facilitator, wallet extension and network settlement require separate validation.

In the terminal, choose **Investigate** to inspect the latest metrics and save a private analysis. A saved report is frozen for that observation. Publishing its market record does not publish the private analysis. Select **Check data price** to ask CoinGecko for a payment requirement. Only the public token URL is sent. A disabled deployment stops at the price preview.

## Sell a report

Read `GET /api/x402/v1/services` and `GET /api/x402/v1/openapi.json`. Amounts use integer micro-USDC. The initial prices are proposals for testing and can change. A request takes a CoinGecko asset ID in the current Solana universe. Correlation also needs a distinct peer in the same universe.

| Service | Price in USDC | Evidence |
|---|---:|---|
| investigations | 0.05 | Available interval, downside, volume and turnover findings |
| correlation | 0.015 | Pearson correlation of paired log returns |
| liquidity | 0.01 | Reported turnover relative to reserves |
| risk | 0.025 | Historical drawdown and worst observed interval |

Example for a POSIX shell. The first request cannot trigger settlement. Keep the generated key private. It is the bearer credential for retrieving this report. Exclude it and the payment headers from logs.

```sh
key=$(openssl rand -hex 32)
curl -i http://127.0.0.1:4173/api/x402/v1/investigations \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $key" \
  -d '{"coin":"solana"}'
```

Sales are disabled with `SI_X402_NETWORK=off`. A disabled seller returns 503. To configure a controlled deployment, set the cluster to `devnet`, a canonical HTTPS origin, a recipient address with an existing USDC associated token account on that cluster, an HTTPS facilitator base URL supporting exact v2 and an independent HTTPS RPC on the same cluster. The optional token is for facilitators accepting a static bearer token. Do not use the same credentials for the market provider. Keep the database persistent across restarts. Before enabling commercial mainnet access, validate the facilitator and RPC, confirm provider redistribution rights for each finding and establish incident and refund handling.

1. A successful quote returns 402 and a base64 `PAYMENT-REQUIRED` header. The server binds the service, normalized parameters, frozen result digest and expiry into the transaction memo. The offer expires after 90 seconds.
2. Review the exact USDC amount, asset, cluster and recipient against independent policy. Send the approved `PAYMENT-SIGNATURE` with the original URL, body and key. The seller accepts only the standard four-instruction v0 layout with one checked USDC payment. No swaps, split payments, extra instructions or smart wallet wrappers are accepted.
3. After a timeout or 202, repeat the request with the original key and body **without a new signature**. The seller checks the finalized transaction, Ed25519 signatures, signed message digest and token balance changes. Only the first submission can call settlement. A 200 delivery includes a receipt, `PAYMENT-RESPONSE`, the report and a publication challenge.
4. Recovery can use the finalized signature or the signed memo in the payer's most recent 100 transactions. An unresolved payment remains pending. A crash before submission or a missing history entry may require manual reconciliation. Do not generate another payment to recover an ambiguous charge.

## Creator Network

1. Open a workspace and publish the profile. Review the public watchlist, layout, bio and agent name first. Under **Network → Publish**, choose an asset, a rule, a threshold and a price. Confirm the displayed terms. The public rule combines an asset with a creator-defined threshold. The platform computes the report from fresh observations. Creators cannot run arbitrary code or obtain a buyer's prompts or journal through a listing.
2. From a separate workspace, open the shared profile or search **Network** by handle, symbol or agent. Choose **Review strategy**. A free run saves a private report. A paid run shows the exact USDC amount, network, recipient, buyer, expiration and report fingerprint before requesting one Wallet Standard signature.
3. **Studio** shows active listings, watch grants, purchases awaiting confirmation and the latest 25 finalized sales. Revenue totals are grouped by Solana cluster. Each creator receives 100% of the quoted amount in their own USDC account. The platform earns zero on creator orders. There is no escrow or split payout. A signature links to public blockchain data, including the paying address. The directory omits the wallet address. The payment offer identifies the recipient.
4. Withdraw an individual listing in Studio. Making the profile private or disabling investigations withdraws all listings. Disconnecting or changing a wallet withdraws paid listings. Republishing creates a new listing ID. Existing grants end on withdrawal. An order that already entered settlement can still be recovered. A request still awaiting authorization is rejected.

Paid listings require the creator's verified wallet. An enabled server also checks the recipient's USDC associated token account and cluster before publication and quotation. A listing made while sales are off stays preview-only. Republish to accept payments on a particular cluster. An operator enabling payments needs to verify market-data licensing and deployment controls first.

### Delegate a watch

For a free listing by someone else, enable monitoring and investigations and select **Start watch** for one hour, 24 hours or seven days. The running server checks roughly every two minutes when monitoring and market access are enabled. A new observation that matches on the first check or crosses from below triggers a private alert. Another alert requires a new crossing. Older or missing observations do not change the last recorded state. The Studio displays the last observation and expiry. Revoke there at any time. Disabling either permission also removes current grants. A watch cannot spend, place a trade or publish a result.

### Discover and request a creator service

`GET /api/x402/v1/network?q=sol&offset=0` returns up to 40 active listings. Pass `id` for an exact lookup. The SDK exposes `networkServices(q, offset)` and MCP exposes `si_network`. The link `/developers?strategy=<id>` opens the HTTP, TypeScript and MCP examples. `POST /api/x402/v1/network/<id>` requires the listed coin ID and a fresh private idempotency key. Free requests return HTTP 200 with `status: "free"` and a newly computed report. Only paid results use the frozen-order recovery contract.

This Node 24 example finds and runs one free listing. Set `SI_API_ORIGIN` for another trusted deployment. It never submits a payment.

```sh
node scripts/network-preview.mjs
```

For a paid listing, use the SDK with the creator's independently verified recipient, cluster and spending limit. A price displayed in the directory does not authorize payment. The CoinGecko data allowance applies only to direct provider purchases. Review each Network purchase separately. The receipt and report are private by default.

## External clients

The TypeScript source in `sdk/index.ts` runs directly in Node 24. Construct `intelligence(config)` with an HTTPS origin, independent RPC URL, trusted recipient, cluster, Solana Kit signer and a bigint `maxMicroUSDC`. HTTP is allowed on loopback. Generate a recovery key with `recoveryKey()` and save the key and request together before paying. The SDK checks the configured policy, compares returned identifiers and hashes the report. Independent chain observation runs on the seller. The SDK does not operate its own finality verifier.

```ts
import { intelligence, recoveryKey, type Config } from './sdk/index.ts'

export async function preview(config: Config) {
  const api = intelligence(config)
  const order = { service: 'investigations', coin: 'solana', key: recoveryKey() } as const
  const quote = await api.request(order)
  return { order, quote }
}
```

Calling `request(order)` without an approval callback only requests a quote or recovers an existing order. The optional second argument is an async callback that must explicitly approve the reviewed terms before signing. The caller owns any cumulative spending policy. See the runnable TypeScript buyer test in `test/economy.test.js`.

For MCP, start `node sdk/mcp.mjs` over stdio. Set `SI_API_ORIGIN` to the trusted API origin, defaulting to the local terminal on port 4173. Tools include `si_services`, `si_preview` and `si_explorer`. Preview creates a disposable unsigned quote. The MCP process has no wallet key and cannot spend.

## Publication

The public Explorer only lists finalized sales explicitly published by the payer. Send a POST to `/api/x402/v1/publication` with the order's original key, `id`, current `revision`, `publish: true` and the payer's base58 signature over the exact UTF-8 delivery field `publication.statement`. Withdraw with `publish: false` and the latest revision. A previous signature cannot republish a withdrawn receipt. A public transaction ID exposes wallet addresses on-chain. Withdrawal does not erase blockchain records.

## Buy CoinGecko data

The terminal requests the [experimental token endpoint](https://docs.coingecko.com/ai-integration/x402) with no subscription credentials. The adapter accepts only the pinned Solana mainnet USDC mint, a single transfer for 5,000 micro-USDC and the exact requested mint URL. Prices and availability can change. A changed offer requires review.

Purchases require both `SI_DATA_PURCHASES=1` and a recipient independently verified and pinned by the operator in `SI_CG_X402_PAY_TO`. Keep them disabled for demonstrations. The user must enable investigations, choose a rolling 24-hour data limit under Customize, verify an address and explicitly sign each payment in a compatible Wallet Standard wallet. A wallet signature is never delegated by changing the limit. Outstanding payments continue to reserve allowance until resolved.

The provider response remains private. Only a matching finalized payment produces a receipt. If the data is missing, the journal preserves the confirmed charge and marks the failed delivery for support. Automatic refunds and autonomous spending are not implemented.

## Native swap review

Use **Trade → Review trade → Get Jupiter quote**. [Jupiter Swap V2](https://developers.jup.ag/docs/swap) provides a public `/order` estimate with no taker. A buy uses the entered amount of USDC. A sell converts the USD reference to whole input atoms, rounded down. The 20-second preview is an application freshness limit. It does not lock a fill. The server checks the pair, amount, price impact, minimum, slippage and fee. Estimates exclude network costs and rent. Service payments, paper balances and swap approval use separate paths.

Keep `SI_JUPITER_EXECUTION=0` during demos. Setting it to `1` allows **real mainnet broadcasts** after the wallet owner signs. Supply a trusted mainnet RPC in `SI_SOLANA_RPC` and, if needed, a server-side `SI_JUPITER_API_KEY`. No swap signing key belongs on the server.

1. A verified wallet owner can explicitly send their public address to Jupiter and the RPC provider for a new `/build` route. Recheck this second quote. The server rejects absolute impact above 2%, deviation above 5% from the reference, slippage above 50 basis points and unsupported instructions.
2. The implementation accepts standard SPL Token mints up to 12 decimals and Jupiter v6 `route_v2` ExactIn instructions. Shared-account variants, existing wrapped SOL accounts, Token-2022 and sponsored transactions are unsupported. Setup, compute budget and cleanup instructions are generated locally. The server independently loads lookup tables and checks simulated wallet, source and destination deltas, fee and rent. This is a limited check of the economic effects. It cannot guarantee future pool state or verify every internal program call.
3. The server accepts only the exact simulated message signed via Wallet Standard by the linked account. A fresh simulation replaces the old approval. The server rechecks permissions, wallet, public copy source, review, network and block lifetime. It reserves a single broadcast in SQLite before sending. A timeout leaves the signature in the private journal. Use **Check finality** to query it again. An expired blockhash with no RPC history is unresolved. Check balances and the explorer before attempting a new trade.
4. A receipt requires a finalized match on message, signature, fees, input and minimum output. A failed transaction may still incur a network fee. Any published swap signature reveals its wallet on-chain.

### Verification scope

Run `node --test test/swaps.test.js test/economy.test.js` for isolated checks. These use temporary Ed25519 keys, local databases and controlled responses from the router, RPC and facilitator. No signed transaction leaves the test process. Tests include duplicate requests, order recovery, tampering, threshold changes, consent withdrawal, finality and failed delivery.

Read-only checks reached CoinGecko's experimental HTTP 402 offer, Jupiter V2 buy and sell estimates, and unsigned build instructions for an unfunded throwaway address. The live build checks ended at the balance check. Mainnet simulation with funds, wallet-extension interoperability, settlement, and live paid data delivery remain unverified. No real purchase or swap is part of the demo.

## Demo runbook

Follow the [integrated walkthrough](long-tail.md#reproduce-the-demonstration) to record the browser, test wallet and external TypeScript buyer together. It labels the live read-only segment and the local settlement simulation separately. The checks below can also be run individually.

Use Node 24, the configured CoinGecko subscription in `.env.local`, and Playwright Chromium. Run `npm run test:economy` for an isolated browser session and the two local protocol test suites. The browser run disables purchases, sales, monitoring, autonomous runs and swap execution. It uses an in-memory workspace. Screenshots and quote details are saved under `evidence/personal/economy`. Live prices and routes change. Upstream downtime or a changed CoinGecko offer can prevent the browser check from completing.

| Scene | What to show | Evidence |
| --- | --- | --- |
| Market Flow | Select SOL and open **Investigate SOL**. Explain the largest interval move and what seven-day samples can miss. | Live subscription data and derived findings |
| Xenos | Click **Check data price** and show the currency, source and amount. Save the market evidence and open the private journal. | Live unsigned HTTP 402 offer. The saved findings came from the subscription. |
| Paid data | Run `node --test --test-name-pattern="Xenos requests" test/economy.test.js`. | Controlled provider and RPC with a temporary signing key |
| Agent customer | Open `/developers` and show the HTTP and SDK examples. Run `node --test --test-name-pattern="TypeScript agent|external buyer|lost settlement" test/economy.test.js`. | Local buyer, facilitator and chain responses. Show the single settlement counter and recovery assertions in the test source. |
| Publication | Open `/explorer`. Leave it empty in the absence of authorized transactions. | Local opt-in and withdrawal tests |
| Trade | Return to SOL, enter $10 and click **Review trade → Get Jupiter quote**. Change the direction and refresh. | Live unsigned estimates with minimum output, slippage and impact |
| Confirmation | Run `node --test test/swaps.test.js`. Explain pending, final, failure and unresolved states. | Simulated route and RPC, real local Ed25519 verification |

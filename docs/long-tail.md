# Solana Intelligence · Long Tail submission

[Watch the pitch](https://youtu.be/sKp1KAu-Ilo) · [Judging page](https://solanaintelligence.pro/judges.html) · [Source](https://github.com/4LFR3Dv1/Solana-Intelligence)

## Recommended track

[Consumer Apps with CoinGecko Data](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data). The central user task is deciding what to do before swapping a Solana token. The [Long Tail rules](https://superteam.fun/earn/hackathon/long-tail/) allow one track per project. The listing calls for a working product, a public GitHub repository, a video of at most three minutes and setup instructions with two to four screenshots. The build window is December 1–15, 2026. Confirm the remaining submission time in Superteam Earn before sending.

## Short description

Visit [Solana Intelligence](https://solanaintelligence.pro/) or [open the terminal](https://app.solanaintelligence.pro/).

Check what changed in a Solana token before opening your wallet. Xenos explains the move, saves the evidence and shows what a Jupiter swap could return. You can share the rule you used while keeping your trades private.

## Project description for the entry

A friend sends you a token. You want to know how much it has moved, what happened to liquidity and what your money would buy today. Solana Intelligence puts those decisions in one workspace.

Choose assets, replay the last week in Market Flow and ask Xenos to investigate a move. CoinGecko prices, volume and Solana pool reserves drive the findings. The report identifies missing data and shows why a reported reserve is only an estimate of available liquidity. Preview a Jupiter route without connecting a wallet, inspect the minimum output and save your work privately.

When a check proves useful, publish its rule through Network. Another person can run it, delegate a time-limited free watch, follow the creator or clone their public layout. A developer can request the same report over HTTP. The x402 implementation supports both buying optional on-chain data and selling a derived investigation. Wallet approval, swap execution and receipt publication are separate decisions.

## What was built during the hackathon

The first project commit is dated December 8, 2026. The new work covers CoinGecko ingestion and derived evidence, Market Flow, Xenos, persistent identities, permissioned research, assisted trade review, Network, creator services and the x402 client and server. The [provenance record](../PROVENANCE.md) identifies earlier interface sources and conceptual references. The project runs without a Factory checkout.

## What a judge can verify

The 2 minute 36 second pitch follows one buyer from a friend's token tip to a decision about 10 USDC. The price figures refer to the recording.

| Start | What to watch |
| --- | --- |
| 0:00 | A first-time buyer opens the terminal as a guest. |
| 0:21 | Market Flow replays SOL. Xenos compares the move with seven days of CoinGecko data. |
| 0:44 | Jupiter quotes 10 USDC without a connected wallet. |
| 0:50 | Beginner mode, saved assets and shared workspaces give the buyer a way back. |
| 1:10 | A test wallet buys a check. A creator publishes a volume rule. |
| 1:39 | A TypeScript agent verifies the report and retries without a second charge. |
| 1:55 | The swap requires separate approval. A buyer chooses which receipt to publish. |
| 2:10 | Shared profiles, distribution and a proposed fee on paid reports. |

| Task | Evidence |
| --- | --- |
| Observe and investigate SOL | The first part of the combined video uses a live CoinGecko subscription and shows a read-only price offer. |
| Review a swap | Jupiter returns a public quote with an estimate, minimum and fees. No real wallet is needed. |
| Purchase optional data | An isolated Wallet Standard test wallet signs an exact USDC transfer. The simulated provider and local RPC supply controlled responses. |
| Sell a report | A separate TypeScript client discovers the creator's SOL volume rule, approves the offer, receives the derived investigation, checks its hash and repeats the request with the same key. One sale is recorded. |
| Confirm a trade | The test wallet signs the independently simulated swap. A local ledger supplies balance changes and confirmation. |
| Check privacy | The test checks that no journal record was published. A separate signed permission publishes the buyer's receipt to the local Explorer. |

The sandbox uses temporary keys, a disposable SQLite database and controlled market, router, facilitator and RPC responses. All signatures use real Ed25519 cryptography. No signed transaction reaches Solana. The mainnet labels in the sandbox identify the transaction format being exercised. The recording does not demonstrate paid production access, real proceeds or mainnet finality.

## Reproduce the demonstration

Use Node 24, `npm ci`, `npx playwright install chromium`, FFmpeg and FFprobe. Start in the repository root. Use an empty environment for optional production credentials when running the local demo.

- `npm run demo -- --check` exercises the isolated browser path without recording or using an API key.
- `npm run demo` records the local simulation to `evidence/submission/local/solana-intelligence.mp4`.
- `npm run demo -- --live` prepends the read-only market and quote sequence and writes `evidence/submission/combined/solana-intelligence.mp4`. It needs a configured CoinGecko API key in `.env.local` and reachable upstream services. The script disables paid integrations on the live server.
- Each run writes an `evidence.json` summary and chapter screenshots. A passing run requires both receipts, one simulated swap, a private journal, and no JavaScript errors. The caption strip, click marker, SDK trace and test wallet belong to the recording harness. The terminal, Network and Explorer are the built application.

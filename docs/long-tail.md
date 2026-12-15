# Solana Intelligence · Long Tail submission

[Watch the pitch](https://youtu.be/mP5XbG7Nzc4) · [Judging page](https://solanaintelligence.pro/judges.html) · [Post on X](https://x.com/byrenanmelo/status/2132983039861178662) · [Submitted answers](pitch/Submission.md) · [Source](https://github.com/4LFR3Dv1/Solana-Intelligence)

## Submitted track

[Consumer Apps with CoinGecko Data](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data). The central user task is deciding what to do before swapping a Solana token. The [Long Tail rules](https://superteam.fun/earn/hackathon/long-tail/) allow one track per project. The listing calls for a working product, a public GitHub repository, a video of at most three minutes and setup instructions with two to four screenshots. The build window is December 1–15, 2026.

## Try it in a minute

1. [Personalize Xenos](https://solanaintelligence.pro/#agent). Pick SOL and change the voice. Read the source and timestamp.
2. [Test a drawdown](https://solanaintelligence.pro/#network). Compare 5% and 11% against the deepest fall from a previous high. The first recording showed a 10.79% drawdown. A later snapshot showed 12.45%. Only the second crossed 11%.
3. [Open the terminal](https://app.solanaintelligence.pro/) as a guest. Try **SOL → 7D → Replay**. No registration or wallet is needed for these three steps.

To continue, [ask Xenos about SOL on Telegram](https://t.me/solanaintelligence_bot?start=SOL), [review a Jupiter route](https://app.solanaintelligence.pro/?trade=solana) in a saved workspace, or [inspect a research offer](https://solanaintelligence.pro/services/investigations). Telegram filters the 24-hour change separately from the seven-day replay. A quote requires no transaction signature.

## What was built during the hackathon

The first project commit is dated December 8, 2026. The new work covers CoinGecko ingestion and derived evidence, Market Flow, Xenos, persistent identities, permissioned research, assisted trade review, Network, creator services and the x402 client and server. The [provenance record](../PROVENANCE.md) identifies earlier interface sources and conceptual references. The project runs without a Factory checkout.

## What a judge can verify

The 2 minute 36 second pitch follows one buyer from a friend's token tip to a decision about 10 USDC. The price figures refer to the recording.

| Jump to | See it happen | What the recording establishes |
| --- | --- | --- |
| [0:05](https://youtu.be/mP5XbG7Nzc4?t=5) | Personalize Xenos | Choose how much detail to see. |
| [0:21](https://youtu.be/mP5XbG7Nzc4?t=21) | Replay SOL | CoinGecko supplied the price history. |
| [0:44](https://youtu.be/mP5XbG7Nzc4?t=44) | Price a trade | Jupiter quoted about 0.175 SOL for 10 USDC at recording time. |
| [0:50](https://youtu.be/mP5XbG7Nzc4?t=50) | Change the alert threshold | The historical chart responds to the selected drawdown. |
| [1:03](https://youtu.be/mP5XbG7Nzc4?t=63) | Clone a shared setup | A copy has its own layout and trade size. |
| [1:20](https://youtu.be/mP5XbG7Nzc4?t=80) | Approve a data request | A simulated 0.005 USDC purchase puts a receipt in the private journal. |
| [1:39](https://youtu.be/mP5XbG7Nzc4?t=99) | Request a creator’s volume check and retry with the same key | The retry returns the same receipt. One simulated sale appears in Studio. |
| [1:55](https://youtu.be/mP5XbG7Nzc4?t=115) | Review a swap and choose what to publish | The swap has a separate approval. Only the selected receipt becomes public. |
| [2:11](https://youtu.be/mP5XbG7Nzc4?t=131) | Inspect the fee split | The 10% platform fee is a proposal. |
| [2:18](https://youtu.be/mP5XbG7Nzc4?t=138) | Follow SOL on Telegram | Preview the conversation and try the commands below. |

| Task | Evidence |
| --- | --- |
| Observe and investigate SOL | The replay and the threshold example use CoinGecko observations from two windows. |
| Review a swap | Jupiter returns a public quote with an estimate, minimum and fees. No real wallet is needed. |
| Purchase optional data | An isolated Wallet Standard test wallet signs an exact USDC transfer. The simulated provider and local RPC supply controlled responses. |
| Sell a report | A separate TypeScript client discovers the creator's SOL volume rule, approves the offer, receives the derived investigation, checks its hash and repeats the request with the same key. One sale is recorded. |
| Confirm a trade | The test wallet signs the independently simulated swap. A local ledger supplies balance changes and confirmation. |
| Check privacy | The test checks that no journal record was published. A separate signed permission publishes the buyer's receipt to the local Explorer. |

The sandbox uses temporary keys, a disposable SQLite database and controlled market, router, facilitator and RPC responses. All signatures use real Ed25519 cryptography. No signed transaction reaches Solana. The mainnet labels in the sandbox identify the transaction format being exercised. The recording does not demonstrate paid production access, real proceeds or mainnet finality.

## Reproduce the demonstration

Use Node 24, `npm ci`, `npx playwright install chromium`, FFmpeg and FFprobe. The script reproduces the workflow. The edited pitch also includes hosted product footage, music and AI narration. Start in the repository root. Use an empty environment for optional production credentials when running the local demo.

- `npm run demo -- --check` exercises the isolated browser path without recording or using an API key.
- `npm run demo` records the local simulation to `evidence/submission/local/solana-intelligence.mp4`.
- `npm run demo -- --live` prepends the read-only market and quote sequence and writes `evidence/submission/combined/solana-intelligence.mp4`. It needs a configured CoinGecko API key in `.env.local` and reachable upstream services. The script disables paid integrations on the live server.
- Each run writes an `evidence.json` summary and chapter screenshots. A passing run requires both receipts, one simulated swap, a private journal, and no JavaScript errors. The caption strip, click marker, SDK trace and test wallet belong to the recording harness. The terminal, Network and Explorer are the built application.

<div align="center">
<img src="public/brand/xenos-112.webp" width="76" alt="Xenos">

# Solana Intelligence

[Solana Intelligence](https://solanaintelligence.pro/) is a market research platform built by [SNE Labs](https://snelabs.pro/). [Xenos](https://solanaintelligence.pro/about#xenos) is its AI agent for investigating signals on Solana.

**Would a 5% drop in SOL have triggered your alert last week?**

Xenos shows where SOL fell from its previous high, explains the move in plain language and lets you check a Jupiter quote before connecting a wallet.

[![Data by CoinGecko](https://img.shields.io/badge/Data-CoinGecko-ace874?style=flat-square)](https://www.coingecko.com/)
[![Solana mainnet](https://img.shields.io/badge/Solana-Mainnet-9b7aff?style=flat-square)](https://app.solanaintelligence.pro/)
[![Jupiter quotes](https://img.shields.io/badge/Quotes-Jupiter-67dfc1?style=flat-square)](https://jup.ag/)
[![Node 24](https://img.shields.io/badge/Node-24-6797ec?style=flat-square)](#run-locally)

[![M8ven Score](https://m8ven.ai/badge/mcp/4lfr3dv1-solana-intelligence-a7pmnq?v=f994f2a373c8dce85c76c15ead56d857)](https://m8ven.ai/mcp/4lfr3dv1-solana-intelligence-a7pmnq?s=readme)
[![Sato Score](https://satohub.ai/api/badge/solana-intelligence)](https://satohub.ai/verify/solana-intelligence)
[![Glama MCP connector](https://img.shields.io/badge/Glama-MCP_connector-bfa8ff?style=flat-square)](https://glama.ai/mcp/connectors/pro.solanaintelligence/solana-intelligence)

[**Watch the pitch · 2:36**](https://youtu.be/mP5XbG7Nzc4) · [**Try it as a judge**](https://solanaintelligence.pro/judges.html) · [**Open Market Flow**](https://app.solanaintelligence.pro/) · [**Watch on X**](https://x.com/byrenanmelo/status/2132983039861178662)

<a href="https://youtu.be/mP5XbG7Nzc4"><img src="docs/pitch/xenos.gif" width="760" alt="Play the pitch. Preview of Xenos changing voice and color, then checking the SOL drawdown chart."></a>

[Silent tour · 38s](https://solanaintelligence.pro/judges.html#tour) · [Market Flow · 49s](https://solanaintelligence.pro/judges.html#preview) · [Still image](public/judges-xenos.jpg) · [Slides](docs/pitch/Deck.pdf) · [Brief](docs/pitch/Brief.pdf) · [Submitted answers](docs/pitch/Submission.md)

</div>

[Try it](#try-it-as-a-judge) · [Pitch chapters](#inside-the-pitch) · [Telegram](#telegram) · [Blog & research](#blog-and-research) · [x402](#x402-and-the-marketplace) · [MCP](#mcp-for-agents) · [Run locally](#run-locally) · [Source map](#source-map) · [Tests](#verification)

## Try it as a judge

**Start in a browser.** The first three steps work without a login, wallet or API key on the hosted site.

| Step | What to do | What to look for |
| --- | --- | --- |
| 1 · [Meet Xenos](https://solanaintelligence.pro/#agent) | Pick SOL. Switch from **Beginner** to **Analytical** and change the color. | The explanation changes while the underlying observation stays the same. Check the CoinGecko timestamp. |
| 2 · [Test a 5% drop](https://solanaintelligence.pro/#network) | Set **Fall from peak** to 5%. Slide it above the largest observed drop. | If SOL fell at least 5%, the rule flips to **Below threshold** as you raise the line past the deepest dip. This is a historical test. |
| 3 · [Replay the move](https://app.solanaintelligence.pro/) | Choose **Explore without an account**, select SOL, then **7D → Replay**. Drag through the week. | Find the high before the drop. Switch to **Focus** to isolate SOL. |
| 4 · [Review 10 USDC](https://app.solanaintelligence.pro/?trade=solana) | In a saved workspace, select **Trade → Review trade → Get Jupiter quote**. | Compare estimated and minimum SOL received. Stop before signing. A quote needs no wallet address. |

<details>
<summary><b>Why does the pitch show both 10.79% and 12.45%?</b></summary>

The recordings cover different seven-day windows. At [0:35](https://youtu.be/mP5XbG7Nzc4?t=35), the largest observed fall was 10.79%. At [0:50](https://youtu.be/mP5XbG7Nzc4?t=50), the December 15 snapshot showed 12.45%. A 5% threshold was crossed in both. An 11% threshold separates them. Try that comparison with the current data.

At each sample, keep the highest price **seen so far**. A fall from $100 to $95 reaches 5%. A later high of $110 cannot change that earlier result. The [calculation](src/flow/series.js) needs at least eight valid adjacent intervals. Sampling can miss moves between observations.

</details>

<details>
<summary>Watch Market Flow replay SOL in the terminal</summary>

[![Market Flow replay with Xenos following a historical SOL price move](docs/pitch/flow.gif)](https://solanaintelligence.pro/judges.html#preview)

</details>

## Inside the pitch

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

> [!NOTE]
> The pitch uses AI narration, recorded market data and a real read-only Jupiter quote. Both x402 payments and the swap ran in a sandbox. No funds moved. [Reproduce the sandbox](docs/long-tail.md#reproduce-the-demonstration).

## Telegram

[![Preview of the Telegram pulse, bot commands and community links on the Solana Intelligence homepage](docs/screenshots/telegram.jpg)](https://solanaintelligence.pro/#community)

[Open Xenos with SOL selected](https://t.me/solanaintelligence_bot?start=SOL). In a private chat, press **Start**. If you only want to try a query, use `/price SOL` and finish with `/stop` to unsubscribe.

| Send | What it does |
| --- | --- |
| `/pulse` or `/top` | Check the market or its largest gainers. |
| `/ask How has SOL volume changed?` | Ask Xenos for context on one asset. |
| `/watch SOL BONK` | Set your watchlist. Include the symbols you want to keep. |
| `/alerts down 5` | Filter for a decline of at least 5% over 24 hours. |
| `/quiet 22-07` · `/daily on` | Set quiet hours in UTC or opt in to a daily summary. |

The **seven-day replay** measures a fall from an earlier peak. The **Telegram filter** checks the 24-hour price change. A token can trip one rule while the other stays quiet.

The [community](https://solanaintelligence.pro/#community) gets an hourly market pulse, breaking signals, a morning brief and a weekly recap. Use `/watchlist` in the group to see what people follow. Keep personal alerts in the private chat.

## Blog and research

| Read | Try the idea |
| --- | --- |
| [Beyond price · Market Flow](https://solanaintelligence.pro/blog/beyond-price-understanding-market-flow) | [Browse tokens](https://solanaintelligence.pro/tokens) and compare drawdown with relative volume. |
| [The economics of pay per insight](https://solanaintelligence.pro/blog/the-economics-of-pay-per-insight) | [Inspect an investigation](https://solanaintelligence.pro/services/investigations) before deciding whether to buy it. |
| [Why agents need verifiable market intelligence](https://solanaintelligence.pro/blog/why-ai-agents-need-verifiable-market-intelligence) | [Read a dated market report](https://solanaintelligence.pro/research) and check its observation window. |

[All essays](https://solanaintelligence.pro/blog) · [RSS](https://solanaintelligence.pro/blog/rss.xml) · [About the project](https://solanaintelligence.pro/about)

## x402 and the marketplace

A creator publishes a rule such as **“Did SOL volume double?”** A buyer can be a person in the [marketplace](https://solanaintelligence.pro/marketplace) or an external agent using the [TypeScript client](sdk/index.ts). The report in the pitch measured **1.80× the seven-day average**. That is below the 2× rule. It tells us how unusual trading was relative to the week. Measuring growth since yesterday requires two comparable 24-hour windows.

```mermaid
sequenceDiagram
    participant Agent as Buyer
    participant API as Research API
    participant Pay as x402 facilitator
    Agent->>API: Request report with a unique key
    API-->>Agent: HTTP 402 with price and expiry
    Note over Agent: Check the terms and approve payment
    Agent->>API: Return signed payment with the same key
    API->>Pay: Verify and settle USDC
    Pay-->>API: Settlement reference
    Note over API: Check settlement on Solana
    API-->>Agent: Report and receipt
    Agent->>API: Retry with the original key
    API-->>Agent: Return the saved result
```

1. **Discover.** Read the [service catalog](https://solanaintelligence.pro/api/x402/v1/services) for prices and availability. The catalog uses integer micro-USDC. For example, `50000` means 0.05 USDC.
2. **Review.** An enabled seller returns HTTP 402 with the offer. Check the network, USDC mint, recipient, amount and expiry before approving. A price request alone moves no funds.
3. **Verify.** The buyer checks the delivered report against its digest. Preserve the original request and private idempotency key for recovery. A new key can create a second purchase.
4. **Publish by choice.** A payer can share a finalized receipt in [Explorer](https://solanaintelligence.pro/explorer). The private journal stays separate.

In the sandbox, Xenos buys **additional CoinGecko data** for 0.005 USDC. Later an external agent buys a **derived creator report** for 0.05 USDC. The data purchase has its own allowance and approval. Jupiter handles swaps separately. Paying for research never grants trading authority.

**Availability.** The hosted catalog reports direct service sales and creator payouts separately (`enabled` and `creatorPayments`). Check both before assuming that a listing can take payment. The public build starts with payments and native swap execution off. The sandbox credits the entire simulated sale to the creator.

<details>
<summary>Check current prices without a wallet or API key</summary>

This read-only request lists offers. It cannot authorize a payment.

```sh
curl -fsS https://solanaintelligence.pro/api/x402/v1/services
```

On December 15, the hosted Solana mainnet catalog reported `enabled: true` and `creatorPayments: false`. This describes the configuration at that time. Only a verified receipt can establish settlement.

</details>

[Developer catalog](https://solanaintelligence.pro/developers) · [OpenAPI](https://solanaintelligence.pro/api/x402/v1/openapi.json) · [x402 buyer, seller and recovery guide](docs/economy.md)

## MCP for agents

Connect a client that supports **Streamable HTTP** to `https://solanaintelligence.pro/mcp`. The hosted tools are read-only and require no wallet. Ask **“How does SOL trading volume compare with its seven-day average? Include the observation time and any missing data.”**

- Use `search_tokens` to resolve SOL to `solana`. Pass `{"coin":"solana"}` to `get_token_signals`.
- Use `get_market_snapshot` or `compare_tokens` to put a single result in context. `discover_services` lists available reports.
- For local development, start the API first and launch `node sdk/mcp.mjs` from your MCP client over stdio. The [local adapter](sdk/mcp.mjs) exposes `si_services`, `si_network`, `si_preview` and `si_explorer`. Its default API origin is `http://127.0.0.1:4173`.

## Public hackathon edition

| Capability | This repository | Hosted service |
| --- | --- | --- |
| Terminal and research | Market Flow, Xenos, saved workspaces, profiles, follow and clone | Current interface with the latest agent experience |
| Solana | Wallet inventory, ownership checks, Jupiter previews and optional swap review | Mainnet balances and configured quote routes |
| Reports | Creator rules, x402 buyer and seller, SDK, local MCP and test fixtures | Service catalog, public MCP and opt-in Explorer |
| Community and publishing | Community pulse integration and setup examples | Telegram conversations, personal alerts, blog, research archive and token pages |

The checkout runs independently. Commercial pricing, referral attribution, treasury reconciliation and administration remain private.

## Source map

| Follow a question through the code | Implementation |
| --- | --- |
| Where did the numbers come from? | [CoinGecko ingestion](server/coingecko.mjs) → [observation and sources](server/agent/context.mjs) → [response validation](server/agent/compile.mjs) |
| What does the chart measure? | [Time series](src/flow/series.js) → [chart rendering](src/flow/paint.js) → [threshold preview](src/landing/RulePreview.vue) |
| What gets saved or shared? | [Workspace storage](server/space.mjs) · [profile and session API](server/presence-api.mjs) |
| What can spend funds? | [Balance reads](server/balances.mjs) · [Jupiter](server/jupiter.mjs) · [swap checks](server/swaps.mjs) |
| Who pays for a report? | [Data buyer](server/economy/buyer.mjs) · [service seller](server/economy/seller.mjs) · [creator listings](server/economy/network.mjs) |

## Run locally

Use **Node.js 24** and npm. These instructions start the public edition on one machine.

```sh
git clone https://github.com/4LFR3Dv1/Solana-Intelligence.git
cd Solana-Intelligence
npm ci
node -e "const fs=require('node:fs'); fs.copyFileSync('.env.example','.env.local',fs.constants.COPYFILE_EXCL)"
npm run build
npm start
```

The copy step is for a fresh clone. Skip it if you already have `.env.local`. Open the [landing page](http://127.0.0.1:4173/), [terminal](http://127.0.0.1:4173/app) or [local API catalog](http://127.0.0.1:4173/developers).

| Goal | Configuration |
| --- | --- |
| Explore without credentials | The landing page has illustrative data when a snapshot is unavailable. For the full controlled flow, run the sandbox below. |
| Load live prices | Put `COINGECKO_API_KEY` in `.env.local` and restart the server. The terminal needs market data to price trades. Keep keys server-side. |
| Use model-generated replies | An optional [analyst bridge](.si/README.md) needs its own credentials. Model calls may incur costs. Structured measurements can be read independently. |
| Keep the checkout read-only for funds | Leave `SI_JUPITER_EXECUTION=0`, `SI_X402_NETWORK=off` and `SI_DATA_PURCHASES=0` as shipped in [the example](.env.example). |

### Reproduce the sandbox without a wallet

```sh
npx playwright install chromium
npm run demo -- --check
```

The script starts isolated services. Look for `PASS` and open `evidence/submission/test/evidence.json`. Expect **two simulated settlements, one simulated swap, zero public journal records and zero real funds moved**. The [reproduction guide](docs/long-tail.md#reproduce-the-demonstration) explains the recording commands and what each fixture replaces.

## Wallet balances and limits

<details>
<summary>Inspect mainnet holdings, budget limits and the optional wallet link</summary>


Open **Wallet** as a guest to connect Phantom or another compatible Solana wallet for a read-only snapshot. The server asks the configured mainnet RPC about the public address, native SOL and the associated SPL accounts for USDC and USDT. Closing the guest panel clears the view. In a saved workspace, signing an ownership message links the address until you unlink it. The wallet panel refreshes once a minute while visible. Wallet also lists SPL and Token-2022 balances aggregated by mint, separately from route funds. Stablecoins use a $1 estimate. Unpriced tokens show their mint. Simulated cash appears only under Practice portfolio after a trade review.

**Customize → Agent** controls the per-trade size and the rolling 24-hour CoinGecko data allowance. USDT conversion uses exact input in hundredths of USDT and counts one USDT as one dollar toward the trade cap. Wallet budget is the smaller of the relevant stablecoin balance and the per-trade cap. Network service purchases are separate. Limits cannot control transactions signed outside the app.

Select **USDT → USDC** in Trade for a read-only Jupiter quote. The account reserve comes from the RPC when the USDC account is missing. Wallet signatures, actual network fees and settlement are separate from a quote. A verified address does not authorize spending.

</details>

## See the workflow

[CoinGecko](https://www.coingecko.com/) supplies the price history. Compare the data offer with the Jupiter estimate below.

| 01 · Inspect the data cost | 02 · Check the swap estimate |
| --- | --- |
| ![CoinGecko offer for 0.005 USDC](docs/screenshots/research.png) | ![Jupiter quote for 10 USDC with minimum output and fees](docs/screenshots/quote.png) |

<details>
<summary>03 · Inspect the simulated creator sale and retry</summary>

The last capture shows a local simulation. An external TypeScript agent bought a volume report and retried its request. Studio recorded one sale. No funds moved.

![Network Studio showing a single simulated sale worth 0.05 USDC](docs/screenshots/studio.png)

</details>


## Try two separate sessions

<details>
<summary>Try a private workspace, a public profile and an independent copy</summary>


1. Choose an agent color and voice on the landing page, then select **Set up my agent**. You can also start at `/app`. Register a handle and password. Choose **Use default layout** or customize assets, agent voice, color, permissions and widgets. Drag the Market Pulse panel on desktop. The compact layout exposes market panels from the top bar.
2. Use **Discover** or press `/` to search by name or symbol, sort by volume or 24h change and watch an asset. Select a coin in Market Flow or in the watchlist. Open the agent below Market Flow to see a price snapshot and draft a question. Enter sends it, Shift+Enter adds a line and Escape minimizes the chat. Select a metric in the reply to inspect its source. Click **Investigate** in Market Flow to save a private report. The optional model bridge is documented in [.si/README.md](.si/README.md). Model calls can incur costs. The assistant shows source metrics when a response cannot be validated.
3. Use **Trade**, enter a USD size and review the current reference. Paper accounts start with $10,000 simulated cash. The ledger excludes fees, slippage and latency. A review expires within one minute.
4. Open your handle, publish your profile, then publish a specific record. In another browser profile, visit `/@handle` or `/@handle/record-id`. Sign in with a different account to follow, clone or review a copy. Copying requests fresh data and requires an independent amount and confirmation.
5. Return to **Activity**. Marking a batch seen advances your cursor. Dismissing an alert is separate. Withholding a profile removes all public records until you publish them again. Previously copied layouts and downloaded information cannot be recalled.

</details>

## How CoinGecko API is used

The server reads the Solana ecosystem market list, market charts, pool reserves, OHLC, global metrics and available news. Market Flow uses seven-day price samples, recent quotes, paired returns and volume. Read the [timeline guide](docs/market-flow.md) for the data limits. An asset's price, reported liquidity, observation time and volume baseline provide evidence for the analyst, research cards and trade review. Alerts compare a new observed price with the last baseline, resetting after a crossing or a day. The two-minute background check needs a running server and available upstream data.

## How Solana is used

The server resolves Solana token mints and queries on-chain liquidity via CoinGecko. Wallet Standard and compatible injected wallets can sign a single-use Ed25519 ownership challenge. The verified address persists. No signing authority is delegated. Solana keys and recovery phrases never belong in this project.

Select **Trade → Review trade → Get Jupiter quote** for a live USDC route without sharing a wallet address. Native mainnet execution is off by default. See [Jupiter execution and verification](docs/economy.md#native-swap-review) for the simulation, signing and recovery boundaries.

An optional handoff opens the selected USDC pair on Jupiter. Enter the amount again there, check all route and wallet details, and sign there. A handoff is pending until the owner supplies a signature. The server checks a finalized Solana transaction for a Jupiter v6 instruction, linked signer, time window and matching balance directions. The record uses net USDC and token balance changes. These can include other transfers or SOL rent and do not prove a specific execution price or that the original estimate was filled. Sharing the signature can identify the wallet. Other routes can remain unverified.

## Storage and controls

<details>
<summary>Session storage, deployment and permission settings</summary>


See [Railway deployment](docs/railway.md) for the production domains, persistent volume and release procedure.

Accounts, scrypt password verifiers, hashed sessions, preferences, monitor baselines, paper balances and publication records live in `.si/private/workspaces.sqlite` by default. Keep this directory and `.si/runs` private. The latter contains analyst inputs and responses. Conversation display history is scoped to a browser tab and account. SQLite is intended for one persistent server. There is no password reset service. Use HTTPS, retain the original Host header and set X-Forwarded-Proto at a trusted proxy. Keep Vite local.

Each user can turn off monitoring, investigations or trade preparation independently. The optional system-wide scanner and Telegram bot use public market data. They are separate from personal alerts. Keep `SI_AUTONOMY=0` and omit the bot token to disable those services.

</details>

## Verification

On Node 24 a clean checkout passed 107 tests, the production build, the SDK type check and the sandbox walkthrough. The commands below also include optional browser checks.

```sh
npm test
npm run check:sdk
npx playwright install chromium
npm run test:space
npm run test:economy
node scripts/visual-check.mjs
```

The workspace check starts an isolated server with an in-memory database, a test signing key, local market fixtures and no real trades. It checks landing and terminal bundle isolation, five viewport widths, keyboard focus, reduced motion, automated axe accessibility rules, personalization, session recovery and the two-account flow. The economy check runs local settlement fixtures and [read-only browser checks](docs/economy.md#demo-runbook). Both live browser checks use the configured CoinGecko account. Screenshots under `evidence/space-test-*` contain test data. Live captures go under `evidence/personal/`.

## December 2026 work

This repository began on December 8, 2026. Work since December 1 for Long Tail includes the CoinGecko integration, Market Flow, Xenos, persistent workspaces, profile publication, follow and clone, assisted copy trading, the journal and native Jupiter swap review. Network lets creators publish rules and sell derived research. The x402 buyer, seller, SDK, MCP server and opt-in Explorer support that workflow. See [provenance](PROVENANCE.md) for earlier interface components and design references.

See the [MIT license](LICENSE). The rights holder authorized redistribution of the three historical UI adaptations listed in [PROVENANCE.md](PROVENANCE.md). This repository does not grant a license to the legacy code.

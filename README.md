<div align="center">
<img src="public/brand/xenos-112.webp" width="76" alt="Xenos">

# Solana Intelligence

**A friend sends you a token. What happened to its price, and what could $10 buy?**

[![Data by CoinGecko](https://img.shields.io/badge/Data-CoinGecko-ace874?style=flat-square)](https://www.coingecko.com/)
[![Solana mainnet](https://img.shields.io/badge/Solana-Mainnet-9b7aff?style=flat-square)](https://app.solanaintelligence.pro/)
[![Jupiter quotes](https://img.shields.io/badge/Quotes-Jupiter-67dfc1?style=flat-square)](https://jup.ag/)
[![Node 24](https://img.shields.io/badge/Node-24-6797ec?style=flat-square)](#run-locally)

[![M8ven Score](https://m8ven.ai/badge/mcp/4lfr3dv1-solana-intelligence-a7pmnq?v=f994f2a373c8dce85c76c15ead56d857)](https://m8ven.ai/mcp/4lfr3dv1-solana-intelligence-a7pmnq?s=readme)
[![Sato Score](https://satohub.ai/api/badge/solana-intelligence)](https://satohub.ai/verify/solana-intelligence)
[![Glama MCP connector](https://img.shields.io/badge/Glama-MCP_connector-bfa8ff?style=flat-square)](https://glama.ai/mcp/connectors/pro.solanaintelligence/solana-intelligence)

[**▶ Watch the pitch · 2:36**](https://youtu.be/sKp1KAu-Ilo) · [**Judge walkthrough**](https://solanaintelligence.pro/judges.html) · [**Open the terminal**](https://app.solanaintelligence.pro/)

<a href="https://youtu.be/sKp1KAu-Ilo"><img src="docs/pitch/flow.gif" width="800" alt="Play the full pitch on YouTube. Preview of Xenos following SOL through the Market Flow replay."></a>

[Captioned preview · 49s](https://solanaintelligence.pro/judges.html#preview) · [Still image](docs/screenshots/market-flow.png) · [Slides](docs/pitch/Deck.pdf) · [Brief](docs/pitch/Brief.pdf) · [Launch post](https://x.com/byrenanmelo/status/2132568487877046469)

</div>

## From a price alert to a decision

| Start here | What you can check |
| --- | --- |
| [Telegram](https://t.me/solanaintelligence_bot?start=SOL) | Ask Xenos about SOL. Choose which moves should bring you back. |
| [Market Flow](https://app.solanaintelligence.pro/) | Replay the price history and inspect the evidence behind a drawdown. |
| [Wallet](https://app.solanaintelligence.pro/?wallet=1) | Read mainnet SOL, SPL and Token-2022 holdings. Linking an address requires a separate ownership signature. |
| [Assisted trade](https://app.solanaintelligence.pro/?trade=solana) | Compare estimated and minimum outputs. Execution requires simulation, limits and a wallet signature. |
| [Public MCP](https://solanaintelligence.pro/mcp) | Query market data from a compatible client with read-only tools. |

> [!NOTE]
> CoinGecko supplied the observations and Jupiter returned the quote. The video uses two simulated x402 payments and one simulated swap. No funds moved.

<details>
<summary><b>Hosted product and public source code compared</b></summary>

The [public edition](https://github.com/4LFR3Dv1/Solana-Intelligence) includes the terminal, market research, wallet inventory, Jupiter previews, creator marketplace and a local MCP adapter. The hosted service also runs Telegram delivery, the Mini App and the remote MCP endpoint. Commercial pricing, referrals and treasury reconciliation stay private.

</details>

[Setup](#run-locally) · [Screenshots](#see-the-workflow) · [CoinGecko](#how-coingecko-api-is-used) · [Solana](#how-solana-is-used) · [Verification](#verification) · [Developer catalog](https://solanaintelligence.pro/developers)

## Try it as a judge

1. [Open the terminal](https://app.solanaintelligence.pro/) and choose **Explore without an account**. Select SOL, open **Replay**, and drag the timeline. Exit replay and switch to **Focus**.
2. In a saved workspace, choose **Investigate SOL**. Check the largest peak-to-trough loss against the seven-day price history. In our recording it was 10.79%. The [CoinGecko](https://www.coingecko.com/) data changes over time.
3. Review a trade for **10 USDC** and choose **Get Jupiter quote**. Compare the estimated and minimum SOL outputs. Stop before signing. The recorded estimate was about 0.175 SOL.

[Judging guide](docs/long-tail.md) · [Market Flow](docs/market-flow.md) · [Test boundaries and reproducibility](docs/long-tail.md#reproduce-the-demonstration)

The x402 walkthrough uses test payments and a simulated swap. A TypeScript buyer checks a creator's volume rule twice with the same request key. It gets the same receipt and the creator records one test sale.

## Public hackathon edition

Run the terminal and marketplace from this repository alone. The public build includes CoinGecko research, Solana token inventory, wallet proof, Jupiter previews, public indexing with explicit consent and the original direct-to-creator x402 protocol. The pricing calculator illustrates a proposed distribution using fixed examples. Commercial pricing, referral attribution, treasury reconciliation and administration are excluded. No paid features are enabled by default. The hosted edition may differ.


Open **Network** to find creator strategies, check a signal or delegate a free watch to Xenos. **Network → Following** opens the feed. **Network → Studio** manages listings, active watches, pending purchases and finalized revenue. See the [creator and agent walkthrough](docs/economy.md#creator-network).

Visit [Developers](http://127.0.0.1:4173/developers) for the service catalog, HTTP examples and OpenAPI. [Explorer](http://127.0.0.1:4173/explorer) shows receipts published with separate payer consent. Both buying and selling are disabled by default. The [economy guide](docs/economy.md) covers the independent buyer and seller flows, test boundaries and recovery.

## Wallet balances and limits

Open **Wallet** as a guest to connect Phantom or another compatible Solana wallet for a read-only snapshot. The server asks the configured mainnet RPC about the public address, native SOL and the associated SPL accounts for USDC and USDT. Closing the guest panel clears the view. In a saved workspace, signing an ownership message links the address until you unlink it. The wallet panel refreshes once a minute while visible. Wallet also lists SPL and Token-2022 balances aggregated by mint, separately from route funds. Stablecoins use a $1 estimate. Unpriced tokens show their mint. Simulated cash appears only under Practice portfolio after a trade review.

**Customize → Agent** controls the per-trade size and the rolling 24-hour CoinGecko data allowance. USDT conversion uses exact input in hundredths of USDT and counts one USDT as one dollar toward the trade cap. Wallet budget is the smaller of the relevant stablecoin balance and the per-trade cap. Network service purchases are separate. Limits cannot control transactions signed outside the app.

Select **USDT → USDC** in Trade for a read-only Jupiter quote. The account reserve comes from the RPC when the USDC account is missing. Wallet signatures, actual network fees and settlement are separate from a quote. A verified address does not authorize spending.

## Run locally

Use Node 24 and npm. Copy `.env.example` to `.env.local` if it does not exist. Set `COINGECKO_API_KEY` server-side for live prices. The app works without a model for structured market research. With no market key, the app reports missing data and cannot price trades. The automated browser check uses a local fixture service.

```sh
npm ci
npm run build
npm start
```

Open the [landing page](http://127.0.0.1:4173/) or go straight to the [terminal](http://127.0.0.1:4173/app). See the [remaster notes](docs/remaster.md) for the shared design system, demo, optional separate origins and image credits. Use `npm run dev` for local UI development. Use the Node server with HTTPS and persistent storage for shared access. Public links point to the current origin. A localhost link only works on the host machine.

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

Run `npm run demo -- --check` after installing Playwright Chromium to try the sandbox without a market key. The [Long Tail guide](docs/long-tail.md) covers video recording, test conditions and the submission checklist.

## Try two separate sessions

1. Choose an agent color and voice on the landing page, then select **Set up my agent**. You can also start at `/app`. Register a handle and password. Choose **Use default layout** or customize assets, agent voice, color, permissions and widgets. Drag the Market Pulse panel on desktop. The compact layout exposes market panels from the top bar.
2. Use **Discover** or press `/` to search by name or symbol, sort by volume or 24h change and watch an asset. Select a coin in Market Flow or in the watchlist. Open the agent below Market Flow to see a price snapshot and draft a question. Enter sends it, Shift+Enter adds a line and Escape minimizes the chat. Select a metric in the reply to inspect its source. Click **Investigate** in Market Flow to save a private report. The optional model bridge is documented in [.si/README.md](.si/README.md). Model calls can incur costs. The assistant shows source metrics when a response cannot be validated.
3. Use **Trade**, enter a USD size and review the current reference. Paper accounts start with $10,000 simulated cash. The ledger excludes fees, slippage and latency. A review expires within one minute.
4. Open your handle, publish your profile, then publish a specific record. In another browser profile, visit `/@handle` or `/@handle/record-id`. Sign in with a different account to follow, clone or review a copy. Copying requests fresh data and requires an independent amount and confirmation.
5. Return to **Activity**. Marking a batch seen advances your cursor. Dismissing an alert is separate. Withholding a profile removes all public records until you publish them again. Previously copied layouts and downloaded information cannot be recalled.

## How CoinGecko API is used

The server reads the Solana ecosystem market list, market charts, pool reserves, OHLC, global metrics and available news. Market Flow uses seven-day price samples, recent quotes, paired returns and volume. Read the [timeline guide](docs/market-flow.md) for the data limits. An asset's price, reported liquidity, observation time and volume baseline provide evidence for the analyst, research cards and trade review. Alerts compare a new observed price with the last baseline, resetting after a crossing or a day. The two-minute background check needs a running server and available upstream data.

## How Solana is used

The server resolves Solana token mints and queries on-chain liquidity via CoinGecko. Wallet Standard and compatible injected wallets can sign a single-use Ed25519 ownership challenge. The verified address persists. No signing authority is delegated. Solana keys and recovery phrases never belong in this project.

Select **Trade → Review trade → Get Jupiter quote** for a live USDC route without sharing a wallet address. Native mainnet execution is off by default. See [Jupiter execution and verification](docs/economy.md#native-swap-review) for the simulation, signing and recovery boundaries.

An optional handoff opens the selected USDC pair on Jupiter. Enter the amount again there, check all route and wallet details, and sign there. A handoff is pending until the owner supplies a signature. The server checks a finalized Solana transaction for a Jupiter v6 instruction, linked signer, time window and matching balance directions. The record uses net USDC and token balance changes. These can include other transfers or SOL rent and do not prove a specific execution price or that the original estimate was filled. Sharing the signature can identify the wallet. Other routes can remain unverified.

## Storage and controls

See [Railway deployment](docs/railway.md) for the production domains, persistent volume and release procedure.

Accounts, scrypt password verifiers, hashed sessions, preferences, monitor baselines, paper balances and publication records live in `.si/private/workspaces.sqlite` by default. Keep this directory and `.si/runs` private. The latter contains analyst inputs and responses. Conversation display history is scoped to a browser tab and account. SQLite is intended for one persistent server. There is no password reset service. Use HTTPS, retain the original Host header and set X-Forwarded-Proto at a trusted proxy. Keep Vite local.

The user can disable personal monitoring, investigations and trade preparation independently. The optional system-wide scanner and Telegram bot use public market data. They are separate from personal alerts. Keep `SI_AUTONOMY=0` and omit the bot token to disable those services.

## Verification

```sh
npm test
npx playwright install chromium
npm run test:space
npm run test:economy
node scripts/visual-check.mjs
```

The workspace check starts an isolated server with an in-memory database, a test signing key, local market fixtures and no real trades. It checks landing and terminal bundle isolation, five viewport widths, keyboard focus, reduced motion, automated axe accessibility rules, personalization, session recovery and the two-account flow. The economy check runs local settlement fixtures and [read-only browser checks](docs/economy.md#demo-runbook). Both live browser checks use the configured CoinGecko account. Screenshots under `evidence/space-test-*` contain test data. Live captures go under `evidence/personal/`.

## December 2026 work

This repository began on December 8, 2026. Work since December 1 for Long Tail includes the CoinGecko integration, Market Flow, Xenos, persistent workspaces, profile publication, follow and clone, assisted copy trading, the journal and native Jupiter swap review. Network lets creators publish rules and sell derived research. The x402 buyer, seller, SDK, MCP server and opt-in Explorer support that workflow. See [provenance](PROVENANCE.md) for earlier interface components and design references.

The rights holder authorized redistribution of the three historical UI adaptations listed in [PROVENANCE.md](PROVENANCE.md). This repository does not grant a license to the legacy code.

## Horizontal construction invariant
Evolve perception, shared context, agent presence, evidence and distribution as interoperable capabilities of one workspace. Do not build independent vertical dashboards, a disconnected chat, or competing state stores. Desktop centers Market Flow between optional side panels. Compact layouts retain a horizontal widget tray. Every increment must preserve an end-to-end interaction and qualify the shared contracts. See [SI-01.1 receipts](docs/SI-01.1.md).

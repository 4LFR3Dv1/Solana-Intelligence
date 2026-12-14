# Long Tail · Consumer Apps with CoinGecko Data

## Link to Your Submission
https://solanaintelligence.pro/judges.html

## Tweet Link
https://x.com/byrenanmelo/status/2132568487877046469

## Public GitHub repository
https://github.com/4LFR3Dv1/Solana-Intelligence

## Demo video
https://youtu.be/sKp1KAu-Ilo

## Project name and one-line pitch
Solana Intelligence — A friend sends you a token. Xenos shows what moved, how far it fell and what $10 could buy before you connect a wallet.

## What role does CoinGecko API play in your project?
CoinGecko powers the replay, investigation and alerts. Market Flow turns historical prices into an interactive replay. Xenos uses price, volume and Solana pool data to explain a move and show the downside. In the recorded SOL example, the price fell 10.79% from a peak to a later low over seven days. Each new observation can change the answer. In production, the same market data powers Telegram alerts that bring users back when an asset they follow moves.

## How does your project use Solana?
Users can inspect Solana liquidity and obtain a Jupiter quote before connecting a wallet. The terminal reads actual mainnet balances and token accounts. The live execution flow requires a linked wallet, transaction simulation and an explicit user signature. Jupiter returned a real quote. The recording shows two simulated x402 payments and one simulated swap. No funds moved in that recording.

## Team members’ X handles
@byrenanmelo

## Any feedback on building with CoinGecko API?
The hardest part of comparing volume was aligning timestamps. A rolling 24-hour volume, its change against the previous 24 hours and a seven-day relative volume answer different questions. Explicit window boundaries and examples for comparing consecutive periods would make it easier to explain those differences to first-time users.

## Anything Else?
Start with the guest experience at https://app.solanaintelligence.pro/ and replay SOL in Market Flow. Sign in to save an investigation or preview a trade. For a second entry point, open https://t.me/solanaintelligence_bot?start=SOL to inspect a live observation without subscribing. The public repository contains the runnable hackathon edition. Developers can ask the same market questions through our public read-only MCP endpoint at https://solanaintelligence.pro/mcp. Telegram delivery and the hosted MCP server run separately from the public edition.

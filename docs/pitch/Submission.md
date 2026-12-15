# Long Tail · Consumer Apps with CoinGecko Data

Verified on Superteam after saving and reloading on December 15, 2026.

## Link to Your Submission

https://solanaintelligence.pro/judges.html

## Tweet Link

https://x.com/byrenanmelo/status/2132983039861178662

## Public GitHub repository

https://github.com/4LFR3Dv1/Solana-Intelligence

## Demo video

https://youtu.be/mP5XbG7Nzc4

## Project name and one-line pitch

Solana Intelligence — Customize Xenos to explain Solana price moves in plain English and follow them on Telegram, powered by CoinGecko.

## What role does CoinGecko API play in your project?

“Would a 5% fall in SOL have triggered my alert?” Xenos reads seven days of CoinGecko prices and measures each drop from the highest price seen so far. Move the threshold and the chart highlights exactly when it was crossed. The pitch shows 10.79% at 0:35 and 12.45% at 0:50 because the two recordings cover different seven-day windows.

CoinGecko also supplies trading volume and Solana pool data. Xenos compares volume with the seven-day average, shows reported liquidity and uses fresh prices for Telegram alerts.

## How does your project use Solana?

A buyer can ask “What would 10 USDC get me?” without sharing a wallet address. Jupiter quotes a route on Solana with the estimated output, minimum received and fees. The recorded quote was about 0.175 SOL.

Connect Phantom and the terminal reads SOL and token balances directly from Solana mainnet. Linking the wallet proves ownership. Each live swap still requires a limit check, transaction simulation and the user’s signature.

The video used a real quote and simulated two x402 payments and one swap. No funds moved.

## Team members’ X handles

@byrenanmelo

## Any feedback on building with CoinGecko API?

A user asking “Did volume double?” can mean two different things. In our demo, volume reached 1.80× the seven-day average. That tells us whether trading was unusually active, but it doesn’t tell us how much volume grew since yesterday. A worked example using CoinGecko’s timestamped volume data to compare consecutive 24-hour windows, including how to handle a missing sample at the boundary, would help developers label both measures accurately.

## Anything Else?

Try https://solanaintelligence.pro/#agent without an account or wallet. Pick SOL and switch from Beginner to Analytical. Xenos explains the same move in everyday language or shows the seven-day price range. The 38-second tour on the judge page shows the latest interface.

At https://solanaintelligence.pro/#network, move the threshold to see which drops would have caught your attention. Take SOL with you at https://t.me/solanaintelligence_bot?start=SOL and use /watch SOL.

At 1:39 in the pitch, an agent buys a creator’s volume check in a simulated x402 transaction. A retry returns the same receipt. The 10% platform fee is a proposal.

The README covers the runnable public edition. Telegram and the read-only MCP tools at https://solanaintelligence.pro/mcp run on the hosted service.

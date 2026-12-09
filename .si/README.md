# Solana Intelligence agent

This directory contains the public identity and bridge wiring for the Solana
Intelligence agent. The Ed25519 seed never lives in this repository.

## Identity

| Field | Value |
| --- | --- |
| Principal | `solana-intelligence` |
| Key id | `solana-intelligence-v1` |
| Capability | `responses` |
| Route | `solana-intelligence-native-v2` |
| Model | `deepseek-ai/DeepSeek-V4.1-Flash-1017` |
| Executor | `railway-nebius-worker` |
| Domain | `solana-intelligence` |

The Router route is dedicated to this project. The domain budget is
`250000` µUSD, `524288` input tokens and `65536` output tokens, with
`max_inflight=1`. The per-request ceiling follows the route bound:
`59000` µUSD, `131072` input tokens, `16384` output tokens.

`.si/catalog-addition.json` is the exact additive catalog entry applied to the
Router journal. It contains only the public key, principal, agent, domain and
route; the seed never leaves the Ubuntu host.

## Bridge

The bridge runs on the Factory Ubuntu host and binds only to loopback:

```text
127.0.0.1:18764
```

Service:

```bash
sudo systemctl status solana-intelligence-bridge
sudo systemctl restart solana-intelligence-bridge
sudo journalctl -u solana-intelligence-bridge -n 50
```

The bridge SQLite ceiling is 500 calls. To reset the local counter, stop the
service, remove the `bridge/` state directory and start it again.

The bridge token is stored at
`/home/renan/.local/share/llmrouter/qualifications/solana-intelligence-20261208/bridge.token`
on the Ubuntu host. Locally, only the tunnel-facing token is placed in
`.env.local` as `SI_AGENT_BRIDGE_TOKEN`; never commit it.

## Windows transport

This workstation does not have Tailscale and cannot reach the Router directly.
Open the SSH tunnel before using `/api/agent`:

```powershell
pwsh -File scripts/si-bridge-tunnel.ps1
```

Then check:

```powershell
curl http://127.0.0.1:18764/healthz
```

Expected health:

```json
{"status":"alive","mode":"interactive","route":"solana-intelligence-native-v2","principal":"solana-intelligence","models":["deepseek-ai/DeepSeek-V4.1-Flash-1017"]}
```

## Usage

```powershell
# one-shot smoke test through the bridge
npm run agent:smoke -- "Responda apenas SOLANA_INTELLIGENCE_OK."

# HTTP endpoint (server on 127.0.0.1:4173)
$body = @{ prompt = 'Responda apenas SOLANA_INTELLIGENCE_OK.'; max_output_tokens = 1024 } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:4173/api/agent' -ContentType 'application/json' -Body $body
```

## Receipts

Real executions through this bridge:

```text
request   f6a49fd0de2f4d74ff47ab1ab082105fce6a46c0a21ad0ecd880b67b261d8a76
route     solana-intelligence-native-v2
usage     41 input / 19 output tokens
cost      36 µUSD
overrun   false
result    be1fb268810de086

request   72f13b57c68d2e4a262a7750752951c827eb81e20f155c446e694d82b7ea5601
route     solana-intelligence-native-v2
usage     41 input / 34 output tokens
cost      54 µUSD
overrun   false
result    1193ee2a6bb2a551

request   68a16527e80b613875a631f01e5fb0c777d471716cc2e9c2180d1ba6e45c97dc
route     solana-intelligence-native-v2
usage     41 input / 25 output tokens
cost      43 µUSD
overrun   false
result    33817a6f884fe8d2

request   278ece71bab5cefeaa7f51e1645426467760f7bcacde27fa503b043f04c9230a
route     solana-intelligence-native-v2
usage     41 input / 19 output tokens
cost      36 µUSD
overrun   false
result    7140dbcea7c50adf
```

Total: 169 µUSD, all `Completed`, no overrun.

## Live product runs

Real executions through the app pipeline after the reservation recovery:

```text
run   run_ced4f76ec4a494c7   investigation   867 in / 1139 out   9 blocks
run   chat_54433dc0313e3a89  chat            889 in / 1340 out  10 blocks, 3 commands
run   chat_55db8c3f4a8e8951  chat (island)   885 in / 1296 out   6 metrics
run   chat_3115e75aaf0daf97  chat (MET)      863 in / 1447 out   9 blocks, 28 s
run   chat_a849b2e17c94358e  chat (Meteora, SOL focused)  863 in / 1107 out  9 blocks
```

Chats resolve both symbol and asset name (“Meteora” → MET), so the selected
asset is only a fallback. Assets outside the deep 12 keep a finding with `--`
RVOL instead of dropping the evidence; the island thread stays open across
focus changes.

Interactive chats run at `reasoning.effort=low`, a 6000-token output ceiling and a
120 s client timeout. High effort could spend the whole output budget before the
JSON was emitted, which the worker reported as `stream_validation: Unavailable`
and the app surfaced as a 90 s bridge timeout.

Chat answers carry the frozen observation. Without it the island rejects the
finding as *invalid evidence* even when the text is correct, and the dossier
never receives the run.

A chat at the old 1600-token ceiling ended in `response.incomplete` and left the
reservation `Unknown`; the chat ceiling is now 4096 output tokens.

## Recovering a stuck reservation

`max_inflight=1` means one request left in `CancelRequested` or `Unknown` blocks
the whole route: the bridge refuses to start with *not locally admissible*.
Reconcile it with the executor identity, never with the client key.

From the `llmrouter-worker` Railway service (the container carries
`LLMR_EXECUTOR_SEED_HEX`, `LLMR_SERVER_PUBLIC_B64`, `LLMR_ROUTER_URL`,
`LLMR_AUDIENCE` and `LLMR_EXECUTOR_KEY_ID`):

1. Write the executor seed to a `0600` file and base64-decode the server public
   identity to `server.json`.
2. Inspect the request:
   `llmrouterctl rpc "$LLMR_ROUTER_URL" "$LLMR_AUDIENCE" "$LLMR_EXECUTOR_KEY_ID" seed server '{"op":"inspect","args":{"principal":"solana-intelligence","request":"<request-id>"}}'`
3. Reconcile the returned ticket as absent:
   `{"op":"reconcile","args":{"ticket":<ticket>,"outcome":{"Absent":{"proof":"<sha256>"}}}}`
4. Restart `solana-intelligence-bridge` and confirm `/healthz` is `alive`.

The bridge leaves provider streams that fail validation
(`stream_validation: Unavailable`) in `Unknown`; the app surfaces the 502 and
records the failed run in the journal instead of inventing a finding.

## Autonomy and memory

`server/agent/autonomy.mjs` is a single server-side director. It scans the real
`/api/events` registry, picks the highest-quality event above
`SI_AUTONOMY_MIN_QUALITY` (default `0.25`) and only starts when no user chat
happened in the last two minutes, ten minutes passed since the last mission,
fewer than four missions ran in the hour, and the event key
(`evt_SYMBOL_TYPE`) was not investigated in the last hour.

The mission is exposed at `/api/autonomy`:

```text
idle -> recognizing -> investigating -> finding -> dialogue -> idle
```

The client mirrors it: Xenos travels to the event's asset anchor, tethers while
the LLMRouter works, the evidence widget materializes, an `UNPROMPTED` message
appears in the island, and Xenos returns to the dock while the evidence remains.
`SI_AUTONOMY=0` disables the director; `SI_AUTONOMY_ALLOW_SCAN=1` enables the
rehearsal endpoint `POST /api/autonomy/scan`.

Memory lives in `.si/memory.json` (gitignored): event key, symbol, type,
quality, run, status and hypothesis. It survives restarts and feeds both the
dedupe/cooldown check and the chat prompt, so Xenos can answer what it
investigated. Autonomous runs are journaled with `kind: "auto"`,
`autonomous: true` and the triggering event.

## Provenance and news

Each observation now carries a host-side trace of the CoinGecko calls that
produced the focal asset's evidence: endpoint, status, latency and `cache`/`live`.
The Evidence tab shows the trace below the run receipt (run, calls, latency,
model, tokens, observation). Each metric block also carries its source family;
the floating evidence widget shows the call count and total latency.

The real `/news` (coin-specific) and `/insights` feeds are fetched with the
observation, cached for five minutes and filtered to the asset. They appear as
`Context` in Evidence with source and time, and in the prompt as host context.
The model may use them qualitatively; it may not quote numbers from them or
treat them as price evidence. The trace records those calls too.

Example: `chat_fe5b2b67f3a94e02` (SOL) used 9 traced calls, 488 ms, 1722 in /
1261 out and four real headlines.

## Chat surface

The island is a real run console, not a black box:

- The server streams real stages over SSE: `observation frozen` (with call and
  headline counts), `waiting for the LLMRouter`, `LLMRouter · model`, and
  `compiling · blocks`. The latest stage is shown while waiting; the message
  keeps the full stage list and the run duration.
- The model's first text block is extracted from the streaming JSON on the
  server and forwarded as `token` events. The island renders a live agent bubble
  that grows token by token, then replaces that same message with the compiled
  finding and metric chips.
- Every metric chip is clickable. It opens the matching CoinGecko calls inline
  with `cache`/`live`, endpoint, latency and status; the full trace remains in
  Evidence. Chips use the source family and `source_ref` as the match key.
- The run receipt shows calls, trace latency, run duration, model, tokens and
  observation. The conversation persists in `localStorage`; `/clear` resets it.
- Market-wide questions (market, breadth, dominance, trending, summary,
  portfolio) use a separate `MARKET` observation: global market cap/volume,
  BTC dominance, breadth, surges, top mover/gainer/loser, volume concentration,
  real recognition events and general news. They do not hijack the focused
  dossier and do not create an asset finding; asset questions still use the
  frozen asset observation.
- The host selects and validates the data; the model does not choose tools.
  This is the deliberate difference from the reference recipe: fewer theatrical
  tool calls, reproducible evidence, no invented numbers.

## Public Telegram

Telegram is per observer, not tied to the owner. Each user connects their own
chat to a bot:

1. Create a bot with `@BotFather` (`/newbot`), for example `XenosIntelBot`.
2. Put the token in `.env.local` as `SI_TELEGRAM_BOT_TOKEN=...` and restart.
3. The server calls `getMe`; the global strip shows `TELEGRAM @XenosIntelBot`.
4. Users open `https://t.me/XenosIntelBot` and send `/start`. The server stores
   their chat in `.si/telegram.json` (gitignored) and confirms the subscription.
5. Every completed autonomous finding is broadcast to all registered chats;
   `/stop` disconnects.

The token stays server-side and is never bundled; the page only renders an
anchor to the bot. For a deployed instance, set the token in the server
environment and mount a volume for `.si/telegram.json` and `.si/memory.json`
(or accept that observers must send `/start` again after a restart).


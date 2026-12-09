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


# impl-hermes — the primary's decision surface

Python plugin for a Hermes Agent that acts as the constellation's primary.
It receives `rsi-request` reports over A2A, decides, and records the verdict.

**It edits nothing.** Improvement is produced and verified on the harness side,
in a development copy; this plugin only decides whether that work should happen.
That separation is what keeps the judge out of the improver's hands.

## How reports arrive

`pre_gateway_dispatch` fires for every inbound message. An A2A message carrying
an `rsi-request` is **filed into the inbox and kept out of the turn stream** — a
report is an artefact to review, not a question to answer. Everything else passes
through unchanged:

| Inbound | Behaviour |
|:--|:--|
| A2A + valid `rsi-request` | filed, dispatch skipped |
| A2A + ordinary message | passes through |
| report pasted into another platform | passes through (not the intake path) |
| A2A + malformed report | passes through, warning logged |

Intake never raises: a bad report cannot break the gateway.

## Tools

| Tool | Purpose |
|:--|:--|
| `rsi_review` | List pending reports; mark each actionable or not by the policy thresholds |
| `rsi_decide` | Record `accepted` / `deferred` / `rejected` with a reason; returns the reply for the sender |

## Hooks

- `pre_gateway_dispatch` — A2A intake (filing, not answering)
- `on_session_start` — a short note when reports are waiting; never blocks

## Install

Copy `rsi/` to `~/.hermes/plugins/rsi/`. Settings appear under the plugin's
`rsi.*` keys (`enabled`, `workdir`, `min_count`, `min_growth`, `cooldown_hours`,
`require_human_review`).

## Test

```bash
python3 -m unittest rsi.tests rsi.tests_intake -v   # 16 tests, stdlib only
```

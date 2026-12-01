# impl-hermes — the primary's decision surface

Python plugin for a Hermes Agent that acts as the constellation's primary.
It receives `rsi-request` reports, decides, and records the verdict.

**It edits nothing.** Improvement is produced and verified on the harness side,
in a development copy; this plugin only decides whether that work should happen.
That separation is what keeps the judge out of the improver's hands.

## Tools

| Tool | Purpose |
|:--|:--|
| `rsi_review` | List pending reports; mark each actionable or not by the policy thresholds |
| `rsi_decide` | Record `accepted` / `deferred` / `rejected` with a reason; returns the reply for the sender |

## Hook

`on_session_start` returns a short note when reports are waiting. It never blocks
a session — this capability is advisory by design.

## Install

Copy `rsi/` to `~/.hermes/plugins/rsi/`. Settings appear under the plugin's
`rsi.*` keys (enabled, workdir, min_count, min_growth, cooldown_hours,
require_human_review).

## Test

```bash
python3 -m unittest rsi.tests -v    # 11 tests, no dependencies
```

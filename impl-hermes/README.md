# impl-hermes — the primary's decision surface

Python plugin for a Hermes Agent that acts as the constellation's primary.
It observes its own tool calls, receives `rsi-request` reports over A2A,
decides, and records the verdict.

**It edits nothing.** Improvement is produced and verified on the harness side,
in a development copy; this plugin only decides whether that work should happen.
That separation is what keeps the judge out of the improver's hands.

## What it does

```mermaid
flowchart LR
  T[post_tool_call / on_session_end] --> O[observe: signature]
  O --> S[rsi/observations/*.xml]
  S --> P{policy}
  P -- crossed --> U[send request over A2A]
  A[A2A rsi-request] --> I[file into inbox]
  I --> R[rsi_review]
  R --> D[rsi_decide]
  D -- accepted --> H[dispatch handoff to a harness instance]
```

Observation covers **this agent's own tool calls**, not a harness session:
`post_tool_call` supplies the status and tool name, `on_session_end` supplies
completion. The resulting records use the same signature and segment format as
the harness side, so both feed one ledger; `subject` namespaces differ
(`tool:<name>` here, `skill:`/`tool:` there), so the statistics never mix.

## Tools

| Tool | Purpose |
|:--|:--|
| `rsi_review` | List pending reports; mark each actionable or not by the policy thresholds |
| `rsi_decide` | Record `accepted` / `deferred` / `rejected` with a reason; on acceptance, dispatch the handoff |

## Hooks

| Hook | Purpose |
|:--|:--|
| `post_tool_call` | Observe a tool outcome as a signature |
| `on_session_end` | Observe an unfinished session as a signature |
| `pre_gateway_dispatch` | File an inbound A2A report instead of answering it |
| `on_session_start` | A short note when reports are waiting; never blocks |

## Freezing

`rsi.disabled: true` refuses every operation at runtime without unloading the
plugin, so a running agent can be stopped without editing code.

## Install

Copy `rsi/` to `~/.hermes/plugins/rsi/`. Settings appear under the plugin's
`rsi.*` keys (`enabled`, `workdir`, `min_count`, `min_growth`, `cooldown_hours`,
`require_human_review`, `improve_agent`, `disabled`).

## Test

```bash
python3 -m unittest rsi.tests rsi.tests_intake rsi.tests_decide rsi.tests_observe -v
```

# astra-harness-rsi

**Recursive self-improvement as an Astra Harness capability.**

RSI here is not a separate agent role — it is a capability the harness gives every instance that
runs it: an orchestrator, an executor, a headless job. Instances observe; the primary decides;
improvements are made in a development copy and travel to production through git.

## The design it sits on

RSI runs inside the [multi-agent constellation](https://github.com/alrcatraz/astra-agent-constellation):
**one orchestrator** - the primary, and the only agent the user talks to - plus **executors**
that do the work on their own machines without ever talking to the user, and a **guardian**
on a separate physical machine that recovers every other agent. Each running agent is an
*instance*; RSI is a capability every instance carries, not a role of its own.

## The shape

```mermaid
flowchart TD
    A[Production instance<br/>always on, cheap] --> B{Threshold met?<br/>count + rate, cooldown}
    B -->|not yet| A
    B -->|yes| C[A2A rsi-request<br/>negotiation, not dispatch]
    C --> D[The primary decides<br/>may ask the user]
    D --> E[Improve in the development copy<br/>then verify]
    E --> F[git]
    F --> G[Production copy]
```

## The one hard boundary

**A candidate may revise the method; it may not revise the judge.**

The verification suite, the safety principles and this contract are `immutable`: no agent may modify
them. Everything else — skills, hooks, presets — is fair game, with rollback through git.

## Repository layout

| Path | Contents |
|:--|:--|
| `spec/` | **The contract.** Authoritative. Both implementations must follow it. |
| `impl-dsh/` | TypeScript plugin for DeepSeek Harness (DSH) and Astra Harness. |
| `impl-hermes/` | Python implementation as a Hermes Agent plugin (the primary bridge). |
| `docs/` | Design documentation (mkdocs). |

## Data formats

- Authoritative: Guile Scheme (`.scm`), git-pinned, reviewed as the artefact itself.
- Runtime buffers: XML, converted through SXML.
- No JSON as a persistence format.
- Configuration that belongs to the upstream harness keeps its upstream format — compatibility
  outranks uniformity.

## Status

The contract and both implementations are in place under `impl-dsh/` and `impl-hermes/`. See
`docs/design/` for the reasoning and the decisions that led here.

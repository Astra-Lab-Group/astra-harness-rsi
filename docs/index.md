# Astra Harness RSI

Recursive self-improvement, as a capability of the harness rather than a separate agent.

This site holds the reasoning and the decisions; the **contract** lives in `spec/` and the
implementations in `impl-dsh/` (TypeScript) and `impl-hermes/` (Python).

## Read in this order

1. **[Design](design/design.md)** — what the capability is, where it lives, and where the boundary is.
2. **[Decisions](design/decisions.md)** — the choices made and what was rejected, with reasons.
3. **[Contract](spec/README.md)** — the exchange formats both implementations must honour.

## The one rule

> A candidate may revise the method; it may not revise the judge.

Skills, hooks and presets are method. The verification suite, the safety principles and the contract
are judge. Nothing that an improvement could use to certify itself is editable by that improvement.

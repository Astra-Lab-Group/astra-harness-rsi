# astra-dsh-rsi

Status: implemented — observation, policy, ledger, decision, handoff, transport.
Scope: how this package turns the contract in [`astra-harness-rsi/spec`](https://github.com/Astra-Lab-Group/astra-harness-rsi/tree/main/spec) into a harness capability.

## Shape

```mermaid
flowchart TD
  A[instance: record signature] --> B[segments: rsi/observations/*.xml]
  B --> C{policy: count + growth + cooldown}
  C -- below --> B
  C -- crossed --> D[request XML over A2A]
  D --> E{receiver decides}
  E -- rejected --> F[decisions ledger]
  E -- deferred --> F
  E -- accepted --> G[handoff to an improver]
  G --> H[development copy: produce a diff]
  H --> I[validate on a pre-registered set]
  I --> J[ledger entry: adopted or rejected]
  J --> K[git to production copies]
```

## Every instance gets every operation

| Module | Operation |
|:--|:--|
| `observation.ts` | append observations to bounded XML segments |
| `policy.ts` | group by signature, evaluate thresholds |
| `request.ts` | render and parse the request payload |
| `uplink.ts` | deliver a request over A2A |
| `inbound.ts` | route a received request or handoff |
| `interceptor.ts` | answer a hand-off at the A2A boundary instead of executing it |
| `decision.ts` | decide, with the basis recorded |
| `improve.ts` | parse a handoff, accept or refuse it |
| `ledger.ts` | append improvement evidence |

Role is a deployment choice, not a build: `canImprove` and `writeLedger` decide
what an instance exercises. Nothing is compiled out, so moving an instance from
serving to primary is configuration, not a rebuild.

## Why observation is cheap and coarse

A signature is `stage × category × subject` — three fields, not an error message.
Enough to count and cluster, cheap enough to write on every failing task. Detail
stays in the session, reachable through `sessionRef`, and is never copied into
the observation file.

Segments are bounded files rather than one growing document: appending to a
single file would rewrite everything on each record. Each instance has its own
deployment directory, so there is exactly one writer and no locking.

## Why the policy needs growth, not just a count

A fixed floor misfires in both directions: too low and chronic noise triggers
constantly, too high and a genuine regression never crosses it. The window is
compared against the one before it — a signature that always happens is not a
regression, and a new one is unbounded growth. Cooldown is the third condition:
while a fix is being evaluated, filing again would stack work on unresolved
evidence.

## Why a decision records its basis

An operator reading the ledger needs to know whether a rejection came from the
floor, from the growth check, or from a human. `DecisionBasis` keeps those apart
so a refusal can be revisited on its merits instead of being an opaque "no".

## Why refusals are first-class

A handoff can be declined for a named reason — no development copy, no evidence,
too few samples, or a subject this instance does not own. Naming the reason lets
the sender route elsewhere; silence would leave the report stuck.

## Why a hand-off is answered at the protocol boundary

A2A treats every inbound message as a prompt for the session. A hand-off is not
one: it names a pattern and the rules for proving a change, and its answer is a
plan or a refusal. Answering it in the executor — before any prompt is derived —
keeps it out of the turn queue, where it would compete with the operator's real
work. The RSI package supplies the interceptor; the A2A package decides where it
runs, because only the transport knows a message was about to become a turn.

## Why requests carry advice but not patches

A sender has the freshest failure context, so its hypothesis is worth carrying.
But a patch produced by the party being improved, applied without independent
verification, is exactly the self-certification the contract forbids.

## Freezing

`disabled: true` refuses every operation at runtime without unloading the plugin,
so a bad improvement can be stopped without agent involvement.

## Tests

`tests/rsi.spec.ts`, `tests/improve.spec.ts`, `tests/full.spec.ts` — 25 cases
covering the four threshold decisions, XML round-trips, ledger paren balance,
handoff refusal reasons, decision bases, inbound routing and the A2A envelope.

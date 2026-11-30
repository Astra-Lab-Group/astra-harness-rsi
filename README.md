# astra-harness-rsi

**Recursive self-improvement as an Astra Harness capability.**

RSI here is not a separate agent role — it is a capability the harness gives every instance that
runs it: an orchestrator, an executor, a headless job. Instances observe; the primary decides;
improvements are made in a development copy and travel to production through git.

## The shape

```
观察（生产实例，廉价常开）
   → 阈值触发（计数 + 同比，冷却期）
   → A2A rsi-request（协商，不是派活）
   → 主星决策（可询问用户）
   → 开发副本改进 + 验证
   → git → 生产副本
```

## The one hard boundary

**A candidate may revise the method; it may not revise the judge.**

The verification suite, the safety principles and this contract are `immutable`: no agent may modify
them. Everything else — skills, hooks, presets — is fair game, with rollback through git.

## Repository layout

| Path | Contents |
|:--|:--|
| `spec/` | **The contract.** Authoritative. Both implementations must follow it. |
| `impl-ah/` | TypeScript implementation for Astra Harness. |
| `impl-hermes/` | Python implementation as a Hermes Agent plugin (the primary bridge). |
| `docs/` | Design documentation (mkdocs). |

## Data formats

- Authoritative: Guile Scheme (`.scm`), git-pinned, reviewed as the artefact itself.
- Runtime buffers: XML, converted through SXML.
- No JSON as a persistence format.
- Configuration that belongs to the upstream harness keeps its upstream format — compatibility
  outranks uniformity.

## Status

Contract drafted; implementations next. See `docs/design/` for the reasoning and the decisions
that led here.

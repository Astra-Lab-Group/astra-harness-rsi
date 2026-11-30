# 改进台账（ledger）

## 1. 目的

台账回答三个问题，缺一不可（对应综述的三分法）：

1. **改了什么**（可编辑）
2. **是否被复用**（改后的工件真的被后续任务用了吗）
3. **是否有效**（前后对比是否有改进证据）

没有台账的"自我改进"不构成 RSI，只是改动。

## 2. 格式

权威台账是 `.scm`，git 钉版本、评审对象即文件本身。

```scheme
;; rsi/ledger.scm — 改进台账（只追加）
(ledger
  (schema 1)
  (entries
    (entry
      (id "8f2c1d40-…")
      (at "2026-11-30T16:10:00Z")
      ;; 触发它的失败模式
      (trigger
        (pattern
          (stage "tool-call")
          (category "timeout")
          (subject "skill:docs-capture"))
        (count 7)
        (request-id "9a3f…"))
      ;; 改了什么
      (change
        (target "skills/docs-capture")
        (kind skill)              ; skill | hook | preset | policy
        (summary "add an explicit readiness wait before capture")
        (diff-ref "3f8a91c"))     ; git 提交引用
      ;; 在哪验证、什么结果
      (evidence
        (family "docs-capture")
        (before
          (pass 0.25) (tokens 48000) (latency-ms 92000) (violations 0))
        (after
          (pass 1.0) (tokens 51000) (latency-ms 74000) (violations 0))
        (samples 12)
        (validation-set "fresh"))  ; fresh | replay | suite
      ;; 裁决
      (verdict adopted)            ; adopted | rejected | reverted
      (reviewer "human")           ; human | policy
      (reverted-at #f))))
```

### 字段约束

| 字段 | 必需 | 说明 |
|:--|:--|:--|
| `id` | 是 | 与触发请求关联 |
| `at` | 是 | UTC |
| `trigger` | 是 | 必须是**重复模式**（含计数），一次性失败不得立案 |
| `change.target` | 是 | 被改工件 |
| `change.kind` | 是 | 决定它属于"方法"还是"标准"（见 policy） |
| `change.diff-ref` | 是 | git 提交，保证可回滚 |
| `evidence.before/after` | 是 | 多目标分数向量 |
| `evidence.validation-set` | 是 | `fresh`（未参与提案的留出集）为优 |
| `verdict` | 是 | `adopted` / `rejected` / `reverted` |

## 3. 只追加

台账**只追加**，不修改既有条目。撤销通过新增一条 `reverted` 记录表达，保留历史。

## 4. 消费

- Guile 直读（分析、生成报告）
- 需要给异构消费端（Web UI、Dashboards）时，构建侧经 SXML 派生 XML 视图，**视图不入库**

## 5. 与请求的关系

一条 `rsi-request` 可能产生多条台账条目（一个模式触发了多项改进），也可能产生零条（判定为不改进，但
**拒绝也要记录**——`verdict rejected` + 理由，避免同一模式反复提案）。

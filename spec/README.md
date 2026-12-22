# RSI 契约总览

> 本目录是**权威契约**。两个实现（`impl-dsh/` TypeScript、`impl-hermes/` Python）必须符合它；
> 契约变更先于实现变更。

## 1. 范围

本契约定义 **Astra Harness 的 agent 级 RSI（递归自我改进）能力**的交换格式与数据形状。
它不定义：UI 呈现、模型选择、具体聚类算法。

## 2. 三层结构

```
观察（observation）  →  请求（request）  →  改进（improvement）
   生产实例产生           经 A2A 送达           在开发副本执行
```

## 3. 不可变边界（MUST）

**裁判 J 不可被改进者修改。** 具体到本仓库：

| 类别 | 归属 | 可被 RSI 修改 |
|:--|:--|:--|
| `spec/`（本契约） | 权威 | **否** |
| 验证套件（测试、用例） | 裁判 | **否**（须独立审查，见 `spec/verification.md`） |
| 策略、技能、钩子 | 方法 | **是** |
| 台账（历史记录） | 证据 | 只追加，不修改 |

## 4. 文件索引

| 文件 | 内容 |
|:--|:--|
| [`observation.md`](observation.md) | 观察记录的形状与分段 XML 格式 |
| [`request.md`](request.md) | A2A `rsi-request` 消息格式与路由 |
| [`ledger.md`](ledger.md) | 台账 `.scm` schema |
| [`policy.md`](policy.md) | 策略配置项定义 |
| [`verification.md`](verification.md) | 验证与准入规则 |

## 5. 数据格式约定

- **权威数据**：Guile Scheme（`.scm`）
- **运行时缓冲**：XML（经 SXML 与 `.scm` 互转）
- **禁止**：json / jsonl 作为持久格式
- **上游兼容部分**（DSH 定义的配置）保持原格式，不迁移

## 6. 版本

契约版本随仓库 semver；不兼容变更提升 major。

## 7. 界面（不在本契约内）

界面**不是契约的一部分**：契约定义数据形状与判定规则，界面如何呈现是实现的自由。
但有一个约束必须由契约说清，否则实现会漂移：

> **界面只呈现，不判定。** 阈值、准入规则、拒绝理由由服务端产生；
> 界面的每个操作都必须调用服务端工具（`rsi_review` / `rsi_decide`），
> 不得在客户端重算「某项是否可执行」。

理由：两处判定必然漂移，而漂移之后用户看到的状态与实际生效的状态会不一致——
这在改进系统里是最坏的失败模式（用户以为批准了一项不会生效的改进）。

界面的具体设计见实现侧文档：`packages/astra/rsi/docs/design/gui.md`。

# RSI 请求（rsi-request）

## 1. 何时产生

实例的观察累积到阈值后，向上级发起一次请求。阈值判定见 [`policy.md`](policy.md)。

## 2. 传输

**A2A**。理由见蓝图 ADR 0008：请求不产生"执行并返回结果"，属于对等协商，不是派活。

- 执行者 → 本机上级（任意 tier）
- `secondary` / `relay` → 转交 `primary`
- `primary` 不可用时由看护者兜底受理

## 3. 消息形状

A2A message 的 `parts` 中带一个结构化 part：

```xml
<rsi-request schema="1" id="<uuid>" agent="<agent-name>" at="2026-11-30T15:04:05Z">
  <pattern stage="tool-call" category="timeout" subject="skill:docs-capture">
    <count>7</count>
    <firstAt>2026-11-28T09:12:00Z</firstAt>
    <lastAt>2026-11-30T14:58:00Z</lastAt>
    <baselineCount>1</baselineCount>
    <samples>3</samples>
  </pattern>
  <hypothesis>fixture 未等待就绪即截图，导致 URL 永不出现</hypothesis>
  <suggestion>在捕获脚本中加入显式 waitFor</suggestion>
  <evidence>
    <sessionRef>a8431e77</sessionRef>
    <sessionRef>c31f9b02</sessionRef>
  </evidence>
</rsi-request>
```

### 字段语义

| 字段 | 必需 | 说明 |
|:--|:--|:--|
| `@id` | 是 | **幂等键**：重复发送同一 id 不重复立案 |
| `@agent` | 是 | 发起实例 |
| `pattern/*` | 是 | 三元组 + 频次统计 |
| `count` | 是 | 窗口内出现次数 |
| `baselineCount` | 是 | 上一周期同签名次数（用于同比，见 policy） |
| `samples` | 否 | 已附带的样本数 |
| `hypothesis` | 否 | 发起方的归因猜测（**允许**，但不带补丁） |
| `suggestion` | 否 | 改进方向建议（**允许**，仅为文字） |
| `evidence` | 否 | 可供深挖的会话引用 |

**MUST NOT**：请求中携带可直接应用的补丁。改进必须由具备验证能力的一方生成。

## 4. 接收方行为

| 情形 | 行为 |
|:--|:--|
| `tier=primary` | 受理，进入决策 |
| `tier=secondary` / `relay` | 转交 primary，附原始载荷不改写 |
| 无 RSI 能力 | **明确拒绝并说明原因**，不静默丢弃 |
| 同一 `@id` 已受理 | 幂等返回既有状态 |

## 5. 持久化

请求作为一条 A2A task 存储（A2A 插件已有的原子写、有界保留）。发送方在**成功送达前**保留本地记录并重试；
送达后本地记录可标记为已移交。

## 6. 决策结果

受理方按 [`policy.md`](policy.md) 判定是否改进，结果写入 [`ledger.md`](ledger.md) 的台账，
状态回传发起方（`accepted` / `deferred` / `rejected` + 理由）。

## 4. 入站拦截（执行者侧）

A2A 的 `SendMessage` 默认把内容当作**需要执行的 prompt** 送进会话。这对 `rsi-improve`
是错的：改进交接不是会话任务，把它塞进会话会让它和用户的实际工作争抢上下文，
而且它需要的是「产出 diff 并验证」，不是「回答一个问题」。

### 拦截规则

在把消息交给会话之前，检查第一个文本 part 是否携带 `rsi-improve` 标记：

| 情形 | 行为 |
|:--|:--|
| 携带且可解析 | **不进会话**；交给 RSI 接收器，返回其应答（接受计划或具名拒绝） |
| 携带但不可解析 | 不进会话；返回错误说明，不静默成功 |
| 不携带 | 原有路径（进会话执行） |

### 应答形态

拦截后的应答仍是一条 A2A `Message`，文本是 `<rsi-decision>` 或拒绝说明——
调用方按原有协议处理，不需要知道走的是哪条路径。

### 为什么在 A2A 层而不是 RSI 包里

拦截发生在**协议边界**：只有那里知道"这条消息将要进会话"。RSI 包只回答
"这条交接我接不接"，不决定传输。职责分开后，两者都能独立测试。

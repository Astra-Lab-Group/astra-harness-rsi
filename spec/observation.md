# 观察记录（observation）

## 1. 目的

生产实例在运行中积累的**失败信号**。它必须极其廉价（每次任务结束写一条），且**不依赖任何接收方**
——即使主星不可用，观察也不丢失。

## 2. 粒度：三元组签名

一条观察的"签名"是三元组，**不是完整错误文本**：

| 字段 | 说明 | 例 |
|:--|:--|:--|
| `stage` | 失败发生在哪个阶段 | `tool-call` / `verification` / `startup` |
| `category` | 粗粒度错误类别 | `timeout` / `permission` / `not-found` / `assertion` |
| `subject` | 涉及的技能或工具标识 | `skill:docs-capture` / `tool:bash` |

理由：三元组足以计数与聚类，又不需要解析全文；完整上下文在按需深挖时再从会话轨迹取。

## 3. 存储位置与格式

每个实例**独立部署目录**，因此无并发写：

```
<agent-workdir>/rsi/observations/<timestamp>.xml
```

### 分段规则

- 每段一个完整 XML 文档，**按时间或条数封段**（建议每 500 条或每小时，先到为准）
- 段内追加；封段后只读
- 文件名：`<UTC ISO8601 到小时>.xml`，冲突时追加序号

### XML 形状

```xml
<?xml version="1.0" encoding="UTF-8"?>
<observations agent="<agent-name>" schema="1">
  <obs id="<uuid>" at="2026-11-30T15:04:05Z">
    <stage>tool-call</stage>
    <category>timeout</category>
    <subject>skill:docs-capture</subject>
    <durationMs>60000</durationMs>
    <sessionRef>a8431e77</sessionRef>
    <note>fixture never reported its URL</note>
  </obs>
</observations>
```

字段约束：

| 元素 | 必需 | 说明 |
|:--|:--|:--|
| `@agent` | 是 | 实例名（与 registry 一致） |
| `@schema` | 是 | 本契约版本号 |
| `@id` | 是 | 幂等键：同一条观察重发不重复计数 |
| `@at` | 是 | UTC 时间戳 |
| `stage`/`category`/`subject` | 是 | 三元组 |
| `durationMs` | 否 | 耗时（用于成本维度） |
| `sessionRef` | 否 | 会话短 id，供深挖时定位 |
| `note` | 否 | 单行摘要，**不得换行**、不得超过 200 字符 |

## 4. 消费

构建侧 Guile 用 `(sxml simple)` 读取全部段，归并为内存结构；需要结构化持久时转为 `.scm`。

**观察是派生数据**，可被回收：归并进台账并超过保留期后可删除早期段。

## 5. 边界

- 观察**不包含**完整提示词、工具输出、用户内容——避免把敏感内容写进高频文件。
- 需要深挖时，用 `sessionRef` 回查会话，而不是把内容抄进观察。

## 6. 平台映射：Hermes 侧如何观察

观察源不是 harness 会话，而是**平台钩子**。Hermes 侧可用两条：

| 钩子 | 载荷 | 映射到签名 |
|:--|:--|:--|
| `post_tool_call` | `tool_call_id`、`status`、工具名 | `stage=tool-call`，`category` 由 `status` 推得，`subject=tool:<name>` |
| `on_session_end` | `completed`、`interrupted`、`reason` | `completed=false` 时 `stage=other`，`category` 由 `reason` 推得 |

### 状态到类别的映射

| 来源状态 | `category` |
|:--|:--|
| `cancelled` / `interrupted` | `timeout` |
| `permission` / `denied` / `forbidden` | `permission` |
| `not_found` / `enoent` / `missing` | `not-found` |
| `error` / `failed`，且消息含 `assert` | `assertion` |
| `error` / `failed`，且消息含 `protocol` / `invalid` | `protocol` |
| 其余 `error` / `failed` | `other` |

### 与 harness 侧的区别

Hermes 侧**观察的是它自己的工具调用**，不是 AH 实例的会话。因此：

- 两者产生**同一格式**的观察记录，可以进同一台账
- 但 `subject` 的命名空间不同：harness 侧用 `skill:`/`tool:`，Hermes 侧用 `tool:`（平台工具名）
- 合并统计时按 `subject` 分组，天然不会混淆

### 边界

Hermes 侧**不观察**：LLM 推理质量、提示词有效性、会话内容。这些不属于工具级失败，
混入会稀释签名（使 `category` 失去判别力）。

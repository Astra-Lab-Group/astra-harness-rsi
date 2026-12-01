# 验证任务族

状态：方案（实现待做）
范围：一次改进如何被证明「真的变好了」。这是 RSI 与「随便改改」的分界线。

## 1. 问题

改进提案需要一个**独立于提案者**的裁判。没有它，任何改动都能自称有效。

本仓已有的裁判是**快照样例套件**（`test:snapshot`：记录 → 比对 → 刷新）。它有两个性质正好合用：

- **独立**：套件是被测系统的外部观察，不依赖被改进的组件自述
- **可重放**：同一份快照可反复运行，结果可比较

但它缺三件事，本方案补齐。

## 2. 任务族（task family）

**定义**：一组带输入的用例，运行后产出可比较的结果。

```scheme
;; rsi/families/docs-capture.scm
(family
  (id "docs-capture")
  (description "Capture the documentation screenshots from a built tree")
  (cases
    (case
      (id "capture-providers")
      (command "pnpm run capture:docs" "--only" "providers")
      (expect
        (exit-code 0)
        (artifacts ("docs/assets/providers.png"))
        (no-console-errors #t)))
    (case
      (id "capture-first-run")
      (command "pnpm run capture:docs" "--only" "first-run")
      (expect
        (exit-code 0)
        (artifacts ("docs/assets/first-run.png"))))))
```

每个 `case` 有：**输入**（命令）、**期望**（退出码、产物、副作用）。

## 3. 预注册（pre-registration）

**验证集在提案之前确定，不能事后挑选。** 这是避免自欺的唯一办法。

做法：任务族文件随改进一起提交，但**评估使用的是改进前已存在的版本**：

```
改进前：rsi/families/docs-capture.scm  ← 这一个版本被冻结为本次的验证集
改进中：产生 diff
验证时：用冻结的版本跑 before/after
```

实现上是一次内容哈希：提案时记录 `<family-id>@<sha256>`，验证时校验仍是该哈希。

## 4. 四维分数

单项通过率不够（文献指出：加工具/加检查常不提升性能，甚至回归）。每次验证产出：

```scheme
((pass 0.85)        ; 通过的用例占比
 (tokens 51000)     ; 该次运行消耗的 token
 (latency-ms 74000) ; 墙钟时间
 (violations 0))    ; 安全违规（越权写、外部网络、日志泄露）
```

**为什么是这四个**：

| 维度 | 防的是什么 |
|:--|:--|
| `pass` | 改坏了 |
| `tokens` | 用更多上下文换来的通过率（隐性成本） |
| `latency` | 用更长时间换来的通过率 |
| `violations` | 用更宽的权限换来的通过率 |

## 5. 准入规则

```scheme
(admission
  (min-samples 10)
  (require-fresh-validation #t)
  (regression-limits
    (pass-delta-min 0.0)        ; 通过率不得下降
    (tokens-delta-max 0.15)     ; 成本最多劣化 15%
    (latency-delta-max 0.20)
    (violations-delta-max 0)))
```

任一项越界 → `rejected`，并记录是哪一项、差多少。

## 6. 验证套件的演进

**这是最容易忽视的一层**：改进会改变系统，验证它的套件也会过时。

三条纪律：

1. **套件变更独立提交**——不得与改进混在同一次提交
2. **套件变更需独立审查**——改进者不能单方面改裁判
3. **定期抽样真实数据**——用近期真实会话做回归，防止套件与真实分布漂移

第 3 条需要「会话回放」，属于独立能力，本方案只定义接口。

## 7. 与快照套件的关系

| 层 | 职责 |
|:--|:--|
| 快照套件（已有） | 执行一次运行并产出可比较的结果 |
| 任务族（本方案） | 定义**哪些**用例构成一个家族，以及**期望什么** |
| 评分器（本方案） | 把结果折算成四维分数，并与基线比对 |

**不重造快照机制**：任务族的 `command` 就是现有脚本，`expect` 是现有断言的声明式表达。

## 8. 验收

1. 一个任务族能被声明、被运行、产出四维分数
2. 同一族跑两次，分数稳定（无随机性泄漏）
3. 预注册生效：改动任务族文件后，验证会拒绝使用新版本
4. 任一项劣化超阈值 → 明确拒绝并指出是哪一项
5. 套件变更与改进分属不同提交时，验证通过

# 策略（policy）

## 1. 目的

策略决定**何时触发**与**允许改什么**。它是 `.scm` 配置，人可读可审。

```scheme
;; rsi/policy.scm
(policy
  (schema 1)

  ;; ── 触发 ────────────────────────────────────────────────
  (trigger
    ;; 窗口内计数下限（绝对阈值）
    (min-count 5)
    ;; 同比放大倍数：相对上一周期的增长才值得立案，避免把环境噪声当缺陷
    (min-growth 3.0)
    ;; 同一模式的冷却期，避免改进验证期间重复触发
    (cooldown-hours 48)
    ;; 窗口
    (window-hours 168))

  ;; ── 允许修改的范围（方法，不含标准）──────────────────────
  (editable
    (skill #t)
    (hook #t)
    (preset #t)
    (policy #f))          ; 策略自身不可被自动修改

  ;; ── 永不可自动修改（标准 / 裁判）─────────────────────────
  (immutable
    (spec #t)             ; 本仓库 spec/
    (verification-suite #t)
    (safety-principles #t)) ; 工作原则、安全规则

  ;; ── 准入 ────────────────────────────────────────────────
  (admission
    (require-human-review #t)   ; 人或显式信任策略
    (min-samples 10)
    (require-fresh-validation #t)
    ;; 多目标门限：任何一项劣化超阈值即拒绝
    (regression-limits
      (pass-delta-min 0.0)
      (tokens-delta-max 0.15)   ; 成本最多劣化 15%
      (latency-delta-max 0.20)
      (violations-delta-max 0)))

  ;; ── 作用域 ──────────────────────────────────────────────
  (scope
    (instance #t)         ; 本实例
    (shared #t)           ; 经 git 传播到生产副本
    (fleet #f)))          ; 跨机全舰队（默认关闭）
```

## 2. 判定顺序

```
观察累积
  → min-count 与 min-growth 同时满足？
     否 → 不立案（继续观察）
     是 → 检查 cooldown
          → 是 → 标记 deferred
          → 否 → 生成 rsi-request
```

## 3. 修改范围的四条判据

每个工件按四项打分决定是否允许自动修改：

| 判据 | 问题 |
|:--|:--|
| 可逆性 | 能否原子回滚？ |
| 可验证性 | 有无任务族能判定好坏？ |
| 影响半径 | 本会话 / 本机 / 全舰队？ |
| **裁判可及性** | 修改是否能让判定它的裁判失效？ |

**最后一项是硬否决**：凡能削弱裁判的工件，一律 `immutable`。

## 4. 与配置 SSOT 约定的一致性

- 策略是**配置** → Guile Scheme 单源
- 消费端读数据子集（`serde-lexpr` / `sexpdata`）
- 需要派生视图时经 SXML，视图不入库

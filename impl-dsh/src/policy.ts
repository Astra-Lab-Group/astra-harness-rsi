/**
 * Threshold logic: when a run of failures deserves an improvement request.
 *
 * Three conditions must hold together. A count floor keeps one-off failures
 * out; a growth ratio keeps chronic background noise out (a signature that
 * always happens is not a regression); a cooldown keeps a single unresolved
 * pattern from filing repeatedly while its fix is still being evaluated.
 *
 * @module @astra-lab-group/astra-dsh-rsi/policy
 */

import type { FailureSignature, Observation, PatternStatistics } from './types.ts'

/** Tunable thresholds; mirrors `spec/policy.md`. */
export interface TriggerPolicy {
  /** Absolute floor for the window. */
  readonly minCount: number
  /** Required growth over the preceding period, as a multiplier. */
  readonly minGrowth: number
  /** Suppression window after a filing for the same signature. */
  readonly cooldownHours: number
  /** Observation window, in hours. */
  readonly windowHours: number
}

/** Defaults from the contract; a profile may override any of them. */
export const DEFAULT_TRIGGER_POLICY: TriggerPolicy = {
  minCount: 5,
  minGrowth: 3,
  cooldownHours: 48,
  windowHours: 168,
}

/** Stable grouping key for a signature. */
export function signatureKey(signature: FailureSignature): string {
  return `${signature.stage}\u0000${signature.category}\u0000${signature.subject}`
}

/** Parsed form of the grouping key, for reconstructing a signature. */
export function parseSignatureKey(key: string): FailureSignature {
  const [stage, category, subject] = key.split('\u0000')
  if (stage === undefined || category === undefined || subject === undefined) {
    throw new Error(`rsi: malformed signature key ${JSON.stringify(key)}`)
  }
  return { stage: stage as FailureSignature['stage'], category: category as FailureSignature['category'], subject }
}

/** Milliseconds in one hour. */
const HOUR = 3_600_000

/**
 * Statistics for one signature in a window ending at `now`.
 *
 * @param signature - the signature to summarise.
 * @param observations - every observation available.
 * @param now - window end.
 * @param policy - thresholds supplying the window length.
 * @returns counts for this window and the preceding one.
 */
export function statisticsFor(
  signature: FailureSignature,
  observations: readonly Observation[],
  now: Date,
  policy: TriggerPolicy = DEFAULT_TRIGGER_POLICY,
): PatternStatistics {
  const key = signatureKey(signature)
  const windowStart = now.getTime() - policy.windowHours * HOUR
  const baselineStart = windowStart - policy.windowHours * HOUR
  let count = 0
  let baselineCount = 0
  let firstAt: string | undefined
  let lastAt: string | undefined
  for (const observation of observations) {
    if (signatureKey(observation.signature) !== key) continue
    const at = Date.parse(observation.at)
    if (Number.isNaN(at)) continue
    if (at >= windowStart) {
      count += 1
      if (firstAt === undefined || observation.at < firstAt) firstAt = observation.at
      if (lastAt === undefined || observation.at > lastAt) lastAt = observation.at
    } else if (at >= baselineStart) {
      baselineCount += 1
    }
  }
  return {
    signature,
    count,
    firstAt: firstAt ?? now.toISOString(),
    lastAt: lastAt ?? now.toISOString(),
    baselineCount,
    samples: Math.min(count, 3),
  }
}

/** Group observations by signature. */
export function groupBySignature(observations: readonly Observation[]): Map<string, Observation[]> {
  const groups = new Map<string, Observation[]>()
  for (const observation of observations) {
    const key = signatureKey(observation.signature)
    const bucket = groups.get(key)
    if (bucket === undefined) groups.set(key, [observation])
    else bucket.push(observation)
  }
  return groups
}

/** Why a pattern did not cross the threshold. */
export type SkipReason = 'below-count' | 'insufficient-growth' | 'cooling-down'

/** Outcome of one threshold evaluation. */
export type TriggerDecision =
  | { readonly kind: 'trigger'; readonly statistics: PatternStatistics }
  | { readonly kind: 'skip'; readonly reason: SkipReason; readonly statistics: PatternStatistics }

/**
 * Decide whether a pattern should become a request.
 *
 * @param statistics - window statistics for one signature.
 * @param policy - thresholds.
 * @param lastFiledAt - when this signature last produced a request, if ever.
 * @param now - evaluation instant.
 * @returns the decision and the statistics that produced it.
 */
export function evaluateTrigger(
  statistics: PatternStatistics,
  policy: TriggerPolicy = DEFAULT_TRIGGER_POLICY,
  lastFiledAt?: string,
  now: Date = new Date(),
): TriggerDecision {
  if (statistics.count < policy.minCount) {
    return { kind: 'skip', reason: 'below-count', statistics }
  }
  // A signature with no history is new, not chronic: growth is unbounded.
  const growth = statistics.baselineCount === 0
    ? Number.POSITIVE_INFINITY
    : statistics.count / statistics.baselineCount
  if (growth < policy.minGrowth) {
    return { kind: 'skip', reason: 'insufficient-growth', statistics }
  }
  if (lastFiledAt !== undefined) {
    const elapsed = now.getTime() - Date.parse(lastFiledAt)
    if (Number.isFinite(elapsed) && elapsed < policy.cooldownHours * HOUR) {
      return { kind: 'skip', reason: 'cooling-down', statistics }
    }
  }
  return { kind: 'trigger', statistics }
}

/**
 * Evaluate every signature present in a corpus.
 *
 * @param observations - all observations for the instance.
 * @param policy - thresholds.
 * @param filed - signature key to the instant it last produced a request.
 * @param now - evaluation instant.
 * @returns decisions, one per signature.
 */
export function evaluateAll(
  observations: readonly Observation[],
  policy: TriggerPolicy = DEFAULT_TRIGGER_POLICY,
  filed: ReadonlyMap<string, string> = new Map(),
  now: Date = new Date(),
): TriggerDecision[] {
  return [...groupBySignature(observations).values()].map((bucket) => {
    const [first] = bucket
    if (first === undefined) throw new Error('rsi: empty signature bucket')
    const statistics = statisticsFor(first.signature, observations, now, policy)
    return evaluateTrigger(statistics, policy, filed.get(signatureKey(first.signature)), now)
  })
}

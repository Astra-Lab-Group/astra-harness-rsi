/**
 * Deciding what to do with a received request.
 *
 * An instance that is asked to decide — because it is the primary, or because
 * the request reached it as the local superior — runs the same rules the policy
 * defines, records the answer, and hands accepted work onward. Nothing here
 * edits a skill: the decider may also be the improver, but only through the
 * normal development-copy route.
 *
 * @module @astra-lab-group/astra-dsh-rsi/decision
 */

import type { RsiRequest } from './types.ts'

/** What the decider answers. */
export type Verdict = 'accepted' | 'deferred' | 'rejected'

/** One recorded decision. */
export interface Decision {
  readonly requestId: string
  readonly verdict: Verdict
  readonly reason: string
  readonly at: string
  readonly reviewer: 'human' | 'policy'
}

/** Why a request was not accepted, when the policy decided. */
export type DecisionBasis =
  | 'actionable'
  | 'below-count'
  | 'insufficient-growth'
  | 'no-capacity'
  | 'human-choice'

/** A decision together with the basis it rests on. */
export interface DecisionOutcome {
  readonly decision: Decision
  readonly basis: DecisionBasis
}

/** What the decider knows about itself and the request. */
export interface DecideOptions {
  /** Whether this instance can produce and verify an improvement. */
  readonly canImprove: boolean
  /** Thresholds; mirrors the trigger policy so both sides agree. */
  readonly minCount: number
  readonly minGrowth: number
  /** A human answered explicitly; their verdict wins over the policy. */
  readonly humanVerdict?: { readonly verdict: Verdict; readonly reason: string }
  /** Instant of the decision. */
  readonly now?: Date
}

/**
 * Decide one request.
 *
 * A human answer always wins: the policy exists to keep a queue sane, not to
 * overrule the operator. Without one, the policy accepts only what it would
 * itself have triggered, and refuses when this instance cannot act.
 *
 * @param request - the received request.
 * @param options - capacity and thresholds.
 * @returns the decision and the basis it rests on.
 */
export function decideRequest(request: RsiRequest, options: DecideOptions): DecisionOutcome {
  const at = (options.now ?? new Date()).toISOString()
  const base = { requestId: request.id, at }
  if (options.humanVerdict !== undefined) {
    return {
      decision: { ...base, verdict: options.humanVerdict.verdict, reason: options.humanVerdict.reason, reviewer: 'human' },
      basis: 'human-choice',
    }
  }
  const { count, baselineCount } = request.pattern
  const growth = baselineCount === 0 ? Number.POSITIVE_INFINITY : count / baselineCount
  if (count < options.minCount) {
    return {
      decision: { ...base, verdict: 'rejected', reviewer: 'policy',
        reason: `pattern occurred ${String(count)} times, below the ${String(options.minCount)} floor` },
      basis: 'below-count',
    }
  }
  if (growth < options.minGrowth) {
    return {
      decision: { ...base, verdict: 'rejected', reviewer: 'policy',
        reason: `growth ${growth.toFixed(2)}× is below the ${String(options.minGrowth)}× required; this looks chronic, not new` },
      basis: 'insufficient-growth',
    }
  }
  if (!options.canImprove) {
    return {
      decision: { ...base, verdict: 'deferred', reviewer: 'policy',
        reason: 'this instance cannot produce a verified improvement; the report is held for one that can' },
      basis: 'no-capacity',
    }
  }
  return {
    decision: { ...base, verdict: 'accepted', reviewer: 'policy',
      reason: `pattern is actionable (${String(count)} occurrences, ${growth === Number.POSITIVE_INFINITY ? 'new' : `${growth.toFixed(2)}×`}); improvement proceeds in a development copy` },
    basis: 'actionable',
  }
}

/** Render one decision as S-expression text for the ledger. */
export function renderDecision(decision: Decision): string {
  const quote = (value: string): string => `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
  return `(decision\n  (request-id ${quote(decision.requestId)})\n  (verdict ${decision.verdict})\n`
    + `  (reason ${quote(decision.reason)})\n  (at ${quote(decision.at)})\n  (reviewer ${decision.reviewer}))`
}

/**
 * Shared shapes for the self-improvement capability.
 *
 * These mirror the contract in `astra-harness-rsi/spec`: the three-part
 * signature, the observation record, the request payload and the ledger entry.
 * Anything that crosses the process boundary is defined once, here.
 *
 * @module @astra-lab-group/astra-dsh-rsi/types
 */

/** Where the failure happened. */
export type FailureStage = 'startup' | 'planning' | 'tool-call' | 'verification' | 'handoff' | 'other'

/** Coarse classification; deliberately small so counts stay comparable. */
export type FailureCategory =
  | 'timeout' | 'permission' | 'not-found' | 'assertion' | 'protocol' | 'resource' | 'other'

/**
 * The signature that groups observations.
 *
 * Three parts only: enough to count and cluster, cheap enough to write on every
 * task, and coarse enough that different causes do not hide behind one another.
 */
export interface FailureSignature {
  readonly stage: FailureStage
  readonly category: FailureCategory
  /** Skill or tool identifier, e.g. `skill:docs-capture` or `tool:bash`. */
  readonly subject: string
}

/** One recorded failure. Appended to the instance's observation segments. */
export interface Observation {
  /** Idempotency key: re-sending the same record must not double-count. */
  readonly id: string
  /** UTC ISO-8601 timestamp. */
  readonly at: string
  readonly signature: FailureSignature
  /** Wall time the failing attempt consumed, when known. */
  readonly durationMs?: number
  /** Short session reference for later drill-down; never the full transcript. */
  readonly sessionRef?: string
  /** Single-line summary; must not contain newlines. */
  readonly note?: string
}

/** Aggregated evidence for one signature over a window. */
export interface PatternStatistics {
  readonly signature: FailureSignature
  readonly count: number
  readonly firstAt: string
  readonly lastAt: string
  /** Count for the same signature in the preceding period. */
  readonly baselineCount: number
  /** How many observations were attached as samples. */
  readonly samples: number
}

/** What an instance sends upward when a pattern crosses the threshold. */
export interface RsiRequest {
  readonly id: string
  readonly agent: string
  readonly at: string
  readonly pattern: PatternStatistics
  /** Why the sender thinks it happened. Advice, not a patch. */
  readonly hypothesis?: string
  /** What could be changed. Advice, not a patch. */
  readonly suggestion?: string
  /** Session references the receiver may inspect. */
  readonly evidence: readonly string[]
}

/** The four objectives an improvement is judged on. */
export interface ScoreVector {
  readonly pass: number
  readonly tokens: number
  readonly latencyMs: number
  readonly violations: number
}

/** Which artefact class an improvement touched. */
export type ChangeKind = 'skill' | 'hook' | 'preset' | 'policy'

/** One accepted, rejected or reverted improvement. */
export interface LedgerEntry {
  readonly id: string
  readonly at: string
  readonly trigger: {
    readonly signature: FailureSignature
    readonly count: number
    readonly requestId: string
  }
  readonly change: {
    readonly target: string
    readonly kind: ChangeKind
    readonly summary: string
    /** Commit that carries the change; the rollback handle. */
    readonly diffRef: string
  }
  readonly evidence: {
    readonly family: string
    readonly before: ScoreVector
    readonly after: ScoreVector
    readonly samples: number
    readonly validationSet: 'fresh' | 'replay' | 'suite'
  }
  readonly verdict: 'adopted' | 'rejected' | 'reverted'
  readonly reviewer: 'human' | 'policy'
  readonly revertedAt?: string
}

/** One status read for the window: freeze state over the counts it would hide. */
export interface RsiUiState {
  frozen: boolean
  pending: number
  observing: number
}

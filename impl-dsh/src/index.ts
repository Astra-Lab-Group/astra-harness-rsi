/**
 * astra-dsh-rsi — recursive self-improvement as a harness capability.
 *
 * Every operation lives here for every instance: observe, evaluate, decide,
 * improve, send, receive, record. Deployment configuration — not the build —
 * decides which ones an instance exercises.
 *
 * @module @astra-lab-group/astra-dsh-rsi
 */

export type {
  ChangeKind,
  FailureCategory,
  FailureSignature,
  FailureStage,
  LedgerEntry,
  Observation,
  PatternStatistics,
  RsiRequest,
  ScoreVector,
} from './types.ts'

export {
  appendObservation, listSegments, observationDir, readObservations, SEGMENT_LIMIT,
} from './observation.ts'

export {
  DEFAULT_TRIGGER_POLICY, evaluateAll, evaluateTrigger, groupBySignature,
  parseSignatureKey, signatureKey, statisticsFor,
  type SkipReason, type TriggerDecision, type TriggerPolicy,
} from './policy.ts'

export { appendLedgerEntry, hasEntryForRequest, ledgerPath, renderEntry, skeleton } from './ledger.ts'

export { buildRequest, parseRequest, renderRequest } from './request.ts'

export { decideRequest, renderDecision, type DecideOptions, type Decision, type DecisionBasis, type DecisionOutcome, type Verdict } from './decision.ts'

export {
  evaluateHandoff, parseImprovementHandoff,
  type HandoffResponse, type ImprovementHandoff, type ImprovementRequirements, type RefusalReason,
} from './improve.ts'

export {
  buildRequestMessage, sendRequest, type UplinkResult, type UplinkTarget,
} from './uplink.ts'

export {
  handleInbound, handleInboundHandoff, handleInboundRequest,
  isHandoffPayload, isRequestPayload,
  type HandoffReply, type RequestReply,
} from './inbound.ts'

export {
  createInboundInterceptor, renderResponse,
  type InboundMessageLike, type InterceptedResponse, type InterceptorOptions,
} from './interceptor.ts'

export {
  admit, casePassed, DEFAULT_LIMITS, loadFamily, parseFamily, pinFamily, pinHolds, scoreFamily,
  type AdmissionLimits, type AdmissionOutcome, type CaseExpectation, type CaseResult,
  type FamilyCase, type LimitBreach, type PinnedFamily, type TaskFamily,
} from './family.ts'

export {
  entryFrom, history, LedgerReadError, parseLedger, query, readLedger, replay,
  type LedgerQuery, type ReplayedEntry, type TargetHistory,
} from './replay.ts'

/**
 * Receiving an improvement handoff.
 *
 * An instance that declared the `rsi-improve` capability receives this instead
 * of a work assignment: the message names a pattern and the rules for proving a
 * change against it, and the instance decides whether it can act. It never
 * carries a patch — the receiver produces the change, and the verification
 * requirements travel with the request so they cannot be quietly dropped.
 *
 * @module @astra-lab-group/astra-dsh-rsi/improve
 */

import { XMLParser } from 'fast-xml-parser'

/** Requirements the receiver must honour; mirrors `spec/verification.md`. */
export interface ImprovementRequirements {
  readonly rules: readonly string[]
  readonly minSamples: number
}

/** One handoff as received over A2A. */
export interface ImprovementHandoff {
  readonly requestId: string
  readonly from: string
  readonly at: string
  readonly pattern: {
    readonly stage: string
    readonly category: string
    readonly subject: string
    readonly count: number
  }
  readonly hypothesis?: string
  readonly suggestion?: string
  readonly evidence: readonly string[]
  readonly requirements: ImprovementRequirements
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  isArray: name => name === 'rule' || name === 'sessionRef',
})

/**
 * Parse an improvement handoff.
 *
 * @param text - the A2A message part.
 * @returns the handoff, or undefined when the document is not one.
 */
export function parseImprovementHandoff(text: string): ImprovementHandoff | undefined {
  let parsed: unknown
  try {
    parsed = parser.parse(text)
  } catch {
    return undefined
  }
  const root = (parsed as Record<string, unknown>)['rsi-improve'] as Record<string, unknown> | undefined
  if (root === undefined) return undefined
  const pattern = root.pattern as Record<string, string> | undefined
  if (pattern === undefined) return undefined
  const requestId = root['@request-id']
  const from = root['@from']
  const at = root['@at']
  if (typeof requestId !== 'string' || typeof from !== 'string' || typeof at !== 'string') return undefined
  const stage = pattern['@stage']
  const category = pattern['@category']
  const subject = pattern['@subject']
  if (typeof stage !== 'string' || typeof category !== 'string' || typeof subject !== 'string') return undefined
  const evidenceRoot = root.evidence as { sessionRef?: unknown } | undefined
  const refs = evidenceRoot?.sessionRef
  const requirements = root.requirements as { rule?: unknown } | undefined
  const rules = Array.isArray(requirements?.rule)
    ? requirements.rule.filter((rule): rule is string => typeof rule === 'string')
    : []
  const minSamplesRule = rules.find(rule => rule.startsWith('minimum samples:'))
  const minSamples = minSamplesRule === undefined
    ? 10
    : Number(minSamplesRule.slice('minimum samples:'.length).trim()) || 10
  return {
    requestId,
    from,
    at,
    pattern: {
      stage,
      category,
      subject,
      count: Number(pattern['@count'] ?? 0),
    },
    ...(typeof root.hypothesis === 'string' ? { hypothesis: root.hypothesis } : {}),
    ...(typeof root.suggestion === 'string' ? { suggestion: root.suggestion } : {}),
    evidence: Array.isArray(refs) ? refs.filter((ref): ref is string => typeof ref === 'string') : [],
    requirements: { rules, minSamples },
  }
}

/** Why a receiver declined a handoff. */
export type RefusalReason =
  | 'no-development-copy'
  | 'insufficient-evidence'
  | 'below-sample-floor'
  | 'unsupported-subject'

/** The receiver's answer to a handoff. */
export type HandoffResponse =
  | { readonly accepted: true; readonly requestId: string; readonly plan: string }
  | { readonly accepted: false; readonly requestId: string; readonly reason: RefusalReason; readonly detail: string }

/**
 * Decide whether this instance can act on a handoff.
 *
 * A refusal is a first-class answer: the sender learns why, instead of the
 * request silently going nowhere.
 *
 * @param handoff - the parsed handoff.
 * @param options - what this instance can actually do.
 * @returns acceptance with a plan, or a refusal with the reason.
 */
export function evaluateHandoff(
  handoff: ImprovementHandoff,
  options: {
    readonly hasDevelopmentCopy: boolean
    readonly supportedSubjects: readonly string[]
  },
): HandoffResponse {
  if (!options.hasDevelopmentCopy) {
    return {
      accepted: false, requestId: handoff.requestId, reason: 'no-development-copy',
      detail: 'this instance serves from a read-only production copy and cannot commit an improvement',
    }
  }
  if (handoff.evidence.length === 0) {
    return {
      accepted: false, requestId: handoff.requestId, reason: 'insufficient-evidence',
      detail: 'no session references were attached; the failure cannot be inspected',
    }
  }
  if (handoff.pattern.count < handoff.requirements.minSamples) {
    return {
      accepted: false, requestId: handoff.requestId, reason: 'below-sample-floor',
      detail: `pattern has ${String(handoff.pattern.count)} occurrences, the handoff requires ${String(handoff.requirements.minSamples)}`,
    }
  }
  if (!options.supportedSubjects.some(subject => handoff.pattern.subject.includes(subject))) {
    return {
      accepted: false, requestId: handoff.requestId, reason: 'unsupported-subject',
      detail: `this instance does not own ${handoff.pattern.subject}`,
    }
  }
  return {
    accepted: true,
    requestId: handoff.requestId,
    plan: `change ${handoff.pattern.subject}, validate on a pre-registered set `
      + `(min ${String(handoff.requirements.minSamples)} samples), record the ledger entry`,
  }
}

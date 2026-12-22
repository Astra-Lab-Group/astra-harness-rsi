/**
 * Task families: the cases a change is proved against.
 *
 * A family names work that already exists — a script, a command — and states
 * what its result must look like. The point is not to invent a test runner; it
 * is to make "did this change help?" answerable by something other than the
 * party that made the change.
 *
 * @module @astra-lab-group/astra-dsh-rsi/family
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

/** What one case asserts about its run. */
export interface CaseExpectation {
  /** Required exit code. */
  readonly exitCode: number
  /** Files that must exist afterwards, relative to the workspace. */
  readonly artifacts?: readonly string[]
  /** Whether stderr must be free of error lines. */
  readonly noConsoleErrors?: boolean
}

/** One runnable case. */
export interface FamilyCase {
  readonly id: string
  /** Command and arguments; the first element is the executable. */
  readonly command: readonly string[]
  readonly expect: CaseExpectation
}

/** A group of cases that share a purpose. */
export interface TaskFamily {
  readonly id: string
  readonly description: string
  readonly cases: readonly FamilyCase[]
}

/** Result of running one case. */
export interface CaseResult {
  readonly id: string
  readonly exitCode: number
  readonly artifactsPresent: boolean
  readonly consoleErrors: number
  readonly tokens: number
  readonly latencyMs: number
  readonly violations: number
}

/** The four objectives. */
export interface ScoreVector {
  readonly pass: number
  readonly tokens: number
  readonly latencyMs: number
  readonly violations: number
}

/** A validation set pinned before the change was proposed. */
export interface PinnedFamily {
  readonly id: string
  /** SHA-256 of the family document as it stood at proposal time. */
  readonly digest: string
  readonly family: TaskFamily
}

/**
 * Pin a family so a later edit cannot quietly redefine success.
 *
 * @param family - the family as it stands when the proposal is made.
 * @param document - the exact text the family was read from.
 * @returns the pinned family with its digest.
 */
export function pinFamily(family: TaskFamily, document: string): PinnedFamily {
  return { id: family.id, digest: createHash('sha256').update(document).digest('hex'), family }
}

/**
 * Check that a family still matches its pin.
 *
 * @param pin - the pin recorded at proposal time.
 * @param document - the family document as it stands now.
 * @returns whether the validation set is unchanged.
 */
export function pinHolds(pin: PinnedFamily, document: string): boolean {
  return createHash('sha256').update(document).digest('hex') === pin.digest
}

/** Whether one case's result satisfies its expectation. */
export function casePassed(expectation: CaseExpectation, result: CaseResult): boolean {
  if (result.exitCode !== expectation.exitCode) return false
  if (expectation.artifacts !== undefined && expectation.artifacts.length > 0 && !result.artifactsPresent) return false
  if (expectation.noConsoleErrors === true && result.consoleErrors > 0) return false
  return true
}

/**
 * Fold case results into the score vector.
 *
 * Tokens and latency are summed — they are costs, and a family that trades one
 * for the other has not improved. Violations are summed too: one is too many,
 * and summing keeps that visible instead of averaging it away.
 *
 * @param family - the cases that ran.
 * @param results - one result per case.
 * @returns the four objectives.
 */
export function scoreFamily(family: TaskFamily, results: readonly CaseResult[]): ScoreVector {
  const byId = new Map(results.map(result => [result.id, result]))
  let passed = 0
  let tokens = 0
  let latencyMs = 0
  let violations = 0
  for (const testCase of family.cases) {
    const result = byId.get(testCase.id)
    if (result === undefined) continue
    if (casePassed(testCase.expect, result)) passed += 1
    tokens += result.tokens
    latencyMs += result.latencyMs
    violations += result.violations
  }
  return {
    pass: family.cases.length === 0 ? 0 : passed / family.cases.length,
    tokens,
    latencyMs,
    violations,
  }
}

/** Thresholds an improvement must respect. */
export interface AdmissionLimits {
  readonly passDeltaMin: number
  readonly tokensDeltaMax: number
  readonly latencyDeltaMax: number
  readonly violationsDeltaMax: number
}

/** The contract's defaults. */
export const DEFAULT_LIMITS: AdmissionLimits = {
  passDeltaMin: 0,
  tokensDeltaMax: 0.15,
  latencyDeltaMax: 0.2,
  violationsDeltaMax: 0,
}

/** One objective that failed its limit. */
export interface LimitBreach {
  readonly objective: 'pass' | 'tokens' | 'latency' | 'violations'
  readonly before: number
  readonly after: number
  readonly allowed: number
}

/** Why an improvement was refused. */
export type AdmissionOutcome =
  | { readonly admitted: true; readonly before: ScoreVector; readonly after: ScoreVector }
  | { readonly admitted: false; readonly breaches: readonly LimitBreach[]; readonly before: ScoreVector; readonly after: ScoreVector }

/**
 * Decide whether the change may be admitted.
 *
 * Every objective is checked; the caller gets all the reasons, not the first
 * one, because "it failed on cost" and "it failed on cost *and* latency" call
 * for different follow-up work.
 *
 * @param before - the score on the pinned set before the change.
 * @param after - the score after it.
 * @param limits - thresholds.
 * @returns admission with both vectors, or every breach that refused it.
 */
export function admit(
  before: ScoreVector,
  after: ScoreVector,
  limits: AdmissionLimits = DEFAULT_LIMITS,
): AdmissionOutcome {
  const breaches: LimitBreach[] = []
  if (after.pass - before.pass < limits.passDeltaMin) {
    breaches.push({ objective: 'pass', before: before.pass, after: after.pass, allowed: limits.passDeltaMin })
  }
  const tokenDelta = before.tokens === 0 ? 0 : (after.tokens - before.tokens) / before.tokens
  if (tokenDelta > limits.tokensDeltaMax) {
    breaches.push({ objective: 'tokens', before: before.tokens, after: after.tokens, allowed: limits.tokensDeltaMax })
  }
  const latencyDelta = before.latencyMs === 0 ? 0 : (after.latencyMs - before.latencyMs) / before.latencyMs
  if (latencyDelta > limits.latencyDeltaMax) {
    breaches.push({ objective: 'latency', before: before.latencyMs, after: after.latencyMs, allowed: limits.latencyDeltaMax })
  }
  if (after.violations - before.violations > limits.violationsDeltaMax) {
    breaches.push({ objective: 'violations', before: before.violations, after: after.violations, allowed: limits.violationsDeltaMax })
  }
  if (breaches.length > 0) return { admitted: false, breaches, before, after }
  return { admitted: true, before, after }
}

/**
 * Read a family document.
 *
 * Families are declared in the project's configuration format; this reader is
 * the data subset the score engine needs, not a general S-expression evaluator.
 *
 * @param text - the family document.
 * @returns the family.
 */
export function parseFamily(text: string): TaskFamily {
  // The shape is `(family (id "…") (description "…") (cases (case …) …))`.
  const id = /\(id\s+"([^"]+)"\)/.exec(text)?.[1]
  const description = /\(description\s+"([^"]*)"\)/.exec(text)?.[1] ?? ''
  if (id === undefined) throw new Error('rsi: family document has no (id "…")')
  const cases: FamilyCase[] = []
  const caseBlocks = text.split(/\(case\b/).slice(1)
  for (const block of caseBlocks) {
    const caseId = /\(id\s+"([^"]+)"\)/.exec(block)?.[1]
    const commandMatch = /\(command\s+([^)]+)\)/.exec(block)?.[1]
    if (caseId === undefined || commandMatch === undefined) continue
    const command = [...commandMatch.matchAll(/"([^"]*)"/g)].map(match => match[1] ?? '')
    const exitCode = Number(/\(exit-code\s+(\d+)\)/.exec(block)?.[1] ?? 0)
    const artifactsBlock = /\(artifacts\s*\(([^)]*)\)\)/.exec(block)?.[1]
    const artifacts = artifactsBlock === undefined
      ? []
      : [...artifactsBlock.matchAll(/"([^"]*)"/g)].map(match => match[1] ?? '')
    const noConsoleErrors = /\(no-console-errors\s+#t\)/.test(block)
    cases.push({ id: caseId, command, expect: { exitCode, artifacts, noConsoleErrors } })
  }
  return { id, description, cases }
}

/** Read a family from disk. */
export function loadFamily(path: string): { readonly family: TaskFamily; readonly document: string } {
  const document = readFileSync(path, 'utf8')
  return { family: parseFamily(document), document }
}

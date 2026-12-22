/**
 * Reading the ledger back.
 *
 * The ledger exists so a question like "was this skill better at v7?" can be
 * answered later. Writing without reading would make it an archive nobody
 * consults; this module is the other half.
 *
 * The reader targets the data subset the ledger uses — lists, symbols, strings,
 * numbers — through the same S-expression reader the registry uses. It is a
 * query engine over structured records, not an evaluator.
 *
 * @module @astra-lab-group/astra-dsh-rsi/replay
 */

import { readFileSync } from 'node:fs'
import { head, readAll, textOf, type Raw } from '@astra-lab-group/astra-dsh-util-sexp'
import { ledgerPath } from './ledger.ts'
import type { LedgerEntry, ScoreVector } from './types.ts'

/** Why a ledger could not be read. */
export class LedgerReadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LedgerReadError'
  }
}

/** The first child list whose head is `name`. */
function field(node: Raw, name: string): Raw | undefined {
  if (!Array.isArray(node)) return undefined
  return node.find(child => Array.isArray(child) && head(child) === name)
}

/** Every child list whose head is `name`. */
function fields(node: Raw, name: string): Raw[] {
  if (!Array.isArray(node)) return []
  return node.filter((child): child is Raw[] => Array.isArray(child) && head(child) === name)
}

/** The text of a `(name "value")` field; `#f` and lists are not text. */
function textField(node: Raw, name: string): string | undefined {
  const child = field(node, name)
  if (!Array.isArray(child)) return undefined
  const value: Raw | undefined = child[1]
  // `textOf` stringifies booleans, so a `(reverted-at #f)` would read as the
  // text "false" and an un-reverted entry would claim a revert timestamp.
  if (value === undefined || typeof value === 'boolean' || Array.isArray(value)) return undefined
  return textOf(value)
}

/** The number of a `(name 3)` field. */
function numberField(node: Raw, name: string): number | undefined {
  const child = field(node, name)
  if (!Array.isArray(child)) return undefined
  const value: Raw | undefined = child[1]
  return typeof value === 'number' ? value : undefined
}

/** A `(before (pass …) (tokens …) …)` score block. */
function scoreBlock(node: Raw, name: string): ScoreVector | undefined {
  const block = field(node, name)
  if (block === undefined) return undefined
  const pass = numberField(block, 'pass')
  const tokens = numberField(block, 'tokens')
  const latencyMs = numberField(block, 'latency-ms')
  const violations = numberField(block, 'violations')
  if (pass === undefined || tokens === undefined || latencyMs === undefined || violations === undefined) {
    return undefined
  }
  return { pass, tokens, latencyMs, violations }
}

/**
 * Convert one `(entry …)` node into a record.
 *
 * @param node - the entry list.
 * @returns the entry, or undefined when a required field is missing.
 */
export function entryFrom(node: Raw): LedgerEntry | undefined {
  const trigger = field(node, 'trigger')
  const pattern = trigger === undefined ? undefined : field(trigger, 'pattern')
  const change = field(node, 'change')
  const evidence = field(node, 'evidence')
  if (trigger === undefined || pattern === undefined || change === undefined || evidence === undefined) {
    return undefined
  }
  const id = textField(node, 'id')
  const at = textField(node, 'at')
  const stage = textField(pattern, 'stage')
  const category = textField(pattern, 'category')
  const subject = textField(pattern, 'subject')
  const target = textField(change, 'target')
  const kind = textField(change, 'kind')
  const summary = textField(change, 'summary')
  const diffRef = textField(change, 'diff-ref')
  const family = textField(evidence, 'family')
  const before = scoreBlock(evidence, 'before')
  const after = scoreBlock(evidence, 'after')
  const verdict = textField(node, 'verdict')
  const reviewer = textField(node, 'reviewer')
  if ([id, at, stage, category, subject, target, kind, summary, diffRef, family, verdict, reviewer]
    .some(value => value === undefined)) {
    return undefined
  }
  if (before === undefined || after === undefined) return undefined
  const count = numberField(trigger, 'count') ?? 0
  const requestId = textField(trigger, 'request-id') ?? ''
  const samples = numberField(evidence, 'samples') ?? 0
  const validationSet = textField(evidence, 'validation-set') ?? 'suite'
  const revertedAt = textField(node, 'reverted-at')
  return {
    id: id as string,
    at: at as string,
    trigger: {
      signature: { stage: stage as LedgerEntry['trigger']['signature']['stage'],
        category: category as LedgerEntry['trigger']['signature']['category'],
        subject: subject as string },
      count,
      requestId,
    },
    change: { target: target as string, kind: kind as LedgerEntry['change']['kind'],
      summary: summary as string, diffRef: diffRef as string },
    evidence: {
      family: family as string,
      before,
      after,
      samples,
      validationSet: validationSet as LedgerEntry['evidence']['validationSet'],
    },
    verdict: verdict as LedgerEntry['verdict'],
    reviewer: reviewer as LedgerEntry['reviewer'],
    ...(revertedAt === undefined ? {} : { revertedAt }),
  }
}

/**
 * Read every entry from a ledger document.
 *
 * @param text - the `.scm` document.
 * @returns the entries, in file order.
 * @throws LedgerReadError when the document is not a ledger.
 */
export function parseLedger(text: string): LedgerEntry[] {
  let forms: Raw[]
  try {
    forms = readAll(text)
  } catch (error) {
    throw new LedgerReadError(`rsi: ledger is not readable S-expressions: ${(error as Error).message}`)
  }
  const root = forms.find(form => head(form) === 'ledger')
  if (root === undefined) throw new LedgerReadError('rsi: document has no (ledger …) form')
  const entriesNode = field(root, 'entries')
  if (entriesNode === undefined) return []
  return fields(entriesNode, 'entry')
    .map(entryFrom)
    .filter((entry): entry is LedgerEntry => entry !== undefined)
}

/** Read a ledger from disk; a missing file is an empty ledger, not an error. */
export function readLedger(workdir: string): LedgerEntry[] {
  let text: string
  try {
    text = readFileSync(ledgerPath(workdir), 'utf8')
  } catch {
    return []
  }
  return parseLedger(text)
}

/** A record plus the deltas a reader actually wants. */
export interface ReplayedEntry extends LedgerEntry {
  /** Change in pass rate, as a fraction. */
  readonly passDelta: number
  /** Relative change in tokens; negative is cheaper. */
  readonly tokenDelta: number
  /** Relative change in latency. */
  readonly latencyDelta: number
}

/**
 * Order entries oldest first and annotate each with its deltas.
 *
 * @param entries - ledger entries in any order.
 * @returns the same entries with the deltas a person reads.
 */
export function replay(entries: readonly LedgerEntry[]): ReplayedEntry[] {
  const relative = (before: number, after: number): number =>
    before === 0 ? (after === 0 ? 0 : 1) : (after - before) / before
  return [...entries]
    .sort((left, right) => left.at.localeCompare(right.at))
    .map(entry => ({
      ...entry,
      passDelta: entry.evidence.after.pass - entry.evidence.before.pass,
      tokenDelta: relative(entry.evidence.before.tokens, entry.evidence.after.tokens),
      latencyDelta: relative(entry.evidence.before.latencyMs, entry.evidence.after.latencyMs),
    }))
}

/** What a query can filter on. */
export interface LedgerQuery {
  /** Only entries touching this artefact, e.g. `skills/docs-capture`. */
  readonly target?: string
  /** Only entries with this verdict. */
  readonly verdict?: LedgerEntry['verdict']
  /** Only entries whose family matches. */
  readonly family?: string
  /** Only entries at or after this ISO instant. */
  readonly since?: string
}

/**
 * Filter replayed entries.
 *
 * @param entries - replayed entries.
 * @param query - the filter.
 * @returns matching entries, oldest first.
 */
export function query(entries: readonly ReplayedEntry[], query: LedgerQuery): ReplayedEntry[] {
  return entries.filter((entry) => {
    if (query.target !== undefined && !entry.change.target.includes(query.target)) return false
    if (query.verdict !== undefined && entry.verdict !== query.verdict) return false
    if (query.family !== undefined && entry.evidence.family !== query.family) return false
    if (query.since !== undefined && entry.at < query.since) return false
    return true
  })
}

/** The state of one artefact over time, for "how good was it at v7?". */
export interface TargetHistory {
  readonly target: string
  readonly points: readonly {
    readonly at: string
    readonly pass: number
    readonly tokens: number
    readonly latencyMs: number
    readonly verdict: LedgerEntry['verdict']
  }[]
}

/**
 * Build the history of one artefact.
 *
 * @param entries - replayed entries.
 * @param target - the artefact to follow.
 * @returns its score after each change that was not reverted.
 */
export function history(entries: readonly ReplayedEntry[], target: string): TargetHistory {
  const points = entries
    .filter(entry => entry.change.target === target && entry.verdict !== 'rejected')
    .map(entry => ({
      at: entry.at,
      pass: entry.evidence.after.pass,
      tokens: entry.evidence.after.tokens,
      latencyMs: entry.evidence.after.latencyMs,
      verdict: entry.verdict,
    }))
  return { target, points }
}

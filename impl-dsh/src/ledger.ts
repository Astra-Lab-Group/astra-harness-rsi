/**
 * The improvement ledger: append-only evidence that a change was made, reused
 * and actually helped.
 *
 * The ledger is the difference between "the agent edits itself" and recursive
 * self-improvement. Without it, a change is a change — there is no record that
 * the pattern it answered was recurring, no comparison against a baseline, and
 * nothing to roll back to.
 *
 * Stored as S-expression text (the repository's configuration SSOT format) and
 * appended by rewriting the document, because entries are rare — one per
 * improvement, not one per task.
 *
 * @module @astra-lab-group/astra-dsh-rsi/ledger
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { sym, write, type Writable } from '@astra-lab-group/astra-dsh-util-sexp'
import type { LedgerEntry } from './types.ts'

/** Where an instance keeps its ledger. */
export function ledgerPath(workdir: string): string {
  return join(workdir, 'rsi', 'ledger.scm')
}

/** One score vector as a list of numbers. */
function scoreNode(label: string, value: LedgerEntry['evidence']['before']): Writable {
  return [
    sym(label),
    [sym('pass'), value.pass],
    [sym('tokens'), value.tokens],
    [sym('latency-ms'), value.latencyMs],
    [sym('violations'), value.violations],
  ]
}

/**
 * Render one entry as an S-expression node.
 *
 * Text generation belongs to the shared writer: a second quoting helper here is
 * how two spellings of the same document appear over time.
 *
 * @param entry - the record to render.
 * @returns the node, ready for `write`.
 */
export function entryNode(entry: LedgerEntry): Writable {
  const signature = entry.trigger.signature
  return [
    sym('entry'),
    [sym('id'), entry.id],
    [sym('at'), entry.at],
    [
      sym('trigger'),
      [
        sym('pattern'),
        [sym('stage'), signature.stage],
        [sym('category'), signature.category],
        [sym('subject'), signature.subject],
      ],
      [sym('count'), entry.trigger.count],
      [sym('request-id'), entry.trigger.requestId],
    ],
    [
      sym('change'),
      [sym('target'), entry.change.target],
      [sym('kind'), entry.change.kind],
      [sym('summary'), entry.change.summary],
      [sym('diff-ref'), entry.change.diffRef],
    ],
    [
      sym('evidence'),
      [sym('family'), entry.evidence.family],
      scoreNode('before', entry.evidence.before),
      scoreNode('after', entry.evidence.after),
      [sym('samples'), entry.evidence.samples],
      [sym('validation-set'), entry.evidence.validationSet],
    ],
    [sym('verdict'), entry.verdict],
    [sym('reviewer'), entry.reviewer],
    [sym('reverted-at'), entry.revertedAt === undefined ? false : entry.revertedAt],
  ]
}

/** Render one entry as S-expression text at the given indentation. */
export function renderEntry(entry: LedgerEntry, indent = '    '): string {
  return write(entryNode(entry), { maxWidth: 100 })
    .split('\n')
    .join(`\n${indent}`)
    .replace(/^/, indent)
}

/** Document skeleton with an open entry list. */
export function skeleton(): string {
  return [
    ';; RSI improvement ledger — append only.',
    ';; Rollbacks add an entry with (verdict reverted); earlier entries stay.',
    '',
    '(ledger',
    '  (schema 1)',
    '  (entries',
    '    )',
    '  )',
    '',
    '',
  ].join('\n')
}

/**
 * Append one entry to an instance's ledger.
 *
 * The document is a single list: `(ledger (schema N) (entries …))`. An entry is
 * inserted before the `(entries` list closes, which keeps the file readable as
 * one document while remaining append-only in effect.
 *
 * @param workdir - instance working directory.
 * @param entry - the improvement record to append.
 * @returns the ledger path.
 */
export function appendLedgerEntry(workdir: string, entry: LedgerEntry): string {
  const path = ledgerPath(workdir)
  mkdirSync(dirname(path), { recursive: true })
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    text = skeleton()
  }
  // The entries list closes with a line holding only '    )' followed by the
  // ledger's own '  )'. Insert immediately before that first closer.
  const closer = text.lastIndexOf('\n    )')
  if (closer === -1) throw new Error(`rsi: ledger ${path} has no entries closer`)
  const head = text.slice(0, closer)
  const tail = text.slice(closer)
  writeFileSync(path, `${head}\n${renderEntry(entry)}${tail}`)
  return path
}

/** Whether a ledger already records this request, so a retry does not duplicate it. */
export function hasEntryForRequest(workdir: string, requestId: string): boolean {
  let text: string
  try {
    text = readFileSync(ledgerPath(workdir), 'utf8')
  } catch {
    return false
  }
  return text.includes(`(request-id "${requestId}")`)
}

import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { appendLedgerEntry, ledgerPath, skeleton } from '../src/ledger.ts'
import { history, parseLedger, query, replay } from '../src/replay.ts'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
import type { LedgerEntry } from '../src/types.ts'

const signature = { stage: 'tool-call', category: 'timeout', subject: 'skill:docs' } as const

function entry(overrides: Partial<LedgerEntry> & { id: string; at: string }): LedgerEntry {
  return {
    trigger: { signature, count: 9, requestId: `req-${overrides.id}` },
    change: { target: 'skills/docs', kind: 'skill', summary: 'wait for readiness', diffRef: 'abc123' },
    evidence: {
      family: 'docs-capture', samples: 12, validationSet: 'fresh',
      before: { pass: 0.25, tokens: 48000, latencyMs: 92000, violations: 0 },
      after: { pass: 1, tokens: 51000, latencyMs: 74000, violations: 0 },
    },
    verdict: 'adopted', reviewer: 'human',
    ...overrides,
  }
}

/** A ledger document built by the real writer, so the reader is tested against
 *  what the writer actually produces rather than a hand-assembled guess. */
function document(entries: readonly LedgerEntry[]): string {
  const root = mkdtempSync(join(tmpdir(), 'rsi-replay-'))
  roots.push(root)
  for (const item of entries) appendLedgerEntry(root, item)
  return readFileSync(ledgerPath(root), 'utf8')
}

describe('ledger reading', () => {
  it('round-trips what the writer produced', () => {
    const written = entry({ id: 'e1', at: '2026-11-30T16:00:00Z' })
    const parsed = parseLedger(document([written]))
    assert.equal(parsed.length, 1)
    assert.equal(parsed[0]?.id, 'e1')
    assert.equal(parsed[0]?.change.diffRef, 'abc123')
    assert.deepEqual(parsed[0]?.evidence.before, written.evidence.before)
    assert.equal(parsed[0]?.trigger.signature.subject, 'skill:docs')
  })

  it('reads an empty ledger', () => {
    assert.deepEqual(parseLedger(skeleton()), [])
  })

  it('refuses a document that is not a ledger', () => {
    assert.throws(() => { parseLedger('(registry)') }, /no \(ledger/)
  })
})

describe('replay', () => {
  const entries = [
    entry({ id: 'e2', at: '2026-12-01T10:00:00Z', verdict: 'rejected',
      evidence: { family: 'docs-capture', samples: 5, validationSet: 'suite',
        before: { pass: 1, tokens: 100, latencyMs: 100, violations: 0 },
        after: { pass: 1, tokens: 900, latencyMs: 100, violations: 0 } } }),
    entry({ id: 'e1', at: '2026-11-30T16:00:00Z' }),
  ]

  it('orders by time and annotates deltas', () => {
    const replayed = replay(entries)
    assert.deepEqual(replayed.map(item => item.id), ['e1', 'e2'])
    assert.equal(replayed[0]?.passDelta, 0.75)
    assert.ok(Math.abs((replayed[0]?.tokenDelta ?? 0) - 0.0625) < 0.001)
    assert.ok((replayed[0]?.latencyDelta ?? 0) < 0)
  })

  it('filters by target, verdict and family', () => {
    const replayed = replay(entries)
    assert.equal(query(replayed, { target: 'skills/docs' }).length, 2)
    assert.equal(query(replayed, { verdict: 'rejected' }).length, 1)
    assert.equal(query(replayed, { family: 'docs-capture' }).length, 2)
    assert.equal(query(replayed, { target: 'nothing' }).length, 0)
  })

  it('filters by time', () => {
    const replayed = replay(entries)
    assert.equal(query(replayed, { since: '2026-12-01T00:00:00Z' }).length, 1)
  })

  it('builds an artefact history that skips rejections', () => {
    const target = history(replay(entries), 'skills/docs')
    assert.equal(target.target, 'skills/docs')
    assert.equal(target.points.length, 1, 'a rejected change never took effect')
    assert.equal(target.points[0]?.pass, 1)
  })
})

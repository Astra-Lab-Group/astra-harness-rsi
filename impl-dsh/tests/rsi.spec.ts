import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'vitest'
import {
  appendLedgerEntry, appendObservation, buildRequest, evaluateAll, evaluateTrigger,
  parseRequest, readObservations, renderRequest, signatureKey, statisticsFor,
} from '../src/index.ts'
import type { LedgerEntry, Observation } from '../src/types.ts'

const roots: string[] = []
function workdir(): string {
  const root = mkdtempSync(join(tmpdir(), 'rsi-test-'))
  roots.push(root)
  return root
}
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

const signature = { stage: 'tool-call', category: 'timeout', subject: 'skill:docs' } as const
function observation(at: string, id = at): Observation {
  return { id, at, signature }
}

describe('observations', () => {
  it('appends, reads back, and keeps the XML parseable', () => {
    const root = workdir()
    appendObservation(root, 'agent-a', observation('2026-11-30T10:00:00Z'))
    appendObservation(root, 'agent-a', observation('2026-11-30T10:01:00Z'))
    const read = readObservations(root)
    assert.equal(read.length, 2)
    assert.deepEqual(read[0]?.signature, signature)
    assert.equal(read[1]?.at, '2026-11-30T10:01:00Z')
  })

  it('starts a new segment when the hour changes', () => {
    const root = workdir()
    appendObservation(root, 'agent-a', observation('2026-11-30T10:59:00Z'))
    appendObservation(root, 'agent-a', observation('2026-11-30T11:00:00Z'))
    assert.equal(readObservations(root).length, 2)
  })
})

describe('policy', () => {
  it('skips a pattern below the count floor', () => {
    const now = new Date('2026-12-01T00:00:00Z')
    const stats = statisticsFor(signature, [observation('2026-11-30T10:00:00Z')], now)
    assert.equal(evaluateTrigger(stats, undefined, undefined, now).kind, 'skip')
  })

  it('triggers a new pattern that crosses the floor', () => {
    const now = new Date('2026-12-01T00:00:00Z')
    const observations = Array.from({ length: 6 }, (_, index) =>
      observation(`2026-11-30T10:0${String(index)}:00Z`))
    const stats = statisticsFor(signature, observations, now)
    const decision = evaluateTrigger(stats, undefined, undefined, now)
    assert.equal(decision.kind, 'trigger')
  })

  it('refuses chronic noise that does not grow', () => {
    const now = new Date('2026-12-01T00:00:00Z')
    // Same rate in the window and the period before it.
    const current = Array.from({ length: 6 }, (_, i) => observation(`2026-11-30T10:0${String(i)}:00Z`))
    const prior = Array.from({ length: 6 }, (_, i) => observation(`2026-11-20T10:0${String(i)}:00Z`))
    const stats = statisticsFor(signature, [...current, ...prior], now)
    assert.equal(stats.baselineCount, 6)
    const decision = evaluateTrigger(stats, undefined, undefined, now)
    assert.equal(decision.kind, 'skip')
    assert.equal(decision.kind === 'skip' ? decision.reason : '', 'insufficient-growth')
  })

  it('respects the cooldown', () => {
    const now = new Date('2026-12-01T00:00:00Z')
    const observations = Array.from({ length: 6 }, (_, i) => observation(`2026-11-30T10:0${String(i)}:00Z`))
    const filed = new Map([[signatureKey(signature), '2026-11-30T23:00:00Z']])
    const decision = evaluateAll(observations, undefined, filed, now)[0]
    assert.equal(decision?.kind, 'skip')
  })
})

describe('request', () => {
  it('round-trips through XML', () => {
    const request = buildRequest('agent-a', {
      signature, count: 7, firstAt: '2026-11-28T09:00:00Z', lastAt: '2026-11-30T14:00:00Z',
      baselineCount: 1, samples: 3,
    }, { hypothesis: 'readiness wait missing', evidence: ['a8431e77', 'c31f9b02'] })
    const parsed = parseRequest(renderRequest(request))
    assert.ok(parsed)
    assert.equal(parsed.id, request.id)
    assert.equal(parsed.pattern.count, 7)
    assert.deepEqual(parsed.evidence, ['a8431e77', 'c31f9b02'])
    assert.equal(parsed.hypothesis, 'readiness wait missing')
  })
})

describe('ledger', () => {
  const entry: LedgerEntry = {
    id: 'e1', at: '2026-11-30T16:00:00Z',
    trigger: { signature, count: 7, requestId: 'r1' },
    change: { target: 'skills/docs', kind: 'skill', summary: 'wait for readiness', diffRef: '3f8a91c' },
    evidence: {
      family: 'docs', samples: 12, validationSet: 'fresh',
      before: { pass: 0.25, tokens: 48000, latencyMs: 92000, violations: 0 },
      after: { pass: 1, tokens: 51000, latencyMs: 74000, violations: 0 },
    },
    verdict: 'adopted', reviewer: 'human',
  }

  it('keeps every document balanced as entries accumulate', () => {
    const root = workdir()
    appendLedgerEntry(root, entry)
    appendLedgerEntry(root, { ...entry, id: 'e2', verdict: 'reverted', revertedAt: '2026-12-01T00:00:00Z' })
    const text = readFileSync(join(root, 'rsi', 'ledger.scm'), 'utf8')
    const opens = (text.match(/\(/g) ?? []).length
    const closes = (text.match(/\)/g) ?? []).length
    assert.equal(opens, closes)
    assert.equal((text.match(/\(entry/g) ?? []).length, 2)
  })
})

import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  admit, casePassed, DEFAULT_LIMITS, parseFamily, pinFamily, pinHolds, scoreFamily,
  type CaseResult,
} from '../src/family.ts'

const FAMILY = `(family
  (id "docs-capture")
  (description "Capture the documentation screenshots")
  (cases
    (case
      (id "capture-providers")
      (command "pnpm" "run" "capture:docs" "--only" "providers")
      (expect
        (exit-code 0)
        (artifacts ("docs/assets/providers.png"))
        (no-console-errors #t)))
    (case
      (id "capture-first-run")
      (command "pnpm" "run" "capture:docs" "--only" "first-run")
      (expect (exit-code 0)))))`

const family = parseFamily(FAMILY)

function result(overrides: Partial<CaseResult> & { id: string }): CaseResult {
  return {
    exitCode: 0, artifactsPresent: true, consoleErrors: 0,
    tokens: 1000, latencyMs: 1000, violations: 0, ...overrides,
  }
}

describe('family parsing', () => {
  it('reads the cases and their expectations', () => {
    assert.equal(family.id, 'docs-capture')
    assert.equal(family.cases.length, 2)
    assert.deepEqual(family.cases[0]?.command, ['pnpm', 'run', 'capture:docs', '--only', 'providers'])
    assert.equal(family.cases[0]?.expect.exitCode, 0)
    assert.deepEqual(family.cases[0]?.expect.artifacts, ['docs/assets/providers.png'])
    assert.equal(family.cases[0]?.expect.noConsoleErrors, true)
  })

  it('rejects a document without an id', () => {
    assert.throws(() => { parseFamily('(family (cases))') }, /no \(id/)
  })
})

describe('case judgement', () => {
  it('passes on exit code, artifacts and console', () => {
    const expectation = family.cases[0]!.expect
    assert.equal(casePassed(expectation, result({ id: 'capture-providers' })), true)
    assert.equal(casePassed(expectation, result({ id: 'x', exitCode: 1 })), false)
    assert.equal(casePassed(expectation, result({ id: 'x', artifactsPresent: false })), false)
    assert.equal(casePassed(expectation, result({ id: 'x', consoleErrors: 2 })), false)
  })
})

describe('scoring', () => {
  it('folds results into the four objectives', () => {
    const score = scoreFamily(family, [
      result({ id: 'capture-providers' }),
      result({ id: 'capture-first-run', exitCode: 1 }),
    ])
    assert.equal(score.pass, 0.5)
    assert.equal(score.tokens, 2000)
    assert.equal(score.latencyMs, 2000)
  })

  it('counts a missing result as not passed', () => {
    const score = scoreFamily(family, [result({ id: 'capture-providers' })])
    assert.equal(score.pass, 0.5)
  })
})

describe('pre-registration', () => {
  it('holds while the document is unchanged', () => {
    const pin = pinFamily(family, FAMILY)
    assert.equal(pinHolds(pin, FAMILY), true)
  })

  it('breaks when the family is edited', () => {
    const pin = pinFamily(family, FAMILY)
    assert.equal(pinHolds(pin, FAMILY.replace('capture-first-run', 'capture-renamed')), false)
  })
})

describe('admission', () => {
  const before = { pass: 0.5, tokens: 10000, latencyMs: 10000, violations: 0 }

  it('admits an improvement that keeps pass and cost', () => {
    const outcome = admit(before, { pass: 1, tokens: 10200, latencyMs: 10500, violations: 0 })
    assert.equal(outcome.admitted, true)
  })

  it('refuses a regression in pass rate', () => {
    const outcome = admit(before, { pass: 0.4, tokens: 9000, latencyMs: 9000, violations: 0 })
    assert.equal(outcome.admitted, false)
    assert.equal(!outcome.admitted ? outcome.breaches[0]?.objective : '', 'pass')
  })

  it('refuses a pass gain bought with more tokens', () => {
    const outcome = admit(before, { pass: 1, tokens: 20000, latencyMs: 10000, violations: 0 })
    assert.equal(outcome.admitted, false)
    assert.equal(!outcome.admitted ? outcome.breaches[0]?.objective : '', 'tokens')
  })

  it('reports every breach, not just the first', () => {
    const outcome = admit(before, { pass: 0.4, tokens: 30000, latencyMs: 30000, violations: 2 })
    assert.equal(outcome.admitted, false)
    assert.deepEqual(!outcome.admitted ? outcome.breaches.map(breach => breach.objective) : [],
      ['pass', 'tokens', 'latency', 'violations'])
  })

  it('refuses any new violation', () => {
    const outcome = admit(before, { pass: 1, tokens: 10000, latencyMs: 10000, violations: 1 })
    assert.equal(!outcome.admitted ? outcome.breaches[0]?.objective : '', 'violations')
  })

  it('uses the contract defaults', () => {
    assert.equal(DEFAULT_LIMITS.tokensDeltaMax, 0.15)
    assert.equal(DEFAULT_LIMITS.violationsDeltaMax, 0)
  })
})

import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { evaluateHandoff, parseImprovementHandoff } from '../src/improve.ts'

const handoff = `<rsi-improve schema="1" request-id="req-001" from="primary" at="2026-12-01T00:00:00Z">
<pattern stage="tool-call" category="timeout" subject="skill:docs-capture" count="9"/>
<hypothesis>readiness wait missing</hypothesis>
<evidence><sessionRef>a8431e77</sessionRef></evidence>
<requirements>
<rule>produce a diff, not a claim</rule>
<rule>minimum samples: 5</rule>
</requirements>
</rsi-improve>`

const canImprove = { hasDevelopmentCopy: true, supportedSubjects: ['docs-capture'] }

describe('improvement handoff', () => {
  it('parses a handoff with its requirements', () => {
    const parsed = parseImprovementHandoff(handoff)
    assert.ok(parsed)
    assert.equal(parsed.requestId, 'req-001')
    assert.equal(parsed.pattern.count, 9)
    assert.equal(parsed.requirements.minSamples, 5)
    assert.deepEqual(parsed.requirements.rules.length, 2)
    assert.deepEqual(parsed.evidence, ['a8431e77'])
  })

  it('ignores documents that are not handoffs', () => {
    assert.equal(parseImprovementHandoff('hello'), undefined)
    assert.equal(parseImprovementHandoff('<rsi-request/>'), undefined)
  })

  it('accepts when the instance can act', () => {
    const parsed = parseImprovementHandoff(handoff)!
    const response = evaluateHandoff(parsed, canImprove)
    assert.equal(response.accepted, true)
    assert.match(response.accepted ? response.plan : '', /docs-capture/)
  })

  it('refuses without a development copy', () => {
    const response = evaluateHandoff(parseImprovementHandoff(handoff)!, { ...canImprove, hasDevelopmentCopy: false })
    assert.equal(response.accepted, false)
    assert.equal(!response.accepted ? response.reason : '', 'no-development-copy')
  })

  it('refuses when the subject is not owned', () => {
    const response = evaluateHandoff(parseImprovementHandoff(handoff)!, { ...canImprove, supportedSubjects: ['other'] })
    assert.equal(!response.accepted ? response.reason : '', 'unsupported-subject')
  })

  it('refuses below the sample floor the handoff names', () => {
    const small = handoff.replace('count="9"', 'count="2"')
    const response = evaluateHandoff(parseImprovementHandoff(small)!, canImprove)
    assert.equal(!response.accepted ? response.reason : '', 'below-sample-floor')
  })

  it('refuses without evidence', () => {
    const bare = handoff.replace('<evidence><sessionRef>a8431e77</sessionRef></evidence>', '')
    const response = evaluateHandoff(parseImprovementHandoff(bare)!, canImprove)
    assert.equal(!response.accepted ? response.reason : '', 'insufficient-evidence')
  })
})

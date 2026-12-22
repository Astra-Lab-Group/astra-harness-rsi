import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { decideRequest, renderDecision } from '../src/decision.ts'
import { handleInbound, isHandoffPayload, isRequestPayload } from '../src/inbound.ts'
import { buildRequestMessage } from '../src/uplink.ts'
import type { RsiRequest } from '../src/types.ts'

const signature = { stage: 'tool-call', category: 'timeout', subject: 'skill:docs' } as const

function request(count: number, baseline: number): RsiRequest {
  return {
    id: 'r1', agent: 'exec-a', at: '2026-12-01T00:00:00Z',
    pattern: {
      signature, count, baselineCount: baseline, samples: 3,
      firstAt: '2026-11-28T00:00:00Z', lastAt: '2026-12-01T00:00:00Z',
    },
    evidence: ['s1'],
  }
}

const able = { canImprove: true, minCount: 5, minGrowth: 3 }
const serving = { canImprove: false, minCount: 5, minGrowth: 3 }

const requestXml = `<rsi-request schema="1" id="r1" agent="exec-a" at="2026-12-01T00:00:00Z">
<pattern stage="tool-call" category="timeout" subject="skill:docs" count="9" firstAt="2026-11-28T00:00:00Z" lastAt="2026-12-01T00:00:00Z" baselineCount="1" samples="2"/>
<evidence><sessionRef>s1</sessionRef></evidence></rsi-request>`

const handoffXml = `<rsi-improve schema="1" request-id="r1" from="primary" at="2026-12-01T00:00:00Z">
<pattern stage="tool-call" category="timeout" subject="skill:docs" count="9"/>
<evidence><sessionRef>s1</sessionRef></evidence>
<requirements><rule>minimum samples: 5</rule></requirements></rsi-improve>`

describe('decision', () => {
  it('accepts an actionable pattern when the instance can improve', () => {
    const outcome = decideRequest(request(9, 1), able)
    assert.equal(outcome.decision.verdict, 'accepted')
    assert.equal(outcome.basis, 'actionable')
  })

  it('defers when it cannot improve', () => {
    const outcome = decideRequest(request(9, 1), serving)
    assert.equal(outcome.decision.verdict, 'deferred')
    assert.equal(outcome.basis, 'no-capacity')
  })

  it('rejects chronic noise', () => {
    const outcome = decideRequest(request(9, 9), able)
    assert.equal(outcome.decision.verdict, 'rejected')
    assert.equal(outcome.basis, 'insufficient-growth')
  })

  it('rejects below the floor', () => {
    assert.equal(decideRequest(request(2, 0), able).basis, 'below-count')
  })

  it('lets a human verdict win over the policy', () => {
    const outcome = decideRequest(request(2, 0), {
      ...able, humanVerdict: { verdict: 'accepted', reason: 'operator knows this one' },
    })
    assert.equal(outcome.decision.verdict, 'accepted')
    assert.equal(outcome.basis, 'human-choice')
    assert.equal(outcome.decision.reviewer, 'human')
  })

  it('renders a balanced sexpression', () => {
    const text = renderDecision(decideRequest(request(9, 1), able).decision)
    assert.equal((text.match(/\(/g) ?? []).length, (text.match(/\)/g) ?? []).length)
    assert.match(text, /\(verdict accepted\)/)
  })
})

describe('inbound routing', () => {
  it('routes a request to the decider', () => {
    assert.ok(isRequestPayload(requestXml))
    const reply = handleInbound(requestXml, { decide: able, improve: { hasDevelopmentCopy: true, supportedSubjects: ['docs'] } })
    assert.equal(reply?.kind, 'request')
    assert.equal(reply !== undefined && 'verdict' in reply ? reply.verdict : '', 'accepted')
  })

  it('routes a handoff to the improver', () => {
    assert.ok(isHandoffPayload(handoffXml))
    const reply = handleInbound(handoffXml, { decide: able, improve: { hasDevelopmentCopy: true, supportedSubjects: ['docs'] } })
    assert.equal(reply?.kind, 'handoff')
    assert.equal(reply !== undefined && 'response' in reply ? reply.response.accepted : false, true)
  })

  it('ignores unrelated traffic', () => {
    assert.equal(handleInbound('hello there', { decide: able, improve: { hasDevelopmentCopy: true, supportedSubjects: [] } }), undefined)
  })
})

describe('uplink message', () => {
  it('wraps the payload in an A2A message', () => {
    const message = buildRequestMessage('<rsi-request/>', { messageId: 'm1', contextId: 'c1' })
    assert.equal(message.role, 'user')
    assert.equal(message.parts[0]?.text, '<rsi-request/>')
    assert.equal(message.contextId, 'c1')
  })
})

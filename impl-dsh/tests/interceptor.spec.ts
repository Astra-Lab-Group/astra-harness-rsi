import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { createInboundInterceptor } from '../src/interceptor.ts'

const handoff = `<rsi-improve schema="1" request-id="r1" from="primary" at="2026-12-01T00:00:00Z">
<pattern stage="tool-call" category="timeout" subject="skill:docs" count="9"/>
<evidence><sessionRef>s1</sessionRef></evidence>
<requirements><rule>minimum samples: 5</rule></requirements></rsi-improve>`

let counter = 0
const options = {
  canImprove: true,
  supportedSubjects: ['docs'],
  newMessageId: () => `m${++counter}`,
}
const intercept = createInboundInterceptor(options)

/** The text of the response's first part. */
function textOf(response: { message: { parts: readonly { text: string }[] } }): string {
  return response.message.parts[0]?.text ?? ''
}

describe('inbound interceptor', () => {
  it('passes ordinary conversation through', () => {
    assert.equal(intercept({ parts: [{ text: 'how are you?' }] }), undefined)
  })

  it('answers an acceptable hand-off with a plan', () => {
    const response = intercept({ parts: [{ text: handoff }] })
    assert.ok(response)
    assert.match(textOf(response), /<rsi-accepted request-id="r1">/)
    assert.match(textOf(response), /skills?|change/)
  })

  it('refuses without a development copy', () => {
    const serving = createInboundInterceptor({ ...options, canImprove: false })
    const response = serving({ parts: [{ text: handoff }] })
    assert.ok(response)
    assert.match(textOf(response), /reason="no-development-copy"/)
  })

  it('refuses a subject it does not own', () => {
    const narrow = createInboundInterceptor({ ...options, supportedSubjects: ['other'] })
    assert.match(textOf(narrow({ parts: [{ text: handoff }] })!), /unsupported-subject/)
  })

  it('refuses an unreadable hand-off instead of passing it on', () => {
    const response = intercept({ parts: [{ text: '<rsi-improve' }] })
    assert.ok(response, 'a broken hand-off must not fall through to the session')
    assert.match(textOf(response), /rsi-refused/)
  })

  it('ignores a message with no text part', () => {
    assert.equal(intercept({ parts: [{ kind: 'image' }] }), undefined)
  })
})

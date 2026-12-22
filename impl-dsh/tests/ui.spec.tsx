import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { RsiIndicator, type RsiState } from '../src/client/Indicator.tsx'
import { RsiLedgerView, type LedgerRow } from '../src/client/LedgerView.tsx'
import { RsiReviewPanel, type PendingReport } from '../src/client/ReviewPanel.tsx'
import { RsiSessionShapePicker, type SessionShape } from '../src/client/SessionShapePicker.tsx'

/**
 * The components are pure: given props they return an element whose shape can be
 * inspected without a DOM. That keeps the tests honest about what the surface
 * promises — labels, disabled states and which callback fires.
 */
function walk(node: unknown): Record<string, unknown>[] {
  if (typeof node !== 'object' || node === null) return []
  if (Array.isArray(node)) return node.flatMap(walk)
  const element = node as { type?: unknown; props?: Record<string, unknown> }
  if (element.props === undefined) return [element as Record<string, unknown>]
  const children = element.props.children
  const nested = Array.isArray(children) ? children : children === undefined ? [] : [children]
  return [element as Record<string, unknown>, ...nested.flatMap(walk)]
}

const states: RsiState[] = [
  { kind: 'off' },
  { kind: 'observing', patterns: 3 },
  { kind: 'pending', count: 2 },
  { kind: 'frozen', reason: 'rsi is disabled (rsi.disabled)' },
]

describe('indicator', () => {
  it('renders a labelled button for every state', () => {
    for (const state of states) {
      const tree = walk(RsiIndicator({ state, onOpen: () => undefined }))
      const button = tree.find(node => (node as { type?: unknown }).type === 'button')
      assert.ok(button, `no button for ${state.kind}`)
      const label = String((button as { props: { 'aria-label': string } }).props['aria-label'])
      assert.ok(label.length > 0)
    }
  })

  it('names the count when reports are pending', () => {
    const tree = walk(RsiIndicator({ state: { kind: 'pending', count: 2 } }))
    const text = JSON.stringify(tree.map(node => (node as { props?: { children?: unknown } }).props?.children))
    assert.match(text, /2 awaiting review/)
  })

  it('names the reason when frozen', () => {
    const tree = walk(RsiIndicator({ state: { kind: 'frozen', reason: 'rsi is disabled (rsi.disabled)' } }))
    const text = JSON.stringify(tree.map(node => (node as { props?: { children?: unknown } }).props?.children))
    assert.match(text, /disabled/)
  })
})

const report = (overrides: Partial<PendingReport> = {}): PendingReport => ({
  request_id: 'r1', agent: 'exec-a',
  signature: { stage: 'tool-call', category: 'timeout', subject: 'skill:docs' },
  count: 9, baseline_count: 2, growth: 4.5, actionable: true,
  hypothesis: 'readiness wait missing', suggestion: null, evidence: ['s1'], ...overrides,
})

describe('review panel', () => {
  it('shows an empty state', () => {
    const tree = walk(RsiReviewPanel({ reports: [], frozen: false, onDecide: () => undefined }))
    assert.ok(JSON.stringify(tree).includes('Nothing to review'))
  })

  it('disables every action when frozen', () => {
    const tree = walk(RsiReviewPanel({ reports: [report()], frozen: true, onDecide: () => undefined }))
    const actions = tree.filter(node => (node as { type?: unknown }).type === 'button')
    assert.ok(actions.length >= 3)
    for (const action of actions) {
      assert.equal((action as { props: { disabled: boolean } }).props.disabled, true)
    }
  })

  it('does not offer accept for a non-actionable report', () => {
    const tree = walk(RsiReviewPanel({
      reports: [report({ actionable: false })], frozen: false, onDecide: () => undefined,
    }))
    const accept = tree.find(node =>
      (node as { type?: unknown }).type === 'button'
      && (node as { props?: { children?: unknown } }).props?.children === 'Accept')
    assert.equal((accept as { props?: { disabled?: boolean } } | undefined)?.props?.disabled, true)
  })

  it('fires the decision callback with the report id', () => {
    const calls: [string, string, string][] = []
    const tree = walk(RsiReviewPanel({
      reports: [report()], frozen: false,
      onDecide: (id, verdict, reason) => { calls.push([id, verdict, reason]) },
    }))
    const accept = tree.find(node =>
      (node as { type?: unknown }).type === 'button'
      && (node as { props?: { children?: unknown } }).props?.children === 'Accept')
    ;(accept as { props: { onClick: () => void } }).props.onClick()
    assert.deepEqual(calls, [['r1', 'accepted', 'operator accepted']])
  })
})

describe('ledger', () => {
  const row = (overrides: Partial<LedgerRow> = {}): LedgerRow => ({
    id: 'e1', at: '2026-11-30T16:00:00Z', target: 'skills/docs', kind: 'skill',
    summary: 'wait for readiness',
    before: { pass: 0.25, tokens: 48000, latencyMs: 92000, violations: 0 },
    after: { pass: 1, tokens: 51000, latencyMs: 74000, violations: 0 },
    verdict: 'adopted', diffRef: '3f8a91c', ...overrides,
  })

  it('shows the pass pair and the cost deltas together', () => {
    const text = JSON.stringify(walk(RsiLedgerView({ rows: [row()] })))
    assert.match(text, /0\.25 → 1\.00/)
    assert.match(text, /tokens \+6%/)
    assert.match(text, /latency -20%/)
  })

  it('offers rollback only for an adopted change', () => {
    const adopted = walk(RsiLedgerView({ rows: [row()], onRollback: () => undefined }))
    assert.ok(adopted.some(node =>
      (node as { props?: { children?: unknown } }).props?.children === 'Roll back'))
    const reverted = walk(RsiLedgerView({ rows: [row({ verdict: 'reverted' })], onRollback: () => undefined }))
    assert.ok(!reverted.some(node =>
      (node as { props?: { children?: unknown } }).props?.children === 'Roll back'))
  })
})

describe('session shape picker', () => {
  it('defaults to a fork and offers all three shapes', () => {
    const tree = walk(RsiSessionShapePicker({
      value: 'fork', remember: false, onChange: () => undefined,
      onConfirm: () => undefined, onCancel: () => undefined,
    }))
    const radios = tree.filter(node => (node as { type?: unknown }).type === 'input'
      && (node as { props?: { type?: string } }).props?.type === 'radio')
    assert.equal(radios.length, 3)
    const selected = radios.find(node => (node as { props: { checked: boolean } }).props.checked)
    assert.equal((selected as { props: { value: SessionShape } }).props.value, 'fork')
  })

  it('reports a change with its remember flag', () => {
    const calls: [SessionShape, boolean][] = []
    const tree = walk(RsiSessionShapePicker({
      value: 'fork', remember: true,
      onChange: (value, remember) => { calls.push([value, remember]) },
      onConfirm: () => undefined, onCancel: () => undefined,
    }))
    const current = tree.find(node => (node as { type?: unknown }).type === 'input'
      && (node as { props?: { value?: string } }).props?.value === 'current')
    ;(current as { props: { onChange: () => void } }).props.onChange()
    assert.deepEqual(calls, [['current', true]])
  })
})

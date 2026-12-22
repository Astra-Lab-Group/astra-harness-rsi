/**
 * The ledger view: what changed, and whether it worked.
 *
 * Score deltas are shown as the pair that produced them (`0.25 → 1.00`), not as
 * a verdict word: a reader can see that pass went up *and* tokens went up, which
 * is the trade the admission rules exist to police.
 *
 * @module @astra-lab-group/astra-dsh-client-ui-rsi/client/LedgerView
 */

import type { ReactElement } from 'react'

/** One improvement record, as the ledger exports it. */
export interface LedgerRow {
  readonly id: string
  readonly at: string
  readonly target: string
  readonly kind: string
  readonly summary: string
  readonly before: { readonly pass: number; readonly tokens: number; readonly latencyMs: number; readonly violations: number }
  readonly after: { readonly pass: number; readonly tokens: number; readonly latencyMs: number; readonly violations: number }
  readonly verdict: 'adopted' | 'rejected' | 'reverted'
  readonly diffRef: string
}

/** Props the slot hands the view. */
export interface LedgerViewProps {
  readonly rows: readonly LedgerRow[]
  /** Rollback is offered only for an adopted change that still stands. */
  readonly onRollback?: (id: string) => void
}

/** Percentage change with its sign, or an em dash when there is no baseline. */
function delta(before: number, after: number): string {
  if (before === 0) return after === 0 ? '—' : 'new'
  const change = ((after - before) / before) * 100
  const sign = change > 0 ? '+' : ''
  return `${sign}${change.toFixed(0)}%`
}

/**
 * Render the ledger.
 *
 * @param props - rows and the rollback callback.
 * @returns the view.
 */
export function RsiLedgerView({ rows, onRollback }: LedgerViewProps): ReactElement {
  if (rows.length === 0) {
    return <p className="rsi-ledger-empty" style={{ color: 'var(--muted-foreground)' }}>No improvements recorded yet.</p>
  }
  return (
    <table className="rsi-ledger" style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr style={{ textAlign: 'left', color: 'var(--muted-foreground)' }}>
          <th>When</th><th>Change</th><th>Pass</th><th>Cost</th><th>Verdict</th><th />
        </tr>
      </thead>
      <tbody>
        {rows.map(row => (
          <tr key={row.id} style={{ borderTop: '1px solid var(--border)' }}>
            <td>{row.at}</td>
            <td>
              <div><code>{row.target}</code></div>
              <div style={{ color: 'var(--muted-foreground)' }}>{row.summary}</div>
            </td>
            <td>{`${row.before.pass.toFixed(2)} → ${row.after.pass.toFixed(2)}`}</td>
            <td style={{ color: 'var(--muted-foreground)' }}>
              {`tokens ${delta(row.before.tokens, row.after.tokens)}, latency ${delta(row.before.latencyMs, row.after.latencyMs)}`}
            </td>
            <td>{row.verdict}</td>
            <td>
              {row.verdict === 'adopted' && onRollback !== undefined ? (
                <button type="button" onClick={() => { onRollback(row.id) }}>Roll back</button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

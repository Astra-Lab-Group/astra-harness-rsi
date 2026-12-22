/**
 * The review panel: a decision made with its evidence in sight.
 *
 * Every row is one pattern. The columns are chosen so the decision does not
 * require opening anything else: what failed, how often, whether growth makes it
 * new rather than chronic, and what the sender thinks happened.
 *
 * All actions go through the host's tool bridge (`onDecide` → `rsi_decide`).
 * This component does not compute whether something is actionable — the server
 * already did, and a second opinion here would eventually disagree with it.
 *
 * @module @astra-lab-group/astra-dsh-client-ui-rsi/client/ReviewPanel
 */

import type { ReactElement } from 'react'

/** One pending report, as `rsi_review` returns it. */
export interface PendingReport {
  readonly request_id: string
  readonly agent: string
  readonly signature: { readonly stage: string; readonly category: string; readonly subject: string }
  readonly count: number
  readonly baseline_count: number
  readonly growth: number | 'new'
  readonly actionable: boolean
  readonly hypothesis?: string | null
  readonly suggestion?: string | null
  readonly evidence: readonly string[]
}

/** Verdicts the panel can send. */
export type Verdict = 'accepted' | 'deferred' | 'rejected'

/** Props the slot hands the panel. */
export interface ReviewPanelProps {
  readonly reports: readonly PendingReport[]
  /** Frozen panels are read-only: the capability will not start new work. */
  readonly frozen: boolean
  readonly onDecide: (requestId: string, verdict: Verdict, reason: string) => void
}

/** How growth reads to a person. */
function growthLabel(report: PendingReport): string {
  const baseline = report.baseline_count === 0 ? 'none before' : `${String(report.baseline_count)} before`
  const ratio = report.growth === 'new' ? 'new' : `${report.growth.toFixed(1)}×`
  return `${String(report.count)} occurrences, ${ratio} (${baseline})`
}

/** Why a row cannot be acted on. */
function blockedReason(report: PendingReport): string {
  return report.actionable ? '' : 'below the threshold — no decision needed'
}

/**
 * Render the panel.
 *
 * @param props - reports, freeze state, and the decision callback.
 * @returns the panel.
 */
export function RsiReviewPanel({ reports, frozen, onDecide }: ReviewPanelProps): ReactElement {
  if (reports.length === 0) {
    return <p className="rsi-panel-empty" style={{ color: 'var(--muted-foreground)' }}>Nothing to review.</p>
  }
  return (
    <ul className="rsi-panel" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {reports.map(report => (
        <li key={report.request_id} className="rsi-row" style={{ borderTop: '1px solid var(--border)', padding: '8px 0' }}>
          <div className="rsi-row-head">
            <code>{`${report.signature.stage} / ${report.signature.category} / ${report.signature.subject}`}</code>
          </div>
          <div className="rsi-row-detail" style={{ color: 'var(--muted-foreground)' }}>
            {growthLabel(report)} · from {report.agent}
            {report.actionable ? '' : ` · ${blockedReason(report)}`}
          </div>
          {report.hypothesis === undefined || report.hypothesis === null ? null : (
            <details className="rsi-row-hypothesis">
              <summary>hypothesis</summary>
              <p>{report.hypothesis}</p>
            </details>
          )}
          {report.evidence.length === 0 ? null : (
            <div className="rsi-row-evidence" style={{ color: 'var(--muted-foreground)' }}>
              evidence: {report.evidence.join(', ')}
            </div>
          )}
          <div className="rsi-row-actions" style={{ marginTop: 6 }}>
            <button type="button" disabled={frozen || !report.actionable}
              onClick={() => { onDecide(report.request_id, 'accepted', 'operator accepted') }}>
              Accept
            </button>
            <button type="button" disabled={frozen}
              onClick={() => { onDecide(report.request_id, 'deferred', 'needs more evidence') }}>
              Defer
            </button>
            <button type="button" disabled={frozen}
              onClick={() => { onDecide(report.request_id, 'rejected', 'not a harness defect') }}>
              Reject
            </button>
          </div>
        </li>
      ))}
    </ul>
  )
}

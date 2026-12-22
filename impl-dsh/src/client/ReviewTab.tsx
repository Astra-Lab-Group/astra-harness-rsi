/**
 * The review tab's body: pending reports with their evidence, and the ledger.
 *
 * Two views behind one toggle, because they answer different questions — "what
 * needs me now" and "what did we already try" — and a decision is faster when
 * the history that justifies it is one click away rather than in another window.
 *
 * Data arrives through the injected remote door; the component never reaches for
 * a service itself, so the tab can be mounted in a test with a stub and the host
 * can change how the wire is reached without touching this file.
 *
 * @module @astra-lab-group/astra-dsh-rsi/client/ReviewTab
 */

import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'
import type { RsiRemote } from './review-tab.ts'

/** Props the slot hands the body: the remote door and the package locale. */
type Props = {
  readonly remote: RsiRemote
  readonly t: (key: string) => string
}

const MUTED = 'var(--ui-text-tertiary)'
const DIM = 'var(--ui-text-secondary)'
const FORE = 'var(--foreground)'
const STROKE = 'var(--ui-stroke-secondary)'
const ACCENT = 'var(--ui-accent)'

/** One summary line: frozen wins, then what wants a decision. */
function summarise(state: { frozen: boolean; pending: number; observing: number }): string {
  if (state.frozen) return 'frozen'
  if (state.pending > 0) return `${state.pending} awaiting review`
  if (state.observing > 0) return `observing ${state.observing}`
  return 'idle'
}

/**
 * The tab body.
 *
 * @param props - remote door, locale, and the framework's render shares.
 * @returns the review surface.
 */
export function ReviewTab(props: Props): ReactElement {
  const { remote, t } = props
  // Reading through a tiny state holder keeps this file free of a data-fetching
  // dependency: the host decides how often to poll, and a test supplies a stub.
  const [view, setView] = useState<'review' | 'ledger'>('review')
  const [state, setState] = useState<{ frozen: boolean; pending: number; observing: number } | undefined>()
  const [reports, setReports] = useState<string[]>([])
  const [ledger, setLedger] = useState<unknown[]>([])

  useEffect(() => {
    let live = true
    const load = async () => {
      try {
        const [next, pending, entries] = await Promise.all([
          remote.state(), remote.reports(), remote.ledger(),
        ])
        if (!live) return
        setState(next)
        setReports(pending)
        setLedger(entries)
      } catch {
        // An unreachable host says so through the state it cannot supply; a
        // stale value would look like a healthy instance instead.
        if (live) setState(undefined)
      }
    }
    void load()
    const timer = setInterval(() => void load(), 30_000)
    return () => { live = false; clearInterval(timer) }
  }, [remote])

  const tab = (name: 'review' | 'ledger', label: string): ReactElement =>
    jsx('button', {
      type: 'button',
      onClick: () => setView(name),
      style: {
        fontSize: 12, padding: '3px 10px', borderRadius: 6,
        color: view === name ? ACCENT : MUTED,
        border: `1px solid ${view === name ? ACCENT : STROKE}`,
      },
      children: label,
    })

  return jsxs('div', {
    style: {
      display: 'flex', flexDirection: 'column', gap: 10, padding: 12,
      fontSize: 13, color: FORE, height: '100%', overflow: 'auto',
    },
    children: [
      jsxs('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }, children: [
        jsx('div', { style: { fontWeight: 600 }, children: t('title') }),
        jsx('div', { style: { fontSize: 12, color: MUTED }, children: state === undefined ? '—' : summarise(state) }),
      ] }),
      jsxs('div', { style: { display: 'flex', gap: 6 }, children: [tab('review', 'Review'), tab('ledger', 'Ledger')] }),
      view === 'review'
        ? (reports.length === 0
          ? jsx('div', { style: { color: MUTED }, children: t('empty.review') })
          : jsxs('div', {
            style: { display: 'flex', flexDirection: 'column', gap: 8 },
            children: reports.map(renderReport),
          }))
        : (ledger.length === 0
          ? jsx('div', { style: { color: MUTED }, children: t('empty.ledger') })
          : jsxs('div', {
            style: { display: 'flex', flexDirection: 'column', gap: 6 },
            children: ledger.map(renderRow),
          })),
    ],
  })
}

/** One pending report, verbatim: the serialised request is already the evidence. */
function renderReport(report: string, index: number): ReactElement {
  return jsxs('div', {
    key: String(index),
    style: { borderTop: `1px solid ${STROKE}`, paddingTop: 8, whiteSpace: 'pre-wrap' },
    children: report,
  })
}

/** One ledger row, verbatim until the record has a shape worth laying out. */
function renderRow(row: unknown, index: number): ReactElement {
  return jsxs('div', {
    key: String(index),
    style: { borderTop: `1px solid ${STROKE}`, paddingTop: 6, color: DIM },
    children: JSON.stringify(row),
  })
}

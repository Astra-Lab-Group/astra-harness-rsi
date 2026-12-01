/**
 * RSI — the desktop surface for self-improvement.
 *
 * Two contributions: a status-bar chip that stays quiet until something wants a
 * decision, and a pane where the decision is made with its evidence in sight.
 *
 * Nothing here decides whether a report is actionable. That judgement belongs to
 * the backend — the review tool already applied the thresholds — and a second
 * opinion in the window would eventually disagree with it, leaving the operator
 * believing they approved something that never took effect.
 */

const STATE = { observing: 0, pending: 0, frozen: false, reason: '' }

/** Fetch the pending reports through the plugin's own backend namespace. */
async function loadState(host) {
  try {
    const reply = await host.api.get('/state')
    STATE.pending = Number(reply?.pending ?? 0)
    STATE.observing = Number(reply?.observing ?? 0)
    STATE.frozen = Boolean(reply?.frozen)
    STATE.reason = String(reply?.reason ?? '')
  } catch (error) {
    // A surface that cannot reach its backend says nothing rather than lying.
    STATE.frozen = true
    STATE.reason = `unavailable: ${String(error?.message ?? error)}`
  }
  return STATE
}

/** The one-line summary the chip shows. */
function summary() {
  if (STATE.frozen) return STATE.reason || 'frozen'
  if (STATE.pending > 0) return `${STATE.pending} awaiting review`
  if (STATE.observing > 0) return `observing ${STATE.observing}`
  return 'idle'
}

export default {
  id: 'rsi',
  name: 'RSI',

  register(ctx) {
    const { host, jsx, jsxs, useSyncExternalStore } = ctx.sdk

    // ── Status chip: present, quiet, never modal ──────────────────────────
    const listeners = new Set()
    const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener) }
    const snapshot = () => summary()
    let timer

    const refresh = async () => {
      await loadState(host)
      for (const listener of listeners) listener()
    }

    ctx.register({
      id: 'rsi.chip',
      area: 'statusBar.right',
      order: 140,
      render: () => {
        const text = useSyncExternalStore(subscribe, snapshot, snapshot)
        return jsx('button', {
          type: 'button',
          className: 'px-1.5 text-[0.6875rem] text-(--ui-text-tertiary)',
          title: `RSI: ${text}`,
          onClick: () => { void host.openPane('rsi.panel') },
          children: `rsi · ${text}`,
        })
      },
    })

    // ── Review pane: the decision, with its evidence ──────────────────────
    ctx.register({
      id: 'rsi.panel',
      area: 'panes',
      title: 'rsi',
      data: { placement: 'right', width: '340px' },
      render: () => jsx(ReviewPane, { host, jsx, jsxs }),
    })

    // Refresh once on load and on every gateway reconnect; the chip is not a
    // polling surface — the backend does the observing, the chip only reports.
    void refresh()
    host.onEvent('gateway.ready', () => { void refresh() })
    timer = setInterval(() => { void refresh() }, 60_000)
    ctx.onDispose?.(() => { clearInterval(timer) })
  },
}

/** One report row: pattern, growth, evidence, and the three verdicts. */
function ReviewPane({ host, jsx, jsxs }) {
  const [reports, setReports] = React.useState([])
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    let live = true
    host.api.get('/reports').then(rows => { if (live) setReports(rows ?? []) })
      .catch(() => { if (live) setReports([]) })
    return () => { live = false }
  }, [host])

  const decide = async (id, verdict, reason) => {
    setBusy(true)
    try {
      await host.api.post('/decide', { request_id: id, verdict, reason })
      setReports(rows => rows.filter(row => row.request_id !== id))
    } finally {
      setBusy(false)
    }
  }

  if (reports.length === 0) {
    return jsx('div', {
      className: 'p-3 text-sm text-(--ui-text-tertiary)',
      children: 'Nothing to review.',
    })
  }

  return jsxs('div', {
    className: 'flex h-full flex-col gap-2 overflow-auto p-3 text-sm',
    children: reports.map(report => jsxs('div', {
      className: 'border-t border-(--ui-border) pt-2',
      children: [
        jsx('div', {
          className: 'font-mono text-xs',
          children: `${report.signature.stage} / ${report.signature.category} / ${report.signature.subject}`,
        }),
        jsx('div', {
          className: 'text-(--ui-text-tertiary)',
          children: `${report.count} occurrences, ${report.growth === 'new' ? 'new' : `${report.growth}×`}`
            + ` · from ${report.agent}`,
        }),
        report.hypothesis ? jsx('div', { className: 'text-(--ui-text-tertiary)', children: report.hypothesis }) : null,
        jsxs('div', {
          className: 'mt-1 flex gap-2',
          children: [
            jsx('button', {
              type: 'button', disabled: busy || !report.actionable,
              onClick: () => decide(report.request_id, 'accepted', 'operator accepted'),
              children: 'Accept',
            }),
            jsx('button', {
              type: 'button', disabled: busy,
              onClick: () => decide(report.request_id, 'deferred', 'needs more evidence'),
              children: 'Defer',
            }),
            jsx('button', {
              type: 'button', disabled: busy,
              onClick: () => decide(report.request_id, 'rejected', 'not a harness defect'),
              children: 'Reject',
            }),
          ],
        }),
      ],
    })),
  })
}

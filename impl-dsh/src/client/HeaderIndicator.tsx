/**
 * The header's quiet RSI presence, and the way into the review tab.
 *
 * The indicator sits in the session header's utilities seat — a list seat, so it
 * coexists with whatever else claims that row — and clicking it opens the right
 * column. That indirection is the point: the header says whether anything wants
 * a decision, and the decision itself happens where there is room for the
 * evidence, not in a popover over the conversation.
 *
 * @module @astra-lab-group/astra-dsh-rsi/client/HeaderIndicator
 */

import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { jsx } from 'react/jsx-runtime'
import type { RsiUiState } from '../types.ts'
import { RsiIndicator } from './Indicator.tsx'
import type { RsiRemote } from './review-tab.ts'

/** Props the header seat hands this component. */
export interface HeaderIndicatorProps {
  /** The host door; polled slowly because the header is always on screen. */
  readonly remote: RsiRemote
  /** Opens the review tab in the right column. */
  readonly onOpen: () => void
}

/**
 * Render the indicator, polling the host for the state it reports.
 *
 * @param props - remote door and the open action from the header seat.
 * @returns the indicator, or nothing while the first read is in flight.
 */
export function HeaderIndicator(props: HeaderIndicatorProps): ReactElement | null {
  const { remote, onOpen } = props
  const [state, setState] = useState<RsiUiState | undefined>()

  useEffect(() => {
    let live = true
    const load = async () => {
      try {
        const next = await remote.state()
        if (live) setState(next)
      } catch {
        // An unreachable host leaves the last state in place rather than
        // flashing an error in a header that is meant to stay quiet.
      }
    }
    void load()
    const timer = setInterval(() => void load(), 60_000)
    return () => { live = false; clearInterval(timer) }
  }, [remote])

  if (state === undefined) return null
  return jsx(RsiIndicator, { state, onOpen })
}

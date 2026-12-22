/**
 * The indicator: the capability's presence, without the interruption.
 *
 * Three states, each one sentence of meaning:
 *   observing — nothing to decide
 *   pending   — something wants a decision
 *   frozen    — off, and why
 *
 * It is deliberately small. A capability nobody notices is worthless, but a
 * capability that interrupts is uninstalled — the whole design point is that
 * self-improvement shows up as a dot until the moment a decision is genuinely
 * needed.
 *
 * @module @astra-lab-group/astra-dsh-client-ui-rsi/client/Indicator
 */

import type { ReactElement } from 'react'

/** What the indicator can say. */
export type RsiState =
  | { readonly kind: 'observing'; readonly patterns: number }
  | { readonly kind: 'pending'; readonly count: number }
  | { readonly kind: 'frozen'; readonly reason: string }
  | { readonly kind: 'off' }

/** Props the slot hands the indicator. */
export interface IndicatorProps {
  readonly state: RsiState
  /** Called when the dot is clicked; the host decides what to open. */
  readonly onOpen?: () => void
}

/** Colour and glyph per state. Colour is never the only signal. */
const APPEARANCE: Record<RsiState['kind'], { readonly glyph: string; readonly tone: string; readonly label: string }> = {
  off: { glyph: '○', tone: 'var(--muted-foreground)', label: 'RSI off' },
  observing: { glyph: '●', tone: 'var(--accent)', label: 'RSI observing' },
  pending: { glyph: '◆', tone: 'var(--accent)', label: 'RSI pending' },
  frozen: { glyph: '○', tone: 'var(--muted-foreground)', label: 'RSI frozen' },
}

/** The sentence shown next to the glyph. */
function detail(state: RsiState): string {
  switch (state.kind) {
    case 'observing':
      return `observing ${String(state.patterns)} pattern${state.patterns === 1 ? '' : 's'}`
    case 'pending':
      return `${String(state.count)} awaiting review`
    case 'frozen':
      return state.reason
    case 'off':
      return 'not enabled'
  }
}

/**
 * Render the indicator.
 *
 * A button rather than a div, because it does something; the label carries the
 * meaning so the dot is not the only signal for a screen reader or a colour-blind
 * user.
 *
 * @param props - state and the open callback.
 * @returns the indicator.
 */
export function RsiIndicator({ state, onOpen }: IndicatorProps): ReactElement {
  const appearance = APPEARANCE[state.kind]
  return (
    <button
      type="button"
      className="rsi-indicator"
      onClick={onOpen}
      title={`${appearance.label}: ${detail(state)}`}
      aria-label={`${appearance.label}: ${detail(state)}`}
      style={{ color: appearance.tone, background: 'none', border: 'none', cursor: 'pointer', padding: '0 6px' }}
    >
      <span aria-hidden="true">{appearance.glyph}</span>
      <span className="rsi-indicator-detail" style={{ marginLeft: 4 }}>
        {detail(state)}
      </span>
    </button>
  )
}

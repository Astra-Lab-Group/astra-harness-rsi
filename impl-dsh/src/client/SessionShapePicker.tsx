/**
 * The one-time question: which session carries the improvement.
 *
 * Asked when the operator accepts, not before — at that moment the choice has a
 * meaning, and a setting nobody has needed yet is noise. The default is a fork:
 * the failure context is preserved, and the operator's own thread stays clean.
 *
 * @module @astra-lab-group/astra-dsh-client-ui-rsi/client/SessionShapePicker
 */

import type { ReactElement } from 'react'

/** How an accepted improvement is carried out. */
export type SessionShape = 'current' | 'fork' | 'new'

/** Props the slot hands the picker. */
export interface SessionShapePickerProps {
  readonly value: SessionShape
  readonly remember: boolean
  readonly onChange: (value: SessionShape, remember: boolean) => void
  readonly onConfirm: () => void
  readonly onCancel: () => void
}

/** The three shapes, with the reason a person would pick each. */
const CHOICES: readonly { readonly value: SessionShape; readonly label: string; readonly why: string }[] = [
  { value: 'current', label: 'This session', why: 'fast, keeps the current context' },
  { value: 'fork', label: 'Fork this session', why: 'keeps the failure in view, leaves your thread clean' },
  { value: 'new', label: 'A new session', why: 'cleanest, for a larger change' },
]

/**
 * Render the picker.
 *
 * @param props - current choice, remember flag and the confirm/cancel handlers.
 * @returns the form.
 */
export function RsiSessionShapePicker(props: SessionShapePickerProps): ReactElement {
  return (
    <form
      className="rsi-shape"
      onSubmit={(event) => { event.preventDefault(); props.onConfirm() }}
      style={{ display: 'grid', gap: 6 }}
    >
      <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
        <legend>How should this improvement run?</legend>
        {CHOICES.map(choice => (
          <label key={choice.value} style={{ display: 'block' }}>
            <input
              type="radio"
              name="rsi-session-shape"
              value={choice.value}
              checked={props.value === choice.value}
              onChange={() => { props.onChange(choice.value, props.remember) }}
            />
            {` ${choice.label} — `}
            <span style={{ color: 'var(--muted-foreground)' }}>{choice.why}</span>
          </label>
        ))}
      </fieldset>
      <label>
        <input
          type="checkbox"
          checked={props.remember}
          onChange={(event) => { props.onChange(props.value, event.target.checked) }}
        />
        {' '}Remember this choice
      </label>
      <div>
        <button type="submit">Continue</button>
        <button type="button" onClick={props.onCancel}>Cancel</button>
      </div>
    </form>
  )
}

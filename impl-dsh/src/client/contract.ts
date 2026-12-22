/**
 * Slot declarations for the self-improvement surface, plus the locale it uses.
 *
 * Declaring the slots here rather than reusing another package's is what lets a
 * profile enable this surface without the packages that own the host slots: the
 * names are ours, and a profile that mounts neither side simply has nothing to
 * render.
 *
 * @module @astra-lab-group/astra-dsh-client-ui-rsi/client/contract
 */

import type {
  PropsLocale, PropsRenderSlots, PropsRuntime, SlotMap as SlotMapBase,
} from '@deepseek-ai/dsh-client-ui-slots'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** This package's own strings; English keys double as the fallback. */
    rsi: {
      readonly 'RSI off': string
      readonly 'RSI observing': string
      readonly 'RSI pending': string
      readonly 'RSI frozen': string
      readonly Accept: string
      readonly Defer: string
      readonly Reject: string
      readonly 'Roll back': string
    }
  }

  interface SlotMap {
    /**
     * The indicator: present in the conversation header, deliberately quiet.
     * Registered by this package; a profile that omits it shows nothing.
     */
    'rsi.indicator': {
      kind: 'single'
      scope: 'session'
      locale: 'rsi'
      owner: {
        readonly state: unknown
        readonly onOpen?: () => void
      }
    }
    /**
     * The review panel: pending reports and their decisions.
     * Read-only while the capability is frozen.
     */
    'rsi.panel': {
      kind: 'single'
      scope: 'session'
      locale: 'rsi'
      owner: {
        readonly reports: readonly unknown[]
        readonly frozen: boolean
        readonly onDecide: (requestId: string, verdict: string, reason: string) => void
      }
    }
    /** The ledger: what changed, and whether it worked. */
    'rsi.ledger': {
      kind: 'single'
      scope: 'session'
      locale: 'rsi'
      owner: {
        readonly rows: readonly unknown[]
        readonly onRollback?: (id: string) => void
      }
    }
    /** The one-time question: which session carries an accepted improvement. */
    'rsi.session-shape': {
      kind: 'single'
      scope: 'session'
      locale: 'rsi'
      owner: {
        readonly value: string
        readonly remember: boolean
        readonly onChange: (value: string, remember: boolean) => void
        readonly onConfirm: () => void
        readonly onCancel: () => void
      }
    }
  }
}

/** Locale namespace owned by this package. */
export const RSI_NS = 'rsi'

/** Props a slot component receives: runtime owner data, this package's locale,
 *  and whatever child slots the host decides to render beneath it. */
export type RsiSlotProps<Name extends keyof SlotMapBase> =
  PropsRuntime<Name> & PropsLocale<typeof RSI_NS> & PropsRenderSlots<Name>

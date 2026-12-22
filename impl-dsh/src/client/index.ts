/**
 * Client entry: mount the self-improvement surface.
 *
 * Three slots, each where its question belongs:
 *   rsi.indicator      — header leading position, always present and never loud
 *   rsi.panel          — the header, opened on demand
 *   rsi.ledger         — beside the panel: "what did we already try?"
 *   rsi.session-shape  — the composer, only while a shape is being chosen
 *
 * All state arrives through the props the host supplies; nothing here decides
 * whether a report is actionable, because the server already did.
 *
 * @module @astra-lab-group/astra-dsh-client-ui-rsi/client
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
/**
 * Load the generated namespace declaration: `ctx.remote` is typed by
 * `TypertRemoteNamespaceMap`, which this module augments, and an
 * augmentation applies only in programs that import the file declaring it.
 */
import rsiRemote from '@astra-lab-group/astra-dsh-rsi/remote'
import type {} from '@deepseek-ai/dsh-api-gateway/client'

/**
 * Remote boundary types, re-exported so a consumer can name the contract
 * from `./client` without importing host code.
 */
export type { LedgerEntry, RsiUiState } from '../types.ts'

import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from './contract.ts'
import { RsiIndicator } from './Indicator.tsx'
import { RsiLedgerView } from './LedgerView.tsx'
import { RsiReviewPanel } from './ReviewPanel.tsx'
import { RsiSessionShapePicker } from './SessionShapePicker.tsx'
import { HeaderIndicator } from './HeaderIndicator.tsx'
import { ReviewTab } from './ReviewTab.tsx'
import { openRsiReview, RSI_REVIEW_ID, rsiReviewDefinition, type RsiRemote } from './review-tab.ts'

/** Services this plugin needs: slot registration, the right column, and the wire. */
export const inject = ['remote', 'slots', 'sidebarRightTabs', 'sidebarRight']

/**
 * Mount the indicator, the review panel, the ledger and the shape question.
 *
 * @param ctx - client root context.
 */
export async function apply(ctx: ClientContext): Promise<void> {
  // The gateway owns disposal through the calling plugin’s Cordis effect.
  await ctx.remote.$mount(rsiRemote)
  ctx.slots.register({ name: 'rsi.indicator', locale: 'rsi' }, RsiIndicator as never)
  ctx.slots.register({ name: 'rsi.panel', locale: 'rsi' }, RsiReviewPanel as never)
  ctx.slots.register({ name: 'rsi.ledger', locale: 'rsi' }, RsiLedgerView as never)
  ctx.slots.register({ name: 'rsi.session-shape', locale: 'rsi' }, RsiSessionShapePicker as never)

  // The right column: what the header's indicator opens. The type is registered
  // through an effect so a reload disposes it with the plugin rather than
  // leaving a second definition behind.
  ctx.effect(() => ctx.sidebarRightTabs.register(
    rsiReviewDefinition(() => 'RSI review'),
  ))

  // The body, keyed by the definition's id — the seat is keyed, so a tab only
  // renders while its own type is what the column is showing.
  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab',
    key: RSI_REVIEW_ID,
    locale: 'rsi',
    inject: (): { remote: RsiRemote } => ({ remote: makeRemote(ctx) }),
  }, ReviewTab as never))

  // The header seat: present, quiet, and the only thing that opens the column.
  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: 'rsi-indicator',
    locale: 'rsi',
    inject: (): { remote: RsiRemote; onOpen: () => void } => ({
      remote: makeRemote(ctx),
      onOpen: () => openRsiReview(ctx),
    }),
  }, HeaderIndicator as never))
}

/**
 * The host door, narrowed to what the two surfaces read.
 *
 * @param ctx - client context carrying the Typert remote namespace.
 * @returns the three reads the header and the tab share.
 */
async function unwrap<T>(result: Promise<RemoteResult<T>>): Promise<T> {
  const settled = await result
  if (!settled.ok) throw new Error(`rsi remote: ${String(settled.error)}`)
  return settled.value
}

function makeRemote(ctx: ClientContext): RsiRemote {
  return {
    state: () => unwrap(ctx.remote.rsi.state()),
    reports: () => unwrap(ctx.remote.rsi.reports()),
    ledger: () => unwrap(ctx.remote.rsi.ledger()),
  }
}

/**
 * The right-hand review tab: what wants a decision, and what was decided.
 *
 * This is the surface the design settled on — a right-column tab rather than a
 * dialog or a header popover — because a decision needs its evidence beside it
 * and the ledger is a history to browse, and both want width the header cannot
 * give. It opens on demand through `sidebarRight.openTab`, so an instance with
 * nothing pending costs nothing on screen.
 *
 * Registered the way `ui-schedule` registers its task tab: a definition that
 * says what the type is, then a body keyed by that definition's id.
 *
 * Nothing here decides whether a report is actionable — the host service already
 * applied the thresholds, and a second opinion in the window would eventually
 * disagree with it, leaving the operator believing they approved something that
 * never took effect.
 *
 * @module @astra-lab-group/astra-dsh-rsi/client/review-tab
 */

import type { Context } from '@deepseek-ai/cordis'
import type { SidebarRightTabDefinition } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { LedgerEntry, RsiUiState } from '../types.ts'

/** This implementation's identity in the tab system: the key its body registers under. */
export const RSI_REVIEW_ID = '@astra-lab-group/astra-dsh-rsi/review'

/** The tab kind this package owns. */
export const RSI_REVIEW_KIND = 'rsiReview'

declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightTabParamsMap {
    /**
     * The review surface carries no resource address: it shows one instance's
     * pending reports and ledger, not a row named by an id.
     */
    rsiReview: Record<string, never>
  }
}

/** What the host service exposes to this window, over the Typert wire. */
export interface RsiRemote {
  state(): Promise<RsiUiState>
  reports(): Promise<string[]>
  ledger(): Promise<LedgerEntry[]>
}

/**
 * The tab type's registry definition.
 *
 * @param title - label read fresh on every title call, so a locale switch moves it.
 * @returns the definition to register.
 */
export function rsiReviewDefinition(title: () => string): SidebarRightTabDefinition {
  return {
    id: RSI_REVIEW_ID,
    kind: RSI_REVIEW_KIND,
    priority: 'builtin',
    title,
  }
}

/**
 * Open the review tab.
 *
 * @param ctx - client context carrying the SidebarRight service.
 */
export function openRsiReview(ctx: Context): void {
  ctx.sidebarRight.openTab(RSI_REVIEW_KIND, { params: {} })
}

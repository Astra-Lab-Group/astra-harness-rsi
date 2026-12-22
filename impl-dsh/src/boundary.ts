/**
 * The types that cross the RSI wire, in a module both build faces compile.
 *
 * Host code and the browser half must agree on these shapes, and neither
 * should import the other's implementation to do it: `types.ts` carries no
 * imports of its own, so this re-export is the whole file.
 *
 * @module @astra-lab-group/astra-dsh-rsi/boundary
 */

export type { LedgerEntry, RsiUiState } from './types.ts'

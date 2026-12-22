/**
 * Inbound side: what an instance does with a message it receives.
 *
 * Two kinds arrive. A `rsi-request` from a peer asks this instance to decide; a
 * `rsi-improve` from the decider asks it to produce and verify a change. Both
 * are answered explicitly — silence is not a valid reply, because the sender
 * cannot distinguish "handled" from "lost".
 *
 * @module @astra-lab-group/astra-dsh-rsi/inbound
 */

import { decideRequest, renderDecision, type DecideOptions } from './decision.ts'
import { evaluateHandoff, parseImprovementHandoff, type HandoffResponse } from './improve.ts'
import { parseRequest } from './request.ts'

/** Request envelope detection. */
export function isRequestPayload(text: string): boolean {
  return text.includes('<rsi-request')
}

/** Improvement handoff detection. */
export function isHandoffPayload(text: string): boolean {
  return text.includes('<rsi-improve')
}

/** The answer to an inbound request. */
export interface RequestReply {
  readonly kind: 'request'
  readonly requestId: string
  readonly verdict: string
  readonly payload: string
}

/** The answer to an inbound handoff. */
export interface HandoffReply {
  readonly kind: 'handoff'
  readonly response: HandoffResponse
}

/**
 * Handle one inbound request: decide, and render the reply.
 *
 * @param text - the message part.
 * @param options - capacity and thresholds.
 * @returns the reply, or undefined when the part is not a request.
 */
export function handleInboundRequest(text: string, options: DecideOptions): RequestReply | undefined {
  const request = parseRequest(text)
  if (request === undefined) return undefined
  const outcome = decideRequest(request, options)
  return {
    kind: 'request',
    requestId: request.id,
    verdict: outcome.decision.verdict,
    payload: renderDecision(outcome.decision),
  }
}

/**
 * Handle one inbound improvement handoff.
 *
 * @param text - the message part.
 * @param options - what this instance can actually do.
 * @returns the response, or undefined when the part is not a handoff.
 */
export function handleInboundHandoff(
  text: string,
  options: { readonly hasDevelopmentCopy: boolean; readonly supportedSubjects: readonly string[] },
): HandoffReply | undefined {
  const handoff = parseImprovementHandoff(text)
  if (handoff === undefined) return undefined
  return { kind: 'handoff', response: evaluateHandoff(handoff, options) }
}

/**
 * Route one inbound part to the right handler.
 *
 * @param text - the message part.
 * @param options - both handler option sets.
 * @returns whichever reply applies, or undefined for unrelated traffic.
 */
export function handleInbound(
  text: string,
  options: {
    readonly decide: DecideOptions
    readonly improve: { readonly hasDevelopmentCopy: boolean; readonly supportedSubjects: readonly string[] }
  },
): RequestReply | HandoffReply | undefined {
  if (isRequestPayload(text)) return handleInboundRequest(text, options.decide)
  if (isHandoffPayload(text)) return handleInboundHandoff(text, options.improve)
  return undefined
}

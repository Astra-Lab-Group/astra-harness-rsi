/**
 * The inbound interceptor: answer an improvement hand-off instead of executing it.
 *
 * A2A treats every message as a prompt for the session. An improvement hand-off
 * is not one: it names a pattern and the rules for proving a change, and the
 * answer is a plan or a refusal — never a conversation. Answering it here keeps
 * it out of the turn queue, where it would compete with real work.
 *
 * @module @astra-lab-group/astra-dsh-rsi/interceptor
 */

import { handleInboundHandoff } from './inbound.ts'
import { evaluateHandoff } from './improve.ts'

/** The message shape the interceptor reads; a structural slice of A2A's. */
export interface InboundMessageLike {
  readonly parts: readonly unknown[]
}

/** What the A2A layer returns for an intercepted message. */
export interface InterceptedResponse {
  readonly message: {
    readonly messageId: string
    readonly role: string
    readonly parts: readonly { readonly text: string }[]
  }
}

/** What this instance can actually do, consulted per hand-off. */
export interface InterceptorOptions {
  /** Whether this instance can produce and verify a change. */
  readonly canImprove: boolean
  /** Skills this instance owns; a hand-off for anything else is refused. */
  readonly supportedSubjects: readonly string[]
  /** Identifier source, injected so tests are deterministic. */
  readonly newMessageId: () => string
}

/** The text of the first text part, or undefined. */
function firstText(parts: readonly unknown[]): string | undefined {
  for (const part of parts) {
    if (typeof part !== 'object' || part === null) continue
    const text = (part as { text?: unknown }).text
    if (typeof text === 'string') return text
  }
  return undefined
}

/**
 * Build the A2A interceptor.
 *
 * @param options - instance capability and identifiers.
 * @returns a function the executor calls before deriving a prompt.
 */
export function createInboundInterceptor(
  options: InterceptorOptions,
): (message: InboundMessageLike) => InterceptedResponse | undefined {
  return (message) => {
    const text = firstText(message.parts)
    if (text === undefined || !text.includes('<rsi-improve')) return undefined
    const reply = handleInboundHandoff(text, {
      hasDevelopmentCopy: options.canImprove,
      supportedSubjects: options.supportedSubjects,
    })
    const body = reply === undefined
      ? {
        accepted: false as const,
        requestId: '',
        reason: 'unsupported-subject' as const,
        detail: 'the hand-off could not be read; check the schema and required fields',
      }
      : reply.response
    return {
      message: {
        messageId: options.newMessageId(),
        role: 'agent',
        parts: [{ text: renderResponse(body) }],
      },
    }
  }
}

/** Render an acceptance plan or a refusal as text the caller can read. */
export function renderResponse(response: ReturnType<typeof evaluateHandoff>): string {
  if (response.accepted) {
    return `<rsi-accepted request-id="${response.requestId}"><plan>${response.plan}</plan></rsi-accepted>`
  }
  return `<rsi-refused request-id="${response.requestId}" reason="${response.reason}">`
    + `<detail>${response.detail}</detail></rsi-refused>`
}

/**
 * Sending a request upward.
 *
 * The instance observed, the policy said this pattern deserves attention, and
 * now the request has to reach whoever decides. Transport is A2A: a report is
 * negotiation between peers, not an assignment of work, which is why it does not
 * travel over ACP.
 *
 * Delivery is best-effort with an explicit result. A failed send does not lose
 * the observation — it stays in the segment — so the next evaluation retries it.
 *
 * @module @astra-lab-group/astra-dsh-rsi/uplink
 */

import { A2AClient } from '@astra-lab-group/astra-dsh-a2a/src/client.ts'

/** Where an instance sends its reports. */
export interface UplinkTarget {
  /** Peer name from the constellation registry, or an absolute URL. */
  readonly peer: string
  /** Bearer token the peer requires, when it requires one. */
  readonly token?: string
  /** Per-send timeout. */
  readonly timeoutMs?: number
}

/** Outcome of one attempt to deliver a request. */
export type UplinkResult =
  | { readonly delivered: true; readonly taskId: string; readonly state: string }
  | { readonly delivered: false; readonly error: string }

/** Minimal shape of an A2A message the client accepts. */
interface OutgoingMessage {
  readonly messageId: string
  readonly contextId: string
  readonly role: 'user'
  readonly parts: readonly { readonly kind: 'text'; readonly text: string }[]
}

/**
 * Build the A2A message carrying one serialised request.
 *
 * @param payload - the request XML from {@link shell}.
 * @param options - identities for the envelope.
 * @returns the message to send.
 */
export function buildRequestMessage(
  payload: string,
  options: { messageId: string; contextId: string },
): OutgoingMessage {
  return {
    messageId: options.messageId,
    contextId: options.contextId,
    role: 'user',
    parts: [{ kind: 'text', text: payload }],
  }
}

/**
 * Deliver one request to a peer.
 *
 * @param payload - serialised `rsi-request`.
 * @param target - where to send it.
 * @param identity - envelope identifiers (caller supplies stable values for retries).
 * @returns whether the peer accepted the message, with its task id or the error.
 */
export async function sendRequest(
  payload: string,
  target: UplinkTarget,
  identity: { messageId: string; contextId: string },
): Promise<UplinkResult> {
  try {
    const clientOptions = {
      ...(target.token === undefined ? {} : { bearerToken: target.token }),
      ...(target.timeoutMs === undefined ? {} : { timeoutMs: target.timeoutMs }),
    }
    const client = await A2AClient.connect(target.peer, clientOptions)
    const response = await client.sendMessage(buildRequestMessage(payload, identity) as never)
    const task = (response as { task?: { id?: string; status?: { state?: string } } }).task
    return {
      delivered: true,
      taskId: task?.id ?? '',
      state: task?.status?.state ?? 'submitted',
    }
  } catch (error) {
    return { delivered: false, error: error instanceof Error ? error.message : String(error) }
  }
}

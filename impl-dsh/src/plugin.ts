/**
 * The `rsi` row: the whole capability for one harness instance.
 *
 * Every instance gets the same set of operations — observe, decide, improve,
 * send, receive — and configuration decides which of them it actually exercises.
 * A serving instance runs with `canImprove: false` and observes; a primary
 * decides and hands work on; a development instance improves. Nothing is
 * compiled out by role, because the role is a deployment choice, not a build.
 *
 * The bundle enables observation. Profiles may freeze the service with `disabled`.
 *
 * @module @astra-lab-group/astra-dsh-rsi/plugin
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-app-boot'
import Schema from '@deepseek-ai/schemastery'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { FailureCategory, FailureStage, LedgerEntry, Observation, RsiUiState } from './types.ts'
/**
 * Remote boundary types, re-exported so the generator can name them from a
 * public subpath without a consumer importing host internals.
 */
export type { LedgerEntry, RsiUiState } from './types.ts'

import { appendObservation, readObservations } from './observation.ts'
import { evaluateAll, evaluateTrigger, signatureKey, type TriggerDecision, type TriggerPolicy } from './policy.ts'
import { appendLedgerEntry, hasEntryForRequest } from './ledger.ts'
import { readLedger } from './replay.ts'
import { buildRequest, renderRequest } from './request.ts'
import { decideRequest, type DecideOptions, type DecisionOutcome } from './decision.ts'
import { handleInbound, type HandoffReply, type RequestReply } from './inbound.ts'
import { sendRequest, type UplinkResult, type UplinkTarget } from './uplink.ts'
import { parseRequest } from './request.ts'

/** Stable Cordis plugin name. */
export const name = 'rsi'
export const inject = ['profileContext']

/** Plugin configuration; every field mirrors `spec/policy.md`. */
export interface RsiConfig {
  /** Instance name recorded on observations and requests. */
  readonly agent?: string
  /** Working directory holding `rsi/`. Defaults to the current profile directory. */
  readonly workdir?: string
  /** Absolute floor for a signature inside one window. */
  readonly minCount?: number
  /** Required growth over the preceding window. */
  readonly minGrowth?: number
  /** Suppression window after a filing, in hours. */
  readonly cooldownHours?: number
  /** Observation window, in hours. */
  readonly windowHours?: number
  /** Whether this instance may write ledger entries (serving instances: false). */
  readonly writeLedger?: boolean
  /** Whether this instance can produce and verify an improvement. */
  readonly canImprove?: boolean
  /** Peer (name or URL) that receives this instance's requests. */
  readonly uplinkPeer?: string
  /** Bearer token the uplink peer requires. */
  readonly uplinkToken?: string
  /** Skills this instance owns, for handoff triage. */
  readonly supportedSubjects?: string[]
  /** Freeze every operation without unloading the plugin. */
  readonly disabled?: boolean
}

/** Schemastery configuration for the row. */
export const Config: Schema<RsiConfig> = Schema.object({
  agent: Schema.string(),
  workdir: Schema.string(),
  minCount: Schema.natural(),
  minGrowth: Schema.number(),
  cooldownHours: Schema.natural(),
  windowHours: Schema.natural(),
  writeLedger: Schema.boolean().default(false),
  canImprove: Schema.boolean().default(false),
  uplinkPeer: Schema.string(),
  uplinkToken: Schema.string(),
  supportedSubjects: Schema.array(Schema.string()),
  disabled: Schema.boolean().default(false),
})

/** What the row publishes for other plugins and the A2A bridge. */
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** This instance's recursive-self-improvement service. */
    rsi: RsiService
  }
}

export interface RsiService {
  /** Record one failure. */
  record(signature: { stage: FailureStage; category: FailureCategory; subject: string },
    options?: { durationMs?: number; sessionRef?: string; note?: string }): void
  /** Evaluate every pattern. */
  evaluate(now?: Date): TriggerDecision[]
  /** Serialised requests for patterns that crossed the threshold. */
  pendingRequests(now?: Date): string[]
  /** Send the pending requests to the configured peer. */
  sendPending(now?: Date): Promise<UplinkResult[]>
  /** Handle one inbound message part (request or handoff). */
  receive(text: string): RequestReply | HandoffReply | undefined
  /** Decide one request directly, without going through the wire format. */
  decide(text: string, options?: { humanVerdict?: DecideOptions['humanVerdict'] }): DecisionOutcome | undefined
  /** Append a ledger entry (refused when `writeLedger` is false). */
  recordImprovement(entry: LedgerEntry): void
  /** Whether operations are currently frozen. */
  frozen(): boolean
  /** What the status surface shows: freeze state and the two counts. */
  uiState(): RsiUiState
  /** The append-only decision log, oldest first. */
  uiLedger(): LedgerEntry[]
}

/** Resolve the effective policy from configuration. */
function policyOf(config: RsiConfig): TriggerPolicy {
  return {
    minCount: config.minCount ?? 5,
    minGrowth: config.minGrowth ?? 3,
    cooldownHours: config.cooldownHours ?? 48,
    windowHours: config.windowHours ?? 168,
  }
}

/**
 * Mount the capability.
 *
 * @param ctx - harness context.
 * @param config - instance identity and thresholds.
 */
export function apply(ctx: Context, config: RsiConfig = {}): void {
  const agent = config.agent ?? ctx.profileContext.name
  const workdir = config.workdir ?? ctx.profileContext.dir
  const policy = policyOf(config)
  const filed = new Map<string, string>()
  const sending = new Set<string>()
  const pending = (now: Date) => service.evaluate(now)
    .filter((decision): decision is Extract<TriggerDecision, { kind: 'trigger' }> => decision.kind === 'trigger')
    .map(decision => buildRequest(agent, decision.statistics, { now }))
  const frozen = (): boolean => config.disabled === true
  const refuseWhenFrozen = (operation: string): void => {
    if (frozen()) throw new Error(`rsi: ${operation} refused — the capability is disabled`)
  }

  const service: RsiService = {
    frozen,

    record(signature, options = {}) {
      refuseWhenFrozen('record')
      const observation: Observation = {
        id: randomUUID(),
        at: new Date().toISOString(),
        signature,
        ...(options.durationMs === undefined ? {} : { durationMs: options.durationMs }),
        ...(options.sessionRef === undefined ? {} : { sessionRef: options.sessionRef }),
        ...(options.note === undefined ? {} : { note: options.note }),
      }
      appendObservation(workdir, agent, observation)
    },

    evaluate(now = new Date()) {
      return evaluateAll(readObservations(workdir), policy, filed, now)
    },

    pendingRequests(now = new Date()) {
      refuseWhenFrozen('pendingRequests')
      return pending(now).map(renderRequest)
    },

    async sendPending(now = new Date()) {
      refuseWhenFrozen('sendPending')
      if (config.uplinkPeer === undefined) {
        return [{ delivered: false, error: 'rsi: no uplinkPeer configured' }]
      }
      const target: UplinkTarget = {
        peer: config.uplinkPeer,
        ...(config.uplinkToken === undefined ? {} : { token: config.uplinkToken }),
      }
      const results: UplinkResult[] = []
      for (const request of pending(now)) {
        const key = signatureKey(request.pattern.signature)
        if (sending.has(key) || evaluateTrigger(request.pattern, policy, filed.get(key), now).kind === 'skip') continue
        sending.add(key)
        try {
          const result = await sendRequest(renderRequest(request), target, { messageId: request.id, contextId: agent })
          if (result.delivered) filed.set(key, request.at)
          results.push(result)
        } finally {
          sending.delete(key)
        }
      }
      return results
    },

    receive(text) {
      if (frozen()) return undefined
      return handleInbound(text, {
        decide: {
          canImprove: config.canImprove === true,
          minCount: policy.minCount,
          minGrowth: policy.minGrowth,
        },
        improve: {
          hasDevelopmentCopy: config.canImprove === true,
          supportedSubjects: config.supportedSubjects ?? [],
        },
      })
    },

    decide(text, options = {}) {
      refuseWhenFrozen('decide')
      const request = parseRequest(text)
      if (request === undefined) return undefined
      return decideRequest(request, {
        canImprove: config.canImprove === true,
        minCount: policy.minCount,
        minGrowth: policy.minGrowth,
        ...(options.humanVerdict === undefined ? {} : { humanVerdict: options.humanVerdict }),
      })
    },

    recordImprovement(entry) {
      refuseWhenFrozen('recordImprovement')
      if (config.writeLedger !== true) {
        throw new Error('rsi: this instance observes only and may not record improvements')
      }
      if (hasEntryForRequest(workdir, entry.trigger.requestId)) return
      appendLedgerEntry(workdir, entry)
    },

    uiState() {
      return {
        frozen: frozen(),
        pending: frozen() ? 0 : service.evaluate().filter(d => d.kind === 'trigger').length,
        observing: readObservations(workdir).length,
      }
    },

    uiLedger() {
      return readLedger(workdir)
    },
  }

  ctx.provide('rsi', service)
  ctx.plugin(RsiRemoteService)
}

/**
 * The window's door into {@link RsiService}.
 *
 * Cordis key and wire namespace differ on purpose: the service already owns the
 * `rsi` key, so the class registers as `rsiRemote` while binding the `rsi`
 * namespace — `ctx.remote.rsi.*` reaches the same object the host plugins use,
 * and neither registration shadows the other.
 */
export class RsiRemoteService extends TypertRemoteService {
  static inject = ['rsi']

  constructor(ctx: Context) {
    super(ctx, 'rsiRemote', { namespace: 'rsi' })
  }

  /** Freeze state and the two counts, in the shape the chip and page show. */
  @Remote('state')
  state(): RsiUiState {
    return this.ctx.rsi.uiState()
  }

  /** The pending reports as serialised requests, ready to render. */
  @Remote('reports')
  reports(): string[] {
    return this.ctx.rsi.frozen() ? [] : this.ctx.rsi.pendingRequests()
  }

  /** The decision log, oldest first. */
  @Remote('ledger')
  ledger(): LedgerEntry[] {
    return this.ctx.rsi.uiLedger()
  }
}

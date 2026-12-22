/**
 * The request an instance sends upward when a pattern crosses the threshold.
 *
 * Serialised as XML so it survives both the A2A envelope and a human reading
 * the A2A store. It carries advice (hypothesis, suggestion) but never a patch:
 * the improvement has to be produced by a party that can verify it.
 *
 * @module @astra-lab-group/astra-dsh-rsi/request
 */

import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import { XMLBuilder, XMLParser } from 'fast-xml-parser'
import type { FailureCategory, FailureStage, PatternStatistics, RsiRequest } from './types.ts'

const builder = new XMLBuilder({ ignoreAttributes: false, attributeNamePrefix: '@', format: true, suppressEmptyNode: true })
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', isArray: name => name === 'sessionRef' })

/**
 * Build a request from window statistics.
 *
 * @param agent - instance filing the request.
 * @param pattern - statistics that crossed the threshold.
 * @param options - hypothesis, suggestion and evidence references.
 * @returns the request, with a fresh idempotency key.
 */
export function buildRequest(
  agent: string,
  pattern: PatternStatistics,
  options: { hypothesis?: string; suggestion?: string; evidence?: readonly string[]; now?: Date } = {},
): RsiRequest {
  return {
    id: randomUUID(),
    agent,
    at: (options.now ?? new Date()).toISOString(),
    pattern,
    ...(options.hypothesis === undefined ? {} : { hypothesis: options.hypothesis }),
    ...(options.suggestion === undefined ? {} : { suggestion: options.suggestion }),
    evidence: options.evidence ?? [],
  }
}

/** Serialise a request as XML (the A2A `parts` payload). */
export function renderRequest(request: RsiRequest): string {
  const { pattern } = request
  return builder.build({
    'rsi-request': {
      '@schema': '1',
      '@id': request.id,
      '@agent': request.agent,
      '@at': request.at,
      pattern: {
        '@stage': pattern.signature.stage,
        '@category': pattern.signature.category,
        '@subject': pattern.signature.subject,
        '@count': pattern.count,
        '@firstAt': pattern.firstAt,
        '@lastAt': pattern.lastAt,
        '@baselineCount': pattern.baselineCount,
        '@samples': pattern.samples,
      },
      ...(request.hypothesis === undefined ? {} : { hypothesis: request.hypothesis }),
      ...(request.suggestion === undefined ? {} : { suggestion: request.suggestion }),
      ...(request.evidence.length === 0 ? {} : { evidence: { sessionRef: [...request.evidence] } }),
    },
  })
}

/**
 * Parse a request back from XML.
 *
 * @param text - serialised request.
 * @returns the request, or undefined when the document is not a request.
 */
export function parseRequest(text: string): RsiRequest | undefined {
  let parsed: unknown
  try {
    parsed = parser.parse(text)
  } catch {
    return undefined
  }
  const root = (parsed as { 'rsi-request'?: Record<string, unknown> })['rsi-request']
  if (root === undefined) return undefined
  const pattern = root.pattern as Record<string, unknown> | undefined
  if (pattern === undefined) return undefined
  const id = root['@id']
  const agent = root['@agent']
  const at = root['@at']
  const stage = pattern['@stage']
  const category = pattern['@category']
  const subject = pattern['@subject']
  if (typeof id !== 'string' || typeof agent !== 'string' || typeof at !== 'string') return undefined
  if (typeof stage !== 'string' || typeof category !== 'string' || typeof subject !== 'string') return undefined
  const asNumber = (value: unknown): number => (typeof value === 'number' ? value : Number(value ?? 0))
  const asText = (value: unknown): string => (typeof value === 'string' ? value : '')
  const evidenceRoot = root.evidence as { sessionRef?: unknown } | undefined
  const refs = evidenceRoot?.sessionRef
  return {
    id,
    agent,
    at,
    pattern: {
      signature: { stage: stage as FailureStage, category: category as FailureCategory, subject },
      count: asNumber(pattern['@count'] ?? pattern.count),
      firstAt: asText(pattern['@firstAt'] ?? pattern.firstAt),
      lastAt: asText(pattern['@lastAt'] ?? pattern.lastAt),
      baselineCount: asNumber(pattern['@baselineCount'] ?? pattern.baselineCount),
      samples: asNumber(pattern['@samples'] ?? pattern.samples),
    },
    ...(typeof root.hypothesis === 'string' ? { hypothesis: root.hypothesis } : {}),
    ...(typeof root.suggestion === 'string' ? { suggestion: root.suggestion } : {}),
    evidence: Array.isArray(refs) ? refs.filter((ref): ref is string => typeof ref === 'string') : [],
  }
}

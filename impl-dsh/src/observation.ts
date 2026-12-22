/**
 * Observation segments: append-only XML files under the instance's workdir.
 *
 * Each instance has its own deployment directory, so there is no concurrent
 * writer to defend against — a segment is written by exactly one process. The
 * format is XML because this is a runtime boundary buffer, not persistence: it
 * carries observations between two stages of one running process, and reading a
 * whole `.scm` document to append one record would cost more than the buffer is
 * worth. JSON is kept out because S-expressions are the project's format and
 * XML is their closest portable shape — a tree of named nodes, so nothing is
 * invented in the crossing. The buffer is never the SSOT and is never edited by
 * hand; the ledger beside it is.
 *
 * @module @astra-lab-group/astra-dsh-rsi/observation
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { XMLParser, XMLBuilder } from 'fast-xml-parser'
import type { FailureCategory, FailureStage, Observation } from './types.ts'

/** Segment capacity before a new file starts. */
export const SEGMENT_LIMIT = 500

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  isArray: name => name === 'obs',
})

const builder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  format: true,
  suppressEmptyNode: true,
})

/** Directory holding one instance's observation segments. */
export function observationDir(workdir: string): string {
  return join(workdir, 'rsi', 'observations')
}

/** Segment filename for an instant: UTC hour, with a sequence suffix on collision. */
function segmentName(at: Date, sequence: number): string {
  const hour = at.toISOString().slice(0, 13) // YYYY-MM-DDTHH
  return sequence === 0 ? `${hour}.xml` : `${hour}-${String(sequence)}.xml`
}

/** Serialise one segment document. */
function renderSegment(agent: string, observations: readonly Observation[]): string {
  const document = {
    '?xml': { '@version': '1.0', '@encoding': 'UTF-8' },
    observations: {
      '@agent': agent,
      '@schema': '1',
      obs: observations.map(entry => ({
        '@id': entry.id,
        '@at': entry.at,
        stage: entry.signature.stage,
        category: entry.signature.category,
        subject: entry.signature.subject,
        ...(entry.durationMs === undefined ? {} : { durationMs: entry.durationMs }),
        ...(entry.sessionRef === undefined ? {} : { sessionRef: entry.sessionRef }),
        ...(entry.note === undefined ? {} : { note: entry.note }),
      })),
    },
  }
  return builder.build(document)
}

/** Observations already stored in a segment, or an empty list when unreadable. */
function readSegment(path: string): Observation[] {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return []
  }
  try {
    const parsed = parser.parse(text) as {
      observations?: { obs?: Array<Record<string, unknown>> }
    }
    const rows = parsed.observations?.obs ?? []
    return rows.flatMap((row): Observation[] => {
      const id = row['@id']
      const at = row['@at']
      const stage = row.stage
      const category = row.category
      const subject = row.subject
      if (typeof id !== 'string' || typeof at !== 'string') return []
      if (typeof stage !== 'string' || typeof category !== 'string' || typeof subject !== 'string') return []
      return [{
        id,
        at,
        signature: {
          stage: stage as FailureStage,
          category: category as FailureCategory,
          subject,
        },
        ...(typeof row.durationMs === 'number' ? { durationMs: row.durationMs } : {}),
        ...(typeof row.sessionRef === 'string' ? { sessionRef: row.sessionRef } : {}),
        ...(typeof row.note === 'string' ? { note: row.note } : {}),
      }]
    })
  } catch {
    return []
  }
}

/** Every segment file for one instance, oldest name first. */
export function listSegments(workdir: string): string[] {
  try {
    return readdirSync(observationDir(workdir))
      .filter(name => name.endsWith('.xml'))
      .sort()
      .map(name => join(observationDir(workdir), name))
  } catch {
    return []
  }
}

/**
 * Append one observation.
 *
 * Writes into the newest segment while it has room, otherwise starts a new one.
 * The write goes to a temporary file first so a crash mid-write cannot leave a
 * half-document behind.
 *
 * @param workdir - instance working directory.
 * @param agent - instance name, recorded on the document.
 * @param observation - the record to append.
 * @returns the segment path that received the record.
 */
export function appendObservation(workdir: string, agent: string, observation: Observation): string {
  const dir = observationDir(workdir)
  mkdirSync(dir, { recursive: true })
  const at = new Date(observation.at)
  const existing = listSegments(workdir)
  const last = existing.at(-1)
  const current = last === undefined ? [] : readSegment(last)
  const fits = last !== undefined && current.length < SEGMENT_LIMIT
    && last.includes(at.toISOString().slice(0, 13))

  const target = fits ? last : join(dir, segmentName(at, existing.length))
  const observations = fits ? [...current, observation] : [observation]
  const temporary = `${target}.tmp`
  writeFileSync(temporary, renderSegment(agent, observations))
  writeFileSync(target, readFileSync(temporary))
  return target
}

/** Read every observation across all segments. */
export function readObservations(workdir: string): Observation[] {
  return listSegments(workdir).flatMap(readSegment)
}

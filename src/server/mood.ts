import { API_STATE_CODE, DEMO_CONFIG } from '~/lib/config'
import { computeDrift } from '~/lib/drift'
import { POPULATION_PRIOR, getParticipant } from '~/lib/seed-data'
import type { Observation } from '~/lib/types'

export type MoodPayload = {
  participant: string
  week: number
  sleep: number
  stress: number
  drift: number
  state: 0 | 1 | 2
  exam_week: 0 | 1
  synthetic: 1
}

const r2 = (v: number) => Math.round(v * 100) / 100

/** Flat JSON for one synthetic participant at one week. Returns null for unknown inputs. */
export function buildMoodPayload(participantId: string, week: number): MoodPayload | null {
  const p = getParticipant(participantId)
  if (!p) return null
  if (!Number.isInteger(week) || week < 1 || week > p.weeks.length) return null
  const upto = p.weeks.filter((w) => w.weekIndex <= week)
  const obs: Observation[] = upto.map((w) => ({
    week: w.weekIndex,
    sleep: w.sleep,
    load: w.load,
    examWeek: w.examWeek,
  }))
  const series = computeDrift(obs, DEMO_CONFIG, POPULATION_PRIOR)
  const cur = series.find((s) => s.week === week) ?? series[series.length - 1]
  const row = upto.find((w) => w.weekIndex === week)
  if (!cur || !row) return null
  return {
    participant: p.externalId,
    week,
    sleep: r2(row.sleep),
    stress: r2(row.load),
    drift: r2(cur.drift),
    state: API_STATE_CODE[cur.state],
    exam_week: row.examWeek ? 1 : 0,
    synthetic: 1,
  }
}

export const MOOD_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
} as const

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: MOOD_HEADERS })
}

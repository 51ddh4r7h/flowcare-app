/**
 * Bringing your own history (optional).
 *
 * FlowCare never asks for medical, diagnostic or counselling history.
 *  - form  → structured prior (usual sleep timing + past hard terms)
 *  - text  → kept verbatim, shown only back to the student, never parsed or sent anywhere
 *  - csv   → student maps a date column and one or two numeric columns; prior = mean / SD
 *
 * The prior only sets a starting point: the detector shrinks it toward the student's own weeks
 * as they check in (w = n / (n + 3)).
 */
import { parseCsv } from './csv'
import { hoursBetween, sleepScoreFromHours } from './survey'
import { round4 } from './signals'
import type { HistoryCsvContent, HistoryForm, HistoryTextContent, Prior } from './types'

export type HistoryPrior = Prior & { checkinMean?: number; checkinSd?: number }
export type HistoryCsvMapping = HistoryCsvContent['mapping']
export type { HistoryCsvContent, HistoryForm, HistoryTextContent }

export function priorFromForm(form: HistoryForm): HistoryPrior | null {
  const hours = hoursBetween(form.sleepTime, form.wakeTime)
  if (hours === null) return null
  const terms = form.hardTerms
    .split(/[,\n;]/)
    .map((s) => s.trim())
    .filter(Boolean)
  const loadMean = Math.min(0.66, 0.42 + 0.06 * Math.min(3, terms.length))
  return {
    sleepMean: sleepScoreFromHours(hours),
    sleepSd: 0.14,
    loadMean: round4(loadMean),
    loadSd: 0.16,
  }
}

export function parseLogCsv(text: string): { headers: string[]; rows: string[][] } | null {
  const table = parseCsv(text)
  if (table.length < 2) return null
  const headers = table[0].map((h) => h.trim()).filter((h) => h.length > 0)
  if (headers.length < 2) return null
  const rows = table
    .slice(1)
    .map((r) => headers.map((_, i) => (r[i] ?? '').trim()))
    .filter((r) => r.some((c) => c !== ''))
  if (rows.length === 0) return null
  return { headers, rows: rows.slice(0, 5000) }
}

function parseDateLike(value: string): number | null {
  if (!value) return null
  const t = Date.parse(value)
  return Number.isFinite(t) ? t : null
}

function parseNumberLike(value: string): number | null {
  if (!value) return null
  const n = Number(value.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function meanSd(values: number[]) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length)
  return { mean, sd }
}

/**
 * Compute a prior from the mapped columns.
 *  - sleep column: values within 0..1 are used as-is (1 = best sleep); values 2..14 are treated as
 *    hours and mapped with the same 4.5 h → 0, 10 h → 1 rule; anything else is min-max normalised.
 *  - load column: min-max normalised; inverted when "higher is better".
 *  - needs at least 3 rows with a valid date and a number in the mapped column(s).
 */
export function priorFromCsvLog(
  headers: string[],
  rows: string[][],
  mapping: HistoryCsvMapping,
): HistoryPrior | null {
  const di = headers.indexOf(mapping.dateColumn)
  const si = mapping.sleepColumn ? headers.indexOf(mapping.sleepColumn) : -1
  const li = mapping.loadColumn ? headers.indexOf(mapping.loadColumn) : -1
  if (di < 0 || (si < 0 && li < 0)) return null

  const rawSleep: Array<{ row: number; v: number }> = []
  const rawLoad: Array<{ row: number; v: number }> = []
  const validRows = new Set<number>()

  rows.forEach((r, i) => {
    if (parseDateLike(r[di] ?? '') === null) return
    validRows.add(i)
    if (si >= 0) {
      const v = parseNumberLike(r[si] ?? '')
      if (v !== null) rawSleep.push({ row: i, v })
    }
    if (li >= 0) {
      const v = parseNumberLike(r[li] ?? '')
      if (v !== null) rawLoad.push({ row: i, v })
    }
  })

  if (validRows.size < 3 || (rawSleep.length === 0 && rawLoad.length === 0)) return null

  const minMax = (items: Array<{ v: number }>) => {
    const vals = items.map((x) => x.v)
    return { min: Math.min(...vals), max: Math.max(...vals) }
  }

  // sleep → 0..1, 1 is best
  let sleepValues: number[] = []
  if (rawSleep.length >= 3) {
    const { min, max } = minMax(rawSleep)
    if (min >= 0 && max <= 1) {
      sleepValues = rawSleep.map((x) => x.v)
    } else if (min >= 2 && max <= 14) {
      sleepValues = rawSleep.map((x) => sleepScoreFromHours(x.v))
    } else if (max > min) {
      sleepValues = rawSleep.map((x) => (x.v - min) / (max - min))
    }
  }

  // load → 0..1, 1 is heaviest
  let loadValues: number[] = []
  if (rawLoad.length >= 3) {
    const { min, max } = minMax(rawLoad)
    const norm = (v: number) => {
      if (min >= 0 && max <= 1) return v
      return max > min ? (v - min) / (max - min) : 0.5
    }
    loadValues = rawLoad.map((x) => {
      const n = norm(x.v)
      return mapping.loadHigherIsHeavier ? n : 1 - n
    })
  }

  const sleep = sleepValues.length ? meanSd(sleepValues) : null
  const load = loadValues.length ? meanSd(loadValues) : null
  if (!sleep && !load) return null

  return {
    sleepMean: round4(sleep ? sleep.mean : 0.6),
    sleepSd: round4(Math.max(0.08, sleep ? sleep.sd : 0.15)),
    loadMean: round4(load ? load.mean : 0.4),
    loadSd: round4(Math.max(0.08, load ? load.sd : 0.15)),
  }
}

/** Pick sensible default columns from headers for the picker. */
export function guessCsvColumns(headers: string[]): { dateColumn: string; sleepColumn: string | null; loadColumn: string | null } {
  const find = (re: RegExp) => headers.find((h) => re.test(h)) ?? null
  const dateColumn = find(/date|day|when|time/i) ?? headers[0]
  const sleepColumn = find(/sleep|hours|rest/i)
  const loadColumn = find(/mood|load|stress|heavy|energy|feeling/i)
  return {
    dateColumn,
    sleepColumn: sleepColumn === dateColumn ? null : sleepColumn,
    loadColumn: loadColumn === dateColumn || loadColumn === sleepColumn ? null : loadColumn,
  }
}

/** Text shown in the list for an imported item. */
export function importPreview(kind: 'form' | 'text' | 'csv', content: unknown): string {
  if (kind === 'text') {
    const t = (content as HistoryTextContent | null)?.text ?? ''
    return t.length > 140 ? `${t.slice(0, 140).trimEnd()}…` : t
  }
  if (kind === 'form') {
    const f = content as HistoryForm
    const h = hoursBetween(f.sleepTime, f.wakeTime)
    const parts = [`Sleep ${f.sleepTime}–${f.wakeTime}${h ? ` (${round4(h)} hrs)` : ''}`]
    if (f.hardTerms?.trim()) parts.push(`Hard terms: ${f.hardTerms.trim()}`)
    if (f.helps?.trim()) parts.push(`Helped: ${f.helps.trim()}`)
    return parts.join('. ')
  }
  const c = content as HistoryCsvContent
  return `${c.rows.length} rows. Date: ${c.mapping.dateColumn}${c.mapping.sleepColumn ? `; sleep: ${c.mapping.sleepColumn}` : ''}${c.mapping.loadColumn ? `; load: ${c.mapping.loadColumn}` : ''}.`
}

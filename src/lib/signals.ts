/**
 * Derived signals for one survey row (Dryad synthetic dataset and synthetic fallback rows alike).
 * Formulas are documented in docs/dataset-notes.md.
 */
export const LOAD_RAW_MAX = 2.5

function num(v: unknown): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v).trim()
  if (s === '' || s === 'N/A' || s === 'NA' || s === 'null') return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export { num as toNumber }

export function round4(v: number): number {
  return Math.round(v * 10000) / 10000
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}

/**
 * sleep in 0..1, 1 is best.
 *   0.6 * qualityScore + 0.4 * hoursScore, minus 0.08 when sleepamount says "too little".
 *   qualityScore = 1 - (quality - 1) / 3        (1 very good .. 4 very bad)
 *   hoursScore   = clamp((sleephours - 4.5) / 5.5, 0, 1)   (4.5 h -> 0, 10 h -> 1)
 *   if one component is missing the other carries the full weight; if both are missing -> null.
 */
export function deriveSleep(row: {
  quality?: unknown
  amount?: unknown
  hours?: unknown
}): number | null {
  const q = num(row.quality)
  const h = num(row.hours)
  const a = num(row.amount)
  const parts: Array<{ v: number; w: number }> = []
  if (q !== null) parts.push({ v: 1 - (Math.min(4, Math.max(1, q)) - 1) / 3, w: 0.6 })
  if (h !== null) parts.push({ v: clamp01((h - 4.5) / 5.5), w: 0.4 })
  if (parts.length === 0) return null
  const wSum = parts.reduce((s, p) => s + p.w, 0)
  let sleep = parts.reduce((s, p) => s + p.v * p.w, 0) / wSum
  if (a === 1) sleep -= 0.08
  return round4(clamp01(sleep))
}

/**
 * Raw load from the F1_Stress_* flags:
 *   rawLoad = 1 * stressacademic + 1 * stresspaper + 0.5 * stressevent   (null flags count as 0)
 *   load = rawLoad / 2.5, so 0..1 across the dataset (the largest possible raw value is 2.5).
 * Returns null when all three flags are missing.
 */
export function deriveLoad(row: { academic?: unknown; paper?: unknown; event?: unknown }): number | null {
  const ac = num(row.academic)
  const pa = num(row.paper)
  const ev = num(row.event)
  if (ac === null && pa === null && ev === null) return null
  const raw = (ac ?? 0) + (pa ?? 0) + 0.5 * (ev ?? 0)
  return round4(clamp01(raw / LOAD_RAW_MAX))
}

/** Exam week flag: the academic-test flag is 1. */
export function deriveExam(row: { academic?: unknown }): boolean {
  return num(row.academic) === 1
}

export function clamp01Export(v: number): number {
  return clamp01(v)
}

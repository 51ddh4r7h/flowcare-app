import { describe, expect, it } from 'vitest'
import { DEMO_CONFIG } from './config'
import { computeDrift } from './drift'
import { generateSyntheticParticipants } from './synth'
import type { Observation, Prior } from './types'

/** Population prior as measured from the Dryad synthetic file (see docs/dataset-notes.md). */
const PRIOR: Prior = { sleepMean: 0.4906, sleepSd: 0.2006, loadMean: 0.3488, loadSd: 0.3786 }

function steadySeries(weeks = 10): Observation[] {
  const sleep = [0.74, 0.72, 0.75, 0.73, 0.74, 0.71, 0.75, 0.72, 0.74, 0.73]
  const load = [0.2, 0.4, 0.2, 0.2, 0.4, 0.2, 0.2, 0.4, 0.2, 0.2]
  return Array.from({ length: weeks }, (_, i) => ({
    week: i + 1,
    sleep: sleep[i % sleep.length],
    load: load[i % load.length],
    examWeek: false,
  }))
}

const states = (series: Observation[], prior: Prior | null = PRIOR, settings = {}) =>
  computeDrift(series, settings, prior).map((w) => w.state)

describe('computeDrift', () => {
  it('keeps a steady series steady', () => {
    const result = computeDrift(steadySeries(), {}, PRIOR)
    expect(result).toHaveLength(10)
    for (const w of result) {
      expect(w.state).toBe('steady')
      expect(w.drift).toBeLessThan(DEMO_CONFIG.driftLow)
      expect(w.drift).toBeGreaterThanOrEqual(0)
      expect(w.drift).toBeLessThanOrEqual(1)
    }
  })

  it('does not trigger on a single bad week', () => {
    const series = steadySeries()
    series[4] = { ...series[4], sleep: 0.30, load: 0.8 }
    const result = computeDrift(series, {}, PRIOR)
    expect(result[4].state).toBe('drifting')
    expect(result[4].sustained).toBe(false)
    expect(result.some((w) => w.state === 'sustained')).toBe(false)
    // and it settles straight back
    expect(result[5].state).toBe('steady')
  })

  it('does not trigger on an exam spike', () => {
    const p05 = generateSyntheticParticipants().find((p) => p.externalId === 'p05')!
    const series: Observation[] = p05.weeks.map((w) => ({
      week: w.weekIndex,
      sleep: w.sleep,
      load: w.load,
      examWeek: w.examWeek,
    }))
    const result = computeDrift(series, {}, PRIOR)
    // Weeks 6 and 7 are exam weeks with high drift...
    expect(result[5].examWeek).toBe(true)
    expect(result[6].examWeek).toBe(true)
    expect(result[5].drift).toBeGreaterThanOrEqual(DEMO_CONFIG.driftLow)
    expect(result[6].drift).toBeGreaterThanOrEqual(DEMO_CONFIG.driftLow)
    expect(result[5].state).toBe('drifting')
    expect(result[6].state).toBe('drifting')
    // ...but the exam guard pauses the run, and week 8 is back to usual.
    expect(result[5].run).toBe(0)
    expect(result[6].run).toBe(0)
    expect(result.some((w) => w.state === 'sustained')).toBe(false)
  })

  it('triggers on a two-week decline', () => {
    const series = steadySeries()
    series[4] = { ...series[4], sleep: 0.44, load: 0.7 }
    series[5] = { ...series[5], sleep: 0.40, load: 0.8 }
    const result = computeDrift(series, {}, PRIOR)
    expect(result[4].state).toBe('drifting')
    expect(result[4].run).toBe(1)
    expect(result[5].state).toBe('sustained')
    expect(result[5].reason.length).toBeGreaterThan(10)
  })

  it('triggers a decline through exam weeks only after the extra non-exam week', () => {
    // Variant A: non-exam drift, exam drift, non-exam drift -> sustained on the third week.
    const a = steadySeries()
    a[4] = { ...a[4], sleep: 0.44, load: 0.7 }
    a[5] = { ...a[5], sleep: 0.40, load: 0.8, examWeek: true }
    a[6] = { ...a[6], sleep: 0.38, load: 0.8 }
    const ra = computeDrift(a, {}, PRIOR)
    expect(ra[4].state).toBe('drifting')
    expect(ra[5].state).toBe('drifting') // exam week: drift is high, run paused at 1
    expect(ra[5].run).toBe(1)
    expect(ra[6].state).toBe('sustained') // the extra non-exam week completes the run
    expect(ra[6].run).toBe(2)

    // Variant B: two exam weeks of drift, then one non-exam drift week -> still only drifting.
    const b = steadySeries()
    b[4] = { ...b[4], sleep: 0.42, load: 0.8, examWeek: true }
    b[5] = { ...b[5], sleep: 0.40, load: 0.8, examWeek: true }
    b[6] = { ...b[6], sleep: 0.40, load: 0.8 }
    const rb = computeDrift(b, {}, PRIOR)
    expect(rb[5].state).toBe('drifting')
    expect(rb[6].state).toBe('drifting')
    expect(rb[6].run).toBe(1)
    expect(rb[6].sustained).toBe(false)

    // Variant C: with the exam guard off, the exam week counts like any other.
    const rc = computeDrift(a, { examGuard: false }, PRIOR)
    expect(rc[5].state).toBe('sustained')
  })

  it('blending with a prior reduces early false alarms', () => {
    // A new student with one poor night in week 2, then back to their usual.
    const series: Observation[] = [
      { week: 1, sleep: 0.70, load: 0.3 },
      { week: 2, sleep: 0.50, load: 0.3 },
      { week: 3, sleep: 0.72, load: 0.3 },
      { week: 4, sleep: 0.71, load: 0.3 },
    ]
    const withoutPrior = computeDrift(series, {}, null)
    const withPrior = computeDrift(series, {}, PRIOR)
    // With only the student's own data, the early wobble crosses the demo cutoff...
    expect(withoutPrior[1].drift).toBeGreaterThanOrEqual(DEMO_CONFIG.driftLow)
    // ...with the population prior shrinking the baseline, it does not.
    expect(withPrior[1].drift).toBeLessThan(DEMO_CONFIG.driftLow)
    expect(withPrior[1].drift).toBeLessThan(withoutPrior[1].drift)
    expect(withPrior[1].state).toBe('steady')
    // The prior's weight fades as own weeks accumulate.
    expect(withPrior[0].baseline.weight).toBeLessThan(withPrior[3].baseline.weight)
    expect(withPrior[3].baseline.weight).toBeCloseTo(4 / 7, 5)
  })

  it('keeps only the harmful direction', () => {
    // Better sleep and lighter load than usual must not produce drift.
    const series: Observation[] = [
      { week: 1, sleep: 0.60, load: 0.4 },
      { week: 2, sleep: 0.62, load: 0.4 },
      { week: 3, sleep: 0.61, load: 0.4 },
      { week: 4, sleep: 0.95, load: 0.0 },
    ]
    const result = computeDrift(series, {}, PRIOR)
    expect(result[3].sleepZ).toBe(0)
    expect(result[3].loadZ).toBe(0)
    expect(result[3].drift).toBe(0)
    expect(result[3].state).toBe('steady')
  })

  it('includes check-in heaviness as an optional signal', () => {
    const series: Observation[] = [
      { week: 1, sleep: 0.72, load: 0.2, checkinHeaviness: 0.2 },
      { week: 2, sleep: 0.72, load: 0.2, checkinHeaviness: 0.2 },
      { week: 3, sleep: 0.72, load: 0.2, checkinHeaviness: 0.25 },
      { week: 4, sleep: 0.72, load: 0.2, checkinHeaviness: 0.85 },
      { week: 5, sleep: 0.72, load: 0.2, checkinHeaviness: 0.9 },
    ]
    const result = computeDrift(series, {}, PRIOR)
    expect(result[3].checkinZ).toBeGreaterThan(1)
    expect(result[3].dominant).toBe('checkin')
    expect(result[3].state).toBe('drifting')
    expect(result[4].state).toBe('sustained')
  })

  it('respects a changed threshold and week count (Lab sliders)', () => {
    const series = steadySeries()
    series[4] = { ...series[4], sleep: 0.44, load: 0.7 }
    series[5] = { ...series[5], sleep: 0.40, load: 0.8 }
    expect(states(series, PRIOR, { sustainedWeeks: 3 })[5]).toBe('drifting')
    expect(states(series, PRIOR, { driftLow: 0.15 })[5]).toBe('sustained')
    expect(states(series, PRIOR, { driftLow: 0.9 })[5]).toBe('steady')
  })

  it('handles missing signals without inventing drift', () => {
    const result = computeDrift([{ week: 1 }, { week: 2, sleep: 0.7 }, { week: 3, sleep: 0.7, load: 0.3 }], {}, PRIOR)
    expect(result[0].drift).toBe(0)
    expect(result[0].state).toBe('steady')
    expect(result[2].available).toEqual({ sleep: true, load: true, checkin: false })
  })
})

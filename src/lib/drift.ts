/**
 * FlowCare drift detector. Pure functions only: no database, no clock, no network.
 *
 * DEMO VALUES: every threshold comes from config.ts and is a placeholder for the demo,
 * not a clinical limit. FlowCare does not diagnose anything.
 *
 * Formula summary (also documented in docs/dataset-notes.md):
 *  1. Own baseline for a signal = mean and SD of that signal over the first `baselineWeeks`
 *     weeks of the series. SD has a floor (sdFloor*) so a flat start cannot make tiny
 *     wobbles look large.
 *  2. If a prior exists (baseline survey, imported history or dataset prior), shrink:
 *        weight w = n / (n + priorStrength),  n = own weeks seen so far
 *        mean = w * ownMean + (1 - w) * priorMean
 *        sd   = max(floor, w * ownSd + (1 - w) * priorSd)
 *     Early on the prior carries most of the weight; own weeks take over as n grows.
 *  3. Harmful z per signal (only the harmful direction counts, clipped at 0 and 6):
 *        sleep : (mean - value) / sd      (less sleep than usual is harmful)
 *        load  : (value - mean) / sd      (heavier load is harmful)
 *        checkin: (value - mean) / sd     (heavier check-in is harmful)
 *  4. drift = 1 - exp(-mean(available harmful z) / driftScale)   -> 0..1 smooth cap
 *  5. state:
 *        drift < driftLow                      -> steady
 *        drift >= driftLow                     -> drifting
 *        drift >= driftLow for `sustainedWeeks` counted weeks -> sustained
 *     Exam guard: a drifting week flagged exam_week pauses the counted run; it does not add
 *     to it and it does not reset it. A run needs `sustainedWeeks` non-exam drifting weeks.
 */
import { DEMO_CONFIG, FALLBACK_PRIOR, type DriftConfig } from './config'
import { SIGNAL_PHRASE, durationPhrase } from './strings'
import type { DriftState, Observation, Prior, SignalName } from './types'

export type WeekDrift = {
  week: number
  /** Harmful z-scores, 0 when the signal is missing or in the helpful direction. */
  sleepZ: number
  loadZ: number
  checkinZ: number
  drift: number
  state: DriftState
  reason: string
  examWeek: boolean
  meanZ: number
  /** Counted drifting weeks in the current run (exam weeks paused, not counted). */
  run: number
  /** Consecutive calendar weeks with drift >= driftLow, exam weeks included. */
  driftingWeeks: number
  sustained: boolean
  dominant: SignalName | null
  available: { sleep: boolean; load: boolean; checkin: boolean }
  baseline: {
    sleepMean: number
    sleepSd: number
    loadMean: number
    loadSd: number
    checkinMean: number
    checkinSd: number
    weight: number
  }
}

type SignalBase = { mean: number; sd: number; available: boolean }

const Z_CAP = 6

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v))
}

function meanSd(values: number[]): { mean: number; sd: number; n: number } {
  if (values.length === 0) return { mean: 0, sd: 0, n: 0 }
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length
  return { mean, sd: Math.sqrt(variance), n: values.length }
}

function signalBaseline(opts: {
  ownWindow: (number | null | undefined)[]
  ownSdFloor: number
  priorMean: number
  priorSd: number
  hasPrior: boolean
  n: number
  priorStrength: number
}): SignalBase {
  const ownValues = opts.ownWindow.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  const own = meanSd(ownValues)
  const hasOwn = own.n > 0
  const floor = opts.ownSdFloor

  if (!hasOwn && !opts.hasPrior) return { mean: 0, sd: floor, available: false }
  if (!hasOwn && opts.hasPrior) return { mean: opts.priorMean, sd: Math.max(floor, opts.priorSd), available: true }
  if (!opts.hasPrior) return { mean: own.mean, sd: Math.max(floor, own.sd), available: true }

  const w = opts.n / (opts.n + opts.priorStrength)
  const mean = w * own.mean + (1 - w) * opts.priorMean
  const sd = Math.max(floor, w * Math.max(floor, own.sd) + (1 - w) * opts.priorSd)
  return { mean, sd, available: true }
}

function reasonFor(opts: {
  state: DriftState
  examWeek: boolean
  drifting: boolean
  dominant: SignalName | null
  driftingWeeks: number
  available: { sleep: boolean; load: boolean; checkin: boolean }
}): string {
  const { state, examWeek, drifting, dominant, driftingWeeks, available } = opts

  if (state === 'sustained') {
    if (examWeek) {
      return 'Exams are on, and sleep and load are still off your usual. This has gone on for a couple of weeks.'
    }
    if (dominant) return `${SIGNAL_PHRASE[dominant]} ${durationPhrase(Math.max(2, driftingWeeks))}.`
    return 'Sleep and load have been off your usual for a couple of weeks.'
  }

  if (drifting) {
    if (examWeek) {
      return 'Exams can push sleep and load off course. This week doesn’t count toward a pattern.'
    }
    if (dominant) return `${SIGNAL_PHRASE[dominant]} ${durationPhrase(driftingWeeks)}.`
    return 'This week is off your usual.'
  }

  // steady
  const names: string[] = []
  if (available.sleep) names.push('Sleep')
  if (available.load) names.push('load')
  if (names.length === 0 && available.checkin) return 'Your check-in is close to your usual this week.'
  if (names.length === 0) return 'There isn’t enough data yet to compare with your usual.'
  if (examWeek) return `It’s an exam week, and ${names.join(' and ').toLowerCase()} ${names.length > 1 ? 'are' : 'is'} still close to your usual.`
  return `${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} close to your usual this week.`
}

/**
 * Run the detector over a week-ordered list of observations.
 * Observations are sorted by week; the first `baselineWeeks` in the sorted list seed the own baseline.
 */
export function computeDrift(
  observations: Observation[],
  settings: Partial<DriftConfig> = {},
  priorInput?: Prior | null,
): WeekDrift[] {
  const cfg: DriftConfig = { ...DEMO_CONFIG, ...settings }
  const obs = [...observations].sort((a, b) => a.week - b.week)

  let prior: Prior | null = null
  if (priorInput) {
    const ok = [priorInput.sleepMean, priorInput.sleepSd, priorInput.loadMean, priorInput.loadSd].every(
      (v) => typeof v === 'number' && Number.isFinite(v),
    )
    if (ok) {
      prior = {
        sleepMean: priorInput.sleepMean,
        sleepSd: Math.max(0.01, priorInput.sleepSd),
        loadMean: priorInput.loadMean,
        loadSd: Math.max(0.01, priorInput.loadSd),
      }
    }
  }
  const fallback = prior ?? FALLBACK_PRIOR

  // Own baseline window: the first `baselineWeeks` observations of the sorted series.
  const window = obs.slice(0, cfg.baselineWeeks)
  const ownSleep = window.map((o) => o.sleep)
  const ownLoad = window.map((o) => o.load)
  const ownCheckin = window.map((o) => o.checkinHeaviness)

  const out: WeekDrift[] = []
  let run = 0
  let driftingWeeks = 0

  for (let i = 0; i < obs.length; i++) {
    const o = obs[i]
    const n = i + 1 // own weeks seen so far
    const hasPrior = prior !== null

    const sleepBase = signalBaseline({
      ownWindow: ownSleep,
      ownSdFloor: cfg.sdFloorSleep,
      priorMean: fallback.sleepMean,
      priorSd: fallback.sleepSd,
      hasPrior,
      n,
      priorStrength: cfg.priorStrength,
    })
    const loadBase = signalBaseline({
      ownWindow: ownLoad,
      ownSdFloor: cfg.sdFloorLoad,
      priorMean: fallback.loadMean,
      priorSd: fallback.loadSd,
      hasPrior,
      n,
      priorStrength: cfg.priorStrength,
    })
    // Check-in heaviness lives on the same 0..1 heaviness scale as load, so it shares the load prior.
    const checkinBase = signalBaseline({
      ownWindow: ownCheckin,
      ownSdFloor: cfg.sdFloorCheckin,
      priorMean: fallback.loadMean,
      priorSd: fallback.loadSd,
      hasPrior,
      n,
      priorStrength: cfg.priorStrength,
    })

    const hasSleep = typeof o.sleep === 'number' && Number.isFinite(o.sleep) && sleepBase.available
    const hasLoad = typeof o.load === 'number' && Number.isFinite(o.load) && loadBase.available
    const hasCheckin =
      typeof o.checkinHeaviness === 'number' && Number.isFinite(o.checkinHeaviness) && checkinBase.available

    const sleepZ = hasSleep ? clamp((sleepBase.mean - (o.sleep as number)) / sleepBase.sd, 0, Z_CAP) : 0
    const loadZ = hasLoad ? clamp(((o.load as number) - loadBase.mean) / loadBase.sd, 0, Z_CAP) : 0
    const checkinZ = hasCheckin
      ? clamp(((o.checkinHeaviness as number) - checkinBase.mean) / checkinBase.sd, 0, Z_CAP)
      : 0

    const zs: Array<{ name: SignalName; z: number }> = []
    if (hasSleep) zs.push({ name: 'sleep', z: sleepZ })
    if (hasLoad) zs.push({ name: 'load', z: loadZ })
    if (hasCheckin) zs.push({ name: 'checkin', z: checkinZ })

    const meanZ = zs.length ? zs.reduce((a, b) => a + b.z, 0) / zs.length : 0
    const drift = clamp(1 - Math.exp(-meanZ / cfg.driftScale), 0, 1)

    const drifting = drift >= cfg.driftLow
    const examWeek = Boolean(o.examWeek)

    if (drifting) driftingWeeks += 1
    else driftingWeeks = 0

    if (drifting) {
      if (examWeek && cfg.examGuard) {
        // Exam week pauses the run: it neither adds to it nor resets it.
      } else {
        run += 1
      }
    } else {
      run = 0
    }

    const sustained = run >= cfg.sustainedWeeks
    const state: DriftState = sustained ? 'sustained' : drifting ? 'drifting' : 'steady'

    let dominant: SignalName | null = null
    let dominantZ = 0
    for (const { name, z } of zs) {
      if (z > dominantZ) {
        dominant = name
        dominantZ = z
      }
    }

    const available = { sleep: hasSleep, load: hasLoad, checkin: hasCheckin }

    out.push({
      week: o.week,
      sleepZ,
      loadZ,
      checkinZ,
      drift,
      state,
      reason: reasonFor({ state, examWeek, drifting, dominant, driftingWeeks, available }),
      examWeek,
      meanZ,
      run,
      driftingWeeks,
      sustained,
      dominant,
      available,
      baseline: {
        sleepMean: sleepBase.mean,
        sleepSd: sleepBase.sd,
        loadMean: loadBase.mean,
        loadSd: loadBase.sd,
        checkinMean: checkinBase.mean,
        checkinSd: checkinBase.sd,
        weight: hasPrior ? n / (n + cfg.priorStrength) : 1,
      },
    })
  }

  return out
}

/** Just the latest week, or a calm empty result when there is no data yet. */
export function latestDrift(series: WeekDrift[]): WeekDrift | null {
  return series.length ? series[series.length - 1] : null
}

export { Z_CAP }

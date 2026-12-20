/**
 * Every number in this file is a DEMO VALUE for the POC.
 * None of them is a clinical threshold. Change them in the Lab and the app recomputes.
 */
export type DriftConfig = {
  /** Own baseline is the mean and SD of this many first weeks. */
  baselineWeeks: number
  /** Floors on the standard deviation so a flat start does not create false alarms. */
  sdFloorSleep: number
  sdFloorLoad: number
  sdFloorCheckin: number
  /** Shrinkage prior strength k in w = n / (n + k). Higher k trusts the prior for longer. */
  priorStrength: number
  /** Drift = 1 - exp(-meanHarmfulZ / driftScale). */
  driftScale: number
  /** Below this, steady. At or above, drifting. */
  driftLow: number
  /** Upper end of the drifting band (shown in the Lab as a reference line). */
  driftHigh: number
  /** Non-exam drifting weeks in a row needed before the state becomes sustained. */
  sustainedWeeks: number
  /** Extra drift needed to re-show the prompt inside the 7-day "Not now" window. */
  worsenDelta: number
  promptMuteDays: number
  /** A drifting exam week pauses the run instead of advancing it. */
  examGuard: boolean
  /** Cohort trend view: never show a group smaller than this. */
  minGroupSize: number
  /** Lab replay: milliseconds per week at 1x. */
  replayMsPerWeek: number
}

export const DEMO_CONFIG: DriftConfig = {
  baselineWeeks: 3,
  sdFloorSleep: 0.06,
  sdFloorLoad: 0.06,
  sdFloorCheckin: 0.08,
  priorStrength: 3,
  driftScale: 1.5,
  driftLow: 0.35,
  driftHigh: 0.65,
  sustainedWeeks: 2,
  worsenDelta: 0.1,
  promptMuteDays: 7,
  examGuard: true,
  minGroupSize: 5,
  replayMsPerWeek: 1500,
}

/** Bounds for the Lab detector sliders. */
export const CONFIG_BOUNDS = {
  driftLow: { min: 0.15, max: 0.7, step: 0.01 },
  driftHigh: { min: 0.4, max: 0.9, step: 0.01 },
  sustainedWeeks: { min: 1, max: 5, step: 1 },
  baselineWeeks: { min: 2, max: 5, step: 1 },
  priorStrength: { min: 0, max: 8, step: 0.5 },
} as const

/** Fallback prior used only when no dataset prior and no survey answers exist. */
export const FALLBACK_PRIOR = {
  sleepMean: 0.6,
  sleepSd: 0.18,
  loadMean: 0.4,
  loadSd: 0.18,
}

/** Fixed semester start used to turn a synthetic week index into a date range (Monday). */
export const TERM_START = '2026-08-31'

/** How many weeks of history the prep card summarises. */
export const PREP_CARD_WEEKS = 3

/** Public API base values for /api/mood (flat numbers only). */
export const API_STATE_CODE = { steady: 0, drifting: 1, sustained: 2 } as const

/** Helplines. Verified 20 Dec 2026 against MoHFW / PIB (Tele-MANAS 14416) and ERSS (112). */
export const HELPLINES = {
  teleManas: '14416',
  teleManasAlt: '18008914416',
  emergency: '112',
} as const

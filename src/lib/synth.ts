/**
 * Deterministic synthetic participants for the FlowCare POC.
 *
 * Why this exists: the public Dryad file (survey_syn_5.csv) has no participant identifier,
 * so its rows cannot be linked into per-participant week series (see docs/dataset-notes.md).
 * This generator is the fallback described in section 6 of the spec. Every row is written in
 * the same shape as the survey (F1_Sleep_*, F1_Stress_* columns) and marked source = 'synthetic'.
 *
 * Three archetypes, ten weeks each, fixed seed:
 *   steady        small noise around a stable baseline, one exam week with a mild dip and recovery
 *   exam_spike    sharp dip across two exam weeks (6 and 7), back to baseline by week 8
 *   slow_decline  gradual drift from week 4, an exam week at week 6, keeps sliding through week 10
 */
import { deriveExam, deriveLoad, deriveSleep, round4 } from './signals'
import type { Archetype, ParticipantSeed, ParticipantWeekSeed, Prior } from './types'

/** Small deterministic PRNG (mulberry32). */
export function makeRng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gaussian(rng: () => number) {
  // Box-Muller
  const u = Math.max(1e-9, rng())
  const v = Math.max(1e-9, rng())
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v))
}

/** Build a raw-shaped week whose derived sleep lands close to targetSleep (0..1). */
function sleepRaw(target: number, rng: () => number): { quality: number; amount: number; hours: number } {
  const s = clamp(target, 0.05, 0.95)
  const tooLittle = s < 0.42
  // derived sleep = weighted average of quality and hours scores, minus 0.08 when too little.
  const wanted = clamp(s + (tooLittle ? 0.08 : 0), 0.04, 0.97)
  // Pick the best quality level (1..4) whose 0.6 share leaves a solvable hours share.
  let best: { q: number; h: number } | null = null
  for (let q = 1; q <= 4; q++) {
    const qScore = 1 - (q - 1) / 3
    const hScore = (wanted - 0.6 * qScore) / 0.4
    const h = 4.5 + 5.5 * hScore
    if (h >= 4.6 && h <= 10.6) {
      // Prefer the lowest quality (worst) that still explains the target, otherwise highest.
      if (best === null || q > best.q) best = { q, h }
    }
  }
  if (best === null) {
    const q = wanted > 0.66 ? 1 : wanted > 0.33 ? 2 : 3
    const qScore = 1 - (q - 1) / 3
    const hScore = clamp((wanted - 0.6 * qScore) / 0.4, 0, 1)
    best = { q, h: clamp(4.5 + 5.5 * hScore, 4.6, 10.6) }
  }
  // Slight jitter in reported hours keeps the rows from looking machine-made.
  const h = clamp(Math.round((best.h + (rng() - 0.5) * 0.3) * 10) / 10, 4.6, 10.6)
  return { quality: best.q, amount: tooLittle ? 1 : 2, hours: h }
}

const LOAD_LEVELS = [0, 0.2, 0.4, 0.6, 0.8, 1.0] as const

function nearestLoad(target: number, exam: boolean): number {
  const options = exam ? [0.4, 0.6, 0.8, 1.0] : [0, 0.2, 0.4, 0.6]
  let best = options[0]
  for (const o of options) if (Math.abs(o - target) < Math.abs(best - target)) best = o
  return best
}

/** Flags for a desired load level. exam_week comes only from the academic-test flag. */
function loadRaw(load: number, exam: boolean) {
  const l = nearestLoad(load, exam)
  switch (l) {
    case 0:
      return { event: 0, academic: 0, paper: 0 }
    case 0.2:
      return { event: 1, academic: 0, paper: 0 }
    case 0.4:
      return exam ? { event: 0, academic: 1, paper: 0 } : { event: 0, academic: 0, paper: 1 }
    case 0.6:
      return exam ? { event: 1, academic: 1, paper: 0 } : { event: 1, academic: 0, paper: 1 }
    case 0.8:
      return { event: 0, academic: 1, paper: 1 }
    default:
      return { event: 1, academic: 1, paper: 1 }
  }
}

function makeWeek(weekIndex: number, targetSleep: number, targetLoad: number, exam: boolean): ParticipantWeekSeed {
  const rng = makeRng(7919 * weekIndex + Math.round(targetSleep * 10000) + Math.round(targetLoad * 100))
  const sleep = sleepRaw(targetSleep, rng)
  const stress = loadRaw(targetLoad, exam)
  const raw: Record<string, string | number | null> = {
    F1_Sleep_sleepquality: sleep.quality,
    F1_Sleep_sleepamount: sleep.amount,
    F1_Sleep_sleephours: sleep.hours,
    F1_Stress_stressevent: stress.event,
    F1_Stress_stressacademic: stress.academic,
    F1_Stress_stresspaper: stress.paper,
    week: weekIndex,
  }
  const derivedSleep = deriveSleep({ quality: sleep.quality, amount: sleep.amount, hours: sleep.hours })
  const derivedLoad = deriveLoad({ academic: stress.academic, paper: stress.paper, event: stress.event })
  return {
    weekIndex,
    sleep: derivedSleep ?? 0.5,
    load: derivedLoad ?? 0.3,
    examWeek: deriveExam({ academic: stress.academic }),
    sleepHours: sleep.hours,
    sleepQuality: sleep.quality,
    sleepAmount: sleep.amount,
    raw,
  }
}

type SynthSpec = {
  externalId: string
  archetype: Archetype
  baseSleep: number
  baseLoad: number
  examWeeks: number[]
  /** Per-week offsets from baseline for sleep (subtracted) and load (added). */
  sleepDelta: number[]
  loadDelta: number[]
  noiseSleep: number
  noiseLoad: number
  seed: number
}

const SPECS: SynthSpec[] = [
  // Steady: one exam week with a mild dip, back to usual straight after.
  {
    externalId: 'p01', archetype: 'steady', baseSleep: 0.68, baseLoad: 0.2, examWeeks: [6],
    sleepDelta: [0, 0, 0, 0, 0, 0.13, 0, 0, 0, 0], loadDelta: [0, 0, 0, 0, 0, 0.2, 0, 0, 0, 0],
    noiseSleep: 0.035, noiseLoad: 0.08, seed: 101,
  },
  {
    externalId: 'p02', archetype: 'steady', baseSleep: 0.74, baseLoad: 0.4, examWeeks: [7],
    sleepDelta: [0, 0, 0, 0, 0, 0, 0.12, 0, 0, 0], loadDelta: [0, 0, 0, 0, 0, 0, 0.2, 0, 0, 0],
    noiseSleep: 0.03, noiseLoad: 0.06, seed: 202,
  },
  {
    externalId: 'p03', archetype: 'steady', baseSleep: 0.66, baseLoad: 0.2, examWeeks: [5],
    sleepDelta: [0, 0, 0, 0, 0.12, 0, 0, 0, 0, 0], loadDelta: [0, 0, 0, 0, 0.2, 0, 0, 0, 0, 0],
    noiseSleep: 0.04, noiseLoad: 0.08, seed: 303,
  },
  {
    externalId: 'p04', archetype: 'steady', baseSleep: 0.72, baseLoad: 0.4, examWeeks: [8],
    sleepDelta: [0, 0, 0, 0, 0, 0, 0, 0.11, 0, 0], loadDelta: [0, 0, 0, 0, 0, 0, 0, 0.2, 0, 0],
    noiseSleep: 0.035, noiseLoad: 0.07, seed: 404,
  },
  // Exam spike: two exam weeks in a row, sharp dip, recovery after.
  {
    externalId: 'p05', archetype: 'exam_spike', baseSleep: 0.70, baseLoad: 0.2, examWeeks: [6, 7],
    sleepDelta: [0, 0, 0, 0, 0.05, 0.24, 0.26, 0.02, 0, 0], loadDelta: [0, 0, 0, 0, 0.2, 0.6, 0.6, 0, 0, 0],
    noiseSleep: 0.03, noiseLoad: 0.05, seed: 505,
  },
  {
    externalId: 'p06', archetype: 'exam_spike', baseSleep: 0.74, baseLoad: 0.2, examWeeks: [5, 6],
    sleepDelta: [0, 0, 0, 0, 0.23, 0.25, 0.03, 0, 0, 0], loadDelta: [0, 0, 0, 0, 0.6, 0.6, 0, 0, 0, 0],
    noiseSleep: 0.03, noiseLoad: 0.05, seed: 606,
  },
  {
    externalId: 'p07', archetype: 'exam_spike', baseSleep: 0.68, baseLoad: 0.4, examWeeks: [6, 7],
    sleepDelta: [0, 0, 0, 0, 0, 0.22, 0.24, 0.01, 0, 0], loadDelta: [0, 0, 0, 0, 0, 0.4, 0.4, 0, 0, 0],
    noiseSleep: 0.035, noiseLoad: 0.05, seed: 707,
  },
  // Slow decline: starts slipping at week 4, exam week 6 does not count, keeps sliding after.
  {
    externalId: 'p08', archetype: 'slow_decline', baseSleep: 0.72, baseLoad: 0.2, examWeeks: [6],
    sleepDelta: [0, 0, 0, 0.04, 0.15, 0.21, 0.25, 0.28, 0.27, 0.30], loadDelta: [0, 0, 0, 0.2, 0.4, 0.6, 0.6, 0.6, 0.4, 0.6],
    noiseSleep: 0.025, noiseLoad: 0.04, seed: 808,
  },
  {
    externalId: 'p09', archetype: 'slow_decline', baseSleep: 0.70, baseLoad: 0.4, examWeeks: [6],
    sleepDelta: [0, 0, 0, 0.05, 0.16, 0.22, 0.26, 0.29, 0.28, 0.31], loadDelta: [0, 0, 0, 0.2, 0.2, 0.4, 0.4, 0.4, 0.2, 0.4],
    noiseSleep: 0.025, noiseLoad: 0.04, seed: 909,
  },
  {
    externalId: 'p10', archetype: 'slow_decline', baseSleep: 0.76, baseLoad: 0.2, examWeeks: [6],
    sleepDelta: [0, 0, 0, 0.06, 0.17, 0.23, 0.27, 0.30, 0.30, 0.32], loadDelta: [0, 0, 0, 0.2, 0.4, 0.6, 0.6, 0.6, 0.6, 0.6],
    noiseSleep: 0.025, noiseLoad: 0.04, seed: 1010,
  },
]

export const SYNTHETIC_SEED = 20261010

export function generateSyntheticParticipants(): ParticipantSeed[] {
  return SPECS.map((spec) => {
    const rng = makeRng(SYNTHETIC_SEED + spec.seed)
    const weeks: ParticipantWeekSeed[] = []
    for (let i = 0; i < 10; i++) {
      const weekIndex = i + 1
      const exam = spec.examWeeks.includes(weekIndex)
      const sleepTarget = clamp(spec.baseSleep - spec.sleepDelta[i] + gaussian(rng) * spec.noiseSleep, 0.08, 0.94)
      const loadTarget = clamp(spec.baseLoad + spec.loadDelta[i] + gaussian(rng) * spec.noiseLoad, 0, 1)
      weeks.push(makeWeek(weekIndex, round4(sleepTarget), round4(loadTarget), exam))
    }
    return {
      externalId: spec.externalId,
      source: 'synthetic' as const,
      archetype: spec.archetype,
      weeks,
    }
  })
}

export const ARCHETYPE_LABEL: Record<Archetype, string> = {
  steady: 'steady',
  exam_spike: 'exam spike',
  slow_decline: 'slow decline',
}

export type { Prior }

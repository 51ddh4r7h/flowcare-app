/**
 * FlowCare check-in questions.
 *
 * NOTE: these are short questions written for this app, inspired by common burnout and stress
 * measures. They are NOT a validated instrument. A licensed scale (for example the PSS, GAD-7 or
 * OLBI) would need permission and validation before use in production.
 */
import type { BaselineSurvey, CheckinAnswers, Prior } from './types'
import { round4 } from './signals'

export const BASELINE_LOAD_OPTIONS = [
  { value: 'light', label: 'Light', score: 0.25 },
  { value: 'busy_ok', label: 'Busy but fine', score: 0.42 },
  { value: 'heavy', label: 'Heavy', score: 0.6 },
  { value: 'very_heavy', label: 'Very heavy', score: 0.72 },
] as const

export const HARD_WEEK_OPTIONS = [
  { value: 'exams', label: 'Exams' },
  { value: 'deadlines', label: 'Project deadlines' },
  { value: 'placements', label: 'Placements' },
  { value: 'family', label: 'Family' },
  { value: 'none', label: 'None in particular' },
] as const

export const HELPS_OPTIONS = [
  { value: 'walk', label: 'A walk', phrase: 'a walk' },
  { value: 'music', label: 'Music', phrase: 'music' },
  { value: 'friend', label: 'Talking to a friend', phrase: 'talking to a friend' },
  { value: 'early_sleep', label: 'Sleeping early', phrase: 'sleeping early' },
  { value: 'home', label: 'Going home', phrase: 'going home' },
  { value: 'other', label: 'Other', phrase: 'something that helped before' },
] as const

export type CheckinQuestion = {
  id: keyof CheckinAnswers
  question: string
  options: Array<{ label: string; value: number }>
}

export const CHECKIN_QUESTIONS: CheckinQuestion[] = [
  {
    id: 'sleep',
    question: 'How did you sleep this week?',
    options: [
      { label: 'Well', value: 0 },
      { label: 'Mostly fine', value: 1 },
      { label: 'Patchy', value: 2 },
      { label: 'Badly', value: 3 },
    ],
  },
  {
    id: 'exhaustion',
    question: 'How drained did you feel?',
    options: [
      { label: 'Not at all', value: 0 },
      { label: 'A little', value: 1 },
      { label: 'Quite', value: 2 },
      { label: 'Completely', value: 3 },
    ],
  },
  {
    id: 'distance',
    question: 'How much did you care about what you were doing?',
    options: [
      { label: 'Fully', value: 0 },
      { label: 'Mostly', value: 1 },
      { label: 'Less than usual', value: 2 },
      { label: 'Barely', value: 3 },
    ],
  },
  {
    id: 'efficacy',
    question: 'How much did your effort seem to count?',
    options: [
      { label: 'A lot', value: 0 },
      { label: 'Some', value: 1 },
      { label: 'Little', value: 2 },
      { label: 'Not at all', value: 3 },
    ],
  },
  {
    id: 'people',
    question: 'Did you talk to someone you trust this week?',
    options: [
      { label: 'Yes', value: 0 },
      { label: 'A little', value: 1 },
      { label: 'No', value: 2 },
    ],
  },
  {
    id: 'exams',
    question: 'Was this an exam or deadline week?',
    options: [
      { label: 'Yes', value: 1 },
      { label: 'No', value: 0 },
    ],
  },
]

export function isCompleteAnswers(a: Partial<CheckinAnswers> | null | undefined): a is CheckinAnswers {
  if (!a) return false
  return CHECKIN_QUESTIONS.every((q) => typeof a[q.id] === 'number' && a[q.id]! >= 0 && a[q.id]! <= 3)
}

/** checkin_heaviness 0..1: mean of questions 2–4 (exhaustion, distance, efficacy), already coded so higher = heavier. */
export function heavinessFromAnswers(a: Pick<CheckinAnswers, 'exhaustion' | 'distance' | 'efficacy'>): number {
  return round4((a.exhaustion + a.distance + a.efficacy) / 3 / 3)
}

/** Sleep quality from check-in question 1, mapped to 0..1 where 1 is best. */
export function sleepFromCheckin(q1: number): number {
  return round4(1 - Math.min(3, Math.max(0, q1)) / 3)
}

export function isExamAnswer(a: Pick<CheckinAnswers, 'exams'>): boolean {
  return a.exams === 1
}

/** Hours between a bedtime and a wake time ("23:30" → "07:30" = 8). */
export function hoursBetween(sleepTime: string, wakeTime: string): number | null {
  const parse = (t: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim())
    if (!m) return null
    const h = Number(m[1])
    const min = Number(m[2])
    if (h > 23 || min > 59) return null
    return h * 60 + min
  }
  const a = parse(sleepTime)
  const b = parse(wakeTime)
  if (a === null || b === null) return null
  let diff = b - a
  if (diff <= 0) diff += 24 * 60
  return diff / 60
}

/** Sleep score 0..1 from hours, same mapping as the dataset hours score: 4.5 h → 0, 10 h → 1. */
export function sleepScoreFromHours(hours: number): number {
  return round4(Math.min(1, Math.max(0, (hours - 4.5) / 5.5)))
}

/** Prior from the baseline survey: sleep timing → sleep prior; "how heavy" → load prior. */
export function priorFromSurvey(survey: BaselineSurvey): Prior | null {
  const hours = hoursBetween(survey.usualSleep, survey.usualWake)
  const loadOpt = BASELINE_LOAD_OPTIONS.find((o) => o.value === survey.normalLoad)
  if (hours === null || !loadOpt) return null
  return {
    sleepMean: sleepScoreFromHours(hours),
    sleepSd: 0.14,
    loadMean: loadOpt.score,
    loadSd: 0.16,
  }
}

export function helpPhrase(helps: string[] | undefined | null): string {
  const list = helps ?? []
  for (const opt of HELPS_OPTIONS) {
    if (list.includes(opt.value)) return opt.phrase
  }
  return 'a walk'
}

export function hasHelp(helps: string[] | undefined | null, value: string): boolean {
  return (helps ?? []).includes(value)
}

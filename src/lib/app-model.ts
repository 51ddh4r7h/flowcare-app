/**
 * Pure view-model helpers shared by Today, Weeks, Check-in, Support, prep card and the Lab.
 * Everything here is derived from the bootstrap data and pure functions.
 */
import { DEMO_CONFIG, TERM_START, type DriftConfig } from './config'
import { computeDrift, type WeekDrift } from './drift'
import { mondayOfWeek, weekDateRange } from './format'
import { DEFAULT_PARTICIPANT_ID, POPULATION_PRIOR } from './seed-data'
import { heavinessFromAnswers, isExamAnswer, sleepFromCheckin } from './survey'
import type {
  Checkin,
  DriftState,
  Observation,
  Prior,
  ProfileState,
  PublicParticipant,
  PublicWeek,
  ReplaySession,
} from './types'

export type ViewFeature = {
  weekIndex: number
  start: string
  end: string
  dateLabel: string
  sleep: number | null
  load: number | null
  examWeek: boolean
  checkinHeaviness: number | null
  sleepHours: number | null
  sleepQuality: number | null
  sleepAmount: number | null
  checkin: Checkin | null
}

export type AppView = {
  mode: 'own' | 'demo' | 'none'
  participantId: string | null
  participant: PublicParticipant | null
  prior: Prior | null
  /** Weeks included in the detector so far (up to the current week). */
  features: ViewFeature[]
  /** Every week the student has (demo: all 10; own: all check-ins). */
  allFeatures: ViewFeature[]
  series: WeekDrift[]
  currentWeek: number
  totalWeeks: number
  current: WeekDrift | null
  currentFeature: ViewFeature | null
  nextFeature: ViewFeature | null
  checkinThisWeek: Checkin | null
  isEmpty: boolean
}

function demoFeature(p: PublicParticipant, w: PublicWeek, checkin: Checkin | null): ViewFeature {
  const range = weekDateRange(TERM_START, w.weekIndex)
  return {
    weekIndex: w.weekIndex,
    start: range.start,
    end: range.end,
    dateLabel: range.label,
    sleep: w.sleep,
    load: w.load,
    examWeek: w.examWeek || Boolean(checkin?.examWeek),
    checkinHeaviness: checkin ? checkin.heaviness : null,
    sleepHours: w.sleepHours,
    sleepQuality: w.sleepQuality,
    sleepAmount: w.sleepAmount,
    checkin,
  }
}

function ownFeature(c: Checkin, weekOneStart: string): ViewFeature {
  const range = weekDateRange(weekOneStart, c.weekIndex)
  return {
    weekIndex: c.weekIndex,
    start: range.start,
    end: range.end,
    dateLabel: range.label,
    sleep: sleepFromCheckin(c.answers.sleep),
    load: c.heaviness,
    examWeek: isExamAnswer(c.answers),
    checkinHeaviness: null,
    sleepHours: null,
    sleepQuality: null,
    sleepAmount: null,
    checkin: c,
  }
}

export function featuresToObservations(features: ViewFeature[], mode: 'own' | 'demo'): Observation[] {
  return features.map((f) =>
    mode === 'own'
      ? { week: f.weekIndex, sleep: f.sleep, load: f.load, examWeek: f.examWeek }
      : { week: f.weekIndex, sleep: f.sleep, load: f.load, checkinHeaviness: f.checkinHeaviness, examWeek: f.examWeek },
  )
}

export function ownWeekOneStart(state: ProfileState | null): string {
  if (!state || state.checkins.length === 0) return mondayOfWeek(new Date())
  const earliest = [...state.checkins].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
  return mondayOfWeek(earliest.createdAt)
}

export function ownCheckins(state: ProfileState | null): Checkin[] {
  if (!state) return []
  return [...state.checkins].sort((a, b) => a.weekIndex - b.weekIndex || a.createdAt.localeCompare(b.createdAt))
}

/** Next week index for an own-mode check-in: one more than the highest existing week. */
export function nextOwnWeekIndex(state: ProfileState | null): number {
  const list = ownCheckins(state)
  return list.length ? list[list.length - 1].weekIndex + 1 : 1
}

export function effectiveDemoParticipantId(state: ProfileState | null, replay: ReplaySession | null): string {
  if (replay?.participantId) return replay.participantId
  return state?.profile.demoParticipantId ?? DEFAULT_PARTICIPANT_ID
}

/**
 * Build the current view.
 * - demo profiles follow the Lab replay cursor (participant + week).
 * - own profiles use their weekly check-ins (one week per check-in).
 */
export function buildAppView(opts: {
  state: ProfileState | null
  participants: PublicParticipant[]
  replay: ReplaySession | null
  config?: Partial<DriftConfig>
}): AppView {
  const { state, participants, replay, config } = opts
  const cfg: DriftConfig = { ...DEMO_CONFIG, ...config }

  if (!state) {
    return {
      mode: 'none',
      participantId: null,
      participant: null,
      prior: null,
      features: [],
      allFeatures: [],
      series: [],
      currentWeek: 1,
      totalWeeks: 1,
      current: null,
      currentFeature: null,
      nextFeature: null,
      checkinThisWeek: null,
      isEmpty: true,
    }
  }

  if (state.profile.mode === 'demo') {
    const pid = effectiveDemoParticipantId(state, replay)
    const participant = participants.find((p) => p.externalId === pid) ?? participants[0]
    if (!participant) {
      return {
        mode: 'demo',
        participantId: pid,
        participant: null,
        prior: POPULATION_PRIOR,
        features: [],
        allFeatures: [],
        series: [],
        currentWeek: 1,
        totalWeeks: 1,
        current: null,
        currentFeature: null,
        nextFeature: null,
        checkinThisWeek: null,
        isEmpty: true,
      }
    }
    const byWeek = new Map(state.checkins.map((c) => [c.weekIndex, c]))
    const allFeatures = [...participant.weeks]
      .sort((a, b) => a.weekIndex - b.weekIndex)
      .map((w) => demoFeature(participant, w, byWeek.get(w.weekIndex) ?? null))
    const totalWeeks = allFeatures.length
    const cursor = replay?.participantId === participant.externalId ? replay.weekIndex : totalWeeks
    const currentWeek = Math.max(1, Math.min(totalWeeks, cursor || totalWeeks))
    const features = allFeatures.filter((f) => f.weekIndex <= currentWeek)
    const series = computeDrift(featuresToObservations(features, 'demo'), cfg, POPULATION_PRIOR)
    const current = series.length ? series[series.length - 1] : null
    return {
      mode: 'demo',
      participantId: participant.externalId,
      participant,
      prior: POPULATION_PRIOR,
      features,
      allFeatures,
      series,
      currentWeek,
      totalWeeks,
      current,
      currentFeature: features.find((f) => f.weekIndex === currentWeek) ?? features[features.length - 1] ?? null,
      nextFeature: allFeatures.find((f) => f.weekIndex === currentWeek + 1) ?? null,
      checkinThisWeek: byWeek.get(currentWeek) ?? null,
      isEmpty: features.length === 0,
    }
  }

  // own mode
  const checkins = ownCheckins(state)
  const weekOne = ownWeekOneStart(state)
  const allFeatures = checkins.map((c) => ownFeature(c, weekOne))
  const totalWeeks = Math.max(1, allFeatures.length)
  const currentWeek = allFeatures.length ? allFeatures[allFeatures.length - 1].weekIndex : 1
  const prior = state.baselinePrior
    ? {
        sleepMean: state.baselinePrior.sleepMean,
        sleepSd: state.baselinePrior.sleepSd,
        loadMean: state.baselinePrior.loadMean,
        loadSd: state.baselinePrior.loadSd,
      }
    : null
  const series = computeDrift(featuresToObservations(allFeatures, 'own'), cfg, prior)
  const current = series.length ? series[series.length - 1] : null
  return {
    mode: 'own',
    participantId: null,
    participant: null,
    prior,
    features: allFeatures,
    allFeatures,
    series,
    currentWeek,
    totalWeeks,
    current,
    currentFeature: allFeatures[allFeatures.length - 1] ?? null,
    nextFeature: null,
    checkinThisWeek: checkins.find((c) => c.weekIndex === currentWeek) ?? null,
    isEmpty: allFeatures.length === 0,
  }
}

export function weekDrift(view: AppView, weekIndex: number): WeekDrift | null {
  return view.series.find((w) => w.week === weekIndex) ?? null
}

/** Which badge phrase a week row shows under Weeks. */
export function weekPhrase(d: WeekDrift | null): string {
  if (!d) return 'No data yet'
  if (d.state === 'sustained') return 'A rough stretch'
  if (d.state === 'drifting') return d.examWeek ? 'Exams' : 'Off your usual'
  return d.examWeek ? 'Exams, close to usual' : 'Close to usual'
}

/* ------------------------------- Drift chart ------------------------------- */

export type ChartPoint = {
  week: number
  signal: number | null
  bandLow: number
  bandHigh: number
  bandMid: number
  drift: number
  state: DriftState
  examWeek: boolean
  /** How far the signal sits outside the band (0 when inside). */
  departure: number
  /** +1 when the signal is above the band, -1 when below. */
  departureSide: 1 | -1
}

/**
 * Chart signal for one week: mean of available (sleep, 1 - load). The band is the same
 * combination of the detector's baseline means ± SDs for that week, clamped to 0..1.
 * So the band is "your normal" and the line is "this week" on the same axis.
 */
export function buildChartPoints(view: AppView): ChartPoint[] {
  const points: ChartPoint[] = []
  for (const f of view.features) {
    const d = view.series.find((s) => s.week === f.weekIndex)
    if (!d) continue
    const sigParts: number[] = []
    const midParts: number[] = []
    const halfParts: number[] = []
    if (d.available.sleep && f.sleep !== null) {
      sigParts.push(f.sleep)
      midParts.push(d.baseline.sleepMean)
      halfParts.push(d.baseline.sleepSd)
    }
    if (d.available.load && f.load !== null) {
      sigParts.push(1 - f.load)
      midParts.push(1 - d.baseline.loadMean)
      halfParts.push(d.baseline.loadSd)
    }
    const signal = sigParts.length ? sigParts.reduce((a, b) => a + b, 0) / sigParts.length : null
    const bandMid = midParts.length ? midParts.reduce((a, b) => a + b, 0) / midParts.length : 0.5
    const bandHalf = halfParts.length ? halfParts.reduce((a, b) => a + b, 0) / halfParts.length : 0.15
    const bandLow = Math.max(0.02, bandMid - bandHalf)
    const bandHigh = Math.min(0.98, bandMid + bandHalf)
    let departure = 0
    let departureSide: 1 | -1 = 1
    if (signal !== null) {
      if (signal < bandLow) {
        departure = bandLow - signal
        departureSide = -1
      } else if (signal > bandHigh) {
        departure = signal - bandHigh
        departureSide = 1
      }
    }
    points.push({
      week: f.weekIndex,
      signal,
      bandLow,
      bandHigh,
      bandMid,
      drift: d.drift,
      state: d.state,
      examWeek: f.examWeek,
      departure,
      departureSide,
    })
  }
  return points
}

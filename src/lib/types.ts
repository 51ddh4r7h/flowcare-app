export type Archetype = 'steady' | 'exam_spike' | 'slow_decline'

export type DriftState = 'steady' | 'drifting' | 'sustained'

export type SignalName = 'sleep' | 'load' | 'checkin'

/** One week of derived signals for the drift detector. */
export type Observation = {
  week: number
  /** 0..1, 1 is best sleep. */
  sleep?: number | null
  /** 0..1, 1 is heaviest load. */
  load?: number | null
  /** 0..1, 1 is heaviest check-in. */
  checkinHeaviness?: number | null
  examWeek?: boolean
}

export type Prior = {
  sleepMean: number
  sleepSd: number
  loadMean: number
  loadSd: number
}

export type ParticipantWeekSeed = {
  weekIndex: number
  sleep: number
  load: number
  examWeek: boolean
  sleepHours: number | null
  sleepQuality: number | null
  sleepAmount: number | null
  raw: Record<string, string | number | null>
}

export type ParticipantSeed = {
  externalId: string
  /** 'dryad' rows come from the published dataset; 'synthetic' rows come from scripts/synthesize.ts. */
  source: 'dryad' | 'synthetic'
  archetype: Archetype | null
  weeks: ParticipantWeekSeed[]
}

export type SeedFile = {
  generatedBy: string
  seed: number
  dryad: {
    file: string
    doi: string
    mirror: string
    rows: number
    columns: number
    weeks: number[]
    hasParticipantId: boolean
    note: string
  }
  populationPrior: Prior & { nSleep: number; nLoad: number }
  participants: ParticipantSeed[]
}

/** What the browser receives: participant rows without the bulky raw survey columns. */
export type PublicWeek = Omit<ParticipantWeekSeed, 'raw'>
export type PublicParticipant = {
  externalId: string
  source: 'dryad' | 'synthetic'
  archetype: Archetype | null
  weeks: PublicWeek[]
}

/** Everything the app needs on first paint (returned by the bootstrap server function). */
export type BootstrapData = {
  state: ProfileState | null
  replay: ReplaySession
  participants: PublicParticipant[]
  prior: Prior
  seedMeta: SeedFile['dryad']
  dbMode: 'postgres' | 'memory'
}

/** A week's state as stored in the database / replay. */
export type WeekFeature = ParticipantWeekSeed

export type BaselineSurvey = {
  usualSleep: string // "23:30"
  usualWake: string // "07:30"
  normalLoad: 'light' | 'busy_ok' | 'heavy' | 'very_heavy'
  hardWeeks: string[] // exams | deadlines | placements | family | none
  helps: string[] // walk | music | friend | early_sleep | home | other
}

export type CheckinAnswers = {
  sleep: 0 | 1 | 2 | 3
  exhaustion: 0 | 1 | 2 | 3
  distance: 0 | 1 | 2 | 3
  efficacy: 0 | 1 | 2 | 3
  people: 0 | 1 | 2 // 0 = Yes a bit? see survey.ts ordering
  exams: 0 | 1
}

export type Checkin = {
  id: string
  weekIndex: number
  answers: CheckinAnswers
  heaviness: number
  examWeek: boolean
  createdAt: string
}

export type HistoryForm = {
  sleepTime: string
  wakeTime: string
  hardTerms: string
  helps: string
}

export type HistoryCsvContent = {
  headers: string[]
  rows: string[][]
  mapping: {
    dateColumn: string
    sleepColumn: string | null
    loadColumn: string | null
    loadHigherIsHeavier: boolean
  }
  usedRows: number
}

export type HistoryTextContent = { text: string }

export type ImportedContent = HistoryForm | HistoryCsvContent | HistoryTextContent

export type ImportedHistory = {
  id: string
  kind: 'form' | 'text' | 'csv'
  /** form: structured object, text: raw string, csv: parsed columns, rows and mapping */
  content: ImportedContent
  label: string
  createdAt: string
  deletedAt: string | null
  /** Prior derived from this import, if structured. */
  prior?: (Prior & { checkinMean?: number; checkinSd?: number }) | null
}

export type Consent = {
  id: string
  items: ConsentItem[]
  recipientLabel: string
  grantedAt: string
  revokedAt: string | null
}

export type ConsentItem = 'sleep' | 'load' | 'words' | 'history'

export type NudgeKind = 'sleep_earlier' | 'exam_plan' | 'message_buddy' | 'steady_note'

export type Nudge = {
  id: string
  weekIndex: number
  kind: NudgeKind
  text: string
  helper: string | null
  shownAt: string
  day: string // en-CA date, YYYY-MM-DD (local)
  response: 'done' | 'not_today' | null
  respondedAt: string | null
}

export type Buddy = {
  name: string
  contactLabel: string
}

export type Profile = {
  id: string
  firstName: string
  mode: 'own' | 'demo'
  demoParticipantId: string | null
  onboardingCompletedAt: string | null
  createdAt: string
}

export type PromptDismissal = {
  at: string
  driftAtDismiss: number
  weekIndex: number
}

export type ReplaySession = {
  participantId: string | null
  weekIndex: number
  playing: boolean
  speed: 1 | 2 | 4
  updatedAt: string
}

export type ProfileState = {
  profile: Profile
  /** Additive: 1..4 while onboarding is in progress, 4 once complete. */
  onboardingStep: number
  buddy: Buddy | null
  baselineSurvey: BaselineSurvey | null
  baselinePrior: (Prior & { source: 'survey' | 'history' | 'dataset' }) | null
  imports: ImportedHistory[]
  checkins: Checkin[]
  consents: Consent[]
  nudges: Nudge[]
  prepNote: string
  promptDismissedAt: string | null
  promptDismissedDrift: number | null
  promptDismissedWeek: number | null
}

export type RosterEntry = ParticipantSeed

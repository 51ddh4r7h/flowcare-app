/**
 * Server functions for FlowCare app data. Every input is validated with Zod.
 * Marked "use server" is not needed: createServerFn splits the handler out of the client bundle.
 */
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { effectiveDemoParticipantId, nextOwnWeekIndex } from '~/lib/app-model'
import { mondayOfWeek } from '~/lib/format'
import { importPreview, parseLogCsv, priorFromCsvLog, priorFromForm, type HistoryCsvContent } from '~/lib/history'
import { DEFAULT_PARTICIPANT_ID, PARTICIPANTS, POPULATION_PRIOR, SEED, getParticipant } from '~/lib/seed-data'
import { heavinessFromAnswers, isExamAnswer, priorFromSurvey } from '~/lib/survey'
import type {
  BaselineSurvey,
  BootstrapData,
  Buddy,
  Checkin,
  CheckinAnswers,
  Consent,
  ConsentItem,
  ImportedContent,
  ImportedHistory,
  Nudge,
  NudgeKind,
  ProfileState,
  PublicParticipant,
  ReplaySession,
} from '~/lib/types'
import { dbKind } from './db'
import {
  clearProfileCookies,
  commitState,
  deleteState,
  getCurrentState,
  getReplay,
  newProfileState,
  saveReplay,
  setProfileCookie,
} from './store'

/* --------------------------------- Schemas -------------------------------- */

const firstNameSchema = z.string().trim().min(1).max(40)
const timeSchema = z.string().regex(/^\d{2}:\d{2}$/)

const baselineSurveySchema = z.object({
  usualSleep: timeSchema,
  usualWake: timeSchema,
  normalLoad: z.enum(['light', 'busy_ok', 'heavy', 'very_heavy']),
  hardWeeks: z.array(z.enum(['exams', 'deadlines', 'placements', 'family', 'none'])).max(5),
  helps: z.array(z.enum(['walk', 'music', 'friend', 'early_sleep', 'home', 'other'])).max(6),
})

const buddySchema = z.object({
  name: z.string().trim().min(1).max(40),
  contactLabel: z.string().trim().max(60),
})

const answersSchema = z.object({
  sleep: z.number().int().min(0).max(3),
  exhaustion: z.number().int().min(0).max(3),
  distance: z.number().int().min(0).max(3),
  efficacy: z.number().int().min(0).max(3),
  people: z.number().int().min(0).max(2),
  exams: z.number().int().min(0).max(1),
})

const consentItemSchema = z.enum(['sleep', 'load', 'words', 'history'])
const nudgeKindSchema = z.enum(['sleep_earlier', 'exam_plan', 'message_buddy', 'steady_note'])

const importSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('form'),
    content: z.object({
      sleepTime: timeSchema,
      wakeTime: timeSchema,
      hardTerms: z.string().max(300),
      helps: z.string().max(300),
    }),
  }),
  z.object({
    kind: z.literal('text'),
    content: z.object({ text: z.string().trim().min(1).max(6000) }),
  }),
  z.object({
    kind: z.literal('csv'),
    content: z.object({
      headers: z.array(z.string().max(60)).min(2).max(30),
      rows: z.array(z.array(z.string().max(80)).max(30)).max(1000),
      mapping: z.object({
        dateColumn: z.string().max(60),
        sleepColumn: z.string().max(60).nullable(),
        loadColumn: z.string().max(60).nullable(),
        loadHigherIsHeavier: z.boolean(),
      }),
      usedRows: z.number().int().min(0).max(1000),
    }),
  }),
])

/* --------------------------------- Helpers -------------------------------- */

async function requireState(): Promise<ProfileState> {
  const state = await getCurrentState()
  if (!state) throw new Error('No profile on this device. Start onboarding first.')
  return state
}

function publicParticipants(): PublicParticipant[] {
  return PARTICIPANTS.map((p) => ({
    externalId: p.externalId,
    source: p.source,
    archetype: p.archetype,
    weeks: p.weeks.map(({ raw: _raw, ...w }) => w),
  }))
}

/** history import > baseline survey > dataset prior (demo) > none. */
function recomputePrior(state: ProfileState): void {
  const active = state.imports.filter((i) => !i.deletedAt && i.prior)
  const latestHistory = active[active.length - 1]
  if (latestHistory?.prior) {
    state.baselinePrior = {
      sleepMean: latestHistory.prior.sleepMean,
      sleepSd: latestHistory.prior.sleepSd,
      loadMean: latestHistory.prior.loadMean,
      loadSd: latestHistory.prior.loadSd,
      source: 'history',
    }
    return
  }
  if (state.baselineSurvey) {
    const p = priorFromSurvey(state.baselineSurvey)
    if (p) {
      state.baselinePrior = { ...p, source: 'survey' }
      return
    }
  }
  if (state.profile.mode === 'demo') {
    state.baselinePrior = { ...POPULATION_PRIOR, source: 'dataset' }
    return
  }
  state.baselinePrior = null
}

async function pointReplayAt(participantId: string, state: ProfileState | null): Promise<ReplaySession> {
  // Land on the latest week so Today shows the student's whole story; the Lab can replay from week 1.
  const total = getParticipant(participantId)?.weeks.length ?? 10
  const replay = await saveReplay({
    participantId,
    weekIndex: total,
    playing: false,
    speed: 1,
    updatedAt: new Date().toISOString(),
  })
  if (state && state.profile.mode === 'demo' && state.profile.demoParticipantId !== participantId) {
    state.profile.demoParticipantId = participantId
    await commitState(state)
  }
  return replay
}

/* ------------------------------- Bootstrap -------------------------------- */

export const getBootstrap = createServerFn({ method: 'GET' }).handler(async (): Promise<BootstrapData> => {
  const state = await getCurrentState()
  const replay = await getReplay()
  return {
    state,
    replay,
    participants: publicParticipants(),
    prior: POPULATION_PRIOR,
    seedMeta: SEED.dryad,
    dbMode: dbKind(),
  }
})

/* ------------------------------- Onboarding ------------------------------- */

export const onboardingStart = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      firstName: firstNameSchema,
      mode: z.enum(['own', 'demo']),
      demoParticipantId: z.string().max(20).nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const existing = await getCurrentState()
    const demoId = data.mode === 'demo' ? (getParticipant(data.demoParticipantId) ? data.demoParticipantId : null) : null
    if (data.mode === 'demo' && !demoId) throw new Error('Pick a demo student to continue.')

    let state: ProfileState
    if (existing && !existing.profile.onboardingCompletedAt) {
      state = existing
      state.profile.firstName = data.firstName
      state.profile.mode = data.mode
      state.profile.demoParticipantId = demoId
      state.onboardingStep = Math.max(2, state.onboardingStep)
    } else {
      // A fresh profile replaces whichever demo profile was on this device.
      state = newProfileState({ firstName: data.firstName, mode: data.mode, demoParticipantId: demoId, onboardingStep: 2 })
      setProfileCookie(state.profile.id)
    }
    recomputePrior(state)
    await commitState(state)
    if (data.mode === 'demo' && demoId) await pointReplayAt(demoId, state)
    return { profileId: state.profile.id, step: state.onboardingStep }
  })

export const saveBaselineSurvey = createServerFn({ method: 'POST' })
  .validator(z.object({ survey: baselineSurveySchema }))
  .handler(async ({ data }) => {
    const state = await requireState()
    state.baselineSurvey = data.survey as BaselineSurvey
    recomputePrior(state)
    if (state.onboardingStep < 3) state.onboardingStep = 3
    await commitState(state)
    return { ok: true as const, step: state.onboardingStep }
  })

export const saveBuddy = createServerFn({ method: 'POST' })
  .validator(buddySchema)
  .handler(async ({ data }) => {
    const state = await requireState()
    const buddy: Buddy = { name: data.name, contactLabel: data.contactLabel }
    state.buddy = buddy
    await commitState(state)
    return { ok: true as const, buddy }
  })

export const onboardingImport = createServerFn({ method: 'POST' })
  .validator(importSchema)
  .handler(async ({ data }) => {
    const state = await requireState()
    const result = addImportToState(state, data)
    recomputePrior(state)
    if (state.onboardingStep < 4) state.onboardingStep = 4
    await commitState(state)
    return { ok: true as const, id: result.id }
  })

export const finishOnboarding = createServerFn({ method: 'POST' }).handler(async () => {
  const state = await requireState()
  if (!state.buddy) throw new Error('Add a buddy’s name to continue.')
  state.onboardingStep = 4
  state.profile.onboardingCompletedAt = new Date().toISOString()
  await commitState(state)
  return { ok: true as const }
})

/* ---------------------------------- You ----------------------------------- */

export const updateFirstName = createServerFn({ method: 'POST' })
  .validator(z.object({ firstName: firstNameSchema }))
  .handler(async ({ data }) => {
    const state = await requireState()
    state.profile.firstName = data.firstName
    await commitState(state)
    return { ok: true as const }
  })

export const deleteMyData = createServerFn({ method: 'POST' }).handler(async () => {
  const state = await getCurrentState()
  if (state) await deleteState(state.profile.id)
  clearProfileCookies()
  return { ok: true as const }
})

/* -------------------------------- Check-in -------------------------------- */

export const saveCheckin = createServerFn({ method: 'POST' })
  .validator(z.object({ answers: answersSchema }))
  .handler(async ({ data }) => {
    const state = await requireState()
    const answers = data.answers as CheckinAnswers
    const replay = await getReplay()
    let weekIndex: number
    if (state.profile.mode === 'demo') {
      const pid = effectiveDemoParticipantId(state, replay)
      const total = getParticipant(pid)?.weeks.length ?? 10
      weekIndex = Math.max(1, Math.min(total, replay.weekIndex || total))
    } else {
      // One check-in per week: checking in again in the same Monday-to-Sunday week updates it.
      const latest = [...state.checkins].sort((a, b) => b.weekIndex - a.weekIndex)[0]
      const thisMonday = mondayOfWeek(new Date())
      weekIndex = latest && mondayOfWeek(latest.createdAt) === thisMonday ? latest.weekIndex : nextOwnWeekIndex(state)
    }
    const checkin: Checkin = {
      id: crypto.randomUUID(),
      weekIndex,
      answers,
      heaviness: heavinessFromAnswers(answers),
      examWeek: isExamAnswer(answers),
      createdAt: new Date().toISOString(),
    }
    state.checkins = state.checkins.filter((c) => c.weekIndex !== weekIndex)
    state.checkins.push(checkin)
    state.checkins.sort((a, b) => a.weekIndex - b.weekIndex)
    await commitState(state)
    return { checkin }
  })

/* --------------------------------- Nudges --------------------------------- */

export const ensureNudge = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      weekIndex: z.number().int().min(1).max(200),
      kind: nudgeKindSchema,
      text: z.string().trim().min(1).max(240),
      helper: z.string().trim().max(200).nullable(),
      day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
  )
  .handler(async ({ data }) => {
    const state = await requireState()
    const existing = state.nudges.find((n) => n.day === data.day)
    if (existing) return { nudge: existing }
    const nudge: Nudge = {
      id: crypto.randomUUID(),
      weekIndex: data.weekIndex,
      kind: data.kind as NudgeKind,
      text: data.text,
      helper: data.helper,
      shownAt: new Date().toISOString(),
      day: data.day,
      response: null,
      respondedAt: null,
    }
    state.nudges.push(nudge)
    await commitState(state)
    return { nudge }
  })

export const respondNudge = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid(), response: z.enum(['done', 'not_today']) }))
  .handler(async ({ data }) => {
    const state = await requireState()
    const n = state.nudges.find((x) => x.id === data.id)
    if (!n) throw new Error('That nudge is no longer here.')
    n.response = data.response
    n.respondedAt = new Date().toISOString()
    await commitState(state)
    return { ok: true as const }
  })

export const dismissPrompt = createServerFn({ method: 'POST' })
  .validator(z.object({ weekIndex: z.number().int().min(1).max(200), drift: z.number().min(0).max(1) }))
  .handler(async ({ data }) => {
    const state = await requireState()
    state.promptDismissedAt = new Date().toISOString()
    state.promptDismissedDrift = data.drift
    state.promptDismissedWeek = data.weekIndex
    await commitState(state)
    return { ok: true as const }
  })

/* --------------------------------- Replay --------------------------------- */

export const replayCommand = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      action: z.enum(['select', 'play', 'pause', 'step', 'jump', 'speed', 'reset']),
      participantId: z.string().max(20).optional(),
      weekIndex: z.number().int().min(1).max(200).optional(),
      speed: z.union([z.literal(1), z.literal(2), z.literal(4)]).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const state = await getCurrentState()
    const current = await getReplay()
    const pid = data.participantId ?? current.participantId ?? DEFAULT_PARTICIPANT_ID
    const participant = getParticipant(pid) ?? getParticipant(DEFAULT_PARTICIPANT_ID)!
    const total = participant.weeks.length
    let next: ReplaySession = { ...current, participantId: participant.externalId }

    switch (data.action) {
      case 'select':
        next = { ...next, weekIndex: 1, playing: false }
        break
      case 'play':
        next = { ...next, playing: true, weekIndex: current.weekIndex >= total ? 1 : Math.max(1, current.weekIndex) }
        break
      case 'pause':
        next = { ...next, playing: false }
        break
      case 'step': {
        const week = Math.min(total, Math.max(1, current.weekIndex) + 1)
        next = { ...next, weekIndex: week, playing: week >= total ? false : current.playing }
        break
      }
      case 'jump':
        next = { ...next, weekIndex: Math.max(1, Math.min(total, data.weekIndex ?? 1)), playing: false }
        break
      case 'speed':
        next = { ...next, speed: data.speed ?? 1 }
        break
      case 'reset':
        next = { ...next, weekIndex: 1, playing: false, speed: 1 }
        break
    }

    const saved = await saveReplay(next)
    if (state && state.profile.mode === 'demo' && state.profile.demoParticipantId !== participant.externalId) {
      state.profile.demoParticipantId = participant.externalId
      await commitState(state)
    }
    return { replay: saved, totalWeeks: total, participantId: participant.externalId }
  })

/* --------------------------- Prep card / consent --------------------------- */

export const savePrepNote = createServerFn({ method: 'POST' })
  .validator(z.object({ note: z.string().max(1500) }))
  .handler(async ({ data }) => {
    const state = await requireState()
    state.prepNote = data.note
    await commitState(state)
    return { ok: true as const }
  })

export const addConsent = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      items: z.array(consentItemSchema).min(1).max(4),
      recipientLabel: z.string().trim().min(1).max(80),
    }),
  )
  .handler(async ({ data }) => {
    const state = await requireState()
    const consent: Consent = {
      id: crypto.randomUUID(),
      items: [...new Set(data.items)] as ConsentItem[],
      recipientLabel: data.recipientLabel,
      grantedAt: new Date().toISOString(),
      revokedAt: null,
    }
    state.consents.unshift(consent)
    await commitState(state)
    return { consent }
  })

export const revokeConsent = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const state = await requireState()
    const c = state.consents.find((x) => x.id === data.id)
    if (!c) throw new Error('That entry is no longer in your ledger.')
    if (!c.revokedAt) c.revokedAt = new Date().toISOString()
    await commitState(state)
    return { ok: true as const }
  })

/* ------------------------------ My history -------------------------------- */

function addImportToState(
  state: ProfileState,
  data: z.infer<typeof importSchema>,
): { id: string; prior: ImportedHistory['prior'] } {
  let prior: ImportedHistory['prior'] = null
  let effectNote: string | null = null
  if (data.kind === 'form') {
    prior = priorFromForm(data.content)
    effectNote = 'Sets your starting usual until your own check-ins take over.'
  } else if (data.kind === 'csv') {
    const c = data.content as HistoryCsvContent
    prior = priorFromCsvLog(c.headers, c.rows, c.mapping)
    if (!prior) throw new Error('Need at least 3 rows with a date to make a baseline. Check the column choice and try again.')
    effectNote = 'Sets your starting usual until your own check-ins take over.'
  } else {
    effectNote = 'Kept word for word, shown only to you.'
  }
  const imp: ImportedHistory = {
    id: crypto.randomUUID(),
    kind: data.kind,
    content: data.content as ImportedContent,
    label: importPreview(data.kind, data.content),
    createdAt: new Date().toISOString(),
    deletedAt: null,
    prior,
  }
  state.imports.push(imp)
  void effectNote
  return { id: imp.id, prior }
}

export const addImport = createServerFn({ method: 'POST' })
  .validator(importSchema)
  .handler(async ({ data }) => {
    const state = await requireState()
    const res = addImportToState(state, data)
    recomputePrior(state)
    await commitState(state)
    return { ok: true as const, id: res.id }
  })

export const deleteImport = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const state = await requireState()
    const imp = state.imports.find((i) => i.id === data.id)
    if (!imp) throw new Error('That entry is no longer in your history.')
    imp.deletedAt = new Date().toISOString()
    recomputePrior(state)
    await commitState(state)
    return { ok: true as const }
  })

/** Used by the CSV picker step: parse pasted text on the server not needed, but kept for symmetry. */
export const parseHistoryCsv = createServerFn({ method: 'POST' })
  .validator(z.object({ text: z.string().max(100_000) }))
  .handler(async ({ data }) => {
    const parsed = parseLogCsv(data.text)
    if (!parsed) throw new Error('Couldn’t read that as a CSV. Use a header row and comma-separated values.')
    return parsed
  })


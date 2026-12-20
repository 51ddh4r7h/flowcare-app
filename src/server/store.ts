/**
 * Profile state store.
 *
 * - With DATABASE_URL set: Postgres through Drizzle (src/server/persistence.ts), with a small
 *   in-process cache in front.
 * - Without DATABASE_URL: in-process store mirrored into chunked cookies (fc_snap_0..n) so a
 *   serverless demo still keeps check-ins, buddy, ledger and imports across cold starts.
 *
 * A demo profile id lives in the `fc_profile` cookie (set on first onboarding step).
 */
import { deleteCookie, getCookie, setCookie } from '@tanstack/react-start/server'
import { DEFAULT_PARTICIPANT_ID, POPULATION_PRIOR, SEED } from '~/lib/seed-data'
import type { ProfileState, ReplaySession } from '~/lib/types'
import { hasDatabase, UUID_RE } from './db'
import { dbDeleteState, dbLoadReplay, dbLoadState, dbSaveReplay, dbSaveState } from './persistence'

const PROFILE_COOKIE = 'fc_profile'
const SNAP_PREFIX = 'fc_snap_'
const SNAP_COUNT = 'fc_snap_n'
const SNAP_MAX = 3400
const YEAR = 60 * 60 * 24 * 365

type StoreGlobal = {
  __fcStates?: Map<string, ProfileState>
  __fcReplay?: ReplaySession | null
  __fcLastCursor?: { participantId: string | null; weekIndex: number }
}
const g = globalThis as unknown as StoreGlobal

function memory(): Map<string, ProfileState> {
  if (!g.__fcStates) g.__fcStates = new Map()
  return g.__fcStates
}

const cookieOpts = { path: '/', sameSite: 'lax' as const, maxAge: YEAR }

function encodeSnapshot(state: ProfileState): string {
  return Buffer.from(JSON.stringify(state), 'utf8').toString('base64url')
}

function decodeSnapshot(encoded: string): ProfileState | null {
  try {
    const json = Buffer.from(encoded, 'base64url').toString('utf8')
    const parsed = JSON.parse(json) as ProfileState
    if (!parsed || typeof parsed !== 'object' || !parsed.profile || !UUID_RE.test(parsed.profile.id)) return null
    if (!Array.isArray(parsed.checkins)) parsed.checkins = []
    if (!Array.isArray(parsed.consents)) parsed.consents = []
    if (!Array.isArray(parsed.nudges)) parsed.nudges = []
    if (!Array.isArray(parsed.imports)) parsed.imports = []
    if (typeof parsed.onboardingStep !== 'number') parsed.onboardingStep = parsed.profile.onboardingCompletedAt ? 4 : 1
    if (typeof parsed.prepNote !== 'string') parsed.prepNote = ''
    return parsed
  } catch {
    return null
  }
}

function readSnapshotCookie(): ProfileState | null {
  const count = Number(getCookie(SNAP_COUNT) ?? 0)
  if (!count || count < 1) return null
  let encoded = ''
  for (let i = 0; i < count; i++) {
    const part = getCookie(`${SNAP_PREFIX}${i}`)
    if (!part) return null
    encoded += part
  }
  return decodeSnapshot(encoded)
}

function writeSnapshotCookie(state: ProfileState) {
  const prevCount = Number(getCookie(SNAP_COUNT) ?? 0)
  const encoded = encodeSnapshot(state)
  const chunks: string[] = []
  for (let i = 0; i < encoded.length; i += SNAP_MAX) chunks.push(encoded.slice(i, i + SNAP_MAX))
  chunks.forEach((chunk, i) => setCookie(`${SNAP_PREFIX}${i}`, chunk, cookieOpts))
  setCookie(SNAP_COUNT, String(chunks.length), cookieOpts)
  for (let i = chunks.length; i < prevCount; i++) deleteCookie(`${SNAP_PREFIX}${i}`, { path: '/' })
}

export function setProfileCookie(profileId: string) {
  setCookie(PROFILE_COOKIE, profileId, cookieOpts)
}

export function clearProfileCookies() {
  const prevCount = Number(getCookie(SNAP_COUNT) ?? 0)
  deleteCookie(PROFILE_COOKIE, { path: '/' })
  deleteCookie(SNAP_COUNT, { path: '/' })
  for (let i = 0; i < Math.max(prevCount, 1); i++) deleteCookie(`${SNAP_PREFIX}${i}`, { path: '/' })
}

export function getProfileId(): string | null {
  const id = getCookie(PROFILE_COOKIE)
  return id && UUID_RE.test(id) ? id : null
}

export async function getState(profileId: string | null): Promise<ProfileState | null> {
  if (!profileId || !UUID_RE.test(profileId)) return null
  const cache = memory()
  const cached = cache.get(profileId)
  if (cached) return cached

  let state: ProfileState | null = null
  if (hasDatabase()) {
    state = await dbLoadState(profileId)
  } else {
    const snap = readSnapshotCookie()
    if (snap && snap.profile.id === profileId) state = snap
  }
  if (state) cache.set(profileId, state)
  return state
}

export async function getCurrentState(): Promise<ProfileState | null> {
  const id = getProfileId()
  if (!id) return null
  const state = await getState(id)
  if (!state) {
    clearProfileCookies()
    return null
  }
  return state
}

export async function commitState(state: ProfileState): Promise<void> {
  memory().set(state.profile.id, state)
  if (hasDatabase()) {
    await dbSaveState(state)
  } else {
    writeSnapshotCookie(state)
  }
}

export async function deleteState(profileId: string): Promise<void> {
  memory().delete(profileId)
  if (hasDatabase()) await dbDeleteState(profileId)
  clearProfileCookies()
}

export function newProfileState(opts: {
  firstName: string
  mode: 'own' | 'demo'
  demoParticipantId: string | null
  onboardingStep: number
}): ProfileState {
  const now = new Date().toISOString()
  const datasetPrior =
    opts.mode === 'demo'
      ? { ...POPULATION_PRIOR, source: 'dataset' as const }
      : {
          sleepMean: POPULATION_PRIOR.sleepMean,
          sleepSd: POPULATION_PRIOR.sleepSd,
          loadMean: POPULATION_PRIOR.loadMean,
          loadSd: POPULATION_PRIOR.loadSd,
          source: 'dataset' as const,
        }
  return {
    profile: {
      id: crypto.randomUUID(),
      firstName: opts.firstName,
      mode: opts.mode,
      demoParticipantId: opts.demoParticipantId,
      onboardingCompletedAt: null,
      createdAt: now,
    },
    onboardingStep: opts.onboardingStep,
    buddy: null,
    baselineSurvey: null,
    baselinePrior: opts.mode === 'demo' ? datasetPrior : null,
    imports: [],
    checkins: [],
    consents: [],
    nudges: [],
    prepNote: '',
    promptDismissedAt: null,
    promptDismissedDrift: null,
    promptDismissedWeek: null,
  }
}

/* ---------------------------------- Replay ---------------------------------- */

function defaultReplay(): ReplaySession {
  return {
    participantId: DEFAULT_PARTICIPANT_ID,
    weekIndex: 1,
    playing: false,
    speed: 1,
    updatedAt: new Date().toISOString(),
  }
}

export async function getReplay(): Promise<ReplaySession> {
  if (g.__fcReplay) return g.__fcReplay
  if (hasDatabase()) {
    const row = await dbLoadReplay()
    if (row && row.participantId) {
      g.__fcReplay = row
      return row
    }
  }
  g.__fcReplay = defaultReplay()
  return g.__fcReplay
}

export async function saveReplay(session: ReplaySession): Promise<ReplaySession> {
  const next = { ...session, updatedAt: new Date().toISOString() }
  g.__fcReplay = next
  if (hasDatabase()) await dbSaveReplay(next)
  return next
}

export const SEED_META = SEED

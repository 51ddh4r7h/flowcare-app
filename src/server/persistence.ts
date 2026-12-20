/**
 * Postgres load / save for one profile's state, using the Drizzle schema in src/lib/db/schema.ts.
 * Child tables are replaced as a set for the profile on save (POC scale: a handful of rows).
 */
import { and, asc, desc, eq } from 'drizzle-orm'
import * as t from '~/lib/db/schema'
import type {
  BaselineSurvey,
  Buddy,
  Checkin,
  CheckinAnswers,
  Consent,
  ConsentItem,
  ImportedHistory,
  Nudge,
  NudgeKind,
  Prior,
  Profile,
  ProfileState,
  ReplaySession,
} from '~/lib/types'
import { getDb, UUID_RE } from './db'

export const LIVE_REPLAY_ID = '00000000-0000-4000-8000-000000000001'

export async function dbLoadState(profileId: string): Promise<ProfileState | null> {
  const db = getDb()
  if (!db || !UUID_RE.test(profileId)) return null

  const [p] = await db.select().from(t.profiles).where(eq(t.profiles.id, profileId)).limit(1)
  if (!p) return null

  const [buddyRow] = await db.select().from(t.buddies).where(eq(t.buddies.profileId, profileId)).limit(1)
  const [priorRow] = await db
    .select()
    .from(t.baselinePrior)
    .where(eq(t.baselinePrior.profileId, profileId))
    .orderBy(desc(t.baselinePrior.createdAt))
    .limit(1)
  const importRows = await db
    .select()
    .from(t.importedHistory)
    .where(eq(t.importedHistory.profileId, profileId))
    .orderBy(asc(t.importedHistory.createdAt))
  const checkinRows = await db
    .select()
    .from(t.checkins)
    .where(eq(t.checkins.profileId, profileId))
    .orderBy(asc(t.checkins.weekIndex))
  const consentRows = await db
    .select()
    .from(t.consents)
    .where(eq(t.consents.profileId, profileId))
    .orderBy(desc(t.consents.grantedAt))
  const nudgeRows = await db
    .select()
    .from(t.nudges)
    .where(eq(t.nudges.profileId, profileId))
    .orderBy(asc(t.nudges.shownAt))

  const profile: Profile = {
    id: p.id,
    firstName: p.firstName,
    mode: p.mode,
    demoParticipantId: p.demoParticipantId,
    onboardingCompletedAt: p.onboardingCompletedAt ? p.onboardingCompletedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
  }

  const buddy: Buddy | null = buddyRow ? { name: buddyRow.name, contactLabel: buddyRow.contactLabel } : null

  const baselinePrior: ProfileState['baselinePrior'] = priorRow
    ? {
        sleepMean: priorRow.sleepMean,
        sleepSd: priorRow.sleepSd,
        loadMean: priorRow.loadMean,
        loadSd: priorRow.loadSd,
        source: priorRow.source,
      }
    : null

  const imports: ImportedHistory[] = importRows.map((r) => ({
    id: r.id,
    kind: r.kind,
    content: r.content as ImportedHistory['content'],
    label: r.label,
    createdAt: r.createdAt.toISOString(),
    deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
    prior: (r.prior as ImportedHistory['prior']) ?? null,
  }))

  const checkins: Checkin[] = checkinRows.map((r) => ({
    id: r.id,
    weekIndex: r.weekIndex,
    answers: r.answers as CheckinAnswers,
    heaviness: r.heaviness,
    examWeek: r.examWeek,
    createdAt: r.createdAt.toISOString(),
  }))

  const consents: Consent[] = consentRows.map((r) => ({
    id: r.id,
    items: (Array.isArray(r.items) ? r.items : []) as ConsentItem[],
    recipientLabel: r.recipientLabel,
    grantedAt: r.grantedAt.toISOString(),
    revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
  }))

  const nudges: Nudge[] = nudgeRows.map((r) => ({
    id: r.id,
    weekIndex: r.weekIndex,
    kind: r.kind as NudgeKind,
    text: r.text,
    helper: r.helper,
    shownAt: r.shownAt.toISOString(),
    day: r.day,
    response: r.response ?? null,
    respondedAt: r.respondedAt ? r.respondedAt.toISOString() : null,
  }))

  return {
    profile,
    onboardingStep: p.onboardingStep ?? 1,
    buddy,
    baselineSurvey: (p.baselineSurvey as BaselineSurvey | null) ?? null,
    baselinePrior,
    imports,
    checkins,
    consents,
    nudges,
    prepNote: p.prepNote ?? '',
    promptDismissedAt: p.promptDismissedAt ? p.promptDismissedAt.toISOString() : null,
    promptDismissedDrift: p.promptDismissedDrift ?? null,
    promptDismissedWeek: p.promptDismissedWeek ?? null,
  }
}

export async function dbSaveState(state: ProfileState): Promise<void> {
  const db = getDb()
  if (!db) return
  const pid = state.profile.id
  if (!UUID_RE.test(pid)) return

  await db.transaction(async (tx) => {
    const profileValues = {
      firstName: state.profile.firstName,
      mode: state.profile.mode,
      demoParticipantId: state.profile.demoParticipantId,
      onboardingStep: state.onboardingStep,
      onboardingCompletedAt: state.profile.onboardingCompletedAt ? new Date(state.profile.onboardingCompletedAt) : null,
      baselineSurvey: state.baselineSurvey,
      prepNote: state.prepNote,
      promptDismissedAt: state.promptDismissedAt ? new Date(state.promptDismissedAt) : null,
      promptDismissedDrift: state.promptDismissedDrift,
      promptDismissedWeek: state.promptDismissedWeek,
    }
    await tx
      .insert(t.profiles)
      .values({
        id: pid,
        createdAt: new Date(state.profile.createdAt),
        ...profileValues,
      })
      .onConflictDoUpdate({
        target: t.profiles.id,
        set: profileValues,
      })

    await tx.delete(t.buddies).where(eq(t.buddies.profileId, pid))
    if (state.buddy) {
      await tx.insert(t.buddies).values({ profileId: pid, name: state.buddy.name, contactLabel: state.buddy.contactLabel })
    }

    await tx.delete(t.baselinePrior).where(eq(t.baselinePrior.profileId, pid))
    if (state.baselinePrior) {
      const pr: Prior & { source: string } = state.baselinePrior
      await tx.insert(t.baselinePrior).values({
        profileId: pid,
        sleepMean: pr.sleepMean,
        sleepSd: pr.sleepSd,
        loadMean: pr.loadMean,
        loadSd: pr.loadSd,
        source: state.baselinePrior.source,
      })
    }

    await tx.delete(t.importedHistory).where(eq(t.importedHistory.profileId, pid))
    if (state.imports.length) {
      await tx.insert(t.importedHistory).values(
        state.imports.map((imp) => ({
          id: imp.id,
          createdAt: new Date(imp.createdAt),
          profileId: pid,
          kind: imp.kind,
          content: imp.content,
          deletedAt: imp.deletedAt ? new Date(imp.deletedAt) : null,
          label: imp.label,
          prior: imp.prior ?? null,
        })),
      )
    }

    await tx.delete(t.checkins).where(eq(t.checkins.profileId, pid))
    if (state.checkins.length) {
      await tx.insert(t.checkins).values(
        state.checkins.map((c) => ({
          id: c.id,
          createdAt: new Date(c.createdAt),
          profileId: pid,
          weekIndex: c.weekIndex,
          answers: c.answers,
          heaviness: c.heaviness,
          examWeek: c.examWeek,
        })),
      )
    }

    await tx.delete(t.consents).where(eq(t.consents.profileId, pid))
    if (state.consents.length) {
      await tx.insert(t.consents).values(
        state.consents.map((c) => ({
          id: c.id,
          createdAt: new Date(c.grantedAt),
          profileId: pid,
          items: c.items,
          recipientLabel: c.recipientLabel,
          grantedAt: new Date(c.grantedAt),
          revokedAt: c.revokedAt ? new Date(c.revokedAt) : null,
        })),
      )
    }

    await tx.delete(t.nudges).where(eq(t.nudges.profileId, pid))
    if (state.nudges.length) {
      await tx.insert(t.nudges).values(
        state.nudges.map((n) => ({
          id: n.id,
          createdAt: new Date(n.shownAt),
          profileId: pid,
          weekIndex: n.weekIndex,
          kind: n.kind,
          shownAt: new Date(n.shownAt),
          response: n.response,
          text: n.text,
          helper: n.helper,
          day: n.day,
          respondedAt: n.respondedAt ? new Date(n.respondedAt) : null,
        })),
      )
    }
  })
}

export async function dbDeleteState(profileId: string): Promise<void> {
  const db = getDb()
  if (!db || !UUID_RE.test(profileId)) return
  await db.transaction(async (tx) => {
    await tx.delete(t.buddies).where(eq(t.buddies.profileId, profileId))
    await tx.delete(t.baselinePrior).where(eq(t.baselinePrior.profileId, profileId))
    await tx.delete(t.importedHistory).where(eq(t.importedHistory.profileId, profileId))
    await tx.delete(t.checkins).where(eq(t.checkins.profileId, profileId))
    await tx.delete(t.consents).where(eq(t.consents.profileId, profileId))
    await tx.delete(t.nudges).where(eq(t.nudges.profileId, profileId))
    await tx.delete(t.driftEvents).where(eq(t.driftEvents.profileId, profileId))
    await tx.delete(t.profiles).where(eq(t.profiles.id, profileId))
  })
}

export async function dbLoadReplay(): Promise<ReplaySession | null> {
  const db = getDb()
  if (!db) return null
  const [row] = await db.select().from(t.replaySessions).where(eq(t.replaySessions.id, LIVE_REPLAY_ID)).limit(1)
  if (!row) return null
  return {
    participantId: row.participantId,
    weekIndex: row.weekIndex,
    playing: row.playing,
    speed: (row.speed === 2 || row.speed === 4 ? row.speed : 1) as 1 | 2 | 4,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function dbSaveReplay(session: ReplaySession): Promise<void> {
  const db = getDb()
  if (!db) return
  const values = {
    participantId: session.participantId,
    weekIndex: session.weekIndex,
    playing: session.playing,
    speed: session.speed,
    updatedAt: new Date(session.updatedAt),
  }
  await db
    .insert(t.replaySessions)
    .values({ id: LIVE_REPLAY_ID, ...values })
    .onConflictDoUpdate({ target: t.replaySessions.id, set: values })
}

export { and }

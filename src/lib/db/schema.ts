/**
 * Drizzle schema for the hosted Postgres database (Neon / Supabase / any Postgres).
 * snake_case names, every table has id and created_at.
 *
 * Tables and columns follow section 14 of the spec. A few additive columns exist where the app
 * needs to persist POC-only state (onboarding progress, the prep-card note, nudge text and day,
 * imported-history labels and priors); they are marked "additive".
 */
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

const id = () => uuid('id').primaryKey().defaultRandom()
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

export const profiles = pgTable('profiles', {
  id: id(),
  createdAt: createdAt(),
  firstName: text('first_name').notNull(),
  mode: text('mode', { enum: ['own', 'demo'] }).notNull(),
  demoParticipantId: text('demo_participant_id'),
  // additive
  onboardingStep: integer('onboarding_step').notNull().default(1),
  onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
  baselineSurvey: jsonb('baseline_survey'),
  prepNote: text('prep_note').notNull().default(''),
  promptDismissedAt: timestamp('prompt_dismissed_at', { withTimezone: true }),
  promptDismissedDrift: real('prompt_dismissed_drift'),
  promptDismissedWeek: integer('prompt_dismissed_week'),
})

export const participants = pgTable(
  'participants',
  {
    id: id(),
    createdAt: createdAt(),
    externalId: text('external_id').notNull(),
    source: text('source', { enum: ['dryad', 'synthetic'] }).notNull(),
    archetype: text('archetype', { enum: ['steady', 'exam_spike', 'slow_decline'] }),
  },
  (t) => [uniqueIndex('participants_external_id_idx').on(t.externalId)],
)

export const participantWeeks = pgTable('participant_weeks', {
  id: id(),
  createdAt: createdAt(),
  /** participants.external_id (text so synthetic and dataset ids work the same way). */
  participantId: text('participant_id').notNull(),
  weekIndex: integer('week_index').notNull(),
  sleep: real('sleep').notNull(),
  load: real('load').notNull(),
  examWeek: boolean('exam_week').notNull(),
  raw: jsonb('raw').notNull(),
  // additive: values the UI shows without recomputing from raw
  sleepHours: real('sleep_hours'),
  sleepQuality: integer('sleep_quality'),
  sleepAmount: integer('sleep_amount'),
})

export const checkins = pgTable('checkins', {
  id: id(),
  createdAt: createdAt(),
  profileId: uuid('profile_id').notNull(),
  weekIndex: integer('week_index').notNull(),
  answers: jsonb('answers').notNull(),
  heaviness: real('heaviness').notNull(),
  examWeek: boolean('exam_week').notNull(),
})

export const baselinePrior = pgTable('baseline_prior', {
  id: id(),
  createdAt: createdAt(),
  profileId: uuid('profile_id').notNull(),
  sleepMean: real('sleep_mean').notNull(),
  sleepSd: real('sleep_sd').notNull(),
  loadMean: real('load_mean').notNull(),
  loadSd: real('load_sd').notNull(),
  source: text('source', { enum: ['survey', 'history', 'dataset'] }).notNull(),
})

export const importedHistory = pgTable('imported_history', {
  id: id(),
  createdAt: createdAt(),
  profileId: uuid('profile_id').notNull(),
  kind: text('kind', { enum: ['form', 'text', 'csv'] }).notNull(),
  content: jsonb('content').notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  // additive
  label: text('label').notNull().default(''),
  prior: jsonb('prior'),
})

export const driftEvents = pgTable('drift_events', {
  id: id(),
  createdAt: createdAt(),
  profileId: uuid('profile_id').notNull(),
  weekIndex: integer('week_index').notNull(),
  drift: real('drift').notNull(),
  state: text('state').notNull(),
  reason: text('reason').notNull(),
})

export const nudges = pgTable('nudges', {
  id: id(),
  createdAt: createdAt(),
  profileId: uuid('profile_id').notNull(),
  weekIndex: integer('week_index').notNull(),
  kind: text('kind').notNull(),
  shownAt: timestamp('shown_at', { withTimezone: true }).notNull().defaultNow(),
  response: text('response', { enum: ['done', 'not_today'] }),
  // additive
  text: text('text').notNull().default(''),
  helper: text('helper'),
  day: text('day').notNull().default(''),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
})

export const buddies = pgTable('buddies', {
  id: id(),
  createdAt: createdAt(),
  profileId: uuid('profile_id').notNull(),
  name: text('name').notNull(),
  contactLabel: text('contact_label').notNull().default(''),
})

export const consents = pgTable('consents', {
  id: id(),
  createdAt: createdAt(),
  profileId: uuid('profile_id').notNull(),
  items: jsonb('items').notNull(),
  recipientLabel: text('recipient_label').notNull(),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
})

export const replaySessions = pgTable('replay_sessions', {
  id: id(),
  createdAt: createdAt(),
  participantId: text('participant_id'),
  weekIndex: integer('week_index').notNull().default(1),
  playing: boolean('playing').notNull().default(false),
  speed: integer('speed').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

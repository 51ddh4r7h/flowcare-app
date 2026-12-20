/**
 * Seed the hosted Postgres database with the synthetic participants and their weeks.
 * Only `participants` and `participant_weeks` are seeded; no profiles, check-ins or events.
 *
 *   DATABASE_URL=postgres://... npm run db:migrate
 *   DATABASE_URL=postgres://... npm run db:seed
 */
import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { inArray } from 'drizzle-orm'
import { getDb, hasDatabase } from '../src/server/db'
import { participants, participantWeeks } from '../src/lib/db/schema'
import { PARTICIPANTS, SEED } from '../src/lib/seed-data'

// Real environment variables win; otherwise read the same local files the app and drizzle-kit use.
for (const file of ['.env.local', '.env']) {
  if (!existsSync(file)) continue
  try {
    loadEnvFile(file)
  } catch {
    // Ignore a malformed local file.
  }
}

async function main() {
  if (!hasDatabase()) {
    console.error('DATABASE_URL is not set. Add it to .env.local or .env, then run this again.')
    process.exit(1)
  }
  const db = getDb()
  if (!db) throw new Error('Could not open the database connection.')

  const ids = PARTICIPANTS.map((p) => p.externalId)

  await db.transaction(async (tx) => {
    await tx.delete(participantWeeks).where(inArray(participantWeeks.participantId, ids))
    await tx.delete(participants).where(inArray(participants.externalId, ids))

    await tx.insert(participants).values(
      PARTICIPANTS.map((p) => ({
        externalId: p.externalId,
        source: p.source,
        archetype: p.archetype,
      })),
    )

    const weekRows = PARTICIPANTS.flatMap((p) =>
      p.weeks.map((w) => ({
        participantId: p.externalId,
        weekIndex: w.weekIndex,
        sleep: w.sleep,
        load: w.load,
        examWeek: w.examWeek,
        sleepHours: w.sleepHours,
        sleepQuality: w.sleepQuality,
        sleepAmount: w.sleepAmount,
        raw: w.raw,
      })),
    )

    // Insert in chunks so one statement stays well under the parameter limit.
    for (let i = 0; i < weekRows.length; i += 60) {
      await tx.insert(participantWeeks).values(weekRows.slice(i, i + 60))
    }
  })

  const weekCount = PARTICIPANTS.reduce((n, p) => n + p.weeks.length, 0)
  console.log(
    `Seeded ${PARTICIPANTS.length} participants and ${weekCount} participant weeks (seed ${SEED.seed}, source: synthetic fallback).`,
  )
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })

/**
 * Builds the deterministic synthetic participants and the seed file the app ships with.
 *
 * Reads data/survey_syn_5.csv only to derive the population prior (sleep and load means/SDs),
 * then writes:
 *   - src/generated/seed.json          (imported by the app and the seed script)
 *   - data/synthetic-participants.json (same participants, for inspection)
 *
 * Run: npm run synthesize   (fixed seed, safe to re-run: output is byte-identical)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseCsv } from '../src/lib/csv'
import { deriveLoad, deriveSleep, toNumber } from '../src/lib/signals'
import { SYNTHETIC_SEED, generateSyntheticParticipants } from '../src/lib/synth'
import type { SeedFile } from '../src/lib/types'

const ROOT = process.cwd()
const csv = readFileSync(resolve(ROOT, 'data/survey_syn_5.csv'), 'utf8')
const table = parseCsv(csv)
const headers = table[0]
const rows = table.slice(1)
const idx = (name: string) => headers.indexOf(name)

const sleepCols = {
  quality: idx('F1_Sleep_sleepquality'),
  amount: idx('F1_Sleep_sleepamount'),
  hours: idx('F1_Sleep_sleephours'),
}
const loadCols = {
  academic: idx('F1_Stress_stressacademic'),
  paper: idx('F1_Stress_stresspaper'),
  event: idx('F1_Stress_stressevent'),
}

const sleeps: number[] = []
const loads: number[] = []
const weekValues = new Set<number>()
const weekIdx = idx('week')

for (const r of rows) {
  const s = deriveSleep({
    quality: sleepCols.quality >= 0 ? r[sleepCols.quality] : null,
    amount: sleepCols.amount >= 0 ? r[sleepCols.amount] : null,
    hours: sleepCols.hours >= 0 ? r[sleepCols.hours] : null,
  })
  if (s !== null) sleeps.push(s)
  const l = deriveLoad({
    academic: loadCols.academic >= 0 ? r[loadCols.academic] : null,
    paper: loadCols.paper >= 0 ? r[loadCols.paper] : null,
    event: loadCols.event >= 0 ? r[loadCols.event] : null,
  })
  if (l !== null) loads.push(l)
  const w = weekIdx >= 0 ? toNumber(r[weekIdx]) : null
  if (w !== null) weekValues.add(w)
}

function meanSd(values: number[]) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length)
  return { mean: Math.round(mean * 10000) / 10000, sd: Math.round(sd * 10000) / 10000 }
}

const sleepStats = meanSd(sleeps)
const loadStats = meanSd(loads)

const idLike = headers.filter((h) => /(^|_)(record|participant|subject|pid|user|respondent|id)(_|$)/i.test(h))

const participants = generateSyntheticParticipants()

const seed: SeedFile = {
  generatedBy: 'scripts/synthesize.ts',
  seed: SYNTHETIC_SEED,
  dryad: {
    file: 'survey_syn_5.csv',
    doi: '10.5061/dryad.zgmsbcct8',
    mirror: 'https://github.com/mghasemizade/lemurs_dp',
    rows: rows.length,
    columns: headers.length,
    weeks: [...weekValues].sort((a, b) => a - b),
    hasParticipantId: idLike.length > 0,
    note:
      'Differentially private synthetic weekly survey (AIM, ε = 5). One row is one weekly response; the file has no participant identifier, so rows cannot be linked across weeks.',
  },
  populationPrior: {
    sleepMean: sleepStats.mean,
    sleepSd: sleepStats.sd,
    loadMean: loadStats.mean,
    loadSd: loadStats.sd,
    nSleep: sleeps.length,
    nLoad: loads.length,
  },
  participants,
}

const outPaths = [resolve(ROOT, 'src/generated/seed.json'), resolve(ROOT, 'data/synthetic-participants.json')]
for (const p of outPaths) {
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, JSON.stringify(seed, null, 2) + '\n')
}

console.log(`Dryad rows read: ${rows.length}; sleep n=${sleeps.length} mean=${sleepStats.mean} sd=${sleepStats.sd}`)
console.log(`load n=${loads.length} mean=${loadStats.mean} sd=${loadStats.sd}`)
console.log(`synthetic participants: ${participants.length} (seed ${SYNTHETIC_SEED})`)
for (const p of participants) {
  console.log(`  ${p.externalId}  ${p.archetype}  weeks=${p.weeks.length}  exams=${p.weeks.filter((w) => w.examWeek).map((w) => w.weekIndex).join(',') || 'none'}`)
}
console.log('wrote src/generated/seed.json and data/synthetic-participants.json')

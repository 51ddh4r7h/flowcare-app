/**
 * Inspects data/survey_syn_5.csv (the Dryad synthetic weekly survey file) and prints:
 * headers, row count, participant identifier(s), weeks per participant, null rates,
 * key value distributions and the derived signal summary.
 *
 * Run: npm run inspect:dataset
 */
import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseCsv } from '../src/lib/csv'
import { deriveExam, deriveLoad, deriveSleep, toNumber } from '../src/lib/signals'

const FILE = resolve(process.cwd(), 'data/survey_syn_5.csv')
const raw = readFileSync(FILE, 'utf8')
const table = parseCsv(raw)
const headers = table[0]
const rows = table.slice(1)

const idx = (name: string) => headers.indexOf(name)
const col = (row: string[], name: string) => {
  const i = idx(name)
  return i === -1 ? null : row[i]
}

function pct(n: number, d: number) {
  return d === 0 ? '0.0%' : `${((n / d) * 100).toFixed(1)}%`
}
function isNull(v: string | null | undefined) {
  return v === null || v === undefined || v.trim() === '' || v === 'N/A' || v === 'NA'
}
function meanSd(values: number[]) {
  if (values.length === 0) return { n: 0, mean: 0, sd: 0 }
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length)
  return { n: values.length, mean, sd }
}
function histogram(values: Array<string | number>) {
  const counts = new Map<string, number>()
  for (const v of values) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1)
  return [...counts.entries()]
    .sort((a, b) => Number(a[0]) - Number(b[0]) || a[0].localeCompare(b[0]))
    .map(([k, c]) => `${k || '(empty)'}: ${c}`)
    .join(', ')
}

const line = (title: string) => console.log(`\n=== ${title} ===`)

console.log('FlowCare dataset inspection')
console.log(`file: data/survey_syn_5.csv (${statSync(FILE).size.toLocaleString('en-IN')} bytes)`)

line('Shape')
console.log(`rows: ${rows.length}`)
console.log(`columns: ${headers.length}`)
const jagged = rows.filter((r) => r.length !== headers.length).length
console.log(`rows with a different cell count: ${jagged}`)

line('Headers')
headers.forEach((h, i) => console.log(`${String(i + 1).padStart(3, ' ')}. ${h}`))

line('Participant identifier')
const idLike = headers.filter((h) => /(^|_)(record|participant|subject|pid|user|respondent|id)(_|$)/i.test(h))
console.log(
  idLike.length === 0
    ? 'No participant identifier column found. (The Dryad README names `record_id`, but it is not in this file.)'
    : `Identifier-like columns: ${idLike.join(', ')}`,
)
console.log('Consequence: rows cannot be linked into per-participant week series.')

line('Weeks per participant')
const weekIdx = idx('week')
console.log('weeks per participant: not computable (no participant identifier)')
if (weekIdx === -1) {
  console.log('`week` column: missing')
} else {
  const weekVals = rows.map((r) => r[weekIdx])
  console.log(`\`week\` column: index ${weekIdx + 1}, null ${pct(weekVals.filter(isNull).length, rows.length)}`)
  console.log(`week distribution: ${histogram(weekVals.map((v) => (isNull(v) ? 'empty' : String(Number(v)))))}`)
}

line('Null rates (columns with any missing value, highest first)')
const nullRates = headers
  .map((h, i) => {
    const n = rows.filter((r) => isNull(r[i])).length
    return { header: h, nulls: n, rate: n / rows.length }
  })
  .sort((a, b) => b.rate - a.rate)
const withNulls = nullRates.filter((n) => n.nulls > 0)
console.log(`columns with at least one null: ${withNulls.length} of ${headers.length}`)
console.log(`columns over 50% null: ${withNulls.filter((n) => n.rate > 0.5).map((n) => `${n.header} (${pct(n.nulls, rows.length)})`).join(', ') || 'none'}`)
for (const n of withNulls) console.log(`${pct(n.nulls, rows.length).padStart(6)}  ${String(n.nulls).padStart(5)}  ${n.header}`)
console.log('columns with no nulls:', nullRates.filter((n) => n.nulls === 0).map((n) => n.header).join(', '))

line('Key columns')
for (const name of [
  'F1_Sleep_sleepquality',
  'F1_Sleep_sleepamount',
  'F1_Sleep_sleephours',
  'F1_Stress_stressevent',
  'F1_Stress_stressacademic',
  'F1_Stress_stresspaper',
  'F1_Stress_describeevent',
]) {
  const i = idx(name)
  if (i === -1) {
    console.log(`${name}: MISSING`)
    continue
  }
  const vals = rows.map((r) => r[i]).filter((v) => !isNull(v))
  console.log(`${name}: null ${pct(rows.length - vals.length, rows.length)}; values { ${histogram(vals)} }`)
}

line('F1_Stress_* columns')
console.log(headers.filter((h) => h.startsWith('F1_Stress_')).join(', '))

line('Derived signals (formulas in src/lib/signals.ts)')
const sleeps: number[] = []
const loads: number[] = []
let exam = 0
let examKnown = 0
let examNull = 0
for (const r of rows) {
  const s = deriveSleep({
    quality: col(r, 'F1_Sleep_sleepquality'),
    amount: col(r, 'F1_Sleep_sleepamount'),
    hours: col(r, 'F1_Sleep_sleephours'),
  })
  if (s !== null) sleeps.push(s)
  const l = deriveLoad({
    academic: col(r, 'F1_Stress_stressacademic'),
    paper: col(r, 'F1_Stress_stresspaper'),
    event: col(r, 'F1_Stress_stressevent'),
  })
  if (l !== null) loads.push(l)
  const rawAcademic = col(r, 'F1_Stress_stressacademic')
  if (isNull(rawAcademic)) examNull += 1
  else {
    examKnown += 1
    if (deriveExam({ academic: rawAcademic })) exam += 1
  }
}
const sStats = meanSd(sleeps)
const lStats = meanSd(loads)
const flag = (x: number) => (Number.isFinite(x) ? x.toFixed(4) : 'n/a')
console.log(`sleep:  n=${sStats.n}, mean=${flag(sStats.mean)}, sd=${flag(sStats.sd)}, min=${Math.min(...sleeps)}, max=${Math.max(...sleeps)}`)
console.log(`load:   n=${lStats.n}, mean=${flag(lStats.mean)}, sd=${flag(lStats.sd)}, min=${Math.min(...loads)}, max=${Math.max(...loads)}`)
console.log(`raw load values: ${histogram(loads.map((v) => v.toFixed(1)))}`)
console.log(`exam weeks: ${exam} of ${examKnown} rows where the flag is present; ${examNull} rows null (${pct(examNull, rows.length)})`)

line('Verdict')
const enoughWeekly = false // no identifier exists
console.log(
  enoughWeekly
    ? 'Usable for per-participant replay.'
    : 'NOT usable for per-participant replay: no participant identifier and rows are i.i.d. synthetic responses across study weeks 1–8 (week column has values 1–8 plus missing). Use as population reference (prior + reference dataset panel) and generate deterministic synthetic participants with scripts/synthesize.ts.',
)

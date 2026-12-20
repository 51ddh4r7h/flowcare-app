import { useForm } from '@tanstack/react-form'
import { useRef, useState } from 'react'
import { guessCsvColumns, parseLogCsv, type HistoryCsvMapping } from '~/lib/history'
import { S } from '~/lib/strings'
import type { HistoryCsvContent } from '~/lib/types'
import { addImport, parseHistoryCsv as parseCsvOnServer } from '~/server/fns'

export type HistoryDone = (message: string) => void | Promise<void>

type ParsedCsv = { headers: string[]; rows: string[][] }

/* ------------------------------- Short form ------------------------------- */

export function ShortForm({ onDone }: { onDone: HistoryDone }) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm({
    defaultValues: { sleepTime: '', wakeTime: '', hardTerms: '', helps: '' },
    onSubmit: async ({ value }) => {
      setError(null)
      if (!value.sleepTime || !value.wakeTime) {
        setError(S.history.formTimeError)
        return
      }
      try {
        await addImport({
          data: {
            kind: 'form',
            content: {
              sleepTime: value.sleepTime,
              wakeTime: value.wakeTime,
              hardTerms: value.hardTerms.trim().slice(0, 300),
              helps: value.helps.trim().slice(0, 300),
            },
          },
        })
        await onDone(S.history.saved)
      } catch {
        setError(S.errors.generic)
      }
    },
  })

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void form.handleSubmit()
      }}
      noValidate
    >
      <div className="row" style={{ alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <form.Field name="sleepTime">
          {(field) => (
            <label className="field" style={{ flex: '1 1 130px' }}>
              <span className="field-label">{S.history.formSleep}</span>
              <input
                className="input input--time"
                type="time"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
              />
            </label>
          )}
        </form.Field>
        <form.Field name="wakeTime">
          {(field) => (
            <label className="field" style={{ flex: '1 1 130px' }}>
              <span className="field-label">{S.history.formWake}</span>
              <input
                className="input input--time"
                type="time"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
              />
            </label>
          )}
        </form.Field>
      </div>
      <form.Field name="hardTerms">
        {(field) => (
          <label className="field">
            <span className="field-label">{S.history.formHard}</span>
            <input
              className="input"
              value={field.state.value}
              placeholder={S.history.formHardPlaceholder}
              onChange={(e) => field.handleChange(e.target.value)}
              onBlur={field.handleBlur}
              maxLength={300}
            />
          </label>
        )}
      </form.Field>
      <form.Field name="helps">
        {(field) => (
          <label className="field">
            <span className="field-label">{S.history.formHelps}</span>
            <input
              className="input"
              value={field.state.value}
              placeholder={S.history.formHelpsPlaceholder}
              onChange={(e) => field.handleChange(e.target.value)}
              onBlur={field.handleBlur}
              maxLength={300}
            />
          </label>
        )}
      </form.Field>
      {error ? (
        <p className="notice notice--plain" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      ) : null}
      <form.Subscribe selector={(s) => s.isSubmitting}>
        {(submitting) => (
          <button type="submit" className="btn btn-primary btn-block" style={{ marginTop: 16 }} disabled={submitting}>
            {submitting ? S.common.saving : S.history.formSave}
          </button>
        )}
      </form.Subscribe>
    </form>
  )
}

/* --------------------------------- Notes ---------------------------------- */

export function NotesForm({ onDone }: { onDone: HistoryDone }) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm({
    defaultValues: { text: '' },
    onSubmit: async ({ value }) => {
      setError(null)
      const text = value.text.trim()
      if (!text) return
      try {
        await addImport({ data: { kind: 'text', content: { text } } })
        await onDone(S.history.notesSaved)
      } catch {
        setError(S.errors.generic)
      }
    },
  })

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void form.handleSubmit()
      }}
    >
      <form.Field name="text">
        {(field) => (
          <label className="field">
            <span className="field-label">{S.history.notesLabel}</span>
            <textarea
              className="textarea"
              rows={6}
              value={field.state.value}
              placeholder={S.history.notesPlaceholder}
              onChange={(e) => field.handleChange(e.target.value)}
              onBlur={field.handleBlur}
              maxLength={6000}
            />
          </label>
        )}
      </form.Field>
      <p className="field-hint">{S.history.notesOnly}</p>
      {error ? (
        <p className="notice notice--plain" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      ) : null}
      <form.Subscribe selector={(s) => [s.values.text.trim().length > 0, s.isSubmitting] as const}>
        {([hasText, submitting]) => (
          <button type="submit" className="btn btn-primary btn-block" style={{ marginTop: 16 }} disabled={!hasText || submitting}>
            {submitting ? S.common.saving : S.history.notesSave}
          </button>
        )}
      </form.Subscribe>
    </form>
  )
}

/* ---------------------------------- CSV ----------------------------------- */

const SAMPLE_CSV = `date,sleep_hours,mood
2026-09-07,7.5,3
2026-09-14,6.8,4
2026-09-21,5.5,6
2026-09-28,6.0,5`

export function CsvForm({ onDone }: { onDone: HistoryDone }) {
  const [raw, setRaw] = useState('')
  const [parsed, setParsed] = useState<ParsedCsv | null>(null)
  const [dateColumn, setDateColumn] = useState('')
  const [sleepColumn, setSleepColumn] = useState<string | null>(null)
  const [loadColumn, setLoadColumn] = useState<string | null>(null)
  const [loadHigherIsHeavier, setLoadHigherIsHeavier] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const applyParsed = (p: ParsedCsv) => {
    setParsed(p)
    setError(null)
    const guess = guessCsvColumns(p.headers)
    setDateColumn(guess.dateColumn)
    setSleepColumn(guess.sleepColumn)
    setLoadColumn(guess.loadColumn)
  }

  const readText = (text: string) => {
    setRaw(text)
    const local = parseLogCsv(text)
    if (local) {
      applyParsed(local)
      return
    }
    setParsed(null)
    setError(S.history.csvBad)
  }

  const readFile = async (file: File) => {
    setError(null)
    try {
      const text = await file.text()
      setRaw(text.slice(0, 90_000))
      const local = parseLogCsv(text.slice(0, 90_000))
      if (local) {
        applyParsed(local)
        return
      }
      // Fall back to the server parser if the local quick parse could not read it.
      try {
        const res = await parseCsvOnServer({ data: { text: text.slice(0, 90_000) } })
        applyParsed(res)
      } catch {
        setParsed(null)
        setError(S.history.csvBad)
      }
    } catch {
      setError(S.history.csvBad)
    }
  }

  const usedRows = parsed?.rows.length ?? 0

  const save = async () => {
    if (!parsed || busy) return
    setError(null)
    if (sleepColumn === null && loadColumn === null) {
      setError(S.history.csvNeedColumn)
      return
    }
    const sleep = sleepColumn !== null && sleepColumn !== dateColumn ? sleepColumn : null
    const load = loadColumn !== null && loadColumn !== dateColumn && loadColumn !== sleepColumn ? loadColumn : null
    if (sleep === null && load === null) {
      setError(S.history.csvNeedColumn)
      return
    }
    const mapping: HistoryCsvMapping = { dateColumn, sleepColumn: sleep, loadColumn: load, loadHigherIsHeavier }
    const content: HistoryCsvContent = {
      headers: parsed.headers,
      rows: parsed.rows.slice(0, 1000),
      mapping,
      usedRows: Math.min(parsed.rows.length, 1000),
    }
    setBusy(true)
    try {
      await addImport({ data: { kind: 'csv', content } })
      await onDone(S.history.saved)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      setError(msg.includes('3 rows') || msg.includes('baseline') ? S.history.csvTooFew : S.errors.generic)
    } finally {
      setBusy(false)
    }
  }

  const columns = parsed?.headers ?? []

  return (
    <div>
      <label className="field">
        <span className="field-label">{S.history.csvLabel}</span>
        <textarea
          className="textarea"
          rows={5}
          value={raw}
          placeholder={S.history.csvPaste}
          onChange={(e) => setRaw(e.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
      </label>

      <div className="btn-group" style={{ marginTop: 4 }}>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => readText(raw)} disabled={!raw.trim()}>
          {S.history.csvParse}
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => fileRef.current?.click()}>
          {S.history.csvFile}
        </button>
        <button type="button" className="btn btn-text btn-sm" onClick={() => readText(SAMPLE_CSV)}>
          Use an example
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv,text/plain"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void readFile(f)
          e.target.value = ''
        }}
      />

      {error ? (
        <p className="notice notice--plain" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      ) : null}

      {parsed ? (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="lab-panel-head">
            <h3 className="title-17">{S.history.csvPickTitle}</h3>
            <span className="tag">{parsed.rows.length} rows</span>
          </div>
          <p className="small" style={{ marginBottom: 8 }}>
            {S.history.csvPickNote}
          </p>

          <label className="field">
            <span className="field-label">{S.history.csvDate}</span>
            <select className="select" value={dateColumn} onChange={(e) => setDateColumn(e.target.value)}>
              {columns.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">{S.history.csvSleep}</span>
            <select
              className="select"
              value={sleepColumn ?? ''}
              onChange={(e) => setSleepColumn(e.target.value || null)}
            >
              <option value="">{S.history.csvNone}</option>
              {columns.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">{S.history.csvLoad}</span>
            <select className="select" value={loadColumn ?? ''} onChange={(e) => setLoadColumn(e.target.value || null)}>
              <option value="">{S.history.csvNone}</option>
              {columns.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </label>

          <div className="field">
            <span className="field-label" id="csv-direction-label">
              {S.history.csvDirection}
            </span>
            <div className="seg" role="group" aria-labelledby="csv-direction-label" style={{ marginTop: 6 }}>
              <button type="button" aria-pressed={loadHigherIsHeavier} onClick={() => setLoadHigherIsHeavier(true)}>
                {S.history.csvHigherHeavier}
              </button>
              <button type="button" aria-pressed={!loadHigherIsHeavier} onClick={() => setLoadHigherIsHeavier(false)}>
                {S.history.csvHigherBetter}
              </button>
            </div>
          </div>

          <span className="kicker" style={{ display: 'block', margin: '12px 0 6px' }}>
            {S.history.previewRows}
          </span>
          <div className="table-scroll">
            <table className="mini-table">
              <thead>
                <tr>
                  {columns.map((h) => (
                    <th key={h} scope="col" data-picked={h === dateColumn || h === sleepColumn || h === loadColumn}>
                      {h}
                      {h === dateColumn ? ' · date' : h === sleepColumn ? ' · sleep' : h === loadColumn ? ' · load' : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 5).map((r, i) => (
                  <tr key={i}>
                    {columns.map((h, ci) => (
                      <td key={h}>{r[ci] ?? ''}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-block"
            style={{ marginTop: 16 }}
            onClick={() => void save()}
            disabled={busy || usedRows < 3}
          >
            {busy ? S.common.saving : S.history.csvSave}
          </button>
          {parsed.rows.length < 3 ? (
            <p className="small" style={{ marginTop: 8 }}>
              {S.history.csvTooFew}
            </p>
          ) : null}
        </div>
      ) : null}

      {!parsed && raw.trim() ? (
        <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 16 }} onClick={() => readText(raw)}>
          {S.history.csvParse}
        </button>
      ) : null}
    </div>
  )
}

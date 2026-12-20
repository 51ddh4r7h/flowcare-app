import { Link, createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useApp } from '~/components/providers'
import { buildAppView } from '~/lib/app-model'
import { formatDateRange, formatFullDate } from '~/lib/format'
import { buildPrepCard } from '~/lib/prepcard'
import { useInvalidateBootstrap, useBootstrap } from '~/lib/queries'
import { S } from '~/lib/strings'
import { savePrepNote } from '~/server/fns'

export const Route = createFileRoute('/support/prep-card')({
  head: () => ({ meta: [{ title: 'Prep card · FlowCare' }] }),
  component: PrepCardPage,
})

function PrepCardPage() {
  const { data } = useBootstrap()
  const { config } = useApp()
  const invalidate = useInvalidateBootstrap()
  const state = data?.state ?? null

  const view = useMemo(
    () =>
      data
        ? buildAppView({ state: data.state, participants: data.participants, replay: data.replay, config })
        : null,
    [data, config],
  )

  const [note, setNote] = useState(state?.prepNote ?? '')
  const [savedAt, setSavedAt] = useState<string | null>(null)

  if (!data || !view || !state) return null

  const card = buildPrepCard(view, state)
  const recent = view.features.slice(-Math.max(1, card.weeksUsed || 3))
  const rangeLabel = recent.length ? formatDateRange(recent[0].start, recent[recent.length - 1].end) : null
  const activeImports = state.imports.filter((i) => !i.deletedAt).length
  const isDemo = state.profile.mode === 'demo'
  const todayLabel = formatFullDate(new Date())

  const persistNote = async () => {
    if (note === state.prepNote) return
    await savePrepNote({ data: { note } })
    await invalidate()
    setSavedAt(new Date().toISOString())
  }

  const onPrint = async () => {
    try {
      await persistNote()
    } catch {
      /* print still works with the note on screen */
    }
    window.print()
  }

  return (
    <div className="screen">
      <div className="no-print">
        <Link to="/support" className="back-link">
          {S.prep.back}
        </Link>
      </div>

      <div className="page-head no-print" style={{ marginTop: 8 }}>
        <span className="kicker">{S.prep.kicker}</span>
        <h1 className="h1" style={{ marginTop: 4 }}>
          {S.prep.title}
        </h1>
        <p className="lead">{S.prep.intro}</p>
      </div>

      <article className="prep-sheet print-sheet" aria-label={S.prep.title}>
        <header className="prep-head">
          <div>
            <span className="kicker">FlowCare</span>
            <h2 className="h2" style={{ marginTop: 2 }}>
              {S.prep.title}
            </h2>
            <span className="small" style={{ display: 'block', marginTop: 2 }}>
              Last {card.weeksUsed || 0} {card.weeksUsed === 1 ? 'week' : 'weeks'}
              {rangeLabel ? ` · ${rangeLabel}` : ''}
            </span>
          </div>
          <div className="prep-who">
            <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>
              {card.firstName || 'Student'}
            </strong>
            <br />
            {isDemo ? 'Demo profile · synthetic data' : 'Self-prepared'}
            <br />
            {todayLabel}
          </div>
        </header>

        <dl style={{ margin: 0 }}>
          {card.rows.map((row) => (
            <div className="prep-row" key={row.key}>
              <dt>{row.label}</dt>
              <dd>{row.text}</dd>
            </div>
          ))}
        </dl>

        <div className="prep-note-block">
          <h3 className="title-17" style={{ marginBottom: 6 }}>
            {S.prep.whatIdSay}
          </h3>
          <label className="field no-print">
            <span className="sr-only">{S.prep.whatIdSay}</span>
            <textarea
              className="textarea"
              value={note}
              placeholder={S.prep.notePlaceholder}
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => {
                void persistNote()
              }}
              rows={4}
              maxLength={1500}
            />
          </label>
          <span className="field-hint no-print" aria-live="polite">
            {savedAt ? 'Saved on this device.' : S.prep.privacy}
          </span>
          <p className={`prep-note-text print-only${note.trim() ? '' : ' prep-note-empty'}`}>
            {note.trim() || 'No note written yet.'}
          </p>
        </div>
      </article>

      <div className="stack no-print" style={{ marginTop: 16 }}>
        <div className="btn-group">
          <button type="button" className="btn btn-primary" onClick={() => void onPrint()}>
            {S.prep.savePdf}
          </button>
          <Link to="/support/consent" className="btn btn-genda">
            {S.prep.chooseShare}
          </Link>
        </div>
        <p className="small">{S.prep.printHint}</p>
        <p className="small">{S.prep.historyNote}</p>
        {activeImports > 0 ? (
          <p className="small">
            You have {activeImports} {activeImports === 1 ? 'item' : 'items'} in My history. You can choose whether to
            include {activeImports === 1 ? 'it' : 'them'} on the next screen.
          </p>
        ) : null}
      </div>
    </div>
  )
}

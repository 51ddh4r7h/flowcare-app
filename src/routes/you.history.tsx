import { Link, createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { CsvForm, NotesForm, ShortForm } from '~/components/HistoryForms'
import { useApp } from '~/components/providers'
import { ownCheckins } from '~/lib/app-model'
import { formatFullDate } from '~/lib/format'
import { useInvalidateBootstrap, useBootstrap } from '~/lib/queries'
import { S } from '~/lib/strings'
import type { HistoryCsvContent } from '~/lib/types'
import { deleteImport } from '~/server/fns'

export const Route = createFileRoute('/you/history')({
  head: () => ({ meta: [{ title: 'My history · FlowCare' }] }),
  component: HistoryPage,
})

type Tab = 'form' | 'text' | 'csv'

type ParsedCsv = { headers: string[]; rows: string[][] }

function HistoryPage() {
  const { data } = useBootstrap()
  const { toast } = useApp()
  const invalidate = useInvalidateBootstrap()
  const state = data?.state ?? null
  const [tab, setTab] = useState<Tab>('form')
  const [adding, setAdding] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const imports = useMemo(() => (state?.imports ?? []).filter((i) => !i.deletedAt), [state])
  const prior = state?.baselinePrior ?? null
  const checkinCount = ownCheckins(state).length

  if (!data || !state) return null

  const onAdded = async (message: string) => {
    await invalidate()
    toast(message)
    setAdding(false)
  }

  const remove = async (id: string) => {
    if (busyId) return
    setBusyId(id)
    try {
      await deleteImport({ data: { id } })
      await invalidate()
      toast(S.history.deleted)
    } finally {
      setBusyId(null)
    }
  }

  const priorNote =
    prior?.source === 'history'
      ? S.history.baselineFromHistory
      : prior?.source === 'survey'
        ? S.history.baselineFromSurvey
        : prior?.source === 'dataset'
          ? S.history.baselineFromDataset
          : S.history.baselineFromOwn

  return (
    <div className="screen">
      <Link to="/you" className="back-link">
        {S.you.title}
      </Link>

      <div className="page-head" style={{ marginTop: 8 }}>
        <h1 className="h1">{S.history.title}</h1>
        <p className="lead">{S.history.intro}</p>
      </div>

      <div className="card card--quiet" style={{ marginBottom: 20 }}>
        <p className="small" style={{ margin: 0 }}>
          {S.history.privacy}
        </p>
      </div>

      {/* Starting usual */}
      <section className="card" aria-labelledby="history-baseline" style={{ marginBottom: 24 }}>
        <span className="kicker" style={{ display: 'block', marginBottom: 6 }}>
          {S.history.baselineTitle}
        </span>
        <h2 className="title-17" id="history-baseline">
          {prior ? 'A starting point is set.' : 'No starting point yet.'}
        </h2>
        {prior ? (
          <div className="stack-sm" style={{ marginTop: 10, fontSize: 'var(--fs-15)', display: 'grid' }}>
            <span>
              Sleep usual: <span className="num">{prior.sleepMean.toFixed(2)}</span> ±{' '}
              <span className="num">{prior.sleepSd.toFixed(2)}</span>
            </span>
            <span>
              Load usual: <span className="num">{prior.loadMean.toFixed(2)}</span> ±{' '}
              <span className="num">{prior.loadSd.toFixed(2)}</span>
            </span>
          </div>
        ) : null}
        <p className="small" style={{ marginTop: 8 }}>
          {priorNote}
          {checkinCount > 0
            ? ` You have ${checkinCount} check-in${checkinCount === 1 ? '' : 's'} of your own so far.`
            : ''}
        </p>
      </section>

      {/* In your history */}
      {imports.length > 0 ? (
        <section aria-labelledby="history-list" style={{ marginBottom: 24 }}>
          <h2 className="h2" id="history-list" style={{ marginBottom: 8 }}>
            {S.history.importListTitle}
          </h2>
          <div className="stack-sm">
            {imports.map((imp) => {
              const csv = imp.kind === 'csv' ? (imp.content as HistoryCsvContent) : null
              const text = imp.kind === 'text' && 'text' in imp.content ? imp.content : null
              return (
                <article key={imp.id} className="ledger-entry">
                  <div className="row-between" style={{ alignItems: 'flex-start', gap: 12 }}>
                    <div style={{ minWidth: 0 }}>
                      <span className="kicker" style={{ display: 'block', marginBottom: 4 }}>
                        {imp.kind === 'form'
                          ? S.history.kindForm
                          : imp.kind === 'text'
                            ? S.history.kindText
                            : S.history.kindCsv}{' '}
                        · {S.history.addedOn} {formatFullDate(imp.createdAt)}
                      </span>
                      <p className="body-15" style={{ margin: 0, overflowWrap: 'anywhere' }}>
                        {text ? text.text : imp.label}
                      </p>
                      <p className="small" style={{ marginTop: 6 }}>
                        {imp.prior ? S.history.affectsBaseline : S.history.notesOnly}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-quiet btn-sm"
                      onClick={() => void remove(imp.id)}
                      disabled={busyId === imp.id}
                      aria-label={`${S.history.delete} ${imp.kind === 'form' ? S.history.kindForm : imp.kind === 'text' ? S.history.kindText : S.history.kindCsv}`}
                    >
                      {busyId === imp.id ? S.common.saving : S.history.delete}
                    </button>
                  </div>
                  {csv ? (
                    <div className="table-scroll" style={{ marginTop: 10 }}>
                      <table className="mini-table">
                        <thead>
                          <tr>
                            {csv.headers.map((h) => (
                              <th key={h} scope="col">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {csv.rows.slice(0, 3).map((r, i) => (
                            <tr key={i}>
                              {csv.headers.map((h, ci) => (
                                <td key={h}>{r[ci] ?? ''}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </article>
              )
            })}
          </div>
          <p className="small" style={{ marginTop: 10 }}>
            {S.history.studentOwned}
          </p>
        </section>
      ) : null}

      {!adding ? (
        imports.length === 0 ? (
          <div className="empty">
            <p className="body-15">{S.history.empty}</p>
            <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
              {S.history.emptyCta}
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn-primary btn-block" onClick={() => setAdding(true)}>
            {S.history.addAnother}
          </button>
        )
      ) : (
        <section aria-label={S.history.addAnother}>
          <div className="lab-tabs hist-tabs" role="tablist" aria-label="History entry kind">
            {(
              [
                ['form', S.history.tabForm],
                ['text', S.history.tabNotes],
                ['csv', S.history.tabCsv],
              ] as Array<[Tab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                className="lab-tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'form' ? <ShortForm onDone={onAdded} /> : null}
          {tab === 'text' ? <NotesForm onDone={onAdded} /> : null}
          {tab === 'csv' ? <CsvForm onDone={onAdded} /> : null}

          <button
            type="button"
            className="btn btn-text btn-sm"
            style={{ marginTop: 12 }}
            onClick={() => setAdding(false)}
          >
            {S.common.close}
          </button>
        </section>
      )}
    </div>
  )
}

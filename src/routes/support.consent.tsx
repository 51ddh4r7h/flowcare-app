import { Link, createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useApp } from '~/components/providers'
import { buildAppView } from '~/lib/app-model'
import { buildPrepCard } from '~/lib/prepcard'
import { useBootstrap, useInvalidateBootstrap } from '~/lib/queries'
import { S } from '~/lib/strings'
import type { ConsentItem } from '~/lib/types'
import { addConsent } from '~/server/fns'

export const Route = createFileRoute('/support/consent')({
  head: () => ({ meta: [{ title: 'Choose what to share · FlowCare' }] }),
  component: ConsentPage,
})

function ConsentPage() {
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

  const [ticked, setTicked] = useState<ConsentItem[]>([])
  const [outcome, setOutcome] = useState<'shared' | 'private' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  if (!data || !view || !state) return null

  const card = buildPrepCard(view, state)
  const hasHistory = state.imports.some((i) => !i.deletedAt)
  const historyCount = state.imports.filter((i) => !i.deletedAt).length
  const noteText = (state.prepNote || '').trim()

  const options: Array<{ id: ConsentItem; title: string; desc: string }> = [
    { id: 'sleep', title: S.consent.sleepTitle, desc: S.consent.sleepDesc },
    { id: 'load', title: S.consent.loadTitle, desc: S.consent.loadDesc },
    { id: 'words', title: S.consent.wordsTitle, desc: S.consent.wordsDesc },
    ...(hasHistory ? [{ id: 'history' as const, title: S.consent.historyTitle, desc: S.consent.historyDesc }] : []),
  ]

  const toggle = (id: ConsentItem) => {
    setTicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const preview: Array<{ title: string; text: string }> = []
  if (ticked.includes('sleep')) preview.push({ title: S.consent.sleepTitle, text: card.rows[0].text })
  if (ticked.includes('load')) preview.push({ title: S.consent.loadTitle, text: card.rows[1].text })
  if (ticked.includes('words'))
    preview.push({
      title: S.consent.wordsTitle,
      text: noteText || S.consent.wordsEmpty,
    })
  if (ticked.includes('history') && hasHistory)
    preview.push({
      title: S.consent.historyTitle,
      text: `${historyCount} ${historyCount === 1 ? 'item' : 'items'} from My history: ${state.imports
        .filter((i) => !i.deletedAt)
        .map((i) => i.label)
        .join('; ')}`,
    })

  const share = async () => {
    if (busy || ticked.length === 0) return
    setBusy(true)
    setError(false)
    try {
      await addConsent({ data: { items: ticked, recipientLabel: S.consent.recipientLabel } })
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(12)
      await invalidate()
      setOutcome('shared')
      window.scrollTo({ top: 0 })
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  if (outcome === 'shared') {
    return (
      <div className="screen">
        <div className="stack" style={{ ['--gap' as string]: '14px' }}>
          <span className="kicker">{S.consent.title}</span>
          <h1 className="h1">{S.consent.confirmTitle(S.consent.recipientLabel)}</h1>
          <p className="lead">{S.consent.confirmNote}</p>
          <div className="card card--quiet">
            <span className="kicker" style={{ display: 'block', marginBottom: 6 }}>
              {S.ledger.items}
            </span>
            <div className="ledger-items" style={{ marginTop: 0 }}>
              {ticked.map((id) => (
                <span className="tag tag--ink" key={id}>
                  {options.find((o) => o.id === id)?.title ?? id}
                </span>
              ))}
            </div>
            <p className="small" style={{ marginTop: 10 }}>
              {S.consent.stopNote}
            </p>
          </div>
          <div className="form-actions" style={{ marginTop: 4 }}>
            <Link to="/you/ledger" className="btn btn-primary btn-block">
              {S.consent.openLedger}
            </Link>
            <Link to="/support" className="btn btn-quiet btn-block">
              {S.consent.backToSupport}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (outcome === 'private') {
    return (
      <div className="screen">
        <div className="stack" style={{ ['--gap' as string]: '14px' }}>
          <span className="kicker">{S.consent.title}</span>
          <h1 className="h1">{S.consent.keptPrivateTitle}</h1>
          <p className="lead">{S.consent.keptPrivateNote}</p>
          <div className="form-actions" style={{ marginTop: 4 }}>
            <Link to="/support/prep-card" className="btn btn-primary btn-block">
              {S.prep.title}
            </Link>
            <Link to="/support" className="btn btn-quiet btn-block">
              {S.consent.backToSupport}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="screen">
      <Link to="/support/prep-card" className="back-link">
        {S.prep.title}
      </Link>

      <div className="page-head" style={{ marginTop: 8 }}>
        <h1 className="h1">{S.consent.title}</h1>
        <p className="lead">{S.consent.intro}</p>
      </div>

      <div className="stack" style={{ ['--gap' as string]: '16px' }}>
        <div>
          <span className="kicker" style={{ display: 'block', marginBottom: 8 }}>
            {S.consent.recipient} · {S.consent.recipientLabel}
          </span>
          <div role="group" aria-label={S.consent.title}>
            {options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="checkbox"
                aria-checked={ticked.includes(opt.id)}
                className="consent-item"
                onClick={() => toggle(opt.id)}
              >
                <span>
                  <span className="consent-title">{opt.title}</span>
                  <span className="consent-desc">{opt.desc}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="card card--quiet">
          <span className="kicker" style={{ display: 'block', marginBottom: 6 }}>
            {S.ledger.items}
          </span>
          {ticked.length === 0 ? (
            <p className="small">{S.consent.tickAtLeastOne}</p>
          ) : (
            <ul className="consent-preview">
              {preview.map((p) => (
                <li key={p.title}>
                  <strong style={{ fontFamily: 'var(--display)', fontWeight: 650, fontSize: 'var(--fs-15)' }}>
                    {p.title}.
                  </strong>{' '}
                  <span className="ink-soft">{p.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {error ? (
          <p className="notice" role="alert">
            {S.errors.generic}
          </p>
        ) : null}

        <div className="form-actions" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => void share()}
            disabled={ticked.length === 0 || busy}
            aria-describedby={ticked.length === 0 ? 'consent-hint' : undefined}
          >
            {busy ? S.common.saving : S.consent.share}
          </button>
          <button type="button" className="btn btn-quiet btn-block" onClick={() => setOutcome('private')}>
            {S.consent.keepPrivate}
          </button>
          <p className="small" id="consent-hint" style={{ textAlign: 'center' }}>
            {ticked.length === 0 ? S.consent.tickAtLeastOne : S.prep.privacy}
          </p>
        </div>
      </div>
    </div>
  )
}

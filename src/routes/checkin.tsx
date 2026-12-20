import { Link, createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '~/components/providers'
import { buildAppView } from '~/lib/app-model'
import { useInvalidateBootstrap, useBootstrap } from '~/lib/queries'
import { S } from '~/lib/strings'
import { CHECKIN_QUESTIONS, isCompleteAnswers } from '~/lib/survey'
import type { CheckinAnswers } from '~/lib/types'
import { saveCheckin } from '~/server/fns'

export const Route = createFileRoute('/checkin')({
  head: () => ({ meta: [{ title: 'Weekly check-in · FlowCare' }] }),
  component: CheckinPage,
})

const DRAFT_KEY = 'fc_checkin_draft'

const ANSWER_LABEL: Record<keyof CheckinAnswers, string> = {
  sleep: 'Sleep',
  exhaustion: 'Drained',
  distance: 'Cared',
  efficacy: 'Effort counted',
  people: 'Someone trusted',
  exams: 'Exam week',
}

type Draft = Partial<Record<keyof CheckinAnswers, number>>

function readDraft(): Draft {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Draft
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function CheckinPage() {
  const { data } = useBootstrap()
  const { config } = useApp()
  const invalidate = useInvalidateBootstrap()

  const view = useMemo(
    () =>
      data
        ? buildAppView({ state: data.state, participants: data.participants, replay: data.replay, config })
        : null,
    [data, config],
  )

  const existing = view?.checkinThisWeek ?? null
  const [editing, setEditing] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Draft>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const total = CHECKIN_QUESTIONS.length
  const inWizard = editing || (!existing && !justSaved)

  // Load a saved draft (or the existing answers when updating) after hydration.
  useEffect(() => {
    if (!inWizard) return
    if (existing && editing) {
      setAnswers(existing.answers)
      setStep(0)
      return
    }
    const draft = readDraft()
    if (Object.keys(draft).length) setAnswers(draft)
  }, [inWizard, editing])

  // Keep the unfinished draft on this phone only.
  useEffect(() => {
    if (!inWizard) return
    try {
      if (Object.keys(answers).length) window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(answers))
    } catch {
      /* storage may be unavailable */
    }
  }, [answers, inWizard])

  if (!data || !view) return null

  const q = CHECKIN_QUESTIONS[step]
  const currentValue = q ? answers[q.id] : undefined
  const isLast = step === total - 1

  const startOver = () => {
    setAnswers({})
    setStep(0)
    setError(false)
    try {
      window.sessionStorage.removeItem(DRAFT_KEY)
    } catch {
      /* ignore */
    }
  }

  const submit = async () => {
    if (saving) return
    if (!isCompleteAnswers(answers as CheckinAnswers)) {
      // Go back to the first unanswered question.
      const missing = CHECKIN_QUESTIONS.findIndex((item) => answers[item.id] === undefined)
      if (missing >= 0) setStep(missing)
      return
    }
    setSaving(true)
    setError(false)
    try {
      await saveCheckin({ data: { answers: answers as CheckinAnswers } })
      try {
        window.sessionStorage.removeItem(DRAFT_KEY)
      } catch {
        /* ignore */
      }
      await invalidate()
      setEditing(false)
      setJustSaved(true)
      setStep(0)
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }

  /* ------------------------------ Saved screen ------------------------------ */
  if (!inWizard) {
    const cur = view.current
    const summary = !cur
      ? S.checkin.summaryCalm
      : cur.state === 'steady'
        ? S.checkin.summaryCalm
        : cur.dominant === 'sleep'
          ? S.checkin.summaryLater
          : S.checkin.summaryHeavier
    const shown = existing?.answers ?? (answers as CheckinAnswers)
    const hasAnswers = isCompleteAnswers(shown)
    return (
      <div className="screen checkin-saved">
        <div className="stack" style={{ ['--gap' as string]: '14px' }}>
          <span className="kicker">{S.checkin.title}</span>
          <h1 className="h1">{S.checkin.savedTitle}</h1>
          <p className="lead">{summary}</p>
          {hasAnswers ? (
            <dl className="fact-list">
              {CHECKIN_QUESTIONS.map((item) => (
                <div className="fact" key={item.id}>
                  <dt style={{ maxWidth: 96 }}>{ANSWER_LABEL[item.id]}</dt>
                  <dd>{item.options.find((o) => o.value === shown[item.id])?.label ?? '—'}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="form-actions" style={{ marginTop: 8 }}>
            <Link to="/" className="btn btn-primary btn-block">
              {S.nav.today}
            </Link>
            <div className="btn-group">
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => {
                  setEditing(true)
                  setJustSaved(false)
                  setError(false)
                }}
              >
                Update check-in
              </button>
              <Link to="/weeks" className="btn btn-quiet btn-sm">
                {S.today.seeWeeks}
              </Link>
            </div>
          </div>
          <p className="small">{S.common.privacyNote}</p>
        </div>
      </div>
    )
  }

  /* -------------------------------- Wizard --------------------------------- */
  return (
    <div className="screen">
      <div className="checkin-wrap">
        <div className="checkin-top">
          <div className="grow">
            <span className="kicker" style={{ display: 'block', marginBottom: 6 }}>
              {S.checkin.title}
            </span>
            <div className="progress-ticks" aria-hidden="true">
              {CHECKIN_QUESTIONS.map((item, i) => (
                <span key={item.id} data-done={answers[item.id] !== undefined && i !== step} data-current={i === step} />
              ))}
            </div>
          </div>
          <Link to="/" className="sheet-close" aria-label={S.checkin.exit} style={{ marginRight: -10 }}>
            ×
          </Link>
        </div>

        <div className="checkin-q">
          <span className="kicker">{S.checkin.progress(step + 1, total)}</span>
          <h1 className="h1" id="checkin-question">
            {q.question}
          </h1>
        </div>

        <div className="option-list" role="radiogroup" aria-labelledby="checkin-question">
          {q.options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={currentValue === opt.value}
              className="option"
              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.value }))}
            >
              <span className="marker" aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          ))}
        </div>

        {error ? (
          <p className="notice" role="alert" style={{ marginTop: 16 }}>
            {S.checkin.saveError}
          </p>
        ) : null}

        <div className="grow" />

        {step === 0 && !existing ? (
          <p className="small" style={{ marginTop: 16 }}>
            {S.checkin.intro} {S.checkin.draftNote}
          </p>
        ) : null}

        <div className="checkin-foot">
          {step > 0 ? (
            <button type="button" className="btn btn-quiet" onClick={() => setStep((s) => Math.max(0, s - 1))}>
              {S.checkin.back}
            </button>
          ) : existing ? (
            <button type="button" className="btn btn-quiet" onClick={() => setEditing(false)}>
              {S.common.close}
            </button>
          ) : null}
          {isLast ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={submit}
              disabled={saving || currentValue === undefined}
            >
              {saving ? S.common.saving : S.checkin.save}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setStep((s) => Math.min(total - 1, s + 1))}
              disabled={currentValue === undefined}
            >
              {S.checkin.next}
            </button>
          )}
        </div>
        {Object.keys(answers).length > 0 && step > 0 ? (
          <button type="button" className="btn btn-text btn-sm" style={{ marginTop: 8 }} onClick={startOver}>
            {S.checkin.startOver}
          </button>
        ) : null}
      </div>
    </div>
  )
}

import { Link, Navigate, createFileRoute, useNavigate, useParams } from '@tanstack/react-router'
import { useForm } from '@tanstack/react-form'
import { useState } from 'react'
import { CsvForm, NotesForm, ShortForm, type HistoryDone } from '~/components/HistoryForms'
import { useInvalidateBootstrap, useBootstrap } from '~/lib/queries'
import { S } from '~/lib/strings'
import {
  BASELINE_LOAD_OPTIONS,
  HARD_WEEK_OPTIONS,
  HELPS_OPTIONS,
  hoursBetween,
  priorFromSurvey,
} from '~/lib/survey'
import type { Archetype, BaselineSurvey } from '~/lib/types'
import { finishOnboarding, onboardingStart, saveBaselineSurvey, saveBuddy } from '~/server/fns'

export const Route = createFileRoute('/onboarding/$step')({
  head: () => ({ meta: [{ title: 'Set up FlowCare' }] }),
  component: OnboardingRoute,
})

function OnboardingRoute() {
  const params = useParams({ from: '/onboarding/$step' })
  const { data } = useBootstrap()
  const step = params.step === '1' || params.step === '2' || params.step === '3' || params.step === '4' ? Number(params.step) : null

  if (!data) return null
  if (step === null) return <Navigate to="/onboarding/$step" params={{ step: '1' }} replace />
  const state = data.state

  // Guards: step 1 is always open; later steps need a profile in progress.
  if (step > 1 && !state) return <Navigate to="/onboarding/$step" params={{ step: '1' }} replace />
  if (state && step > 1) {
    // A profile on "Start fresh" must answer the baseline survey before step 3.
    const needsSurvey = state.profile.mode === 'own' && !state.baselineSurvey
    if (step >= 3 && needsSurvey) return <Navigate to="/onboarding/$step" params={{ step: '2' }} replace />
    // Demo students skip the baseline survey (they bring their own synthetic baseline).
    if (step === 2 && state.profile.mode === 'demo') return <Navigate to="/onboarding/$step" params={{ step: '3' }} replace />
  }

  return (
    <div className="screen onboard-step">
      <div className="onboard-progress" aria-hidden="true">
        <span className="step-word">{S.onboarding.stepOf(step)}</span>
        <div className="progress-ticks" style={{ flex: 1 }}>
          {[1, 2, 3, 4].map((n) => (
            <span key={n} data-done={n < step} data-current={n === step} />
          ))}
        </div>
      </div>

      {step === 1 ? <StepOne /> : null}
      {step === 2 ? <StepTwo /> : null}
      {step === 3 ? <StepThree /> : null}
      {step === 4 ? <StepFour /> : null}
    </div>
  )
}

/* --------------------------------- Step 1 --------------------------------- */

function StepOne() {
  const { data } = useBootstrap()
  const invalidate = useInvalidateBootstrap()
  const navigate = useNavigate()
  const state = data?.state ?? null
  const participants = data?.participants ?? []

  const [firstName, setFirstName] = useState(state?.profile.firstName ?? '')
  const [mode, setMode] = useState<'own' | 'demo'>(state?.profile.mode ?? 'own')
  const [demoId, setDemoId] = useState<string | null>(
    state?.profile.demoParticipantId ?? participants.find((p) => p.archetype === 'slow_decline')?.externalId ?? null,
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const groups: Array<{ archetype: Archetype; label: string }> = [
    { archetype: 'slow_decline', label: 'Slow decline' },
    { archetype: 'exam_spike', label: 'Exam spike' },
    { archetype: 'steady', label: 'Steady' },
  ]

  const submit = async () => {
    if (busy) return
    const name = firstName.trim()
    if (!name) {
      setError(S.onboarding.errorName)
      return
    }
    if (mode === 'demo' && !demoId) {
      setError(S.onboarding.errorDemo)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onboardingStart({
        data: { firstName: name.slice(0, 40), mode, demoParticipantId: mode === 'demo' ? demoId : null },
      })
      await invalidate()
      if (mode === 'demo') navigate({ to: '/onboarding/$step', params: { step: '3' } })
      else navigate({ to: '/onboarding/$step', params: { step: '2' } })
    } catch {
      setError(S.onboarding.saveError)
      setBusy(false)
    }
  }

  return (
    <>
      <h1 className="h1">{S.onboarding.step1Title}</h1>
      <p className="lead">{S.onboarding.step1Intro}</p>

      <label className="field" style={{ marginTop: 20 }}>
        <span className="field-label">{S.onboarding.nameLabel}</span>
        <input
          className="input"
          value={firstName}
          placeholder={S.onboarding.namePlaceholder}
          onChange={(e) => setFirstName(e.target.value)}
          autoComplete="given-name"
          maxLength={40}
          enterKeyHint="next"
        />
      </label>

      <fieldset style={{ border: 0, padding: 0, margin: '20px 0 0' }}>
        <legend className="field-label" style={{ padding: 0, marginBottom: 8 }}>
          {S.onboarding.modeLabel}
        </legend>
        <div className="option-list">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'own'}
            className="option"
            style={{ alignItems: 'flex-start' }}
            onClick={() => setMode('own')}
          >
            <span className="marker" aria-hidden="true" style={{ marginTop: 3 }} />
            <span>
              <span style={{ display: 'block' }}>{S.onboarding.modeFresh}</span>
              <span className="small" style={{ display: 'block', fontWeight: 450, fontStretch: '100%', marginTop: 2 }}>
                {S.onboarding.modeFreshDesc}
              </span>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'demo'}
            className="option"
            style={{ alignItems: 'flex-start' }}
            onClick={() => setMode('demo')}
          >
            <span className="marker" aria-hidden="true" style={{ marginTop: 3 }} />
            <span>
              <span style={{ display: 'block' }}>{S.onboarding.modeDemo}</span>
              <span className="small" style={{ display: 'block', fontWeight: 450, fontStretch: '100%', marginTop: 2 }}>
                {S.onboarding.modeDemoDesc}
              </span>
            </span>
          </button>
        </div>
      </fieldset>

      {mode === 'demo' ? (
        <div style={{ marginTop: 18 }}>
          <span className="field-label" id="demo-pick-label" style={{ display: 'block', marginBottom: 6 }}>
            {S.onboarding.demoPick}
          </span>
          <div role="radiogroup" aria-labelledby="demo-pick-label">
            {groups.map((g) => {
              const list = participants.filter((p) => p.archetype === g.archetype)
              if (!list.length) return null
              return (
                <div key={g.archetype} style={{ marginBottom: 10 }}>
                  <span className="kicker" style={{ display: 'block', marginBottom: 4 }}>
                    {g.label} · synthetic
                  </span>
                  <div className="chip-row">
                    {list.map((p) => (
                      <button
                        key={p.externalId}
                        type="button"
                        role="radio"
                        aria-checked={demoId === p.externalId}
                        className="chip chip--demo"
                        onClick={() => setDemoId(p.externalId)}
                      >
                        {p.externalId}
                        <small>{g.label.toLowerCase()}</small>
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
          <p className="small" style={{ marginTop: 8 }}>
            {S.common.demoNote}
          </p>
        </div>
      ) : null}

      {error ? (
        <p className="notice notice--plain" role="alert" style={{ marginTop: 16 }}>
          {error}
        </p>
      ) : null}

      <div className="form-actions">
        <button type="button" className="btn btn-primary btn-block" onClick={() => void submit()} disabled={busy}>
          {busy ? S.onboarding.saving : S.common.continue}
        </button>
      </div>
    </>
  )
}

/* --------------------------------- Step 2 --------------------------------- */

function StepTwo() {
  const { data } = useBootstrap()
  const invalidate = useInvalidateBootstrap()
  const navigate = useNavigate()
  const state = data?.state ?? null
  const saved = state?.baselineSurvey ?? null

  const [usualSleep, setUsualSleep] = useState(saved?.usualSleep ?? '')
  const [usualWake, setUsualWake] = useState(saved?.usualWake ?? '')
  const [normalLoad, setNormalLoad] = useState<BaselineSurvey['normalLoad'] | null>(saved?.normalLoad ?? null)
  const [hardWeeks, setHardWeeks] = useState<string[]>(saved?.hardWeeks ?? [])
  const [helps, setHelps] = useState<string[]>(saved?.helps ?? [])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const hours = hoursBetween(usualSleep, usualWake)

  const toggle = (list: string[], setList: (v: string[]) => void, value: string) => {
    if (value === 'none') {
      setList(list.includes('none') ? [] : ['none'])
      return
    }
    const next = list.includes(value) ? list.filter((x) => x !== value) : [...list.filter((x) => x !== 'none'), value]
    setList(next)
  }

  const submit = async () => {
    if (busy) return
    if (!usualSleep || !usualWake || hours === null || !normalLoad) {
      setError(S.onboarding.errorSurvey)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await saveBaselineSurvey({
        data: {
          survey: {
            usualSleep,
            usualWake,
            normalLoad,
            hardWeeks: hardWeeks.slice(0, 5) as Array<'exams' | 'deadlines' | 'placements' | 'family' | 'none'>,
            helps: helps.slice(0, 6) as Array<'walk' | 'music' | 'friend' | 'early_sleep' | 'home' | 'other'>,
          },
        },
      })
      await invalidate()
      navigate({ to: '/onboarding/$step', params: { step: '3' } })
    } catch {
      setError(S.onboarding.saveError)
      setBusy(false)
    }
  }

  const preview = normalLoad && hours !== null ? priorFromSurvey({ usualSleep, usualWake, normalLoad, hardWeeks, helps }) : null

  return (
    <>
      <h1 className="h1">{S.onboarding.step2Title}</h1>
      <p className="lead">{S.onboarding.step2Intro}</p>

      <div className="row" style={{ alignItems: 'flex-start', gap: 12, marginTop: 20 }}>
        <label className="field" style={{ flex: '1 1 130px', marginTop: 0 }}>
          <span className="field-label">{S.survey.qSleepTime}</span>
          <input
            className="input input--time"
            type="time"
            value={usualSleep}
            onChange={(e) => setUsualSleep(e.target.value)}
          />
        </label>
        <label className="field" style={{ flex: '1 1 130px', marginTop: 0 }}>
          <span className="field-label">{S.survey.qWakeTime}</span>
          <input className="input input--time" type="time" value={usualWake} onChange={(e) => setUsualWake(e.target.value)} />
        </label>
      </div>
      {hours !== null ? (
        <p className="small" style={{ marginTop: 8 }}>
          About {hours.toFixed(1)} hours a night. This sets your starting sleep usual, not a score.
        </p>
      ) : null}

      <fieldset style={{ border: 0, padding: 0, margin: '20px 0 0' }}>
        <legend className="field-label" style={{ padding: 0, marginBottom: 8 }}>
          {S.survey.qHeavy}
        </legend>
        <div className="option-list" role="radiogroup" aria-label={S.survey.qHeavy}>
          {BASELINE_LOAD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={normalLoad === opt.value}
              className="option"
              onClick={() => setNormalLoad(opt.value)}
            >
              <span className="marker" aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: '20px 0 0' }}>
        <legend className="field-label" style={{ padding: 0, marginBottom: 2 }}>
          {S.survey.qHard}
        </legend>
        <p className="field-hint" style={{ marginBottom: 8 }}>
          {S.survey.qHardHint}
        </p>
        <div className="chip-row" role="group" aria-label={S.survey.qHard}>
          {HARD_WEEK_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="chip"
              aria-pressed={hardWeeks.includes(opt.value)}
              onClick={() => toggle(hardWeeks, (v) => setHardWeeks(v as BaselineSurvey['hardWeeks']), opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: '20px 0 0' }}>
        <legend className="field-label" style={{ padding: 0, marginBottom: 2 }}>
          {S.survey.qHelps}
        </legend>
        <p className="field-hint" style={{ marginBottom: 8 }}>
          {S.survey.qHelpsHint}
        </p>
        <div className="chip-row" role="group" aria-label={S.survey.qHelps}>
          {HELPS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="chip"
              aria-pressed={helps.includes(opt.value)}
              onClick={() => toggle(helps, (v) => setHelps(v as BaselineSurvey['helps']), opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </fieldset>

      {preview ? (
        <div className="card card--quiet" style={{ marginTop: 20 }}>
          <span className="kicker" style={{ display: 'block', marginBottom: 4 }}>
            Your starting usual
          </span>
          <p className="small" style={{ margin: 0 }}>
            Sleep <span className="num">{preview.sleepMean.toFixed(2)}</span> ± {preview.sleepSd.toFixed(2)} · Load{' '}
            <span className="num">{preview.loadMean.toFixed(2)}</span> ± {preview.loadSd.toFixed(2)}. Your own check-ins
            take over as they build up.
          </p>
        </div>
      ) : null}

      <p className="small" style={{ marginTop: 16 }}>
        {S.survey.notValidated}
      </p>

      {error ? (
        <p className="notice notice--plain" role="alert" style={{ marginTop: 16 }}>
          {error}
        </p>
      ) : null}

      <div className="form-actions">
        <button type="button" className="btn btn-primary btn-block" onClick={() => void submit()} disabled={busy}>
          {busy ? S.onboarding.saving : S.common.continue}
        </button>
        <Link to="/onboarding/$step" params={{ step: '1' }} className="btn btn-quiet btn-block">
          {S.common.back}
        </Link>
      </div>
    </>
  )
}

/* --------------------------------- Step 3 --------------------------------- */

function StepThree() {
  const { data } = useBootstrap()
  const invalidate = useInvalidateBootstrap()
  const navigate = useNavigate()
  const state = data?.state ?? null
  const [tab, setTab] = useState<'form' | 'text' | 'csv'>('form')
  const isDemo = state?.profile.mode === 'demo'
  const imports = (state?.imports ?? []).filter((i) => !i.deletedAt)

  const onDone: HistoryDone = async () => {
    await invalidate()
    navigate({ to: '/onboarding/$step', params: { step: '4' } })
  }

  return (
    <>
      <h1 className="h1">{S.onboarding.step3Title}</h1>
      <p className="lead">{S.onboarding.step3Intro}</p>

      {isDemo ? (
        <p className="notice notice--plain" style={{ marginTop: 16 }}>
          Demo students already carry their own synthetic baseline. Anything you add here stays on your profile and
          does not replace it.
        </p>
      ) : null}

      {imports.length > 0 ? (
        <div className="card card--quiet" style={{ marginTop: 16 }}>
          <span className="kicker" style={{ display: 'block', marginBottom: 4 }}>
            Added
          </span>
          {imports.map((imp) => (
            <p key={imp.id} className="small" style={{ margin: '0 0 4px' }}>
              {imp.label}
            </p>
          ))}
        </div>
      ) : null}

      <div className="lab-tabs hist-tabs" role="tablist" aria-label="History entry kind" style={{ marginTop: 20 }}>
        {(
          [
            ['form', S.history.tabForm],
            ['text', S.history.tabNotes],
            ['csv', S.history.tabCsv],
          ] as Array<['form' | 'text' | 'csv', string]>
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

      {tab === 'form' ? <ShortForm onDone={onDone} /> : null}
      {tab === 'text' ? <NotesForm onDone={onDone} /> : null}
      {tab === 'csv' ? <CsvForm onDone={onDone} /> : null}

      <p className="small" style={{ marginTop: 16 }}>
        {S.history.privacy}
      </p>

      <div className="form-actions">
        <Link to="/onboarding/$step" params={{ step: '4' }} className="btn btn-quiet btn-block">
          {S.onboarding.step3Skip}
        </Link>
        <Link to="/onboarding/$step" params={{ step: '2' }} className="btn btn-text btn-block">
          {S.common.back}
        </Link>
      </div>
    </>
  )
}

/* --------------------------------- Step 4 --------------------------------- */

function StepFour() {
  const { data } = useBootstrap()
  const invalidate = useInvalidateBootstrap()
  const navigate = useNavigate()
  const state = data?.state ?? null
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const form = useForm({
    defaultValues: {
      name: state?.buddy?.name ?? '',
      contactLabel: state?.buddy?.contactLabel ?? '',
    },
    onSubmit: async ({ value }) => {
      if (busy) return
      const name = value.name.trim()
      if (!name) {
        setError(S.onboarding.errorBuddy)
        return
      }
      setBusy(true)
      setError(null)
      try {
        await saveBuddy({ data: { name: name.slice(0, 40), contactLabel: value.contactLabel.trim().slice(0, 60) } })
        await finishOnboarding()
        await invalidate()
        navigate({ to: '/' })
      } catch {
        setError(S.onboarding.saveError)
        setBusy(false)
      }
    },
  })

  return (
    <>
      <h1 className="h1">{S.onboarding.step4Title}</h1>
      <p className="lead">{S.onboarding.step4Intro}</p>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void form.handleSubmit()
        }}
        style={{ marginTop: 20 }}
      >
        <form.Field name="name">
          {(field) => (
            <label className="field" style={{ marginTop: 0 }}>
              <span className="field-label">{S.you.buddyName}</span>
              <input
                className="input"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                autoComplete="off"
                maxLength={40}
              />
            </label>
          )}
        </form.Field>
        <form.Field name="contactLabel">
          {(field) => (
            <label className="field">
              <span className="field-label">{S.you.buddyContact}</span>
              <input
                className="input"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                autoComplete="off"
                maxLength={60}
              />
              <span className="field-hint">{S.you.buddyContactHint}</span>
            </label>
          )}
        </form.Field>

        <div className="card card--quiet" style={{ marginTop: 16 }}>
          <p className="small" style={{ margin: 0 }}>
            FlowCare drafts a message for you. It never sends anything on its own. You can change or remove your buddy
            any time in You.
          </p>
        </div>

        {error ? (
          <p className="notice notice--plain" role="alert" style={{ marginTop: 16 }}>
            {error}
          </p>
        ) : null}

        <div className="form-actions">
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? S.onboarding.saving : S.onboarding.finish}
          </button>
          <Link to="/onboarding/$step" params={{ step: '3' }} className="btn btn-quiet btn-block">
            {S.common.back}
          </Link>
        </div>
      </form>
    </>
  )
}

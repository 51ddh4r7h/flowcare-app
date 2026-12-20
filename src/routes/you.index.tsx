import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useForm } from '@tanstack/react-form'
import { useState } from 'react'
import { useApp, type ThemeChoice } from '~/components/providers'
import { Sheet } from '~/components/Sheet'
import { useInvalidateBootstrap, useBootstrap } from '~/lib/queries'
import { S } from '~/lib/strings'
import { deleteMyData, saveBuddy, updateFirstName } from '~/server/fns'

export const Route = createFileRoute('/you/')({
  head: () => ({ meta: [{ title: 'You · FlowCare' }] }),
  component: YouPage,
})

function YouPage() {
  const { data } = useBootstrap()
  const { theme, setTheme, toast } = useApp()
  const invalidate = useInvalidateBootstrap()
  const navigate = useNavigate()
  const state = data?.state ?? null
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const nameForm = useForm({
    defaultValues: { firstName: state?.profile.firstName ?? '' },
    onSubmit: async ({ value }) => {
      const name = value.firstName.trim()
      if (!name) return
      await updateFirstName({ data: { firstName: name } })
      await invalidate()
      toast(S.you.nameSaved)
    },
  })

  const buddyForm = useForm({
    defaultValues: {
      name: state?.buddy?.name ?? '',
      contactLabel: state?.buddy?.contactLabel ?? '',
    },
    onSubmit: async ({ value }) => {
      const name = value.name.trim()
      if (!name) return
      await saveBuddy({ data: { name, contactLabel: value.contactLabel.trim() } })
      await invalidate()
      toast(S.you.buddySaved)
    },
  })

  if (!data || !state) return null

  const imports = state.imports.filter((i) => !i.deletedAt)
  const ledgerCount = state.consents.filter((c) => !c.revokedAt).length

  const onDelete = async () => {
    if (deleting) return
    setDeleting(true)
    try {
      await deleteMyData()
      await invalidate()
      setConfirmDelete(false)
      navigate({ to: '/onboarding/$step', params: { step: '1' } })
    } finally {
      setDeleting(false)
    }
  }

  const themes: Array<{ value: ThemeChoice; label: string }> = [
    { value: 'system', label: S.you.system },
    { value: 'light', label: S.you.light },
    { value: 'night', label: S.you.night },
  ]

  return (
    <div className="screen">
      <div className="page-head">
        <h1 className="h1">{S.you.title}</h1>
        <p className="lead">
          {state.profile.mode === 'demo'
            ? `${S.today.demoLabel} · ${state.profile.demoParticipantId ?? ''} · synthetic data`
            : 'Start fresh · your own check-ins'}
        </p>
      </div>

      <div className="stack-lg">
        {/* Profile */}
        <section aria-labelledby="you-profile">
          <h2 className="h2" id="you-profile" style={{ marginBottom: 12 }}>
            {S.you.profile}
          </h2>
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault()
              void nameForm.handleSubmit()
            }}
          >
            <nameForm.Field name="firstName">
              {(field) => (
                <label className="field">
                  <span className="field-label">{S.you.firstName}</span>
                  <input
                    className="input"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    autoComplete="given-name"
                    maxLength={40}
                  />
                </label>
              )}
            </nameForm.Field>
            <nameForm.Subscribe selector={(s) => [s.values.firstName.trim(), s.isSubmitting] as const}>
              {([name, submitting]) => (
                <button
                  type="submit"
                  className="btn btn-quiet btn-sm"
                  style={{ marginTop: 12 }}
                  disabled={!name || name === state.profile.firstName || submitting}
                >
                  {S.you.saveName}
                </button>
              )}
            </nameForm.Subscribe>
          </form>
        </section>

        {/* Buddy */}
        <section aria-labelledby="you-buddy">
          <h2 className="h2" id="you-buddy" style={{ marginBottom: 12 }}>
            {S.you.buddy}
          </h2>
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault()
              void buddyForm.handleSubmit()
            }}
          >
            <buddyForm.Field name="name">
              {(field) => (
                <label className="field">
                  <span className="field-label">{S.you.buddyName}</span>
                  <input
                    className="input"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    maxLength={40}
                    autoComplete="off"
                  />
                </label>
              )}
            </buddyForm.Field>
            <buddyForm.Field name="contactLabel">
              {(field) => (
                <label className="field">
                  <span className="field-label">{S.you.buddyContact}</span>
                  <input
                    className="input"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    maxLength={60}
                    autoComplete="off"
                  />
                  <span className="field-hint">{S.you.buddyContactHint}</span>
                </label>
              )}
            </buddyForm.Field>
            <buddyForm.Subscribe selector={(s) => [s.values.name.trim(), s.isSubmitting] as const}>
              {([name, submitting]) => (
                <button type="submit" className="btn btn-quiet btn-sm" style={{ marginTop: 12 }} disabled={!name || submitting}>
                  {S.you.saveBuddy}
                </button>
              )}
            </buddyForm.Subscribe>
          </form>
        </section>

        {/* Night mode */}
        <section aria-labelledby="you-night">
          <h2 className="h2" id="you-night" style={{ marginBottom: 12 }}>
            {S.you.appearance}
          </h2>
          <div className="seg seg--theme" role="group" aria-labelledby="you-night">
            {themes.map((t) => (
              <button key={t.value} type="button" aria-pressed={theme === t.value} onClick={() => setTheme(t.value)}>
                {t.label}
              </button>
            ))}
          </div>
          <p className="small" style={{ marginTop: 8 }}>
            Paper is the two-ink riso look. Night swaps to light inks on deep blue.
          </p>
        </section>

        {/* My data */}
        <section aria-labelledby="you-data">
          <h2 className="h2" id="you-data" style={{ marginBottom: 12 }}>
            {S.you.myData}
          </h2>
          <div>
            <Link to="/you/history" className="link-card">
              <span>
                <span className="link-title">
                  {S.you.history}
                  {imports.length ? ` · ${imports.length}` : ''}
                </span>
                <span className="link-desc">{S.you.historyDesc}</span>
              </span>
              <span className="link-arrow" aria-hidden="true">
                →
              </span>
            </Link>
            <Link to="/you/ledger" className="link-card">
              <span>
                <span className="link-title">
                  {S.you.ledger}
                  {ledgerCount ? ` · ${ledgerCount} active` : ''}
                </span>
                <span className="link-desc">{S.you.ledgerDesc}</span>
              </span>
              <span className="link-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </div>
        </section>

        {/* Delete */}
        <section aria-labelledby="you-delete">
          <h2 className="h2" id="you-delete" style={{ marginBottom: 12 }}>
            {S.you.deleteData}
          </h2>
          <div className="card card--quiet">
            <p className="body-15" style={{ marginBottom: 12 }}>
              {S.you.deleteDataDesc}
            </p>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => setConfirmDelete(true)}>
              {S.you.deleteData}
            </button>
          </div>
        </section>

        {/* About */}
        <section aria-labelledby="you-about">
          <h2 className="h2" id="you-about" style={{ marginBottom: 12 }}>
            {S.you.about}
          </h2>
          <div className="stack-sm">
            <p className="small">
              FlowCare is a proof-of-concept companion for students. It compares this week with your own usual in two
              areas, sleep and load. It does not diagnose anything, and its thresholds are demo values.
            </p>
            <p className="small">
              No login. Your check-ins, buddy name, history and privacy ledger sit on this device’s profile (and in the
              demo database when one is configured). Nothing is sent to anyone unless you tick items and confirm.
            </p>
            <p className="small">
              Demo replays use synthetic students generated for this build. The reference dataset is a public
              differentially private synthetic survey (Dryad, ε = 5).
            </p>
            <p className="small">Tele-MANAS 14416 · Emergency 112 · {S.common.demoNote}</p>
          </div>
        </section>
      </div>

      {confirmDelete ? (
        <Sheet label={S.you.deleteConfirm} onClose={() => setConfirmDelete(false)} mode="push">
          <div className="stack">
            <h2 className="h1">{S.you.deleteConfirm}</h2>
            <p className="lead">{S.you.deleteConfirmNote}</p>
            <div className="form-actions" style={{ marginTop: 4 }}>
              <button type="button" className="btn btn-primary btn-block" onClick={() => void onDelete()} disabled={deleting}>
                {deleting ? S.common.saving : S.you.deleteYes}
              </button>
              <button type="button" className="btn btn-quiet btn-block" onClick={() => setConfirmDelete(false)}>
                {S.you.deleteNo}
              </button>
            </div>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}

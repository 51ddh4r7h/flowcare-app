import { Link } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { buildAppView, type ViewFeature } from '~/lib/app-model'
import { dayKey } from '~/lib/format'
import { promptVisible, selectNudge } from '~/lib/nudges'
import { useInvalidateBootstrap, useBootstrap } from '~/lib/queries'
import { S, STATE_WORD } from '~/lib/strings'
import { dismissPrompt, ensureNudge, respondNudge } from '~/server/fns'
import { useApp } from '~/components/providers'
import { AnimatedNumber } from '~/components/AnimatedNumber'

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'Today · FlowCare' }] }),
  component: TodayPage,
})

function SignalRow({
  name,
  value,
  mean,
  sd,
  z,
  word,
  extra,
}: {
  name: string
  value: number | null
  mean: number
  sd: number
  z: number
  word: string
  extra?: string | null
}) {
  const bandLeft = Math.max(0, mean - sd) * 100
  const bandWidth = Math.min(100 - bandLeft, 2 * sd * 100)
  const pin = value === null ? 50 : Math.min(100, Math.max(0, value * 100))
  return (
    <div className="signal-row">
      <span className="signal-name">{name}</span>
      <span className="signal-word">{word}</span>
      <div className="meter" aria-hidden="true">
        <span className="meter-band" style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }} />
        {value !== null ? <span className="meter-pin" style={{ left: `${pin}%` }} /> : null}
      </div>
      <span className="signal-foot">
        <span>
          {S.today.thisWeekWord}:{' '}
          {value !== null ? (
            <>
              <AnimatedNumber value={value} format={(v) => v.toFixed(2)} />{extra ? ` · ${extra}` : ''}
            </>
          ) : (
            S.lab.noSignal
          )}
          {value !== null && z > 0.2 ? ' ' : ''}
        </span>
        <span>
          {S.today.usualWord}: <span className="num">{mean.toFixed(2)}</span> ± <span className="num">{sd.toFixed(2)}</span>
        </span>
      </span>
      <span className="sr-only">
        {name}: {word}. This week {value === null ? 'no data' : value.toFixed(2)}, usual {mean.toFixed(2)} plus or minus{' '}
        {sd.toFixed(2)}.
      </span>
    </div>
  )
}

function signalWord(kind: 'sleep' | 'load', z: number): string {
  if (kind === 'sleep') return z > 0.2 ? S.today.laterThanUsual : S.today.closeToUsual
  return z > 0.2 ? S.today.heavierThanUsual : S.today.closeToUsual
}

function TodayPage() {
  const { data } = useBootstrap()
  const { config, toast } = useApp()
  const invalidate = useInvalidateBootstrap()
  const [busy, setBusy] = useState(false)
  const ensuredFor = useRef<string | null>(null)

  const view = useMemo(
    () =>
      data
        ? buildAppView({ state: data.state, participants: data.participants, replay: data.replay, config })
        : null,
    [data, config],
  )

  const state = data?.state ?? null
  const cur = view?.current ?? null
  const feat: ViewFeature | null = view?.currentFeature ?? null
  const today = dayKey()

  const showPrompt = view && state ? promptVisible(view, state) : false
  const draft = useMemo(
    () => (view && state && view.checkinThisWeek ? selectNudge({ view, state, config }) : null),
    [view, state, config],
  )
  const todayNudge = state?.nudges.find((n) => n.day === today) ?? null
  const nudgeText = todayNudge?.text ?? draft?.text ?? null
  const nudgeHelper = todayNudge?.helper ?? draft?.helper ?? null
  const nudgeKind = todayNudge?.kind ?? draft?.kind ?? null

  // Persist one nudge per day (the server returns the existing one if it was already saved).
  useEffect(() => {
    if (!draft || todayNudge || !view || !state) return
    const key = `${state.profile.id}:${today}:${view.currentWeek}:${draft.kind}`
    if (ensuredFor.current === key) return
    ensuredFor.current = key
    ensureNudge({
      data: {
        weekIndex: view.currentWeek,
        kind: draft.kind,
        text: draft.text,
        helper: draft.helper,
        day: today,
      },
    })
      .then(() => invalidate())
      .catch(() => {
        ensuredFor.current = null
      })
  }, [draft, todayNudge, view, state, today, invalidate])

  if (!data || !view || !state) return null

  const firstName = state.profile.firstName
  const isDemo = state.profile.mode === 'demo'
  const emptyOwn = view.mode === 'own' && view.isEmpty

  const onDismissPrompt = async () => {
    if (!cur || busy) return
    setBusy(true)
    try {
      await dismissPrompt({ data: { weekIndex: view.currentWeek, drift: cur.drift } })
      await invalidate()
      toast(S.today.promptDismissed)
    } finally {
      setBusy(false)
    }
  }

  const onNudgeResponse = async (response: 'done' | 'not_today') => {
    if (!todayNudge) return
    setBusy(true)
    try {
      await respondNudge({ data: { id: todayNudge.id, response } })
      await invalidate()
    } finally {
      setBusy(false)
    }
  }

  const weekLine = isDemo && feat ? S.today.of(view.currentWeek, view.totalWeeks) : S.today.weekLabel(view.currentWeek)
  const dateLine = feat ? feat.dateLabel : null

  return (
    <div className="screen">
      <div className="today-head">
        <div className="today-greeting">
          <span className="kicker">
            Hi, {firstName}
            {isDemo ? ` · ${S.today.demoLabel}` : ''}
          </span>
        </div>
        <div className="today-week">
          <span className="display">{view.currentWeek}</span>
          <span className="small">
            {weekLine}
            {dateLine ? ` · ${dateLine}` : ''}
          </span>
        </div>
      </div>

      {/* Headline / support prompt */}
      {emptyOwn ? (
        <div className="today-state">
          <h1 className="h1">{S.today.emptyOwnTitle}</h1>
          <p className="lead">{S.today.emptyOwn}</p>
        </div>
      ) : showPrompt ? (
        <div className="prompt-card stack" style={{ marginBottom: 20, ['--gap' as string]: '10px' }}>
          <span className="kicker">{S.stateWord.sustained}</span>
          <h1 className="h1">{S.today.promptTitle}</h1>
          <p className="small">{S.today.promptNote}</p>
          <div className="btn-group" style={{ marginTop: 4 }}>
            <Link to="/support" className="btn btn-genda">
              {S.today.promptOptions}
            </Link>
            <button type="button" className="btn btn-quiet" onClick={onDismissPrompt} disabled={busy}>
              {S.today.promptNotNow}
            </button>
          </div>
        </div>
      ) : cur ? (
        <div className="today-state">
          <h1 className="h1">{cur.state === 'steady' ? S.today.titleSteady : S.today.titleDrifting}</h1>
          <p className="lead">{cur.state === 'sustained' ? S.today.promptDismissed : cur.reason}</p>
        </div>
      ) : null}

      {cur && feat?.examWeek && cur.state === 'drifting' ? (
        <p className="notice notice--genda" style={{ marginBottom: 16 }}>
          {S.today.examNote}
        </p>
      ) : null}

      {/* Signals */}
      {cur && !emptyOwn ? (
        <section className="card" aria-label={S.today.howYouFeel} style={{ padding: '8px 18px 4px' }}>
          <div className="signal-list" style={{ borderTop: 0 }}>
            <SignalRow
              name={S.today.sleepLabel}
              value={feat?.sleep ?? null}
              mean={cur.baseline.sleepMean}
              sd={cur.baseline.sleepSd}
              z={cur.sleepZ}
              word={cur.available.sleep ? signalWord('sleep', cur.sleepZ) : S.lab.noSignal}
              extra={feat?.sleepHours != null ? S.sheet.sleepHours(feat.sleepHours) : null}
            />
            <SignalRow
              name={S.today.loadLabel}
              value={feat?.load ?? null}
              mean={cur.baseline.loadMean}
              sd={cur.baseline.loadSd}
              z={cur.loadZ}
              word={cur.available.load ? signalWord('load', cur.loadZ) : S.lab.noSignal}
            />
          </div>
        </section>
      ) : null}

      {/* Check-in + nudge */}
      <div className="stack" style={{ marginTop: 20 }}>
        {emptyOwn ? (
          <Link to="/checkin" className="btn btn-primary btn-block">
            {S.today.emptyOwnCta}
          </Link>
        ) : !view.checkinThisWeek && !showPrompt ? (
          <div className="card card--ink stack" style={{ ['--gap' as string]: '12px' }}>
            <div>
              <span className="kicker" style={{ display: 'block', marginBottom: 4 }}>
                {S.today.checkinCardTitle}
              </span>
              <p className="body-15">{S.today.checkinCardBody}</p>
            </div>
            <Link to="/checkin" className="btn btn-primary btn-block">
              {S.today.checkIn}
            </Link>
          </div>
        ) : view.checkinThisWeek ? (
          <p className="nudge-answered">
            <span className="state-mark" data-state="steady" aria-hidden="true">
              <span className="disc" />
            </span>
            {S.today.checkInDone} · {S.today.weekLabel(view.currentWeek)}
          </p>
        ) : null}

        {nudgeText && draft ? (
          <div className="nudge" aria-label="A small suggestion">
            <div>
              <span className="kicker" style={{ display: 'block', marginBottom: 4 }}>
                {nudgeKind === 'exam_plan'
                  ? 'Plan for a hard week'
                  : nudgeKind === 'sleep_earlier'
                    ? 'Sleep'
                    : nudgeKind === 'message_buddy'
                      ? 'Someone you trust'
                      : 'This week'}
              </span>
              <p className="nudge-text">{nudgeText}</p>
              {nudgeHelper ? <p className="nudge-helper">{nudgeHelper}</p> : null}
            </div>
            {todayNudge?.response ? (
              <p className="nudge-answered">
                {todayNudge.response === 'done' ? S.nudge.doneNote : S.nudge.notTodayNote}
              </p>
            ) : (
              <div className="nudge-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onNudgeResponse('done')}
                  disabled={busy || !todayNudge}
                >
                  {S.nudge.done}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={() => onNudgeResponse('not_today')}
                  disabled={busy || !todayNudge}
                >
                  {S.nudge.notToday}
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* Secondary actions */}
        {!emptyOwn ? (
          <div className="today-secondary">
            <Link to="/weeks" className="btn btn-quiet btn-sm">
              {S.today.seeWeeks}
            </Link>
            {!showPrompt ? (
              state.buddy ? (
                <Link to="/support/buddy" className="btn btn-quiet btn-sm">
                  {S.today.messageBuddy(state.buddy.name)}
                </Link>
              ) : (
                <Link to="/you" className="btn btn-quiet btn-sm">
                  {S.today.noBuddy}
                </Link>
              )
            ) : (
              <Link to="/support" className="btn btn-quiet btn-sm">
                {S.nav.support}
              </Link>
            )}
          </div>
        ) : (
          <div className="today-secondary">
            <Link to="/you/history" className="btn btn-quiet btn-sm">
              {S.you.history}
            </Link>
          </div>
        )}
      </div>

      <p className="small" style={{ marginTop: 20 }}>
        {isDemo
          ? `${S.today.demoLabel} ${view.participantId} · ${S.common.demoNote}`
          : view.mode === 'own' && state.baselinePrior?.source === 'survey'
            ? 'Your usual starts from your baseline survey and shifts toward your own check-ins each week.'
            : S.common.privacyNote}
      </p>
      <span className="sr-only" aria-live="polite">
        {cur ? `${STATE_WORD[cur.state]}. ${cur.reason}` : ''}
      </span>
    </div>
  )
}

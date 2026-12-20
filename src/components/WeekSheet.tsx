import { useMemo } from 'react'
import { Sheet } from './Sheet'
import { useApp } from './providers'
import { buildAppView } from '~/lib/app-model'
import { formatFixed } from '~/lib/format'
import { useBootstrap } from '~/lib/queries'
import { S, STATE_WORD } from '~/lib/strings'
import { CHECKIN_QUESTIONS } from '~/lib/survey'
import type { CheckinAnswers } from '~/lib/types'

function answerLabel(id: keyof CheckinAnswers, value: number): string {
  const q = CHECKIN_QUESTIONS.find((item) => item.id === id)
  return q?.options.find((o) => o.value === value)?.label ?? ''
}

export function WeekSheet({ week, onClose }: { week: number | null; onClose: () => void }) {
  const { data } = useBootstrap()
  const { config } = useApp()

  const view = useMemo(
    () =>
      data
        ? buildAppView({ state: data.state, participants: data.participants, replay: data.replay, config })
        : null,
    [data, config],
  )

  if (!data || !view) return <Sheet label="Week" onClose={onClose} mode="route"><span /></Sheet>

  const feat = week === null ? null : (view.features.find((f) => f.weekIndex === week) ?? null)
  const d = week === null ? null : (view.series.find((w) => w.week === week) ?? null)

  if (week === null || !feat || !d) {
    return (
      <Sheet label="Week" onClose={onClose} mode="route">
        <div className="stack">
          <h2 className="h1">No data for that week yet.</h2>
          <p className="body-15 ink-soft">{S.weeks.empty}</p>
          <button type="button" className="btn btn-quiet btn-block" onClick={onClose}>
            {S.common.close}
          </button>
        </div>
      </Sheet>
    )
  }

  const sleepWord = d.available.sleep ? (d.sleepZ > 0.2 ? S.today.laterThanUsual : S.today.closeToUsual) : S.lab.noSignal
  const loadWord = d.available.load ? (d.loadZ > 0.2 ? S.today.heavierThanUsual : S.today.closeToUsual) : S.lab.noSignal
  const c = feat.checkin
  const exam = feat.examWeek

  return (
    <Sheet label={`${S.sheet.weekTitle(week)} details`} onClose={onClose} mode="route">
      <div className="stack" style={{ ['--gap' as string]: '14px' }}>
        <div className="sheet-title-row">
          <div>
            <h2 className="h1">{S.sheet.weekTitle(week)}</h2>
            <p className="small">
              {feat.dateLabel}
              {week === view.currentWeek ? ` · ${S.today.thisWeekWord.toLowerCase()}` : ''}
            </p>
          </div>
          <span className="state-mark tag tag--ink" data-state={d.state}>
            <span className="disc" aria-hidden="true" />
            {STATE_WORD[d.state]}
          </span>
        </div>

        <p className="lead">{d.reason}</p>

        <dl className="fact-list">
          <div className="fact">
            <dt>{S.sheet.sleep}</dt>
            <dd>
              <span className="num">{feat.sleep !== null ? feat.sleep.toFixed(2) : '—'}</span>
              {feat.sleepHours != null ? ` · ${S.sheet.sleepHours(feat.sleepHours)}` : ''} · {sleepWord}
            </dd>
          </div>
          <div className="fact">
            <dt>{S.sheet.load}</dt>
            <dd>
              <span className="num">{feat.load !== null ? feat.load.toFixed(2) : '—'}</span> · {loadWord}
            </dd>
          </div>
          <div className="fact">
            <dt>Exams</dt>
            <dd>
              {exam ? 'Exam or deadline week' : 'No exam or deadline'}
              {exam && d.state === 'drifting' ? ` · ${S.today.examNote}` : ''}
            </dd>
          </div>
          <div className="fact">
            <dt>{S.sheet.checkin}</dt>
            <dd>
              {c ? (
                <>
                  <span>{S.sheet.checkinHeaviness}: </span>
                  <span className="num">{formatFixed(c.heaviness, 2)}</span>
                  <br />
                  <span className="small">
                    {answerLabel('sleep', c.answers.sleep)} sleep · {answerLabel('exhaustion', c.answers.exhaustion)} drained
                    {' · '}
                    {answerLabel('people', c.answers.people).toLowerCase()} on talking to someone
                  </span>
                </>
              ) : (
                S.sheet.noCheckin
              )}
            </dd>
          </div>
          <div className="fact">
            <dt>{S.sheet.driftLabel}</dt>
            <dd>
              <span className="num">{formatFixed(d.drift, 2)}</span> of 1 · {STATE_WORD[d.state]}
            </dd>
          </div>
        </dl>

        <button type="button" className="btn btn-quiet btn-block" onClick={onClose}>
          {S.common.close}
        </button>
      </div>
    </Sheet>
  )
}

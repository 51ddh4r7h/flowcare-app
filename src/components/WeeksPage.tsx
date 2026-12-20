import { Link, useNavigate } from '@tanstack/react-router'
import { useMemo } from 'react'
import { DriftChart } from './DriftChart'
import { useApp } from './providers'
import { buildAppView, buildChartPoints, weekPhrase } from '~/lib/app-model'
import { formatFixed } from '~/lib/format'
import { useBootstrap } from '~/lib/queries'
import { S, STATE_WORD } from '~/lib/strings'

export function WeeksPage() {
  const { data } = useBootstrap()
  const { config } = useApp()
  const navigate = useNavigate()

  const view = useMemo(
    () =>
      data
        ? buildAppView({ state: data.state, participants: data.participants, replay: data.replay, config })
        : null,
    [data, config],
  )

  if (!data || !view) return null

  const points = buildChartPoints(view)
  const hasExam = view.features.some((f) => f.examWeek)
  const rows = [...view.features].reverse()

  return (
    <div className="screen weeks-page">
      <div className="page-head">
        <h1 className="h1">{S.weeks.title}</h1>
        <p className="lead">{S.weeks.intro}</p>
      </div>

      {view.isEmpty ? (
        <div className="empty">
          <h2 className="h2">{S.weeks.title}</h2>
          <p className="body-15">{S.weeks.empty}</p>
          <Link to="/checkin" className="btn btn-primary">
            {S.weeks.emptyCta}
          </Link>
        </div>
      ) : (
        <>
          <section className="card chart-card" aria-label="Drift chart">
            <DriftChart
              points={points}
              summary={S.weeks.chartSummary(points.length)}
              onSelect={(week) => navigate({ to: '/weeks/$week', params: { week: String(week) } })}
            />
            <div className="chart-legend">
              <span>
                <i className="legend-band" aria-hidden="true" /> {S.weeks.band}
              </span>
              <span>
                <i className="legend-line" aria-hidden="true" /> {S.weeks.line}
              </span>
              {hasExam ? (
                <span>
                  <i className="legend-exam" aria-hidden="true" /> {S.weeks.exams}
                </span>
              ) : null}
            </div>
          </section>

          {view.current ? (
            <p className="small" style={{ marginTop: 10 }}>
              <span className="ink-soft">Week {view.current.week} · </span>
              <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{STATE_WORD[view.current.state]}.</strong>{' '}
              {view.current.reason}
            </p>
          ) : null}

          <div className="section-head" style={{ marginTop: 28 }}>
            <h2 className="h2">{S.weeks.listHeading}</h2>
            {view.mode === 'demo' ? <span className="tag">Synthetic</span> : null}
          </div>

          <div className="week-list">
            {rows.map((f) => {
              const d = view.series.find((s) => s.week === f.weekIndex) ?? null
              const phrase = weekPhrase(d)
              return (
                <Link
                  key={f.weekIndex}
                  to="/weeks/$week"
                  params={{ week: String(f.weekIndex) }}
                  className="week-row"
                  data-current={f.weekIndex === view.currentWeek}
                >
                  <span>
                    <span className="kicker" style={{ display: 'block' }}>
                      Week
                    </span>
                    <span className="week-no">{f.weekIndex}</span>
                  </span>
                  <span className="week-meta">
                    <span className="week-dates">
                      {f.dateLabel}
                      {f.examWeek ? ` · ${S.weeks.exams}` : ''}
                    </span>
                    <span className="week-phrase">
                      {f.weekIndex === view.currentWeek ? `${S.today.thisWeekWord} · ` : ''}
                      {phrase}
                    </span>
                  </span>
                  <span className="state-mark" data-state={d?.state ?? 'steady'} aria-hidden="true">
                    <span className="disc" />
                    <span className="num">{d ? formatFixed(d.drift, 2) : '—'}</span>
                  </span>
                  <span className="sr-only">
                    Week {f.weekIndex}, {f.dateLabel}. {phrase}.
                  </span>
                </Link>
              )
            })}
          </div>

          <p className="small" style={{ marginTop: 20 }}>
            {view.mode === 'demo'
              ? `Demo student ${view.participantId} · ${S.common.demoNote}`
              : 'The band is your usual range from your first weeks, pulled toward your starting point. The line is each week’s combined sleep and load.'}
          </p>
        </>
      )}
    </div>
  )
}

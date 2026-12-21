import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatedNumber } from './AnimatedNumber'
import { buildAppView, effectiveDemoParticipantId } from '~/lib/app-model'
import { simulateBandit, type BanditResult } from '~/lib/bandit'
import { CONFIG_BOUNDS, DEMO_CONFIG, type DriftConfig } from '~/lib/config'
import { computeDrift } from '~/lib/drift'
import { explainDrift } from '~/lib/explain'
import { formatInt } from '~/lib/format'
import { bootstrapQuery, useBootstrap } from '~/lib/queries'
import { POPULATION_PRIOR, SEED } from '~/lib/seed-data'
import { S, STATE_WORD } from '~/lib/strings'
import type { Archetype, ReplaySession } from '~/lib/types'
import { replayCommand } from '~/server/fns'
import { useApp } from './providers'

const BanditChart = lazy(() => import('./BanditChart'))

const ARCHETYPES: Archetype[] = ['slow_decline', 'exam_spike', 'steady']
const pct = (v: number) => `${Math.round(v * 100)}%`

/* --------------------------------- Bandit --------------------------------- */

function BanditPanel() {
  const [result, setResult] = useState<BanditResult | null>(null)
  const [running, setRunning] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  const run = () => {
    setRunning(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const res = simulateBandit()
      if (!alive.current) return
      setResult(res)
      setRunning(false)
    }, 420)
  }

  return (
    <div>
      <div className="lab-panel">
        <p className="body-15">{S.bandit.intro}</p>
        <p className="small" style={{ marginTop: 8 }}>
          {S.bandit.simulated}
        </p>
        <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 14 }} onClick={run} disabled={running}>
          {running ? S.bandit.running : S.bandit.run}
        </button>
      </div>

      {result ? (
        <div className="lab-panel">
          <div className="lab-panel-head">
            <h3 className="lab-panel-title">{S.bandit.acceptance}</h3>
          </div>
          <div className="cohort-grid">
            <div className="cohort-stat">
              <span className="lab-stat-label">{S.bandit.thompson}</span>
              <AnimatedNumber
                className="num"
                value={result.thompsonAccepted / result.thompsonTotal}
                format={pct}
                duration={400}
              />
              <span className="small">
                {formatInt(result.thompsonAccepted)} of {formatInt(result.thompsonTotal)} nudges accepted
              </span>
            </div>
            <div className="cohort-stat">
              <span className="lab-stat-label">{S.bandit.fixed}</span>
              <AnimatedNumber className="num" value={result.fixedAccepted / result.fixedTotal} format={pct} duration={400} />
              <span className="small">
                {formatInt(result.fixedAccepted)} of {formatInt(result.fixedTotal)} nudges accepted
              </span>
            </div>
          </div>
          <p className="sr-only">
            {S.bandit.summary(
              `${pct(result.thompsonAccepted / result.thompsonTotal)} (${formatInt(result.thompsonAccepted)} of ${formatInt(result.thompsonTotal)})`,
              `${pct(result.fixedAccepted / result.fixedTotal)} (${formatInt(result.fixedAccepted)} of ${formatInt(result.fixedTotal)})`,
            )}
          </p>
          <Suspense fallback={<p className="small" style={{ marginTop: 12 }}>Loading chart…</p>}>
            <BanditChart points={result.points} />
          </Suspense>
        </div>
      ) : (
        <div className="lab-panel lab-panel--quiet">
          <p className="small">
            Four nudge kinds, {formatInt(60)} simulated students a week for 40 weeks. Acceptance means the student tapped
            “Done”.
          </p>
        </div>
      )}
    </div>
  )
}

/* --------------------------------- Cohort --------------------------------- */

function CohortPanel({ cursorWeek }: { cursorWeek: number }) {
  const { data } = useBootstrap()
  const participants = data?.participants ?? []
  const [group, setGroup] = useState<'all' | Archetype>('all')

  const summaries = useMemo(() => {
    return participants.map((p) => {
      const upto = p.weeks.filter((w) => w.weekIndex <= cursorWeek)
      const series = computeDrift(
        upto.map((w) => ({ week: w.weekIndex, sleep: w.sleep, load: w.load, examWeek: w.examWeek })),
        {},
        POPULATION_PRIOR,
      )
      const cur = series[series.length - 1] ?? null
      return { externalId: p.externalId, archetype: p.archetype, drift: cur?.drift ?? 0, state: cur?.state ?? 'steady' }
    })
  }, [participants, cursorWeek])

  const rows = group === 'all' ? summaries : summaries.filter((s) => s.archetype === group)
  const n = rows.length
  const enough = n >= DEMO_CONFIG.minGroupSize
  const avg = n ? rows.reduce((a, b) => a + b.drift, 0) / n : 0
  const share = n ? rows.filter((r) => r.state !== 'steady').length / n : 0

  return (
    <div className="lab-panel lab-panel--quiet">
      <div className="lab-panel-head">
        <h3 className="lab-panel-title">{S.cohort.title}</h3>
        <span className="tag">{S.lab.week} {cursorWeek}</span>
      </div>
      <p className="small">{S.cohort.intro}</p>
      <div className="chip-row" style={{ margin: '12px 0' }}>
        {(['all', ...ARCHETYPES] as const).map((g) => (
          <button
            key={g}
            type="button"
            className="chip"
            aria-pressed={group === g}
            onClick={() => setGroup(g)}
          >
            {g === 'all' ? 'All students' : S.lab.archetype[g]}
          </button>
        ))}
      </div>
      {enough ? (
        <>
          <div className="cohort-grid">
            <div className="cohort-stat">
              <span className="lab-stat-label">{S.cohort.avgDrift}</span>
              <AnimatedNumber value={avg} format={(v) => v.toFixed(2)} />
            </div>
            <div className="cohort-stat">
              <span className="lab-stat-label">{S.cohort.shareDrifting}</span>
              <AnimatedNumber value={share} format={pct} />
            </div>
          </div>
          <p className="small" style={{ marginTop: 10 }}>
            {S.cohort.groupSize(n)} {S.cohort.synthetic}
          </p>
        </>
      ) : (
        <p className="notice notice--plain">{S.cohort.tooSmall}</p>
      )}
    </div>
  )
}

/* -------------------------------- Lab panel ------------------------------- */

export function LabPanel({ variant = 'dock' }: { variant?: 'dock' | 'route' }) {
  const { data } = useBootstrap()
  const { config, setConfig, resetConfig, isDefaultConfig } = useApp()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'replay' | 'bandit'>('replay')
  const [liveJson, setLiveJson] = useState('')
  const [liveError, setLiveError] = useState(false)
  const [copied, setCopied] = useState(false)
  const stepBusy = useRef(false)

  const state = data?.state ?? null
  const replay: ReplaySession = data?.replay ?? {
    participantId: null,
    weekIndex: 1,
    playing: false,
    speed: 1,
    updatedAt: new Date(0).toISOString(),
  }
  const participants = data?.participants ?? []
  const pid = effectiveDemoParticipantId(state, replay)
  const participant = participants.find((p) => p.externalId === pid) ?? participants[0]
  const total = participant?.weeks.length ?? 10
  const cursor = Math.max(1, Math.min(total, replay.weekIndex || 1))

  const view = useMemo(
    () => buildAppView({ state, participants, replay, config }),
    [state, participants, replay, config],
  )

  // In the dock, a replay cursor only makes sense once the profile is in demo mode.
  const isDemo = state?.profile.mode === 'demo'
  const cur = view.current

  const applyReplay = useCallback(
    (next: ReplaySession) => {
      queryClient.setQueryData(bootstrapQuery.queryKey, (old) => (old ? { ...old, replay: next } : old))
    },
    [queryClient],
  )

  const runAction = useCallback(
    async (
      action: 'select' | 'play' | 'pause' | 'step' | 'jump' | 'speed' | 'reset',
      extra: { participantId?: string; weekIndex?: number; speed?: 1 | 2 | 4 } = {},
    ) => {
      const res = await replayCommand({ data: { action, participantId: extra.participantId ?? pid, ...extra } })
      applyReplay(res.replay)
      return res
    },
    [applyReplay, pid],
  )

  // Replay timer: one step per replayMsPerWeek / speed while playing.
  useEffect(() => {
    if (!replay.playing) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const ms = Math.max(180, config.replayMsPerWeek / replay.speed)
    const tick = async () => {
      if (stepBusy.current) return
      stepBusy.current = true
      try {
        const res = await replayCommand({ data: { action: 'step', participantId: pid } })
        if (cancelled) return
        applyReplay(res.replay)
        if (res.replay.playing) timer = setTimeout(tick, ms)
      } catch {
        /* leave the replay paused if a step fails */
      } finally {
        stepBusy.current = false
      }
    }
    timer = setTimeout(tick, ms)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [replay.playing, replay.speed, pid, config.replayMsPerWeek, applyReplay])

  // Live API panel follows the replay cursor.
  useEffect(() => {
    if (tab !== 'replay') return
    let cancelled = false
    setLiveError(false)
    fetch(`/api/mood/live?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error('bad status')
        return r.json()
      })
      .then((json) => {
        if (!cancelled) setLiveJson(JSON.stringify(json, null, 2))
      })
      .catch(() => {
        if (!cancelled) setLiveError(true)
      })
    return () => {
      cancelled = true
    }
  }, [tab, replay.weekIndex, replay.participantId, state?.profile.id, state?.profile.mode])

  const pickParticipant = (id: string) => {
    if (id === pid) return
    void runAction('select', { participantId: id })
  }

  const lines = cur ? explainDrift(cur, config) : []

  const curFeat = view.currentFeature

  return (
    <section className={`lab${variant === 'dock' ? '' : ' lab--route'}`} aria-label="Lab">
      <div className="lab-head">
        <h2 className="h2">
          <span>Lab</span>
          <span className="tag">Demo values</span>
        </h2>
        <p className="body-15" style={{ marginTop: 6 }}>
          {S.lab.intro}
        </p>
        <p className="lab-honest" role="note">
          <span aria-hidden="true">◆</span>
          <span>{S.lab.honest}</span>
        </p>
      </div>

      <div className="lab-tabs" role="tablist" aria-label="Lab sections">
        <button
          type="button"
          role="tab"
          className="lab-tab"
          aria-selected={tab === 'replay'}
          onClick={() => setTab('replay')}
        >
          {S.lab.tabReplay}
        </button>
        <button
          type="button"
          role="tab"
          className="lab-tab"
          aria-selected={tab === 'bandit'}
          onClick={() => setTab('bandit')}
        >
          {S.lab.tabBandit}
        </button>
      </div>

      {tab === 'replay' ? (
        <div role="tabpanel" aria-label={S.lab.tabReplay}>
          {/* Now */}
          <div className="lab-panel">
            <div className="lab-panel-head">
              <h3 className="lab-panel-title">
                {participant?.externalId ?? pid} · {S.lab.week} {cursor} / {total}
              </h3>
              <span className={`tag${cur?.state === 'sustained' ? ' tag--genda' : cur?.state === 'drifting' ? ' tag--ink' : ''}`}>
                {participant?.archetype ? S.lab.archetype[participant.archetype] : S.lab.syntheticTag}
              </span>
            </div>
            <div className="lab-now">
              <div className="lab-big">
                <div>
                  <span className="lab-stat-label">{S.lab.drift}</span>
                  <AnimatedNumber
                    className="num display"
                    value={cur?.drift ?? 0}
                    format={(v) => v.toFixed(2)}
                  />
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span className="lab-state-word">{cur ? S.lab.stateNames[cur.state] : S.lab.noSignal}</span>
                  <span className="small" style={{ display: 'block' }}>
                    {cur ? STATE_WORD[cur.state] : ''}
                  </span>
                </div>
              </div>
              <div className="lab-stat">
                <span className="lab-stat-label">{S.lab.sleep}</span>
                <span className="lab-stat-value">
                  {curFeat?.sleep != null ? curFeat.sleep.toFixed(2) : '—'}{' '}
                  <span style={{ color: 'var(--ink-soft)' }}>z {cur ? cur.sleepZ.toFixed(2) : '—'}</span>
                </span>
              </div>
              <div className="lab-stat">
                <span className="lab-stat-label">{S.lab.load}</span>
                <span className="lab-stat-value">
                  {curFeat?.load != null ? curFeat.load.toFixed(2) : '—'}{' '}
                  <span style={{ color: 'var(--ink-soft)' }}>z {cur ? cur.loadZ.toFixed(2) : '—'}</span>
                </span>
              </div>
              <div className="lab-stat">
                <span className="lab-stat-label">{S.lab.checkin}</span>
                <span className="lab-stat-value">
                  {curFeat?.checkinHeaviness != null ? curFeat.checkinHeaviness.toFixed(2) : S.lab.noSignal}{' '}
                  <span style={{ color: 'var(--ink-soft)' }}>z {cur && cur.available.checkin ? cur.checkinZ.toFixed(2) : '—'}</span>
                </span>
              </div>
              <div className="lab-stat" style={{ gridColumn: '1 / -1' }}>
                <span className="lab-stat-label">{S.lab.examFlag}</span>
                <span className="lab-stat-value">{curFeat?.examWeek ? S.lab.yes : S.lab.no}</span>
              </div>
            </div>
          </div>

          {/* Replay controls */}
          <div className="lab-panel">
            <div className="lab-panel-head">
              <h3 className="lab-panel-title">{S.lab.pickParticipant}</h3>
              <span className="small">Synthetic</span>
            </div>
            {ARCHETYPES.map((arch) => {
              const group = participants.filter((p) => p.archetype === arch)
              if (!group.length) return null
              return (
                <div key={arch} style={{ marginBottom: 8 }}>
                  <span className="kicker" style={{ display: 'block', marginBottom: 2 }}>
                    {S.lab.archetype[arch]}
                  </span>
                  <div className="chip-row">
                    {group.map((p) => (
                      <button
                        key={p.externalId}
                        type="button"
                        className="chip chip--demo"
                        aria-pressed={p.externalId === pid}
                        onClick={() => pickParticipant(p.externalId)}
                      >
                        {p.externalId}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}

            <div className="lab-control" style={{ marginTop: 12 }}>
              <div className="lab-control-head">
                <label htmlFor="lab-week">Jump to week</label>
                <output htmlFor="lab-week">
                  {S.lab.week} {cursor}
                </output>
              </div>
              <input
                id="lab-week"
                className="lab-range"
                type="range"
                min={1}
                max={total}
                step={1}
                value={cursor}
                onChange={(e) => void runAction('jump', { weekIndex: Number(e.target.value) })}
              />
            </div>

            <div className="lab-replay-bar">
              {replay.playing ? (
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => void runAction('pause')}>
                  Pause
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void runAction('play')}>
                  {cursor >= total ? 'Play from week 1' : 'Play'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => void runAction('step')}
                disabled={cursor >= total}
              >
                {S.lab.step}
              </button>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => void runAction('reset')}>
                {S.lab.reset}
              </button>
            </div>
            <div className="lab-speed">
              <span className="kicker">{S.lab.speed}</span>
              <div className="seg" role="group" aria-label={S.lab.speed}>
                {([1, 2, 4] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    aria-pressed={replay.speed === sp}
                    onClick={() => void runAction('speed', { speed: sp })}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Detector */}
          <div className="lab-panel">
            <div className="lab-panel-head">
              <h3 className="lab-panel-title">{S.lab.detector}</h3>
              <button type="button" className="btn btn-text btn-sm" onClick={resetConfig} disabled={isDefaultConfig}>
                {S.lab.resetDetector}
              </button>
            </div>
            <div className="lab-controls">
              <RangeControl
                id="lab-drift-low"
                label={S.lab.driftCutoff}
                value={config.driftLow}
                min={CONFIG_BOUNDS.driftLow.min}
                max={CONFIG_BOUNDS.driftLow.max}
                step={CONFIG_BOUNDS.driftLow.step}
                format={(v) => v.toFixed(2)}
                onChange={(v) => setConfig({ driftLow: v })}
              />
              <RangeControl
                id="lab-drift-high"
                label={S.lab.driftHigh}
                value={config.driftHigh}
                min={CONFIG_BOUNDS.driftHigh.min}
                max={CONFIG_BOUNDS.driftHigh.max}
                step={CONFIG_BOUNDS.driftHigh.step}
                format={(v) => v.toFixed(2)}
                onChange={(v) => setConfig({ driftHigh: v })}
              />
              <RangeControl
                id="lab-weeks"
                label={S.lab.consecutive}
                value={config.sustainedWeeks}
                min={CONFIG_BOUNDS.sustainedWeeks.min}
                max={CONFIG_BOUNDS.sustainedWeeks.max}
                step={CONFIG_BOUNDS.sustainedWeeks.step}
                format={(v) => String(v)}
                onChange={(v) => setConfig({ sustainedWeeks: Math.round(v) })}
              />
              <RangeControl
                id="lab-baseline"
                label={S.lab.baselineWeeks}
                value={config.baselineWeeks}
                min={CONFIG_BOUNDS.baselineWeeks.min}
                max={CONFIG_BOUNDS.baselineWeeks.max}
                step={CONFIG_BOUNDS.baselineWeeks.step}
                format={(v) => String(v)}
                onChange={(v) => setConfig({ baselineWeeks: Math.round(v) })}
              />
              <RangeControl
                id="lab-prior"
                label={S.lab.priorWeight}
                value={config.priorStrength}
                min={CONFIG_BOUNDS.priorStrength.min}
                max={CONFIG_BOUNDS.priorStrength.max}
                step={CONFIG_BOUNDS.priorStrength.step}
                format={(v) => `k ${v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)}`}
                onChange={(v) => setConfig({ priorStrength: v })}
              />
              <div className="lab-switch">
                <span>{S.lab.examGuard}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.examGuard}
                  aria-label={S.lab.examGuard}
                  className="switch"
                  onClick={() => setConfig({ examGuard: !config.examGuard })}
                />
              </div>
            </div>
            <p className="small" style={{ marginTop: 10 }}>
              {isDefaultConfig ? S.lab.defaultConfig : S.lab.changedConfig}
            </p>
          </div>

          {/* Explanation */}
          <div className="lab-panel">
            <div className="lab-panel-head">
              <h3 className="lab-panel-title">{S.lab.explanation}</h3>
            </div>
            {lines.length ? (
              <ul className="lab-explain">
                {lines.map((l, i) => (
                  <li key={i} data-tone={l.tone} className={l.tone === 'genda' ? 'lab-explain-y' : undefined}>
                    <span>{l.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small">{S.lab.noSignal}</p>
            )}
          </div>

          {/* Live JSON */}
          <div className="lab-panel">
            <div className="lab-panel-head">
              <h3 className="lab-panel-title">{S.lab.liveJson}</h3>
              <a
                className="link"
                href={`/api/mood?participant=${encodeURIComponent(pid)}&week=${cursor}`}
                target="_blank"
                rel="noreferrer"
              >
                /api/mood
              </a>
            </div>
            <pre className="lab-json" aria-live="off">
              {liveError ? 'Could not reach /api/mood/live.' : liveJson || '{ }'}
            </pre>
            <p className="small" style={{ marginTop: 8 }}>
              The API always uses the demo values and the replay cursor. <code>stress</code> is the load signal (0–1);
              <code> state</code> is 0 steady, 1 drifting, 2 sustained.
            </p>
            <div className="lab-td-row">
              <p className="small">{S.lab.tdHint}</p>
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => {
                  if (typeof navigator === 'undefined' || !navigator.clipboard) return
                  void navigator.clipboard
                    .writeText(`${window.location.origin}/api/mood/live`)
                    .then(() => setCopied(true))
                    .catch(() => setCopied(false))
                }}
              >
                {copied ? S.lab.tdCopied : S.lab.tdCopy}
              </button>
              <span className="sr-only" role="status">
                {copied ? S.lab.tdCopied : ''}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div role="tabpanel" aria-label={S.lab.tabBandit}>
          <BanditPanel />
        </div>
      )}

      {/* Dataset honesty */}
      <div className="lab-panel lab-panel--quiet">
        <div className="lab-panel-head">
          <h3 className="lab-panel-title">{S.lab.dataset}</h3>
        </div>
        <p className="small">{S.lab.datasetLine(formatInt(SEED.dryad.rows), SEED.dryad.weeks[SEED.dryad.weeks.length - 1])}</p>
        <p className="small" style={{ marginTop: 6 }}>
          DOI {SEED.dryad.doi} · mirror: {SEED.dryad.mirror.replace('https://', '')} · replays use seed {SEED.seed}.
        </p>
      </div>

      <CohortPanel cursorWeek={cursor} />

      {!isDemo && variant === 'dock' ? (
        <p className="small" style={{ marginTop: 4 }}>
          {state ? 'This profile is on “Start fresh”. Replaying below moves the Lab only.' : 'Finish onboarding to link a demo student to the app.'}
        </p>
      ) : null}
    </section>
  )
}

function RangeControl({
  id,
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  onChange: (v: number) => void
}) {
  return (
    <div className="lab-control">
      <div className="lab-control-head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{format(value)}</output>
      </div>
      <input
        id={id}
        className="lab-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}

export type { DriftConfig }

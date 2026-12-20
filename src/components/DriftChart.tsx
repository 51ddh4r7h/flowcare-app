import type { PointerEvent as ReactPointerEvent } from 'react'
import type { ChartPoint } from '~/lib/app-model'
import { STATE_WORD } from '~/lib/strings'

const W = 360
const H = 210
const PAD_L = 16
const PAD_R = 16
const Y_TOP = 24
const Y_BOT = 166
const PLOT_W = W - PAD_L - PAD_R

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v))
}

/**
 * Hand-built SVG drift chart. Two inks: the neel band is the student's usual range (baseline
 * mean ± SD), the genda line is the weekly signal; where the line leaves the band the gap is
 * overprinted in genda. Exam weeks are hairline crop marks labelled "exams".
 */
export function DriftChart({
  points,
  summary,
  onSelect,
}: {
  points: ChartPoint[]
  summary: string
  onSelect?: (week: number) => void
}) {
  const n = points.length
  if (n === 0) return null

  const xAt = (i: number) => PAD_L + (n === 1 ? PLOT_W / 2 : (i * PLOT_W) / (n - 1))
  const yAt = (v: number) => Y_BOT - clamp(v, 0, 1) * (Y_BOT - Y_TOP)

  const bandTop = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.bandHigh).toFixed(1)}`).join(' ')
  const bandBottomRev = [...points]
    .reverse()
    .map((p, ri) => `L${xAt(n - 1 - ri).toFixed(1)},${yAt(p.bandLow).toFixed(1)}`)
    .join(' ')
  const bandArea = `${bandTop} ${bandBottomRev} Z`
  const bandLowLine = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.bandLow).toFixed(1)}`).join(' ')
  const bandHighLine = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.bandHigh).toFixed(1)}`).join(' ')

  // Signal line, broken at missing weeks.
  let linePath = ''
  let penDown = false
  points.forEach((p, i) => {
    if (p.signal === null) {
      penDown = false
      return
    }
    linePath += `${penDown ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(p.signal).toFixed(1)} `
    penDown = true
  })

  // Departure fills: each run of off-band weeks, closed against the band edge it left.
  const departurePaths: string[] = []
  const edgeAt = (i: number) => {
    const p = points[i]
    if (p.signal === null || p.departure <= 0) return p.signal
    return p.departureSide < 0 ? p.bandLow : p.bandHigh
  }
  let runStart: number | null = null
  for (let i = 0; i <= n; i++) {
    const off = i < n && points[i].departure > 0 && points[i].signal !== null
    if (off && runStart === null) runStart = i
    if (!off && runStart !== null) {
      const a = Math.max(0, runStart - 1)
      const b = Math.min(n - 1, i)
      const forward: string[] = []
      const back: string[] = []
      for (let k = a; k <= b; k++) {
        const s = points[k].signal
        if (s === null || edgeAt(k) === null) continue
        forward.push(`${forward.length === 0 ? 'M' : 'L'}${xAt(k).toFixed(1)},${yAt(s).toFixed(1)}`)
        back.unshift(`L${xAt(k).toFixed(1)},${yAt(edgeAt(k) as number).toFixed(1)}`)
      }
      if (forward.length > 1) departurePaths.push(`${forward.join(' ')} ${back.join(' ')} Z`)
      runStart = null
    }
  }

  // Exam-week groups: one hairline per exam week, one label centred over a run of exam weeks.
  const examGroups: Array<{ indices: number[] }> = []
  points.forEach((p, i) => {
    if (!p.examWeek) return
    const last = examGroups[examGroups.length - 1]
    if (last && last.indices[last.indices.length - 1] === i - 1) last.indices.push(i)
    else examGroups.push({ indices: [i] })
  })

  const last = n - 1
  const handlePointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!onSelect) return
    const wrap = e.currentTarget
    const svg = wrap.querySelector('svg')
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const xInView = ((e.clientX - rect.left) / rect.width) * W
    if (n === 1) {
      onSelect(points[0].week)
      return
    }
    const idx = Math.round(((xInView - PAD_L) / PLOT_W) * (n - 1))
    if (idx >= 0 && idx < n) onSelect(points[clamp(idx, 0, n - 1)].week)
  }

  return (
    <div
      className="chart-wrap no-print"
      role="img"
      aria-label={summary}
      tabIndex={onSelect ? 0 : undefined}
      onPointerDown={handlePointer}
      style={{ cursor: onSelect ? 'pointer' : undefined }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
        {/* horizontal guides */}
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1={PAD_L} x2={W - PAD_R} y1={yAt(g)} y2={yAt(g)} stroke="var(--rule)" strokeWidth="1" />
        ))}

        {/* usual band */}
        <path d={bandArea} className="chart-band" />
        <path d={bandLowLine} className="chart-band-edge" />
        <path d={bandHighLine} className="chart-band-edge" />

        {/* departures */}
        {departurePaths.map((d, i) => (
          <path key={i} d={d} className="chart-departure" />
        ))}

        {/* exam weeks */}
        {examGroups.map((g, gi) => {
          const firstX = xAt(g.indices[0])
          const lastX = xAt(g.indices[g.indices.length - 1])
          const mid = clamp((firstX + lastX) / 2, 24, W - 24)
          return (
            <g key={gi}>
              {g.indices.map((i) => (
                <line key={i} x1={xAt(i)} x2={xAt(i)} y1={16} y2={Y_BOT} className="chart-exam" />
              ))}
              <text x={mid} y={11} textAnchor="middle" className="chart-label--exams">
                exams
              </text>
            </g>
          )
        })}

        {/* axis + crop ticks + week numbers */}
        <line x1={PAD_L} x2={W - PAD_R} y1={Y_BOT} y2={Y_BOT} className="chart-axis" />
        {points.map((p, i) => {
          const x = xAt(i)
          const isCurrent = i === last
          return (
            <g key={p.week}>
              <line x1={x} x2={x} y1={18} y2={24} className="chart-crop" />
              <line x1={x} x2={x} y1={Y_BOT} y2={Y_BOT + 5} className="chart-crop" />
              <text
                x={clamp(x, 8, W - 8)}
                y={Y_BOT + 20}
                textAnchor="middle"
                className={isCurrent ? 'chart-label' : 'chart-label chart-label--soft'}
              >
                {p.week}
              </text>
            </g>
          )
        })}

        {/* weekly signal */}
        <path d={linePath} className="chart-line" />

        {/* dots */}
        {points.map((p, i) => {
          if (p.signal === null) return null
          const isCurrent = i === last
          const cls = isCurrent
            ? 'chart-dot chart-dot--current'
            : p.state === 'sustained'
              ? 'chart-dot chart-dot--sustained'
              : p.state === 'drifting'
                ? 'chart-dot chart-dot--off'
                : 'chart-dot'
          return <circle key={p.week} cx={xAt(i)} cy={yAt(p.signal)} r={isCurrent ? 6 : 4} className={cls} />
        })}
      </svg>

      {/* The same data as a table for screen readers. */}
      <div className="sr-only">
      <table>
        <caption>{summary}</caption>
        <thead>
          <tr>
            <th scope="col">Week</th>
            <th scope="col">This week</th>
            <th scope="col">Your usual</th>
            <th scope="col">State</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.week}>
              <th scope="row">Week {p.week}</th>
              <td>{p.signal === null ? 'No data' : p.signal.toFixed(2)}</td>
              <td>
                {p.bandLow.toFixed(2)} to {p.bandHigh.toFixed(2)}
              </td>
              <td>{STATE_WORD[p.state]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  )
}

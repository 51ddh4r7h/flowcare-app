import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { BanditPoint } from '~/lib/bandit'

const axisTick = { fill: 'var(--ink-soft)', fontSize: 13, fontFamily: "'Bricolage Grotesque', system-ui, sans-serif" }

/** Loaded lazily from the Lab's Bandit tab so Recharts stays out of the main bundle. */
export default function BanditChart({ points }: { points: BanditPoint[] }) {
  return (
    <div className="lab-bandit-chart" role="img" aria-label="Line chart of nudge acceptance rate by week for Thompson sampling and fixed rotation">
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 4, left: -14 }}>
          <CartesianGrid stroke="var(--rule)" vertical={false} />
          <XAxis
            dataKey="week"
            tick={axisTick}
            tickLine={false}
            axisLine={{ stroke: 'var(--rule-strong)' }}
            tickFormatter={(w: number) => (w === 1 || w % 10 === 0 ? String(w) : '')}
            interval={0}
          />
          <YAxis
            domain={[0, 1]}
            ticks={[0, 0.25, 0.5, 0.75, 1]}
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
          />
          <Tooltip
            formatter={(value) => `${Math.round(Number(value) * 100)}%`}
            labelFormatter={(w) => `Week ${w}`}
            contentStyle={{
              background: 'var(--raised)',
              border: '1px solid var(--ink)',
              borderRadius: 2,
              fontFamily: "'Bricolage Grotesque', system-ui, sans-serif",
              fontSize: 13,
              color: 'var(--ink)',
            }}
            itemStyle={{ color: 'var(--ink)' }}
            labelStyle={{ color: 'var(--ink-soft)' }}
          />
          <Line
            type="monotone"
            dataKey="thompson"
            name="Thompson sampling"
            stroke="var(--neel)"
            strokeWidth={2.5}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="fixed"
            name="Fixed rotation"
            stroke="var(--genda)"
            strokeWidth={2.5}
            strokeDasharray="6 4"
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <div className="bandit-legend" aria-hidden="true">
        <span>
          <i className="bandit-swatch" /> Thompson sampling
        </span>
        <span>
          <i className="bandit-swatch bandit-swatch--genda" /> Fixed rotation
        </span>
      </div>
    </div>
  )
}

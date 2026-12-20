import type { DriftConfig } from './config'
import type { WeekDrift } from './drift'

export type ExplainLine = { text: string; tone?: 'genda' }

/**
 * Plain-language trace of how the detector reached this week's state. Shown in the Lab so the
 * method is inspectable, with every number coming from the same pure function the app uses.
 */
export function explainDrift(cur: WeekDrift, config: DriftConfig): ExplainLine[] {
  const lines: ExplainLine[] = []
  const ownWeight = Math.round(cur.baseline.weight * 100)
  const priorWeight = 100 - ownWeight

  lines.push({
    text: `Baseline from the first ${Math.min(config.baselineWeeks, cur.week)} week${Math.min(config.baselineWeeks, cur.week) === 1 ? '' : 's'} of this series. After ${cur.week} week${cur.week === 1 ? '' : 's'}, own weeks carry ${ownWeight}% and the prior carries ${priorWeight}% (k = ${config.priorStrength}).`,
  })
  lines.push({
    text: `Usual sleep ${cur.baseline.sleepMean.toFixed(2)} ± ${cur.baseline.sleepSd.toFixed(2)}, usual load ${cur.baseline.loadMean.toFixed(2)} ± ${cur.baseline.loadSd.toFixed(2)} (SDs have a floor).`,
  })

  const zParts: string[] = []
  if (cur.available.sleep) {
    zParts.push(
      cur.sleepZ > 0
        ? `sleep is ${cur.sleepZ.toFixed(2)} SD later than usual`
        : 'sleep is at or better than usual (0)',
    )
  }
  if (cur.available.load) {
    zParts.push(
      cur.loadZ > 0 ? `load is ${cur.loadZ.toFixed(2)} SD heavier than usual` : 'load is at or lighter than usual (0)',
    )
  }
  if (cur.available.checkin) {
    zParts.push(
      cur.checkinZ > 0
        ? `check-in heaviness is ${cur.checkinZ.toFixed(2)} SD above usual`
        : 'check-in heaviness is at or below usual (0)',
    )
  }
  if (zParts.length === 0) lines.push({ text: 'No signals this week yet.' })
  else lines.push({ text: `Harmful direction only: ${zParts.join('; ')}.` })

  lines.push({
    text: `Mean harmful z = ${cur.meanZ.toFixed(2)} → drift = 1 − e^(−${cur.meanZ.toFixed(2)} / ${config.driftScale}) = ${cur.drift.toFixed(2)}.`,
  })

  const above = cur.drift >= config.driftLow
  lines.push({
    text: above
      ? `Drift ${cur.drift.toFixed(2)} is at or above the cutoff ${config.driftLow.toFixed(2)}, so this week is drifting.`
      : `Drift ${cur.drift.toFixed(2)} is below the cutoff ${config.driftLow.toFixed(2)}, so this week is steady.`,
    tone: above ? 'genda' : undefined,
  })

  if (cur.examWeek) {
    lines.push({
      text: above
        ? config.examGuard
          ? 'This is an exam week, so it pauses the count instead of adding to it.'
          : 'Exam guard is off, so this exam week counts like any other week.'
        : 'This is an exam week, but drift is below the cutoff so the count is unaffected.',
      tone: 'genda',
    })
  }

  if (config.sustainedWeeks <= 1) {
    lines.push({
      text: above ? 'With 1 consecutive week needed, drifting becomes sustained at once.' : 'Consecutive weeks needed: 1.',
    })
  } else if (above) {
    lines.push({
      text:
        cur.run >= config.sustainedWeeks
          ? `Counted drifting weeks in a row: ${cur.run}, which meets the ${config.sustainedWeeks} needed, so this week is sustained.`
          : `Counted drifting weeks in a row: ${cur.run} of ${config.sustainedWeeks} needed. One more drifting week (not an exam week) would make it sustained.`,
    })
  } else {
    lines.push({
      text: `Counted drifting weeks in a row resets to 0 (${config.sustainedWeeks} needed for sustained).`,
    })
  }

  return lines
}

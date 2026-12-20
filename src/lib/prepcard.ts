/**
 * Prep card: one printed sheet in plain sentences about the last three weeks compared with the
 * student's own usual. No scores, no labels. Built from the detector's last PREP_CARD_WEEKS weeks.
 */
import type { AppView } from './app-model'
import { PREP_CARD_WEEKS } from './config'
import { S } from './strings'
import type { ProfileState } from './types'

export type PrepCard = {
  rows: Array<{ key: 'sleep' | 'load' | 'checkins'; label: string; text: string }>
  weeksUsed: number
  note: string
  firstName: string
}

export function buildPrepCard(view: AppView, state: ProfileState | null): PrepCard {
  const rows = S.prep.rows
  const recent = view.series.slice(-PREP_CARD_WEEKS)

  // Sleep
  const sleepZ = recent.filter((r) => r.available.sleep && typeof r.baseline.sleepSd === 'number').map((r) => r.sleepZ)
  const sleepWeeks = sleepZ.length
  let sleepText: string = rows.sleepNone
  if (sleepWeeks > 0) {
    const elevated = sleepZ.filter((z) => z > 0.55).length
    sleepText = elevated * 2 > sleepWeeks ? rows.sleepLater(sleepWeeks) : rows.sleepUsual(sleepWeeks)
  }

  // Load
  const loadZ = recent.filter((r) => r.available.load).map((r) => r.loadZ)
  const loadWeeks = loadZ.length
  let loadText: string = rows.loadNone
  if (loadWeeks > 0) {
    const elevated = loadZ.filter((z) => z > 0.55).length
    if (elevated * 2 > loadWeeks) loadText = rows.loadHeavier(loadWeeks)
    else if (elevated > 0) loadText = rows.loadMixed
    else loadText = rows.loadUsual(loadWeeks)
  }

  // Check-ins
  const checkinZ = recent.filter((r) => r.available.checkin).map((r) => r.checkinZ)
  let checkinText: string = rows.checkinNone
  if (checkinZ.length > 0) {
    const avg = checkinZ.reduce((a, b) => a + b, 0) / checkinZ.length
    checkinText = avg > 0.5 ? rows.checkinHeavier : rows.checkinUsual
  }

  return {
    rows: [
      { key: 'sleep', label: S.prep.sleep, text: sleepText },
      { key: 'load', label: S.prep.load, text: loadText },
      { key: 'checkins', label: S.prep.checkins, text: checkinText },
    ],
    weeksUsed: recent.length,
    note: state?.prepNote ?? '',
    firstName: state?.profile.firstName ?? '',
  }
}

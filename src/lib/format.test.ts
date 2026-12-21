import { describe, expect, it } from 'vitest'
import { formatDateRange, formatFullDate, mondayOfWeek, toDateOnly, weekDateRange } from './format'

/**
 * The app pins calendar days and times to Asia/Kolkata so SSR (usually UTC) and the browser
 * render identical text. These timestamps are chosen so UTC and IST disagree about the date.
 */
describe('app calendar (Asia/Kolkata)', () => {
  const lateEveningUtc = '2026-12-20T18:40:00.000Z' // 00:10 on 21 Dec in IST

  it('formats full dates on the IST calendar, not the host timezone', () => {
    expect(formatFullDate(lateEveningUtc)).toBe('21 Dec 2026')
    expect(formatFullDate('2026-12-20T12:00:00.000Z')).toBe('20 Dec 2026')
  })

  it('derives the day key and week start from IST', () => {
    expect(toDateOnly(new Date(lateEveningUtc))).toBe('2026-12-21')
    expect(mondayOfWeek(lateEveningUtc)).toBe('2026-12-21')
    // Sunday evening IST is still the same Monday-start week.
    expect(mondayOfWeek('2026-12-20T14:00:00.000Z')).toBe('2026-12-14')
  })

  it('labels week ranges', () => {
    expect(weekDateRange('2026-08-31', 1).label).toBe('31 Aug–6 Sep')
    expect(weekDateRange('2026-08-31', 7).label).toBe('12–18 Oct')
    expect(formatDateRange('2026-09-28', '2026-10-04')).toBe('28 Sep–4 Oct')
  })
})

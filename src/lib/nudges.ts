/**
 * Preventive nudges: a plain rule table, no ML. Shown on Today once this week's check-in is done.
 * Never more than one nudge a day (enforced by ensureNudge on the server) and never in the
 * sustained state, where the support prompt takes the slot.
 */
import type { AppView } from './app-model'
import { DEMO_CONFIG, type DriftConfig } from './config'
import { daysBetween } from './format'
import { helpPhrase } from './survey'
import type { NudgeKind, ProfileState } from './types'

export type NudgeDraft = { kind: NudgeKind; text: string; helper: string | null }

function examAhead(view: AppView, state: ProfileState | null): { ahead: boolean; word: 'Exams' | 'Deadlines' } {
  const hardWeeks = state?.baselineSurvey?.hardWeeks ?? []
  const namesExams = hardWeeks.includes('exams')
  const namesDeadlines = hardWeeks.includes('deadlines')
  const word: 'Exams' | 'Deadlines' = namesDeadlines && !namesExams ? 'Deadlines' : 'Exams'

  if (view.mode === 'demo') {
    // In replay we can see next week in the data.
    if (view.nextFeature?.examWeek) return { ahead: true, word: namesDeadlines && !namesExams ? 'Deadlines' : 'Exams' }
    return { ahead: false, word }
  }
  // Own mode has no calendar of exams; the baseline survey says which weeks are usually hardest,
  // so the plan is offered while the student is off their usual during that kind of term.
  if ((namesExams || namesDeadlines) && view.current?.state === 'drifting') return { ahead: true, word }
  return { ahead: false, word }
}

export function selectNudge(opts: { view: AppView; state: ProfileState; config?: Partial<DriftConfig> }): NudgeDraft | null {
  const { view, state } = opts
  const cur = view.current

  if (!cur) {
    return {
      kind: 'steady_note',
      text: 'Check in when you can. One short check-in starts your usual.',
      helper: null,
    }
  }
  if (cur.state === 'sustained') return null // the support prompt takes this slot
  if (!view.checkinThisWeek) return null // Today shows "Check in" instead

  // 1. Exam or deadline week ahead: plan with the student's own "what helps" answer.
  const exam = examAhead(view, state)
  if (exam.ahead) {
    const phrase = helpPhrase(state.baselineSurvey?.helps)
    return {
      kind: 'exam_plan',
      text: `${exam.word} soon. Last time, ${phrase} helped. Plan one this week.`,
      helper: 'A small plan you choose, not another task.',
    }
  }

  // 2. Sleep drifting later.
  const sleepIsDriver = cur.dominant === 'sleep' || cur.sleepZ >= cur.loadZ
  if (cur.state === 'drifting' && sleepIsDriver && cur.sleepZ > 0.2) {
    return {
      kind: 'sleep_earlier',
      text: 'Try winding down 30 minutes earlier tonight.',
      helper: 'Aim for your usual lights-out, not a perfect one.',
    }
  }

  // 3. Heavier check-in and no one trusted contacted this week (question 5 = "No").
  const c = view.checkinThisWeek
  if (c && c.answers.people === 2 && (cur.checkinZ >= 0.5 || cur.loadZ >= 0.6 || c.heaviness >= 0.55)) {
    const name = state.buddy?.name
    return {
      kind: 'message_buddy',
      text: 'Message someone you trust today?',
      helper: name ? `A draft is ready for ${name}.` : 'Add a buddy in You and a draft is ready to go.',
    }
  }

  // 4. Drifting for another reason: gentle sleep note or a plain steady note.
  if (cur.state === 'drifting') {
    if (cur.sleepZ > 0.2) {
      return {
        kind: 'sleep_earlier',
        text: 'Try winding down 30 minutes earlier tonight.',
        helper: 'Aim for your usual lights-out, not a perfect one.',
      }
    }
    return {
      kind: 'steady_note',
      text: 'This week felt heavier than usual. Keep your usual routines where you can.',
      helper: null,
    }
  }

  // 5. Steady: a short note naming what held steady, no task.
  const names: string[] = []
  if (cur.available.sleep) names.push('Sleep')
  if (cur.available.load) names.push('load')
  const text = names.length ? `${names.join(' and ')} held steady this week.` : 'Your week held steady.'
  return { kind: 'steady_note', text, helper: 'Nothing to do. Keep your usual rhythm.' }
}

/**
 * The sustained prompt shows when the state is sustained, unless "Not now" was tapped within the
 * last 7 days AND drift has not worsened by at least worsenDelta since then.
 */
export function promptVisible(view: AppView, state: ProfileState | null, now: Date = new Date()): boolean {
  const cur = view.current
  if (!cur || cur.state !== 'sustained') return false
  if (!state?.promptDismissedAt) return true
  const days = daysBetween(state.promptDismissedAt, now)
  const dismissedDrift = state.promptDismissedDrift ?? 0
  if (days < DEMO_CONFIG.promptMuteDays && cur.drift < dismissedDrift + DEMO_CONFIG.worsenDelta) return false
  return true
}

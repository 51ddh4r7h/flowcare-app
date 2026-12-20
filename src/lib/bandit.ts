/**
 * Bandit tab (P2): a method demo, not evidence.
 *
 * Simulated students with different nudge preferences receive one nudge a week. Two selectors
 * pick which of the four nudge kinds to show:
 *   - Thompson sampling: Beta(1,1) prior per kind, updated with done / not_today responses
 *   - fixed rotation: cycles through the kinds in order (the "fixed timer" baseline)
 * Acceptance means the student tapped "Done". Every preference here is simulated.
 */
import { makeRng } from './synth'
import type { NudgeKind } from './types'

export const NUDGE_ARMS: NudgeKind[] = ['sleep_earlier', 'exam_plan', 'message_buddy', 'steady_note']

export type SimPrefs = {
  name: string
  /** Acceptance probability for each arm, same order as NUDGE_ARMS. */
  p: number[]
  /** Share of simulated students with this profile. */
  share: number
}

export const SIM_PREFS: SimPrefs[] = [
  { name: 'Practical', p: [0.62, 0.5, 0.2, 0.25], share: 0.3 },
  { name: 'Social', p: [0.3, 0.3, 0.62, 0.25], share: 0.25 },
  { name: 'Planner', p: [0.35, 0.62, 0.3, 0.25], share: 0.25 },
  { name: 'Low-key', p: [0.28, 0.3, 0.25, 0.5], share: 0.2 },
]

/** Beta(a, b) for small positive integers via the a-th order statistic of a+b-1 uniforms. */
function betaInteger(a: number, b: number, rng: () => number): number {
  const n = a + b - 1
  const u = Array.from({ length: n }, () => rng()).sort((x, y) => x - y)
  return u[a - 1]
}

export type BanditPoint = {
  week: number
  thompson: number
  fixed: number
}

export type BanditResult = {
  points: BanditPoint[]
  thompsonAccepted: number
  thompsonTotal: number
  fixedAccepted: number
  fixedTotal: number
  users: number
}

function pickUser(rng: () => number, users: SimPrefs[]): SimPrefs {
  const r = rng()
  let acc = 0
  for (const u of users) {
    acc += u.share
    if (r <= acc) return u
  }
  return users[users.length - 1]
}

export function simulateBandit(opts?: { weeks?: number; userCount?: number; seed?: number; prefs?: SimPrefs[] }): BanditResult {
  const weeks = opts?.weeks ?? 40
  const userCount = opts?.userCount ?? 60
  const seed = opts?.seed ?? 4242
  const prefs = opts?.prefs ?? SIM_PREFS

  // One shared stream seeds both selectors with the same students and same weekly luck.
  const rngUsers = makeRng(seed)
  const rngThompson = makeRng(seed + 1)
  const rngFixed = makeRng(seed + 2)
  const rngReward = makeRng(seed + 3)

  // Thompson state
  const alpha = NUDGE_ARMS.map(() => 1)
  const beta = NUDGE_ARMS.map(() => 1)
  let tAcc = 0
  let tTotal = 0

  // Fixed rotation state
  let fAcc = 0
  let fTotal = 0

  const points: BanditPoint[] = []

  for (let week = 1; week <= weeks; week++) {
    for (let u = 0; u < userCount; u++) {
      const user = pickUser(rngUsers, prefs)

      // Thompson selector
      let bestArm = 0
      let bestSample = -1
      for (let a = 0; a < NUDGE_ARMS.length; a++) {
        const s = betaInteger(alpha[a], beta[a], rngThompson)
        if (s > bestSample) {
          bestSample = s
          bestArm = a
        }
      }
      const tReward = rngReward() < user.p[bestArm] ? 1 : 0
      alpha[bestArm] += tReward
      beta[bestArm] += 1 - tReward
      tAcc += tReward
      tTotal += 1

      // Fixed rotation selector: one arm per student per week in a fixed cycle
      const fArm = (u + week - 1) % NUDGE_ARMS.length
      const fReward = rngFixed() < user.p[fArm] ? 1 : 0
      fAcc += fReward
      fTotal += 1
    }
    points.push({ week, thompson: tAcc / tTotal, fixed: fAcc / fTotal })
  }

  return {
    points,
    thompsonAccepted: tAcc,
    thompsonTotal: tTotal,
    fixedAccepted: fAcc,
    fixedTotal: fTotal,
    users: userCount,
  }
}

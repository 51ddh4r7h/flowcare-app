import type { Prior } from './types'
import type { SeedFile } from './types'
import seedJson from '~/generated/seed.json'

export const SEED = seedJson as unknown as SeedFile

export const PARTICIPANTS = SEED.participants

export const POPULATION_PRIOR: Prior = {
  sleepMean: SEED.populationPrior.sleepMean,
  sleepSd: SEED.populationPrior.sleepSd,
  loadMean: SEED.populationPrior.loadMean,
  loadSd: SEED.populationPrior.loadSd,
}

export function getParticipant(externalId: string | null | undefined) {
  if (!externalId) return undefined
  return PARTICIPANTS.find((p) => p.externalId === externalId)
}

export const DEFAULT_PARTICIPANT_ID = 'p08'

export const ARCHETYPE_ORDER = ['slow_decline', 'exam_spike', 'steady'] as const

import { createFileRoute } from '@tanstack/react-router'
import { effectiveDemoParticipantId } from '~/lib/app-model'
import { DEFAULT_PARTICIPANT_ID, getParticipant } from '~/lib/seed-data'
import { buildMoodPayload, jsonResponse } from '~/server/mood'
import { getCurrentState, getReplay } from '~/server/store'

export const Route = createFileRoute('/api/mood/live')({
  server: {
    handlers: {
      GET: async () => {
        const state = await getCurrentState()
        const replay = await getReplay()
        const pid = state?.profile.mode === 'demo' ? effectiveDemoParticipantId(state, replay) : (replay.participantId ?? DEFAULT_PARTICIPANT_ID)
        const p = getParticipant(pid) ?? getParticipant(DEFAULT_PARTICIPANT_ID)!
        const week = Math.max(1, Math.min(p.weeks.length, replay.weekIndex || p.weeks.length))
        const payload = buildMoodPayload(p.externalId, week)
        if (!payload) return jsonResponse({ error: 'No synthetic week matches the current replay cursor.' }, 404)
        return jsonResponse(payload)
      },
      OPTIONS: async () => new Response(null, { status: 204, headers: jsonResponse({}).headers }),
    },
  },
})

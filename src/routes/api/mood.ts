import { createFileRoute } from '@tanstack/react-router'
import { buildMoodPayload, jsonResponse } from '~/server/mood'

export const Route = createFileRoute('/api/mood')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const participant = (url.searchParams.get('participant') ?? '').trim()
        const weekRaw = (url.searchParams.get('week') ?? '').trim()
        if (!/^[a-z0-9_-]{1,20}$/i.test(participant)) {
          return jsonResponse({ error: 'Pass participant and week, for example /api/mood?participant=p07&week=7.' }, 400)
        }
        if (!/^\d{1,3}$/.test(weekRaw)) {
          return jsonResponse({ error: 'week must be a whole number between 1 and the participant’s last week.' }, 400)
        }
        const payload = buildMoodPayload(participant, Number(weekRaw))
        if (!payload) {
          return jsonResponse({ error: 'Unknown participant or week. Participants are p01 to p10, weeks 1 to 10.' }, 400)
        }
        return jsonResponse(payload)
      },
      OPTIONS: async () => new Response(null, { status: 204, headers: jsonResponse({}).headers }),
    },
  },
})

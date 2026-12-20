import { createFileRoute, useNavigate, useParams } from '@tanstack/react-router'
import { WeekSheet } from '~/components/WeekSheet'

export const Route = createFileRoute('/weeks/$week')({
  component: WeekRoute,
})

function WeekRoute() {
  const params = useParams({ from: '/weeks/$week' })
  const navigate = useNavigate()
  const parsed = Number(params.week)
  const week = Number.isInteger(parsed) && parsed >= 1 && parsed <= 200 ? parsed : null
  return <WeekSheet week={week} onClose={() => navigate({ to: '/weeks' })} />
}

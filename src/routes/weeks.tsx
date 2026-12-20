import { Outlet, createFileRoute } from '@tanstack/react-router'
import { WeeksPage } from '~/components/WeeksPage'

export const Route = createFileRoute('/weeks')({
  head: () => ({ meta: [{ title: 'Weeks · FlowCare' }] }),
  component: WeeksLayout,
})

function WeeksLayout() {
  return (
    <>
      <WeeksPage />
      <Outlet />
    </>
  )
}

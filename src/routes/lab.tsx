import { Link, createFileRoute } from '@tanstack/react-router'
import { LabPanel } from '~/components/LabPanel'
import { useMediaQuery } from '~/lib/use-media'
import { S } from '~/lib/strings'

export const Route = createFileRoute('/lab')({
  head: () => ({ meta: [{ title: 'Lab · FlowCare' }] }),
  component: LabPage,
})

function LabPage() {
  const isWide = useMediaQuery('(min-width: 1024px)')
  return (
    <div className="screen lab-route">
      <div className="no-print">
        <Link to="/" className="back-link">
          {S.lab.backToApp}
        </Link>
      </div>
      <div className="desktop-only-note">
        <p className="notice notice--plain">{S.lab.openOnLaptop}</p>
      </div>
      {!isWide ? <LabPanel variant="route" /> : null}
    </div>
  )
}

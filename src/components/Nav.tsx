import { Link, useRouterState } from '@tanstack/react-router'
import { S } from '~/lib/strings'

const TABS = [
  { to: '/', label: S.nav.today, match: (p: string) => p === '/' },
  { to: '/weeks', label: S.nav.weeks, match: (p: string) => p.startsWith('/weeks') },
  { to: '/support', label: S.nav.support, match: (p: string) => p.startsWith('/support') },
  { to: '/you', label: S.nav.you, match: (p: string) => p.startsWith('/you') },
] as const

export function Nav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const index = TABS.findIndex((t) => t.match(pathname))
  if (index < 0) return null

  return (
    <nav className="nav no-print" aria-label="Main" style={{ ['--nav-index' as string]: index }}>
      <div className="nav-bars" aria-hidden="true">
        <span className="nav-bar nav-bar--neel" />
        <span className="nav-bar nav-bar--genda" />
      </div>
      {TABS.map((tab, i) => (
        <Link
          key={tab.to}
          to={tab.to}
          className="nav-tab"
          data-active={i === index}
          aria-current={i === index ? 'page' : undefined}
          viewTransition
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}

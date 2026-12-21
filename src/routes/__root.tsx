import type { QueryClient } from '@tanstack/react-query'
import { HeadContent, Link, Outlet, Scripts, createRootRouteWithContext, redirect, useRouterState } from '@tanstack/react-router'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { LabPanel } from '~/components/LabPanel'
import { Nav } from '~/components/Nav'
import { BrandMark, Orb } from '~/components/Orb'
import { UrgentSheet } from '~/components/UrgentSheet'
import { AppProviders, useApp } from '~/components/providers'
import { buildAppView } from '~/lib/app-model'
import { bootstrapQuery, useBootstrap } from '~/lib/queries'
import { S } from '~/lib/strings'
import { useMediaQuery } from '~/lib/use-media'
import appCss from '~/styles/app.css?url'

const THEME_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|;\\s*)fc_theme=(system|light|night)/);var t=m?m[1]:'system';if(t!=='system')document.documentElement.setAttribute('data-theme',t);var dark=t==='night'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var el=document.getElementById('fc-theme-color');if(el)el.setAttribute('content',dark?'#10122E':'#E9E8E3');}catch(e){}})();`

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: async ({ context, location }) => {
    const data = await context.queryClient.ensureQueryData(bootstrapQuery)
    const onboarded = Boolean(data.state?.profile.onboardingCompletedAt)
    const inOnboarding = location.pathname.startsWith('/onboarding')
    if (!onboarded && !inOnboarding) {
      const step = Math.min(4, Math.max(1, data.state?.onboardingStep ?? 1))
      throw redirect({ to: '/onboarding/$step', params: { step: String(step) } })
    }
    if (onboarded && inOnboarding) throw redirect({ to: '/' })
    return data
  },
  head: () => ({
    meta: [
      { title: 'FlowCare' },
      {
        name: 'description',
        content:
          'FlowCare is a quiet weekly companion that notices when sleep and load drift from your usual, and makes it easier to reach a real person.',
      },
    ],
    links: [{ rel: 'stylesheet', href: appCss }],
  }),
  shellComponent: RootDocument,
  component: RootLayout,
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" id="fc-theme-color" content="#E9E8E3" />
        <meta name="color-scheme" content="light dark" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/icons/icon-192.png" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="FlowCare" />
        <link
          rel="preload"
          href="/fonts/bricolage-grotesque-latin-wdth-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/literata-latin-wght-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function RootLayout() {
  return (
    <AppProviders>
      <Shell />
    </AppProviders>
  )
}

function Shell() {
  const loaderData = Route.useLoaderData()
  const { data } = useBootstrap()
  const boot = data ?? loaderData
  const { config } = useApp()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const isWide = useMediaQuery('(min-width: 1024px)')
  const [urgentOpen, setUrgentOpen] = useState(false)

  const isOnboarding = pathname.startsWith('/onboarding')
  const isToday = pathname === '/'
  const isCheckin = pathname.startsWith('/checkin')
  const isLab = pathname.startsWith('/lab')
  const showNav = !isOnboarding && !isCheckin && !isLab
  const showDock = isWide && !isOnboarding

  const view = useMemo(
    () =>
      buildAppView({
        state: boot.state,
        participants: boot.participants,
        replay: boot.replay,
        config,
      }),
    [boot.state, boot.participants, boot.replay, config],
  )
  const tension = view.current ? view.current.drift : 0
  // Optional ambient loop rendered by TouchDesigner (build-time env, unset by default).
  const ambientSrc = (import.meta.env as Record<string, string | undefined>).VITE_AMBIENT_SRC || undefined

  // PWA polish: a tiny static-asset service worker (fonts, icons, hashed assets only).
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    const id = window.setTimeout(() => {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }, 1200)
    return () => window.clearTimeout(id)
  }, [])

  return (
    <>
      <a className="skip-link no-print" href="#main">
        Skip to content
      </a>
      <div className="stage">
        <div className="phone">
          <header className="topbar no-print">
            {!isToday && !isOnboarding ? (
              <Link to="/" className="brand" aria-label="FlowCare, Today">
                <Orb size="mini" tension={tension} />
                <span>FlowCare</span>
              </Link>
            ) : (
              <Link to="/" className="brand" aria-label="FlowCare">
                <BrandMark />
                <span>FlowCare</span>
              </Link>
            )}
            <div className="topbar-right">
              <button type="button" className="urgent-btn" onClick={() => setUrgentOpen(true)}>
                <span className="dot" aria-hidden="true" />
                {S.needSomeoneNow}
              </button>
            </div>
          </header>

          {isToday ? (
            <div className="no-print">
              <Orb size="hero" tension={tension} ambientSrc={ambientSrc} />
            </div>
          ) : null}
          {isOnboarding ? (
            <div className="no-print">
              <Orb size="settle" tension={0} ambientSrc={ambientSrc} />
            </div>
          ) : null}

          <main id="main" className="app-main" tabIndex={-1}>
            <Outlet />
          </main>

          {showNav ? <Nav /> : null}
        </div>

        {showDock ? (
          <aside className="lab-dock no-print" aria-label="Lab">
            <LabPanel variant="dock" />
          </aside>
        ) : null}

        {isWide && isOnboarding ? (
          <aside className="intro-dock no-print" aria-label="About FlowCare">
            <div className="intro-inner">
              <p className="kicker">FlowCare · Demo</p>
              <h2 className="intro-title">A quiet weekly companion.</h2>
              <p className="intro-lead">
                FlowCare notices when sleep and load drift from your usual, and makes it easier to reach a real person.
              </p>
              <svg className="intro-mark" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
                <g style={{ mixBlendMode: 'var(--blend)' as never }}>
                  <circle cx="86" cy="92" r="58" fill="var(--neel)" />
                  <circle cx="118" cy="112" r="58" fill="var(--genda)" />
                </g>
              </svg>
              <ul className="intro-points">
                <li>
                  <span className="intro-num">01</span>
                  <span>
                    <strong>One check-in a week.</strong> Six short questions, about 40 seconds.
                  </span>
                </li>
                <li>
                  <span className="intro-num">02</span>
                  <span>
                    <strong>Measured against your own usual.</strong> Not an average, not a score.
                  </span>
                </li>
                <li>
                  <span className="intro-num">03</span>
                  <span>
                    <strong>Support when it feels heavy.</strong> A draft for a friend, a prep card, or Tele-MANAS 14416.
                  </span>
                </li>
              </ul>
              <p className="lab-honest" role="note">
                <span aria-hidden="true">◆</span>
                <span>Synthetic data. Thresholds are demo values, not clinical limits.</span>
              </p>
            </div>
          </aside>
        ) : null}
      </div>

      {urgentOpen ? <UrgentSheet onClose={() => setUrgentOpen(false)} /> : null}
    </>
  )
}

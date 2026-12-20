import { Link, createFileRoute } from '@tanstack/react-router'
import { useBootstrap } from '~/lib/queries'
import { HELPLINES } from '~/lib/config'
import { S } from '~/lib/strings'

export const Route = createFileRoute('/support/')({
  head: () => ({ meta: [{ title: 'Support · FlowCare' }] }),
  component: SupportPage,
})

function SupportPage() {
  const { data } = useBootstrap()
  const buddyName = data?.state?.buddy?.name ?? null

  return (
    <div className="screen">
      <div className="page-head">
        <h1 className="h1">{S.support.title}</h1>
        <p className="lead">{S.support.intro}</p>
      </div>

      <div className="stack">
        <p className="kicker" style={{ marginBottom: -4 }}>
          {S.support.nothingSent}
        </p>

        <Link to="/support/buddy" className="support-card">
          <span>
            <span className="support-title">{S.support.messageFriend}</span>
            <span className="support-desc">{S.support.messageFriendDesc(buddyName)}</span>
          </span>
          <span className="support-arrow" aria-hidden="true">
            →
          </span>
        </Link>

        <Link to="/support/prep-card" className="support-card">
          <span>
            <span className="support-title">{S.support.prepareCounsellor}</span>
            <span className="support-desc">{S.support.prepareCounsellorDesc}</span>
          </span>
          <span className="support-arrow" aria-hidden="true">
            →
          </span>
        </Link>

        <a className="support-card support-card--genda" href={`tel:${HELPLINES.teleManas}`}>
          <span>
            <span className="support-title">{S.support.talkNow}</span>
            <span className="support-desc">{S.support.talkNowDesc}</span>
          </span>
          <span className="support-arrow" aria-hidden="true">
            ↗
          </span>
        </a>
      </div>

      <div className="card card--quiet" style={{ marginTop: 24 }}>
        <p className="small">
          FlowCare never contacts anyone for you. Tele-MANAS is the Government of India’s free 24-hour helpline.
          In an emergency, call 112.
        </p>
      </div>
    </div>
  )
}

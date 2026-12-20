import { Link, createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useApp } from '~/components/providers'
import { buildAppView } from '~/lib/app-model'
import { useBootstrap } from '~/lib/queries'
import { S } from '~/lib/strings'

export const Route = createFileRoute('/support/buddy')({
  head: () => ({ meta: [{ title: 'Message a friend · FlowCare' }] }),
  component: BuddyMessagePage,
})

function buildDraft(opts: { firstName: string; buddyName: string; mood: 'heavy' | 'steady' | 'fresh' }): string {
  const { firstName, buddyName, mood } = opts
  if (mood === 'heavy') {
    return `Hey ${buddyName}, the last couple of weeks have felt heavier than usual and I’m running low on sleep. Could we talk for ten minutes today or tomorrow? — ${firstName}`
  }
  if (mood === 'fresh') {
    return `Hey ${buddyName}, I’m trying to check in with people more often. Free for a quick call this week? — ${firstName}`
  }
  return `Hey ${buddyName}, nothing urgent — just realised we haven’t caught up in a while. Free for a call or chai this week? — ${firstName}`
}

function BuddyMessagePage() {
  const { data } = useBootstrap()
  const { config, toast } = useApp()
  const state = data?.state ?? null
  const buddy = state?.buddy ?? null

  const view = useMemo(
    () =>
      data
        ? buildAppView({ state: data.state, participants: data.participants, replay: data.replay, config })
        : null,
    [data, config],
  )

  const cur = view?.current ?? null
  const mood: 'heavy' | 'steady' | 'fresh' = !cur
    ? 'fresh'
    : cur.state !== 'steady' || cur.sleepZ > 0.8 || cur.loadZ > 0.8
      ? 'heavy'
      : 'steady'
  const first = state?.profile.firstName ?? ''
  const initial = buddy && state ? buildDraft({ firstName: first, buddyName: buddy.name, mood }) : ''
  const [draft, setDraft] = useState(initial)
  const [copyFailed, setCopyFailed] = useState(false)

  const copy = async () => {
    setCopyFailed(false)
    try {
      await navigator.clipboard.writeText(draft)
      toast(S.buddy.copied)
    } catch {
      setCopyFailed(true)
    }
  }

  return (
    <div className="screen">
      <Link to="/support" className="back-link">
        {S.prep.back}
      </Link>

      <div className="page-head" style={{ marginTop: 8 }}>
        <h1 className="h1">{S.buddy.title}</h1>
        {buddy ? (
          <p className="lead">
            {S.buddy.to(buddy.name)}. {S.support.messageFriendDesc(buddy.name)}
          </p>
        ) : null}
      </div>

      {!buddy ? (
        <div className="empty">
          <h2 className="h2">{S.buddy.noBuddyTitle}</h2>
          <p className="body-15">{S.buddy.noBuddyNote}</p>
          <Link to="/you" className="btn btn-primary">
            {S.buddy.addBuddy}
          </Link>
        </div>
      ) : (
        <div className="stack">
          <label className="field">
            <span className="field-label">Draft</span>
            <textarea
              className="textarea"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={6}
              aria-describedby="draft-note"
            />
          </label>
          <p className="small" id="draft-note">
            {S.buddy.sendNote}
          </p>
          <a className="btn btn-primary btn-block" href={`sms:?body=${encodeURIComponent(draft)}`}>
            {S.buddy.openMessages}
          </a>
          <div className="btn-group">
            <button type="button" className="btn btn-quiet" onClick={copy}>
              {S.buddy.copyDraft}
            </button>
            <Link to="/you" className="btn btn-quiet">
              {S.buddy.changeBuddy}
            </Link>
          </div>
          {copyFailed ? (
            <p className="notice" role="alert">
              {S.buddy.copyFailed}
            </p>
          ) : null}
        </div>
      )}
    </div>
  )
}

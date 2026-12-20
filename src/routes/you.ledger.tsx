import { Link, createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useApp } from '~/components/providers'
import { formatDateTime, formatFullDate } from '~/lib/format'
import { useInvalidateBootstrap, useBootstrap } from '~/lib/queries'
import { S } from '~/lib/strings'
import type { Consent, ConsentItem } from '~/lib/types'
import { revokeConsent } from '~/server/fns'

export const Route = createFileRoute('/you/ledger')({
  head: () => ({ meta: [{ title: 'Privacy ledger · FlowCare' }] }),
  component: LedgerPage,
})

function LedgerPage() {
  const { data } = useBootstrap()
  const { toast } = useApp()
  const invalidate = useInvalidateBootstrap()
  const [busyId, setBusyId] = useState<string | null>(null)
  const state = data?.state ?? null

  if (!data || !state) return null

  const consents: Consent[] = [...state.consents].sort((a, b) => b.grantedAt.localeCompare(a.grantedAt))

  const stop = async (c: Consent) => {
    if (busyId) return
    setBusyId(c.id)
    try {
      await revokeConsent({ data: { id: c.id } })
      await invalidate()
      toast(S.ledger.revokedToast)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="screen">
      <Link to="/you" className="back-link">
        {S.you.title}
      </Link>

      <div className="page-head" style={{ marginTop: 8 }}>
        <h1 className="h1">{S.ledger.title}</h1>
        <p className="lead">{S.ledger.intro}</p>
      </div>

      {consents.length === 0 ? (
        <div className="empty">
          <p className="body-15">{S.ledger.empty}</p>
          <Link to="/support" className="btn btn-primary">
            {S.ledger.emptyCta}
          </Link>
        </div>
      ) : (
        <div>
          {consents.map((c) => {
            const revoked = Boolean(c.revokedAt)
            const items = c.items as ConsentItem[]
            return (
              <article key={c.id} className="ledger-entry" data-revoked={revoked}>
                <div className="row-between" style={{ alignItems: 'flex-start', gap: 12 }}>
                  <div>
                    <span className="kicker" style={{ display: 'block', marginBottom: 4 }}>
                      {revoked ? S.ledger.revoked : S.ledger.active} · {revoked ? '' : S.ledger.granted}
                    </span>
                    <h2 className="title-17">{S.ledger.sharedWith(c.recipientLabel)}</h2>
                    <p className="ledger-meta">
                      {formatFullDate(c.grantedAt)} · {formatDateTime(c.grantedAt).split(', ').pop()}
                    </p>
                  </div>
                  {!revoked ? (
                    <button
                      type="button"
                      className="btn btn-quiet btn-sm"
                      onClick={() => void stop(c)}
                      disabled={busyId === c.id}
                    >
                      {busyId === c.id ? S.common.saving : S.ledger.stopSharing}
                    </button>
                  ) : null}
                </div>

                <div className="ledger-items">
                  {items.map((item) => (
                    <span key={item} className={revoked ? 'tag' : 'tag tag--ink'}>
                      {S.ledger.itemLabels[item]}
                    </span>
                  ))}
                </div>

                {c.revokedAt ? <p className="ledger-meta" style={{ marginTop: 10 }}>{S.ledger.stoppedOn(formatFullDate(c.revokedAt))}</p> : null}
              </article>
            )
          })}
        </div>
      )}

      <p className="small" style={{ marginTop: 20 }}>
        {S.ledger.demoNote}
      </p>
    </div>
  )
}

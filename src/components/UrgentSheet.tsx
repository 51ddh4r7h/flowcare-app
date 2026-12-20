import { Sheet } from './Sheet'
import { HELPLINES } from '~/lib/config'
import { S } from '~/lib/strings'

export function UrgentSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet label={S.support.urgentTitle} onClose={onClose} mode="push">
      <div className="stack">
        <h2 className="h1">{S.support.urgentTitle}</h2>
        <p className="lead">{S.support.urgentSentence}</p>
        <div className="stack-sm">
          <a className="support-card support-card--urgent support-card--genda" href={`tel:${HELPLINES.teleManas}`}>
            <span>
              <span className="support-title">{S.support.urgentTele}</span>
              <span className="support-desc">{S.support.urgentTeleDesc}</span>
            </span>
            <span className="support-arrow" aria-hidden="true">
              ↗
            </span>
          </a>
          <a className="support-card support-card--urgent" href={`tel:${HELPLINES.emergency}`}>
            <span>
              <span className="support-title">{S.support.urgentEmergency}</span>
              <span className="support-desc">{S.support.urgentEmergencyDesc}</span>
            </span>
            <span className="support-arrow" aria-hidden="true">
              ↗
            </span>
          </a>
        </div>
        <p className="small">
          Tele-MANAS is free and open 24 hours across India. Or dial {HELPLINES.teleManasAlt.replace(/(\d{4})(\d{3})(\d{3})/, '$1-$2-$3')}.
        </p>
        <button type="button" className="btn btn-quiet btn-block" onClick={onClose}>
          {S.common.close}
        </button>
      </div>
    </Sheet>
  )
}

import { useState } from 'react'

interface Props {
  date: string
  onWrite: () => void
}

function dismissKey(date: string) {
  // Legacy internal key: kept as "swingcal" so dismissals saved before the rename still apply.
  return `swingcal.gratitude.dismissed.${date}`
}

/** Backup for a missed notification: a dismissible card at the top of the calendar. */
export function GratitudeCard({ date, onWrite }: Props) {
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(dismissKey(date)) === '1')
  if (dismissed) return null
  return (
    <div className="gcard" role="region" aria-label="Gratitude reminder">
      <div className="grow">
        <strong>What are 2 things you were grateful for today?</strong>
        <div className="small muted">It takes less than a minute.</div>
      </div>
      <div className="row">
        <button type="button" className="btn btn-primary btn-sm" onClick={onWrite}>
          Write them
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-label="Not now"
          onClick={() => {
            sessionStorage.setItem(dismissKey(date), '1')
            setDismissed(true)
          }}
        >
          Not now
        </button>
      </div>
    </div>
  )
}

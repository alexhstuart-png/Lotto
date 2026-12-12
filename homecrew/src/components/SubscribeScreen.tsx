import { useState } from 'react'
import type { BillingPlan } from '../lib/api'
import { APP_NAME } from '../lib/brand'
import { access, householdCopy, startCheckout, type AppState } from '../state/store'

interface Props {
  state: AppState
  onClose: () => void
}

/** Prices are display strings from the build config, so they match the Stripe prices you set. */
const PRICE_MONTHLY = import.meta.env.VITE_PRICE_MONTHLY || ''
const PRICE_YEARLY = import.meta.env.VITE_PRICE_YEARLY || ''

export function SubscribeScreen({ state, onClose }: Props) {
  const [busy, setBusy] = useState<BillingPlan | null>(null)
  const a = access(state)
  const copy = householdCopy(state)

  async function choose(plan: BillingPlan) {
    setBusy(plan)
    const ok = await startCheckout(plan)
    if (!ok) setBusy(null)
  }

  return (
    <div className="fullscreen" role="dialog" aria-modal="true" aria-labelledby="sub-h">
      <div className="fullscreen-inner">
        <div className="sheet-head">
          <h2 id="sub-h">Subscribe to {APP_NAME}</h2>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Close" onClick={onClose} data-autofocus>
            ×
          </button>
        </div>
        {a.kind === 'active' ? (
          <p className="hint">Your household already has a subscription. Manage it from Settings.</p>
        ) : (
          <>
            <p className="hint">
              Everything in one calendar: rosters, plans, countdowns, notes, gratitude and live sync across every phone in your {copy.group}.
            </p>
            <p className="hint">
              <strong>One subscription covers everyone in your household.</strong>
              {a.kind === 'trial' ? ` Your free trial still has ${a.daysLeft} ${a.daysLeft === 1 ? 'day' : 'days'} to go; you can subscribe now and it starts straight away.` : ''}
            </p>
            <div className="plans">
              <PlanCard title="Monthly" price={PRICE_MONTHLY} per="a month" hint="Cancel any time" busy={busy} plan="monthly" onChoose={choose} />
              <PlanCard title="Yearly" price={PRICE_YEARLY} per="a year" hint="Best value" busy={busy} plan="yearly" onChoose={choose} />
            </div>
            <p className="small muted">
              Payments are handled by Stripe on a secure page. Your card details never touch {APP_NAME}. You will come straight back here when you are done.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

function PlanCard({ title, price, per, hint, plan, busy, onChoose }: { title: string; price: string; per: string; hint: string; plan: BillingPlan; busy: BillingPlan | null; onChoose: (p: BillingPlan) => void }) {
  return (
    <div className="plan-card">
      <div className="plan-title">{title}</div>
      <div className="price">
        {price ? (
          <>
            <strong>{price}</strong> <span className="small muted">{per}</span>
          </>
        ) : (
          <span className="small muted">Price shown at checkout</span>
        )}
      </div>
      <div className="small muted">{hint}</div>
      <button type="button" className="btn btn-primary btn-block" disabled={busy !== null} onClick={() => onChoose(plan)}>
        {busy === plan ? 'Opening checkout...' : `Choose ${title.toLowerCase()}`}
      </button>
    </div>
  )
}

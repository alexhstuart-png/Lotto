import { LOCKED_MESSAGE } from '../lib/billing'
import { access, billingOwnerPerson, isBillingOwner, openBillingPortal, type AppState } from '../state/store'

interface Props {
  state: AppState
  /** true while we poll for the webhook after returning from Checkout */
  confirming: boolean
  onSubscribe: () => void
}

/** Trial, failed payment and read only states. Renders nothing for an active subscription. */
export function BillingBanner({ state, confirming, onSubscribe }: Props) {
  const a = access(state)
  const owner = isBillingOwner(state)
  const payer = billingOwnerPerson(state)
  const askLine = payer ? `Ask ${payer.name} to update the card.` : 'Ask the person who pays to update the card.'
  const status = state.household?.subscription_status ?? null

  if (confirming) {
    return (
      <div className="banner banner-trial" role="status">
        <div className="grow">
          <strong>Confirming your subscription...</strong>
          <div className="small">This usually takes a few seconds.</div>
        </div>
      </div>
    )
  }
  if (a.kind === 'active') return null

  if (a.kind === 'trial') {
    return (
      <div className="banner banner-trial" role="region" aria-label="Free trial">
        <div className="grow">
          <strong>Free trial, {a.daysLeft} {a.daysLeft === 1 ? 'day' : 'days'} left</strong>
          <div className="small">One subscription covers everyone in your household.</div>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onSubscribe}>
          Subscribe
        </button>
      </div>
    )
  }

  if (a.kind === 'grace') {
    return (
      <div className="banner banner-warn" role="alert">
        <div className="grow">
          <strong>Payment failed, update your card</strong>
          <div className="small">
            {owner ? `The calendar goes read only in ${a.daysLeft} ${a.daysLeft === 1 ? 'day' : 'days'}.` : `${askLine} The calendar goes read only in ${a.daysLeft} ${a.daysLeft === 1 ? 'day' : 'days'}.`}
          </div>
        </div>
        {owner && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void openBillingPortal()}>
            Update card
          </button>
        )}
      </div>
    )
  }

  // locked
  const heading = status === 'past_due' ? 'Payment failed, update your card' : status ? 'Your subscription has ended' : 'Your free trial has ended'
  const canCheckout = status !== 'past_due'
  return (
    <div className="banner banner-locked" role="alert">
      <div className="grow">
        <strong>{heading}</strong>
        <div className="small">This calendar is read only. You can still see everything. {canCheckout ? `${LOCKED_MESSAGE}.` : owner ? 'Update your card to keep adding to your calendar.' : ''}</div>
        {!canCheckout && !owner && <div className="small">{askLine}</div>}
      </div>
      {canCheckout && (
        <button type="button" className="btn btn-primary btn-sm" onClick={onSubscribe}>
          Subscribe
        </button>
      )}
      {!canCheckout && owner && (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void openBillingPortal()}>
          Update card
        </button>
      )}
    </div>
  )
}

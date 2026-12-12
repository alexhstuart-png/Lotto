// Supabase Edge Function: Stripe webhook.
//
// Verifies the signature with STRIPE_WEBHOOK_SECRET, records the event id in
// cal_stripe_events so a redelivered event is a no-op, then updates the
// household's billing columns with the service role. The client never writes
// these columns. Nothing in the request body is trusted until the signature
// checks out, and the household is matched by the id we stored in Stripe
// metadata at checkout, never by anything the browser sent.
//
// Handles: checkout.session.completed, customer.subscription.created,
// customer.subscription.updated, customer.subscription.deleted,
// invoice.payment_failed. Everything else is acknowledged and ignored.
//
// Deploy with --no-verify-jwt (Stripe has no Supabase JWT); config.toml sets it too.
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.

import Stripe from 'npm:stripe@17'
import { adminClient, env, stripeClient } from '../_shared/billing.ts'

const cryptoProvider = Stripe.createSubtleCryptoProvider()

type Admin = ReturnType<typeof adminClient>

function tsToIso(ts: number | null | undefined): string | null {
  return typeof ts === 'number' ? new Date(ts * 1000).toISOString() : null
}

function periodEnd(sub: Stripe.Subscription): string | null {
  // Older API versions put current_period_end on the subscription; newer ones on each item.
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end
  const item = sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined
  return tsToIso(legacy ?? item?.current_period_end)
}

async function householdForSubscription(admin: Admin, sub: Stripe.Subscription): Promise<string | null> {
  const fromMeta = sub.metadata?.household_id
  if (fromMeta) return fromMeta
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id
  const { data } = await admin.from('cal_households').select('id').eq('stripe_customer_id', customerId).maybeSingle()
  return (data?.id as string | undefined) ?? null
}

async function applySubscription(admin: Admin, sub: Stripe.Subscription, ownerId?: string | null): Promise<void> {
  const householdId = await householdForSubscription(admin, sub)
  if (!householdId) {
    console.warn('stripe-webhook: subscription without a household', sub.id)
    return
  }
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id
  const patch: Record<string, unknown> = {
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    subscription_status: sub.status,
    current_period_end: periodEnd(sub),
  }
  const owner = ownerId ?? sub.metadata?.user_id
  if (owner) patch.billing_owner = owner
  const { error } = await admin.from('cal_households').update(patch).eq('id', householdId)
  if (error) throw new Error(`update household: ${error.message}`)
}

async function handle(admin: Admin, stripe: Stripe, event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session
      if (session.mode !== 'subscription' || !session.subscription) return
      const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription.id
      const sub = await stripe.subscriptions.retrieve(subId)
      const householdId = session.client_reference_id ?? session.metadata?.household_id ?? null
      if (householdId && !sub.metadata?.household_id) sub.metadata = { ...sub.metadata, household_id: householdId }
      await applySubscription(admin, sub, session.metadata?.user_id ?? null)
      return
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      await applySubscription(admin, event.data.object as Stripe.Subscription)
      return
    }
    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice
      const subRef = (invoice as unknown as { subscription?: string | { id: string } | null }).subscription
        ?? (invoice as unknown as { parent?: { subscription_details?: { subscription?: string | { id: string } } } }).parent?.subscription_details?.subscription
      if (!subRef) return
      const subId = typeof subRef === 'string' ? subRef : subRef.id
      const sub = await stripe.subscriptions.retrieve(subId)
      // Stripe moves the subscription to past_due itself; re-reading it keeps
      // our copy exact and records the period end the grace window counts from.
      await applySubscription(admin, sub)
      return
    }
    default:
      return
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const signature = req.headers.get('stripe-signature')
  if (!signature) return new Response('Missing signature', { status: 400 })
  const payload = await req.text()

  const stripe = stripeClient()
  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(payload, signature, env('STRIPE_WEBHOOK_SECRET'), undefined, cryptoProvider)
  } catch (e) {
    console.warn('stripe-webhook: bad signature', e instanceof Error ? e.message : e)
    return new Response('Bad signature', { status: 400 })
  }

  const admin = adminClient()
  // Claim the event id first. A duplicate delivery hits the primary key and is acknowledged.
  const { error: claimErr } = await admin.from('cal_stripe_events').insert({ id: event.id, type: event.type })
  if (claimErr) {
    if (claimErr.code === '23505') return new Response(JSON.stringify({ received: true, duplicate: true }), { status: 200 })
    console.error('stripe-webhook: claim failed', claimErr)
    return new Response('Database error', { status: 500 })
  }

  try {
    await handle(admin, stripe, event)
  } catch (e) {
    console.error('stripe-webhook', event.type, e)
    // Release the claim so Stripe's retry can process it.
    await admin.from('cal_stripe_events').delete().eq('id', event.id)
    return new Response('Handler failed', { status: 500 })
  }
  return new Response(JSON.stringify({ received: true }), { status: 200, headers: { 'Content-Type': 'application/json' } })
})

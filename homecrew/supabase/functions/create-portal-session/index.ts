// Supabase Edge Function: open the Stripe customer portal for the billing owner.
//
// POST with the user's JWT as bearer token. Only the household's billing owner
// may manage the subscription (change card, cancel, switch plan).
//
// Secrets: STRIPE_SECRET_KEY, APP_URL.

import { callerHousehold, corsHeaders, env, HttpError, json, stripeClient } from '../_shared/billing.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405)
  try {
    const { userId, household } = await callerHousehold(req)
    if (!household.stripe_customer_id) throw new HttpError(409, 'Your household has no subscription yet')
    if (household.billing_owner !== userId) throw new HttpError(403, 'Only the person who pays can manage the subscription')
    const stripe = stripeClient()
    const appUrl = env('APP_URL').replace(/\/$/, '')
    const session = await stripe.billingPortal.sessions.create({
      customer: household.stripe_customer_id,
      return_url: `${appUrl}/?billing=portal`,
    })
    return json(req, { url: session.url })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    const message = e instanceof Error ? e.message : 'Something went wrong'
    if (status === 500) console.error('create-portal-session', e)
    return json(req, { error: message }, status)
  }
})

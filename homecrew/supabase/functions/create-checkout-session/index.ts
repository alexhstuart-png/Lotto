// Supabase Edge Function: start a Stripe Checkout session for the caller's household.
//
// POST { plan: 'monthly' | 'yearly' } with the user's JWT as bearer token.
// Any member can start a subscription. One subscription per household: refuses
// when the household already has one. Creates or reuses the Stripe customer,
// and tags the session and subscription with the household id so the webhook
// can match them. Nothing about the card ever passes through here.
//
// Secrets: STRIPE_SECRET_KEY, STRIPE_PRICE_MONTHLY, STRIPE_PRICE_YEARLY, APP_URL.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { adminClient, callerHousehold, corsHeaders, env, hasPaidSubscription, HttpError, json, stripeClient } from '../_shared/billing.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405)
  try {
    const { userId, email, household } = await callerHousehold(req)
    const body = await req.json().catch(() => ({})) as { plan?: string }
    const plan = body.plan === 'yearly' ? 'yearly' : body.plan === 'monthly' ? 'monthly' : null
    if (!plan) throw new HttpError(400, 'Choose monthly or yearly')
    if (hasPaidSubscription(household)) throw new HttpError(409, 'Your household already has a subscription')

    const stripe = stripeClient()
    const appUrl = env('APP_URL').replace(/\/$/, '')
    const price = plan === 'yearly' ? env('STRIPE_PRICE_YEARLY') : env('STRIPE_PRICE_MONTHLY')

    let customerId = household.stripe_customer_id
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: email ?? undefined,
        name: household.name,
        metadata: { household_id: household.id },
      })
      customerId = customer.id
      const admin = adminClient()
      const { error } = await admin.from('cal_households')
        .update({ stripe_customer_id: customerId })
        .eq('id', household.id)
        .is('stripe_customer_id', null)
      if (error) {
        // Another member raced us; use whatever landed first.
        const { data } = await admin.from('cal_households').select('stripe_customer_id').eq('id', household.id).single()
        customerId = (data?.stripe_customer_id as string | null) ?? customerId
      }
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price, quantity: 1 }],
      client_reference_id: household.id,
      metadata: { household_id: household.id, user_id: userId },
      subscription_data: { metadata: { household_id: household.id, user_id: userId } },
      success_url: `${appUrl}/?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/?billing=cancel`,
      allow_promotion_codes: true,
    })
    if (!session.url) throw new HttpError(500, 'Stripe did not return a checkout link')
    return json(req, { url: session.url })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    const message = e instanceof Error ? e.message : 'Something went wrong'
    if (status === 500) console.error('create-checkout-session', e)
    return json(req, { error: message }, status)
  }
})

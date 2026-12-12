// Shared helpers for the Stripe Edge Functions. Deno runtime.
import Stripe from 'npm:stripe@17'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

export function env(name: string): string {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`Missing secret ${name}`)
  return v
}

export function stripeClient(): Stripe {
  return new Stripe(env('STRIPE_SECRET_KEY'), {
    apiVersion: '2025-02-24.acacia',
    httpClient: Stripe.createFetchHttpClient(),
  })
}

/** Service role client: bypasses RLS and column grants. Server side only. */
export function adminClient(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  const allowed = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '')
  return {
    'Access-Control-Allow-Origin': origin && origin === allowed ? origin : allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(req) },
  })
}

export interface HouseholdRow {
  id: string
  name: string
  trial_ends_at: string
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  subscription_status: string | null
  current_period_end: string | null
  billing_owner: string | null
}

/**
 * Resolve the calling user from their JWT and the household they belong to.
 * Never trusts a household id from the request body.
 */
export async function callerHousehold(req: Request): Promise<{ userId: string; email: string | null; household: HouseholdRow }> {
  const auth = req.headers.get('authorization') ?? ''
  const token = auth.replace(/^Bearer\s+/i, '')
  if (!token) throw new HttpError(401, 'Sign in first')
  const admin = adminClient()
  const { data: userData, error: userErr } = await admin.auth.getUser(token)
  if (userErr || !userData.user) throw new HttpError(401, 'Sign in first')
  const userId = userData.user.id
  const { data: person, error: personErr } = await admin
    .from('cal_people').select('household_id').eq('user_id', userId).maybeSingle()
  if (personErr) throw new HttpError(500, personErr.message)
  if (!person) throw new HttpError(403, 'You are not in a calendar yet')
  const { data: household, error: hErr } = await admin
    .from('cal_households')
    .select('id, name, trial_ends_at, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, billing_owner')
    .eq('id', person.household_id).single()
  if (hErr || !household) throw new HttpError(500, hErr?.message ?? 'Household not found')
  return { userId, email: userData.user.email ?? null, household: household as HouseholdRow }
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function isActive(h: HouseholdRow, now = new Date()): boolean {
  if (h.subscription_status === 'active' || h.subscription_status === 'trialing') return true
  if (now < new Date(h.trial_ends_at)) return true
  if (h.subscription_status === 'past_due' && h.current_period_end) {
    return now.getTime() < new Date(h.current_period_end).getTime() + 7 * 86_400_000
  }
  return false
}

export function hasPaidSubscription(h: HouseholdRow): boolean {
  return h.subscription_status === 'active' || h.subscription_status === 'trialing' || h.subscription_status === 'past_due'
}

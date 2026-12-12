// Supabase Edge Function: send gratitude reminder pushes.
//
// Called every 5 minutes by pg_cron (see supabase/migrations/0002_gratitude.sql).
// For each user with reminders on, in their own time zone:
//   - daily:   after reminder_time, no entry today, not yet notified today
//   - monthly: on the 1st, after reminder_time, previous month has entries
// Sends Web Push to every subscription of that user, sets last_notified_date,
// and deletes subscriptions that the push service reports as gone (404/410).
//
// Secrets (supabase secrets set ...): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
// VAPID_SUBJECT (mailto:you@example.com), CRON_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
// Deploy with --no-verify-jwt; the bearer token is checked against CRON_SECRET.

import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

// Edge Functions are deployed on their own and cannot import src/lib/brand.ts;
// keep this in step with APP_NAME there.
const APP_NAME = 'HomeCrew'
const DAILY_BODY = 'What are 2 things you were grateful for today?'
const MONTHLY_BODY = 'Your month in gratitude is ready.'

interface Settings {
  user_id: string
  reminders_on: boolean
  reminder_time: string
  timezone: string
  last_notified_date: string | null
}
interface Sub {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

function localNow(now: Date, timeZone: string): { date: string; time: string } {
  const opts: Intl.DateTimeFormatOptions = {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-GB', { ...opts, timeZone }).formatToParts(now)
  } catch {
    parts = new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'Australia/Perth' }).formatToParts(now)
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  const hour = get('hour') === '24' ? '00' : get('hour')
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${hour}:${get('minute')}` }
}

function previousMonthRange(date: string): { from: string; to: string } {
  const [y, m] = date.split('-').map(Number)
  const py = m === 1 ? y - 1 : y
  const pm = m === 1 ? 12 : m - 1
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate()
  const mm = String(pm).padStart(2, '0')
  return { from: `${py}-${mm}-01`, to: `${py}-${mm}-${String(last).padStart(2, '0')}` }
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET')
  const authHeader = req.headers.get('authorization') ?? ''
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY')
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY')
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:hello@example.com'
  if (!vapidPublic || !vapidPrivate) {
    return new Response('VAPID keys not configured', { status: 500 })
  }
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const { data: settingsRows, error: sErr } = await supabase
    .from('cal_user_settings')
    .select('user_id, reminders_on, reminder_time, timezone, last_notified_date')
    .eq('reminders_on', true)
  if (sErr) return new Response(sErr.message, { status: 500 })

  const now = new Date()
  const candidates: { s: Settings; today: string; daily: boolean; monthly: boolean }[] = []

  for (const s of (settingsRows ?? []) as Settings[]) {
    const local = localNow(now, s.timezone)
    if (local.time < s.reminder_time) continue
    if (s.last_notified_date === local.date) continue

    const { count: todayCount } = await supabase
      .from('cal_gratitude')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', s.user_id)
      .eq('date', local.date)
    const daily = (todayCount ?? 0) === 0

    let monthly = false
    if (local.date.endsWith('-01')) {
      const { from, to } = previousMonthRange(local.date)
      const { count: prevCount } = await supabase
        .from('cal_gratitude')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', s.user_id)
        .gte('date', from)
        .lte('date', to)
      monthly = (prevCount ?? 0) > 0
    }
    if (daily || monthly) candidates.push({ s, today: local.date, daily, monthly })
  }

  if (candidates.length === 0) return Response.json({ sent: 0, users: 0 })

  const { data: subs, error: subErr } = await supabase
    .from('cal_push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth')
    .in('user_id', candidates.map((c) => c.s.user_id))
  if (subErr) return new Response(subErr.message, { status: 500 })

  const byUser = new Map<string, Sub[]>()
  for (const sub of (subs ?? []) as Sub[]) {
    if (!byUser.has(sub.user_id)) byUser.set(sub.user_id, [])
    byUser.get(sub.user_id)!.push(sub)
  }

  let sent = 0
  const gone: string[] = []
  const notified: { user_id: string; date: string }[] = []

  for (const c of candidates) {
    const userSubs = byUser.get(c.s.user_id) ?? []
    if (userSubs.length === 0) continue
    const messages: { body: string; url: string; tag: string }[] = []
    if (c.monthly) messages.push({ body: MONTHLY_BODY, url: '/', tag: 'homecrew-month' })
    if (c.daily) messages.push({ body: DAILY_BODY, url: '/?gratitude=today', tag: 'homecrew-gratitude' })

    let delivered = false
    for (const sub of userSubs) {
      for (const m of messages) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({ title: APP_NAME, body: m.body, url: m.url, tag: m.tag }),
            { TTL: 6 * 3600 },
          )
          sent++
          delivered = true
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode
          if (status === 404 || status === 410) {
            gone.push(sub.id)
            break
          }
          console.error('push failed', sub.endpoint.slice(0, 40), status, (err as Error).message)
        }
      }
    }
    if (delivered) notified.push({ user_id: c.s.user_id, date: c.today })
  }

  for (const n of notified) {
    await supabase.from('cal_user_settings').update({ last_notified_date: n.date }).eq('user_id', n.user_id)
  }
  if (gone.length > 0) {
    await supabase.from('cal_push_subscriptions').delete().in('id', gone)
  }

  return Response.json({ sent, users: notified.length, removed: gone.length })
})

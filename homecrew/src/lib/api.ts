/**
 * Every Supabase query lives here so the rest of the app never touches the
 * client directly. Functions throw an Error with a friendly message on
 * failure; callers show it in a toast and refetch.
 */
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { HouseholdType } from './copy'
import type { GratitudeEntry } from './gratitude'
import { normaliseRoster, type Roster, type Shift } from './roster'
import { supabase, siteOrigin } from './supabase'
import type {
  CalEvent,
  DayNote,
  EventInput,
  Household,
  MonthNote,
  Person,
  ShiftOverride,
  UserSettings,
  UserSettingsPatch,
} from './types'

export class ApiError extends Error {
  readonly cause: unknown
  constructor(message: string, cause?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.cause = cause
  }
}

function friendly(message: string | undefined, fallback: string): string {
  if (!message) return fallback
  // Postgres raise exception text comes through as-is; keep it if it reads well.
  if (/^[A-Z][^{}<>]{3,120}$/.test(message)) return message
  if (/network|fetch/i.test(message)) return 'You seem to be offline. Try again shortly.'
  return fallback
}

function check<T>(res: { data: T | null; error: { message: string } | null }, fallback: string): T {
  if (res.error) throw new ApiError(friendly(res.error.message, fallback), res.error)
  return res.data as T
}

function checkVoid(res: { error: { message: string } | null }, fallback: string): void {
  if (res.error) throw new ApiError(friendly(res.error.message, fallback), res.error)
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export async function signUp(email: string, password: string): Promise<{ needsConfirm: boolean }> {
  const res = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${siteOrigin()}/` },
  })
  if (res.error) throw new ApiError(res.error.message, res.error)
  // When email confirmation is on, session is null until confirmed.
  return { needsConfirm: !res.data.session }
}

export async function signIn(email: string, password: string): Promise<void> {
  const res = await supabase.auth.signInWithPassword({ email, password })
  if (res.error) throw new ApiError(res.error.message, res.error)
}

export async function sendPasswordReset(email: string): Promise<void> {
  const res = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteOrigin()}/reset`,
  })
  if (res.error) throw new ApiError(res.error.message, res.error)
}

export async function updatePassword(password: string): Promise<void> {
  const res = await supabase.auth.updateUser({ password })
  if (res.error) throw new ApiError(res.error.message, res.error)
}

export async function signOut(): Promise<void> {
  const res = await supabase.auth.signOut()
  if (res.error) throw new ApiError(res.error.message, res.error)
}

// ---------------------------------------------------------------------------
// Household + people
// ---------------------------------------------------------------------------

export async function fetchHousehold(): Promise<Household | null> {
  const res = await supabase.from('cal_households').select('*').maybeSingle()
  return check<Household | null>(res, 'Could not load your calendar')
}

function toPerson(row: Record<string, unknown>): Person {
  return {
    id: row.id as string,
    household_id: row.household_id as string,
    user_id: (row.user_id as string | null) ?? null,
    name: row.name as string,
    color: row.color as string,
    roster: normaliseRoster(row.roster),
    sort: (row.sort as number) ?? 0,
    created_at: row.created_at as string,
  }
}

export async function fetchPeople(): Promise<Person[]> {
  const res = await supabase
    .from('cal_people')
    .select('*')
    .order('sort', { ascending: true })
    .order('created_at', { ascending: true })
  const rows = check<Record<string, unknown>[]>(res, 'Could not load people')
  return rows.map(toPerson)
}

export async function createHousehold(name: string, myName: string, type: HouseholdType): Promise<string> {
  const res = await supabase.rpc('cal_create_household', { p_name: name, p_my_name: myName, p_type: type })
  return check<string>(res, 'Could not create the calendar')
}

export async function joinHousehold(code: string, myName: string): Promise<string> {
  const res = await supabase.rpc('cal_join_household', { p_code: code, p_my_name: myName })
  return check<string>(res, 'Could not join that calendar')
}

export async function renameHousehold(id: string, name: string): Promise<void> {
  checkVoid(
    await supabase.from('cal_households').update({ name }).eq('id', id),
    'Could not rename the calendar',
  )
}

export async function setShiftTypes(id: string, shiftTypes: unknown | null): Promise<void> {
  checkVoid(
    await supabase.from('cal_households').update({ shift_types: shiftTypes }).eq('id', id),
    'Could not save the shift types',
  )
}

export async function setHouseholdType(id: string, type: HouseholdType): Promise<void> {
  checkVoid(
    await supabase.from('cal_households').update({ type }).eq('id', id),
    'Could not change the calendar type',
  )
}

export async function addPerson(
  householdId: string,
  id: string,
  name: string,
  color: string,
  sort: number,
): Promise<void> {
  checkVoid(
    await supabase
      .from('cal_people')
      .insert({ id, household_id: householdId, name, color, sort, user_id: null }),
    'Could not add that person',
  )
}

export async function updatePerson(
  id: string,
  patch: Partial<{ name: string; color: string; roster: Roster | null; sort: number }>,
): Promise<void> {
  checkVoid(await supabase.from('cal_people').update(patch).eq('id', id), 'Could not save that person')
}

export async function deletePerson(id: string): Promise<void> {
  checkVoid(await supabase.from('cal_people').delete().eq('id', id), 'Could not remove that person')
}

// ---------------------------------------------------------------------------
// Calendar data for a date range
// ---------------------------------------------------------------------------

export interface RangeData {
  events: CalEvent[]
  dayNotes: DayNote[]
  overrides: ShiftOverride[]
}

export async function fetchRange(householdId: string, from: string, to: string): Promise<RangeData> {
  const [ev, dn, ov, busy] = await Promise.all([
    supabase
      .from('cal_events')
      .select('*')
      .eq('household_id', householdId)
      .lte('date', to)
      .or(`end_date.gte.${from},and(end_date.is.null,date.gte.${from})`)
      .order('date', { ascending: true })
      .order('start_time', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true }),
    supabase
      .from('cal_day_notes')
      .select('*')
      .eq('household_id', householdId)
      .gte('date', from)
      .lte('date', to),
    supabase
      .from('cal_shift_overrides')
      .select('*')
      .eq('household_id', householdId)
      .gte('date', from)
      .lte('date', to),
    supabase.rpc('cal_busy_events', { p_from: from, p_to: to }),
  ])
  // Busy plans of other members arrive without title or note; shape them as
  // events so the rest of the app treats them uniformly.
  const busyRows = check<Omit<CalEvent, 'title' | 'note' | 'visibility' | 'created_at'>[]>(busy, 'Could not load plans')
  const busyEvents: CalEvent[] = busyRows.map((b) => ({ ...b, title: '', note: null, visibility: 'busy', created_at: '' }))
  return {
    events: [...check<CalEvent[]>(ev, 'Could not load plans'), ...busyEvents],
    dayNotes: check<DayNote[]>(dn, 'Could not load notes'),
    overrides: check<ShiftOverride[]>(ov, 'Could not load shifts'),
  }
}

/** Plans flagged for a countdown from today on, with no upper date limit. */
export async function fetchCountdowns(householdId: string, today: string): Promise<CalEvent[]> {
  const [own, busy] = await Promise.all([
    supabase
      .from('cal_events')
      .select('*')
      .eq('household_id', householdId)
      .eq('countdown', true)
      .or(`date.gte.${today},end_date.gte.${today}`)
      .order('date', { ascending: true }),
    supabase.rpc('cal_busy_events', { p_from: today, p_to: '9999-12-31' }),
  ])
  const busyRows = check<Omit<CalEvent, 'title' | 'note' | 'visibility' | 'created_at'>[]>(busy, 'Could not load countdowns')
  const busyEvents: CalEvent[] = busyRows
    .filter((b) => b.countdown)
    .map((b) => ({ ...b, title: '', note: null, visibility: 'busy', created_at: '' }))
  return [...check<CalEvent[]>(own, 'Could not load countdowns'), ...busyEvents]
}

export async function fetchMonthNote(householdId: string, ym: string): Promise<MonthNote | null> {
  const res = await supabase
    .from('cal_month_notes')
    .select('*')
    .eq('household_id', householdId)
    .eq('ym', ym)
    .maybeSingle()
  return check<MonthNote | null>(res, 'Could not load the month notes')
}

export async function fetchMonthNotes(householdId: string, yms: string[]): Promise<MonthNote[]> {
  if (yms.length === 0) return []
  const res = await supabase
    .from('cal_month_notes')
    .select('*')
    .eq('household_id', householdId)
    .in('ym', yms)
  return check<MonthNote[]>(res, 'Could not load the month notes')
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export async function insertEvent(householdId: string, ownerId: string, id: string, input: EventInput): Promise<void> {
  checkVoid(
    await supabase.from('cal_events').insert({ id, household_id: householdId, owner_id: ownerId, ...input }),
    'Could not add that plan',
  )
}

export async function updateEvent(id: string, patch: Partial<EventInput>): Promise<void> {
  checkVoid(await supabase.from('cal_events').update(patch).eq('id', id), 'Could not save that plan')
}

export async function deleteEvent(id: string): Promise<void> {
  checkVoid(await supabase.from('cal_events').delete().eq('id', id), 'Could not delete that plan')
}

/** Empty note deletes the row. */
export async function setDayNote(householdId: string, date: string, note: string): Promise<void> {
  const trimmed = note.trim()
  if (!trimmed) {
    checkVoid(
      await supabase.from('cal_day_notes').delete().eq('household_id', householdId).eq('date', date),
      'Could not save the note',
    )
    return
  }
  checkVoid(
    await supabase
      .from('cal_day_notes')
      .upsert({ household_id: householdId, date, note: trimmed }, { onConflict: 'household_id,date' }),
    'Could not save the note',
  )
}

/** Empty note deletes the row. */
export async function setMonthNote(householdId: string, ym: string, note: string): Promise<void> {
  const trimmed = note.trim()
  if (!trimmed) {
    checkVoid(
      await supabase.from('cal_month_notes').delete().eq('household_id', householdId).eq('ym', ym),
      'Could not save the notes',
    )
    return
  }
  checkVoid(
    await supabase
      .from('cal_month_notes')
      .upsert({ household_id: householdId, ym, note: trimmed }, { onConflict: 'household_id,ym' }),
    'Could not save the notes',
  )
}

/** shift null = follow the roster (delete the override). */
export async function setOverride(
  householdId: string,
  personId: string,
  date: string,
  shift: Shift | null,
): Promise<void> {
  if (!shift) {
    checkVoid(
      await supabase.from('cal_shift_overrides').delete().eq('person_id', personId).eq('date', date),
      'Could not change that shift',
    )
    return
  }
  checkVoid(
    await supabase
      .from('cal_shift_overrides')
      .upsert({ person_id: personId, household_id: householdId, date, shift }, { onConflict: 'person_id,date' }),
    'Could not change that shift',
  )
}

// ---------------------------------------------------------------------------
// Live sync: a broadcast ping per household. Payload carries no data, only
// "something changed", so other clients refetch through RLS.
// ---------------------------------------------------------------------------

export type SyncHandler = (from: string) => void

/** Paint mode batches: one upsert for the sets and one delete per person for the clears. */
export async function upsertOverrides(householdId: string, rows: { personId: string; date: string; shift: Shift }[]): Promise<void> {
  if (rows.length === 0) return
  checkVoid(
    await supabase
      .from('cal_shift_overrides')
      .upsert(rows.map((r) => ({ person_id: r.personId, household_id: householdId, date: r.date, shift: r.shift })), { onConflict: 'person_id,date' }),
    'Could not save those shifts',
  )
}

export async function deleteOverrides(personId: string, dates: string[]): Promise<void> {
  if (dates.length === 0) return
  checkVoid(
    await supabase.from('cal_shift_overrides').delete().eq('person_id', personId).in('date', dates),
    'Could not clear those shifts',
  )
}

export function openSyncChannel(householdId: string, clientId: string, onChange: SyncHandler): RealtimeChannel {
  const channel = supabase.channel(`cal-${householdId}`, {
    config: { broadcast: { self: false } },
  })
  channel.on('broadcast', { event: 'changed' }, (msg) => {
    const from = (msg.payload as { from?: string } | undefined)?.from ?? ''
    if (from !== clientId) onChange(from)
  })
  channel.subscribe()
  return channel
}

export async function broadcastChange(channel: RealtimeChannel | null, clientId: string): Promise<void> {
  if (!channel) return
  try {
    await channel.send({ type: 'broadcast', event: 'changed', payload: { from: clientId } })
  } catch {
    // Sync pings are best effort; the other side also refetches on focus.
  }
}

export async function closeSyncChannel(channel: RealtimeChannel | null): Promise<void> {
  if (!channel) return
  await supabase.removeChannel(channel)
}

// ---------------------------------------------------------------------------
// Gratitude
// ---------------------------------------------------------------------------

/** My entries plus those of household members who share, for a date range. */
export async function fetchGratitude(householdId: string, from: string, to: string): Promise<GratitudeEntry[]> {
  const res = await supabase
    .from('cal_gratitude')
    .select('*')
    .eq('household_id', householdId)
    .gte('date', from)
    .lte('date', to)
    .order('date', { ascending: true })
  return check<GratitudeEntry[]>(res, 'Could not load gratitude entries')
}

/** Only my own entries, any range (used for month summaries and the year memory). */
export async function fetchMyGratitude(userId: string, from: string, to: string): Promise<GratitudeEntry[]> {
  const res = await supabase
    .from('cal_gratitude')
    .select('*')
    .eq('user_id', userId)
    .gte('date', from)
    .lte('date', to)
    .order('date', { ascending: true })
  return check<GratitudeEntry[]>(res, 'Could not load gratitude entries')
}

/** Months (YYYY-MM) and years in which I have at least one entry. */
export async function fetchMyGratitudeDates(userId: string): Promise<string[]> {
  const res = await supabase.from('cal_gratitude').select('date').eq('user_id', userId).order('date', { ascending: true })
  const rows = check<{ date: string }[]>(res, 'Could not load gratitude history')
  return rows.map((r) => r.date)
}

export async function upsertGratitude(
  householdId: string,
  userId: string,
  id: string,
  date: string,
  item1: string,
  item2: string,
): Promise<void> {
  checkVoid(
    await supabase
      .from('cal_gratitude')
      .upsert({ id, household_id: householdId, user_id: userId, date, item1, item2 }, { onConflict: 'user_id,date' }),
    'Could not save your gratitude entry',
  )
}

export async function deleteGratitude(id: string): Promise<void> {
  checkVoid(await supabase.from('cal_gratitude').delete().eq('id', id), 'Could not delete that entry')
}

export async function fetchMySettings(): Promise<UserSettings | null> {
  const res = await supabase.from('cal_user_settings').select('*').maybeSingle()
  return check<UserSettings | null>(res, 'Could not load your settings')
}

export async function upsertMySettings(userId: string, patch: UserSettingsPatch): Promise<void> {
  checkVoid(
    await supabase.from('cal_user_settings').upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' }),
    'Could not save your settings',
  )
}

export async function savePushSubscription(userId: string, endpoint: string, p256dh: string, auth: string): Promise<void> {
  checkVoid(
    await supabase
      .from('cal_push_subscriptions')
      .upsert({ user_id: userId, endpoint, p256dh, auth }, { onConflict: 'endpoint' }),
    'Could not save the notification subscription',
  )
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  checkVoid(
    await supabase.from('cal_push_subscriptions').delete().eq('endpoint', endpoint),
    'Could not remove the notification subscription',
  )
}

// ---------------------------------------------------------------------------
// Billing (Stripe, via Edge Functions; the browser never talks to Stripe's API)

export type BillingPlan = 'monthly' | 'yearly'

async function invokeBilling(fn: string, body: Record<string, unknown>): Promise<{ url: string }> {
  const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>(fn, { body })
  if (error) {
    // supabase-js wraps non-2xx responses; the function's JSON body carries the reason.
    const ctx = (error as { context?: Response }).context
    let message = 'Could not reach billing'
    if (ctx && typeof ctx.json === 'function') {
      try {
        const j = (await ctx.json()) as { error?: string }
        if (j.error) message = j.error
      } catch {
        /* keep default */
      }
    }
    throw new ApiError(message)
  }
  if (!data?.url) throw new ApiError(data?.error ?? 'Could not reach billing')
  return { url: data.url }
}

/** Starts Stripe Checkout for this household. Resolves with the page to send the user to. */
export function createCheckoutSession(plan: BillingPlan): Promise<{ url: string }> {
  return invokeBilling('create-checkout-session', { plan })
}

/** Opens the Stripe customer portal. Billing owner only; the function checks. */
export function createPortalSession(): Promise<{ url: string }> {
  return invokeBilling('create-portal-session', {})
}

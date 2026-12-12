import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env and fill it in.',
  )
}

export const supabase = createClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
  realtime: { params: { eventsPerSecond: 5 } },
})

/**
 * The public address of the app, e.g. https://homecrew.example.com, from
 * VITE_APP_URL. Used for auth redirects and share links so nothing assumes
 * the app sits at the root of the main site. Falls back to the current origin
 * in local development.
 */
export function siteOrigin(): string {
  const configured = (import.meta.env.VITE_APP_URL ?? '').trim().replace(/\/+$/, '')
  return configured || window.location.origin
}

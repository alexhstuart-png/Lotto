/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string
  readonly VITE_VAPID_PUBLIC_KEY?: string
  /** public address of the app, no trailing slash, e.g. https://homecrew.example.com */
  readonly VITE_APP_URL?: string
  /** display prices, e.g. "$4.99"; the real amounts live on the Stripe prices */
  readonly VITE_PRICE_MONTHLY?: string
  readonly VITE_PRICE_YEARLY?: string
}

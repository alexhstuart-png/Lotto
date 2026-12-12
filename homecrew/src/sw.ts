/// <reference lib="webworker" />
/**
 * HomeCrew service worker: precaches the app shell (vite-plugin-pwa
 * injectManifest fills __WB_MANIFEST), serves the SPA offline, never caches
 * Supabase calls, and shows gratitude reminder notifications.
 */
import { clientsClaim, setCacheNameDetails } from 'workbox-core'
import { APP_NAME } from './lib/brand'
import { createHandlerBoundToURL, precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { NetworkOnly } from 'workbox-strategies'

declare const self: ServiceWorkerGlobalScope

// Cache names: homecrew-precache-v2-<origin>, homecrew-runtime-v2-<origin>.
// Bump CACHE_VERSION whenever the cache layout changes.
const CACHE_PREFIX = 'homecrew'
const CACHE_VERSION = 'v2'
setCacheNameDetails({ prefix: CACHE_PREFIX, suffix: CACHE_VERSION })

self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()

// Installed users coming from the old name: drop every cache this origin
// holds that is not ours (the former swingcal and default workbox caches),
// so they get a clean copy of the new build.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(names.filter((n) => !n.startsWith(`${CACHE_PREFIX}-`)).map((n) => caches.delete(n)))
    })(),
  )
})
precacheAndRoute(self.__WB_MANIFEST)

registerRoute(({ url }) => /\.supabase\.co$/i.test(url.hostname), new NetworkOnly())
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')))

interface PushPayload {
  title?: string
  body?: string
  url?: string
  tag?: string
}

self.addEventListener('push', (event) => {
  let data: PushPayload = {}
  try {
    data = event.data ? (event.data.json() as PushPayload) : {}
  } catch {
    data = { body: event.data?.text() }
  }
  const title = data.title || APP_NAME
  const body = data.body || 'What are 2 things you were grateful for today?'
  const url = data.url || '/?gratitude=today'
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.tag || 'homecrew-gratitude',
      data: { url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data as { url?: string } | undefined)?.url || '/?gratitude=today', self.location.origin).href
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of all) {
        if ('focus' in client) {
          await client.focus()
          if ('navigate' in client) await client.navigate(target)
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})

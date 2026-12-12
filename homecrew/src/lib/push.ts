import { APP_NAME } from './brand'
/** Browser side of Web Push: feature checks, permission and subscription. */

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export function isIOS(): boolean {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/** A short explanation when push cannot work here, or null when it can. */
export function pushBlockedReason(): string | null {
  if (isIOS() && !isStandalone()) {
    return `On iPhone and iPad, notifications only work once ${APP_NAME} is added to the Home Screen. Tap Share in Safari, then "Add to Home Screen", then open it from there and turn reminders on.`
  }
  if (!pushSupported()) return 'This browser does not support notifications. Try Chrome, Edge, Firefox or Safari 16.4 or newer.'
  return null
}

export interface PushKeys {
  endpoint: string
  p256dh: string
  auth: string
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function keysOf(sub: PushSubscription): PushKeys {
  const json = sub.toJSON()
  const keys = json.keys ?? {}
  if (!json.endpoint || !keys.p256dh || !keys.auth) throw new Error('The browser returned an incomplete subscription')
  return { endpoint: json.endpoint, p256dh: keys.p256dh, auth: keys.auth }
}

export async function currentPushSubscription(): Promise<PushKeys | null> {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  return sub ? keysOf(sub) : null
}

/** Ask permission and subscribe. Throws with a user-facing message on failure. */
export async function subscribeToPush(vapidPublicKey: string): Promise<PushKeys> {
  const blocked = pushBlockedReason()
  if (blocked) throw new Error(blocked)
  if (!vapidPublicKey) throw new Error('Notifications are not set up on this site yet (missing VAPID key).')
  const permission = await Notification.requestPermission()
  if (permission === 'denied') {
    throw new Error(`Notifications are blocked for ${APP_NAME}. Allow them in your browser or phone settings, then try again.`)
  }
  if (permission !== 'granted') throw new Error('Notifications were not allowed.')
  const reg = await navigator.serviceWorker.ready
  const existing = await reg.pushManager.getSubscription()
  if (existing) return keysOf(existing)
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
  })
  return keysOf(sub)
}

/** Unsubscribe in the browser; returns the endpoint that was removed, if any. */
export async function unsubscribeFromPush(): Promise<string | null> {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (!sub) return null
  const endpoint = sub.endpoint
  await sub.unsubscribe()
  return endpoint
}

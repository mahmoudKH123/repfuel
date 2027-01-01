import { getPass, postRest } from '../logic/ai'
import type { Rest } from './rest'
import { hasRestAlert, restAlert } from './restAlert'

/**
 * Rest-over notifications. In the iPhone app the phone sets its own alert (restAlert.ts), no server needed.
 * In a browser the app tells the server when the rest ends, and at that time the server sends a push,
 * so the phone buzzes even when locked (a web app can't vibrate or keep a timer running by itself on iPhone).
 * Opt-in (Settings → Training). The timer is on the Cloudflare server (reached through Vercel when blocked); if no server
 * can be reached, the Go pulse in the app still shows.
 */

/** Public half of the server's push key (worker/wrangler.toml VAPID_PUBLIC_KEY). Not a secret. */
const VAPID_PUBLIC_KEY = 'BKjFFfamfaR9hQSDdmqJRqdw1T_eL45_gBOHOgZn2H_aWUW-acHXe3hfYJ8d3iP-nA2rpF4GrKFl8akh5RUyBdA'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** The phone or browser can tell you when a rest ends. */
export const canNotify = () => hasRestAlert() || pushSupported()

const OFF = 'Notifications are off for RepFuel. Turn them on in iPhone Settings → Notifications → RepFuel.'

/** Switched off for RepFuel in iPhone Settings, so no alert can show (iPhone app only). */
export const alertsBlocked = async () => hasRestAlert() && (await restAlert.allowed()).state === 'no'

const appKey = () => {
  const s = VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0))
}

const subscribe = (reg: ServiceWorkerRegistration) => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey() })

/** Turns the alerts on. Run it straight from the tap (iPhone only asks for permission then). Returns a message to show, or null when it worked. */
export async function enableRestPush(): Promise<string | null> {
  if (hasRestAlert()) return (await restAlert.ask()).state === 'yes' ? null : OFF
  if (!pushSupported()) return 'Notifications work in RepFuel opened from the Home Screen.'
  if (!getPass()) return 'Enter your AI passcode in Settings → AI first.'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return OFF
  try {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => window.setTimeout(() => r(null), 5_000))])
    if (!reg) return 'Could not set up notifications. Close RepFuel, open it again and retry.'
    if (!(await reg.pushManager.getSubscription())) await subscribe(reg)
    return null
  } catch {
    return 'Could not set up notifications. Try again.'
  }
}

async function send(r: Rest | null): Promise<void> {
  const body = r ? `Go: ${r.next}` : ''
  if (hasRestAlert()) return r ? restAlert.set({ at: r.endsAt, title: 'Rest over', body }) : restAlert.cancel()
  if (!getPass() || !pushSupported() || Notification.permission !== 'granted') return
  const reg = await navigator.serviceWorker.getRegistration()
  let sub = await reg?.pushManager.getSubscription()
  if (!reg || !sub) return
  const post = (s: PushSubscription) =>
    postRest({ sub: s.toJSON(), at: r ? r.endsAt : null, title: 'Rest over', body })
  if ((await post(sub)).gone && r) {
    // The phone's push address expired: get a new one and set this rest again.
    await sub.unsubscribe().catch(() => false)
    sub = await subscribe(reg)
    await post(sub)
  }
}

let queue = Promise.resolve()

/** Tells the phone (or the server) when the current rest ends (null = no rest now). In order, fire and forget: a failure only means no notification. */
export function syncRestPush(r: Rest | null): void {
  queue = queue.then(() => send(r)).catch(() => { /* offline or server blocked: the Go pulse in the app still shows */ })
}

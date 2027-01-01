import { Capacitor, registerPlugin } from '@capacitor/core'

// The iPhone app's own code (ios/App/App/RestAlertPlugin.swift): the phone plays the rest-over alert by itself.
type Allowed = { state: 'yes' | 'no' | 'unasked' }
interface RestAlert {
  allowed(): Promise<Allowed>
  ask(): Promise<Allowed>
  set(options: { at: number; title: string; body: string }): Promise<void>
  cancel(): Promise<void>
}

export const restAlert = registerPlugin<RestAlert>('RestAlert')

/** True in the iPhone app, false in a browser. */
export const hasRestAlert = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('RestAlert')

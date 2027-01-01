import { Capacitor, registerPlugin } from '@capacitor/core'

// The iPhone app's own code (ios/App/App/BackupFolderPlugin.swift): numbered backups in a folder picked once.
interface BackupFolder {
  folder(): Promise<{ name?: string }>
  choose(): Promise<{ name?: string; cancelled?: boolean }>
  save(options: { data: string }): Promise<{ name?: string; folder?: string; cancelled?: boolean }>
}

export const backupFolder = registerPlugin<BackupFolder>('BackupFolder')

/** True in the iPhone app, false in a browser. */
export const hasBackupFolder = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('BackupFolder')

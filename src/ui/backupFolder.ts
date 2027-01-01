import { Capacitor, registerPlugin } from '@capacitor/core'

// The iPhone app's own code (ios/App/App/BackupFolderPlugin.swift): numbered backups and report copies in a folder picked once.
interface BackupFolder {
  folder(): Promise<{ name?: string }>
  choose(): Promise<{ name?: string; cancelled?: boolean }>
  save(options: { data: string }): Promise<{ name?: string; folder?: string; cancelled?: boolean }>
  /** `data` is base64. Answers without a name when no folder is picked. */
  saveReport(options: { name: string; data: string }): Promise<{ name?: string; folder?: string }>
}

export const backupFolder = registerPlugin<BackupFolder>('BackupFolder')

/** True in the iPhone app, false in a browser. */
export const hasBackupFolder = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('BackupFolder')

const base64 = (file: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader()
  r.onload = () => res(String(r.result).split(',')[1] ?? '')
  r.onerror = () => rej(r.error ?? new Error('The report could not be read.'))
  r.readAsDataURL(file)
})

/** Keeps a copy of a report in the Reports folder and says what happened. Nothing to do or say in a browser. */
export async function keepReport(file: File): Promise<string> {
  if (!hasBackupFolder()) return ''
  try {
    const saved = await backupFolder.saveReport({ name: file.name, data: await base64(file) })
    return saved.name ? `Saved in ${saved.folder}` : 'No copy saved. Pick a folder in Settings, Backup'
  } catch (err) { return (err as Error).message }
}

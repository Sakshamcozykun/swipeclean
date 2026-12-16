import type { ScanRequest, ScanSettings } from '../types'

export const MAX_FOLDERS = 12

/**
 * Turns the persisted settings into the payload the main process expects.
 * Nothing here touches IPC, so the shape can be checked without Electron.
 */
export function buildScanRequest(
  settings: ScanSettings,
  folders: string[],
): ScanRequest {
  return {
    folders,
    scope: settings.scope,
    drive: settings.scope === 'drive' ? settings.drive : null,
    filters: {
      categories: settings.categories,
      minBytes: settings.minBytes,
      olderThanDays: settings.olderThanDays,
    },
    destination: settings.destination,
    archivePath: settings.destination === 'zip' ? settings.archivePath : null,
    sortBy: settings.sortBy,
  }
}

/**
 * Adds picked folders without duplicating entries, ignoring case so
 * `C:\Music` and `c:\music` count as the same folder. The cap keeps the
 * sidebar readable.
 */
export function mergeFolders(
  existing: string[],
  picked: string[],
  limit = MAX_FOLDERS,
): { folders: string[]; added: number } {
  const seen = new Set(existing.map((folder) => folder.toLowerCase()))
  const folders = [...existing]
  let added = 0

  for (const folder of picked) {
    if (folders.length >= limit) break
    const key = folder.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    folders.push(folder)
    added += 1
  }

  return { folders, added }
}

export type FileCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'archive'
  | 'installer'
  | 'code'
  | 'other'

export interface ScannedFile {
  id: string
  path: string
  name: string
  extension: string
  category: FileCategory
  size: number
  modifiedAt: number
  ageDays: number
  duplicateCount: number
  score: number
  reasons: string[]
  folderName: string
  relativePath: string
  rootName: string
}

export interface ScanMeta {
  scannedFiles: number
  candidateCount: number
  shownCandidates: number
  foldersScanned: number
  skipped: number
  potentialBytes: number
  roots: string[]
  truncated: boolean
  elapsedMs: number
  createdAt: string
  dailyGoal: number
}

export interface RejectedFolder {
  path: string
  reason: string
}

export type ScanResponse =
  | {
      ok: true
      files: ScannedFile[]
      meta: ScanMeta
      rejected: RejectedFolder[]
    }
  | {
      ok: false
      error?: string
      cancelled?: boolean
      rejected?: RejectedFolder[]
    }

export interface PickFoldersResult {
  paths: string[]
  rejected: RejectedFolder[]
}

export interface TrashResult {
  ok: boolean
  error?: string
}

export interface RevealResult {
  ok: boolean
}

export type ScanPhase = 'walking' | 'analyzing' | 'sorting' | 'done'

export interface ScanProgress {
  phase: ScanPhase
  scanned: number
  foldersScanned: number
  skipped?: number
  currentPath?: string
  total?: number
}

export interface Profile {
  xp: number
  totalTrashed: number
  totalBytes: number
  bestCombo: number
  dayStreak: number
  lastCleanDate: string | null
  todayDate: string | null
  todayTrashed: number
  todayBytes: number
  soundOn: boolean
}

export interface SessionStats {
  trashed: number
  kept: number
  bytes: number
  xp: number
  reviewed: number
  bestCombo: number
  startedAt: number
}

export type DecisionAction = 'trash' | 'keep'

export interface DecisionResult {
  ok: boolean
  error?: string
}

export interface ToastMessage {
  id: number
  title: string
  detail?: string
  tone: 'success' | 'error' | 'info' | 'combo'
}

export interface SwipeCleanApi {
  pickFolders: () => Promise<PickFoldersResult>
  startScan: (folders: string[]) => Promise<ScanResponse>
  cancelScan: () => Promise<boolean>
  trashFile: (filePath: string) => Promise<TrashResult>
  getThumbnail: (filePath: string) => Promise<string | null>
  revealFile: (filePath: string) => Promise<RevealResult>
  onScanProgress: (callback: (progress: ScanProgress) => void) => () => void
}

declare global {
  interface Window {
    swipeclean: SwipeCleanApi
  }
}

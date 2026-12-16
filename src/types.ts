export type FileCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'archive'
  | 'installer'
  | 'code'
  | 'folder'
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
  /** True when the item is a folder pack: every file inside moves together. */
  isFolder?: boolean
  /** Number of files inside a folder pack. */
  fileCount?: number
  /** True when a folder pack was too large to fully measure. */
  partial?: boolean
}

export interface ScanMeta {
  scannedFiles: number
  candidateCount: number
  shownCandidates: number
  foldersScanned: number
  skipped: number
  reviewedSkipped: number
  potentialBytes: number
  roots: string[]
  truncated: boolean
  elapsedMs: number
  createdAt: string
  dailyGoal: number
  destination: DiscardDestination
  archivePath: string | null
  scope: ScanScope
  sortBy: ScanSort
  bundles: number
}

export interface RejectedFolder {
  path: string
  reason: string
}

export type ScanScope = 'folders' | 'device' | 'drive'
export type DiscardDestination = 'recycle' | 'zip'
export type ScanSort = 'best' | 'largest' | 'oldest' | 'newest' | 'name'

export interface ScanFilters {
  categories: FileCategory[]
  minBytes: number
  olderThanDays: number
}

export interface ScanRequest {
  folders: string[]
  scope: ScanScope
  drive: string | null
  filters: ScanFilters
  destination: DiscardDestination
  archivePath: string | null
  sortBy: ScanSort
}

/** Renderer-side sprint settings, persisted between runs. */
export interface ScanSettings {
  scope: ScanScope
  drive: string | null
  destination: DiscardDestination
  archivePath: string | null
  categories: FileCategory[]
  minBytes: number
  olderThanDays: number
  sortBy: ScanSort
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

export interface RevealResult {
  ok: boolean
}

export interface DriveInfo {
  path: string
  label: string
  total: number
  free: number
}

export interface ReviewEntry {
  path: string
  size: number
  modifiedAt: number
  decision: 'keep' | 'trash'
  kind: 'file' | 'folder'
  fileCount?: number
}

export interface SprintFinishResult {
  ok: boolean
  archivePath?: string | null
  archived?: number
  deleted?: number
  failed?: number
  error?: string
}

/** Serializable state of an unfinished sprint, owned by the main process. */
export interface SprintSession {
  version: 1
  queue: ScannedFile[]
  index: number
  decisions: DecisionAction[]
  meta: ScanMeta
  settings: ScanSettings
  startedAt: number
  savedAt: number
}

export interface SessionLoadResult {
  exists: boolean
  session?: SprintSession
}

export interface SessionCommitItem {
  path: string
  name: string
  ok: boolean
  error?: string
}

export interface SessionCommitResult {
  ok: boolean
  results?: SessionCommitItem[]
  deleted?: number
  failed?: number
  bytes?: number
  archive?: SprintFinishResult | null
  error?: string
}

export type CleanupGroupId = 'temp' | 'browser' | 'app' | 'reports' | 'internet'

export interface CleanupGroup {
  id: CleanupGroupId
  label: string
  files: number
  bytes: number
  /** Cache folders that belong to this group. */
  targets: string[]
  /** A small sample of the files that would be removed. */
  samples: CleanupSample[]
}

export interface CleanupSample {
  path: string
  size: number
}

export interface CleanupScanResult {
  ok: boolean
  files?: number
  bytes?: number
  groups?: CleanupGroup[]
  truncated?: boolean
  targets?: number
  error?: string
}

export interface CleanupRunResult {
  ok: boolean
  deleted?: number
  bytes?: number
  skipped?: number
  error?: string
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
  startScan: (request: ScanRequest) => Promise<ScanResponse>
  cancelScan: () => Promise<boolean>
  getThumbnail: (filePath: string) => Promise<string | null>
  revealFile: (filePath: string) => Promise<RevealResult>
  recordReview: (entry: ReviewEntry) => Promise<boolean>
  listDrives: () => Promise<DriveInfo[]>
  pickArchivePath: (defaultName?: string) => Promise<string | null>
  saveSession: (session: SprintSession) => Promise<boolean>
  loadSession: () => Promise<SessionLoadResult>
  clearSession: () => Promise<boolean>
  commitSession: () => Promise<SessionCommitResult>
  scanCleanup: () => Promise<CleanupScanResult>
  runCleanup: (groups?: CleanupGroupId[]) => Promise<CleanupRunResult>
  revealCleanupPath: (targetPath: string) => Promise<RevealResult>
  onScanProgress: (callback: (progress: ScanProgress) => void) => () => void
  setZoom: (factor: number) => void
  setTheme: (colors: { background: string; symbol: string }) => void
}

declare global {
  interface Window {
    swipeclean: SwipeCleanApi
  }
}

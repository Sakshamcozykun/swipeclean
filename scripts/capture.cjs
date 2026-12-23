const { app, BrowserWindow, ipcMain, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const scene = process.env.CAPTURE_SCENE || 'welcome'
const output = process.env.CAPTURE_OUT || path.join(__dirname, '..', 'captures', `${scene}.png`)

const now = Date.now()
const roots = ['C:\\Users\\HP\\Downloads']

const files = [
  {
    id: 'C:\\Users\\HP\\Downloads\\Screenshots\\Screenshot 2024-11-03 at 21.14.png',
    path: 'C:\\Users\\HP\\Downloads\\Screenshots\\Screenshot 2024-11-03 at 21.14.png',
    name: 'Screenshot 2024-11-03 at 21.14.png',
    extension: 'png',
    category: 'image',
    size: 12_483_216,
    modifiedAt: now - 452 * 86_400_000,
    ageDays: 452,
    duplicateCount: 2,
    score: 96,
    reasons: ['Possible duplicate ×2', 'In Downloads', 'Untouched 1+ yr'],
    folderName: 'Screenshots',
    relativePath: 'Screenshots\\Screenshot 2024-11-03 at 21.14.png',
    rootName: 'Downloads',
  },
  {
    id: 'C:\\Users\\HP\\Downloads\\nodejs-installer-v20.11.0.msi',
    path: 'C:\\Users\\HP\\Downloads\\nodejs-installer-v20.11.0.msi',
    name: 'nodejs-installer-v20.11.0.msi',
    extension: 'msi',
    category: 'installer',
    size: 38_794_240,
    modifiedAt: now - 280 * 86_400_000,
    ageDays: 280,
    duplicateCount: 1,
    score: 88,
    reasons: ['Installer', 'In Downloads'],
    folderName: 'Downloads',
    relativePath: 'nodejs-installer-v20.11.0.msi',
    rootName: 'Downloads',
  },
  {
    id: 'C:\\Users\\HP\\Downloads\\old-render-take-4.mp4',
    path: 'C:\\Users\\HP\\Downloads\\old-render-take-4.mp4',
    name: 'old-render-take-4.mp4',
    extension: 'mp4',
    category: 'video',
    size: 482_344_960,
    modifiedAt: now - 610 * 86_400_000,
    ageDays: 610,
    duplicateCount: 1,
    score: 82,
    reasons: ['Large file', 'Untouched 1+ yr'],
    folderName: 'Downloads',
    relativePath: 'old-render-take-4.mp4',
    rootName: 'Downloads',
  },
  {
    id: 'C:\\Users\\HP\\Downloads\\archive\\project-backup-2023.zip',
    path: 'C:\\Users\\HP\\Downloads\\archive\\project-backup-2023.zip',
    name: 'project-backup-2023.zip',
    extension: 'zip',
    category: 'archive',
    size: 724_865_024,
    modifiedAt: now - 810 * 86_400_000,
    ageDays: 810,
    duplicateCount: 1,
    score: 72,
    reasons: ['1 GB-ish archive', 'Untouched 2+ yrs'],
    folderName: 'archive',
    relativePath: 'archive\\project-backup-2023.zip',
    rootName: 'Downloads',
  },
  {
    id: 'C:\\Users\\HP\\Downloads\\meeting-notes-final-FINAL.docx',
    path: 'C:\\Users\\HP\\Downloads\\meeting-notes-final-FINAL.docx',
    name: 'meeting-notes-final-FINAL.docx',
    extension: 'docx',
    category: 'document',
    size: 1_842_176,
    modifiedAt: now - 390 * 86_400_000,
    ageDays: 390,
    duplicateCount: 3,
    score: 58,
    reasons: ['Possible duplicate ×3', 'Untouched 1+ yr'],
    folderName: 'Downloads',
    relativePath: 'meeting-notes-final-FINAL.docx',
    rootName: 'Downloads',
  },
  {
    id: 'C:\\Users\\HP\\Downloads\\wallpaper-4k.jpg',
    path: 'C:\\Users\\HP\\Downloads\\wallpaper-4k.jpg',
    name: 'wallpaper-4k.jpg',
    extension: 'jpg',
    category: 'image',
    size: 8_493_056,
    modifiedAt: now - 176 * 86_400_000,
    ageDays: 176,
    duplicateCount: 1,
    score: 44,
    reasons: ['In Downloads', 'Large file'],
    folderName: 'Downloads',
    relativePath: 'wallpaper-4k.jpg',
    rootName: 'Downloads',
  },
  {
    id: 'C:\\Users\\HP\\Downloads\\voice-memo.m4a',
    path: 'C:\\Users\\HP\\Downloads\\voice-memo.m4a',
    name: 'voice-memo.m4a',
    extension: 'm4a',
    category: 'audio',
    size: 4_404_224,
    modifiedAt: now - 230 * 86_400_000,
    ageDays: 230,
    duplicateCount: 1,
    score: 32,
    reasons: ['In Downloads'],
    folderName: 'Downloads',
    relativePath: 'voice-memo.m4a',
    rootName: 'Downloads',
  },
  {
    id: 'C:\\Users\\HP\\Downloads\\extract-me.7z',
    path: 'C:\\Users\\HP\\Downloads\\extract-me.7z',
    name: 'extract-me.7z',
    extension: '7z',
    category: 'archive',
    size: 84_934_656,
    modifiedAt: now - 140 * 86_400_000,
    ageDays: 140,
    duplicateCount: 1,
    score: 30,
    reasons: ['Archive', 'In Downloads'],
    folderName: 'Downloads',
    relativePath: 'extract-me.7z',
    rootName: 'Downloads',
  },
]

const summaryFiles = files.slice(0, 3)

const bundleFile = {
  id: 'C:\\Users\\HP\\Downloads\\GamePack',
  path: 'C:\\Users\\HP\\Downloads\\GamePack',
  name: 'GamePack',
  extension: 'folder',
  category: 'folder',
  size: 18_432_000_000,
  modifiedAt: now - 700 * 86_400_000,
  ageDays: 700,
  duplicateCount: 1,
  score: 98,
  reasons: ['Folder pack · 1,284 files', '17.2 GB together'],
  folderName: 'Downloads',
  relativePath: 'GamePack',
  rootName: 'Downloads',
  isFolder: true,
  fileCount: 1284,
  partial: false,
}

const meta = {
  scannedFiles: 1284,
  candidateCount: 38,
  shownCandidates: files.length,
  foldersScanned: 64,
  skipped: 12,
  reviewedSkipped: 0,
  potentialBytes: files.reduce((total, file) => total + file.size, 0),
  roots,
  truncated: false,
  elapsedMs: 2320,
  createdAt: new Date().toISOString(),
  dailyGoal: 10,
  destination: 'recycle',
  archivePath: null,
  scope: 'folders',
  bundles: 0,
}

function svgThumb(label, first, second) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="560" viewBox="0 0 760 560">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${first}"/>
        <stop offset="1" stop-color="${second}"/>
      </linearGradient>
    </defs>
    <rect width="760" height="560" fill="url(#sky)"/>
    <circle cx="550" cy="140" r="56" fill="#ffe9a6" opacity=".95"/>
    <path d="M0 560 L170 280 L330 560Z" fill="#1d3433" opacity=".88"/>
    <path d="M220 560 L470 210 L760 560Z" fill="#2f4d47" opacity=".85"/>
    <path d="M0 560 L260 390 L520 560Z" fill="#172624" opacity=".72"/>
    <text x="28" y="526" fill="rgba(255,255,255,.66)" font-family="monospace" font-size="17" letter-spacing="4">${label}</text>
  </svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

ipcMain.handle('folders:pick', async () => ({ paths: roots, rejected: [] }))
ipcMain.handle('drives:list', async () => [])
ipcMain.handle('review:record', async () => true)
ipcMain.handle('archive:pick', async () => null)

ipcMain.handle('scan:start', async () => {
  await new Promise((resolve) => setTimeout(resolve, scene === 'scanning' ? 12000 : 450))
  const selected = scene === 'summary' ? summaryFiles : scene === 'bundle' ? [bundleFile] : files
  return {
    ok: true,
    files: selected,
    rejected: [],
    meta: { ...meta, shownCandidates: selected.length },
  }
})

ipcMain.handle('scan:cancel', async () => true)

ipcMain.handle('cleanup:scan', async () => {
  await new Promise((resolve) => setTimeout(resolve, 700))
  return {
    ok: true,
    files: 3164,
    bytes: 2_684_354_560,
    truncated: false,
    targets: 14,
    groups: [
      {
        id: 'browser',
        label: 'Browser cache',
        files: 1480,
        bytes: 1_342_177_280,
        targets: ['C:\\Users\\HP\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache'],
        samples: [
          {
            path: 'C:\\Users\\HP\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data\\f_0004a1',
            size: 4_804_608,
          },
          {
            path: 'C:\\Users\\HP\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data\\f_000512',
            size: 1_248_576,
          },
        ],
      },
      {
        id: 'temp',
        label: 'Temp files',
        files: 1120,
        bytes: 872_415_232,
        targets: ['C:\\Users\\HP\\AppData\\Local\\Temp'],
        samples: [
          {
            path: 'C:\\Users\\HP\\AppData\\Local\\Temp\\chrome_installer.log',
            size: 512_000,
          },
          {
            path: 'C:\\Users\\HP\\AppData\\Local\\Temp\\is-9ABC3.tmp',
            size: 24_576_000,
          },
        ],
      },
      {
        id: 'app',
        label: 'App & shader cache',
        files: 412,
        bytes: 402_653_184,
        targets: [
          'C:\\Users\\HP\\AppData\\Local\\NVIDIA\\DXCache',
          'C:\\Users\\HP\\AppData\\Local\\D3DSCache',
        ],
        samples: [
          {
            path: 'C:\\Users\\HP\\AppData\\Local\\NVIDIA\\DXCache\\1b3f5a7c.nvph',
            size: 12_582_912,
          },
          {
            path: 'C:\\Users\\HP\\AppData\\Local\\D3DSCache\\8ac21f0d.tmp',
            size: 2_097_152,
          },
        ],
      },
      {
        id: 'reports',
        label: 'Crash & error reports',
        files: 96,
        bytes: 48_234_496,
        targets: ['C:\\Users\\HP\\AppData\\Local\\CrashDumps'],
        samples: [
          {
            path: 'C:\\Users\\HP\\AppData\\Local\\CrashDumps\\SwipeClean.exe.4412.dmp',
            size: 48_234_496,
          },
        ],
      },
      {
        id: 'internet',
        label: 'Windows internet cache',
        files: 56,
        bytes: 18_874_368,
        targets: ['C:\\Users\\HP\\AppData\\Local\\Microsoft\\Windows\\INetCache'],
        samples: [
          {
            path: 'C:\\Users\\HP\\AppData\\Local\\Microsoft\\Windows\\INetCache\\IE\\ABC12345.log',
            size: 18_874_368,
          },
        ],
      },
    ],
  }
})

ipcMain.handle('cleanup:reveal', async () => ({ ok: true }))

const resumeSession = {
  version: 1,
  queue: files.slice(0, 6),
  index: 3,
  decisions: ['trash', 'keep', 'trash'],
  meta: {
    roots,
    filesScanned: 1820,
    foldersScanned: 214,
    candidates: 74,
    potentialBytes: 2_340_000_000,
    truncated: false,
    durationMs: 4860,
    createdAt: new Date().toISOString(),
    destination: 'recycle',
    archivePath: null,
    skippedReviewed: 0,
  },
  settings: {
    scope: 'folders',
    drive: null,
    categories: [],
    minBytes: 0,
    olderThanDays: 0,
    destination: 'recycle',
    archivePath: null,
    sortBy: 'score',
  },
  startedAt: now - 24 * 60_000,
  savedAt: now - 3 * 60_000,
}

ipcMain.handle('session:load', async () => {
  if (scene === 'resume') return { exists: true, session: resumeSession }
  return { exists: false }
})
ipcMain.handle('session:save', async () => true)
ipcMain.handle('session:clear', async () => true)
ipcMain.handle('session:commit', async () => ({
  ok: true,
  results: [
    {
      path: files[0].path,
      name: files[0].name,
      ok: true,
    },
    {
      path: files[2].path,
      name: files[2].name,
      ok: true,
    },
  ],
  deleted: 2,
  failed: 0,
  bytes: files[0].size + files[2].size,
  archive: null,
}))

ipcMain.handle('cleanup:run', async () => ({
  ok: true,
  deleted: 3140,
  bytes: 2_654_208_000,
  skipped: 24,
}))
ipcMain.handle('file:reveal', async () => ({ ok: true }))
ipcMain.handle('file:thumbnail', async (_event, filePath) => {
  if (filePath.includes('Screenshot')) {
    return svgThumb('Screenshot 2024-11-03 at 21.14', '#658b83', '#c78660')
  }
  if (filePath.includes('wallpaper')) {
    return svgThumb('wallpaper-4k', '#5b6f9f', '#c7a16e')
  }
  return null
})

async function wait(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function click(selector) {
  await win.webContents.executeJavaScript(
    `document.querySelector(${JSON.stringify(selector)})?.click()`,
  )
}

let win
let progressTimer = null

app.disableHardwareAcceleration()

app.whenReady().then(async () => {
  win = new BrowserWindow({
    width: Number(process.env.CAPTURE_WIDTH || 1240),
    height: Number(process.env.CAPTURE_HEIGHT || 840),
    show: true,
    backgroundColor: '#12110f',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#161513',
      symbolColor: '#efe9de',
      height: 44,
    },
    webPreferences: {
      preload: path.join(__dirname, '..', 'electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  await session.defaultSession.clearStorageData({ storages: ['localstorage'] })
  await win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  await wait(1200)

  if (process.env.CAPTURE_THEME) {
    const currentTheme = await win.webContents.executeJavaScript(
      'document.documentElement.dataset.theme',
    )
    if (currentTheme !== process.env.CAPTURE_THEME) {
      await click('.icon-button')
      await wait(400)
    }
  }

  if (scene === 'autoclean') {
    await click('.quick-clean-button')
    await wait(1400)
    await click('.auto-group .auto-group-inspect')
    await wait(500)
  } else if (scene === 'resume') {
    await wait(600)
  } else if (scene === 'setup') {
    await click('.button-ghost')
    await wait(500)
    await click('.button-primary')
    await wait(2000)
  } else if (scene !== 'welcome') {
    await click('.button-ghost')
    await wait(500)
    await click('.button-primary')
    await wait(400)
    await click('.setup-foot .button-primary')
    if (scene === 'scanning') {
      const samplePaths = [
        'C:\\Users\\HP\\Downloads\\Screenshots\\Screenshot 2024-11-03 at 21.14.png',
        'C:\\Users\\HP\\Downloads\\archive\\project-backup-2023.zip',
        'C:\\Users\\HP\\Downloads\\old-render-take-4.mp4',
      ]
      let tick = 0
      progressTimer = setInterval(() => {
        tick += 1
        win.webContents.send('scan:progress', {
          phase: 'walking',
          scanned: 4200 + tick * 860,
          foldersScanned: 46 + tick * 7,
          skipped: 2 + tick,
          currentPath: samplePaths[tick % samplePaths.length],
        })
      }, 220)
    }
    await wait(scene === 'scanning' ? 2600 : 1200)
  }

  if (scene === 'deck') {
    await click('.trash-control')
    await wait(900)
    await click('.trash-control')
    await wait(850)
  }

  if (scene === 'review' || scene === 'summary') {
    await click('.trash-control')
    await wait(850)
    await click('.keep-control')
    await wait(850)
    await click('.trash-control')
    await wait(850)
    await click('.keep-control')
    await wait(850)
    await click('.end-run')
    await wait(800)
  }

  if (scene === 'summary') {
    await click('.review-foot-main .button')
    await wait(400)
    await click('.review-foot-main .button')
    await wait(1200)
  }

  if (progressTimer) clearInterval(progressTimer)
  win.show()
  win.focus()
  win.webContents.invalidate()
  await wait(700)
  const debug = await win.webContents.executeJavaScript(`(() => {
    const app = document.querySelector('.app')
    const workspace = document.querySelector('.workspace')
    const runView = document.querySelector('.run-view')
    const stage = document.querySelector('.deck-stage')
    const rect = runView ? runView.getBoundingClientRect() : null
    const rectOf = (selector) => {
      const el = document.querySelector(selector)
      return el ? el.getBoundingClientRect().toJSON() : null
    }
    return {
      phase: app ? app.className : null,
      runView: Boolean(runView),
      cards: document.querySelectorAll('.swipe-card').length,
      summary: Boolean(document.querySelector('.summary')),
      review: Boolean(document.querySelector('.review')),
      resume: Boolean(document.querySelector('.resume-card')),
      autoGroups: document.querySelectorAll('.auto-group').length,
      setup: Boolean(document.querySelector('.setup-card')),
      welcome: Boolean(document.querySelector('.welcome')),
      workspaceText: workspace ? workspace.innerText.slice(0, 300) : null,
      workspaceScrollTop: workspace ? workspace.scrollTop : null,
      workspaceScrollHeight: workspace ? workspace.scrollHeight : null,
      workspaceClientHeight: workspace ? workspace.clientHeight : null,
      runRect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
      stageRect: stage ? stage.getBoundingClientRect().toJSON() : null,
      toastRect: rectOf('.toast'),
      trashRect: rectOf('.trash-control'),
      keepRect: rectOf('.keep-control'),
      hintRect: rectOf('.control-hint'),
    }
  })()`)
  console.log(JSON.stringify(debug, null, 2))

  const image = await win.webContents.capturePage()
  fs.mkdirSync(path.dirname(output), { recursive: true })
  fs.writeFileSync(output, image.toPNG())
  console.log(`Captured ${scene} at ${output}`)
  app.quit()
})

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('swipeclean', {
  pickFolders: () => ipcRenderer.invoke('folders:pick'),
  startScan: (request) => ipcRenderer.invoke('scan:start', request),
  cancelScan: () => ipcRenderer.invoke('scan:cancel'),
  getThumbnail: (filePath) => ipcRenderer.invoke('file:thumbnail', filePath),
  revealFile: (filePath) => ipcRenderer.invoke('file:reveal', filePath),
  recordReview: (entry) => ipcRenderer.invoke('review:record', entry),
  listDrives: () => ipcRenderer.invoke('drives:list'),
  pickArchivePath: (defaultName) => ipcRenderer.invoke('archive:pick', defaultName),
  saveSession: (session) => ipcRenderer.invoke('session:save', session),
  loadSession: () => ipcRenderer.invoke('session:load'),
  clearSession: () => ipcRenderer.invoke('session:clear'),
  commitSession: () => ipcRenderer.invoke('session:commit'),
  scanCleanup: () => ipcRenderer.invoke('cleanup:scan'),
  runCleanup: (groups) => ipcRenderer.invoke('cleanup:run', groups),
  revealCleanupPath: (targetPath) => ipcRenderer.invoke('cleanup:reveal', targetPath),
  setZoom: (factor) => ipcRenderer.send('view:zoom', factor),
  setTheme: (colors) => ipcRenderer.send('view:theme', colors),
  onScanProgress: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('scan:progress', listener)
    return () => ipcRenderer.removeListener('scan:progress', listener)
  },
})

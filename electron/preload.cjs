const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('swipeclean', {
  pickFolders: () => ipcRenderer.invoke('folders:pick'),
  startScan: (request) => ipcRenderer.invoke('scan:start', request),
  cancelScan: () => ipcRenderer.invoke('scan:cancel'),
  trashFile: (filePath, kind) => ipcRenderer.invoke('file:trash', filePath, kind),
  getThumbnail: (filePath) => ipcRenderer.invoke('file:thumbnail', filePath),
  revealFile: (filePath) => ipcRenderer.invoke('file:reveal', filePath),
  recordReview: (entry) => ipcRenderer.invoke('review:record', entry),
  listDrives: () => ipcRenderer.invoke('drives:list'),
  pickArchivePath: (defaultName) => ipcRenderer.invoke('archive:pick', defaultName),
  finishSprint: () => ipcRenderer.invoke('sprint:finish'),
  scanCleanup: () => ipcRenderer.invoke('cleanup:scan'),
  runCleanup: () => ipcRenderer.invoke('cleanup:run'),
  onScanProgress: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('scan:progress', listener)
    return () => ipcRenderer.removeListener('scan:progress', listener)
  },
})

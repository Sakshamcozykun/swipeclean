const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('swipeclean', {
  pickFolders: () => ipcRenderer.invoke('folders:pick'),
  startScan: (folders) => ipcRenderer.invoke('scan:start', folders),
  cancelScan: () => ipcRenderer.invoke('scan:cancel'),
  trashFile: (filePath) => ipcRenderer.invoke('file:trash', filePath),
  getThumbnail: (filePath) => ipcRenderer.invoke('file:thumbnail', filePath),
  revealFile: (filePath) => ipcRenderer.invoke('file:reveal', filePath),
  onScanProgress: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('scan:progress', listener)
    return () => ipcRenderer.removeListener('scan:progress', listener)
  },
})

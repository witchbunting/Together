import { contextBridge, ipcRenderer } from 'electron'
ipcRenderer.on('watch-escape', () => window.dispatchEvent(new Event('watch-escape')))
contextBridge.exposeInMainWorld('together', {
  update: (command: string) => ipcRenderer.invoke('update', command),
  player: (value: string) => ipcRenderer.invoke('player', value),
  wire: (op: string, data: string) => ipcRenderer.invoke('direct', op, data),
  watch: (callback: (answer: string) => void) => {
    ipcRenderer.on('direct-answer', (_, answer: string) => callback(answer))
  },
  displays: (kind = 'screen') => ipcRenderer.invoke('displays', kind),
  select: (id: string) => ipcRenderer.invoke('select-display', id),
  save: (kind: string, value: string) => ipcRenderer.invoke('save-json', kind, value),
  copy: (text: string) => ipcRenderer.invoke('copy', text),
})

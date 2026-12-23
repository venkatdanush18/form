const { contextBridge, ipcRenderer } = require('electron');

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('formSetup', {
    state: () => ipcRenderer.invoke('setup:state'),
    start: (models) => ipcRenderer.invoke('setup:start', { models: Boolean(models) }),
    getOllama: () => ipcRenderer.invoke('setup:ollama'),
    open: () => ipcRenderer.invoke('setup:open'),
    onEvent: (listener) => ipcRenderer.on('setup:event', (_, event) => listener(event)),
  });
} else {
  // The only thing the page can ask of the app: show the window where a person chooses what to download.
  contextBridge.exposeInMainWorld('formDesktop', { tools: () => ipcRenderer.invoke('studio:tools') });
  // Electron has the speech recognition names but no speech service behind them. Without them FORM
  // says that voice needs Chrome or Edge, instead of failing after the person speaks.
  contextBridge.executeInMainWorld({ func: () => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition; } });
}

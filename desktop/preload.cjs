const { contextBridge, ipcRenderer } = require('electron');

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('formSetup', {
    state: () => ipcRenderer.invoke('setup:state'),
    start: (ai) => ipcRenderer.invoke('setup:start', { ai: String(ai) }),
    getOllama: () => ipcRenderer.invoke('setup:ollama'),
    open: () => ipcRenderer.invoke('setup:open'),
    onEvent: (listener) => ipcRenderer.on('setup:event', (_, event) => listener(event)),
  });
} else {
  // The page can ask the app to show the window where a person chooses what to download, and hears when it should draw less.
  contextBridge.exposeInMainWorld('formDesktop', {
    tools: () => ipcRenderer.invoke('studio:tools'),
    onRest: (listener) => ipcRenderer.on('studio:rest', (_, resting) => listener(resting)),
  });
  // Electron has the speech recognition names but no speech service behind them. Without them FORM
  // says that voice needs Chrome or Edge, instead of failing after the person speaks.
  contextBridge.executeInMainWorld({ func: () => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition; } });
}

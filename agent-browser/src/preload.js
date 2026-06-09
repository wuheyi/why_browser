const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agentBridge', {
  getConfig: () => ipcRenderer.invoke('agent:get-config'),
  sendLayout: (payload) => ipcRenderer.send('agent:layout', payload),
  sendUiCommand: (type, payload = {}) => ipcRenderer.send('agent:ui-command', { type, payload }),
  onUiState: (handler) => {
    ipcRenderer.on('agent:ui-state', (_event, payload) => handler(payload));
  }
});

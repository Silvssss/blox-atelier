const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isDesktop: true,
  platform: process.platform,
  savePNG: (defaultName, base64Data) =>
    ipcRenderer.invoke('desktop:save-png', { defaultName, base64Data }),
  savePDN: (defaultName, base64Data) =>
    ipcRenderer.invoke('desktop:save-pdn', { defaultName, base64Data }),
  saveBundle: (files) =>
    ipcRenderer.invoke('desktop:save-bundle', { files }),
  saveProject: (defaultName, jsonString) =>
    ipcRenderer.invoke('desktop:save-project', { defaultName, jsonString }),
  openProject: () => ipcRenderer.invoke('desktop:open-project'),
  writeAutosave: (jsonString) =>
    ipcRenderer.invoke('desktop:write-autosave', { jsonString }),
  readAutosave: () => ipcRenderer.invoke('desktop:read-autosave'),
  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('menu-action', listener);
    return () => ipcRenderer.removeListener('menu-action', listener);
  },
  getMcpInfo: () => ipcRenderer.invoke('desktop:get-mcp-info'),
  onMcpCommand: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('mcp-command', listener);
    return () => ipcRenderer.removeListener('mcp-command', listener);
  },
  sendMcpResult: (id, payload) => {
    ipcRenderer.send(`mcp-result:${id}`, payload);
  },
});

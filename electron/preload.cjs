const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isDesktop: true,
  savePNG: (defaultName, base64Data) =>
    ipcRenderer.invoke('desktop:save-png', { defaultName, base64Data }),
  saveProject: (defaultName, jsonString) =>
    ipcRenderer.invoke('desktop:save-project', { defaultName, jsonString }),
  openProject: () => ipcRenderer.invoke('desktop:open-project'),
  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('menu-action', listener);
    return () => ipcRenderer.removeListener('menu-action', listener);
  },
});

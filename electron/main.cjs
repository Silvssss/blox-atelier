const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#111315',
    title: 'BloxAtelier Studio — Creador de Ropa 2D para Roblox',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';
  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';

  if (isDev) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  const menuTemplate = [
    {
      label: 'Archivo',
      submenu: [
        {
          label: 'Nuevo proyecto en blanco',
          accelerator: 'CmdOrCtrl+N',
          click: () => mainWindow.webContents.send('menu-action', 'new-project'),
        },
        {
          label: 'Abrir proyecto (.blox)...',
          accelerator: 'CmdOrCtrl+O',
          click: () => mainWindow.webContents.send('menu-action', 'open-project'),
        },
        {
          label: 'Guardar proyecto (.blox)...',
          accelerator: 'CmdOrCtrl+S',
          click: () => mainWindow.webContents.send('menu-action', 'save-project'),
        },
        { type: 'separator' },
        {
          label: 'Exportar PNG Roblox (585×559)...',
          accelerator: 'CmdOrCtrl+E',
          click: () => mainWindow.webContents.send('menu-action', 'export-png'),
        },
        {
          label: 'Capturar miniatura 3D...',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => mainWindow.webContents.send('menu-action', 'export-3d'),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Salir' },
      ],
    },
    {
      label: 'Edición',
      submenu: [
        {
          label: 'Deshacer',
          accelerator: 'CmdOrCtrl+Z',
          click: () => mainWindow.webContents.send('menu-action', 'undo'),
        },
        {
          label: 'Rehacer',
          accelerator: 'CmdOrCtrl+Y',
          click: () => mainWindow.webContents.send('menu-action', 'redo'),
        },
        { type: 'separator' },
        {
          label: 'Limpiar zona muerta (Dead Space)',
          click: () => mainWindow.webContents.send('menu-action', 'clean-deadspace'),
        },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { role: 'reload', label: 'Recargar' },
        { role: 'toggleDevTools', label: 'Herramientas de desarrollador' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Pantalla completa' },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(menuTemplate);
  Menu.setApplicationMenu(menu);
}

ipcMain.handle('desktop:save-png', async (_event, { defaultName, base64Data }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Exportar textura Roblox PNG (585×559)',
    defaultPath: defaultName || 'roblox-ropa-585x559.png',
    filters: [{ name: 'Imagen PNG', extensions: ['png'] }],
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  const buffer = Buffer.from(base64Data.replace(/^data:image\/png;base64,/, ''), 'base64');
  fs.writeFileSync(filePath, buffer);
  return { ok: true, filePath };
});

ipcMain.handle('desktop:save-project', async (_event, { defaultName, jsonString }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Guardar proyecto BloxAtelier',
    defaultPath: defaultName || 'mi-outfit.blox',
    filters: [{ name: 'Proyecto BloxAtelier', extensions: ['blox', 'json'] }],
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  fs.writeFileSync(filePath, jsonString, 'utf-8');
  return { ok: true, filePath };
});

ipcMain.handle('desktop:open-project', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Abrir proyecto BloxAtelier',
    properties: ['openFile'],
    filters: [{ name: 'Proyecto BloxAtelier', extensions: ['blox', 'json'] }],
  });
  if (canceled || !filePaths.length) return { ok: false, canceled: true };
  const content = fs.readFileSync(filePaths[0], 'utf-8');
  return { ok: true, filePath: filePaths[0], content };
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

function getIconPath() {
  const ico = path.join(__dirname, '../build/icon.ico');
  const png = path.join(__dirname, '../build/icon.png');
  if (process.platform === 'win32' && fs.existsSync(ico)) return ico;
  if (fs.existsSync(png)) return png;
  return undefined;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#0f1114',
    title: 'BloxAtelier Studio — Creador de Ropa 2D para Roblox',
    icon: getIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';
  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  const sendAction = (action) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('menu-action', action);
    }
  };

  const menuTemplate = [
    {
      label: 'Archivo',
      submenu: [
        {
          label: 'Nuevo proyecto en blanco',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendAction('new-project'),
        },
        {
          label: 'Abrir proyecto (.blox)...',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendAction('open-project'),
        },
        {
          label: 'Guardar proyecto (.blox)...',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendAction('save-project'),
        },
        { type: 'separator' },
        {
          label: 'Importar plantilla PNG (585×559)...',
          accelerator: 'CmdOrCtrl+I',
          click: () => sendAction('import-template'),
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
          click: () => sendAction('undo'),
        },
        {
          label: 'Rehacer',
          accelerator: 'CmdOrCtrl+Y',
          click: () => sendAction('redo'),
        },
        { type: 'separator' },
        {
          label: 'Limpiar zona muerta (Dead Space)',
          click: () => sendAction('clean-deadspace'),
        },
      ],
    },
    {
      label: 'Exportar',
      submenu: [
        {
          label: 'Exportar prenda actual PNG (585×559)...',
          accelerator: 'CmdOrCtrl+E',
          click: () => sendAction('export-png'),
        },
        {
          label: 'Exportar Pack Completo (Camisa + Pantalón + Promo)...',
          accelerator: 'CmdOrCtrl+Shift+B',
          click: () => sendAction('export-bundle'),
        },
        {
          label: 'Exportar preview con marca de agua anti-robo...',
          click: () => sendAction('export-watermark'),
        },
        { type: 'separator' },
        {
          label: 'Capturar miniatura 3D...',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => sendAction('export-3d'),
        },
        {
          label: 'Exportar Tarjeta Promo (1000×1000)...',
          click: () => sendAction('export-promo'),
        },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { role: 'reload', label: 'Recargar' },
        { role: 'resetZoom', label: 'Zoom 100%' },
        { role: 'zoomIn', label: 'Acercar interfaz' },
        { role: 'zoomOut', label: 'Alejar interfaz' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Pantalla completa' },
        { role: 'toggleDevTools', label: 'Herramientas de desarrollador' },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(menuTemplate);
  Menu.setApplicationMenu(menu);
}

ipcMain.handle('desktop:save-png', async (_event, { defaultName, base64Data }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Exportar imagen PNG',
    defaultPath: defaultName || 'roblox-ropa-585x559.png',
    filters: [{ name: 'Imagen PNG', extensions: ['png'] }],
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  const buffer = Buffer.from(base64Data.replace(/^data:image\/png;base64,/, ''), 'base64');
  fs.writeFileSync(filePath, buffer);
  return { ok: true, filePath };
});

ipcMain.handle('desktop:save-bundle', async (_event, { files }) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Elegir carpeta para guardar el Pack Completo del Outfit',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (canceled || !filePaths.length) return { ok: false, canceled: true };
  const folderPath = filePaths[0];
  let count = 0;
  for (const item of files) {
    const dest = path.join(folderPath, item.name);
    const buf = Buffer.from(item.base64Data.replace(/^data:image\/png;base64,/, ''), 'base64');
    fs.writeFileSync(dest, buf);
    count++;
  }
  return { ok: true, folderPath, count };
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

ipcMain.handle('desktop:write-autosave', async (_event, { jsonString }) => {
  try {
    const autosavePath = path.join(app.getPath('userData'), 'autosave.blox');
    fs.writeFileSync(autosavePath, jsonString, 'utf-8');
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('desktop:read-autosave', async () => {
  try {
    const autosavePath = path.join(app.getPath('userData'), 'autosave.blox');
    if (!fs.existsSync(autosavePath)) return { ok: false };
    const content = fs.readFileSync(autosavePath, 'utf-8');
    return { ok: true, content };
  } catch {
    return { ok: false };
  }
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

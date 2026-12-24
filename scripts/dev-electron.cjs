const { spawn, spawnSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const URL = 'http://127.0.0.1:5173';
const projectRoot = path.join(__dirname, '..');

function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
        } else {
          retry();
        }
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`Timeout esperando a Vite en ${url}`));
      } else {
        setTimeout(check, 350);
      }
    };

    check();
  });
}

function resolveElectronExe() {
  const electronPkgDir = path.join(projectRoot, 'node_modules', 'electron');
  const pathTxt = path.join(electronPkgDir, 'path.txt');

  // Node 26 / newer npm sometimes skips postinstall scripts; auto-run electron/install.js if missing
  if (!fs.existsSync(pathTxt)) {
    const installScript = path.join(electronPkgDir, 'install.js');
    if (fs.existsSync(installScript)) {
      console.log('[BloxAtelier] Descargando binario de Electron (solo la primera vez)...');
      spawnSync(process.execPath, [installScript], {
        stdio: 'inherit',
        cwd: electronPkgDir,
      });
    }
  }

  try {
    // Clear cache in case electron was required before install.js finished
    delete require.cache[require.resolve('electron', { paths: [projectRoot] })];
    return require('electron');
  } catch {
    return null;
  }
}

function launchWindowsAppWindowFallback(url) {
  const candidates = [
    path.join(process.env['PROGRAMFILES(X86)'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.PROGRAMFILES || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.PROGRAMFILES || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['PROGRAMFILES(X86)'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ].filter((p) => p && fs.existsSync(p));

  if (candidates.length > 0) {
    console.log('[BloxAtelier] Abriendo en ventana de escritorio dedicada (--app)...');
    const proc = spawn(candidates[0], [`--app=${url}`, '--window-size=1420,900'], {
      stdio: 'ignore',
      detached: false,
    });
    return proc;
  }

  // Last resort: default OS browser
  console.log('[BloxAtelier] Abriendo en el navegador predeterminado:', url);
  return spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' });
}

const viteEntry = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const electronExe = resolveElectronExe();

console.log('[BloxAtelier] Iniciando servidor Vite en', URL, '...');
const viteProc = spawn(
  process.execPath,
  [viteEntry, '--host', '127.0.0.1', '--port', '5173'],
  {
    stdio: 'inherit',
    cwd: projectRoot,
  }
);

viteProc.on('error', (err) => {
  console.error('[BloxAtelier] Error al iniciar Vite:', err.message);
  process.exit(1);
});

waitForServer(URL)
  .then(() => {
    if (electronExe) {
      console.log('[BloxAtelier] Vite listo. Abriendo ventana de escritorio Electron...');
      const electronProc = spawn(electronExe, ['.'], {
        stdio: 'inherit',
        cwd: projectRoot,
        env: {
          ...process.env,
          VITE_DEV_SERVER_URL: URL,
        },
      });

      electronProc.on('close', (code) => {
        viteProc.kill();
        process.exit(code ?? 0);
      });

      electronProc.on('error', (err) => {
        console.error('[BloxAtelier] Error al abrir Electron:', err.message);
        if (process.platform === 'win32') {
          launchWindowsAppWindowFallback(URL);
        } else {
          viteProc.kill();
          process.exit(1);
        }
      });
    } else if (process.platform === 'win32') {
      console.log('[BloxAtelier] No se pudo cargar el binario de Electron; usando ventana de app de Windows.');
      const appProc = launchWindowsAppWindowFallback(URL);
      appProc.on('close', () => {
        viteProc.kill();
        process.exit(0);
      });
    } else {
      console.error('[BloxAtelier] Electron no esta instalado. Ejecuta: node node_modules/electron/install.js');
      viteProc.kill();
      process.exit(1);
    }
  })
  .catch((err) => {
    console.error('[BloxAtelier]', err.message);
    viteProc.kill();
    process.exit(1);
  });

process.on('SIGINT', () => {
  viteProc.kill();
  process.exit(0);
});

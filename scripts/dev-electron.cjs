const { spawn } = require('child_process');
const http = require('http');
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

const viteEntry = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const electronExe = require('electron');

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
      viteProc.kill();
      process.exit(1);
    });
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

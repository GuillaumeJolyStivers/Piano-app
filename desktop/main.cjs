// App Mac de Piano Rythme : la même app que le site, emballée avec Electron (moteur de Chrome) pour
// garder le clavier MIDI (que Safari ne gère pas) et la carte graphique (WebGPU), avec en plus l'usage
// sans internet une fois les modèles téléchargés.
//
// L'app web construite (dist/, copiée dans app/) est servie par un protocole app:// sécurisé. Pas de page
// isolée (COOP/COEP) : le moteur ONNX en mode multi-fils bloque les réseaux des temps et des accords
// dans leurs processus de calcul (essayé le 4 décembre 2026, gain faible) ; on calcule comme le site.
//
// Mises à jour : voir updater.cjs (vérification à chaque démarrage, bouton « Mettre à jour » dans l'app).
//
// Autotest (construction sur un Mac de GitHub) : --selftest=<fichier audio> [--selftest-out=<rapport.json>]
// convertit le fichier comme le ferait l'utilisatrice et écrit un rapport (temps, mémoire, calcul).
const { app, BrowserWindow, ipcMain, protocol, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { Updater } = require('./updater.cjs');

const BUNDLED = path.join(__dirname, 'app');
/** Dossier de l'app web servie : celle livrée avec l'app, ou celle d'une mise à jour installée */
let ROOT = BUNDLED;
const HOST = 'piano-rythme';
const START = `app://${HOST}/index.html`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mid': 'audio/midi',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } },
]);

const arg = (name) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : null;
};
const selftest = arg('selftest');

function serve(request) {
  const url = new URL(request.url);
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (url.host !== HOST || !file.startsWith(ROOT + path.sep)) return new Response('Interdit', { status: 403 });
  return fs.promises.readFile(file).then(
    (data) =>
      new Response(data, {
        headers: {
          'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
          'Cache-Control': 'no-cache',
        },
      }),
    () => new Response('Introuvable', { status: 404 }),
  );
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 600,
    title: 'Piano Rythme',
    backgroundColor: '#1d1b2e',
    show: !selftest,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
      // le jeu joue des sons dès le premier clic, et le rythme ne doit pas ralentir fenêtre en arrière-plan
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
    },
  });
  // liens vers l'extérieur (Mutopia…) : dans le navigateur habituel
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(`app://${HOST}/`)) {
      e.preventDefault();
      if (/^https?:/.test(url)) void shell.openExternal(url);
    }
  });
  void win.loadURL(START);
  return win;
}

app.whenReady().then(() => {
  protocol.handle('app', serve);
  // clavier MIDI (Web MIDI) : autorisé sans question, c'est le cœur de l'app
  const allowed = new Set(['midi', 'midiSysex', 'clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed.has(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
  const updater = new Updater();
  ROOT = updater.webRoot(BUNDLED);
  const win = createWindow();
  updater.onChange((s) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('update:state', s);
  });
  ipcMain.handle('update:state', () => updater.state);
  ipcMain.handle('update:check', () => updater.check());
  ipcMain.handle('update:install', async () => {
    const ok = await updater.install();
    if (ok) {
      // nouvelle app web : servie dès maintenant, sans rien garder de l'ancienne en cache
      ROOT = updater.webRoot(BUNDLED);
      await session.defaultSession.clearCache();
      await session.defaultSession.clearCodeCaches({});
      for (const w of BrowserWindow.getAllWindows()) void w.loadURL(START);
    }
    return ok;
  });
  // version vérifiée à chaque démarrage (pas pendant l'autotest)
  if (!selftest) void updater.check();
  if (selftest) require('./selftest.cjs').run(win, selftest, arg('selftest-out')).finally(() => app.exit(process.exitCode ?? 0));
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => app.quit());

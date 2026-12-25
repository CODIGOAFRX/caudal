// Ventana de Caudal. El núcleo corre en otro proceso para que leer registros no congele la interfaz.
import { app, BrowserWindow, dialog, ipcMain, Menu, net, Notification, protocol, shell, utilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const UI = path.resolve(AQUI, '../../ui');
const METODOS = new Set(['estado', 'proyecto', 'sesiones', 'csv', 'refrescar', 'guardarProyecto', 'skills', 'crearProyecto', 'abrir', 'entrar']);

const ENLACES = /^(claude:\/\/code\/new\?folder=|codex:\/\/new\?path=)[^\s"&]+$/;

protocol.registerSchemesAsPrivileged([{ scheme: 'caudal', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('dev.pedrogomez.caudal');

let ventana; let nucleo; let saliendo = false; let n = 0;
const pendientes = new Map();

function arrancarNucleo() {
  nucleo = utilityProcess.fork(path.join(AQUI, 'proceso.js'), process.env.CAUDAL_CARPETA ? [process.env.CAUDAL_CARPETA] : [], { serviceName: 'Caudal núcleo' });
  nucleo.on('message', (m) => {
    if (m.cambio) { ventana?.webContents.send('cambio'); vigilar(m.minimos); return; }
    if (m.enlace) {
      const contesta = (fallo) => nucleo.postMessage({ vuelta: m.vuelta, fallo });
      if (ENLACES.test(m.enlace)) shell.openExternal(m.enlace).then(() => contesta(), () => contesta('No se ha podido abrir la aplicación. Prueba en la consola')); else contesta('Enlace no permitido');
      return;
    }
    const p = pendientes.get(m.id);
    if (!p) return;
    pendientes.delete(m.id);
    if (m.error) p.mal(new Error(m.error)); else p.ok(m.valor);
  });
  nucleo.on('exit', () => {
    for (const p of pendientes.values()) p.mal(new Error('El lector se ha reiniciado. Vuelve a intentarlo'));
    pendientes.clear();
    if (!saliendo) setTimeout(arrancarNucleo, 1500);
  });
}
const pedir = (metodo, args) => new Promise((ok, mal) => { const id = ++n; pendientes.set(id, { ok, mal }); nucleo.postMessage({ id, metodo, args }); });

// Un único aviso por ventana de cuota cuando queda poco.
const avisadas = new Set();
function vigilar(minimos) {
  for (const w of minimos ?? []) {
    const clave = `${w.servicio}${w.id}${w.reinicio}`;
    if (avisadas.has(clave)) continue;
    avisadas.add(clave);
    const cuando = w.reinicio ? ` Se renueva el ${new Date(w.reinicio).toLocaleString('es-ES', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.` : '';
    if (Notification.isSupported()) new Notification({ title: `Queda un ${Math.floor(w.restante * 100)} % de ${w.nombre}`, body: `${w.ventana}.${cuando}` }).show();
  }
}

const deCasa = (ev) => ev.senderFrame?.url.startsWith('caudal://app/');
ipcMain.handle('caudal', (ev, metodo, args) => {
  if (!deCasa(ev) || !METODOS.has(metodo)) throw new Error('Orden no permitida');
  return pedir(metodo, args);
});
ipcMain.handle('elegir-carpeta', async (ev) => {
  if (!deCasa(ev)) throw new Error('Orden no permitida');
  const r = await dialog.showOpenDialog(ventana, { title: 'Carpeta donde guardas tus proyectos', properties: ['openDirectory'] });
  if (!r.canceled) await pedir('ponerRaices', [r.filePaths]);
  return !r.canceled;
});

function crearVentana() {
  ventana = new BrowserWindow({
    width: 1280, height: 860, minWidth: 460, minHeight: 520, show: false, backgroundColor: '#0e0f12', title: 'Caudal',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0e0f12', symbolColor: '#abafb9', height: 34 },
    webPreferences: { preload: path.join(AQUI, 'puente.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  ventana.once('ready-to-show', () => ventana.show());
  ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  ventana.webContents.on('will-navigate', (e) => e.preventDefault());
  ventana.loadURL('caudal://app/index.html');
}

app.on('second-instance', () => { if (ventana?.isMinimized()) ventana.restore(); ventana?.focus(); });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { saliendo = true; nucleo?.postMessage({ parar: true }); });
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  protocol.handle('caudal', (req) => {
    const f = path.normalize(path.join(UI, decodeURIComponent(new URL(req.url).pathname)));
    if (!f.startsWith(UI + path.sep) || !fs.existsSync(f)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(f).href);
  });
  arrancarNucleo();
  crearVentana();
});

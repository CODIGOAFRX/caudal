const { contextBridge, ipcRenderer } = require('electron');

const llamar = (m) => (...a) => ipcRenderer.invoke('caudal', m, a);
contextBridge.exposeInMainWorld('caudal', {
  ...Object.fromEntries(['estado', 'proyecto', 'sesiones', 'csv', 'refrescar', 'guardarProyecto', 'skills', 'crearProyecto', 'abrir', 'entrar'].map((m) => [m, llamar(m)])),
  elegirCarpeta: () => ipcRenderer.invoke('elegir-carpeta'),
  alCambiar: (fn) => { ipcRenderer.on('cambio', () => fn()); },
});

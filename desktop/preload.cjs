// Pont entre l'app web et l'app Mac / Windows : version, mises à jour. Rien d'autre n'est exposé.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pianoApp', {
  /** État des mises à jour : { status, version, latest, progress, error } */
  updateState: () => ipcRenderer.invoke('update:state'),
  onUpdate: (fn) => {
    const h = (_e, s) => fn(s);
    ipcRenderer.on('update:state', h);
    return () => ipcRenderer.removeListener('update:state', h);
  },
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  /** Installe la mise à jour (la fenêtre se recharge ensuite), ou ouvre la page de téléchargement */
  installUpdate: () => ipcRenderer.invoke('update:install'),
});

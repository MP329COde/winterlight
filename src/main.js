import './compat.js';
import './tv-mode.css';
import './mobile.css';
const params = new URLSearchParams(location.search);
const start = () => {
  if (params.has('wallpaper') || params.has('screensaver')) import('./wallpaper.js');
  else {
    // Le moteur 3D (three.js, scènes) se télécharge en même temps que l'interface au lieu d'attendre son exécution.
    import('./engine.js').catch(() => {});
    import('./app.js').then(() => import('./tv-mode.js')).then(module => module.initTvMode()).then(() => import('./mobile.js'));
  }
};
// Application de bureau : les créations installées depuis la bibliothèque sont enregistrées avant
// tout (réglages, scènes). Dans le navigateur, aucune bibliothèque : démarrage immédiat.
if (window.__TAURI_INTERNALS__) import('./library-runtime.js').then(module => module.loadInstalledLibrary()).catch(() => {}).finally(start);
else start();

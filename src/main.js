import { loadInstalledLibrary } from './library-runtime.js';

const params = new URLSearchParams(location.search);
// Les créations installées depuis la bibliothèque sont enregistrées avant tout (réglages, scènes).
loadInstalledLibrary().finally(() => {
  if (params.has('wallpaper') || params.has('screensaver')) import('./wallpaper.js');
  else import('./app.js');
});

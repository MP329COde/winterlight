import { Engine } from './engine.js';
import { loadSettings, validateSettings } from './settings.js';
import { invoke } from '@tauri-apps/api/core';

document.documentElement.style.cssText = 'height:100%;margin:0;background:#101d20';
document.body.style.cssText = 'height:100%;margin:0;overflow:hidden';
const canvas = document.createElement('canvas');
canvas.style.cssText = 'width:100%;height:100%;display:block';
document.body.replaceChildren(canvas);
let storage;
try { storage = window.localStorage; } catch { storage = null; }
let engine;
try {
  let settings = loadSettings(storage);
  engine = new Engine(canvas, settings, message => { canvas.dataset.error = message; canvas.dataset.running = 'false'; console.error(message); }, stats => {
    if (stats.fps !== null) canvas.dataset.fps = String(Math.round(stats.fps));
  });
  canvas.dataset.scene = engine.sceneId;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const syncRunning = () => {
    if (!engine) return;
    const running = !reducedMotion.matches && !settings.wallpaperPaused && !canvas.dataset.error;
    if (engine.running !== running) engine.setRunning(running);
    canvas.dataset.running = String(running);
    canvas.dataset.reducedMotion = String(reducedMotion.matches);
  };
  syncRunning();
  reducedMotion.addEventListener('change', syncRunning);
  const applySettings = next => {
    if (!engine) return;
    try {
      settings = validateSettings(next);
      engine.apply(settings); canvas.dataset.scene = engine.sceneId;
      syncRunning();
    }
    catch (error) {
      engine.dispose(); engine = null;
      canvas.dataset.error = String(error);
      console.error('Changement de scène du bureau indisponible', error);
    }
  };
  if (window.__TAURI_INTERNALS__) {
    let generation = 0, revision = 0;
    window.__winterlightApplySettings = (nextGeneration, nextRevision, payload) => {
      if (nextGeneration < generation || (nextGeneration === generation && nextRevision <= revision)) return;
      try {
        const next = JSON.parse(payload);
        generation = nextGeneration; revision = nextRevision;
        applySettings(next);
      } catch (error) {
        canvas.dataset.error = 'Réglages du bureau invalides';
        console.error('Synchronisation du bureau indisponible', error);
      }
    };
    invoke('get_wallpaper_settings').then(snapshot => {
      if (snapshot) window.__winterlightApplySettings(...snapshot);
    }).catch(error => {
      canvas.dataset.error = 'Synchronisation du bureau indisponible';
      console.error('Synchronisation du bureau indisponible', error);
    });
  } else {
    window.addEventListener('storage', event => {
      if (event.key === 'winterlight.settings.v1') applySettings(loadSettings(storage));
    });
  }
} catch (error) { canvas.dataset.error = String(error); console.error('Rendu du bureau indisponible', error); }
window.addEventListener('pagehide', event => { if (!event.persisted) engine?.dispose(); });

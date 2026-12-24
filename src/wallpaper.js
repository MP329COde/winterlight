import { Engine, prefetchStartupTextures } from './engine.js';
import { SCENES } from './scene-registry.js';
import { createAmbientView } from './ambient-view.js';
import { loadSettings, validateSettings } from './settings.js';
import { applyDayCycle } from './day-cycle.js';
import { fadeApply, sceneChanged } from './scene-fade.js';
import { createMoments } from './moments.js';
import { skyArea } from './scene-view.js';
import { pauseReasons, wallpaperSettings, createMemoryGovernor, memoryBudget } from './host-rules.js';
import { rotationPool } from './rotation.js';
import { referenceScenes } from './reference-scenes.js';
import { spanViewOffset } from './span-layout.js';
import { applyScreenProfile, extractScreens, loadScreens, SCREENS_KEY } from './screen-profiles.js';
import { invoke } from '@tauri-apps/api/core';

// Fenêtre de rendu sans interface : fond animé (sous les icônes) ou écran de
// veille (plein écran, fermé par toute saisie).
const params = new URLSearchParams(location.search);
const screensaver = params.has('screensaver');
// Écran de cette fenêtre (identifiant donné par la fenêtre native) : peut avoir sa propre scène.
const screen = params.get('screen');
const native = !!window.__TAURI_INTERNALS__;

document.documentElement.style.cssText = 'height:100%;margin:0;background:#07090c';
document.body.style.cssText = `height:100%;margin:0;overflow:hidden;${screensaver ? 'cursor:none' : ''}`;
const canvas = document.createElement('canvas');
canvas.style.cssText = 'width:100%;height:100%;display:block';
document.body.replaceChildren(canvas);

let storage;
try { storage = window.localStorage; } catch { storage = null; }
let settings = loadSettings(storage);
// Profil de cet écran (src/screen-profiles.js) : lu dans le stockage partagé au démarrage, puis tenu à jour par la
// synchronisation native (champ joint aux réglages) ou, dans un navigateur, par l'événement « storage ».
let screenProfiles = screen ? loadScreens(storage) : {};
let engine = null;
let host = null;
let suspended = false;
let pause = { reasons: [], since: 0 };
let memoryStep = 0;
const memoryGovernor = createMemoryGovernor();
let memoryCheckedAt = 0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function fail(message, error) {
  canvas.dataset.error = message;
  canvas.dataset.running = 'false';
  console.error(message, error ?? '');
}

// Économiseur : la scène est tirée une fois par déclenchement (chaque veille ouvre une fenêtre neuve),
// puis reste fixe jusqu'à la fin de la veille.
let saverPick;
function screensaverSettings(next) {
  if (!screensaver || next.screensaverScene === 'current') return next;
  if (saverPick === undefined) {
    const pool = rotationPool(next.screensaverScene === 'favorites' ? next.favorites : SCENES);
    saverPick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  }
  if (!saverPick) return next;
  const photo = saverPick.scene === 'photo' && Number.isInteger(saverPick.photoIndex);
  return { ...next, scene: saverPick.scene,
    ...(photo ? { photoIndex: saverPick.photoIndex, skyMood: referenceScenes[saverPick.photoIndex].mood } : {}) };
}

// Fond par écran (répartition « Une scène par écran ») : la scène choisie pour cet écran remplace celle
// de l'aperçu. Sinon, scène commune à tous les écrans (« Dupliquer » ou « Étendre »).
function screenSettings(next) {
  const scene = !screensaver && screen && next.wallpaperLayout === 'perScreen' ? next.wallpaperScenes?.[screen] : undefined;
  if (!scene) return next;
  return { ...next, scene, ...(scene === 'photo' ? { skyMood: referenceScenes[next.photoIndex]?.mood ?? next.skyMood } : {}) };
}

// Mode « étendre » : la fenêtre ne rend que sa tranche du panorama commun (géométrie dans l'URL).
function spanFor(next) {
  return !screensaver && next.wallpaperLayout === 'span' ? spanViewOffset(params) : null;
}

// Profil de l'écran (ambiance, cadence, résolution, particules, qualité, rotation) appliqué avant wallpaperSettings :
// les économies automatiques (batterie, mémoire) continuent de borner le résultat.
function profiled(next) {
  if (screensaver || !screen) return next;
  const profile = screenProfiles[screen], result = applyScreenProfile(next, profile);
  if (result !== next && result.scene === 'photo' && profile.rotation === 'off' && profile.pinnedPhoto !== null) {
    return { ...result, skyMood: referenceScenes[result.photoIndex]?.mood ?? result.skyMood };
  }
  return result;
}

function effective() {
  return wallpaperSettings(screenSettings(profiled(screensaverSettings(settings))), host, memoryStep);
}

// Réglages déjà appliqués au moteur : l'hôte envoie son état toutes les 3 s, et chaque apply() recalcule les
// ombres, la neige et les cibles de rendu. Sans changement des réglages effectifs, rien n'est refait
// (c'était un à-coup toutes les 3 s sur le fond animé).
let appliedKey = '', applied = null;
const shown = () => applyDayCycle(effective());
function applyEffective() {
  const next = shown(), key = JSON.stringify(next);
  if (key === appliedKey) return;
  appliedKey = key;
  // Une fenêtre de fond se croit masquée alors qu'elle s'affiche : document.hidden ne compte pas ici.
  if (next.sceneFade && sceneChanged(applied, next)) fadeApply(engine, canvas, () => engine.apply(next), { visible: () => true });
  else engine.apply(next);
  applied = next;
}

function syncRunning() {
  if (!engine) return;
  pause = pauseReasons(host, settings, pause);
  const running = !reducedMotion.matches && !suspended && !canvas.dataset.error &&
    (screensaver || !settings.wallpaperPaused) && !(screen && !screensaver && screenProfiles[screen]?.paused) && pause.reasons.length === 0;
  if (engine.running !== running) engine.setRunning(running);
  canvas.dataset.running = String(running);
  canvas.dataset.reducedMotion = String(reducedMotion.matches);
  canvas.dataset.pauseReasons = pause.reasons.join(',');
}

// Image fixe de la scène posée comme fond du système : c'est elle que montrent l'écran
// verrouillé, le démarrage et la veille, où la fenêtre animée n'existe pas. Reprise quand
// l'ambiance change (clé des réglages visibles), une fois la scène chargée et stabilisée.
const STILL_KEYS = ['scene', 'wallpaperLayout', 'look', 'snow', 'snowAmount', 'lights', 'lightColor', 'lightCustomColors', 'treeModel', 'fog', 'aurora', 'stars', 'clouds', 'timeOfDay', 'mood', 'photographic'];
let stillKey = null, stillTimer = 0;
function scheduleStill() {
  if (!native || screensaver || !engine || !settings.stillWallpaper) return;
  const shown = profiled(settings);
  const key = JSON.stringify([...STILL_KEYS.map(name => shown[name]), screenSettings(shown).scene]);
  if (key === stillKey) return;
  clearTimeout(stillTimer);
  stillTimer = setTimeout(async () => {
    try {
      const image = await engine?.captureStill();
      // Scène pas encore prête (image noire refusée) : nouvel essai un peu plus tard.
      if (!image) { stillKey = null; setTimeout(scheduleStill, 15000); return; }
      await invoke('set_still_wallpaper', { image, key });
      stillKey = key;
    } catch (error) { console.warn('Image fixe du bureau indisponible', error); }
  }, 9000);
}

// Moments rares : seulement quand le fond est animé.
const moments = createMoments(document.body, { getSettings: effective, visible: () => !!engine?.running, area: () => skyArea(engine) });
setInterval(() => { if (engine && settings.dayCycle) applyEffective(); }, 60_000);

function applySettings(next) {
  if (!engine) return;
  try {
    const before = settings.stillWallpaper;
    screenProfiles = extractScreens(next) ?? screenProfiles;
    settings = validateSettings(next);
    ambient?.set({ drift: settings.screensaverDrift, clock: settings.screensaverClock });
    applyEffective();
    moments.refresh();
    engine.setViewSpan(spanFor(settings));
    canvas.dataset.scene = engine.sceneId;
    syncRunning();
    if (before && !settings.stillWallpaper && native && !screensaver) { stillKey = null; invoke('restore_still_wallpaper').catch(() => {}); }
    scheduleStill();
  } catch (error) {
    engine.dispose(); engine = null;
    fail('Changement de scène du bureau indisponible', error);
  }
}

// Économiseur d'écran : léger travelling et horloge discrète (réglables dans l'application).
const ambient = screensaver ? createAmbientView(document.body, canvas, { drift: settings.screensaverDrift, clock: settings.screensaverClock,
  locale: settings.language === 'auto' ? undefined : settings.language }) : null;
// Textures de la scène générées dans les workers avant la construction (qui les générait sur le fil principal),
// sans attendre plus de 3 s : un échec ou un worker lent ne retarde jamais le fond.
await Promise.race([prefetchStartupTextures(shown()), new Promise(done => setTimeout(done, 3000))]);
try {
  applied = shown();
  appliedKey = JSON.stringify(applied);
  engine = new Engine(canvas, applied, message => fail(message), stats => {
    if (stats.fps !== null) canvas.dataset.fps = String(Math.round(stats.fps));
  });
  engine.setViewSpan(spanFor(settings));
  canvas.dataset.scene = engine.sceneId;
  syncRunning();
  scheduleStill();
  moments.refresh();
  reducedMotion.addEventListener('change', syncRunning);
} catch (error) {
  fail(String(error), error);
}

canvas.addEventListener('webglcontextrestored', () => {
  if (canvas.dataset.error !== 'Le contexte graphique a été perdu.') return;
  delete canvas.dataset.error;
  syncRunning();
  scheduleStill();
});

// Mesures natives : pauses automatiques et palier de mémoire.
window.__winterlightHostState = state => {
  host = state;
  const now = Date.now();
  if (now - memoryCheckedAt > 15000) {
    memoryCheckedAt = now;
    const step = memoryGovernor.observe(state?.memoryMb, memoryBudget(settings.memoryLimit), now);
    if (step !== memoryStep) { memoryStep = step; canvas.dataset.memoryStep = String(step); }
  }
  if (engine) {
    try { applyEffective(); } catch (error) { fail('Réduction du rendu impossible', error); }
  }
  syncRunning();
};
window.__winterlightSuspend = value => { suspended = !!value; syncRunning(); };

// Garde-fou macOS : si le bas de l'image montre des blocs de mémoire graphique non initialisée
// (bande verte pixelisée vue sur certains démarrages et après un changement de taille), les cibles de
// rendu sont d'abord recréées sur place ; si la bande persiste, la fenêtre se recharge (deux fois par
// session au plus). Contrôle à 6 s, 25 s, puis toutes les 45 s, et après chaque changement de taille.
if (native && params.get('platform') === 'macos') {
  let checking = false, lastSize = '';
  const bad = () => (engine?.corruptedFraction?.() ?? 0) >= .04;
  const wait = ms => new Promise(done => setTimeout(done, ms));
  // Pas de test document.hidden : un fond d'écran sous les icônes se croit masqué mais s'affiche.
  const check = async () => {
    if (checking || !engine || suspended) return;
    checking = true;
    try {
      if (!bad()) return;
      for (let step = 0; step < 3; step++) {
        await engine.repairTargets?.(step).catch(error => console.warn('Réparation impossible', error));
        await wait(step === 1 ? 4000 : 2500);
        if (!bad()) { canvas.dataset.repaired = String(step); console.warn(`Image du bureau corrompue : réparée (palier ${step}).`); return; }
      }
      const reloads = Number(sessionStorage.getItem('winterlight.repaired') || 0);
      if (reloads >= 2) return;
      sessionStorage.setItem('winterlight.repaired', String(reloads + 1));
      console.warn('Image du bureau corrompue : rechargement.');
      location.reload();
    } catch { /* contrôle facultatif */ } finally { checking = false; }
  };
  for (const delay of [6000, 25000]) setTimeout(check, delay);
  setInterval(check, 45000);
  new ResizeObserver(() => {
    const size = `${canvas.clientWidth}x${canvas.clientHeight}`;
    if (size === lastSize) return;
    lastSize = size;
    setTimeout(check, 1500);
  }).observe(canvas);
}

if (native) {
  let generation = 0, revision = 0;
  window.__winterlightApplySettings = (nextGeneration, nextRevision, payload) => {
    if (nextGeneration < generation || (nextGeneration === generation && nextRevision <= revision)) return;
    try {
      const next = JSON.parse(payload);
      // Scène installée depuis la bibliothèque après le démarrage de cette fenêtre : on recharge
      // une fois pour l'enregistrer (src/main.js › loadInstalledLibrary).
      if (typeof next.scene === 'string' && !SCENES.includes(next.scene) && !sessionStorage.getItem(`reload:${next.scene}`)) {
        sessionStorage.setItem(`reload:${next.scene}`, '1'); location.reload(); return;
      }
      generation = nextGeneration; revision = nextRevision;
      applySettings(next);
    } catch (error) {
      fail('Réglages du bureau invalides', error);
    }
  };
  if (!screensaver) {
    invoke('get_wallpaper_settings').then(snapshot => {
      if (snapshot) window.__winterlightApplySettings(...snapshot);
    }).catch(error => fail('Synchronisation du bureau indisponible', error));
  }
  invoke('get_host_state').then(state => window.__winterlightHostState(state)).catch(() => {});
} else {
  window.addEventListener('storage', event => {
    if (event.key === 'winterlight.settings.v1') applySettings(loadSettings(storage));
    else if (event.key === SCREENS_KEY || event.key === null) { screenProfiles = screen ? loadScreens(storage) : {}; if (engine) applySettings(settings); }
  });
}

if (screensaver) {
  // Toute saisie ferme l'écran de veille ; un léger seuil ignore les
  // micro-mouvements de souris et l'événement initial de positionnement.
  const started = performance.now();
  let origin = null;
  let stopping = false;
  const stop = () => {
    if (stopping || performance.now() - started < 1200) return;
    stopping = true;
    if (native) invoke('stop_screensaver').catch(() => window.close());
    else window.close();
  };
  window.addEventListener('pointermove', event => {
    origin ??= { x: event.screenX, y: event.screenY };
    if (Math.hypot(event.screenX - origin.x, event.screenY - origin.y) > 12) stop();
  });
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(type, stop, { passive: true });
}

window.addEventListener('pagehide', event => { if (!event.persisted) engine?.dispose(); });


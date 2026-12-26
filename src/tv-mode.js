import { icon } from './icons.js';
import { t, translateTree } from './i18n.js';

// Mode télé : affichage de l'aperçu sur un téléviseur (navigateur de la télé, Chromecast,
// AirPlay, HDMI). Logique pure (détection, minuterie, rotation) exportée séparément pour les tests.
// Le DOM n'est touché qu'à l'appel de initTvMode(), jamais à l'import.

/** Vrai si l'URL demande le mode télé : `#tv` ou `?tv=1` (`?tv=0` le désactive). */
export function isTvUrl(search = '', hash = '') {
  const params = new URLSearchParams(search);
  if (params.has('tv')) return params.get('tv') !== '0';
  return hash.replace(/^#/, '').split('&').includes('tv');
}

/**
 * Minuterie d'inactivité : `wake()` affiche l'interface et relance le compte à rebours ;
 * `onIdle` est appelé après `delay` ms sans réveil. Les délais sont injectables pour les tests.
 */
export function createIdleTimer(delay, onIdle, timers = globalThis) {
  let handle = null;
  let idle = false;
  const clear = () => { if (handle !== null) { timers.clearTimeout(handle); handle = null; } };
  return {
    get idle() { return idle; },
    wake() {
      const wasIdle = idle;
      idle = false;
      clear();
      handle = timers.setTimeout(() => { handle = null; idle = true; onIdle(); }, delay);
      return wasIdle;
    },
    dispose() { clear(); idle = false; }
  };
}

/** Scène suivante (`step` = 1) ou précédente (`step` = -1) dans la liste, avec retour en boucle. */
export function nextScene(list, current, step = 1) {
  if (!list.length) return current;
  const index = list.indexOf(current);
  if (index === -1) return list[step > 0 ? 0 : list.length - 1];
  return list[(index + step + list.length) % list.length];
}

/** Vrai si l'URL demande « voir le fond » (`#fond`) : la scène seule, sans les réglages du profil télé. */
export function isViewUrl(hash = '') {
  return hash.replace(/^#/, '').split('&').includes('fond');
}

export const AUTO_ROTATE_MS = 60000;
export const IDLE_MS = 4000;

// ——— Interface (DOM) ———

const isTvBrowser = () => /SmartTV|SMART-TV|HbbTV|Tizen|Web0S|webOS|BRAVIA|AFT[A-Z]|Android TV|GoogleTV|CrKey/.test(navigator.userAgent);
const PAUSED_LABEL = 'Reprendre l’aperçu';
const KEY_SCENE = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Construit le mode télé sur l'aperçu existant (#preview) ; ne fait rien hors de l'application. */
export function initTvMode() {
  const preview = document.getElementById('preview');
  const quickScene = document.getElementById('quick-scene');
  const pauseButton = document.getElementById('pause');
  const audioMaster = document.getElementById('audioMaster');
  const quickProfile = document.getElementById('quick-profile');
  const heroActions = pauseButton?.parentElement;
  if (!preview || !quickScene || !pauseButton || !heroActions) return;

  const tvUrl = `${location.origin}${location.pathname}${location.search.replace(/[?&]?tv=[^&]*/g, '')}#tv`;
  const canCast = typeof globalThis.PresentationRequest === 'function';
  const bar = document.createElement('div');
  bar.className = 'tv-bar';
  bar.innerHTML = `
    <button type="button" class="tv-btn" data-tv="prev" aria-label="Scène précédente">${icon('previous')} <span>Précédente</span></button>
    <button type="button" class="tv-btn" data-tv="pause" aria-label="Pause ou reprise">${icon('playpause')} <span>Pause</span></button>
    <button type="button" class="tv-btn" data-tv="next" aria-label="Scène suivante">${icon('next')} <span>Suivante</span></button>
    <button type="button" class="tv-btn" data-tv="mute" aria-pressed="false" aria-label="Couper ou rétablir le son">${icon('audio')} <span>Son</span></button>
    <label class="tv-field"><span>Défilement</span><select data-tv="auto"><option value="off">Désactivé</option><option value="60">Toutes les 60 s</option></select></label>
    <button type="button" class="tv-btn" data-tv="loops" aria-label="Scènes à télécharger" hidden>${icon('download')} <span>Télécharger</span></button>
    ${canCast ? '<button type="button" class="tv-btn" data-tv="cast">Diffuser sur la télé</button>' : ''}
    <button type="button" class="tv-btn" data-tv="full" aria-label="Plein écran" hidden>${icon('fullscreen')} <span>Plein écran</span></button>
    <button type="button" class="tv-btn" data-tv="help" aria-expanded="false" aria-controls="tv-help">Aide</button>
    <button type="button" class="tv-btn" data-tv="quit" aria-label="Quitter le mode télé">Quitter</button>
    <p id="tv-help" class="tv-help" hidden>Sur la télé : AirPlay (Mac, iPhone, iPad : Recopie d’écran), Chromecast (Chrome : menu ⋮ › Caster l’onglet) ou câble HDMI depuis l’ordinateur. Puis ouvrez ce lien avec #tv.</p>
    <p class="tv-status" role="status" aria-live="polite"></p>`;
  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'tv-start';
  start.hidden = true;
  start.textContent = 'Toucher pour démarrer le mode télé';
  preview.append(bar, start);
  translateTree(bar);
  translateTree(start);

  const entry = document.createElement('button');
  entry.type = 'button';
  entry.id = 'tv-mode-button';
  entry.className = 'button light';
  entry.setAttribute('aria-controls', 'preview');
  entry.setAttribute('aria-pressed', 'false');
  entry.textContent = 'Voir le fond';
  pauseButton.after(entry);
  translateTree(entry);

  // Démo web : scènes précalculées à télécharger à l'avance (src/loop-downloads.js).
  const loopsButton = document.createElement('button');
  loopsButton.type = 'button'; loopsButton.id = 'loops-button'; loopsButton.className = 'button light'; loopsButton.hidden = true;
  loopsButton.textContent = 'Scènes à télécharger';
  entry.after(loopsButton);
  translateTree(loopsButton);
  let loops = null;
  import('./loop-downloads.js').then(async module => {
    loops = await module.createLoopDownloads(loop => {
      const mode = document.getElementById('renderMode');
      if (mode && mode.value !== 'photographic') { mode.value = 'photographic'; mode.dispatchEvent(new Event('change', { bubbles: true })); }
      selectSceneValue(module.sceneValue(loop));
      if (paused()) pauseButton.click();
      if (on) wake(); else enter();
    });
    if (loops) loopsButton.hidden = q('loops').hidden = false;
  }).catch(error => console.warn('Scènes à télécharger indisponibles', error));
  loopsButton.addEventListener('click', () => loops?.open());

  const q = sel => bar.querySelector(`[data-tv="${sel}"]`);
  const status = bar.querySelector('.tv-status');
  const say = text => { status.textContent = text; };
  const timer = createIdleTimer(IDLE_MS, () => { preview.classList.add('tv-idle'); });
  let on = false, wasFullscreen = false, wakeLock = null, rotation = 0, saved = null, mutedFrom = null;

  const wake = () => { preview.classList.remove('tv-idle'); timer.wake(); };
  const paused = () => pauseButton.textContent.trim() === t(PAUSED_LABEL);
  const sceneValues = () => [...quickScene.options].map(option => option.value);
  const selectSceneValue = value => {
    if (quickScene.value === value) return;
    quickScene.value = value;
    quickScene.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const step = dir => { selectSceneValue(nextScene(sceneValues(), quickScene.value, dir)); say(t('Scène changée.')); wake(); };
  const togglePause = () => { pauseButton.click(); say(paused() ? t('Pause.') : t('Lecture reprise.')); wake(); };
  const toggleMute = () => {
    if (!audioMaster) return;
    if (mutedFrom === null) { mutedFrom = audioMaster.value; audioMaster.value = '0'; }
    else { audioMaster.value = mutedFrom; mutedFrom = null; }
    audioMaster.dispatchEvent(new Event('input', { bubbles: true }));
    q('mute').setAttribute('aria-pressed', String(mutedFrom !== null));
    say(mutedFrom !== null ? t('Son coupé.') : t('Son rétabli.'));
    wake();
  };
  const setRotation = seconds => {
    clearInterval(rotation);
    rotation = seconds ? setInterval(() => selectSceneValue(nextScene(sceneValues(), quickScene.value, 1)), seconds * 1000) : 0;
    say(seconds ? t('Défilement automatique toutes les 60 secondes.') : t('Défilement désactivé.'));
    wake();
  };

  async function requestFull() {
    try { if (!document.fullscreenElement && preview.requestFullscreen) await preview.requestFullscreen(); wasFullscreen = true; }
    catch { say(t('Le plein écran est indisponible ; l’image occupe tout l’écran.')); }
  }
  async function acquireWake() {
    try { wakeLock = await navigator.wakeLock?.request('screen') ?? null; } catch { wakeLock = null; }
  }

  // `tv` : réglages propres au téléviseur ; sinon la qualité choisie est conservée.
  // `gesture` faux : ouverture par l'adresse, le plein écran attend un geste.
  function enter({ gesture = true, tv = isTvBrowser() } = {}) {
    if (on) return;
    on = true;
    saved = { profile: quickProfile?.value, scene: quickScene.value };
    // Profil « télé » : le navigateur d'un téléviseur n'a pas le GPU d'un ordinateur (30 i/s, définition réduite).
    if (tv && quickProfile && quickProfile.querySelector('option[value="tv"]') && quickProfile.value !== 'tv') {
      quickProfile.value = 'tv';
      quickProfile.dispatchEvent(new Event('change', { bubbles: true }));
    }
    preview.classList.add('tv-mode');
    document.documentElement.classList.add('tv-mode-on');
    entry.setAttribute('aria-pressed', 'true');
    start.hidden = gesture || !tv;
    q('full').hidden = !preview.requestFullscreen;
    wake();
    if (gesture) void requestFull();
    else if (tv) { say(t('Touchez l’écran pour démarrer.')); start.focus(); }
    void acquireWake();
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointermove', wake);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibility);
  }

  function exit() {
    if (!on) return;
    on = false;
    clearInterval(rotation); rotation = 0;
    timer.dispose();
    preview.classList.remove('tv-mode', 'tv-idle');
    document.documentElement.classList.remove('tv-mode-on');
    entry.setAttribute('aria-pressed', 'false');
    start.hidden = true; bar.querySelector('#tv-help').hidden = true;
    if (mutedFrom !== null && audioMaster) { audioMaster.value = mutedFrom; mutedFrom = null; audioMaster.dispatchEvent(new Event('input', { bubbles: true })); }
    if (saved?.profile && quickProfile && quickProfile.value !== saved.profile) {
      quickProfile.value = saved.profile;
      quickProfile.dispatchEvent(new Event('change', { bubbles: true }));
    }
    wakeLock?.release?.().catch?.(() => {}); wakeLock = null;
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('pointermove', wake);
    document.removeEventListener('pointerdown', onPointer);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    document.removeEventListener('visibilitychange', onVisibility);
    if (document.fullscreenElement === preview) void document.exitFullscreen?.().catch?.(() => {});
    wasFullscreen = false;
    // Ouvert par l'adresse : on la nettoie pour qu'un rechargement revienne à l'interface.
    if (isViewUrl(location.hash) || /(^#|&)tv(&|$)/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  }

  function onFullscreenChange() {
    if (on && wasFullscreen && document.fullscreenElement !== preview) exit();
  }
  function onVisibility() { if (on && document.visibilityState === 'visible') void acquireWake(); }
  function onPointer(event) {
    if (!on) return;
    wake();
  }
  function onKey(event) {
    if (!on || loops?.isOpen) return;
    wake();
    if (event.key === 'Tab') return;
    if (!start.hidden && event.key === 'Enter') { event.preventDefault(); start.click(); return; }
    if ((event.key === 'Enter' || event.key === ' ') && bar.contains(document.activeElement)) return; // le bouton visé agit lui-même
    if (event.key in KEY_SCENE) { event.preventDefault(); step(KEY_SCENE[event.key]); }
    else if (event.key === 'Enter' || event.key === ' ' || event.key === 'MediaPlayPause') { event.preventDefault(); togglePause(); }
    else if (event.key === 'MediaTrackNext') step(1);
    else if (event.key === 'MediaTrackPrevious') step(-1);
    else if (event.key === 'Escape') exit();
    else if (event.key.toLowerCase() === 'm') toggleMute();
  }

  entry.addEventListener('click', () => (on ? exit() : enter()));
  bar.addEventListener('click', event => {
    const control = event.target.closest('[data-tv]')?.dataset.tv;
    if (control === 'prev') step(-1);
    else if (control === 'next') step(1);
    else if (control === 'pause') togglePause();
    else if (control === 'mute') toggleMute();
    else if (control === 'loops') loops?.open();
    else if (control === 'full') { void requestFull(); wake(); }
    else if (control === 'quit') exit();
    else if (control === 'help') { const help = bar.querySelector('#tv-help'); help.hidden = !help.hidden; q('help').setAttribute('aria-expanded', String(!help.hidden)); }
    else if (control === 'cast') {
      try { new PresentationRequest([tvUrl]).start().catch(() => say(t('Diffusion annulée ou indisponible.'))); }
      catch { say(t('Diffusion indisponible ; utilisez AirPlay, Chromecast ou HDMI.')); }
    }
  });
  bar.querySelector('[data-tv="auto"]').addEventListener('change', event => setRotation(event.target.value === 'off' ? 0 : Number(event.target.value)));
  start.addEventListener('click', event => { event.stopPropagation(); start.hidden = true; void requestFull(); void acquireWake(); say(''); wake(); });

  const openFromUrl = () => {
    if (isTvUrl(location.search, location.hash)) enter({ gesture: false, tv: true });
    else if (isViewUrl(location.hash)) enter({ gesture: false, tv: false });
  };
  window.addEventListener('hashchange', openFromUrl);
  openFromUrl();
  return { enter, exit, get on() { return on; } };
}

// Téléphones et tablettes : mode scène en paysage (tiroir de réglages), plein écran de repli
// là où l'API n'existe pas (iPhone), invite de rotation en portrait étroit (désactivable).
// La mise en page est pilotée par des classes sur <html> ; le CSS est dans src/mobile.css.
import { icon } from './icons.js';
import { t } from './i18n.js';

const root = document.documentElement;
const preview = document.getElementById('preview');
const controls = document.querySelector('.quick-controls');
const nativeFullscreen = document.getElementById('fullscreen-preview');
const status = document.getElementById('fullscreen-status');
if (!preview || !controls) throw new Error('Mise en page tactile : éléments introuvables.');

let storage = null;
try { storage = window.localStorage; } catch { storage = null; }
const RECT_KEY = 'winterlight.rotateHint';
const readFlag = key => { try { return storage?.getItem(key); } catch { return null; } };
const writeFlag = (key, value) => { try { storage?.setItem(key, value); } catch { /* stockage indisponible : invite affichée à chaque visite */ } };

const coarse = matchMedia('(pointer: coarse)');
const landscapePhone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)');
const portraitPhone = matchMedia('(pointer: coarse) and (orientation: portrait) and (max-width: 500px)');
const standalone = matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

let immersive = false;
let drawerOpen = false;

controls.id ||= 'quick-controls';

// Bouton du tiroir (pouce : coin bas-droit, visible seulement en mode scène).
const drawerToggle = document.createElement('button');
drawerToggle.type = 'button';
drawerToggle.className = 'wl-drawer-toggle';
drawerToggle.setAttribute('aria-controls', controls.id);
drawerToggle.setAttribute('aria-expanded', 'false');
drawerToggle.textContent = t('Réglages');
preview.append(drawerToggle);

const scrim = document.createElement('div');
scrim.className = 'wl-scrim';
scrim.hidden = true;
preview.append(scrim);

// Plein écran de repli : quand l'API plein écran n'existe pas pour la page (iPhone), le bouton
// natif est masqué ; celui-ci passe l'aperçu en mode immersif et explique l'écran d'accueil.
const fallback = document.createElement('button');
fallback.type = 'button';
fallback.className = 'preview-expand wl-immersive';
fallback.setAttribute('aria-pressed', 'false');
fallback.hidden = true;
fallback.innerHTML = `${icon('fullscreen')} <span>${t('Plein écran')}</span>`;
preview.append(fallback);

// Invite de rotation (discrète, fermable, mémorisée).
const rotate = document.createElement('div');
rotate.className = 'wl-rotate';
rotate.setAttribute('role', 'status');
rotate.hidden = true;
rotate.innerHTML = `<p>${t('Tournez votre téléphone en paysage pour profiter de la scène.')}</p><button type="button" class="button secondary">${t('Ne plus afficher')}</button>`;
// Dans la page, sous l'aperçu : elle ne recouvre plus la scène ni les boutons.
preview.after(rotate);

function setDrawer(open) {
  drawerOpen = open && root.classList.contains('wl-stage');
  root.classList.toggle('wl-drawer-open', drawerOpen);
  drawerToggle.setAttribute('aria-expanded', String(drawerOpen));
  scrim.hidden = !drawerOpen;
}

function syncLayout() {
  const stage = landscapePhone.matches || immersive;
  root.classList.toggle('wl-stage', stage);
  if (!stage) setDrawer(false);
  fallback.setAttribute('aria-pressed', String(immersive));
  fallback.querySelector('span').textContent = t(immersive ? 'Quitter le plein écran' : 'Plein écran');
  // Bouton natif absent (iPhone) : le repli le remplace ; sur les autres, le natif reste.
  fallback.hidden = !(coarse.matches && nativeFullscreen?.hidden);
  rotate.hidden = !(portraitPhone.matches && !stage && readFlag(RECT_KEY) !== 'off');
}

drawerToggle.addEventListener('click', () => setDrawer(!drawerOpen));
scrim.addEventListener('click', () => setDrawer(false));
document.addEventListener('keydown', event => { if (event.key === 'Escape' && drawerOpen) setDrawer(false); });

fallback.addEventListener('click', () => {
  immersive = !immersive;
  syncLayout();
  if (status) {
    const standaloneTip = standalone ? '' : t('Sur iPhone, pour un plein écran durable : Partager › Sur l’écran d’accueil. Winterlight s’ouvre alors sans barre du navigateur.');
    status.textContent = immersive ? standaloneTip : '';
  }
});

rotate.querySelector('button').addEventListener('click', () => {
  writeFlag(RECT_KEY, 'off');
  syncLayout();
});

// Geste de pincement sur la scène : pas de zoom de la page (la scène n'en a pas besoin).
preview.addEventListener('gesturestart', event => event.preventDefault(), { passive: false });

for (const query of [landscapePhone, portraitPhone, coarse]) query.addEventListener('change', syncLayout);
window.addEventListener('orientationchange', syncLayout);
syncLayout();

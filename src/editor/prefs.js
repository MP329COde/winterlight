// Préférences d'interface de l'éditeur (apparence, panneaux, vue 3D, aimantation), mémorisées sur
// cet ordinateur. Logique pure ; applyPrefs est la seule fonction qui touche à la page.

export const PREFS_KEY = 'winterlight.editor.prefs';
export const THEMES = { midnight: 'Nuit', snowlight: 'Neige (clair)' };
export const ACCENTS = { '': 'Or (thème)', '#7fc8a9': 'Sapin', '#e08274': 'Houx', '#8ab8f0': 'Givre', '#c9a2e8': 'Aurore' };
export const DENSITIES = { compact: 'Compacte', normal: 'Normale', comfort: 'Confortable' };

export const LAYOUTS = { classic: 'Bibliothèque à gauche, inspecteur à droite', mirrored: 'Inversée (inspecteur à gauche)', right: 'Tout à droite', left: 'Tout à gauche' };
export const MENU_SIZES = { small: 'Petits', normal: 'Normaux', large: 'Grands', xlarge: 'Très grands' };
export const TOOLBAR_LABELS = { auto: 'Selon la largeur', always: 'Toujours', never: 'Icônes seules' };
export const VIEWBAR_PLACES = { 'top-left': 'En haut à gauche', 'top-center': 'En haut au centre', 'bottom-left': 'En bas à gauche', 'bottom-center': 'En bas au centre', left: 'Colonne à gauche' };
export const AI_DOCKS = { overlay: 'Par-dessus la colonne de droite', column: 'Colonne à part', float: 'Fenêtre flottante' };

export const DEFAULT_PREFS = Object.freeze({
  theme: 'midnight', accent: '', density: 'normal', textScale: 1,
  pointer: 'auto',
  menuSize: 'normal', layout: 'classic', toolbarLabels: 'auto', viewbar: 'top-left', aiDock: 'overlay', animations: true,
  showLeft: true, showRight: true, showHelp: true,
  floorGrid: false, gridStep: .5, gridOpacity: .16, gizmoSize: .85, boxes: true, cameraHelper: true, guides: false, frame: 'off', fov: 0,
  snapMove: 0, snapRotate: 15, snapScale: .05
});

const CHOICES = {
  theme: Object.keys(THEMES), accent: Object.keys(ACCENTS), density: Object.keys(DENSITIES),
  menuSize: Object.keys(MENU_SIZES), layout: Object.keys(LAYOUTS), toolbarLabels: Object.keys(TOOLBAR_LABELS),
  viewbar: Object.keys(VIEWBAR_PLACES), pointer: ['auto', 'trackpad', 'mouse'], aiDock: Object.keys(AI_DOCKS),
  gridStep: [.1, .25, .5, 1], frame: ['off', '16:9', '16:10', '21:9', '9:16'],
  snapMove: [0, .01, .05, .1, .25, .5, 1], snapRotate: [1, 5, 15, 45, 90], snapScale: [.01, .05, .1, .25]
};
const BOOLS = ['showLeft', 'showRight', 'showHelp', 'floorGrid', 'boxes', 'cameraHelper', 'guides', 'animations'];
// fov : 0 = celui de la scène ; sinon champ de vision de la vue libre.
const NUMBERS = { textScale: [.85, 1.3], gridOpacity: [.05, .8], gizmoSize: [.5, 1.6], fov: [0, 90] };

export function sanitizePrefs(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const result = { ...DEFAULT_PREFS };
  for (const [key, values] of Object.entries(CHOICES)) if (values.includes(source[key])) result[key] = source[key];
  for (const key of BOOLS) if (typeof source[key] === 'boolean') result[key] = source[key];
  for (const [key, [min, max]] of Object.entries(NUMBERS)) {
    if (Number.isFinite(source[key])) result[key] = Math.min(max, Math.max(min, source[key]));
  }
  if (result.fov > 0 && result.fov < 20) result.fov = 20;
  return result;
}

export function loadPrefs(storage) {
  try { return sanitizePrefs(JSON.parse(storage.getItem(PREFS_KEY))); } catch { return sanitizePrefs(); }
}
export function savePrefs(storage, prefs) {
  try { storage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* stockage indisponible : préférences non mémorisées */ }
}

// Texte sombre ou clair sur une couleur d'accent (luminance relative).
export function textOn(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b > .3 ? '#10140f' : '#ffffff';
}

const ACCENT_VARS = ['--accent-primary', '--accent-hover', '--accent-pressed', '--accent-subtle', '--focus', '--text-on-accent'];

export function applyPrefs(root, prefs) {
  const page = document.documentElement;
  page.dataset.theme = prefs.theme;
  page.style.setProperty('--ed-text-scale', String(prefs.textScale));
  if (prefs.accent) {
    const color = prefs.accent;
    const values = [color, `color-mix(in srgb, ${color} 85%, white)`, `color-mix(in srgb, ${color} 85%, black)`,
      `color-mix(in srgb, ${color} 22%, transparent)`, color, textOn(color)];
    ACCENT_VARS.forEach((name, i) => root.style.setProperty(name, values[i]));
  } else ACCENT_VARS.forEach(name => root.style.removeProperty(name));
  root.dataset.density = prefs.density;
  root.dataset.menuSize = prefs.menuSize;
  root.dataset.layout = prefs.layout;
  root.dataset.labels = prefs.toolbarLabels;
  root.dataset.viewbar = prefs.viewbar;
  // Écran assez large : l'assistant prend sa propre colonne, l'inspecteur reste visible à côté.
  root.dataset.aiDock = prefs.aiDock === 'overlay' && globalThis.innerWidth >= 1600 ? 'column' : prefs.aiDock;
  page.dataset.motion = prefs.animations ? 'full' : 'none';
  root.classList.toggle('hide-left', !prefs.showLeft);
  root.classList.toggle('hide-right', !prefs.showRight);
  root.classList.toggle('hide-help', !prefs.showHelp);
}

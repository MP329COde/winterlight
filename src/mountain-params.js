// Réglages des chaînes de montagnes : schéma partagé par le modèle « Montagnes » du décor et par
// l'élément « Ciel et lointains » de l'éditeur (module pur). Les valeurs par défaut sont neutres.
const factor = (label, help, min, max) => ({ type: 'number', min, max, step: .05, default: 1, label, help: `${help} (1 = inchangé).` });
const amount = (label, help, max = 1, min = 0) => ({ type: 'number', min, max, step: .05, default: 0, label, help });
const whole = (label, help, max) => ({ type: 'number', min: 0, max, step: 1, integer: true, default: 0, label, help });
const tint = (label, help) => ({ type: 'color', default: '#ffffff', label, help: `${help} (blanc = couleur d’origine).` });

export const MOUNTAIN_PARAMS = {
  // Relief général
  height: factor('Hauteur', 'Hauteur de toute la chaîne', .3, 2),
  width: factor('Largeur des montagnes', 'Élargit ou resserre les silhouettes sans déplacer la chaîne', .5, 1.8),
  depth: factor('Profondeur des versants', 'Épaissit ou amincit les montagnes dans la profondeur', .5, 2),
  roughness: factor('Relief', 'Découpage des crêtes', .3, 2),
  gullies: factor('Arêtes et couloirs', 'Contreforts et ravines qui descendent des crêtes', 0, 2),
  variant: whole('Variante du relief', 'Change le dessin des crêtes (0 = d’origine).', 99),
  distance: factor('Éloignement', 'Recule ou rapproche la chaîne', .7, 1.3),
  // Pics
  peaks: whole('Nombre de pics', 'Grands pics par chaîne (0 = ceux du modèle).', 9),
  peakHeight: factor('Hauteur des pics', 'Dépassement des pics au-dessus de la crête', 0, 3),
  peakWidth: factor('Largeur des pics', 'Pics élancés (moins) ou massifs (plus)', .4, 2.5),
  sharpness: factor('Pointe des pics', 'Arrondis (moins) ou effilés (plus)', .5, 2.5),
  // Sommet principal
  mainSummit: amount('Grand sommet', 'Une montagne dominante dans la chaîne du fond (0 = aucune).', 1.5),
  mainPosition: { type: 'number', min: -1, max: 1, step: .05, default: 0, label: 'Place du grand sommet', help: 'De la gauche (-1) à la droite (1).' },
  mainShape: { type: 'enum', default: 'pyramid', label: 'Forme du grand sommet', help: 'Silhouette de la montagne dominante.', values: { pyramid: 'Pyramide', dome: 'Dôme', twin: 'Double pointe', needle: 'Aiguille' } },
  // Neige
  snowLine: factor('Limite des neiges', 'Altitude de la neige (moins : plus enneigé)', .3, 2),
  snowAmount: factor('Quantité de neige', 'Manteau neigeux, de la roche nue au tout blanc', 0, 2),
  snowSlopes: factor('Neige sur les pentes', 'Tenue de la neige sur les faces raides', 0, 2),
  snowEdge: factor('Limite déchiquetée', 'Bord de la neige droit (moins) ou très découpé (plus)', 0, 3),
  snowColor: tint('Couleur de la neige', 'Couleur multipliée sur la neige'),
  glaciers: amount('Glaciers', 'Glace bleutée et crevassée dans les couloirs.'),
  // Roche, pied et lumière
  tint: tint('Teinte', 'Couleur multipliée sur la roche et la neige'),
  rockColor: tint('Couleur de la roche', 'Couleur multipliée sur la roche'),
  strata: factor('Strates rocheuses', 'Bandes horizontales dans la roche', 0, 3),
  forestLine: amount('Forêt au pied', 'Hauteur des bois sur les versants (0 = d’origine).'),
  haze: factor('Brume', 'Voile bleuté au pied des versants', 0, 2),
  alpenglow: amount('Embrasement des cimes', 'Lumière colorée sur les hauts versants, comme au couchant.'),
  alpenglowColor: { type: 'color', default: '#ff8f6b', label: 'Couleur de l’embrasement', help: 'Teinte des cimes embrasées.' }
};

// Paramètres qui changent la géométrie : elle n'est reconstruite que pour eux.
export const MOUNTAIN_SHAPE_KEYS = ['roughness', 'gullies', 'variant', 'peaks', 'peakHeight', 'peakWidth', 'sharpness', 'mainSummit', 'mainPosition', 'mainShape'];

// Silhouettes prêtes à l'emploi : réglages appliqués sur les valeurs d'origine.
export const MOUNTAIN_PRESETS = [
  { name: 'D’origine', params: {} },
  { name: 'Grande pyramide', params: { mainSummit: 1, mainShape: 'pyramid', sharpness: 1.3, gullies: 1.4, peakHeight: .3, height: .9, peakWidth: 1.6 } },
  { name: 'Massif glaciaire', params: { mainSummit: .8, mainShape: 'dome', peakWidth: 1.6, glaciers: .8, snowAmount: 1.3 } },
  { name: 'Dents de scie', params: { peaks: 9, peakHeight: 2, peakWidth: .6, sharpness: 2.2, snowSlopes: .6, roughness: 1.4 } },
  { name: 'Cimes embrasées', params: { mainSummit: .9, mainShape: 'twin', alpenglow: .8, haze: .8 } },
  { name: 'Roche d’automne', params: { snowAmount: .4, strata: 2, forestLine: .5, rockColor: '#d8c4b0' } },
  { name: 'Hiver profond', params: { snowAmount: 1.7, snowSlopes: 1.5, snowEdge: .5, haze: 1.3 } }
];

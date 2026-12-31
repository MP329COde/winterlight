// Détails d'architecture ajoutables à une maison : tailles, réglages et défauts. Module pur.
// place : 'roof' (x et z en fraction du toit), 'wall' (sur une façade) ou 'ground' (au pied d'une façade).
// sliders : [réglage, libellé, mini, maxi] ; color et text : réglages en plus, avec leur valeur de départ.
const WIDTH = (min, max, label = 'Largeur') => ['width', label, min, max];
const HEIGHT = (min, max) => ['height', 'Hauteur', min, max];
const BOTTOM = (min, max, label = 'Bas') => ['y', label, min, max];
const DEPTH = (min, max) => ['depth', 'Avancée', min, max];

export const EXTRA_FEATURES = {
  tower: { label: 'Tourelle', place: 'ground', size: [2, 1, 6], sliders: [WIDTH(1, 6, 'Diamètre'), HEIGHT(2, 16)] },
  belfry: { label: 'Clocheton', place: 'roof', size: [1.2, 1, 2], sliders: [WIDTH(.5, 4), HEIGHT(1, 5)] },
  weathervane: { label: 'Girouette', place: 'roof', size: [.6, .2, 1.1], sliders: [WIDTH(.3, 1.5), HEIGHT(.5, 2.5)] },
  cross: { label: 'Croix', place: 'roof', size: [.6, .2, 1.1], sliders: [WIDTH(.3, 2), HEIGHT(.5, 3)] },
  clock: { label: 'Horloge', place: 'wall', size: [.9, .2, .9], y: 3, sliders: [WIDTH(.4, 3, 'Diamètre'), BOTTOM(0, 30)] },
  rose: { label: 'Rosace', place: 'wall', size: [1.4, .2, 1.4], y: 2.5, sliders: [WIDTH(.6, 4, 'Diamètre'), BOTTOM(0, 30)] },
  columns: { label: 'Colonnade à fronton', place: 'ground', size: [4, 1, 3], sliders: [WIDTH(1.5, 20), HEIGHT(1.8, 9), DEPTH(.4, 3)] },
  steps: { label: 'Perron', place: 'ground', size: [1.8, 1, .4], sliders: [WIDTH(.8, 12), HEIGHT(.15, 1.5), DEPTH(.4, 3)] },
  awning: { label: 'Store rayé', place: 'wall', size: [2.4, .8, .5], y: 2.4, color: '#a5252f', sliders: [WIDTH(.8, 20), BOTTOM(1.2, 30, 'Hauteur de pose'), DEPTH(.3, 2)] },
  sign: { label: 'Enseigne', place: 'wall', size: [2.4, .2, .5], y: 2.65, color: '#7d1f24', text: 'BOUTIQUE', sliders: [WIDTH(.8, 12), HEIGHT(.25, 1.5), BOTTOM(0, 30)] },
  lantern: { label: 'Lanterne murale', place: 'wall', size: [.25, .2, .45], y: 1.9, sliders: [BOTTOM(.5, 30, 'Hauteur de pose'), WIDTH(.15, .8)] },
  flowerbox: { label: 'Jardinière d’hiver', place: 'wall', size: [1, .22, .22], y: .7, color: '#5a3a26', sliders: [WIDTH(.4, 6), BOTTOM(0, 30)] },
  mill: { label: 'Ailes de moulin', place: 'wall', size: [6, .4, 6], y: 4, color: '#efe6d4', sliders: [WIDTH(2, 14, 'Envergure'), BOTTOM(1, 20, 'Hauteur du moyeu')] }
};
export const EXTRA_KINDS = Object.keys(EXTRA_FEATURES);
export const ROOF_MOUNTED = ['chimney', ...EXTRA_KINDS.filter(kind => EXTRA_FEATURES[kind].place === 'roof')];

// Rectangle [y0, y1] occupé sur la façade par un détail posé contre un mur.
export function extraSpan(f) {
  if (f.kind === 'tower') return [0, f.height + f.width * .9];
  if (f.kind === 'columns') return [0, f.height + .25 + f.width * .14];
  if (f.kind === 'steps') return [0, f.height];
  if (f.kind === 'mill') return [f.y - f.width / 2, f.y + f.width / 2];
  if (f.kind === 'clock' || f.kind === 'rose') return [f.y, f.y + f.width];
  if (f.kind === 'awning') return [f.y - f.height, f.y + .08];
  return [f.y, f.y + f.height];
}

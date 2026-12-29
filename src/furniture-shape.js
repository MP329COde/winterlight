// Forme réglable des canapés et fauteuils (params.shape d'un meuble) : les réglages, leurs limites et la
// forme propre à chaque modèle. Une clé absente garde la forme du modèle. Le dessin est dans
// props-sofa.js, les modèles dans props-seats.js : garder les deux listes en accord. Module pur.
const number = (min, max, step, label) => ({ type: 'number', min, max, step, label });
const choice = (label, labels) => ({ type: 'enum', values: Object.keys(labels), labels, label });
const bool = label => ({ type: 'bool', label });

export const SHAPE_PARAMS = {
  seats: { ...number(1, 5, 1, 'Places'), integer: true },
  seatWidth: number(.45, .9, .01, 'Largeur d’une place (m)'),
  depth: number(.65, 1.2, .01, 'Profondeur (m)'),
  backHeight: number(.25, .9, .01, 'Hauteur du dossier (m)'),
  backAngle: number(0, 20, 1, 'Inclinaison du dossier (°)'),
  backStyle: choice('Dossier', { cushions: 'À coussins', tufted: 'Capitonné', plain: 'Lisse' }),
  armStyle: choice('Accoudoirs', { rolled: 'Enroulés', square: 'Droits', none: 'Sans accoudoirs' }),
  armWidth: number(.06, .35, .01, 'Largeur des accoudoirs (m)'),
  wings: bool('Oreilles'),
  legStyle: choice('Pieds', { turned: 'Tournés', square: 'Droits en bois', metal: 'Métal', none: 'Posé au sol' }),
  legHeight: number(.03, .3, .005, 'Hauteur des pieds (m)'),
  cushions: { ...number(0, 6, 1, 'Coussins d’assise'), integer: true },
  piping: bool('Passepoils'),
  nails: bool('Clous (cuir)')
};

const BASE = { seats: 1, seatWidth: .62, depth: .8, backHeight: .5, backAngle: 7, backStyle: 'cushions', armStyle: 'rolled', armWidth: .16, wings: false, legStyle: 'turned', legHeight: .135, piping: true, nails: true };
const MODELS = {
  armchair: {}, wingchair: { backHeight: .72, wings: true, armWidth: .13 }, sofa2: { seats: 2 }, sofa3: { seats: 3 },
  chesterfield: { seats: 3, backHeight: .36, armWidth: .22, backStyle: 'tufted' }, sofa4: { seats: 4, seatWidth: .6 },
  clubchair: { backHeight: .34, armWidth: .25, seatWidth: .6, depth: .92, backAngle: 12, backStyle: 'plain', legHeight: .07 },
  slipper: { backHeight: .56, seatWidth: .66, depth: .78, armStyle: 'none', backStyle: 'tufted', legStyle: 'square', legHeight: .19 },
  bergere: { backHeight: .62, armWidth: .11, seatWidth: .64, wings: true, armStyle: 'square', backStyle: 'plain', legStyle: 'square', legHeight: .17 },
  modernsofa: { seats: 3, backHeight: .36, armWidth: .14, seatWidth: .68, depth: .92, armStyle: 'square', legStyle: 'metal', legHeight: .15 },
  lowsofa: { seats: 2, backHeight: .3, armWidth: .28, seatWidth: .78, depth: 1.08, backAngle: 10, armStyle: 'square', legStyle: 'none' },
  banquette: { seats: 2, backHeight: .34, seatWidth: .66, depth: .72, backAngle: 3, armStyle: 'none', backStyle: 'tufted', legStyle: 'square', legHeight: .2 }
};
export const SEAT_ITEMS = Object.keys(MODELS);

// Forme complète d'un siège : celle de son modèle, puis les réglages choisis.
export function shapeOf(item, custom = {}, fabric) {
  const shape = { ...BASE, ...MODELS[item] };
  // Une bergère en cuir a son dossier capitonné tant qu'on n'en choisit pas un autre.
  if (shape.wings && fabric === 'leather' && item === 'wingchair') shape.backStyle = 'tufted';
  return { ...shape, cushions: custom.seats ?? shape.seats, ...custom };
}

// Réglages reçus d'un fichier : bornés ; undefined si l'un d'eux est inconnu ou d'un mauvais type.
export function cleanShape(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    const rule = SHAPE_PARAMS[key];
    if (!rule) return undefined;
    if (rule.type === 'number') {
      if (!Number.isFinite(entry)) return undefined;
      const bounded = Math.max(rule.min, Math.min(rule.max, entry));
      out[key] = rule.integer ? Math.round(bounded) : bounded;
    } else if (rule.type === 'bool' ? typeof entry === 'boolean' : rule.values.includes(entry)) out[key] = entry;
    else return undefined;
  }
  return out;
}

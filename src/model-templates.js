// Points de départ de l'atelier 3D (objets originaux) et variantes de couleur. Module pur.
import { Color } from 'three';

const part = (shape, size, position, color, extra = {}) => ({ shape, size, position, color, ...extra });
const gold = { metalness: .8, roughness: .3 };

export const TEMPLATES = {
  blank: { label: 'Objet vide (une boîte)', parts: [part('box', [.4, .4, .4], [0, .2, 0], '#b0462f', { bevel: .03 })] },
  lantern: { label: 'Lanterne', parts: [
    part('box', [.3, .04, .3], [0, .02, 0], '#2b2b30', { ...gold, bevel: .008, name: 'socle' }),
    part('box', [.025, .34, .025], [.12, .21, .12], '#2b2b30', { ...gold, repeat: { count: 4, around: true }, name: 'montant' }),
    part('cylinder', [.1, .14, .1], [0, .11, 0], '#f2e8d0', { name: 'bougie' }),
    part('sphere', [.04, .08, .04], [0, .23, 0], '#ffb347', { emissive: '#ff9a2e', emissiveIntensity: 4, name: 'flamme' }),
    part('cone', [.42, .16, .42], [0, .46, 0], '#2b2b30', { ...gold, segments: 4, rotation: [0, 45, 0], name: 'toit' }),
    part('torus', [.1, .02, .1], [0, .59, 0], '#2b2b30', { ...gold, rotation: [90, 0, 0], name: 'anse' })
  ] },
  present: { label: 'Cadeau', parts: [
    part('box', [.4, .3, .4], [0, .15, 0], '#a8252c', { bevel: .012, name: 'paquet' }),
    part('box', [.42, .06, .42], [0, .3, 0], '#8e1f26', { bevel: .012, name: 'couvercle' }),
    part('box', [.07, .34, .428], [0, .165, 0], '#e8c46a', { ...gold, name: 'ruban' }),
    part('box', [.428, .34, .07], [0, .165, 0], '#e8c46a', { ...gold, name: 'ruban' }),
    part('torus', [.13, .035, .13], [.055, .37, 0], '#e8c46a', { ...gold, rotation: [65, 90, 0], name: 'boucle' }),
    part('torus', [.13, .035, .13], [-.055, .37, 0], '#e8c46a', { ...gold, rotation: [-65, 90, 0], name: 'boucle' })
  ] },
  candycane: { label: 'Sucre d’orge', parts: [
    part('tube', [1, 1, 1], [0, 0, 0], '#f4f1ea', { radius: .035, roughness: .25, name: 'canne',
      points: [[0, 0, 0], [0, .5, 0], [.02, .6, 0], [.08, .66, 0], [.15, .66, 0], [.2, .61, 0], [.22, .53, 0]] }),
    part('torus', [.085, .018, .085], [0, .07, 0], '#c0202a', { roughness: .25, repeat: { count: 6, offset: [0, .08, 0] }, name: 'rayure' })
  ] },
  snowman: { label: 'Bonhomme de neige', parts: [
    part('sphere', [.6, .55, .6], [0, .27, 0], '#f2f5fa', { roughness: .9, name: 'base' }),
    part('sphere', [.44, .42, .44], [0, .7, 0], '#f2f5fa', { roughness: .9, name: 'buste' }),
    part('sphere', [.3, .3, .3], [0, 1.02, 0], '#f2f5fa', { roughness: .9, name: 'tête' }),
    part('cone', [.05, .16, .05], [0, 1.02, .2], '#e07a22', { rotation: [90, 0, 0], name: 'nez' }),
    part('sphere', [.035, .035, .035], [-.055, 1.08, .135], '#141414', { name: 'œil' }),
    part('sphere', [.035, .035, .035], [.055, 1.08, .135], '#141414', { name: 'œil' }),
    part('torus', [.27, .055, .27], [0, .89, 0], '#2f6b4f', { name: 'écharpe' }),
    part('cylinder', [.3, .025, .3], [0, 1.16, 0], '#1c1c22', { name: 'bord' }),
    part('cylinder', [.18, .18, .18], [0, 1.26, 0], '#1c1c22', { bevel: .01, name: 'chapeau' })
  ] },
  stool: { label: 'Tabouret en bois', parts: [
    part('cylinder', [.42, .06, .42], [0, .45, 0], '#8a5a33', { bevel: .015, roughness: .7, name: 'assise' }),
    part('cylinder', [.05, .43, .05], [.12, .215, .12], '#6d4426', { rotation: [-6, 0, 6], repeat: { count: 4, around: true }, name: 'pied' }),
    part('torus', [.28, .03, .28], [0, .18, 0], '#6d4426', { name: 'entretoise' })
  ] },
  bell: { label: 'Clochette', parts: [
    part('lathe', [1, 1, 1], [0, 0, 0], '#d8a93c', { ...gold, name: 'robe',
      profile: [[.2, 0], [.19, .03], [.14, .07], [.11, .16], [.09, .23], [.05, .27], [0, .28]] }),
    part('sphere', [.07, .07, .07], [0, .02, 0], '#8c6a1f', { ...gold, name: 'battant' }),
    part('torus', [.08, .018, .08], [0, .31, 0], '#d8a93c', { ...gold, rotation: [90, 0, 0], name: 'anneau' })
  ] },
  topper: { label: 'Étoile de cime', parts: [
    part('star', [.4, .07, .4], [0, .34, 0], '#f0c65a', { ...gold, rotation: [90, 0, 0], emissive: '#c98a1e', emissiveIntensity: .8, name: 'étoile' }),
    part('cone', [.09, .27, .09], [0, .135, 0], '#d8a93c', { ...gold, name: 'support' })
  ] },
  fence: { label: 'Barrière', parts: [
    part('box', [.09, .55, .035], [-.56, .275, 0], '#8b6b4a', { bevel: .006, repeat: { count: 8, offset: [.16, 0, 0] }, name: 'lame' }),
    part('box', [1.26, .06, .03], [0, .18, -.032], '#73563b', { bevel: .005, repeat: { count: 2, offset: [0, .22, 0] }, name: 'traverse' }),
    part('sphere', [.11, .05, .06], [-.56, .56, 0], '#f2f5fa', { roughness: .9, repeat: { count: 8, offset: [.16, 0, 0] }, name: 'neige' })
  ] },
  wreath: { label: 'Couronne', parts: [
    part('torus', [.5, .1, .5], [0, .3, 0], '#2f5d3a', { rotation: [90, 0, 0], roughness: .9, name: 'feuillage' }),
    part('sphere', [.055, .055, .055], [0, .5, .05], '#b3202a', { roughness: .3, name: 'baie haute' }),
    part('sphere', [.05, .05, .05], [-.17, .2, .05], '#b3202a', { roughness: .3, name: 'baie gauche' }),
    part('sphere', [.05, .05, .05], [.17, .2, .05], '#d9a441', { ...gold, name: 'baie droite' }),
    part('box', [.14, .06, .03], [0, .06, .05], '#a8252c', { bevel: .012, name: 'nœud' })
  ] }
};

export const PALETTES = {
  traditional: { label: 'Rouge et vert', colors: ['#a8252c', '#2f5d3a', '#e8c46a', '#f4f1ea'] },
  nordic: { label: 'Nordique', colors: ['#e9e4da', '#8aa1b1', '#b98d5a', '#f4f1ea'] },
  royal: { label: 'Bleu royal et or', colors: ['#24427a', '#4b2e63', '#e8c46a', '#eef2f8'] },
  candy: { label: 'Friandises', colors: ['#e8517a', '#4fb3a9', '#ffd36e', '#fff6f0'] },
  frost: { label: 'Givre', colors: ['#7fb6d6', '#b7d8e8', '#cfd6e0', '#f8fbff'] }
};

export function recipeFromTemplate(key, id, name) {
  const template = TEMPLATES[key] ?? TEMPLATES.blank;
  return { id, name: { fr: name }, parts: structuredClone(template.parts) };
}

// Variante de couleurs : les teintes franches prennent celles de la palette (mêmes teintes
// d'origine → même remplacement) ; les neutres (noir, gris, neige) sont conservés.
export function recolorRecipe(recipe, paletteKey) {
  const palette = PALETTES[paletteKey]?.colors;
  if (!palette) return structuredClone(recipe);
  const map = new Map(), hsl = {};
  const swap = color => {
    if (!color) return color;
    new Color(color).getHSL(hsl, 'srgb');
    if (hsl.s < .25 || hsl.l < .08 || hsl.l > .92) return color;
    if (!map.has(color)) map.set(color, palette[map.size % palette.length]);
    return map.get(color);
  };
  const copy = structuredClone(recipe);
  for (const item of copy.parts) if (item.color) item.color = swap(item.color);
  return copy;
}

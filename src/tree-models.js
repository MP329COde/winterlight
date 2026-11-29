import * as THREE from 'three';
import catalog from './tree-catalog.json' with { type: 'json' };

// Espèce, étages, retombée, longueur des pousses, irrégularité, pied.
// La silhouette de référence reste indépendante de cette architecture botanique.
const habits = {
  nordmann: ['fir', 19, .12, .36, .12, 'wood'],
  'bleu-glacier': ['spruce', 23, .18, .29, .16, 'pot'],
  'rameaux-retombants': ['cedar', 14, .65, .5, .28, 'stand'],
  'pin-candelabre': ['pine', 10, -.12, .58, .32, 'wood'],
  'fuseau-sombre': ['fir', 28, .04, .25, .08, 'pot'],
  'etages-emeraude': ['fir', 13, .08, .42, .15, 'wood'],
  'aiguilles-de-brume': ['spruce', 21, .24, .34, .22, 'basket'],
  'palmes-sombres': ['cedar', 16, .4, .48, .18, 'stand'],
  'plateaux-olive': ['fir', 12, .03, .44, .23, 'basket'],
  'bleu-ardoise': ['spruce', 17, .3, .32, .26, 'pot'],
  'fleche-sombre': ['fir', 25, .1, .28, .1, 'stand'],
  'pin-vaporeux': ['pine', 12, -.22, .65, .35, 'basket'],
  'jupe-frangee': ['cedar', 17, .5, .42, .25, 'wood'],
  'lance-forestiere': ['spruce', 22, .14, .3, .16, 'stand'],
  'vert-eau': ['spruce', 15, .16, .38, .2, 'pot'],
  'ramure-libre': ['pine', 15, -.02, .48, .4, 'basket'],
  'cone-moussu': ['fir', 27, .12, .32, .12, 'pot'],
  'parasols-verts': ['cedar', 12, .27, .54, .22, 'wood'],
  'vert-de-lichen': ['spruce', 19, .23, .37, .24, 'stand'],
  'pyramide-des-bois': ['fir', 22, .16, .36, .17, 'wood'],
  'houppier-touffu': ['fir', 30, .08, .4, .1, 'basket'],
  'etages-fins': ['spruce', 14, .2, .31, .21, 'stand'],
  'jupe-de-velours': ['fir', 24, .22, .39, .13, 'basket'],
  'rameaux-en-eventail': ['cedar', 15, .34, .52, .3, 'pot'],
  'coussins-de-neige': ['fir', 15, .28, .46, .2, 'wood'],
  'ramure-givree': ['spruce', 18, .36, .4, .3, 'pot'],
  'etages-saupoudres': ['fir', 13, .18, .43, .23, 'basket'],
  'manteau-bleute': ['spruce', 22, .32, .35, .18, 'stand'],
  'franges-de-givre': ['cedar', 16, .55, .47, .27, 'wood'],
  'neige-en-gradins': ['fir', 12, .24, .48, .24, 'basket'],
  'fleche-enneigee': ['spruce', 26, .2, .27, .12, 'pot'],
  'branchettes-blanches': ['spruce', 20, .26, .33, .21, 'stand']
};

export const TREE_MODELS = catalog.models.map((model, seed) => {
  const [species, tiers, droop, shoot, irregularity, base] = habits[model.id];
  const peak = Math.max(...model.profile);
  // Les dernières rangées de la vignette contiennent la flèche nue : compléter
  // progressivement sa couronne sans transformer le bas propre à chaque modèle.
  const profile = model.profile.map((radius, i) => {
    const t = i / (model.profile.length - 1);
    return t > .5 ? Math.max(radius, peak * .9 * Math.pow(1 - t, .9)) : radius;
  });
  return { ...model, profile, interior: true, frosted: !model.interior, species, tiers, droop, shoot, irregularity, base, seed };
});

export function crownRadius(model, t) {
  const last = model.profile.length - 1;
  const row = THREE.MathUtils.clamp(t, 0, 1) * last;
  const i = Math.floor(row);
  return THREE.MathUtils.lerp(model.profile[i], model.profile[Math.min(i + 1, last)], row - i);
}

// Le détourage conserve ses proportions de face ; le profil mesuré donne du
// relief aux branches et une surface commune aux ombres et aux décorations.
export function createTreeRelief(model, quality) {
  const segments = { low: 8, medium: 16, high: 32 }[quality];
  const geometry = new THREE.PlaneGeometry(1, 1, segments, segments * 2);
  const { position, uv } = geometry.attributes;
  const index = TREE_MODELS.indexOf(model);
  const column = index % catalog.columns, row = Math.floor(index / catalog.columns);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = uv.getY(i);
    const r = crownRadius(model, y);
    position.setXYZ(i, x, y, .72 * Math.sqrt(Math.max(0, r*r - x*x)));
    uv.setXY(i, (column + uv.getX(i)) / catalog.columns, 1 - (row + 1 - y) / catalog.rows);
  }
  geometry.computeVertexNormals();
  return geometry;
}

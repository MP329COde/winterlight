// Les meubles de Winterlight et leurs dimensions réelles à taille 1 (mesurées dans l'application : l, h, p en mètres).
// Chaque meuble est mis à l'échelle exacte de l'objet mesuré sur la photo ; il garde l'avant vers +z. Module pur.
export const DIMENSIONS = {
  armchair: [.978, .991, .932], sofa2: [1.598, .991, .932], sofa3: [2.218, .991, .932], chair: [.44, 1.001, .478], stool: [.36, .638, .36], pouf: [.583, .381, .583],
  bench: [1.3, .51, .34], bed: [1.8, 1.25, 2.12], coffeetable: [1.1, .42, .6], logtable: [.6, .403, .6], roundtable: [1.17, .761, 1.17], diningtable: [1.9, .767, 1.02], sidetable: [.48, .577, .48],
  bookshelf: [1.26, 2.045, .34], dresser: [1.4, 1.998, .526], desk: [1.35, .89, .626], floorlamp: [.46, 1.635, .46], tablelamp: [.32, .45, .32], mirror: [.67, 1.703, .458]
};
const lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2];
// Essence la plus proche de la teinte vue.
const BOIS = { oak: [176, 134, 88], walnut: [92, 62, 42], aged: [128, 108, 88], honey: [196, 138, 74], dark: [48, 36, 30], white: [226, 222, 214] };
export const essence = c => Object.entries(BOIS).sort((a, b) => a[1].reduce((s, v, k) => s + (v - c[k]) ** 2, 0) - b[1].reduce((s, v, k) => s + (v - c[k]) ** 2, 0))[0][0];
const clair = c => { const L = lum(c); return L > 165; };

// type de la photo → meuble. Un siège clair et épais est en laine ; un siège sombre, en lin.
const CHOIX = {
  'canapé': ({ l, couleur }) => ({ item: l < 1.9 ? 'sofa2' : 'sofa3', fabric: clair(couleur) ? 'knit' : 'linen', tissu: true }),
  fauteuil: ({ couleur }) => ({ item: 'armchair', fabric: clair(couleur) ? 'knit' : 'linen', tissu: true }),
  chaise: () => ({ item: 'chair', assise: true }), tabouret: ({ h, l }) => ({ item: h > l * 1.1 ? 'stool' : 'pouf' }), 'table basse': () => ({ item: 'coffeetable' }), 'table à manger': () => ({ item: 'diningtable' }), 'table de chevet': () => ({ item: 'sidetable' }),
  lit: () => ({ item: 'bed', tissu: true }), 'bibliothèque': () => ({ item: 'bookshelf' }), bureau: () => ({ item: 'desk' }), lampadaire: () => ({ item: 'floorlamp' }), 'lampe à poser': () => ({ item: 'tablelamp' }), miroir: () => ({ item: 'mirror' })
};
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

export function meuble(type, d) {
  const c = CHOIX[type]?.(d); if (!c) return null; const D = DIMENSIONS[c.item], echelle = [d.l / D[0], d.h / D[1], d.p / D[2]].map(v => Math.round(Math.max(.2, Math.min(4, v)) * 1000) / 1000);
  // Trop déformé, le modèle ne ressemblerait plus à l'objet : on garde alors la forme mesurée.
  if (Math.max(...echelle) / Math.min(...echelle) > 2.6) return null;
  // La couleur vue sur un siège rembourré est celle du tissu : ses pieds restent en bois.
  return { type: 'furniture', scale: echelle, params: { item: c.item, size: 1, wood: c.tissu ? (lum(d.couleur) > 90 ? 'oak' : 'walnut') : essence(d.couleur), festive: false, ...(c.fabric ? { fabric: c.fabric } : {}), ...(c.tissu || c.assise ? { color: hex(d.couleur) } : {}) } };
}

// Conifères de l'application : [modèle, largeur / hauteur]. L'arbre vu choisit parmi ceux qui ont sa silhouette ; la graine varie l'espèce.
// Un sapin natif se rend plus étroit que la largeur qu'on lui donne. Mesuré sur les conifères jugés justes de trois photos : rl ≈ 0,78 pour la largeur voulue.
export const LARGEUR_RENDUE = 1.28;
export const CONIFERES = [["nordmann", 0.55], ["bleu-glacier", 0.63], ["rameaux-retombants", 0.53], ["pin-candelabre", 0.8], ["fuseau-sombre", 0.38], ["etages-emeraude", 0.59], ["aiguilles-de-brume", 0.56], ["palmes-sombres", 0.56], ["plateaux-olive", 0.6], ["bleu-ardoise", 0.58], ["fleche-sombre", 0.59], ["pin-vaporeux", 0.62], ["jupe-frangee", 0.56], ["lance-forestiere", 0.58], ["vert-eau", 0.63], ["ramure-libre", 0.59], ["cone-moussu", 0.59], ["parasols-verts", 0.6], ["vert-de-lichen", 0.61], ["pyramide-des-bois", 0.6], ["houppier-touffu", 0.58], ["etages-fins", 0.58], ["jupe-de-velours", 0.64], ["rameaux-en-eventail", 0.62], ["coussins-de-neige", 0.6], ["ramure-givree", 0.67], ["etages-saupoudres", 0.63], ["manteau-bleute", 0.59], ["franges-de-givre", 0.61], ["neige-en-gradins", 0.59], ["fleche-enneigee", 0.47], ["branchettes-blanches", 0.61], ["sapin-scandinave", 0.4], ["nordmann-dense", 0.8], ["epicea-branches-retombantes", 0.68], ["pin-etages-espaces", 0.72], ["sapin-givre-blanc", 0.62], ["sapin-penche-campagne", 0.68], ["arbre-etages-nuages", 0.68], ["sapin-tordu-montagne", 0.52]];
// Aucun pin de l'application ne porte de neige : sa silhouette compte plus, un sapin givré à sa place sortait étroit et pointu.
const PINS = [['pin-etages-espaces', .72], ['pin-candelabre', .8], ['pin-vaporeux', .62]];
// Modèles dont l'application dépose de la neige sur les rameaux.
export const GIVRES = new Set(['coussins-de-neige', 'ramure-givree', 'etages-saupoudres', 'manteau-bleute', 'franges-de-givre', 'neige-en-gradins', 'fleche-enneigee', 'branchettes-blanches', 'sapin-givre-blanc']);
// De près, une branche qui dépasse de la silhouette cache ce qu'il y a derrière : ces modèles aux rameaux très inégaux restent au loin.
const INEGAUX = new Set(['rameaux-retombants', 'pin-candelabre', 'bleu-ardoise', 'pin-vaporeux', 'jupe-frangee', 'ramure-libre', 'rameaux-en-eventail', 'vert-de-lichen', 'parasols-verts', 'plateaux-olive', 'sapin-penche-campagne', 'arbre-etages-nuages', 'pin-etages-espaces', 'ramure-givree', 'etages-saupoudres', 'franges-de-givre', 'neige-en-gradins', 'branchettes-blanches', 'aiguilles-de-brume']);
export function conifere({ l, h, graine, nu = 0, degage = 0, loin = Infinity, givre = false, sansTronc = false, juste = false }) {
  // Un pin : la cime d'un pin de l'application, hissée en haut d'un tronc nu qui la traverse.
  if (nu) { const L = PINS, [model, ratio] = L[graine % L.length], cime = h * (1 - nu), haut = Math.min(8, Math.max(.4, cime)), e = cime / haut, large = e * Math.max(.6, Math.min(1.5, l / cime / ratio)); return { type: 'conifer', scale: [large, e, large].map(v => Math.round(v * 1000) / 1000), tourne: graine * 137.5 % 360, monte: h * nu, tronc: { h: h * (nu + .12), r: Math.max(.05, h * .013) }, params: { model, height: Math.round(haut * 20) / 20 } }; }
  // Un sapin aux branches basses dégagées : la même espèce, relevée sur son tronc.
  const total = h; h -= degage; const r = Math.max(.2, Math.min(.9, l / h)), proches = CONIFERES.filter(c => givre === GIVRES.has(c[0]) && !(loin < 15 && INEGAUX.has(c[0]))).sort((a, b) => Math.abs(a[1] - r) - Math.abs(b[1] - r)).slice(0, 5), [model, ratio] = proches[graine * 7 % proches.length], haut = Math.min(8, Math.max(.4, h)), e = h / haut, large = e * Math.max(.75, Math.min(1.35, r / ratio)) * (juste ? 1 : LARGEUR_RENDUE);
  return { type: 'conifer', scale: [large, e, large].map(v => Math.round(v * 1000) / 1000), tourne: graine * 137.5 % 360, ...(degage ? { monte: degage, ...(sansTronc ? {} : { tronc: { h: degage + h * .12, r: Math.max(.05, total * .013) } }) } : {}), params: { model, height: Math.round(haut * 20) / 20 } };
}

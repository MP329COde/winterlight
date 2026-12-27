// Des détections brutes (un masque par mot, par vue) à l'inventaire : un élément par objet réel, un seul type,
// ce qui le porte, ce qui le coupe, et les zones de la photo que rien n'explique encore. Module pur.
import { vasquesSansFlammes } from './feu.mjs';
import { aire, cadre, commun, compresser, contour, decompresser, iou, morceaux, union } from './masques.mjs';
import { gardeCorpsVitres, morceauxDeVerre, vitragesDePorte } from './vitrages.mjs';
import { rivesDeBalcon } from './rives.mjs';
import { sansRampes } from './marches.mjs';
import { prolongerPoteaux } from './montants.mjs';
import { abriter } from './verriere.mjs';
import { DEDUITS, INDICES_LIEU, parMot, parType, VOCABULAIRE } from './vocabulaire.mjs';

// Grounding DINO note plus bas que SAM 3 : à confiance égale, son seuil est plus bas.
const ECHELLE = { 'SAM 3': 1, 'Grounding DINO + SAM 2.1': .7 };

// Ligne de sortie d'un détoureur → détections retenues.
export function lireLigne(ligne, { taille: [w, h], outil }) {
  const voc = parMot.get(ligne.mot);
  if (!voc) return [];
  const echelle = ECHELLE[outil] ?? 1, entiere = !ligne.vue || (ligne.vue[2] - ligne.vue[0] >= w && ligne.vue[3] - ligne.vue[1] >= h);
  return ligne.elements.map(e => ({ mot: ligne.mot, type: voc.type, voc, score: Math.min(1, e.score / echelle), brut: e.score, pres: !entiere, outil, masque: { w, h, plages: e.plages } }))
    .filter(d => d.score >= voc.seuil && aire(d.masque) >= Math.max(12, w * h * 1.2e-5));
}

// Dedans ou dehors : ce que touchent le haut et le bas de l'image. Une vue par la fenêtre ne trompe pas,
// car le plafond ou le plancher occupe encore les bords.
export function lireLieu(detections, w, h) {
  const poids = { dedans: 0, dehors: 0 }, camp = d => INDICES_LIEU.dedans.includes(d.mot) ? 'dedans' : INDICES_LIEU.dehors.includes(d.mot) ? 'dehors' : null;
  const votes = detections.filter(camp);
  for (const d of votes) {
    // La même forme prise pour un plafond et pour un ciel : seule la réponse la plus sûre compte. « house » ne
    // vote pas : de l'intérieur, toute la pièce est une maison ; il ne sert qu'à écarter une réponse plus faible.
    if (d.mot === 'house' || votes.some(o => camp(o) !== camp(d) && o.brut > d.brut && iou(o.masque, d.masque) > .6)) continue;
    const lieu = camp(d);
    const bits = decompresser(d.masque); let bord = 0;
    for (let x = 0; x < w; x++) bord += bits[x + w * 2] + bits[x + w * (h - 3)];
    poids[lieu] += d.score * (bord / w + 1.5 * aire(d.masque) / (w * h));
  }
  const total = poids.dedans + poids.dehors;
  return { lieu: poids.dedans > poids.dehors ? 'dedans' : 'dehors', confiance: total ? Math.abs(poids.dedans - poids.dehors) / total : 0, poids };
}

// La photo est prise d'une pièce quand le paysage tient tout entier dans de grandes fenêtres : dehors, le ciel déborde
// des vitres d'une façade. Lu sur l'inventaire, car les fenêtres ne sont pas cherchées avec les indices du lieu.
const PAYSAGE = new Set(['ciel', 'relief', 'neige au sol', 'terrain', 'eau']), VITRES = new Set(['fenêtre', 'porte vitrée']);
export function vuParLaBaie({ elements, masques }) {
  const vitres = elements.filter(e => VITRES.has(e.type)).map(e => masques[e.id]), ciel = elements.filter(e => e.type === 'ciel').map(e => masques[e.id]);
  if (!vitres.length || !ciel.length) return false;
  const { w, h } = vitres[0], dans = new Uint8Array(w * h);
  // Le cadre d'une vitre, pas son seul contour : un sapin devant le carreau le troue.
  for (const m of vitres) { const [x0, y0, x1, y1] = cadre(m); for (let y = y0; y < y1; y++) dans.fill(1, y * w + x0, y * w + x1); }
  const part = liste => { let n = 0, k = 0; for (const m of liste) for (let i = 0; i < m.plages.length; i += 2) for (let p = m.plages[i], f = p + m.plages[i + 1]; p < f; p++) { n++; k += dans[p]; } return n ? k / n : 0; };
  const couvert = dans.reduce((a, v) => a + v, 0) / (w * h), paysage = elements.filter(e => PAYSAGE.has(e.type)).map(e => masques[e.id]);
  return couvert > .3 && part(ciel) > .9 && part(paysage) > .85;
}

// Ce qui se voit dans le cadre des vitres : peut-être dehors (le relief tranche quand le mur de la baie est posé, voir modele/baie-vue).
const TRAVERSE = new Set(['poutre', 'poteau', 'garde-corps', 'chaise', 'fauteuil']);
export function parLaBaie({ elements, masques }) {
  if (!vuParLaBaie({ elements, masques })) return;
  const vitres = elements.filter(e => VITRES.has(e.type)).map(e => masques[e.id]), { w, h } = vitres[0], dans = new Uint8Array(w * h);
  for (const m of vitres) { const [x0, y0, x1, y1] = cadre(m); for (let y = y0; y < y1; y++) dans.fill(1, y * w + x0, y * w + x1); }
  for (const e of elements) {
    if (!TRAVERSE.has(e.type)) continue;
    const [x0, y0, x1, y1] = cadre(masques[e.id]); let n = 0, k = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { n++; k += dans[y * w + x]; }
    if (k >= .6 * n) e.par_la_baie = true; // un montant passe devant : le reste suffit
  }
}

// Deux noms pour un seul objet (porche et terrasse, souche et poteau, conduit et poteau) : même contour, un seul élément, sous le nom le plus sûr et avec le contour le plus complet. Rend ceux à retirer.
const SYNONYMES = [['terrasse', 'porche', 'ponton'], ['poteau', 'souche'], ['poteau', 'conduit']];
export function synonymes(elements) {
  const retires = new Set(), tri = [...elements].sort((a, b) => b.score - a.score);
  tri.forEach((a, i) => { if (retires.has(a)) return; for (const b of tri.slice(i + 1)) { if (retires.has(b) || a.type === b.type || !SYNONYMES.some(s => s.includes(a.type) && s.includes(b.type))) continue; const c = commun(a.masque, b.masque); if (c / (aire(a.masque) + aire(b.masque) - c) <= .75) continue; retires.add(b); if (aire(b.masque) > aire(a.masque)) { a.masque = b.masque; a.aire = aire(b.masque); } } });
  return [...retires];
}

// Le contour d'un plancher englobe souvent l'escalier qui y mène : ses marches ne sont pas le plancher.
export function sansEscalier(elements) {
  for (const e of elements) if (['terrasse', 'porche'].includes(e.type)) for (const m of elements) if (m.type === 'escalier') { const c = commun(e.masque, m.masque); if (c < .3 * aire(m.masque) || c > .6 * aire(e.masque)) continue; e.masque = moins(e.masque, m.masque); }
}

// Depuis une pièce, un poteau dont le pied donne sur la neige, l'eau ou l'herbe est dehors, vu par la vitre ; un montant de baie a un seuil ou un meuble sous lui.
const TERRAINS = new Set(['neige au sol', 'terrain', 'eau', 'herbe', 'chemin']);
export function poteauxDehors(elements) {
  const zones = elements.filter(e => TERRAINS.has(e.type)).map(e => decompresser(e.masque)); if (!zones.length) return;
  for (const e of elements) if (e.type === 'poteau') { const { w, h } = e.masque, [x0, , x1, y1] = cadre(e.masque), y = Math.round(y1 + .006 * h), u = Math.round((x0 + x1) / 2); if (y < h && zones.some(z => z[y * w + u])) e.travers = true; }
}

// Un « poteau » au bout d'un tas de bûches, pas plus haut que lui, est l'arceau de métal qui le retient.
export function arceaux(elements) {
  for (const e of elements) if (e.type === 'poteau') { const [a, b, c, d] = cadre(e.masque), t = elements.find(o => { if (o.type !== 'bûches') return false; const [x0, y0, x1, y1] = cadre(o.masque), l = x1 - x0, h = y1 - y0; return c - a < .35 * l && a > x0 - .15 * l && c < x1 + .15 * l && b > y0 - .3 * h && d < y1 + .15 * h && d - b > .5 * h; }); if (t) { e.type = 'porte-bûches'; e.voc = parType('porte-bûches'); delete e.variante; } }
}

// Une « porte » contenue dans un meuble, et plus petite que lui, est un de ses battants : le meuble en retient le nombre. Rend celles à retirer.
const A_BATTANTS = new Set(['meuble de cuisine', 'buffet', 'bibliothèque', 'réfrigérateur', 'îlot de cuisine']);
export function battants(elements) {
  const retires = [], meubles = elements.filter(e => A_BATTANTS.has(e.type));
  for (const e of elements.filter(e => e.type === 'porte')) { const A = aire(e.masque), o = meubles.find(o => A < .8 * aire(o.masque) && commun(e.masque, o.masque) > .85 * A); if (o) { o.battants = (o.battants ?? 0) + 1; retires.push(e); } }
  return retires;
}

// Le trou où brûle le feu est souvent lu comme une seconde cheminée : une cheminée tenant dans le cadre d'une plus grande est la même. Rend celles à retirer.
export function foyers(elements) {
  const retires = [], tri = elements.filter(e => e.type === 'cheminée').sort((a, b) => aire(b.masque) - aire(a.masque));
  for (const b of tri.slice(1)) { const [x0, y0, x1, y1] = cadre(b.masque), a = tri.find(a => { if (a === b || retires.includes(a)) return false; const [u0, v0, u1, v1] = cadre(a.masque), l = Math.max(0, Math.min(x1, u1) - Math.max(x0, u0)), h = Math.max(0, Math.min(y1, v1) - Math.max(y0, v0)); return l * h > .8 * (x1 - x0) * (y1 - y0); }); if (a) { a.masque = union(a.masque, b.masque); a.aire = aire(a.masque); retires.push(b); } }
  return retires;
}

// Les pierres d'une cheminée, détourées une à une, sont lues comme des rochers : elles en font partie. Rend celles à retirer.
export function pierresDeCheminee(elements) {
  const conduits = elements.filter(e => /^(cheminée|cheminée de toit|conduit)$/.test(e.type)).map(e => cadre(e.masque));
  return elements.filter(e => e.type === 'rocher' && (([x0, y0, x1, y1]) => conduits.some(([u0, v0, u1, v1]) => Math.max(0, Math.min(x1, u1 + 2) - Math.max(x0, u0 - 2)) * Math.max(0, Math.min(y1, v1 + 2) - Math.max(y0, v0 - 2)) > .8 * (x1 - x0) * (y1 - y0)))(cadre(e.masque)));
}

// La flamme d'une bougie n'est pas un feu ; un feu lu en plusieurs langues de flamme dans le même âtre n'en fait qu'un. Rend ceux à retirer.
const ATRES = new Set(['cheminée', 'poêle', 'brasero', 'feu de camp']);
export function flammeches(elements) {
  const retires = [], tient = (a, b, marge = 0) => { const [x0, y0, x1, y1] = cadre(a.masque), [u0, v0, u1, v1] = cadre(b.masque), x = (x0 + x1) / 2, y = (y0 + y1) / 2, l = (u1 - u0) * marge; return x >= u0 - l && x <= u1 + l && y >= v0 - l && y <= v1; };
  const bougies = elements.filter(e => e.type === 'bougie'), atres = elements.filter(e => ATRES.has(e.type)), gardes = new Map();
  for (const f of elements.filter(e => e.type === 'flammes').sort((a, b) => aire(b.masque) - aire(a.masque))) {
    const atre = atres.find(a => tient(f, a)), petite = aire(f.masque) < f.masque.w * f.masque.h * .0005;
    if (bougies.some(b => tient(f, b, .5)) || !atre && petite) { retires.push(f); continue; }
    const grande = atre && gardes.get(atre); if (grande) { grande.masque = union(grande.masque, f.masque); grande.aire = aire(grande.masque); retires.push(f); } else if (atre) gardes.set(atre, f);
  }
  return retires;
}

// Un même objet vu deux fois : on garde le contour le plus sûr. Un masque qui en réunit plusieurs du même
// type (tout un groupe de coussins, une baie et ses vitres) est écarté, sauf pour une baie, qui reste le parent.
function dedoublonner(liste) {
  const tri = liste.slice().sort((a, b) => b.score + (b.pres ? .03 : 0) - a.score - (a.pres ? .03 : 0)), gardes = [];
  for (const d of tri) {
    d.aire = aire(d.masque);
    const double = gardes.find(g => { const c = commun(g.masque, d.masque); return c / (g.aire + d.aire - c) > .55 || (c / Math.min(g.aire, d.aire) > .85 && Math.min(g.aire, d.aire) / Math.max(g.aire, d.aire) > (d.voc.famille === 'ouverture' ? .75 : .45)); });
    if (double) { double.vues = (double.vues ?? 1) + 1; continue; }
    gardes.push(d);
  }
  const out = [], fragments = new Set();
  for (const d of gardes) {
    const dedans = gardes.filter(g => g !== d && g.aire < d.aire * .6 && commun(g.masque, d.masque) > g.aire * .8);
    const couvert = dedans.reduce((s, g) => s + commun(g.masque, d.masque), 0) / d.aire;
    if (dedans.length >= 2 && couvert > .35) {
      if (d.voc.famille !== 'ouverture') continue;
      dedans.forEach(g => { g.parent = d; });
    } else if (dedans.length && d.voc.famille !== 'ouverture' && dedans.some(g => g.score > d.score)) {
      // Un fragment mieux noté que le tout : les deux restent, le tout porte le fragment.
      dedans.forEach(g => { g.parent ??= d; });
    } else if (dedans.length === 1 && FRAGMENTE.has(d.voc.famille)) fragments.add(dedans[0]);
    out.push(d);
  }
  return out.filter(d => !fragments.has(d));
}
// Un seul morceau moins sûr à l'intérieur d'un objet du même type : c'est une partie de cet objet, pas un second.
const FRAGMENTE = new Set(['mobilier', 'cuisine', 'feu']);

const moins = (a, b) => { const x = decompresser(a), y = decompresser(b); for (let i = 0; i < x.length; i++) if (y[i]) x[i] = 0; return compresser(x, a.w, a.h); };
const derive = (e, type, masque, plus = {}) => ({ ...e, type, voc: parType(type), masque, aire: aire(masque), autres: undefined, parent: undefined, ...plus });

// Un même vantail détouré deux fois, son cadre par-ci, sa vitre par-là : les masques diffèrent mais les boîtes coïncident. La détection la plus sûre reste.
export function vantauxDoubles(elements) {
  const retires = new Set(), l = elements.filter(e => e.type === 'porte vitrée').sort((a, b) => b.score - a.score).map(e => [e, cadre(e.masque)]);
  l.forEach(([a, p], i) => { if (retires.has(a)) return; for (const [b, q] of l.slice(i + 1)) { const c = Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1])), u = (p[2] - p[0]) * (p[3] - p[1]) + (q[2] - q[0]) * (q[3] - q[1]) - c; if (u > 0 && c / u > .9) retires.add(b); } });
  return retires;
}

// Ce qu'un détecteur nomme d'un bloc et qui se construit en plusieurs pièces.
function decouper(elements) {
  const out = [];
  const doubles = vantauxDoubles(elements);
  for (const e of elements) {
    if (doubles.has(e)) continue;
    if (e.type === 'cheminée' && elements.some(p => p.type === 'poêle' && commun(p.masque, e.masque) > e.aire * .8)) continue;
    if (e.type === 'porte vitrée') {
      // Une porte pleine entre deux vitres fixes : la porte reste, chaque vitre latérale devient une fenêtre.
      const porte = elements.find(p => p.type === 'porte' && p.aire > e.aire * .3 && p.aire < e.aire * .9 && commun(p.masque, e.masque) > p.aire * .85);
      const vitres = porte ? morceaux(moins(e.masque, porte.masque), e.aire * .06).filter(m => { const [x0, y0, x1, y1] = cadre(m), [a, , c] = cadre(porte.masque), x = (x0 + x1) / 2; return (x < a || x > c) && aire(m) > (x1 - x0) * (y1 - y0) * .45; }) : []; // au milieu de la porte, c'est sa couronne
      if (porte && !vitres.length && elements.some(f => f.variante === 'latérale' && commun(f.masque, e.masque) > f.aire * .5)) continue;
      if (vitres.length) { out.push(...vitres.map(m => derive(e, 'fenêtre', m, { variante: 'latérale', score: porte.score }))); continue; }
    }
    if (e.type === 'poêle') {
      const coupe = conduitDe(e.masque);
      if (coupe) { const corps = derive(e, 'poêle', coupe.corps, { autres: e.autres }); out.push(corps, derive(e, 'conduit', coupe.conduit, { parent: corps })); for (const f of elements) if (f.parent === e) f.parent = corps; continue; }
    }
    out.push(e);
  }
  return out;
}
// Le conduit : la partie haute, nettement plus étroite que le foyer, sur au moins un cinquième de la hauteur.
function conduitDe(masque) {
  const { w, h, plages } = masque, largeur = new Uint32Array(h), [, y0, , y1] = cadre(masque);
  for (let k = 0; k < plages.length; k += 2) for (let i = plages[k], f = i + plages[k + 1]; i < f;) { const y = Math.floor(i / w), n = Math.min(f, (y + 1) * w) - i; largeur[y] += n; i += n; }
  const max = [...largeur.slice(y0, y1)].sort((a, b) => b - a)[Math.floor((y1 - y0) * .05)];
  let y = y0; while (y < y1 && largeur[y] < max * .55) y++;
  if (y - y0 < (y1 - y0) * .2 || y1 - y < (y1 - y0) * .15) return null;
  const haut = decompresser(masque), bas = haut.slice(); haut.fill(0, y * w); bas.fill(0, 0, y * w);
  return { conduit: compresser(haut, w, h), corps: compresser(bas, w, h) };
}

const RIVAUX = new Set(['mobilier', 'cuisine', 'lumière', 'feu', 'objet', 'décor', 'textile', 'végétation', 'ouverture']);
// Deux types pour la même forme : le mieux noté l'emporte, l'autre reste noté comme possibilité.
function departager(liste) {
  const tri = liste.slice().sort((a, b) => b.score - a.score), gardes = [];
  for (const d of tri) {
    const rival = RIVAUX.has(d.voc.famille) && gardes.find(g => g.type !== d.type && RIVAUX.has(g.voc.famille) && iou(g.masque, d.masque) > .65);
    if (rival) { (rival.autres ??= []).push({ type: d.type, confiance: arrondi(d.score, 2) }); if (d.voc.famille === rival.voc.famille) rival.score = Math.max(rival.score, d.score); remplacer(tri, d, rival); continue; }
    gardes.push(d);
  }
  return gardes;
}
function remplacer(liste, ancien, nouveau) { for (const d of liste) if (d.parent === ancien) d.parent = nouveau === d ? undefined : nouveau; }
const arrondi = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n;

// Qui est devant : à chaque pixel, le plus petit élément qui le couvre ; les zones passent en dernier.
const RANG = { zone: 3, structure: 2 };
function empiler(elements, w, h) {
  const carte = new Int32Array(w * h).fill(-1);
  elements.map((e, i) => ({ e, i })).sort((a, b) => (RANG[b.e.voc.famille] ?? 1) - (RANG[a.e.voc.famille] ?? 1) || b.e.aire - a.e.aire)
    .forEach(({ e, i }) => { const { plages } = e.masque; for (let k = 0; k < plages.length; k += 2) carte.fill(i, plages[k], plages[k] + plages[k + 1]); });
  return carte;
}

const POSE = new Set(['mobilier', 'cuisine', 'feu', 'objet', 'décor', 'textile', 'végétation', 'lumière', 'vivant']);
const SUSPENDU = new Set(['spot', 'suspension', 'lustre', 'applique', 'guirlande', 'guirlande lumineuse', 'couronne', 'cadre', 'miroir', 'horloge', 'étagère', 'hotte', 'rideau']);
// Ce qui peut porter un objet. Un autre voisin (un toit sous un arbre, une guirlande) ne le porte pas : il le cache.
const PORTE = new Set(['sol', 'terrain', 'neige au sol', 'herbe', 'chemin', 'eau', 'tapis', 'terrasse', 'balcon', 'porche', 'escalier', 'mezzanine', 'ponton', 'muret', 'panier', 'plateau', 'livre', 'plan de travail', 'souche', 'rocher', 'cheminée', 'poêle', 'brasero', 'garde-corps']);
const SOL = new Set(['sol', 'terrain', 'neige au sol', 'herbe', 'chemin', 'terrasse', 'eau']);
// Un meuble, un poêle ou un sapin tient au sol : un objet devant lui le cache, il ne le porte pas.
const PLANCHER = new Set([...SOL, 'tapis', 'balcon', 'porche', 'mezzanine', 'ponton', 'escalier']), ASSISE = new Set(['canapé', 'fauteuil', 'chaise', 'banc', 'lit', 'tabouret', 'fauteuil de jardin']);
const porteur = (e, s) => e.voc.famille === 'mobilier' || e.type === 'poêle' || e.type === 'sapin décoré' || e.type === 'îlot de cuisine' ? PLANCHER.has(s.type) : e.voc.famille === 'végétation' && e.type !== 'plante en pot' && e.type !== 'sapin décoré' ? SOL.has(s.type) : PORTE.has(s.type) || s.voc.famille === 'mobilier' || s.voc.famille === 'cuisine';
// Ce qui touche l'élément : juste dessous s'il est posé, tout autour s'il est accroché.
function voisin(elements, carte, i, w, h, dessous) {
  const e = elements[i], bits = decompresser(e.masque), votes = new Map(), saut = Math.max(2, Math.round(h * .006));
  const voter = j => { if (j >= 0 && j < w * h && !bits[j] && carte[j] >= 0 && carte[j] !== i) votes.set(carte[j], (votes.get(carte[j]) ?? 0) + 1); };
  const [x0, y0, x1, y1] = cadre(e.masque), limite = y1 - (y1 - y0) * .35;
  for (let x = x0; x < x1; x++) for (let y = y1 - 1; y >= y0; y--) if (bits[y * w + x]) { if (!dessous || y >= limite) for (const s of [1, 2]) voter((y + saut * s) * w + x); break; }
  if (!dessous) for (let y = y0; y < y1; y++) { for (const s of [1, 2]) { if (x0 - saut * s >= 0) voter(y * w + x0 - saut * s); if (x1 + saut * s < w) voter(y * w + x1 + saut * s); } }
  if (!dessous) for (let x = x0; x < x1; x++) for (const s of [1, 2]) voter((y0 - saut * s) * w + x);
  const ordre = [...votes].filter(([j]) => elements[j].parent !== e && elements[j].type !== e.type && elements[j].voc.famille !== 'textile' | elements[j].type === 'tapis').sort((a, b) => b[1] - a[1]);
  return ordre;
}
// Un coussin ou un plaid tient à l'assise qui l'entoure, même quand un autre coussin les sépare.
function assise(e, elements) {
  const [x0, y0, x1, y1] = cadre(e.masque), { w, h } = e.masque, mx = (x1 - x0) * .35, my = (y1 - y0) * .5, note = new Map();
  elements.forEach((s, j) => {
    if (!ASSISE.has(s.type)) return;
    const { plages } = s.masque; let n = 0;
    for (let k = 0; k < plages.length; k += 2) { const y = Math.floor(plages[k] / w), a = plages[k] % w; if (y >= y0 - my * .3 && y < Math.min(h, y1 + my)) n += Math.max(0, Math.min(a + plages[k + 1], x1 + mx) - Math.max(a, x0 - mx)); }
    if (n > e.aire * .08) note.set(j, n);
  });
  return [...note].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
// Au milieu de l'eau, un caillou plus clair qu'elle est un bloc de glace. S'il y a de la neige, un bloc un peu
// ombré compte aussi ; un caillou nettement sombre reste un rocher.
function surGlace(e, elements, photo) {
  const eau = elements.find(z => z.type === 'eau'); if (!eau) return false;
  const neige = elements.find(z => z.type === 'neige au sol');
  const { width: w, height: h } = photo, [x0, y0, x1, y1] = cadre(e.masque), dans = decompresser(e.masque), lac = decompresser(neige ? union(eau.masque, neige.masque) : eau.masque), seuil = neige ? .75 : 1.04, m = Math.max(4, Math.round((x1 - x0) * .6)), clair = i => photo.data[3 * i] * .3 + photo.data[3 * i + 1] * .59 + photo.data[3 * i + 2] * .11;
  let tour = 0, mouille = 0, autour = 0, dedans = 0, n = 0;
  for (let y = Math.max(0, y0 - m); y < Math.min(h, y1 + m); y++) for (let x = Math.max(0, x0 - m); x < Math.min(w, x1 + m); x++) { const i = y * w + x; if (dans[i]) { dedans += clair(i); n++; } else { tour++; if (lac[i]) { mouille++; autour += clair(i); } } }
  return mouille > tour * .8 && dedans / n > autour / mouille * seuil;
}

// Posé sur un plancher (terrasse, porche, balcon) ? Un rocher n'y a rien à faire : la seconde lecture est la bonne.
function surPlancher(e, elements) {
  const { w, h } = e.masque, [x0, , x1, y1] = cadre(e.masque), sols = elements.filter(z => ['terrasse', 'porche', 'balcon'].includes(z.type)).map(z => decompresser(z.masque)); let n = 0, t = 0;
  for (let x = Math.floor(x0 + (x1 - x0) * .2); x < x0 + (x1 - x0) * .8; x++) { t++; if (sols.some(s => [-2, 1, 3, 6].some(d => y1 + d >= 0 && y1 + d < h && s[(y1 + d) * w + x]))) n++; } return n > t * .5;
}
// Une « plante en pot » en cône et piquée de lumières chaudes est un petit sapin de Noël.
function petitSapin(masque, photo) {
  const { w, plages } = masque, [, y0, , y1] = cadre(masque), larg = new Float64Array(y1 - y0); let n = 0, chaud = 0;
  for (let k = 0; k < plages.length; k += 2) for (let i = plages[k]; i < plages[k] + plages[k + 1]; i++) { const [r, g, b] = [photo.data[3 * i], photo.data[3 * i + 1], photo.data[3 * i + 2]]; n++; larg[Math.floor(i / w) - y0]++; if (r > 190 && g > 130 && r - b > 60) chaud++; }
  if (n < 200 || chaud < n * .01) return false; const l = [.1, .3, .5, .7].map(q => larg[Math.floor((y1 - y0) * q)]), max = Math.max(...l);
  return l[0] <= max * .45 && Math.max(l[2], l[3]) === max;
}
// Une rangée de petits « spots » le long d'une guirlande lumineuse : ce sont ses ampoules. Elles lui reviennent.
function ampoules(elements) {
  for (const g of elements.filter(e => e.type === 'guirlande lumineuse')) {
    const { w, h } = g.masque, bits = decompresser(g.masque), rangee = elements.filter(e => {
      if (e.type !== 'spot') return false; const [x0, y0, x1, y1] = cadre(e.masque), r = Math.ceil((y1 - y0) * 1.5);
      for (let y = Math.max(0, y0 - r); y < Math.min(h, y1 + r); y++) for (let x = x0; x < x1; x++) if (bits[y * w + x]) return true;
      return false;
    });
    if (rangee.length < 3) continue;
    for (const e of rangee) { g.masque = union(g.masque, e.masque); elements.splice(elements.indexOf(e), 1); remplacer(elements, e, g); }
    g.aire = aire(g.masque);
  }
}

const GROUPE = new Set(['cadeau', 'coussin', 'bougie', 'livre']);
const DEHORS_VU = new Set(['zone', 'végétation']), DEVANT = new Set(['guirlande', 'guirlande lumineuse', 'couronne', 'garde-corps', 'poteau', 'sapin décoré', 'plante en pot', 'rideau']);
const mediane = v => { v.sort((a, b) => a - b); return v[v.length >> 1]; };
// Meubles de bois : leur couleur se lit sans les ombres du dessous ni les reflets, et sans les objets gris posés dessus.
const MEUBLES = new Set(['table', 'table basse', 'table à manger', 'table d’appoint', 'table de jardin', 'chaise', 'tabouret', 'banc', 'buffet', 'bureau', 'bibliothèque', 'étagère', 'meuble de cuisine', 'îlot de cuisine']);
// Pour un meuble, une bande de clarté (p25 à p90) écarte ombres et bougies ; les pixels gris ne comptent que s'il en reste assez d'autres.
export function teinte(masque, photo, type) {
  const n = aire(masque), pas = Math.max(1, Math.floor(n / 4000)), px = [];
  for (let k = 0, vu = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) if (vu++ % pas === 0) px.push([photo.data[3 * i], photo.data[3 * i + 1], photo.data[3 * i + 2]]);
  let garde = px;
  if (MEUBLES.has(type)) {
    const clarte = p => .3 * p[0] + .59 * p[1] + .11 * p[2];
    garde = px.filter(p => Math.max(...p) - Math.min(...p) >= 40); if (garde.length < .3 * px.length) garde = px;
    const tries = garde.map(clarte).sort((a, b) => a - b), bas = tries[Math.floor(tries.length * .25)], haut = tries[Math.floor(tries.length * .9)];
    const bande = garde.filter(p => clarte(p) >= bas && clarte(p) <= haut); if (bande.length >= 20) garde = bande;
  }
  return '#' + [0, 1, 2].map(j => mediane(garde.map(p => p[j])).toString(16).padStart(2, '0')).join('');
}

// profondeur : { width, height, depth } facultative, distances relatives.
// lieu : si connu, ce qui appartient à l'autre côté des vitres n'est gardé que s'il est vu à travers l'une d'elles.
const dansCadre = (a, b) => { const p = cadre(a), q = cadre(b); return p[0] >= q[0] && p[1] >= q[1] && p[2] <= q[2] && p[3] <= q[3]; };
// Un lampadaire a son pied au sol. S'il est petit, tout entier devant un mur, et finit bien au-dessus du bas de ce mur, c'est une applique.
export function auMur(e, elements, hauteur) {
  if (!['lampadaire extérieur', 'lampadaire'].includes(e.type) || !e.cadre) return false; const [a, b, c, d] = e.cadre; if (d - b > hauteur * .06) return false;
  return elements.some(m => ['mur', 'maison'].includes(m.type) && m.cadre && a > m.cadre[0] && c < m.cadre[2] && b > m.cadre[1] && m.cadre[3] - d > Math.max(hauteur * .018, (m.cadre[3] - m.cadre[1]) * .2));
}
export function illumine(e) { const c = t => e.autres?.find(a => a.type === t)?.confiance ?? 0, d = c('sapin décoré'), s = e.confiance ?? e.score ?? 1; return d > .5 && (d >= s - .05 || d >= s - .1 && c('guirlande lumineuse') >= .5); }
// Une photo prise dehors peut montrer un intérieur ouvert (maison en coupe, mezzanine près d'une terrasse) : un
// canapé ou un lit bien reconnu, grand et hors de toute vitre, sous une charpente (deux poutres sûres) : ce n'est pas un
// salon de jardin. Les meubles et les poutres sont vrais.
const ABRITE = new Set(['mobilier', 'textile', 'décor', 'feu']);
export const abrite = voc => voc.ou === 'dedans' && (ABRITE.has(voc.famille) || voc.type === 'poutre');
export function interieurOuvert(detections, photo) {
  const { width: w, height: h } = photo, vitres = detections.filter(d => d.type === 'fenêtre' || d.type === 'porte vitrée').reduce((m, d) => m ? union(m, d.masque) : d.masque, null);
  const net = d => d.score >= .8 && !(vitres && commun(d.masque, vitres) > aire(d.masque) * .3);
  return detections.some(d => ['canapé', 'lit'].includes(d.type) && net(d) && aire(d.masque) > w * h * .008) && detections.filter(d => d.type === 'poutre' && net(d)).length >= 2;
}
export function inventorier(detections, photo, { profondeur = null, lieu = null } = {}) {
  const { width: w, height: h } = photo, parTypes = Map.groupBy(detections, d => d.type); let liste = [];
  for (const groupe of parTypes.values()) {
    if (!groupe[0].voc.un) { liste.push(...dedoublonner(groupe)); continue; }
    const tout = groupe.reduce((m, d) => m ? union(m, d.masque) : d.masque, null);
    liste.push({ ...groupe[0], masque: tout, aire: aire(tout), score: Math.max(...groupe.map(d => d.score)) });
  }
  liste = vitragesDePorte(liste, photo);
  const vitres = liste.filter(d => d.type === 'fenêtre' || d.type === 'porte vitrée').reduce((m, d) => m ? union(m, d.masque) : d.masque, null);
  const ouvert = lieu === 'dehors' && interieurOuvert(detections, photo);
  const ailleurs = d => lieu && d.voc.ou !== 'tous' && d.voc.ou !== lieu && !(ouvert && abrite(d.voc)), derriere = d => vitres && d.voc.famille !== 'ouverture' && commun(d.masque, vitres) > d.aire * .7;
  // Un arbre ou un objet qui a la forme de la maison entière, c'est la maison mal nommée.
  const maisons = liste.filter(d => d.type === 'maison'), confondu = d => RIVAUX.has(d.voc.famille) && maisons.some(m => iou(m.masque, d.masque) > .55);
  // Une cabane vue depuis son perron est aussi nommée « porche » : au contour de la maison entière, ce n'est pas un plancher, et il cacherait ses murs.
  const enveloppe = d => d.type === 'porche' && maisons.some(m => iou(m.masque, d.masque) > .85);
  if (lieu === 'dedans') liste = liste.map(d => d.type === 'muret' && !derriere(d) && d.aire > w * h * .01 ? { ...d, type: 'pan de pierre', voc: parType('pan de pierre') } : d);
  if (lieu === 'dehors') liste = abriter(liste);
  const elements = decouper(departager(liste.filter(d => (!ailleurs(d) || d.abrite || (derriere(d) && d.type !== 'maison')) && !(lieu !== 'dedans' && (confondu(d) || enveloppe(d))))));
  // Dans la neige, un arbre qui garde son feuillage est un persistant.
  if (elements.some(e => e.type === 'neige au sol')) for (const e of elements) if (e.type === 'feuillu') { e.type = 'conifère'; e.voc = parType(e.type); }
  // Dedans, un « conifère » qui n'est pas derrière une vitre est une décoration : pomme de pin, pendeloque ou petit sapin de table.
  // Un « muret » dans la pièce, et non derrière une vitre, est un parement de pierre : un manteau de cheminée, le plus souvent.
  if (lieu === 'dedans') for (const e of elements.filter(e => e.type === 'conifère' && !derriere(e))) { if (aire(e.masque) < photo.width * photo.height * .0015 || elements.some(s => s.type === 'sapin décoré' && dansCadre(e.masque, s.masque))) elements.splice(elements.indexOf(e), 1); else { e.type = 'sapin décoré'; e.voc = parType(e.type); } }
  for (const e of elements) if (e.type === 'rocher' && surGlace(e, elements, photo)) { e.type = 'bloc de glace'; e.voc = parType(e.type); }
  for (const e of elements) { const t = e.type === 'rocher' && surPlancher(e, elements) && e.autres?.filter(a => a.type !== 'rocher' && a.confiance >= .4 && parType(a.type)?.famille === 'objet').sort((a, b) => b.confiance - a.confiance)[0]; if (t) { e.type = t.type; e.voc = parType(e.type); } }
  ampoules(elements);
  for (const e of elements) if (e.type === 'plante en pot' && petitSapin(e.masque, photo)) { e.type = 'sapin décoré'; e.voc = parType(e.type); }
  // Un sapin illuminé porte les deux noms à égalité ; un sapin de forêt n'est « décoré » que de loin.
  for (const e of elements) if (e.type === 'conifère' && !derriere(e) && illumine(e)) { e.type = 'sapin décoré'; e.voc = parType(e.type); }
  plafondsSepares(elements); sansEscalier(elements);
  elements.forEach(e => { e.masque = nettoyer(e.masque, e.type); e.aire = aire(e.masque); });
  arceaux(elements); vasquesSansFlammes(elements); gardeCorpsVitres(elements, photo); if (lieu === 'dedans') poteauxDehors(elements); else { rivesDeBalcon(elements, photo); sansRampes(elements); prolongerPoteaux(elements, photo); }
  for (const e of [...morceauxDeVerre(elements), ...synonymes(elements), ...battants(elements), ...foyers(elements), ...flammeches(elements), ...pierresDeCheminee(elements)]) if (elements.includes(e)) elements.splice(elements.indexOf(e), 1);
  elements.forEach(e => { if (e.parent && !elements.includes(e.parent)) delete e.parent; });
  const rangs = [...VOCABULAIRE, ...DEDUITS].map(v => v.type);
  elements.forEach(e => { e.cadre = cadre(e.masque); });
  for (const e of elements) if (auMur(e, elements, h)) { e.type = 'applique'; e.voc = parType(e.type); }
  elements.sort((a, b) => rangs.indexOf(a.type) - rangs.indexOf(b.type) || a.cadre[0] - b.cadre[0]);
  const compte = {}; for (const e of elements) { compte[e.type] = (compte[e.type] ?? 0) + 1; e.id = `${e.type.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z]+/g, '-').toLowerCase()}-${compte[e.type]}`; }
  const carte = empiler(elements, w, h), visibles = new Uint32Array(elements.length);
  for (const i of carte) if (i >= 0) visibles[i]++;
  const mille = ([x, y]) => [arrondi(x / w * 1000), arrondi(y / h * 1000)];
  const sortie = elements.map((e, i) => {
    const [x0, y0, x1, y1] = e.cadre, accroche = SUSPENDU.has(e.type);
    const fixe = accroche || e.voc.famille === 'ouverture', ordre = fixe ? voisin(elements, carte, i, w, h, false) : POSE.has(e.voc.famille) ? voisin(elements, carte, i, w, h, true) : [], total = ordre.reduce((s, [, n]) => s + n, 0);
    const panier = ordre.length > 0 && elements[ordre[0][0]].type === 'panier', siege = !panier && (e.type === 'coussin' || e.type === 'plaid') ? assise(e, elements) : null;
    // Le premier voisin qui peut porter l'élément le porte, s'il compte vraiment ; un premier voisin qui ne peut pas porter le cache.
    const support = siege ?? (fixe ? ordre[0]?.[0] : ordre.find(([j, n]) => n >= total * .15 && porteur(e, elements[j]))?.[0]) ?? null;
    const cache = !fixe && siege === null && ordre.length && !porteur(e, elements[ordre[0][0]]) ? ordre[0][0] : null;
    const coupe = [x0 <= 1 && 'gauche', y0 <= 1 && 'haut', x1 >= w - 1 && 'droite', y1 >= h - 1 && 'bas'].filter(Boolean);
    return { id: e.id, type: e.type, famille: e.voc.famille, ...(e.variante ?? e.voc.variante ? { variante: e.variante ?? e.voc.variante } : {}), confiance: arrondi(e.score, 2), etat: 'mesuré', source: e.outil,
      boite: [...mille([x0, y0]), ...mille([x1, y1])], aire: arrondi(e.aire / (w * h) * 100, 3), couleur: teinte(e.masque, photo, e.type),
      ...(!e.abrite && derriere(e) && (ailleurs(e) || DEHORS_VU.has(e.voc.famille) || lieu === 'dehors') && !DEVANT.has(e.type) || e.travers ? { vu_par_vitre: true } : {}),
      ...(e.abrite ? { abrite: true } : {}), ...(e.battants > 1 ? { battants: e.battants } : {}), ...(e.avec_rampes ? { avec_rampes: { boite: [...mille(e.avec_rampes.cadre.slice(0, 2)), ...mille(e.avec_rampes.cadre.slice(2))], tete: mille([e.avec_rampes.tete, 0])[0] } } : {}), ...(e.parent ? { parent: e.parent.id } : {}), ...(support !== null ? { [fixe ? 'fixe_a' : 'pose_sur']: elements[support].id } : {}),
      ...(cache !== null ? { masque_par: elements[cache].id } : {}), ...(coupe.length ? { hors_champ: coupe } : {}), ...(e.autres ? { autres: e.autres } : {}),
      ...(profondeur ? { profondeur_relative: distance(e.masque, profondeur) } : {}), contour: contour(e.masque, 1.5).map(mille) };
  });
  // Un cadeau ou un coussin caché par ses voisins repose sur la même chose que le plus proche d'entre eux.
  for (const e of sortie) {
    if (e.pose_sur || !GROUPE.has(e.type)) continue;
    const c = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], [x, y] = c(e.boite), taille = Math.max(e.boite[2] - e.boite[0], e.boite[3] - e.boite[1]);
    const proche = sortie.filter(o => o.type === e.type && o.pose_sur && !o.support_deduit).map(o => ({ o, d: Math.hypot(c(o.boite)[0] - x, c(o.boite)[1] - y) })).sort((a, b) => a.d - b.d)[0];
    if (proche && proche.d < taille * 3) { e.pose_sur = proche.o.pose_sur; e.support_deduit = true; }
  }
  const vide = new Uint8Array(w * h); let reste = 0;
  for (let i = 0; i < carte.length; i++) if (carte[i] < 0) { vide[i] = 1; reste++; }
  const inexplique = morceaux(compresser(vide, w, h), w * h * .004).slice(0, 20).map(m => { const [x0, y0, x1, y1] = cadre(m); return { boite: [...mille([x0, y0]), ...mille([x1, y1])], part: arrondi(aire(m) / (w * h) * 100, 2), couleur: teinte(m, photo) }; });
  const masques = Object.fromEntries(elements.map(e => [e.id, e.masque]));
  if (lieu === 'dedans') parLaBaie({ elements: sortie, masques });
  return { elements: sortie, masques, couverture: 1 - reste / (w * h), inexplique };
}

// Une poutre sépare deux plafonds, mais le grand est parfois détouré avec le petit : chaque pixel revient au plus petit, qui est le plus précis.
export function plafondsSepares(elements) {
  const l = elements.filter(e => e.type === 'plafond').sort((a, b) => aire(b.masque) - aire(a.masque));
  for (const [i, grand] of l.entries()) for (const petit of l.slice(i + 1)) { if (commun(grand.masque, petit.masque) < .8 * aire(petit.masque)) continue; const reste = moins(grand.masque, petit.masque); if (aire(reste) > .3 * aire(grand.masque)) grand.masque = reste; }
}

// Les détoureurs laissent un liseré vide au bord de l'image et des miettes autour des formes.
const EPARS = new Set(['guirlande', 'guirlande lumineuse', 'forêt', 'neige au sol', 'eau', 'terrain', 'ciel', 'herbe', 'garde-corps', 'mur']);
function nettoyer(masque, type) {
  const { w, h } = masque, bits = decompresser(masque), L = Math.max(3, Math.round(Math.max(w, h) * .004));
  for (let y = 0; y < h; y++) { const r = y * w; if (bits[r + L]) bits.fill(1, r, r + L); if (bits[r + w - 1 - L]) bits.fill(1, r + w - L, r + w); }
  for (let x = 0; x < w; x++) { if (bits[L * w + x]) for (let y = 0; y < L; y++) bits[y * w + x] = 1; if (bits[(h - 1 - L) * w + x]) for (let y = h - L; y < h; y++) bits[y * w + x] = 1; }
  const tout = compresser(bits, w, h), m = morceaux(tout, 4);
  if (m.length < 2) return tout;
  // Un objet coupé en deux par un poteau garde ses deux moitiés ; seules les miettes partent.
  const seuil = aire(m[0]) * (EPARS.has(type) ? .002 : .06);
  return m.filter(x => aire(x) >= seuil).reduce((a, b) => union(a, b));
}

function distance(masque, { width, height, depth }) {
  const v = [];
  for (let gy = 0, k = 0; gy < height; gy++) for (let gx = 0; gx < width; gx++) {
    const i = Math.floor((gy + .5) / height * masque.h) * masque.w + Math.floor((gx + .5) / width * masque.w);
    while (k < masque.plages.length && masque.plages[k] + masque.plages[k + 1] <= i) k += 2;
    if (k < masque.plages.length && masque.plages[k] <= i) v.push(depth[gy * width + gx]);
  }
  return v.length ? arrondi(mediane(v), 3) : null;
}

// Ce que chaque pixel vaut pour la caméra : 1 bâti et meubles droits, 2 toit (horizontal ou en pente),
// 3 eau, sol, arbres. Ce qui est devant l'emporte.
export function carteBatie(inventaire, w, h) {
  const carte = new Uint8Array(w * h), poser = (filtre, v) => { for (const e of inventaire.elements) if (filtre(e, parType(e.type))) { const { plages } = inventaire.masques[e.id]; for (let k = 0; k < plages.length; k += 2) carte.fill(v, plages[k], plages[k] + plages[k + 1]); } };
  poser(e => e.famille === 'zone', 3);
  poser((e, voc) => voc.bati, 1);
  poser(e => e.type === 'toit', 2);
  poser(e => e.famille === 'végétation' && e.type !== 'forêt', 3);
  return { carte, w, h };
}

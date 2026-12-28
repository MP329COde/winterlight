// La scène au format de Winterlight : un élément nommé par objet, en mètres, modifiable dans l'éditeur.
// Types natifs d'abord ; sinon une forme simple ; sinon un petit fichier GLB pour ce seul objet. Module pur.
import { sousAmbiance } from '../modele/neige.mjs';
import { decompresser } from '../inventaire/masques.mjs';
import { creerVoute } from './voute.mjs';
import { etoffer, uvPlan } from './matieres.mjs';
import { plateau } from './plateau.mjs';
import { degrade, polir } from './poli.mjs';
import { couche, rgb } from '../modele/interieur.mjs';
import { viseur } from '../modele/nuage.mjs';
import { boiteDe, cylindre, pave, poser } from '../modele/formes.mjs';
import { lames, repere } from '../modele/lames.mjs';
import { voleeOuverte } from '../modele/volee.mjs';
import { nervures } from '../modele/nervures.mjs';
import { arbreVitre, cielVitres, foretDehors, mesurerVitres } from './dehors-vitres.mjs';
import { miroir, blancs, nuances, teinteMarches, noeudRouge, rougeoie, eclairer, eclat, enneigement, lisere, fond, givre } from './lumiere.mjs';
import { sousFace, vuDessous } from './sous-toit.mjs';
import { charpenteDeToit } from '../modele/chevrons-toit.mjs';
import { boisVu, couronnePendue, neigeEpaisse, poteauxEnneiges } from './enneige.mjs';
import { fentes, FENTES_MIN } from './fentes.mjs';
import { conifere, meuble } from './natifs.mjs';
import { port } from './port.mjs';
import { papierDuCadeau, paletteDuSapin } from './ornements.mjs';
import { compter, reglerChapelet, reglerFil, semerSapin, SURFACE } from './ampoules.mjs';
import { sapinEnneige } from './sapin-enneige.mjs';
import { FONDS } from '../modele/dehors.mjs';
import { plaquesNeige, teinteSansNeige } from './plaques.mjs';
import { abatJour, ampouleNue, suspendre } from './abat-jour.mjs';
import { barre, mainCourante } from '../modele/lineaires.mjs';
import { respecterLimites } from './limites.mjs';
import { charpenteDessous, rehausser } from './charpente-dessous.mjs';
import { coussinNeige, neigeSurLisse } from './coussin-neige.mjs';

const r3 = v => Math.round(v * 1000) / 1000, borne = (v, a, b) => r3(Math.min(b, Math.max(a, v)));
const lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2];
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

const hiver = (species, { h, graine }) => { const height = borne(h, .5, 9), k = Math.round(Math.max(1, h / height) * 1000) / 1000; return k > 3 ? null : { type: 'deciduous', ...(k > 1 ? { scale: [k, k, k] } : {}), params: { species, height, seed: graine % 1000 } }; };
// Types natifs dont les paramètres sont de vraies dimensions : { type, params, decale } à partir de l, h, p en mètres.
const NATIFS = {
  // Dehors, le pied de l'arbre de l'application disparaît sous la neige, et il ne porte des boules que si la photo en montre.
  'sapin décoré': ({ l, h, neige, rouge = true, palette }) => h <= 8 ? { type: 'tree', scale: [0, 1, 0].map(k => k || Math.round(Math.max(.7, Math.min(1.3, l / h / .56)) * 1000) / 1000), ...(neige ? { monte: -Math.min(.6, h * .11) } : {}), params: { height: borne(neige ? h + Math.min(.6, h * .11) : h, .4, 8), bulbs: Math.round(borne(h * (neige && !rouge ? 170 : 100), 80, 400)), snow: neige, ...(neige && !rouge ? { ornaments: false, lightColor: 'warm' } : rouge ? {} : { palette: 'nordic', lightColor: 'gold' }), ...(palette && !(neige && !rouge) ? { palette } : {}) } } : null,
  // Au-delà de 9 m, l'arbre de l'application est agrandi. Élancé, il a les rameaux fins d'un bouleau ; large, la ramure d'un chêne.
  'arbre nu': d => hiver(d.l < d.h * .6 ? 'birch' : 'oak', d),
  bouleau: d => hiver('birch', d),
  cadeau: ({ l, h, p, graine, papier }) => ({ type: 'gift', params: { width: borne(l, .05, 2), height: borne(h, .05, 2), depth: borne(p, .05, 2), paper: papier ?? graine % 4 } }),
  bougie: ({ l, h, couleur }) => ({ type: 'candle', params: { height: borne(h, .04, .8), radius: borne(l / 2, .01, .2), wax: hex(couleur) } }),
  // Des lanternes serrées se partagent la lueur : ensemble, elles n'éblouissent pas le mur derrière elles.
  lanterne: ({ h, voisines = 1, posee }) => ({ type: 'lantern', params: { height: borne(h, .15, 1.2), ...(voisines > 1 ? { glow: Math.max(.2, Math.round(20 / voisines ** .8) / 20) } : {}) } }),
  'bûches': ({ l, h, p, neige }) => ({ type: 'logpile', params: { width: borne(l, .3, 4), length: borne(p, .25, 1.5), rows: Math.max(1, Math.min(8, Math.round(h / .15))), snow: neige } }),
  // Vasque basse ou haute : le modèle « bowl » (bord à 0,80 × sa taille, diamètre 1,12) est ramené à la hauteur vue, flammes comprises.
  brasero: ({ l, h }) => { const size = borne(l / 1.12, .3, 1.5); return { type: 'brazier', scale: [1, borne(h / (.8 * size), .45, 1.3), 1], params: { style: 'bowl', size, glow: .6 } }; },
  // Le feu de l'application : flammes animées, bûches et lueur ; son diamètre vaut environ un mètre à taille 1.
  flammes: ({ l, h }) => ({ type: 'campfire', params: { size: borne(Math.min(l / 1.2, h / .9), .4, 2), benches: 0, kettle: false, snow: false } }),
  // verre : teinte de l'abat-jour allumé, vue sur la photo.
  // Suspendue : l'origine est l'accroche, l'abat-jour pend 0,94 m plus bas à taille 1.
  suspension: ({ l, couleur, verre }) => { const size = borne(l / .5, .5, 3); return { type: 'fixture', monte: .94 * size, params: { item: 'industrial', size, metal: couleur.reduce((a, b) => a + b) > 330 ? 'brass' : 'iron', light: '#ffc98a', ...(verre ? { shade: hex(verre) } : {}) } }; },
  // Accrochée par son centre ; son diamètre s'arrête au milieu du feuillage, qui dépasse d'un tiers. Vue de biais, seule sa hauteur est sûre. Le nœud n'est là que si la photo montre du rouge.
  couronne: ({ h, l, rouge, posee }) => posee ? { type: 'wreath', monte: .05, rotation: [-90, 0, 0], params: { diameter: borne(Math.round(l / 1.33 * 100) / 100, .2, 1), bow: false } } : ({ type: 'wreath', ...couronnePendue(h, l), params: { diameter: borne(Math.round(Math.min(h, l * 1.1) / 1.33 * 100) / 100, .2, 2), ...(rouge === false ? { bow: false } : {}) } })
};
const FORMES = { poutre: 'box', poteau: 'box', 'plan de travail': 'box', conduit: 'cylinder' };

// Points relatifs à une position au centre bas de la pièce ; un mur se lit dans le sens antihoraire depuis la caméra.
function centrer(points) { const k = [0, 1, 2].map(i => points.map(p => p[i])), o = [(Math.min(...k[0]) + Math.max(...k[0])) / 2, Math.min(...k[1]), (Math.min(...k[2]) + Math.max(...k[2])) / 2].map(r3); return { o, rel: l => l.map(p => p.map((v, i) => r3(v - o[i]))) }; }
// Le studio de Winterlight a son propre sol à y = 0 : un sol intérieur se pose 3 cm au-dessus pour ne pas s'y mêler.
const SOL = .03, brun = c => c[0] > c[2] * 1.25 && c[0] > 50, gris = c => Math.max(...c) - Math.min(...c) < 26;
// Matière d'une surface d'après son type et sa teinte : bois, enduit, pierre, laine ; rien si la photo ne permet pas de trancher.
// Une guirlande « lumineuse » épaisse et sombre entre ses ampoules a des branches de sapin ; un simple fil est fin, ou laisse voir ce qui est derrière.
export function verdure(photo, masque, rayon) {
  if (!masque || !(rayon > .09)) return false; let n = 0, sombre = 0;
  for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) { n++; if (photo.data[3 * i] + photo.data[3 * i + 1] + photo.data[3 * i + 2] < 225) sombre++; }
  return n > 0 && sombre / n >= .4;
}

// Graine tirée du nom : ajouter ou retirer un objet ne change pas l'allure des autres.
// Pièces en perspective derrière une vitre chaude (vue « room ») : canapé ou table à bougie. Les variantes avec sapin ou feu sont écartées : ceux de la photo sont déjà des objets.
// L'éclat suit la clarté vue sur la photo ; CLARTE = clarté moyenne d'une pièce à l'éclat 1, en lumière linéaire, exposition comprise.
const INTERIEURS = [6, 12, 16, 30], CLARTE = .1, lineaire = v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; };
export function interieurPeint(id, couleur) { const variant = INTERIEURS[graineDe(id) % INTERIEURS.length], [r, g, b] = couleur.map(lineaire); return { variant, glow: Math.round(borne((.3 * r + .59 * g + .11 * b) / CLARTE, .5, 4) * 20) / 20 }; }
// Verdure d'une guirlande : rameaux à l'épaisseur vue (rayon en mètres), assombris quand la photo la montre sombre.
export function rameaux(rayon, couleur) { const g = Math.round(borne((.3 * couleur[0] + .59 * couleur[1] + .11 * couleur[2]) * 2.2, 110, 255)); return { foliageSize: Math.round(borne(rayon / .13, .5, 1.2) * 20) / 20, foliageTint: hex([g, g, g]) }; }
// La pièce peinte, à l'éclat mesuré : au rendu, la clarté médiane d'un vitrage vaut à peu près son éclat fois ECLAT. Trop fort, il sature en aplat.
const ECLAT = .12;
export function vitragePeint(id, clarte) { return { variant: INTERIEURS[graineDe(id) % INTERIEURS.length], glow: Math.round(borne(clarte / ECLAT, .35, 3) * 20) / 20 }; }
// Le carreau c d'une baie de contour q (bas gauche… dans l'ordre du contour) : ses quatre coins, rabattus sous le haut et sur le bas de la baie,
// rendus dans l'ordre bas gauche, bas droit, haut droit, haut gauche (u croissant).
export function decouper(q, { u0, u1, y0, y1 }) {
  const bouts = u => { const l = []; q.forEach(([a, b], i) => { const [c, d] = q[(i + 1) % q.length]; if (Math.abs(c - a) > 1e-9 && u >= Math.min(a, c) - 1e-9 && u <= Math.max(a, c) + 1e-9) l.push(b + (d - b) * (u - a) / (c - a)); }); return l.length ? [Math.min(...l), Math.max(...l)] : [y0, y1]; };
  // Sous une pente, le carreau s'arrête où le haut de la baie rejoint son bas ; entièrement au-dessus, il n'existe pas.
  const jour = u => { const [bas, haut] = bouts(u); return Math.min(y1, haut) - Math.max(y0, bas); }, h = jour(u0), k = jour(u1); if (h < .03 && k < .03) return null;
  const [a, b] = [h < 0 ? u0 + (u1 - u0) * -h / (k - h) : u0, k < 0 ? u1 - (u1 - u0) * -k / (h - k) : u1];
  const [g, d] = [a, b].map(u => { const [bas, haut] = bouts(u), y = Math.max(y0, bas); return [y, Math.max(y + .01, Math.min(y1, haut))]; });
  return [[a, g[0]], [b, d[0]], [b, d[1]], [a, g[1]]];
}
export const graineDe = nom => [...nom].reduce((g, c) => (g * 31 + c.charCodeAt(0)) % 9973, 7);

// Un plafond n'est éclairé que par la lumière renvoyée par le sol et les murs, que le rendu ne calcule pas : sa matière est éclaircie d'autant.
const REBOND = 1.2;
// Un mur d'intérieur clair et peu saturé est peint, enduit ou carrelé : la lampe le jaunit, mais le bois est bien plus sombre et plus saturé
// (bois mesuré entre .63 et .72 de saturation, murs clairs entre .34 et .45). c : teinte lue sur la photo, avant toute correction.
export function murClair(c) { const M = Math.max(...c); return M > 150 && (M - Math.min(...c)) / M < .54; }
export function matiere(type, c, dedans) {
  if (type === 'tapis') return ['fabric', 6]; if (type === 'neige au sol') return ['snow', 6];
  if (type === 'plafond') return brun(c) ? ['planks', 1] : ['plaster', 1];
  if (type === 'mur') return brun(c) ? ['planks', .5] : gris(c) && dedans ? ['plaster', 1] : ['none', 1];
  // Le seuil suit la clarté : un parquet sombre a un écart rouge - bleu faible en valeur mais fort en proportion.
  if (type === 'sol') return brun(c) && c[0] - c[2] > Math.min(60, .45 * c[0]) ? ['planks', 1] : ['plaster', 2];
  if (['terrasse', 'porche', 'balcon', 'ponton', 'mezzanine'].includes(type)) return ['planks', 1];
  return ['none', 1];
}
// La teinte d'un bois : dehors, entre sa médiane et sa part éclairée, car le soir assombrit les façades. Dedans, sa médiane
// seule : la photo porte déjà la lumière des lampes, que le rendu ajoute une seconde fois.
export const teinteBois = (mediane, eclairee, dehors) => dehors ? mediane.map((v, k) => (v + eclairee[k]) / 2) : mediane;
// Une lampe chaude ou le ciel teintent une façade : on borne sa saturation sans changer sa clarté.
export function calmer(c, max) { const M = Math.max(...c), n = Math.min(...c), s = M ? (M - n) / M : 0; if (s <= max) return c; const g = .3 * c[0] + .59 * c[1] + .11 * c[2], k = max / s; return c.map(v => g + (v - g) * k); }
// Haut d'un profil de mur (contour u, y) à l'abscisse u.
const sommet = (q, u) => Math.max(...q.flatMap((p, i) => { const r = q[(i + 1) % q.length]; return Math.abs(r[0] - p[0]) > 1e-9 && u >= Math.min(p[0], r[0]) - 1e-9 && u <= Math.max(p[0], r[0]) + 1e-9 ? [p[1] + (r[1] - p[1]) * (u - p[0]) / (r[0] - p[0])] : []; }));
const dedansBornes = p => p.map(v => Math.max(-79, Math.min(79, v)));
function bati(o, m, couleur, neige) {
  // Façade à contour libre (pignon compris) : mur plein, les fenêtres se posent devant.
  if (o.panneau) { const { axe, valeur, contour, epaisseur } = o.panneau, f = ([u, y]) => axe === 0 ? [valeur * m, y * m, u * m] : [u * m, y * m, valeur * m], pts = ((axe === 0) === (valeur < 0) ? reduire(contour).reverse() : reduire(contour)).map(f), c = centrer(pts); return { type: 'wall', position: c.o, params: { points: c.rel(pts).map(dedansBornes), thickness: borne(epaisseur * m, .01, 2), color: hex(couleur), sideColor: hex(couleur), ...(o.panneau.trous ? { holes: o.panneau.trous.map(t => c.rel(t.map(f)).map(dedansBornes)) } : {}) } }; }
  if (o.pan) { const pts = reduire(o.pan.points).map(p => p.map(v => v * m)), c = centrer(pts); return { type: 'roof', position: c.o, params: { points: c.rel(pts), thickness: borne(o.pan.epaisseur * m, .01, 2), color: hex(couleur), snow: neige ? .06 : 0 } }; }
  // La baie de l'application se dessine à plat (x, y) et se tourne ensuite vers l'extérieur ; coins : bas gauche, haut gauche, haut droit, bas droit.
  if (o.baie && !o.ouverte && o.type !== 'porte') {
    const { axe, valeur, contour: q, carreaux, cadre } = o.baie, sens = axe === 0 ? (valeur < 0 ? -1 : 1) : 1, clair = !o.baie.nuit && (!!o.baie.allumee || couleur.reduce((a, b) => a + b) > 210);
    const poser = (q, params) => { const u = q.map(p => p[0]), y = q.map(p => p[1]), milieu = (Math.min(...u) + Math.max(...u)) / 2, bas = Math.min(...y), pts = q.map(([a, b]) => [r3(sens * (a - milieu) * m), r3((b - bas) * m), 0]), d = sens < 0 ? [pts[1], pts[2], pts[3], pts[0]] : [pts[0], pts[3], pts[2], pts[1]];
      return { type: 'glazing', position: (axe === 0 ? [valeur * m, bas * m, milieu * m] : [milieu * m, bas * m, valeur * m]).map(r3), rotation: [0, axe === 2 ? 0 : valeur < 0 ? 90 : -90, 0], params: { points: d, ...params, ...(cadre ? { frameColor: hex(cadre) } : {}) } }; };
    // Une vitre éclairée lue sur la photo : un vitrage par carreau, chacun avec sa lumière et son coin de pièce.
    const dedans = clair ? (carreaux ?? []).map(c => [c, decouper(q, c)]).filter(([, p]) => p) : [];
    // Des carreaux tous hors du contour de la baie (pente, contour dégénéré) : la baie reste d'un seul vitrage.
    if (dedans.length) { const [premier, ...suite] = dedans.map(([c, p], i) => poser(p, { cols: c.cols, rows: c.rows, frameWidth: .04, view: 'room', ...vitragePeint(i ? `${o.id}-v${i + 1}` : o.id, c.clarte) })); return { ...premier, ...(suite.length ? { suite } : {}) }; }
    // Sans carreaux lus, un par 1,3 m ; une vitre de nuit garde ses petits bois, lus ou d'un carreau par 60 cm.
    const u = q.map(p => p[0]), y = q.map(p => p[1]), carres = axe => { const l = axe ? y : u, t = (Math.max(...l) - Math.min(...l)) * m; return o.baie.bois ? o.baie.bois[axe] ? o.baie.bois[axe] + 1 : Math.min(6, Math.max(1, Math.round(t / .6))) : axe ? 1 : Math.min(12, Math.max(1, Math.round(t / 1.3))); }; return poser(q, { cols: o.baie.grille ? 1 : carres(0), rows: carres(1), view: clair ? 'room' : o.baie.nuit ? 'outdoor' : 'dark', ...(o.baie.nuit ? { glow: .6 } : {}), ...(clair ? interieurPeint(o.id, o.baie.allumee ?? couleur) : {}) });
  }
  if (o.paroi) {
    const { axe, valeur, long, vert, trous, epaisseur } = o.paroi, face = ([u, y]) => axe === 0 ? [valeur * m, y * m, u * m] : [u * m, y * m, valeur * m], tour = l => (axe === 0) === (valeur < 0) ? l.slice().reverse() : l;
    const marge = .004, libres = []; for (const t of trous.slice().sort((a, b) => (b.b - b.a) * (b.haut - b.bas) - (a.b - a.a) * (a.haut - a.bas))) { const q = { a: Math.max(t.a, long[0] + marge), b: Math.min(t.b, long[1] - marge), bas: Math.max(t.bas, vert[0] + marge), haut: Math.min(t.haut, vert[1] - marge) }; if (t.taille) q.taille = true; if (t.contour) q.contour = t.contour.map(([u, y]) => [Math.max(long[0] + marge, Math.min(long[1] - marge, u)), Math.max(q.bas, Math.min(o.paroi.profil ? sommet(o.paroi.profil, u) - marge : q.haut, y))]); if (q.b - q.a > .02 && q.haut - q.bas > .02 && libres.length < 16 && !libres.some(l => l.a < q.b + marge && l.b > q.a - marge && l.bas < q.haut + marge && l.haut > q.bas - marge)) libres.push(q); }
    const cadre = r => r.taille && r.contour || [[r.a, r.bas], [r.b, r.bas], [r.b, r.haut], [r.a, r.haut]], pts = tour(o.paroi.profil ?? cadre({ a: long[0], b: long[1], bas: vert[0], haut: vert[1] })).map(face), c = centrer(pts);
    return { type: 'wall', position: c.o, params: { points: c.rel(pts), thickness: borne(epaisseur * m, .01, 2), color: hex(couleur), sideColor: hex(couleur), holes: libres.map(l => c.rel(cadre(l).map(face))) } };
  }
  if (o.type === 'eau' && o.dalle) {
    const q = o.dalle.contour.map(([x, z]) => [x * m, -z * m]), x = q.map(p => p[0]), z = q.map(p => p[1]), borneX = [Math.max(-40, Math.min(...x)), Math.min(40, Math.max(...x))], borneZ = [Math.max(-74, Math.min(...z)), Math.max(...z)], c = [(borneX[0] + borneX[1]) / 2, o.dalle.y * m, (borneZ[0] + borneZ[1]) / 2].map(r3), L = .3 * couleur[0] + .59 * couleur[1] + .11 * couleur[2];
    // Aussi claire que la neige de la rive, la glace en est couverte ; bien plus sombre, elle est nue et reflète.
    const poudre = Math.max(0, Math.min(1, (L / (o.neigeVue ?? 200) - .7) / .28));
    // Les fissures du shader « glace » sont un réseau dense : on ne le pose que si la photo montre des lignes claires fines en nombre (sinon, glace lisse et sombre).
    const fissurée = o.fentes === null || o.fentes >= FENTES_MIN;
    return { type: 'icelake', position: c, params: { surface: fissurée ? 'ice' : 'water', ...(fissurée ? {} : { ripple: 0 }), width: Math.round(Math.max(4, Math.min(80, borneX[1] - borneX[0])) * 2) / 2, depth: Math.round(Math.max(4, Math.min(80, borneZ[1] - borneZ[0])) * 2) / 2, color: hex(couleur.map(v => v * (.55 + .4 * poudre))), ...glacePoudree(poudre, o.miroir), ...(o.rive ? { shore: reduire(q, 40).map(([a, b]) => [r3(a - c[0]), r3(b - c[2]), 0]), side: 'outline' } : {}) } };
  }
  if (o.dalle && !o.plateau) { const pts = reduire(o.dalle.contour).map(([x, z]) => [Math.max(-75, Math.min(75, x * m)), o.dalle.y * m, Math.max(-75, Math.min(75, -z * m))]), c = centrer(pts); return { type: 'slab', position: c.o, params: { points: c.rel(pts), thickness: borne(o.dalle.epaisseur * m, .01, 2), color: hex(couleur), sideColor: hex(couleur) } }; }
  return null;
}
// Une glace poudrée se couvre de neige soufflée et ne renvoie presque plus : le reflet baisse bien plus vite que la poudre ne monte.
export function glacePoudree(poudre, miroir = .7) {
  const net = Math.max(.2, Math.min(.85, 1.2 * (miroir ?? .7)));
  return { dust: Math.round(Math.min(1, 1.3 * poudre) * 20) / 20, reflection: Math.round((net * (1 - poudre) ** 2 + .15 * poudre) * 20) / 20 };
}
// Au plus 60 points : on retire à chaque fois celui qui change le moins la forme.
function reduire(l, max = 60) { l = l.slice(); while (l.length > max) { let k = 0, min = Infinity; l.forEach((p, i) => { const a = l.at(i - 1), b = l[(i + 1) % l.length], s = Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])); if (s < min) { min = s; k = i; } }); l.splice(k, 1); } return l; }

// Une guirlande presque droite est tendue entre des points d'accroche : elle retombe entre eux. Si la photo montre déjà ses courbes, on les garde.
// Au bord d'un plancher, elle en suit les coins : ses points d'accroche se prennent le long du fil, jamais au travers.
// Foyer à la taille de la flamme vue (volume en unités internes) dans une vasque : { size, y } en mètres, ou null si elle la remplit déjà.
// Dans l'application, le feu naît à .68 × la taille ; sa part bien visible est large et haute de .7 fois cette taille.
export function foyerDans({ size, hauteur }, flamme, m) {
  if (!flamme) return null; // Une flamme de taille 1 se voit large de 0,70 m et haute de 0,75 m ; sa forme est fixe : la taille retenue partage l'écart entre les deux.
  const s = borne(Math.sqrt(flamme.l * m / .7 * (flamme.h * m / .75)), .3, 1.5); return s > .8 * size ? null : { size: s, y: r3(.68 * (size * hauteur - s)) };
}
// Une guirlande qui court de tout près jusqu'au loin est presque toujours un support mal deviné : ses ampoules passeraient
// devant l'objectif. Chaque point est alors mis à la distance médiane sur son rayon : même dessin sur la photo, sans la fuite.
export function aDistance(points, oeil) {
  const d = points.map(p => Math.hypot(...p.map((v, k) => v - oeil[k]))), tri = [...d].sort((a, b) => a - b), mi = tri[d.length >> 1];
  return tri.at(-1) > 10 && tri.at(-1) > 4 * tri[0] ? points.map((p, i) => p.map((v, k) => oeil[k] + (v - oeil[k]) * mi / d[i])) : points;
}
// Des rondins bombent vers la pièce : le mur recule d'autant, sinon leur ventre cacherait les poutres et les cheminées qui le longent.
export function reculer(points, oeil, d) {
  const n = [0, 0, 0]; points.forEach((a, i) => { const b = points[(i + 1) % points.length]; for (let k = 0; k < 3; k++) { const u = (k + 1) % 3, v = (k + 2) % 3; n[k] += (a[u] - b[u]) * (a[v] + b[v]); } });
  const long = Math.hypot(...n); if (!long) return points;
  const sens = n.reduce((s, v, k) => s + v * (oeil[k] - points[0][k]), 0) < 0 ? -1 : 1;
  return points.map(p => p.map((v, k) => v - n[k] / long * sens * d));
}
// Le mur recule d'un bloc (plaque, ouvertures, carreaux et rondins) : reculés seuls, les rondins passeraient derrière leur plaque.
export function reculerMur(mur, oeil, d) {
  const p = mur.params.points, q = reculer(p, oeil, d), pas = q[0].map((v, k) => v - p[0][k]);
  for (const e of [mur, ...mur.suite ?? []]) pas.forEach((v, k) => { e.position[k] = r3(e.position[k] + v); });
}
// L'application refuse un tracé qui s'écarte de plus de 80 m : un fil projeté très loin est rapproché le long du regard, sans bouger sur l'image.
export function ramener(points, oeil, portee = 60) {
  const loin = Math.max(...points.map(p => Math.hypot(...p.map((v, k) => v - oeil[k]))));
  return loin > portee ? points.map(p => p.map((v, k) => oeil[k] + (v - oeil[k]) * portee / loin)) : points;
}
// Une clôture de champ a des lisses et rien entre elles : ni verre, ni barreaux. Rend le nombre de lisses comptées dans son masque (2 à 4), ou 0 si ce garde-corps n'en est pas une.
export function lissesDeCloture(e, elements, masque) {
  if (!e || !masque || ['terrasse', 'porche', 'balcon', 'ponton'].includes(elements.find(o => o.id === e.pose_sur)?.type)) return 0; const a = e.boite, aire = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  if (!elements.some(o => { if (o.type !== 'clôture') return false; const b = o.boite, c = aire([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]); return c / (aire(a) + aire(b) - c) > .7; })) return 0;
  const { w, h } = masque, bits = decompresser(masque), n = []; for (let x = Math.ceil(a[0] / 1000 * w); x < a[2] / 1000 * w; x += 3) { let c = 0, r = 0; for (let y = 0; y <= h; y++) if (y < h && bits[y * w + x]) r++; else { if (r >= 3) c++; r = 0; } if (c) n.push(c); }
  const plusieurs = n.filter(c => c > 1).sort((p, q) => p - q); return plusieurs.length < n.length * .3 ? 0 : Math.max(2, Math.min(4, plusieurs[plusieurs.length >> 1]));
}
export function cloture(pts, h, n, { lisse, montant, tige = .1, neige }) {
  const up = (v, d) => [v[0], v[1] + d, v[2]], suite = pts.slice(1).map((q, i) => [pts[i], q]), y = i => h * (.9 - .62 * i / (n - 1)), r = Math.max(.035, tige * .38);
  return [{ couleur: montant, rugosite: .85, triangles: pts.flatMap(p => poser(pave(tige, h * 1.06, tige), { position: p })) }, { couleur: lisse, rugosite: .85, triangles: suite.flatMap(([p, q]) => Array.from({ length: n }, (_, i) => barre(up(p, y(i)), up(q, y(i)), r, 7)).flat()) },
    ...(neige ? [{ couleur: [236, 240, 247], rugosite: .95, triangles: [...pts.flatMap(p => poser(pave(tige * 1.15, .07, tige * 1.15), { position: up(p, h * 1.06) })), ...suite.flatMap(([p, q]) => barre(up(p, y(0) + r * .8), up(q, y(0) + r * .8), r * .7, 6))] }] : [])];
}
// Garde-corps en verre : un poteau par point, une lisse en haut, une plus fine en bas, un panneau clair entre deux poteaux.
export function gardeVitre(pts, h, { lisse, montant, tige = .05, neige }) {
  const up = (v, d) => [v[0], v[1] + d, v[2]], suite = pts.slice(1).map((q, i) => [pts[i], q]), long = (y, e, g) => suite.flatMap(([p, q]) => longeron(up(p, y), up(q, y), e, g));
  const verre = suite.flatMap(([p, q]) => { const [e, f, g, k] = [up(p, .1), up(q, .1), up(q, h - .03), up(p, h - .03)]; return [[e, f, g], [e, g, k]]; });
  return [{ couleur: montant, rugosite: .5, triangles: [...pts.flatMap(p => poser(pave(tige, h - .02, tige), { position: p })), ...long(.08, .03, .03)] }, { couleur: lisse, rugosite: .6, triangles: long(h - .03, .06, .045) }, { couleur: [215, 222, 226], rugosite: .05, opacite: .07, triangles: verre }, ...(neige ? [{ couleur: [236, 240, 247], rugosite: .95, triangles: long(h + .015, .055, .03) }] : [])];
}
// Barre à section rectangulaire de p à q, large de e et haute de g.
function longeron(p, q, e, g) {
  const L = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, n = [-(q[2] - p[2]) / L * e / 2, (q[0] - p[0]) / L * e / 2], c = o => [[1, 0], [-1, 0], [-1, 1], [1, 1]].map(([s, y]) => [o[0] + s * n[0], o[1] + y * g, o[2] + s * n[1]]), a = c(p), b = c(q);
  return [...[0, 1, 2, 3].flatMap(i => { const k = (i + 1) % 4; return [[a[i], b[i], b[k]], [a[i], b[k], a[k]]]; }), [a[0], a[1], a[2]], [a[0], a[2], a[3]], [b[0], b[2], b[1]], [b[0], b[3], b[2]]];
}
// Rang du point où un tracé s'écarte le plus de sa corde, s'il s'en écarte de plus de 12 cm ; sinon 0.
function coin(pts) {
  const a = pts[0], d = pts.at(-1).map((v, k) => v - a[k]), L = Math.hypot(d[0], d[2]) || 1; let m = 0, r = 0;
  pts.forEach((p, i) => { const e = Math.abs((p[0] - a[0]) * d[2] - (p[2] - a[2]) * d[0]) / L; if (i && i < pts.length - 1 && e > m) { m = e; r = i; } }); return m > .12 ? r : 0;
}
export function accroches(pts, pas = 1.4, bord = false) {
  // Au bord d'un plancher, le fil tourne avec lui : chaque côté est tendu séparément, sinon il couperait le coin et passerait dans la planche.
  if (bord) { const c = coin(pts); if (c) { const [a, b] = [accroches(pts.slice(0, c + 1), pas, true), accroches(pts.slice(c), pas, true)]; return { points: [...a.points, ...b.points.slice(1)], sag: Math.max(a.sag, b.sag) }; } }
  if (bord) { const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k]))); const T = s.at(-1), n = Math.max(1, Math.round(T / pas)); if (T < .8) return { points: pts, sag: 0 };
    return { points: Array.from({ length: n + 1 }, (_, i) => { const d = T * i / n, j = Math.max(1, s.findIndex(v => v >= d - 1e-9)), t = (d - s[j - 1]) / (s[j] - s[j - 1] || 1); return pts[j].map((v, k) => r3(pts[j - 1][k] + (v - pts[j - 1][k]) * t)); }), sag: Math.round(Math.min(.3, T / n * .14) * 100) / 100 }; }
  const a = pts[0], b = pts.at(-1), L = Math.hypot(...b.map((v, k) => v - a[k])), ecart = Math.max(...pts.map(p => { const t = L ? p.reduce((s, v, k) => s + (v - a[k]) * (b[k] - a[k]), 0) / L / L : 0; return Math.hypot(...p.map((v, k) => v - a[k] - (b[k] - a[k]) * t)); }));
  if (L < .8 || ecart > L * .05) return { points: pts, sag: 0 }; const n = Math.max(1, Math.round(L / pas));
  // Le creux n'est jamais plus grand que ce que la photo montre : un fil vu presque droit reste presque droit.
  return { points: Array.from({ length: n + 1 }, (_, i) => a.map((v, k) => r3(v + (b[k] - v) * i / n))), sag: Math.round(Math.min(.3, L / n * .14, Math.max(.02, 1.5 * ecart)) * 100) / 100 };
}

// resultat : sortie de construire() ; retourne { scene, modeles: [{ chemin, id, type, pieces }] }.
// Winterlight refuse un fichier de modèle de plus de 81 caractères : le préfixe des fichiers est borné pour laisser 49 caractères à l'élément.
// Une empreinte du nom entier évite que deux photos au début identique se partagent des fichiers.
export function dossierCourt(nom, max = 26) {
  if (nom.length <= max) return nom; let h = 2166136261; for (const c of nom) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  return `${nom.slice(0, max - 7).replace(/[-._]+$/, '')}-${h.toString(16).padStart(8, '0').slice(0, 6)}`;
}
export function versScene(resultat, { id, titre, camera, lieu, inventaire = null, photo = null, dossier: long = id }) {
  const dossier = dossierCourt(long);
  const sn = inventaire?.elements.filter(e => e.type === 'neige au sol').sort((a, b) => b.aire - a.aire)[0], neigeVue = sn ? blancs(inventaire, lieu)([1, 3, 5].map(i => parseInt(sn.couleur.slice(i, i + 2), 16))).reduce((t, v, i) => t + v * [.3, .59, .11][i], 0) : undefined;
  const blanc = blancs(inventaire, lieu), m = resultat.metre, neige = lieu === 'dehors', elements = [], modeles = [], compte = {}, ids = new Set();
  // Les conifères les plus proches prennent les vrais arbres de l'application ; les plus lointains restent des silhouettes légères.
  const proches = new Set(resultat.objets.filter(o => o.type === 'conifère' && o.volume).sort((a, b) => Math.hypot(a.volume.x, a.volume.z) - Math.hypot(b.volume.x, b.volume.z)).slice(0, 60));
  // Sens des lames sur une surface : lu sur la photo ; à défaut, debout sur un mur et le long du plus grand côté ailleurs.
  const sensDe = (o, b0) => { if (o.lambris) return [0, 0, 1]; const s = o.carte?.sens ?? (['vertical', 'horizontal'].includes(o.avis?.sens) ? o.avis.sens : null); if (o.fil === 0) return [1, 0, 0]; if (o.fil === 2) return [0, 0, 1]; if (b0.type === 'wall') return s === 'horizontal' ? 'niveau' : 'pente'; return s ? s === 'horizontal' ? [1, 0, 0] : [0, 0, 1] : 'long'; };
  // La matière recréée suit les lames : le bord de la première tombe sur le bord d'une lame de l'image.
  const texturer = (o, couleur, pts, triangles, options) => { const k = o.carte, r = k.sens && repere(pts, options), i = k.sens === 'horizontal'; return { couleur, carte: k, rugosite: .8, triangles, uv: r ? uvPlan(triangles, i ? { u: r.s, v: r.h } : { u: r.h, v: r.s }, k.taille_m, i ? [0, r.debut] : [r.debut, 0]) : uvPlan(triangles, k.plan, k.taille_m) }; };
  // Lames de bois ou nervures de tôle posées sur une surface : un modèle par surface, à la vraie couleur. La texture de planches de
  // l'application est brun foncé et multiplie la teinte : elle ne peut pas rendre un bois clair, ni des planches verticales.
  const habiller = (o, cle, nom, { bois, b0 }, couleur) => {
    const P = b0.params, pts = P.points, oeil = [0, m, 0].map((v, k) => v - b0.position[k]), plancher = ['sol', 'terrasse', 'porche', 'balcon', 'ponton', 'mezzanine'].includes(o.type); let pieces;
    if (bois) { const vif = !o.boisNu && photo && inventaire?.masques[o.id] ? eclat(photo, inventaire.masques[o.id])?.couleur : null, parquet = o.type === 'sol' && !neige, brute = vif ? teinteBois(o.pieces[0].couleur, vif, neige || o.type === 'sol' && lum(o.pieces[0].couleur) < 35 /* un plancher vu seulement dans l'ombre des meubles */) : null, c = brute ? calmer(blanc(brute), parquet ? .72 : .62).map(v => o.type === 'plafond' && !neige ? Math.min(250, v * REBOND) : v) : couleur; // un parquet brille : sa part claire est un reflet
      const loin = Math.hypot(...[0, 1, 2].map(k => pts.reduce((s, p) => s + p[k], 0) / pts.length + b0.position[k] - (k === 1 ? m : 0)));
      // Au loin, un joint est plus fin qu'un pixel et ne montre que la tranche des lames, qu'une lampe voisine éclaire de face : des points clairs. Les lames s'y touchent ; leur teinte les distingue.
      const options = { jeu: loin > 8 || o.carte && !o.carte.pas ? 0 : .006, vers: plancher ? [0, 1e3, 0] : oeil, sens: sensDe(o, b0), trous: P.holes ?? [], ...(o.carte?.pas ? { pas: o.carte.pas } : {}), ...(o.avis?.profil === 'rondins' && b0.type === 'wall' ? { profil: 'rond', jeu: 0, pas: Math.max(.24, o.carte?.pas ?? 0), bombe: neige ? .03 : lieu === 'dedans' ? .05 : .12 /* dedans, le bois couché est le plus souvent équarri */ } /* dehors, les vitres sont posées à 6 cm du mur et non percées dedans */ : {}) }; if (options.profil === 'rond' && !neige) reculerMur(b0, oeil, options.bombe); const l = lames(pts, options); pieces = o.carte?.matiere === 'bois' ? [texturer(o, c, pts, l.flat(), options)].filter(p => p.triangles.length) : l.map((triangles, i) => ({ couleur: c.map(v => Math.min(250, v * [1, 1.09, .9][i])), rugosite: .72, triangles })).filter(p => p.triangles.length); delete P.texture; delete P.textureRepeat; // De loin, un joint de 6 mm est plus fin qu'un pixel : très sombre, il scintillerait en pointillés. Son contraste baisse avec la distance.
      const joint = .45 + .37 * Math.max(0, Math.min(1, (loin - 4) / 8)); P.color = hex(c.map(v => v * joint)); if (P.sideColor) P.sideColor = hex(c.map(v => v * .8)); }
    else if (o.carte && b0.type !== 'roof') { const options = { jeu: 0, epaisseur: .004, vers: plancher || o.type === 'tapis' ? [0, 1e3, 0] : oeil, sens: b0.type === 'wall' ? 'pente' : [0, 0, 1], trous: P.holes ?? [] }; pieces = [texturer(o, couleur, pts, lames(pts, options).flat(), options)].filter(p => p.triangles.length); delete P.texture; delete P.textureRepeat; }
    else pieces = [{ couleur, rugosite: .45, metal: .3, triangles: nervures(pts) }].filter(p => p.triangles.length);
    if (!pieces.length) return; /* un pan penché : sa face basse est plus bas que ses points, de l'épaisseur mesurée à la verticale */ const sousPan = o.lambris ? P.thickness / Math.max(.2, Math.abs(repere(pts, { vers: oeil })?.n[1] ?? 1)) : 0; const genre = bois ? 'lames' : o.carte && b0.type !== 'roof' ? 'matière' : 'nervures', id = `${cle.slice(0, 38)}-${genre.replace('è', 'e')}`, chemin = `content/models/${dossier}-${id}.glb`; ids.add(id); modeles.push({ chemin, id, type: o.type, pieces }); elements.push({ id, name: `${nom} : ${genre}`, type: 'model', model: chemin, position: o.type === 'plafond' ? [b0.position[0], r3(b0.position[1] - (sousPan || P.thickness)), b0.position[2]] : b0.position.slice(), rotation: [0, 0, 0] });
  };
  // Un arbre est enneigé si la photo le montre.
  const teinteDe = t => { const e = inventaire?.elements.filter(e => e.type === t).sort((a, b) => b.aire - a.aire)[0]; return e ? [1, 3, 5].map(i => parseInt(e.couleur.slice(i, i + 2), 16)) : null; }, neigeSol = teinteDe('neige au sol');
  const partBlanche = id => photo && neigeSol && inventaire.masques[id] ? givre(photo, inventaire.masques[id], neigeSol, fond(photo, inventaire.masques[id], inventaire.elements.find(e => e.id === id).boite)) : 0, vuBlanc = id => partBlanche(id) > .1;
  // Ceux qui complètent la forêt, sans masque à eux, suivent la majorité des arbres vus.
  // Un arbre vu par une vitre est déjà à la largeur que la photo montre : il n'est pas élargi.
  const vitres = new Set((inventaire?.elements ?? []).filter(e => e.vu_par_vitre).map(e => e.id));
  const blancsVus = new Map((inventaire?.elements ?? []).filter(e => e.type === 'conifère' && inventaire.masques?.[e.id]).map(e => [e.id, vuBlanc(e.id)])), foretBlanche = [...blancsVus.values()].filter(Boolean).length * 2 > blancsVus.size, arbreBlanc = id => blancsVus.get(id) ?? foretBlanche;
  // Le brasero de l'application a déjà ses flammes et sa lueur : celles vues au-dessus de lui sont les siennes.
  const braseros = resultat.objets.filter(o => o.type === 'brasero' && o.volume).map(o => o.volume), duBrasero = o => o.type === 'flammes' && o.volume && braseros.some(b => Math.hypot(b.x - o.volume.x, b.z - o.volume.z) * m < 1.5), pres = b => resultat.objets.filter(o => duBrasero(o) && Math.hypot(b.x - o.volume.x, b.z - o.volume.z) * m < 1.5).sort((p, q) => q.volume.h - p.volume.h)[0]?.volume;
  // Toutes les branches d'une même guirlande partagent son masque : leurs longueurs, en mètres et en pixels, s'additionnent.
  const mire = photo && inventaire ? viseur(camera, photo.width, photo.height) : null, longueurs = new Map();
  if (mire) for (const o of resultat.objets) if (o.type.startsWith('guirlande') && o.ligne?.points?.length > 1) {
    const P = aDistance(o.ligne.points.map(p => p.map(x => x * m)), [0, m, 0]).map(p => p.map(x => x / m)), Q = P.map(p => mire.pixel([p[0], p[1] - 1, p[2]])) /* la longueur mesurée est celle du fil posé */, cle = o.id.replace(/-fil-\d+$/, ''), t = longueurs.get(cle) ?? { metres: 0, pixels: 0 };
    for (let k = 1; k < P.length; k++) if (Q[k] && Q[k - 1]) { t.metres += m * Math.hypot(...P[k].map((v, j) => v - P[k - 1][j])); t.pixels += Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]); }
    longueurs.set(cle, t);
  }
  // Ce que les autres objets recouvrent : le bas d'un arbre qui passe derrière eux n'est pas un tronc nu.
  const devantArbre = id => inventaire.elements.filter(e => e.id !== id && !FONDS.has(e.type) && e.type !== 'maison' && inventaire.masques[e.id]).map(e => inventaire.masques[e.id]);
  // Densité et grosseur des ampoules d'une guirlande, d'après ce que la photo montre allumé dans son masque.
  const ampoulesDe = (o, rameaux) => { const cle = o.id.replace(/-fil-\d+$/, ''), t = longueurs.get(cle), vus = t && compter(photo, inventaire.masques[cle]);
    if (o.ligne.separees && t?.metres > 0) return reglerChapelet(o.ligne.separees, t.metres); return vus ? reglerFil({ allumes: vus.allumes, longueur: t.metres, parPixel: t.pixels / t.metres, rameaux }) : {}; };
  // Ce que les fenêtres montrent du dehors, et les arbres vus au travers : ils sont redessinés à ces teintes, une fois l'exposition connue.
  const dehorsVu = lieu === 'dedans' ? mesurerVitres(inventaire, photo) : null, pales = [];
  for (const o of resultat.objets) {
    if (duBrasero(o)) continue;
    compte[o.type] = (compte[o.type] ?? 0) + 1; let cle = o.id.slice(0, 48).replace(/-+$/, ''); while (ids.has(cle)) cle = `${cle.slice(0, 44)}-${ids.size}`; ids.add(cle);
    const nom = `${o.type[0].toUpperCase()}${o.type.slice(1)} ${compte[o.type]}`, v = o.volume, base = { id: cle, name: nom };
    // Structure refaite d'après sa silhouette : ses triangles sont déjà à leur place, ils s'écrivent tels quels.
    if (o.silhouette) { const b = boiteDe(o.pieces[0].triangles), c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2], chemin = `content/models/${dossier}-${cle}.glb`; modeles.push({ chemin, id: cle, type: o.type, pieces: o.pieces.map(p => ({ ...p, couleur: blanc(p.couleur), triangles: p.triangles.map(q => q.map(x => x.map((y, k) => (y - c[k]) * m))) })) }); elements.push({ ...base, type: 'model', model: chemin, position: c.map(x => r3(x * m)), rotation: [0, 0, 0] }); continue; }
    const boisNu = neige && photo && ['terrasse', 'porche'].includes(o.type) ? teinteSansNeige(inventaire?.masques[o.id], photo, inventaire.elements.filter(e => e.type === 'neige au sol').sort((a, b) => b.aire - a.aire)[0]?.couleur) : null;
    if (boisNu) o.boisNu = true;
    const brute = boisNu ?? o.pieces[0]?.couleur ?? [160, 140, 120], couleur = o.pan && !o.lambris ? calmer(brute, .35) : o.panneau ? calmer(blanc(brute), .58) : blanc(brute);
    let habit = null; const b0 = bati(o.type === 'eau' ? { ...o, neigeVue, fentes: photo && inventaire ? fentes(photo, inventaire.masques[o.id]) : null, miroir: photo && inventaire ? miroir(photo, inventaire.masques[o.id], inventaire.masques[inventaire.elements.filter(e => e.type === 'ciel').sort((a, b) => b.aire - a.aire)[0]?.id]) : null } : o, m, o.baie ? o.pieces[1].couleur : couleur, neige); if (b0) { if (b0.type === 'roof' && !o.lambris) { const n = inventaire && photo ? enneigement(photo, inventaire.masques[o.symetrique ?? o.id], inventaire) : null; const dessous = o.pan && vuDessous(o.pan.points); if (n !== null) b0.params.snow = dessous && n < .15 && lisere(photo, inventaire.masques[o.symetrique ?? o.id]) > .3 ? .08 : n < .15 ? 0 : Math.round(Math.min(.12, .03 + .1 * n) * 100) / 100; const epais = neige && o.pan && !dessous ? neigeEpaisse(n) : null; if (epais) { Object.assign(b0.params, { snow: 0, color: '#3a2a22' }); // sous la neige, le pan n'est que sa rive de bois
          // La neige est une couche à part, de la teinte que la photo lui donne : le blanc de l'application vire au mauve à la nuit.
          const haut = b0.params.points.map(p => [p[0], p[1] + b0.params.thickness, p[2]]), id = `${cle.slice(0, 40)}-neige`; ids.add(id); elements.push({ id, name: `Neige de ${nom.toLowerCase()}`, type: 'roof', position: b0.position.slice(), params: { points: haut, thickness: epais, color: hex(blanc(brute)), snow: 0 } }); } } if (b0.type === 'wall' || b0.type === 'slab') { const lisse = !neige && o.type === 'mur' && !!photo && !!inventaire?.masques[o.id] && murClair(brute), dit = o.avis?.matiere, vue = matiere(o.type, couleur, !neige), [t, r] = dit === 'bois' && ['mur', 'plafond', 'sol', 'terrasse', 'porche', 'balcon', 'mezzanine', 'ponton'].includes(o.type) ? ['planks', 1] : lisse || dit && dit !== 'bois' && vue[0] === 'planks' ? ['none', 1] : vue; if (t !== 'none') Object.assign(b0.params, { texture: t, textureRepeat: r });
        // Uni : la texture d'enduit de l'application assombrit de moitié. Sa teinte est celle de ses parties bien éclairées.
        if (lisse) { const vif = eclat(photo, inventaire.masques[o.id])?.couleur, c = calmer(blanc(vif ? brute.map((v, k) => (v + vif[k]) / 2) : brute), .5); b0.params.color = hex(c); if (b0.params.sideColor) b0.params.sideColor = hex(c.map(v => v * .97)); } }
      if (o.lambris && (o.avis?.matiere === 'bois' || brun(couleur))) Object.assign(b0.params, { texture: 'planks', textureRepeat: 1 });
      const bois = b0.params?.texture === 'planks', nerve = b0.type === 'roof' && neige && !b0.params.snow && lum(couleur) < 90 && !brun(couleur); const peau = !!o.carte && !bois && b0.type !== 'roof' && !['bois', 'neige', 'glace'].includes(o.carte.matiere) && !(o.type === 'sol' && !neige); if (bois || nerve || peau) habit = { bois, b0 }; {} if (!neige && b0.type === 'slab' && ['sol', 'tapis'].includes(o.type)) b0.position[1] = r3(b0.position[1] + SOL); { const { suite = [], ...un } = b0; elements.push({ ...base, ...un }); suite.forEach((v, i) => { const id = `${cle.slice(0, 44)}-v${i + 2}`; ids.add(id); elements.push({ id, name: `${nom}, carreau ${i + 2}`, ...v }); }); } if (habit) habiller(o, cle, nom, habit, couleur);
      // Un sol lisse de pièce reçoit sa surface polie, un cheveu au-dessus de la dalle.
      if (!neige && o.type === 'sol' && b0.type === 'slab' && !bois && photo && inventaire?.masques[o.id]) { const vue = viseur(camera, photo.width, photo.height), f = degrade(photo, inventaire.masques[o.id], vue, o.dalle?.y ?? 0), p0 = b0.position; if (f) { const id = `${cle.slice(0, 40)}-poli`, chemin = `content/models/${dossier}-${id}.glb`, haut = couche(b0.params.points.map(p => [p[0], -p[2]]), 0, .001).filter(t => t.every(p => p[1] > .0005)); ids.add(id); modeles.push({ chemin, id, type: o.type, pieces: [((q) => o.carte ? { ...q, carte: o.carte, uv: uvPlan(q.triangles, o.carte.plan, o.carte.taille_m) } : q)(polir(haut, ([x, , z]) => blanc(f((x + p0[0]) / m, (z + p0[2]) / m))))] }); elements.push({ id, name: `${nom} : surface polie`, type: 'model', model: chemin, position: [p0[0], r3(p0[1] + .004), p0[2]], rotation: [0, 0, 0] }); } }
      const sous = o.pan && photo && inventaire && neige ? sousFace(o.pan, brute, { vue: viseur(camera, photo.width, photo.height), photo, inventaire }) : null;
      if (sous) { const pts = sous.points.map(p => p.map(v => v * m)), c = centrer(pts); elements.push({ id: `${cle.slice(0, 40)}-dessous`, name: `Dessous de ${nom.toLowerCase()}`, type: 'roof', position: c.o, params: { points: c.rel(pts), thickness: .02, color: hex(calmer(blanc(sous.couleur), .62)), snow: 0 } }); }
      let charpentee = false;
      // La neige posée sur un plancher de porche ou de terrasse : les plaques que la photo montre, chacune à sa place.
      if (neige && b0.type === 'slab' && o.dalle && ['terrasse', 'porche'].includes(o.type) && photo && inventaire?.masques[o.id]) {
        const sol = inventaire.elements.filter(e => e.type === 'neige au sol').sort((a, b) => b.aire - a.aire)[0], y = o.dalle.y, plaques = plaquesNeige({ points: o.dalle.contour.map(([x, d]) => [x, y, -d]) }, inventaire.masques[o.id], { photo, inventaire, vue: viseur(camera, photo.width, photo.height), epaisseur: 0, max: 16 });
        const triangles = plaques.flatMap(q => couche(q.points.map(p => [p[0], -p[2]]), y + .012 / m, .012 / m)).map(q => q.map(v => v.map((x, k) => x * m - b0.position[k])));
        if (triangles.length) { const id = `${cle.slice(0, 40)}-neige`, chemin = `content/models/${dossier}-${id}.glb`; ids.add(id); modeles.push({ chemin, id, type: 'neige au sol', pieces: [{ couleur: blanc([1, 3, 5].map(j => parseInt(sol.couleur.slice(j, j + 2), 16))), rugosite: .95, triangles }] }); elements.push({ id, name: `Neige de ${nom.toLowerCase()}`, type: 'model', model: chemin, position: b0.position.slice(), rotation: [0, 0, 0] }); }
      }
      // Un toit de bois porté par des poteaux et vu d'en bas montre sa charpente.
      if (neige && b0.type === 'roof' && o.pan && vuDessous(o.pan.points) && (o.avis?.matiere === 'bois' || brun(brute))) {
        const poteaux = resultat.objets.filter(x => x.type === 'poteau' && x.volume).map(x => ({ x: x.volume.x * m, z: x.volume.z * m, haut: (x.volume.y + x.volume.h) * m, couleur: x.pieces[0]?.couleur }));
        const points = reduire(o.pan.points).map(p => p.map(v => v * m)), c = centrer(points), charpente = poteaux.length ? charpenteDeToit(points, poteaux) : null;
        if (charpente) { charpentee = true; const bois = blanc(poteaux.map(p => p.couleur).filter(Boolean).sort((a, b) => lum(b) - lum(a))[0] ?? brute);
          for (const [suffixe, titre, triangles] of [['chevrons', 'Chevrons', charpente.chevrons], ['sabliere', 'Sablière', charpente.sabliere]]) { if (!triangles.length) continue;
            const id = `${cle.slice(0, 38)}-${suffixe}`, chemin = `content/models/${dossier}-${id}.glb`; ids.add(id); modeles.push({ chemin, id, type: 'poutre', pieces: [{ couleur: bois, rugosite: .7, triangles: triangles.map(q => q.map(v => v.map((x, k) => x - c.o[k]))) }] }); elements.push({ id, name: `${titre} de ${nom.toLowerCase()}`, type: 'model', model: chemin, position: c.o, rotation: [0, 0, 0] }); } }
      }
      // Sans poteau pour caler des chevrons, un auvent de bois proche montre quand même sa charpente.
      if (b0.type === 'roof' && o.pan && neige && !charpentee && !o.lambris && !sous && brun(brute) && vuDessous(o.pan.points)) {
        const pts = b0.params.points.map(p => p.map((v, k) => v + b0.position[k])), pres = Math.hypot(...[0, 2].map(k => pts.reduce((t, p) => t + p[k], 0) / pts.length)) < 15, c = pres ? charpenteDessous(b0.params.points) : null;
        if (c) { const id = `${cle.slice(0, 40)}-charpente`, chemin = `content/models/${dossier}-${id}.glb`; ids.add(id); modeles.push({ chemin, id, type: o.type, pieces: [{ couleur: rehausser(brute, 4), rugosite: .85, triangles: c.triangles }] }); elements.push({ id, name: `Charpente de ${nom.toLowerCase()}`, type: 'model', model: chemin, position: b0.position.slice(), rotation: [0, 0, 0] }); b0.params.color = hex(rehausser(brute, 1.8)); }
      }
      if (b0.type === 'roof' && o.pan && neige && photo && inventaire?.masques[o.id] && !b0.params.snow && !vuDessous(o.pan.points)) {
        const blancheur = inventaire.elements.filter(e => e.type === 'neige au sol').sort((a, b) => b.aire - a.aire)[0]?.couleur;
        plaquesNeige(o.pan, inventaire.masques[o.id], { photo, inventaire, vue: viseur(camera, photo.width, photo.height), autres: resultat.objets.filter(x => x.pan && x !== o).map(x => x.pan), epaisseur: .05 / m }).forEach((q, i) => { const pts = reduire(q.points).map(p => p.map(v => v * m)), c = centrer(pts); elements.push({ id: `${cle.slice(0, 38)}-neige-${i + 1}`, name: `Neige ${i + 1} de ${nom.toLowerCase()}`, type: 'roof', position: c.o, params: { points: c.rel(pts), thickness: .06, color: hex(blanc([1, 3, 5].map(j => parseInt(blancheur.slice(j, j + 2), 16)))), snow: 0 } }); });
      }
      continue; }
    // Dans une pièce, un escalier est ouvert : des marches entre deux limons, dont la teinte est la part la plus sombre de ce qu'on en voit.
    if (o.ligne && o.type === 'escalier' && !neige && o.ligne.points.length >= 2) {
      const l = o.ligne, c = centrer(l.points.map(p => p.map(x => x * m))), pts = c.rel(l.points.map(p => p.map(x => x * m))).sort((a, b) => a[1] - b[1]), f = voleeOuverte([pts[0], pts.at(-1)], borne(l.largeur * m, .5, 8), Math.min(40, l.marches), { central: !!l.limon, ...(l.limon ? { epaisseur: .09 } : {}) }), M = photo && inventaire?.masques[o.id], t = M ? nuances(photo, M) : null, bois = M && l.limonId ? teinteMarches(photo, M, inventaire.elements.filter(e => e.type === 'garde-corps' && inventaire.masques[e.id]).map(e => inventaire.masques[e.id])) : null, chemin = `content/models/${dossier}-${cle}.glb`;
      modeles.push({ chemin, id: cle, type: o.type, pieces: [{ couleur: bois ? blanc(bois) : t ? blanc(t.clair) : couleur, rugosite: .6, triangles: f.marches }, ...(l.limonId ? [] : [{ couleur: l.limon ? blanc(l.limon) : t ? blanc(t.sombre) : couleur.map(v => v * .5), rugosite: .5, triangles: f.limons }])] });
      // Un limon reconnu à part sur la photo est un élément à part : on peut le déplacer ou le recolorer.
      if (l.limonId && f.limons.length) { const id = l.limonId, bout = `content/models/${dossier}-${id}.glb`; ids.add(id); modeles.push({ chemin: bout, id, type: 'limon', pieces: [{ couleur: blanc(l.limon), rugosite: .5, triangles: f.limons }] }); elements.push({ id, name: `Limon de ${nom.toLowerCase()}`, type: 'model', model: bout, position: c.o, rotation: [0, 0, 0] }); }
      elements.push({ ...base, type: 'model', model: chemin, position: c.o, rotation: [0, 0, 0] }); continue;
    }
    if (o.ligne && (o.type === 'garde-corps' || o.type === 'escalier' || o.type.startsWith('guirlande'))) {
      const l = o.ligne, brut = l.points.map(p => p.map(x => x * m)), trace = ramener(o.type.startsWith('guirlande') ? aDistance(brut, [0, m, 0]) : brut, [0, m, 0]), c = centrer(trace), pts = c.rel(trace);
      // Le garde-corps de l'application n'a pas de verre, et ajoute des barreaux aux grands panneaux : celui-ci est dessiné d'après la photo.
      if (o.type === 'garde-corps' && (l.verre || l.champ)) { // Un poteau fin déborde sur le fond clair : sa vraie teinte est la part sombre de son masque.
        const t = photo ? (l.montants ?? []).map(i => inventaire.masques[i] && nuances(photo, inventaire.masques[i])?.sombre).filter(Boolean) : [], montant = t.length ? blanc([0, 1, 2].map(k => t.map(c => c[k]).sort((a, b) => a - b)[t.length >> 1])) : couleur, chemin = `content/models/${dossier}-${cle}.glb`;
        const lisses = lissesDeCloture(inventaire?.elements.find(e => e.id === o.id), inventaire?.elements ?? [], inventaire?.masques[o.id]) || (l.champ ? 3 : 0);
        modeles.push({ chemin, id: cle, type: o.type, pieces: lisses ? cloture(pts, l.hauteur * m, lisses, { lisse: l.champ ? montant : couleur, montant, tige: l.tige ? borne(l.tige * m, .07, .16) : .1, neige }) : gardeVitre(pts, l.hauteur * m, { lisse: couleur, montant, tige: l.tige ? borne(l.tige * m, .035, .12) : .05, neige }) }); elements.push({ ...base, type: 'model', model: chemin, position: c.o, rotation: [0, 0, 0] }); continue; }
      // Celle d'un escalier intérieur s'arrête au plafond, ce que le garde-corps de l'application ne sait pas faire.
      if (l.integree) {
        const t = photo ? nuances(photo, inventaire.masques[o.id]) : null, chemin = `content/models/${dossier}-${cle}.glb`; modeles.push({ chemin, id: cle, type: o.type, pieces: o.pieces.map(p => ({ ...p, couleur: t ? blanc(t.sombre) : p.couleur, triangles: p.triangles.map(q => q.map(s => s.map((v, k) => v * m - c.o[k]))) })) });
        elements.push({ ...base, type: 'model', model: chemin, position: c.o, rotation: [0, 0, 0] }); continue; }
      // La rampe d'un escalier suit sa pente : le garde-corps de l'application la dessinerait en paliers.
      if (o.type === 'garde-corps' && l.rampe && neige) {
        const tige = borne(l.tige * m, .04, .12), metal = tige < .065, r = mainCourante(pts[0], pts.at(-1), l.hauteur * m, { tige, espacement: .12, barreau: metal ? .014 : .032 }), chemin = `content/models/${dossier}-${cle}.glb`, pose = [pts[0], pts.at(-1)].map(p => [p[0], p[1] + l.hauteur * m + tige * .55, p[2]]);
        modeles.push({ chemin, id: cle, type: o.type, pieces: [{ couleur, rugosite: metal ? .45 : .8, triangles: [...r.poteaux, ...r.lisse, ...r.barreaux] }, { couleur: [232, 238, 248], rugosite: .95, triangles: barre(...pose, tige * .42, 6) }] }); elements.push({ ...base, type: 'model', model: chemin, position: c.o, rotation: [0, 0, 0] }); continue; }
      if (o.type === 'garde-corps' && neige && !l.verre && !l.rampe && boisVu(couleur)) { const id = `${cle.slice(0, 40)}-poteaux`, chemin = `content/models/${dossier}-${id}.glb`; ids.add(id); modeles.push({ chemin, id, type: o.type, pieces: poteauxEnneiges(pts, borne(l.hauteur * m, .3, 2), couleur) }); elements.push({ id, name: `${nom} : poteaux`, type: 'model', model: chemin, position: c.o, rotation: [0, 0, 0] }); }
      if (o.type === 'garde-corps' && neige && !l.verre && inventaire) {
        const sn = inventaire.elements.filter(e => e.type === 'neige au sol').sort((a, b) => b.aire - a.aire)[0];
        if (sn && neigeSurLisse(photo, inventaire.masques[o.id], rgb(sn.couleur)) > .4) { const id = `${cle.slice(0, 40)}-neige`, chemin = `content/models/${dossier}-${id}.glb`; ids.add(id); modeles.push({ chemin, id, type: o.type, pieces: [{ couleur: [232, 238, 248], rugosite: .95, triangles: coussinNeige(pts, borne(l.hauteur * m, .3, 2)) }] }); elements.push({ id, name: `Neige de ${nom.toLowerCase()}`, type: 'model', model: chemin, position: c.o, rotation: [0, 0, 0] }); }
      }
      const habillee = o.type.startsWith('guirlande') && (o.type === 'guirlande' || (!!photo && !!inventaire && verdure(photo, inventaire.masques[o.id.replace(/-fil-\d+$/, '')], l.rayon * m)));
      elements.push({ ...base, position: c.o, ...(o.type === 'garde-corps' ? { type: 'railing', params: { points: pts, height: borne(l.hauteur * m, .3, 2), spacing: l.verre ? 1 : borne(l.espacement * m, .05, 1), color: hex(couleur), snow: neige ? .03 : 0 } } : o.type === 'escalier' ? { type: 'stairs', params: { points: pts, width: borne(l.largeur * m, .3, 8), steps: Math.min(40, l.marches), color: hex(couleur), snow: neige ? .03 : 0 } } : { type: 'stringlights', params: { ...accroches(pts, 1.4, l.bord), ...ampoulesDe(o, habillee), ...(habillee ? { greenery: true, ...rameaux(l.rayon * m, rgb(inventaire?.elements.find(e => e.id === o.id.replace(/-fil-\d+$/, ''))?.couleur ?? '#808080')), ...(l.table ? { foliageSize: .5 } : {}) } : { greenery: false }) } }) }); continue;
    }
    // Une suspension dont l'abat-jour se referme en bas : l'application n'a que la cloche, elle est donc tressée d'après son profil.
    const abat = v && o.type === 'suspension' && inventaire?.masques[o.id] ? abatJour(inventaire.masques[o.id]) : null; if (abat) {
      o.abat = true; const t = photo ? nuances(photo, inventaire.masques[o.id]) : null, chemin = `content/models/${dossier}-${cle}.glb`; modeles.push({ chemin, id: cle, type: o.type, pieces: suspendre({ l: v.l * m, couleur: t ? blanc(rgb(inventaire.elements.find(e => e.id === o.id).couleur)) : couleur }, abat) });
      elements.push({ ...base, type: 'model', model: chemin, position: [v.x * m, v.y * m, v.z * m].map(r3), rotation: [0, 0, 0] }); continue;
    }
    // Longue et étroite, sans abat-jour : une ampoule nue au bout de son fil.
    if (v && o.type === 'suspension' && v.h > 4 * v.l) {
      const chemin = `content/models/${dossier}-${cle}.glb`; modeles.push({ chemin, id: cle, type: o.type, pieces: ampouleNue(v.l * m, v.h * m) }); elements.push({ ...base, type: 'model', model: chemin, position: [v.x * m, v.y * m, v.z * m].map(r3), rotation: [0, 0, 0] }); continue;
    }
    if (v && dehorsVu && (o.type === 'conifère' || o.type === 'feuillu') && (vitres.has(o.id) || vitres.has(o.parent))) {
      const chemin = `content/models/${dossier}-${cle}.glb`, modele = { chemin, id: cle, type: o.type, pieces: [] }; modeles.push(modele); pales.push({ modele, v, graine: modeles.length });
      elements.push({ ...base, type: 'model', model: chemin, position: [v.x, v.y, v.z].map(x => r3(x * m)), rotation: [0, 0, 0], params: { castShadow: false } }); continue;
    }
    if (v) {
      const d = { ...(o.posee ? { posee: true } : {}), l: v.l * m, h: v.h * m, p: v.p * m, couleur: o.etoffe ? blanc(o.etoffe) : couleur, neige: neige || !!o.dehors, graine: graineDe(cle), ...(o.type === 'suspension' && photo && inventaire?.masques[o.id] ? { verre: (c => { const g = c.reduce((a, b) => a + b) / 3; return c.map(v => Math.max(0, (g + (v - g) * 1.4) * .55)); })(rgb(inventaire.elements.find(e => e.id === o.id).couleur)) } : {}), ...(o.type === 'lanterne' ? { voisines: resultat.objets.filter(x => x.type === 'lanterne' && x.volume && Math.hypot(x.volume.x - v.x, x.volume.y - v.y, x.volume.z - v.z) * m < 1.6).length } : {}), ...(o.type === 'conifère' ? { ...(o.sansTronc ? { sansTronc: true } : {}), loin: Math.hypot(v.x, v.z) * m, ...(inventaire?.masques?.[o.id] ? (p => p.pin ? { nu: p.nu } : o.degage ? { degage: o.degage * m } : {})(port(inventaire.masques[o.id], { caches: devantArbre(o.id) })) : {}), givre: arbreBlanc(o.id) } : {}), ...(o.type === 'couronne' && photo && inventaire?.masques[o.id] ? { rouge: noeudRouge(photo, inventaire.elements.find(e => e.id === o.id).boite) } : {}), ...(o.type === 'sapin décoré' && photo && inventaire?.masques[o.id] ? { rouge: rougeoie(photo, inventaire.masques[o.id]), palette: paletteDuSapin(photo, inventaire.masques[o.id]) } : {}), ...(o.type === 'cadeau' && photo && inventaire?.masques[o.id] ? { papier: papierDuCadeau(photo, inventaire.masques[o.id]) } : {}) }, place = { position: [v.x * m, v.y * m, v.z * m].map(r3), rotation: [0, r3(v.lacet ?? 0), 0] }, natif = sapinEnneige(o, d, { part: partBlanche(o.id), photo, masque: inventaire?.masques?.[o.id] }) ?? (proches.has(o) ? conifere({ ...d, juste: vitres.has(o.id) }) : null) ?? (o.modele === 'fauteuil rembourré' ? null : (o.type === 'chaise' ? null : meuble(o.modele ?? o.type, d)) ?? NATIFS[o.type]?.(d)); if (natif?.monte) place.position[1] = r3(place.position[1] + natif.monte); if (natif?.scale) place.scale = natif.scale; if (natif?.tourne !== undefined) place.rotation = [0, r3(natif.tourne), 0]; if (natif?.rotation) place.rotation = natif.rotation;
      // La flamme de l'application remplit toute la vasque. Vue plus petite, elle vient d'un foyer à sa taille, posé dans la vasque éteinte.
      const feu = natif?.type === 'brazier' ? foyerDans({ size: natif.params.size, hauteur: natif.scale[1] }, pres(v), m) : null; if (feu) { const id = `${cle.slice(0, 40)}-feu`; ids.add(id); natif.params = { ...natif.params, lit: false }; elements.push({ id, name: `Feu de ${nom.toLowerCase()}`, type: 'brazier', ...place, position: [place.position[0], r3(place.position[1] + feu.y), place.position[2]], scale: [1, 1, 1], params: { ...natif.params, lit: true, size: feu.size } }); }
      // Matière choisie par l'utilisateur : un meuble tout fait sans plateau n'a que sa couleur, la forme reconstruite la porte.
      const voulu = o.avis?.source === 'utilisateur' && !!o.etoffee;
      if (natif && !(voulu && natif.type === 'furniture' && !plateau(natif.params.item, [1, 1, 1], couleur) && o.pieces.some(p => p.triangles.length))) { elements.push({ ...base, type: natif.type, ...place, params: natif.params });
        // Les points lumineux vus sur la photo : plus d'ampoules au sapin, et au-delà de ses 400, un semis devant son feuillage.
        const nu = natif.type === 'conifer' && o.type === 'sapin décoré', vus = (natif.type === 'tree' || nu) && inventaire?.masques[o.id] ? compter(photo, inventaire.masques[o.id]) : null;
        // Sous la neige, le sapin est un conifère sans ampoules à lui : toutes celles de la photo sont semées devant.
        if (vus) { const b = inventaire.elements.find(e => e.id === o.id).boite, semis = semerSapin({ allumes: vus.allumes, points: vus.points, boules: !nu && natif.params.ornaments !== false, hauteur: nu ? v.h * m : natif.params.height, largeur: v.l * m, ampoules: nu ? 0 : natif.params.bulbs, ...(nu ? { surface: { ...SURFACE, sapin: 1e-9 } } : {}), parPixel: (b[3] - b[1]) / 1000 * photo.height / (v.h * m), vers: Math.atan2(-v.x, -v.z), graine: graineDe(cle) });
          if (!nu) natif.params.bulbs = semis.ampoules;
          for (const [i, points] of semis.traces.entries()) { const id = `${cle.slice(0, 36)}-ampoules-${i + 1}`; ids.add(id); elements.push({ id, name: `Ampoules de ${nom.toLowerCase()} ${i + 1}`, type: 'stringlights', position: nu ? [place.position[0], r3(place.position[1] - natif.monte), place.position[2]] : place.position, rotation: [0, 0, 0], params: { ...semis.params, points } }); } }
        if (natif.tronc) { const chemin = `content/models/${dossier}-${cle.slice(0, 40)}-tronc.glb`, id = `${cle.slice(0, 40)}-tronc`; ids.add(id); modeles.push({ chemin, id, type: 'tronc', pieces: [{ couleur: [74, 58, 50], rugosite: .95, triangles: cylindre(natif.tronc.r, natif.tronc.h, 10, natif.tronc.r * .7) }] }); elements.push({ id, name: `Tronc de ${nom.toLowerCase()}`, type: 'model', model: chemin, position: [place.position[0], r3(v.y * m), place.position[2]], rotation: [0, 0, 0] }); }
        const dessus = !neige && natif.type === 'furniture' && photo && inventaire?.masques[o.id] ? plateau(natif.params.item, place.scale ?? [1, 1, 1], couleur) : null;
        if (dessus) { const id = `${cle.slice(0, 40)}-plateau`, chemin = `content/models/${dossier}-${id}.glb`; ids.add(id); modeles.push({ chemin, id, type: 'plateau de table', pieces: dessus.pieces }); elements.push({ id, name: `Plateau de ${nom.toLowerCase()}`, type: 'model', model: chemin, position: [place.position[0], r3(place.position[1] + dessus.haut), place.position[2]], rotation: place.rotation ?? [0, 0, 0] }); }
        continue; }
      // Les formes natives ont leur origine au pied, comme les objets du moteur.
      if (FORMES[o.type] && !o.rosace) { elements.push({ ...base, type: 'primitive', position: place.position, rotation: place.rotation, scale: [d.l, d.h, d.p].map(x => Math.max(.005, r3(x))), params: { shape: FORMES[o.type], color: hex(couleur), roughness: .6 } }); continue; }
    }
    // Le fichier est centré sur l'objet et posé à sa base : le déplacer ou le tourner dans l'éditeur reste naturel.
    const pieces = o.pieces.filter(p => p.triangles.length && !(o.type === 'poêle' && p.opacite < 1)).map(p => p.emission ? p : { ...p, couleur: o.type === 'conifère' && neige && p.couleur !== o.pieces[0].couleur && Math.min(...p.couleur) < 180 ? sapin(blanc(p.couleur)) : blanc(p.couleur) }); if (!pieces.length) continue;
    const b = boiteDe(pieces.flatMap(p => p.triangles)), c = v ? [v.x, v.y, v.z] : [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2], lacet = v?.lacet ?? 0, chemin = `content/models/${dossier}-${cle}.glb`;
    modeles.push({ chemin, id: cle, type: o.type, pieces: pieces.map(p => ({ ...p, triangles: poser(poser(p.triangles, { position: c.map(x => -x) }), { lacet: -lacet, echelle: [1, 1, 1] }).map(t => t.map(q => q.map(x => x * m))) })) });
    elements.push({ ...base, type: 'model', model: chemin, position: c.map(x => r3(x * m)), rotation: [0, r3(lacet), 0] });
  }
  const jour = inventaire ? eclairer({ objets: resultat.objets, inventaire, photo, vue: photo ? viseur(camera, photo.width, photo.height) : null, metre: m, lieu, natifs: true, max: lieu === 'dedans' ? 14 : 6 }) : { elements: [], reglages: {}, retirer: [] }; elements.push(...jour.elements); if (neige) { const e = epaisseurNeige([...blancsVus.values()]); if (e > 1) jour.reglages.snowDepthMax = e; }
  for (const mo of modeles) mo.pieces = mo.pieces.map(p => sousAmbiance(p, jour.reglages.skyMood));
  if (dehorsVu) {
    for (const { modele, v, graine } of pales) modele.pieces = [arbreVitre({ x: 0, y: 0, z: 0, l: v.l * m, h: v.h * m }, dehorsVu, jour.reglages, graine)];
    // Sans ciel repéré à part, les vitres disent sa teinte.
    const horizon = jour.elements.find(e => e.type === 'horizon'); if (horizon && !horizon.params.custom) Object.assign(horizon.params, { custom: true, ...cielVitres(dehorsVu, jour.reglages) });
    // Le bois ne vient que si rien d'autre (eau, maison, relief) n'est vu au travers : il passerait devant.
    const autre = inventaire.elements.some(e => e.vu_par_vitre && !['conifère', 'feuillu', 'arbre nu', 'bouleau', 'buisson', 'forêt', 'ciel', 'neige au sol', 'terrain', 'rocher', 'poteau'].includes(e.type));
    const bois = autre ? null : foretDehors({ objets: resultat.objets, inventaire, photo, vue: viseur(camera, photo.width, photo.height), metre: m, vu: dehorsVu, reglages: jour.reglages,
      devant: resultat.objets.filter(o => o.volume && (vitres.has(o.id) || vitres.has(o.parent))).map(o => [o.volume.x, o.volume.z]), terre: !inventaire.elements.some(e => e.vu_par_vitre && (e.type === 'neige au sol' || e.type === 'terrain')) });
    if (bois) { const id = ids.has('bois-dehors') ? 'bois-des-vitres' : 'bois-dehors', chemin = `content/models/${dossier}-${id}.glb`; ids.add(id);
      modeles.push({ chemin, id, type: 'forêt', pieces: [{ ...bois.piece, triangles: bois.piece.triangles.map(t => t.map(q => q.map(x => x * m))) }] });
      elements.push({ id, name: 'Forêt enneigée derrière les vitres', type: 'model', model: chemin, position: [0, 0, 0], rotation: [0, 0, 0], params: { castShadow: false } }); }
  }
  {
    const c = inventaire?.elements.filter(e => e.type === 'ciel').sort((a, b) => b.aire - a.aire)[0], ciel = jour.elements.find(e => e.type === 'horizon')?.params, v = photo && c && ciel?.custom ? creerVoute({ photo, masque: inventaire.masques[c.id], vue: viseur(camera, photo.width, photo.height), horizon: ciel, pose: jour.reglages.exposure, contraste: jour.reglages.contrast, chaleur: jour.reglages.colorTemperature ?? 0 }) : null;
    if (v) { const cid = ids.has(c.id) ? 'voute' : c.id, chemin = `content/models/${dossier}-${cid}.glb`; ids.add(cid); modeles.push({ chemin, id: cid, type: 'ciel', pieces: [{ couleur: [255, 255, 255], triangles: v.triangles, uv: v.uv, lueur: v.image }] }); elements.push({ id: cid, name: 'Nuages et couleurs du ciel', type: 'model', model: chemin, position: [0, r3(m), 0], rotation: [0, 0, 0], params: { castShadow: false } }); }
  };
  // Le studio a un sol opaque à y = 0. Quand la scène a plus bas que lui (lac, terrain sous une terrasse), tout remonte ensemble, caméra comprise.
  const dessus = elements.filter(e => e.type === 'icelake' || e.type === 'slab').map(e => e.position[1] + (e.type === 'slab' ? Math.max(...e.params.points.map(p => p[1])) : 0)), bas = resultat.objets.some(o => o.nappe) ? dessus.concat(-.04) : dessus, monte = bas.length ? r3(Math.max(0, .03 - Math.min(...bas))) : 0;
  if (monte) for (const e of elements) if (e.type !== 'horizon') e.position = [e.position[0], r3(e.position[1] + monte), e.position[2]];
  // Un meuble reçoit la matière que la photo en montre, sur ses pièces principales.
  const etoffes = new Map(resultat.objets.filter(o => o.etoffee).map(o => [o.id.slice(0, 48).replace(/-+$/, ''), o.etoffee])); for (const q of modeles) if (etoffes.has(q.id)) q.pieces = etoffer(q.pieces, etoffes.get(q.id));
  for (const o of resultat.objets) if (o.etoffee && o.avis?.source === 'utilisateur') for (const q of modeles) if (q.id === `${o.id.slice(0, 48).replace(/-+$/, '').slice(0, 40)}-plateau`) q.pieces = etoffer(q.pieces, o.etoffee);
  const regard = viseur(camera, 1000, 1000).rayon(500, 500);
  return { modeles, scene: { format: 1, id, base: 'empty', label: { fr: titre }, camera: { position: [0, r3(m + monte), 0], target: [regard[0] * 4, m + monte + regard[1] * 4, regard[2] * 4].map(r3), fov: borne(camera.champ, 10, 100) }, settings: jour.reglages, elements: respecterLimites(elements), ...(jour.retirer.length ? { remove: jour.retirer } : {}) } };
}

// Un conifère lointain garde le vert sombre de ses aiguilles : corrigée du bleu du soir, sa teinte photo deviendrait grise ou brune.
export function sapin(c) { const k = Math.max(.6, Math.min(1.25, (.3 * c[0] + .59 * c[1] + .11 * c[2]) / 105)); return [46, 72, 62].map(v => Math.round(v * k)); }

// Sapins vus chargés de neige : ceux de l'application portent alors des paquets plus épais (réglage d'épaisseur, 1 à 1,4), à la mesure
// de leur part parmi les sapins de la photo.
export function epaisseurNeige(blancs) { return blancs.length ? Math.round((1 + .2 * blancs.filter(Boolean).length / blancs.length) * 10) / 10 : 1; }

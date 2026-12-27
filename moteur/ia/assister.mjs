// L'assistant connecté regarde de près ce que le calcul ne sait pas lire : la matière des surfaces, le sens des lames, les éléments douteux.
// Il choisit dans une liste, plusieurs fois ; le moteur ne retient qu'une majorité, et mesure lui-même places, tailles et couleurs.
import { PIECE } from '../inventaire/pieces.mjs';
import { bord, cadre } from '../inventaire/masques.mjs';
import { motsPour, parType, VOCABULAIRE } from '../inventaire/vocabulaire.mjs';
import { encoderJpeg } from '../io/image.mjs';
import { trait } from '../io/dessin.mjs';
import { choisir, choisirUnanime } from './questions.mjs';
import { cadreZone, decouper } from '../inventaire/zones.mjs';

const M = (id, texte) => ({ id, texte });
export const MATIERES = [M('bois', 'wood (planks, siding, boards)'), M('métal', 'metal (sheet or standing seam)'), M('pierre', 'natural stone'), M('brique', 'brick'), M('enduit', 'smooth plaster or painted wall'), M('béton', 'polished concrete or stone tiles'), M('tissu', 'fabric'), M('cuir', 'leather'), M('laine', 'carpet or rug, wool or fur'), M('neige', 'snow'), M('glace', 'ice or water'), M('verre', 'glass'), M('végétal', 'plants or foliage')];
export const PROFILS = [M('planches', 'flat boards or panelling'), M('rondins', 'round logs stacked on each other, as in a log cabin')];
export const SENS = [M('vertical', 'vertical boards'), M('horizontal', 'horizontal boards'), M('aucun', 'no visible boards')];
const SURFACES = new Set(['mur', 'toit', 'sol', 'plafond', 'terrasse', 'porche', 'balcon', 'mezzanine', 'ponton', 'tapis', 'canapé', 'fauteuil', 'plaid', 'porte', 'cheminée', 'poutre', 'poteau', 'muret', 'table basse', 'table à manger', 'plan de travail', 'îlot']), LAMES = new Set(['mur', 'porte']);

// L'élément, entouré de rouge, avec un peu de ce qui l'entoure.
export function gros(photo, masque, marge = .18) {
  const { data, width: W, height: H } = photo, b = bord(masque); let x0 = W, y0 = H, x1 = 0, y1 = 0; for (let i = 0; i < b.length; i++) if (b[i]) { const x = i % W, y = (i - x) / W; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const m = Math.max(16, marge * Math.max(x1 - x0, y1 - y0)), a = Math.max(0, Math.floor(x0 - m)), c = Math.max(0, Math.floor(y0 - m)), w = Math.min(W, Math.ceil(x1 + m)) - a, h = Math.min(H, Math.ceil(y1 + m)) - c, r = new Uint8Array(w * h * 3), e = Math.max(1, Math.round(Math.max(w, h) / 450));
  for (let y = 0; y < h; y++) r.set(data.subarray(3 * ((y + c) * W + a), 3 * ((y + c) * W + a + w)), 3 * y * w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (b[(y + c) * W + x + a]) for (let j = 0; j < e; j++) for (let i = 0; i < e; i++) if (x + i < w && y + j < h) r.set([255, 0, 0], 3 * ((y + j) * w + x + i));
  return { data: r, width: w, height: h };
}
// L'élément seul, sans trait : un contour rouge se lit comme des lames verticales.
export function nu(photo, masque) {
  const [x0, y0, x1, y1] = cadre(masque), w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), r = new Uint8Array(w * h * 3), { data, width: W } = photo;
  for (let y = 0; y < h; y++) r.set(data.subarray(3 * ((y + y0) * W + x0), 3 * ((y + y0) * W + x0 + w)), 3 * y * w); return { data: r, width: w, height: h };
}
// Réponses proposées pour un élément douteux : ce que le détoureur a cru, ses autres idées, puis des voisins de la même famille.
export function propositions(e, lieu) {
  const v = parType(e.type), l = [e.type, ...(e.autres ?? []).map(a => a.type)]; for (const c of VOCABULAIRE) if (l.length < 5 && c.famille === v?.famille && (c.ou === 'tous' || c.ou === lieu)) l.push(c.type);
  return [...[...new Set(l)].slice(0, 6).map(t => M(t, parType(t)?.mot)).filter(c => c.texte), M('autre', 'something else, or nothing clear')];
}
// Sûr de lui mais partagé entre deux familles (un fauteuil ou une luge) : le détoureur mérite une seconde lecture.
export const hesite = e => (e.autres ?? []).some(a => a.confiance >= .5 && parType(a.type) && parType(a.type).famille !== parType(e.type)?.famille);
// Le détoureur a lui-même donné deux noms à un objet (chaise ou fauteuil, fauteuil ou luge), même en étant sûr du premier : on les fait départager.
const HORS_DUEL = new Set(['zone', 'structure', 'ouverture', 'végétation', 'paysage']);
export const rivaux = e => HORS_DUEL.has(e.famille) || PIECE.has(e.type) || !parType(e.type)?.mot ? [] : [...new Set((e.autres ?? []).filter(a => a.confiance >= .5 && a.type !== e.type && parType(a.type)?.mot && !HORS_DUEL.has(parType(a.type).famille)).map(a => a.type))];
// Des mots qui décrivent la forme : un petit modèle confond des noms voisins, moins des descriptions.
const DESCRIPTIONS = { chaise: 'a simple chair with a thin seat and legs, usually without armrests', fauteuil: 'an armchair: a wide upholstered seat for one person, with thick armrests', 'canapé': 'a sofa: a long upholstered seat for two or more people',
  tabouret: 'a stool without a backrest', banc: 'a bench: a long seat for several people', 'fauteuil de jardin': 'an outdoor wooden chair with a slanted back and flat armrests', luge: 'a sled: wooden slats on two long curved runners, to slide on snow',
  guirlande: 'a long garland of fir branches', 'guirlande lumineuse': 'a thin string of small light bulbs', couronne: 'a round christmas wreath', 'sapin décoré': 'a decorated christmas tree', coussin: 'a cushion', plaid: 'a blanket thrown over something', rideau: 'a curtain', tapis: 'a rug on the floor' };
const decrit = c => ({ id: c.id, texte: DESCRIPTIONS[c.id] ?? c.texte });
// L'élément seul avec un peu de marge, sans trait.
export function isole(photo, masque, marge = .08) {
  const [x0, y0, x1, y1] = cadre(masque), m = Math.round(marge * Math.max(x1 - x0, y1 - y0)), a = Math.max(0, x0 - m), c = Math.max(0, y0 - m), w = Math.max(1, Math.min(photo.width, x1 + m) - a), h = Math.max(1, Math.min(photo.height, y1 + m) - c), r = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) r.set(photo.data.subarray(3 * ((y + c) * photo.width + a), 3 * ((y + c) * photo.width + a + w)), 3 * y * w); return { data: r, width: w, height: h };
}
// Duel entre les seuls noms du détoureur, puis, s'il contredit le premier nom, liste complète : les deux doivent nommer la même chose.
export async function departager(demander, e, lieu, images) {
  const q = 'What is the main object in this picture?', noms = [e.type, ...rivaux(e)], d = await choisir(demander, q, noms.map(t => decrit(M(t, parType(t).mot))), images);
  if (!d.id || d.id === e.type) return d;
  const l = await choisir(demander, q, propositions(e, lieu).map(decrit), images); return l.id === d.id && l.voix === l.essais && d.voix === d.essais ? d : { id: null, voix: 0, essais: d.essais + l.essais };
}
// Dedans ou dehors, sur la photo entière : un détoureur voit des sapins et de la neige par une baie et croit être dehors. image : JPEG en base64.
export const LIEUX = [M('dedans', 'inside a room of a house'), M('dehors', 'outdoors, in the open air')];
export const interrogerLieu = (demander, image) => choisir(demander, 'Where is the camera that took this picture?', LIEUX, [image]);
// La lecture du moteur, remplacée seulement par une réponse unanime qui la contredit.
export const trancherLieu = (lu, r) => r?.id && r.voix === r.essais && r.id !== lu.lieu ? { lieu: r.id, confiance: 1, corrige: lu.lieu } : lu;
// Ce qu'il y a à demander, du plus grand au plus petit.
export function aDemander(inventaire, { matieres = 24, doutes = 24 } = {}) {
  const l = [...inventaire.elements].sort((a, b) => b.aire - a.aire), vu = e => !e.vu_par_vitre;
  return { matieres: l.filter(e => SURFACES.has(e.type) && vu(e) && e.aire > .15).slice(0, matieres), doutes: l.filter(e => (e.confiance < .6 && e.aire > .02 || e.aire > .2 && !e.vu_par_vitre && hesite(e)) && parType(e.type)?.mot).slice(0, doutes),
    duels: l.filter(e => vu(e) && e.aire > .05 && rivaux(e).length).slice(0, doutes) };
}

// Rend { reponses: [{ id, sujet, valeur, voix, essais }] }. avance(part, reponse) après chaque élément.
export async function interroger({ photo, inventaire, lieu, demander, limites, avance = async () => {} }) {
  const q = aDemander(inventaire, limites), { matieres, duels } = q, departages = new Set(duels.map(e => e.id)), doutes = q.doutes.filter(e => !departages.has(e.id)), total = matieres.length + doutes.length + duels.length, reponses = []; let fait = 0;
  const image = async (vue, cote) => [(await encoderJpeg(vue, { coteMin: cote, coteMax: cote })).toString('base64')], voir = e => image(gros(photo, inventaire.masques[e.id]), 640);
  const noter = (e, sujet, r) => { const n = { id: e.id, type: e.type, sujet, valeur: r.id, voix: r.voix, essais: r.essais }; reponses.push(n); return n; };
  for (const e of matieres) {
    const images = await voir(e), r = noter(e, 'matière', await choisir(demander, 'What is the surface outlined in red made of?', MATIERES, images));
    if (r.valeur === 'bois' && LAMES.has(e.type)) noter(e, 'sens', await choisir(demander, `Look at the ${parType(e.type)?.mot ?? 'wall'} in this picture. How do its boards run?`, SENS, await image(nu(photo, inventaire.masques[e.id]), 900)));
    await avance(++fait / total, r);
  }
  for (const e of doutes) await avance(++fait / total, noter(e, 'identité', await choisir(demander, 'What is the object outlined in red?', propositions(e, lieu), await voir(e))));
  for (const e of duels) await avance(++fait / total, noter(e, 'identité', await departager(demander, e, lieu, await image(isole(photo, inventaire.masques[e.id]), 640))));
  return { reponses };
}

// Reporte les réponses sûres sur l'inventaire : matière, sens des lames et identité. Une identité n'est changée que si la réponse est unanime, qu'elle nomme
// autre chose qu'« autre » et qu'aucun des deux types n'est une partie de la pièce : rien n'est jamais retiré. « corrige » garde l'ancien type.
// Un renommage ne peut pas contredire ce qui est mesuré : un arbre dont les pixels sont verts n'est pas un arbre nu.
export function contredit(e, type) {
  // Un luminaire plus de trois fois plus haut que large sur la photo tient debout au sol : ce n'est pas une lampe à poser.
  if (type === 'lampe à poser' && e.type === 'lampadaire' && e.boite && e.boite[3] - e.boite[1] > 3 * (e.boite[2] - e.boite[0])) return true;
  if (type !== 'arbre nu' || e.type !== 'conifère' || !/^#[0-9a-f]{6}$/i.test(e.couleur ?? '')) return false;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(e.couleur.slice(i, i + 2), 16)); return g > r && g >= b;
}
// Garde-fous d'un renommage : rien de vu à travers une vitre (trop petit pour être reconnu), une guirlande ou une rambarde reste ce qu'elle est
// (renommée en couronne, elle devient une boule), et hors grandes zones le nom doit avoir été envisagé aussi par le détoureur.
const ALLONGES = new Set(['guirlande', 'guirlande lumineuse', 'garde-corps', 'clôture']);
export const recevable = (e, type) => !e.vu_par_vitre && !ALLONGES.has(e.type) && (e.famille === 'zone' || !e.autres || e.autres.some(a => a.type === type));
export function appliquer(inventaire, reponses) {
  const par = new Map(inventaire.elements.map(e => [e.id, e]));
  for (const r of reponses) { const e = par.get(r.id); if (!e || !r.valeur) continue; if (r.sujet === 'matière') e.matiere = r.valeur; if (r.sujet === 'sens') e.sens = r.valeur; if (r.sujet === 'identité') { if (r.valeur === e.type) e.verifie = true; else if (recevable(e, r.valeur) && r.voix === r.essais && r.valeur !== 'autre' && parType(r.valeur) && !PIECE.has(r.valeur) && !PIECE.has(e.type) && !contredit(e, r.valeur)) { e.corrige = e.type; e.type = r.valeur; e.famille = parType(r.valeur).famille; delete e.variante; } else e.avis = r.valeur; } }
  return inventaire;
}

// Même question sur les surfaces construites, vues à travers leur propre masque : [{ id, type, masque, part }], part en % de la photo.
export async function interrogerSurfaces({ photo, surfaces, demander, max = 16, ensemble = 3, dedans = false, avance = async () => {} }) {
  const file = surfaces.filter(s => s.part > .12).slice(0, max), reponses = []; let fait = 0; const image = async (vue, cote) => [(await encoderJpeg(vue, { coteMin: cote, coteMax: cote })).toString('base64')];
  // Une réponse partagée est relue sur la surface seule, sans contour ; la seconde lecture ne vaut qu'unanime et sans contredire la première.
  const lireMatiere = async s => {
    const q = 'What is the surface outlined in red made of?', premier = await choisir(demander, q, MATIERES, await image(gros(photo, s.masque), 640));
    let r = premier;
    if (premier.voix < premier.essais) { const second = await choisir(demander, 'What is this surface made of?', MATIERES, await image(nu(photo, s.masque), 640)); if (second.id && second.voix === second.essais && (!premier.id || premier.id === second.id)) r = second; }
    // Ni neige ni glace à l'intérieur d'une maison.
    return dedans && (r.id === 'neige' || r.id === 'glace') ? { ...r, id: null } : r;
  };
  const une = async s => {
    const noter = (sujet, r) => { const n = { id: s.id, type: s.type, sujet, valeur: r.id, voix: r.voix, essais: r.essais }; reponses.push(n); return n; }, r = noter('matière', await lireMatiere(s));
    if (r.valeur === 'bois' && s.type === 'mur') { const vue = await image(nu(photo, s.masque), 900), sens = noter('sens', await choisir(demander, 'Look at the wall in this picture. How do its wall boards run?', SENS, vue)); if (sens.valeur === 'horizontal') noter('profil', await choisir(demander, 'Look at the wooden wall in this picture. What is it built of?', PROFILS, vue)); } await avance(++fait / file.length, r);
  };
  // Un assistant local répond à plusieurs questions à la fois presque aussi vite qu'à une seule.
  const reste = file.slice(); await Promise.all(Array.from({ length: Math.min(ensemble, reste.length) }, async () => { for (let s; (s = reste.shift());) await une(s); })); const rang = new Map(file.map((s, i) => [s.id, i])); return { reponses: reponses.sort((a, b) => rang.get(a.id) - rang.get(b.id) || (a.sujet < b.sujet ? -1 : 1)) };
}

// Zones que rien n'explique : recadrées avec leur contour rouge, une question fermée (types du lieu + « rien de particulier »), trois fois, seule une réponse unanime est gardée.
// Rend [{ id, boite, valeur, voix, essais }]. La place et la taille restent celles du détecteur : l'assistant ne donne qu'un nom.
export function recadrer(photo, boite) {
  const r = cadreZone(photo, boite), vue = decouper(photo, r), p = [r.a - r.x0, r.b - r.y0], q = [r.c - r.x0, r.d - r.y0];
  for (const [u, v] of [[[p[0], p[1]], [q[0], p[1]]], [[q[0], p[1]], [q[0], q[1]]], [[q[0], q[1]], [p[0], q[1]]], [[p[0], q[1]], [p[0], p[1]]]]) trait(vue, u, v, [255, 0, 0], { epaisseur: 2 });
  return vue;
}
// Famille d'abord, puis le type dans cette famille seulement (15 au plus) : une liste courte se lit mieux.
export const FAMILLES = [M('mobilier', 'furniture'), M('objet', 'small object'), M('décor', 'decoration'), M('lumière', 'light'), M('textile', 'fabric or textile'), M('structure', 'part of the building (wall, floor, ceiling, beam)'), M('ouverture', 'window or door'), M('cuisine', 'kitchen item'), M('végétation', 'plant or tree'), M('feu', 'fire or fireplace'), M('vivant', 'person or animal'), M('rien', 'nothing in particular')];
export async function interrogerZones({ photo, zones, lieu, demander, avance = async () => {} }) {
  const reponses = [];
  for (const [i, z] of zones.entries()) {
    const images = [(await encoderJpeg(recadrer(photo, z.boite), { coteMin: 640, coteMax: 640 })).toString('base64')];
    const f = await choisirUnanime(demander, 'What kind of thing is inside the red outline?', FAMILLES, images);
    let valeur = null, voix = f.voix, essais = f.essais;
    if (f.id && f.id !== 'rien') {
      const types = [...new Map(motsPour(lieu).filter(v => v.famille === f.id).map(v => [v.type, M(v.type, parType(v.type)?.mot)])).values()].filter(c => c.texte).slice(0, 15);
      if (types.length) { const t = await choisirUnanime(demander, 'What is the object inside the red outline?', types, images); valeur = t.id; voix = t.voix; essais += t.essais; }
    } else if (f.id === 'rien') valeur = 'rien';
    reponses.push({ id: z.id, boite: z.boite, famille: f.id, valeur, voix, essais }); await avance((i + 1) / zones.length, reponses.at(-1));
  }
  return reponses;
}

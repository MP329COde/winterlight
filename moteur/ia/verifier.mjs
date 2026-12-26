// Vérification avant import, en trois temps : le moteur désigne les objets fragiles d'après ses propres mesures, l'assistant donne
// un second avis, puis le détecteur relit la zone. Une erreur est certaine quand les deux nient ; quand ils se contredisent, c'est
// un doute, et l'utilisateur tranche. Un petit modèle nie aussi des objets bien présents : son avis seul ne retire jamais rien.
import { PIECE } from '../inventaire/pieces.mjs';
import { parType } from '../inventaire/vocabulaire.mjs';
import { cadre } from '../inventaire/masques.mjs';
import { cadreZone, decouper } from '../inventaire/zones.mjs';
import { encoderJpeg } from '../io/image.mjs';
import { trait } from '../io/dessin.mjs';
import { choisir } from './questions.mjs';
import { gros } from './assister.mjs';

const DECOR = new Set(['zone', 'structure', 'ouverture', 'paysage']);
export const RAISONS = { sur: 'reconnaissance peu sûre', forme: 'forme ou place loin de la photo', absent: 'absent de l’image reconstruite', avis: 'l’assistant ne le voit pas sur la photo', relu: 'le détecteur ne le retrouve pas à la relecture', autre: 'le détecteur y voit plutôt autre chose' };

// Objets construits (ils ont au moins un élément dans la scène) que la mesure ou la reconnaissance met en doute, les moins sûrs d'abord.
export function aVerifier({ elements, scene, mesure, max = 16 }) {
  const l = [];
  for (const e of elements) {
    if (e.vu_par_vitre || e.aire < .05 || PIECE.has(e.type) || DECOR.has(e.famille) || !parType(e.type)?.mot) continue;
    const poses = scene.filter(o => o.id === e.id || o.id.startsWith(`${e.id}-`)); if (!poses.length) continue;
    const raisons = [...(e.confiance < .75 ? [RAISONS.sur] : []), ...(mesure.absents?.includes(e.id) ? [RAISONS.absent] : mesure.elements[e.id]?.iou < .3 ? [RAISONS.forme] : [])];
    if (raisons.length) l.push({ id: e.id, type: e.type, nom: poses[0].name ?? e.id, ids: poses.map(o => o.id), confiance: e.confiance, raisons });
  }
  return l.sort((a, b) => b.raisons.length - a.raisons.length || a.confiance - b.confiance).slice(0, max);
}

// Réduction ou agrandissement au plus proche voisin, centré dans une case carrée. Rend où tombe un point de l'original.
function poserDansCase(planche, vue, x0, y0, cote) {
  const k = Math.min(cote / vue.width, cote / vue.height), w = Math.max(1, Math.floor(vue.width * k)), h = Math.max(1, Math.floor(vue.height * k)), dx = x0 + ((cote - w) >> 1), dy = y0 + ((cote - h) >> 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = 3 * (Math.min(vue.height - 1, Math.floor(y / k)) * vue.width + Math.min(vue.width - 1, Math.floor(x / k))); planche.data.set(vue.data.subarray(s, s + 3), 3 * ((y + dy) * planche.width + x + dx)); }
  return (u, v) => [dx + u * k, dy + v * k];
}
// Les zones à relire, réunies en planches de neuf cases : le détecteur ne se charge qu'une fois par planche.
export function planches(photo, candidats, masques, { cote = 512, parLigne = 3 } = {}) {
  const sortie = [];
  for (let i = 0; i < candidats.length; i += parLigne ** 2) {
    const lot = candidats.slice(i, i + parLigne ** 2), image = { width: cote * parLigne, height: cote * Math.ceil(lot.length / parLigne), data: new Uint8Array(3 * cote * parLigne * cote * Math.ceil(lot.length / parLigne)).fill(127) };
    const cases = lot.map((c, k) => {
      const [u0, v0, u1, v1] = cadre(masques[c.id]), boite = [u0 / photo.width * 1000, v0 / photo.height * 1000, u1 / photo.width * 1000, v1 / photo.height * 1000], r = cadreZone(photo, boite, .5), x = (k % parLigne) * cote, y = Math.floor(k / parLigne) * cote;
      const vers = poserDansCase(image, decouper(photo, r), x, y, cote), [a, b] = vers(u0 - r.x0, v0 - r.y0), [d, e] = vers(u1 - r.x0, v1 - r.y0);
      return { id: c.id, type: c.type, zone: [x, y, x + cote, y + cote], attendu: [a, b, d, e] };
    });
    sortie.push({ image, cases });
  }
  return sortie;
}
const recouvre = (p, q) => { const w = Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])), h = Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1])), c = w * h, t = (p[2] - p[0]) * (p[3] - p[1]) + (q[2] - q[0]) * (q[3] - q[1]) - c; return t > 0 ? c / t : 0; };
// detections : [{ type, boite en pixels de la planche }]. Rend { relu: 'confirme' | 'autre' | 'rien', autre? } par case.
export function relire(cases, detections) {
  return cases.map(c => {
    const dedans = detections.filter(d => { const x = (d.boite[0] + d.boite[2]) / 2, y = (d.boite[1] + d.boite[3]) / 2; return x >= c.zone[0] && x < c.zone[2] && y >= c.zone[1] && y < c.zone[3]; });
    if (dedans.some(d => d.type === c.type && recouvre(d.boite, c.attendu) > .3)) return { id: c.id, relu: 'confirme' };
    const autre = dedans.find(d => d.type !== c.type && recouvre(d.boite, c.attendu) > .5);
    return autre ? { id: c.id, relu: 'autre', autre: autre.type } : { id: c.id, relu: 'rien' };
  });
}

const OUI = [{ id: 'oui', texte: 'yes' }, { id: 'non', texte: 'no' }];
export async function demanderAvis({ candidats, photo, masques, demander, avance = async () => {} }) {
  const avis = new Map();
  for (const [i, c] of candidats.entries()) {
    const image = (await encoderJpeg(gros(photo, masques[c.id]), { coteMin: 640, coteMax: 640 })).toString('base64'), r = await choisir(demander, `Is the object outlined in red a ${parType(c.type).mot}?`, OUI, [image]);
    avis.set(c.id, r.voix === r.essais ? r.id : null); await avance((i + 1) / candidats.length);
  }
  return avis;
}

// avis : réponse de l'assistant ('oui', 'non' ou null) ; relu : lecture du détecteur (undefined s'il n'a pas pu relire).
// Rend 'erreur' (à retirer), 'doute' (à l'utilisateur), 'forme' (l'objet existe, sa forme est à revoir) ou 'juste'.
export function juger({ raisons, avis = null, relu }) {
  const forme = raisons.some(r => r !== RAISONS.sur);
  if (relu === 'confirme') return avis === 'non' ? 'doute' : forme ? 'forme' : 'juste';
  if (relu === 'rien' || relu === 'autre') return avis === 'non' ? 'erreur' : 'doute';
  return avis === 'non' ? 'doute' : forme ? 'forme' : 'juste';
}

export function verdicts({ candidats, avis = new Map(), relectures = [] }) {
  const lu = new Map(relectures.map(r => [r.id, r])), ordre = { erreur: 0, doute: 1, forme: 2 };
  return candidats.map(c => {
    const a = avis.get(c.id) ?? null, r = lu.get(c.id), verdict = juger({ raisons: c.raisons, avis: a, relu: r?.relu });
    const raisons = [...c.raisons, ...(a === 'non' ? [RAISONS.avis] : []), ...(r?.relu === 'rien' ? [RAISONS.relu] : []), ...(r?.relu === 'autre' ? [RAISONS.autre] : [])];
    return { id: c.id, type: c.type, nom: c.nom, ids: c.ids, raisons, verdict, ...(r?.autre ? { autre: parType(r.autre)?.type ?? r.autre } : {}) };
  }).filter(v => v.verdict !== 'juste').sort((a, b) => ordre[a.verdict] - ordre[b.verdict]);
}

// La preuve montrée à l'utilisateur : la zone de la photo et, à côté, la même zone de l'image reconstruite par le moteur.
export function preuve(photo, masque, rendu = null) {
  const [u0, v0, u1, v1] = cadre(masque), r = cadreZone(photo, [u0 / photo.width * 1000, v0 / photo.height * 1000, u1 / photo.width * 1000, v1 / photo.height * 1000], .4), gauche = decouper(photo, r);
  for (const [a, b] of [[[u0, v0], [u1, v0]], [[u1, v0], [u1, v1]], [[u1, v1], [u0, v1]], [[u0, v1], [u0, v0]]]) trait(gauche, [a[0] - r.x0, a[1] - r.y0], [b[0] - r.x0, b[1] - r.y0], [255, 0, 0], { epaisseur: 2 });
  if (!rendu || rendu.width !== photo.width || rendu.height !== photo.height) return gauche;
  const droite = decouper(rendu, r), w = gauche.width + 8 + droite.width, data = new Uint8Array(3 * w * gauche.height).fill(255);
  for (let y = 0; y < gauche.height; y++) { data.set(gauche.data.subarray(3 * y * gauche.width, 3 * (y + 1) * gauche.width), 3 * y * w); data.set(droite.data.subarray(3 * y * droite.width, 3 * (y + 1) * droite.width), 3 * (y * w + gauche.width + 8)); }
  return { data, width: w, height: gauche.height };
}

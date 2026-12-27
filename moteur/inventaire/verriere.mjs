// Une véranda ou une verrière vue du jardin : beaucoup de vitres tenues par des montants de métal, et aucun mur de maison pour les porter.
// Son vitrage ouvert laisse voir une vraie pièce : les meubles qui s'y trouvent sont là, ce ne sont pas des erreurs de lecture. Module pur.
import { aire, cadre, decompresser } from './masques.mjs';

const VITRES = new Set(['fenêtre', 'porte vitrée']), MEUBLES = new Set(['canapé', 'fauteuil', 'chaise', 'table basse', 'table à manger', 'bibliothèque', 'meuble de cuisine', 'lustre']);
export const metal = e => e.type === 'poteau' && (e.variante ?? e.voc?.variante) === 'métal';
export const estVerriere = elements => !elements.some(e => e.type === 'maison') && elements.filter(e => VITRES.has(e.type)).length >= 6 && elements.filter(metal).length >= 2;

const SIEGES = new Set(['chaise', 'fauteuil']), memeBoite = (a, b) => { const [p, q] = [cadre(a.masque), cadre(b.masque)], c = Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1])), s = r => (r[2] - r[0]) * (r[3] - r[1]); return c > .8 * (s(p) + s(q) - c); };
// Un même siège nommé « chaise », « fauteuil » et « canapé » est un fauteuil : le nom le plus précis l'emporte sur la chaise, et il n'est bâti qu'une fois.
export function unSiege(liste) {
  const fauteuils = liste.filter(d => d.type === 'fauteuil'), sieges = liste.filter(d => SIEGES.has(d.type)), retires = new Set(liste.filter(d => d.type === 'canapé' && sieges.some(s => memeBoite(s, d))));
  for (const d of liste) if (d.type === 'chaise' && fauteuils.some(f => f.score >= .6 && memeBoite(f, d))) retires.add(d);
  for (const f of fauteuils) for (const d of retires) if (d.type === 'chaise' && memeBoite(f, d)) f.score = Math.max(f.score, d.score);
  return liste.filter(d => !retires.has(d));
}

// Les meubles tenant entre les vitres et les montants d'une verrière (au moins 70 % dans leur cadre commun) sont gardés et marqués « abrite ».
export function abriter(liste) {
  if (!estVerriere(liste)) return liste;
  liste = unSiege(liste);
  const boites = liste.filter(d => VITRES.has(d.type) || metal(d)).map(d => cadre(d.masque)), x0 = Math.min(...boites.map(b => b[0])), y0 = Math.min(...boites.map(b => b[1])), x1 = Math.max(...boites.map(b => b[2])), y1 = Math.max(...boites.map(b => b[3]));
  for (const d of liste) if (MEUBLES.has(d.type)) {
    const bits = decompresser(d.masque), w = d.masque.w; let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) n += bits[y * w + x];
    if (n >= .7 * aire(d.masque)) d.abrite = true;
  }
  return liste;
}

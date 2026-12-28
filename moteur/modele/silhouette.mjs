// Filet de sécurité de la pièce : un élément de structure absent ou mal placé est refait d'après son masque, sur un plan face à la caméra,
// à la profondeur que le réseau mesure. De la caméra, sa silhouette est alors exacte ; les vides d'un garde-corps restent des vides.
// Une ouverture ne garde que son cadre. Une surface (plancher de balcon ou de porche, toit, façade) est posée sur son propre plan, à plat ou
// ajusté au relief. Le sol et le plafond d'une pièce ne sont repris que s'ils manquent : ils s'étendent à bon droit sous ce qui les couvre.
// Module pur. Unité : hauteur de caméra ; l'œil est en (0, 1, 0).
import { decompresser } from '../inventaire/masques.mjs';
import { plan } from './nuage.mjs';
import { positionsApplication } from '../rendu/positions.mjs';
import { rendre } from '../rendu/triangles.mjs';

const PLATS = new Set(['balcon', 'porche', 'terrasse', 'mezzanine', 'sol', 'plafond']), PENTES = new Set(['toit', 'mur', 'maison']), SI_ABSENT = new Set(['sol', 'plafond', 'terrasse']);
export const REPRIS = new Set(['poteau', 'poutre', 'garde-corps', 'fenêtre', 'porte', 'porte vitrée', 'baie vitrée', 'conduit', ...PLATS, ...PENTES]);
const OUVERTURES = new Set(['fenêtre', 'porte vitrée', 'baie vitrée']);
const scalaire = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unite = a => { const n = Math.hypot(...a) || 1; return a.map(x => x / n); };

// Les cases du masque, réunies en rectangles [x0, y0, x1, y1] de cases. cadre : épaisseur en cases du seul bord gardé, 0 pour tout garder.
export function rectangles(masque, pas, cadre = 0) {
  const bits = decompresser(masque), W = Math.ceil(masque.w / pas), H = Math.ceil(masque.h / pas), n = new Uint16Array(W * H);
  for (let y = 0, i = 0; y < masque.h; y++) for (let x = 0; x < masque.w; x++, i++) if (bits[i]) n[Math.floor(y / pas) * W + Math.floor(x / pas)]++;
  const plein = (x, y) => x >= 0 && y >= 0 && x < W && y < H && n[y * W + x] * 3 >= pas * pas;
  const garde = (x, y) => plein(x, y) && (!cadre || !plein(x - cadre, y) || !plein(x + cadre, y) || !plein(x, y - cadre) || !plein(x, y + cadre));
  const out = []; let ouverts = new Map();
  for (let y = 0; y <= H; y++) {
    const suivants = new Map();
    for (let x = 0; y < H && x < W; x++) if (garde(x, y)) { let f = x; while (f + 1 < W && garde(f + 1, y)) f++; const k = `${x},${f}`; suivants.set(k, ouverts.get(k) ?? [x, y, f + 1]); ouverts.delete(k); x = f; }
    for (const [x0, y0, x1] of ouverts.values()) out.push([x0, y0, x1, y]);
    ouverts = suivants;
  }
  return out;
}

// Triangles de la silhouette : masque, profondeur D le long de la visée, épaisseur. normale : celle du plan qui la porte, face à la caméra
// par défaut. Ce plan passe par le point de la visée à la profondeur D ; aucun sommet ne s'en éloigne à plus du double ni à moins de moitié.
export function silhouette(masque, { vue, W, H, D, epaisseur, pas, cadre = 0, normale = null }) {
  const centre = unite(vue.rayon(W / 2, H / 2)), oeil = [0, 1, 0];
  const axe = vue.rayon(W / 2, H / 2).map((v, k, r) => v / scalaire(r, centre)), n = normale ?? centre, visee = scalaire(axe, n);
  const au = (x, y, d) => { const r = vue.rayon(x * W / masque.w, y * H / masque.h), face = d / scalaire(r, centre), porte = d * visee / (scalaire(r, n) || 1e-9), t = porte > 0 ? Math.max(.5 * face, Math.min(2 * face, porte)) : face; return r.map((v, k) => oeil[k] + v * t); };
  return rectangles(masque, pas, cadre).flatMap(([x0, y0, x1, y1]) => {
    const coins = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [Math.min(masque.w, x * pas), Math.min(masque.h, y * pas)]);
    const a = coins.map(([x, y]) => au(x, y, D)), b = coins.map(([x, y]) => au(x, y, D + epaisseur)), quad = (p, q, r, s) => [[p, q, r], [p, r, s]];
    return [...quad(a[0], a[3], a[2], a[1]), ...quad(b[0], b[1], b[2], b[3]), ...[0, 1, 2, 3].flatMap(i => { const j = (i + 1) % 4; return quad(a[i], a[j], b[j], b[i]); })];
  });
}

// Juge la scène avec le rendu du moteur et remplace chaque élément de structure raté. Une silhouette encore masquée est rapprochée
// le long du regard : vue de la caméra, rien ne change, sauf ce qui la cachait. Une reprise qui cache un élément jusque-là juste est
// annulée. Rend les identifiants repris.
export function reprendreStructure(scene, { inventaire, camera, largeur: W, hauteur: H, essais = 6 }) {
  const juger = () => {
    const tris = scene.objets.flatMap((o, id) => o.pieces.filter(p => !(p.opacite < .5)).flatMap(p => p.triangles.map(q => ({ p: q.map(v => [v[0], v[1] - 1, v[2]]), couleur: [0, 0, 0], id }))));
    const ids = Int32Array.from(rendre(tris, camera, W, H, {}).ids, i => i < 0 ? 0 : i + 1), noms = scene.objets.map(o => o.id);
    return { ids, noms, liste: positionsApplication({ elements: inventaire.elements, masques: inventaire.masques, ids, noms, w: W, h: H }).liste };
  };
  const { vue } = scene.nuage, centre = unite(vue.rayon(W / 2, H / 2)), metre = 1 / scene.metre, par = new Map(inventaire.elements.map(e => [e.id, e]));
  const origines = new Map(), profondeurs = new Map(), annules = new Set();
  const poser = (id, neuf) => { const rang = scene.objets.findIndex(o => o.id === id); if (rang < 0) { if (neuf) scene.objets.push(neuf); } else if (neuf) scene.objets[rang] = neuf; else scene.objets.splice(rang, 1); };
  let vue0 = juger();
  const justes = new Set(vue0.liste.filter(o => o.etat === 'juste').map(o => o.id));
  // Les reprises qui couvrent un élément perdu sont retirées, jusqu'à ce que plus aucune ne lui nuise.
  const proteger = bilan => {
    for (;;) {
      const fautives = new Set();
      for (const { id, etat } of bilan.liste) if (etat !== 'juste' && justes.has(id) && !profondeurs.has(id)) {
        const m = inventaire.masques[id], couvert = new Map(); let total = 0;
        for (let k = 0; k < m.plages.length; k += 2) for (let p = m.plages[k]; p < m.plages[k] + m.plages[k + 1]; p++) { const i = bilan.ids[Math.floor(Math.floor(p / m.w) * H / m.h) * W + Math.floor(p % m.w * W / m.w)], nom = i ? bilan.noms[i - 1] : null; total++; if (profondeurs.has(nom)) couvert.set(nom, (couvert.get(nom) ?? 0) + 1); }
        for (const [nom, n] of couvert) if (n > .15 * total) fautives.add(nom);
      }
      if (!fautives.size) return bilan;
      for (const id of fautives) { poser(id, origines.get(id)); profondeurs.delete(id); annules.add(id); }
      bilan = juger();
    }
  };
  for (let essai = 0; essai < essais; essai++) {
    let change = false;
    for (const { id, type, etat } of vue0.liste) {
      if (!REPRIS.has(type) || etat === 'juste' || annules.has(id) || SI_ABSENT.has(type) && !profondeurs.has(id) && etat !== 'absent' && etat !== 'invisible') continue;
      // Une surface n'est pas rapprochée : large, elle cacherait les objets qui sont devant.
      if (profondeurs.has(id) && (PLATS.has(type) || PENTES.has(type))) continue;
      const e = par.get(id), masque = inventaire.masques[id]; if (!masque) continue;
      // Un plancher est à plat ; un toit ou une façade suit le plan de ses mesures, s'il y en a assez.
      const normale = PLATS.has(type) ? [0, 1, 0] : PENTES.has(type) ? plan(scene.nuage.points(id))?.normale ?? null : null;
      let D = profondeurs.get(id);
      // Au premier essai, le quart le plus proche des mesures : devant le mur qui porte l'élément. Ensuite, un sixième plus près à chaque fois.
      if (D) D *= .84; else { const loin = scene.nuage.points(id).map(p => scalaire([p[0], p[1] - 1, p[2]], centre)).filter(d => d > 0).sort((a, b) => a - b); if (!loin.length) continue; D = loin[Math.floor(loin.length * .25)]; }
      const triangles = silhouette(masque, { vue, W, H, D, normale, epaisseur: .08 * metre * (profondeurs.has(id) ? .84 ** essai : 1), pas: Math.max(2, Math.round(masque.w / 700)), cadre: OUVERTURES.has(type) ? Math.max(2, Math.round(masque.w / 500)) : 0 });
      if (!triangles.length) continue;
      const ancien = scene.objets.find(o => o.id === id);
      if (!origines.has(id)) origines.set(id, ancien);
      profondeurs.set(id, D); change = true;
      const couleur = [1, 3, 5].map(i => parseInt(e.couleur.slice(i, i + 2), 16));
      poser(id, { id, type, silhouette: true, deduit: true, dehors: ancien?.dehors, pieces: [{ couleur, rugosite: .8, triangles }] });
    }
    if (!change) break;
    vue0 = proteger(juger());
  }
  return [...profondeurs.keys()];
}

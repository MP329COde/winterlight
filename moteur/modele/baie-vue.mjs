// La baie vitrée vue de l'intérieur : des vantaux côte à côte par lesquels on voit le paysage sont un seul mur. Module pur.
//
// Le relief traverse le verre : la profondeur d'un carreau est celle du paysage, elle ne dit ni la direction ni la
// distance du mur. La direction se lit sur la ligne des seuils, la distance sur ce que le relief voit de plus proche
// dans les carreaux (leurs montants et leur cadre).
import { vuParLaBaie } from '../inventaire/fusion.mjs';
import { enVerre } from '../inventaire/vitrages.mjs';
import { cadre } from '../inventaire/masques.mjs';
import { percer } from './piece.mjs';
import { centile, mediane } from './nuage.mjs';

// Un petit carreau tenu dans la largeur d'un grand vantail (imposte, reflet) n'est pas un vantail de plus : son seuil fausserait la ligne.
export function vantaux(vitres) {
  const aire = e => (e.boite[2] - e.boite[0]) * (e.boite[3] - e.boite[1]), dans = (p, g) => (Math.min(p.boite[2], g.boite[2]) - Math.max(p.boite[0], g.boite[0])) >= .8 * (p.boite[2] - p.boite[0]);
  return vitres.filter(e => !vitres.some(g => g !== e && aire(g) > 3 * aire(e) && dans(e, g))).sort((a, b) => a.boite[0] - b.boite[0]);
}

export function baieVue({ inventaire, nuage, W, H }) {
  if (!vuParLaBaie(inventaire)) return null;
  const vitres = vantaux(inventaire.elements.filter(e => (e.type === 'fenêtre' || e.type === 'porte vitrée') && !e.parent && nuage.points(e.id).length >= 6));
  if (!vitres.length) return null;
  // Deux vantaux d'un même mur se suivent : un grand vide entre eux, ce sont deux fenêtres distinctes (un angle de pièce).
  if (vitres.some((e, i) => i && e.boite[0] - Math.max(...vitres.slice(0, i).map(v => v.boite[2])) > 80)) return null;
  // Les seuils : sur la photo, ceux d'un même mur sont alignés.
  const seuils = vitres.map(e => [(e.boite[0] + e.boite[2]) / 2, e.boite[3]]), a = seuils[0], b = seuils.at(-1);
  if (seuils.some(([x, y]) => Math.abs(y - a[1] - (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0] || 1)) > 60)) return null;
  // Leur direction au sol : le milieu de chaque seuil, ou les deux coins d'un vantail seul.
  const bas = vitres.length > 1 ? seuils : [[vitres[0].boite[0], vitres[0].boite[3]], [vitres[0].boite[2], vitres[0].boite[3]]];
  const P = bas.map(([x, y]) => percer(nuage.vue, [x / 1000 * W, y / 1000 * H], 1, 0)).filter(Boolean); if (P.length < 2) return null;
  const axe = Math.abs(P.at(-1)[0] - P[0][0]) >= Math.abs(P.at(-1)[2] - P[0][2]) ? 2 : 0;
  const signe = Math.sign(mediane(P.map(p => p[axe])));
  const valeur = signe * mediane(vitres.map(e => centile(nuage.points(e.id).map(p => p[axe] * signe).filter(v => v > 0), .1)));
  return valeur * signe > .3 ? { axe, valeur, ids: new Set(vitres.map(e => e.id)) } : null;
}

// La baie posée, ce que ses vitres encadrent est trié. Un siège ou un garde-corps est dehors si le relief le met au-delà du mur :
// le siège, devenu fauteuil de jardin, n'est pas un fauteuil de salon ; les montants de la baie ne font pas du garde-corps un garde-corps
// en verre. Une poutre vue dans les vitres est toujours dehors : au plafond de la pièce, elle serait au-dessus d'elles.
const SIEGES = new Set(['chaise', 'fauteuil']), DU_DEHORS = new Set(['neige au sol', 'terrain', 'terrasse', 'herbe']);
export function trierLaBaie({ inventaire, nuage, baie, photo }) {
  const neige = inventaire.elements.some(e => DU_DEHORS.has(e.type)), signe = Math.sign(baie?.valeur ?? 0);
  for (const e of inventaire.elements.filter(e => e.par_la_baie)) {
    const P = baie && nuage.points(e.id), auDela = P?.length > 3 && mediane(P.map(p => p[baie.axe])) * signe > Math.abs(baie.valeur) * 1.05;
    if (!baie || !auDela && !['poutre', 'poteau'].includes(e.type)) { delete e.par_la_baie; continue; }
    if (neige && SIEGES.has(e.type)) { e.type = 'fauteuil de jardin'; e.famille = 'mobilier'; }
    if (e.type === 'garde-corps' && e.variante === 'verre' && photo) {
      // Lu seulement dans les vitres : les montants de la baie ne comptent pas.
      const masque = inventaire.masques[e.id], cache = new Uint8Array(masque.w * masque.h).fill(1);
      for (const v of inventaire.elements.filter(v => baie.ids.has(v.id))) { const [x0, y0, x1, y1] = cadre(inventaire.masques[v.id]); for (let y = y0; y < y1; y++) cache.fill(0, y * masque.w + x0, y * masque.w + x1); }
      if (!enVerre({ ...e, masque }, cache, photo)) delete e.variante;
    }
  }
}

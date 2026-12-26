// Un cadeau que la photo montre n'a rien devant lui à cet endroit : un siège ou un coussin placé devant, et rendu trop haut,
// est abaissé (sur sa base, sans le déformer autrement) jusqu'à le découvrir. Unités : hauteur de caméra, caméra en [0, 1, 0]. Module pur.
import { decompresser } from '../inventaire/masques.mjs';

const DEVANT = ['canapé', 'fauteuil', 'coussin', 'plaid']; // les sièges d'abord : ce qui est posé dessus descend avec eux
const GW = 320;

const sommets = o => o.pieces.flatMap(q => q.triangles.flat());
const loin = o => { const s = sommets(o); return s.reduce((t, p) => t + Math.hypot(p[0], p[1] - 1, p[2]), 0) / s.length; };

// Cases de la grille couvertes par l'objet, sa hauteur ramenée à la part s à partir de sa base.
function couvre(o, s, bas, { vue, W, H }, gh) {
  const g = new Uint8Array(GW * gh), px = p => { const q = vue.pixel([p[0], bas + (p[1] - bas) * s - 1, p[2]]); return q && [q[0] / W * GW, q[1] / H * gh]; };
  for (const { triangles } of o.pieces) for (const t of triangles) {
    const [a, b, c] = t.map(px); if (!a || !b || !c) continue;
    const aire = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(aire) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(gh - 1, Math.max(a[1], b[1], c[1])); y++)
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(GW - 1, Math.max(a[0], b[0], c[0])); x++) {
        const u = ((b[0] - x - .5) * (c[1] - y - .5) - (b[1] - y - .5) * (c[0] - x - .5)) / aire, v = ((c[0] - x - .5) * (a[1] - y - .5) - (c[1] - y - .5) * (a[0] - x - .5)) / aire;
        if (u >= 0 && v >= 0 && u + v <= 1) g[y * GW + x] = 1;
      }
  }
  return g;
}

const reduire = (masque, gh) => { const b = decompresser(masque), l = []; for (let y = 0; y < gh; y++) for (let x = 0; x < GW; x++) if (b[Math.floor((y + .5) / gh * masque.h) * masque.w + Math.floor((x + .5) / GW * masque.w)]) l.push(y * GW + x); return l; };

// Abaisse, sur place, les sièges et coussins qui cachent des cadeaux vus ; rend { id: part de la hauteur gardée }.
export function devantVus(objets, { inventaire, vue, W, H, mini = .65, pas = .05 }) {
  const gh = Math.round(GW * H / W), vus = new Map(inventaire.elements.map(e => [e.id, e])), faits = {};
  const cadeaux = objets.filter(o => o.pieces?.length && vus.get(o.id)?.type === 'cadeau' && inventaire.masques[o.id]).map(o => ({ d: loin(o), cases: reduire(inventaire.masques[o.id], gh) })).filter(c => c.cases.length);
  if (!cadeaux.length) return faits;
  const devant = objets.filter(o => o.pieces?.length && DEVANT.includes(o.type)).sort((a, b) => DEVANT.indexOf(a.type) - DEVANT.indexOf(b.type));
  for (const o of devant) {
    const d = loin(o), sien = new Set(inventaire.masques[o.id] ? reduire(inventaire.masques[o.id], gh) : []);
    const cibles = cadeaux.filter(c => c.d > d * 1.05).flatMap(c => c.cases.filter(i => !sien.has(i))); if (!cibles.length) continue;
    const bas = Math.min(...sommets(o).map(p => p[1])), cache = s => { const g = couvre(o, s, bas, { vue, W, H }, gh); return cibles.reduce((t, i) => t + g[i], 0); };
    const avant = cache(1); if (avant < 12) continue;
    const essais = []; for (let s = 1 - pas; s > mini - 1e-9; s -= pas) essais.push([s, cache(s)]);
    const fond = essais.at(-1)[1]; if (avant - fond < .25 * avant) continue; // l'abaisser n'y change rien : il passe devant par le côté
    const [s] = essais.find(([, n]) => n <= fond + .1 * avant);
    const haut = Math.max(...sommets(o).map(p => p[1])), y = v => bas + (v - bas) * s;
    o.pieces = o.pieces.map(q => ({ ...q, triangles: q.triangles.map(t => t.map(p => [p[0], y(p[1]), p[2]])) }));
    if (o.volume) o.volume = { ...o.volume, h: o.volume.h * s };
    // Ce qui est posé dessus descend avec son assise.
    for (const p of objets.filter(p => p !== o && p.pieces?.length && (p.support === o.id || vus.get(p.id)?.pose_sur === o.id || p.id.startsWith(`${o.id}-`)))) {
      const b = Math.min(...sommets(p).map(q => q[1])); if (b <= bas + .02 || b > haut + .02) continue; const dy = b - y(b);
      p.pieces = p.pieces.map(q => ({ ...q, triangles: q.triangles.map(t => t.map(c => [c[0], c[1] - dy, c[2]])) })); if (p.volume) p.volume = { ...p.volume, y: p.volume.y - dy };
    }
    faits[o.id] = s;
  }
  return faits;
}

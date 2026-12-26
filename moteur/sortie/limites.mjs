// Les limites de l'application (src/scene-data.js, src/garland-wire.js) : une scène écrite doit toujours pouvoir être importée,
// quelle que soit la photo. Dernière passe sur les éléments ; rien n'est changé quand la limite n'est pas dépassée. Module pur.

export const POINTS_MAX = 64, ECART_MAX = 80, TROUS_MAX = 16;
const ID = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const fini = v => typeof v === 'number' && Number.isFinite(v);
const triplet = v => Array.isArray(v) && v.length === 3 && v.every(fini);
// Les contours se referment ; les autres tracés (fil, rampe) gardent leurs deux bouts.
const FERMES = new Set(['roof', 'wall', 'slab']);

// Au plus `max` points : on retire à chaque fois celui qui s'écarte le moins de la droite de ses deux voisins.
export function reduireTrace(points, max = POINTS_MAX, ferme = false) {
  const l = points.slice();
  const ecart = i => {
    const p = l[i], a = l[(i - 1 + l.length) % l.length], b = l[(i + 1) % l.length], u = b.map((v, k) => v - a[k]), w = p.map((v, k) => v - a[k]), n = u.reduce((s, v) => s + v * v, 0);
    const t = n ? Math.max(0, Math.min(1, w.reduce((s, v, k) => s + v * u[k], 0) / n)) : 0;
    return Math.hypot(...w.map((v, k) => v - u[k] * t));
  };
  while (l.length > max) {
    let k = ferme ? 0 : 1, min = Infinity;
    for (let i = ferme ? 0 : 1; i < l.length - (ferme ? 0 : 1); i++) { const e = ecart(i); if (e < min) { min = e; k = i; } }
    l.splice(k, 1);
  }
  return l;
}

const borner = p => p.map(v => Math.max(-ECART_MAX, Math.min(ECART_MAX, v)));
function trace(points, max, ferme) {
  const l = Array.isArray(points) ? points.filter(triplet) : [];
  return reduireTrace(l, max, ferme).map(borner);
}

function identifiant(brut, pris) {
  let id = String(brut ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9-]+/g, '-').slice(0, 48).replace(/^-+|-+$/g, '') || 'element';
  for (let i = 2, racine = id; pris.has(id) || !ID.test(id); i++) id = `${racine.slice(0, 42).replace(/-+$/, '')}-${i}`;
  pris.add(id);
  return id;
}

// Rend les éléments importables ; ceux qu'on ne peut pas sauver (sans type, sans place, contour vide) sont retirés.
export function respecterLimites(elements) {
  const pris = new Set(), sortie = [];
  for (const e of elements) {
    if (!e?.type || (e.type === 'model' && !e.model)) continue;
    if (e.position !== undefined && !triplet(e.position)) continue;
    if (e.rotation !== undefined && !triplet(e.rotation)) delete e.rotation;
    if (e.scale !== undefined) { if (!triplet(e.scale)) delete e.scale; else if (e.scale.some(v => v === 0)) e.scale = e.scale.map(v => v || .005); }
    if (e.params) {
      const p = e.params;
      for (const [cle, v] of Object.entries(p)) if (v === undefined || (typeof v === 'number' && !Number.isFinite(v)) || (cle.toLowerCase().endsWith('color') && typeof v === 'string' && !/^#[0-9a-f]{6}$/i.test(v))) delete p[cle];
      if (p.points) { const ferme = FERMES.has(e.type); p.points = trace(p.points, POINTS_MAX, ferme); if (ferme && p.points.length < 3) continue; }
      if (p.shore) p.shore = trace(p.shore, POINTS_MAX, false);
      if (p.holes) p.holes = p.holes.map(t => trace(t, POINTS_MAX, true)).filter(t => t.length >= 3).slice(0, TROUS_MAX);
    }
    e.id = identifiant(e.id, pris);
    sortie.push(e);
  }
  return sortie;
}

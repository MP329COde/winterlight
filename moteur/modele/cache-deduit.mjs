// Un objet inventé (déduit, sans trace sur la photo) ne doit jamais cacher un objet réellement vu : on le retire.
// Seuls les accessoires déduits sont concernés, et seuls les petits objets vus comptent (pas les murs, le sol ou les sièges).
// Unités : hauteur de caméra ; la caméra est en [0, 1, 0]. Retire de la liste, sur place, et rend les noms retirés.
const INVENTES = new Set(['coussin', 'plaid']);
const PETITS = new Set(['cadeau', 'bougie', 'lanterne', 'livre', 'vase', 'panier', 'jouet', 'tasse', 'plante en pot', 'bûches', 'chaussette']);
export function cacheDeduit(objets, { elements, vue, W, H, part = .3 }) {
  const vus = new Map(elements.map(e => [e.id, e])), loin = o => { const s = o.pieces.flatMap(q => q.triangles.flat()); return s.length ? s.reduce((t, p) => t + Math.hypot(p[0], p[1] - 1, p[2]), 0) / s.length : null; };
  const boite = o => { const l = o.pieces.flatMap(q => q.triangles.flat()).map(p => vue.pixel([p[0], p[1] - 1, p[2]])).filter(Boolean); if (!l.length) return null; const x = l.map(p => p[0] / W * 1000), y = l.map(p => p[1] / H * 1000); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  const petits = objets.filter(o => o.pieces && PETITS.has(vus.get(o.id)?.type)).map(o => ({ d: loin(o), b: vus.get(o.id).boite })).filter(o => o.d !== null), retires = [];
  for (let i = objets.length - 1; i >= 0; i--) {
    const o = objets[i]; if (!o.deduit || vus.has(o.id) || !INVENTES.has(o.type) || !o.pieces) continue;
    const b = boite(o), d = loin(o); if (!b) continue;
    if (petits.some(p => p.d > d * 1.02 && Math.max(0, Math.min(b[2], p.b[2]) - Math.max(b[0], p.b[0])) * Math.max(0, Math.min(b[3], p.b[3]) - Math.max(b[1], p.b[1])) > part * (p.b[2] - p.b[0]) * (p.b[3] - p.b[1]))) { retires.push(o.id); objets.splice(i, 1); }
  }
  return retires;
}

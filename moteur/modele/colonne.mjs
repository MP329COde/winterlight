// Meubles et appareils empilés (tiroir, four, placard) : vus l'un au-dessus de l'autre sur la même largeur, ils partagent une seule façade.
// Celui qui touche le sol donne la distance et l'orientation ; les autres sont lus sur ce même plan. Module pur.
const EMPILES = new Set(['four', 'meuble de cuisine', 'lave-vaisselle']), APPAREILS = new Set(['four', 'lave-vaisselle']);
const alignes = (a, b) => { const c = Math.min(a[2], b[2]) - Math.max(a[0], b[0]); return c > .8 * Math.max(a[2] - a[0], b[2] - b[0]); };
const jointifs = (a, b) => Math.max(a[1], b[1]) - Math.min(a[3], b[3]) < .25 * Math.min(a[3] - a[1], b[3] - b[1]);

// Groupes d'au moins deux éléments empilés, dont un appareil.
export function colonnes(elements) {
  const L = elements.filter(e => EMPILES.has(e.type) && !e.vu_par_vitre && !e.hors_champ?.length).sort((a, b) => b.boite[3] - a.boite[3]), pris = new Set(), out = [];
  for (const e of L) { if (pris.has(e.id)) continue; const g = [e]; for (const o of L) if (!pris.has(o.id) && !g.includes(o) && alignes(g[0].boite, o.boite) && jointifs(g.at(-1).boite, o.boite)) g.push(o); if (g.length > 1 && g.some(o => APPAREILS.has(o.type))) { g.forEach(o => pris.add(o.id)); out.push(g); } }
  return out;
}

export function empiler(objets, { inventaire, vue, W, H }) {
  const vol = new Map(objets.filter(o => o.volume).map(o => [o.id, o.volume])), bouges = [];
  for (const g of colonnes(inventaire.elements)) {
    const pied = vol.get(g[0].id); if (!pied || pied.y > .15) continue;
    // La façade regarde la caméra.
    const a = pied.lacet * Math.PI / 180, face = [0, 90, 180, 270].map(d => ({ d, n: [Math.sin(a + d * Math.PI / 180), Math.cos(a + d * Math.PI / 180)] })).sort((p, q) => (p.n[0] * pied.x + p.n[1] * pied.z) - (q.n[0] * pied.x + q.n[1] * pied.z))[0], [nx, nz] = face.n, cote = face.d % 180 !== 0, fond = cote ? pied.l : pied.p, large = cote ? pied.p : pied.l, lacet = (pied.lacet + face.d) % 360, { x, z } = pied;
    const k = (pied.x + nx * fond / 2) * nx + (pied.z + nz * fond / 2) * nz, perce = (u, v) => { const r = vue.rayon(u / 1000 * W, v / 1000 * H), d = r[0] * nx + r[2] * nz, t = k / d; return t > 0 && Number.isFinite(t) ? 1 + r[1] * t : null; };
    let bas = pied.y, haut = null; const poses = [];
    for (const e of g) { const u = (e.boite[0] + e.boite[2]) / 2, y1 = perce(u, e.boite[1]); if (y1 === null || y1 - bas < .02) { poses.length = 0; break; } haut = y1; poses.push([e.id, bas, haut]); bas = haut; }
    for (const [id, y, y1] of poses) { const v = vol.get(id); if (v) bouges.push(id) && Object.assign(v, { x, z, y, h: y1 - y, l: large, p: fond, lacet }); }
  }
  return bouges;
}

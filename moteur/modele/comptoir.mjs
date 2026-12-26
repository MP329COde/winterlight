// Un plan de travail ne flotte pas : quand la photo le montre au ras du dessus d'un meuble de cuisine ou d'un îlot, il est posé dessus, à ses dimensions.
export function surMeuble(e, meuble, v, metre) {
  if (!meuble || !v) return null; const [a, , c, d] = e.boite, [x0, y0, x1] = meuble.boite, commun = Math.min(c, x1) - Math.max(a, x0);
  if (commun < .5 * Math.min(c - a, x1 - x0) || Math.abs(d - y0) > 15) return null;
  return { x: v.x, z: v.z, y: v.y + v.h, l: v.l + .04 * metre, h: .04 * metre, p: v.p + .04 * metre, lacet: v.lacet, recouvrement: 1, appui: true, loin: false };
}

// Un petit objet détaché de son support, dont le pied tombe sur un plan de travail à l'image, y est posé ; sa taille suit la distance.
// plans : [{ boite, v }] ; percer(u, y) : point du rayon à la hauteur y (u en millièmes, bas de l'objet), ou null.
export function surComptoir(e, v, plans, percer, metre) {
  if (Math.max(v.l, v.h) > .6 * metre) return null; const u = (e.boite[0] + e.boite[2]) / 2, bas = e.boite[3];
  const p = plans.find(({ boite: [a, b, c, d] }) => u > a && u < c && bas > b - 6 && bas < d + 3); if (!p) return null;
  const haut = p.v.y + p.v.h, q = percer([u, bas], haut), D = Math.hypot(v.x, v.z), r = Math.hypot(p.v.l, p.v.p) / 2;
  let [x, z] = q ? [q[0], q[2]] : [p.v.x, p.v.z];
  // Presque à hauteur d'œil, le rayon file au-delà du comptoir : la place le long du comptoir se lit alors sur l'image.
  if (!q || Math.hypot(x - p.v.x, z - p.v.z) > r * .7) { const a = (p.v.lacet ?? 0) * Math.PI / 180, s = Math.cos(a) < 0 ? -1 : 1, d = ((u - p.boite[0]) / (p.boite[2] - p.boite[0]) - .5) * p.v.l * .85; x = p.v.x + s * Math.cos(a) * d; z = p.v.z - s * Math.sin(a) * d; }
  const k = Math.hypot(x, z) / D; return { ...v, x, z, y: haut, l: v.l * k, h: v.h * k, p: v.p * k, loin: false };
}

// Ce qui est posé sur une table reste au-dessus de son plateau. Un objet lu un peu trop près ou trop loin y est ramené, à l'échelle de sa nouvelle distance.
export function dansPlateau(v, table) {
  const a = (table.lacet ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = v.x - table.x, dz = v.z - table.z, u = dx * c - dz * s, w = dx * s + dz * c, r = Math.min(v.l, v.p) / 2;
  const borne = (t, demi) => { const m = Math.max(0, demi - Math.min(r, demi * .8)); return Math.max(-m, Math.min(m, t)); }, U = borne(u, table.l / 2), V = borne(w, table.p / 2); if (Math.hypot(U - u, V - w) < 1e-6) return v;
  const x = table.x + U * c + V * s, z = table.z - U * s + V * c, k = Math.hypot(x, z) / Math.max(1e-6, Math.hypot(v.x, v.z)); return { ...v, x, z, l: v.l * k, h: v.h * k, p: v.p * k };
}

// Vu nettement d'en haut, un petit objet posé se place par son image : le rayon de son milieu perce la hauteur où il est. Un panier posé sur
// une table est un plateau tressé, bas et large. percer(u, v, y) en millièmes ; haut : hauteur du support ; œil à y = 1.
export function vuDenHaut(e, v, haut, percer, metre) {
  if (1 - haut < .35) return v; const [x0, y0, x1, y1] = e.boite, bas = e.type === 'panier', r = { ...v }; if (bas) r.h = Math.min(v.h, .24 * v.l);
  const q = percer((x0 + x1) / 2, bas ? (y0 + y1) / 2 : y1, haut + (bas ? r.h / 2 : 0)); if (!q) return v;
  const D = Math.hypot(v.x, v.z), k = Math.hypot(q[0], q[2]) / Math.max(1e-6, D); if (k < .6 || k > 1.6) return v;
  // Le bas d'un objet rond est son bord proche : son centre est un demi-diamètre plus loin.
  const f = bas ? 1 : 1 + Math.min(v.l, v.p) * k / 2 / Math.max(1e-6, Math.hypot(q[0], q[2])); return { ...r, x: q[0] * f, z: q[2] * f, y: haut, l: v.l * k, h: r.h * k, p: v.p * k };
}

// Un panier « sur » un canapé dont le pied, ramené au sol, tombe hors du siège est posé à côté de lui. percer(u, v, y) en millièmes ; rend le point au sol ou null.
export function aCoteDuSiege(e, siege, sol, percer, distance, metre) {
  const q = percer((e.boite[0] + e.boite[2]) / 2, e.boite[3], sol); if (!q || Math.abs(Math.log(Math.hypot(q[0], q[2]) / Math.max(1e-6, distance))) > .4) return null;
  const a = (siege.lacet ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = q[0] - siege.x, dz = q[2] - siege.z, u = Math.abs(dx * c - dz * s) - siege.l / 2, w = Math.abs(dx * s + dz * c) - siege.p / 2; return Math.max(u, w) > .05 * metre ? q : null;
}

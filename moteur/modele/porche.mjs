// Un porche suit le mur de la maison jusqu'à son dernier poteau, même là où la photo ne montre plus son plancher. Module pur ; contours [x, -z].

// Un poteau caché par la rambarde est posé derrière elle : il recule de sa demi-épaisseur et de 5 cm, le long de son rayon, donc il s'éloigne aussi dans l'autre sens.
const derriere = (t, l, valeur, metre) => t * (1 + (l ? l / 2 + .05 * metre : 0) / Math.abs(valeur));

// Ajoute au contour la bande qui porte les poteaux alignés sur un de ses côtés, au-delà de son fond.
// poteaux : [{ x, z, y, h, l }], à leur distance brute : seule la direction où on les voit est sûre (œil en 0, hauteur 1), et elle est croisée avec le bord du plancher ; murs : [{ axe: 0, valeur, long: [z0, z1] }] parallèles à ce côté. Rend le contour, inchangé si rien ne le demande.
export function prolongerPorche(contour, y, poteaux, murs, metre) {
  const xs = contour.map(p => p[0]), ds = contour.map(p => p[1]), fond = Math.max(...ds); let c = contour;
  for (const s of [-1, 1]) {
    const bord = s < 0 ? Math.min(...xs) : Math.max(...xs), l = poteaux.flatMap(p => { const k = bord / p.x, haut = 1 + (p.y + p.h - 1) * k; return k > .7 && k < 1.3 && haut > y + 1.2 * metre ? [{ d: -p.z * k, l: p.l * k }] : []; }).sort((a, b) => a.d - b.d);
    // De proche en proche : un poteau isolé, trop loin du précédent, n'est pas du même porche.
    let bout = null, avant = Math.max(...l.filter(p => p.d <= fond + .05 * metre).map(p => p.d), -Infinity); if (!Number.isFinite(avant)) continue;
    for (const p of l.filter(p => p.d > fond + .05 * metre)) { if (p.d - avant > 3.2 * metre) break; avant = p.d; bout = derriere(p.d, p.l, bord, metre) + p.l / 2; } if (bout === null) continue;
    // Le mur que longe la bande : il lui donne sa largeur, et prouve qu'il y a bien une maison à côté.
    const mur = murs.filter(m => m.axe === 0 && (m.valeur - bord) * -s > .6 * metre && (m.valeur - bord) * -s < 3.5 * metre && -Math.min(...m.long) > fond + .5 * (bout - fond)).sort((a, b) => Math.abs(a.valeur - bord) - Math.abs(b.valeur - bord))[0]; if (!mur) continue;
    const i = c.findIndex(p => Math.abs(p[0] - bord) < 1e-6 && p[1] > fond - .15 * metre), j = (i + 1) % c.length, k = (i + c.length - 1) % c.length; if (i < 0) continue; const coude = [mur.valeur, c[i][1]], haut = [[mur.valeur, bout], [bord, bout]];
    // Le coin du fond devient un L ; l'ordre suit le sens de parcours du contour.
    const suivantFond = Math.abs(c[j][1] - c[i][1]) < Math.abs(c[k][1] - c[i][1]); c = [...c.slice(0, i), ...(suivantFond ? [haut[1], haut[0], coude] : [coude, ...haut]), ...c.slice(i + 1)];
  }
  return c;
}

// Un escalier de côté s'ouvre là où s'arrête le garde-corps qui borde le même plancher, et va jusqu'à la tête de sa rampe la plus lointaine.
// lire(u, v) : position le long du bord, sous ce point de la photo. Rend [a, b], ou null si aucun garde-corps ne le touche.
export function ouverture(e, elements, lire, [a, b], metre) {
  const [x0, y0, x1, y1] = e.avec_rampes?.boite ?? e.boite, h = y1 - y0; let choix = null;
  for (const g of elements) { if (g.type !== 'garde-corps' || g.vu_par_vitre) continue; const [p, q, r, s] = g.boite, d = Math.min(Math.abs(p - x1), Math.abs(r - x0)); if (d > 12 || s > y1 - .2 * h || Math.abs(q - y0) > .3 * h || choix && choix.d <= d) continue; choix = { d, bout: lire(Math.abs(p - x1) < Math.abs(r - x0) ? p : r, (q + s) / 2) }; }
  if (!Number.isFinite(choix?.bout)) return null; const { bout } = choix, l = e.contour.filter(p => p[1] < y0 + .05 * h).map(p => p[0]).sort((p, q) => p - q), u = e.avec_rampes?.tete ?? l[l.length >> 1], tete = Number.isFinite(u) ? lire(u, y0 + .05 * h) : NaN, large = Math.abs(tete - bout);
  if (large > .7 * metre && large < 2.6 * metre) return [Math.min(tete, bout), Math.max(tete, bout)];
  // Tête illisible : l'escalier garde sa largeur et se pousse, du côté où il était déjà.
  return (a + b) / 2 < bout ? [bout - (b - a), bout] : [bout, bout + (b - a)];
}

// Un garde-corps continue derrière l'escalier quand les poteaux du fond s'arrêtent, sur la photo, à la hauteur de sa main courante : c'est lui qui cache leur pied.
// Les poteaux sont encore à leur distance brute : on les ramène, sur leur rayon, dans le plan du garde-corps.
// garde : { a, b, valeur } ; poteaux : [{ t, valeur, bas }] ; escaliers : [[t0, t1]] ; main(t) : hauteur de la main courante sur la photo, en millièmes.
// autres : [[t0, t1]], garde-corps déjà vus près du même plan. La suite ne barre aucun escalier et n'en double aucun. Rend [t0, t1] ou null.
export function suiteDuGardeCorps({ a, b, valeur }, poteaux, escaliers, main, metre, autres = []) {
  for (const s of [-1, 1]) {
    const bout = s < 0 ? a : b, l = poteaux.map(p => ({ ...p, t: p.t * valeur / p.valeur, k: valeur / p.valeur })).filter(p => p.k > .7 && p.k < 1.3 && (p.t - bout) * s > .1 * metre).sort((p, q) => (p.t - q.t) * s); let fin = null, avant = bout;
    for (const p of l) { if (Math.abs(p.t - avant) > 3.2 * metre || !(Math.abs(main(p.t) - p.bas) < 10)) break; avant = p.t; fin = derriere(p.t, (p.l ?? 0) * p.k, valeur, metre) + s * (p.l ?? 0) / 2 * p.k; } if (fin === null) continue; // jusqu'au bord extérieur du dernier poteau
    const pris = escaliers.filter(([p, q]) => Math.min(Math.abs(p - bout), Math.abs(q - bout)) < .3 * metre).map(l => s < 0 ? Math.min(...l) : Math.max(...l))[0] ?? bout; if ((fin - pris) * s < .4 * metre) continue; const r = s < 0 ? [fin, pris] : [pris, fin];
    if (![...escaliers, ...autres].some(l => Math.min(r[1], Math.max(...l)) - Math.max(r[0], Math.min(...l)) > .15 * metre)) return r;
  }
  return null;
}

// Un garde-corps en planches presque jointives ne laisse pas voir ce qu'il y a derrière lui : la couleur du fond, nette au-dessus de la main courante, n'apparaît pas dessous.
// dessus, dessous : couleurs [r, v, b] lues sur la photo, à la distance du garde-corps. Rend true, ou false si l'on voit au travers ou si le fond ne se distingue pas.
export function jointif(dessus, dessous) {
  if (dessus.length < 12 || dessous.length < 12) return false; const clarte = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2], tri = l => l.map(clarte).sort((a, b) => a - b), h = tri(dessus), b = tri(dessous), q = (l, k) => l[Math.floor((l.length - 1) * k)];
  // Le fond : la partie claire du dessus (les poteaux y sont minoritaires).
  const teinte = c => c[2] - c[0], fond = dessus.filter(c => clarte(c) >= q(h, .4)), t = fond.map(teinte).sort((x, y) => x - y), T = q(t, .5), B = dessous.map(teinte).sort((x, y) => x - y); if (T - q(B, .5) < 25 || q(fond.map(clarte).sort((x, y) => x - y), .5) < q(b, .5) * 1.1) return false; // un fond sombre ne prouve rien
  return dessous.filter(c => teinte(c) > T - 15).length < .08 * dessous.length;
}

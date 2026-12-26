// Petit porche accroché à un mur de côté : un auvent trop étroit pour que le relief en donne le plan, un poteau dessous, un plancher
// et parfois deux marches. Le mur est connu : le bord de l'auvent qui le touche donne la distance, le poteau donne la saillie et les hauteurs.
const percerMur = (vue, u, v, valeur) => { const r = vue.rayon(u, v), t = valeur / r[0]; return t > 0 ? [valeur, 1 + r[1] * t, r[2] * t] : null; };

// toit, poteau : éléments de l'inventaire ; murs : panneaux des façades. Rend { x: [mur, bout], z: [fond, avant], bas, haut, epaisseur, poteau: [x, z] } ou null.
export function auvent({ toit, poteau, murs, vue, W, H, metre, focale }) {
  const [x0, y0, x1, y1] = toit.boite, [a, b, c, d] = poteau.boite, U = v => v / 1000 * W, V = v => v / 1000 * H, m = 1 / metre;
  if (c < x0 - 8 || a > x1 + 8 || Math.abs(b - y1) > 30 || d - b < (y1 - y0) * 1.5) return null;
  const essais = murs.filter(p => p.axe === 0).map(p => {
    const s = -Math.sign(p.valeur), q = percerMur(vue, U(s > 0 ? x0 : x1), V((y0 + y1) / 2), p.valeur); if (!q) return null; const z = q[2], u = p.contour.map(c => c[0]);
    if (z < Math.min(...u) - 1.2 * metre || z > Math.max(...u) + .3 * metre) return null;
    const pied = vue.rayon(U((a + c) / 2), V(d)), tete = vue.rayon(U((a + c) / 2), V(b)), t = z / pied[2], x = pied[0] * t, saillie = s * (x - p.valeur), bas = 1 + pied[1] * t, haut = 1 + tete[1] * z / tete[2]; if (saillie * m < .4 || saillie * m > 3.5) return null;
    if ((haut - bas) * m < 1.7 || (haut - bas) * m > 3.6 || bas * m < -.4 || bas * m > 1.6) return null;
    const bout = x + s * .18 * metre, r = vue.rayon(U(s > 0 ? x1 : x0), V((y0 + y1) / 2)), fond = bout / r[0] > 0 ? r[2] * bout / r[0] : z, prof = Math.max(1.1 * metre, Math.min(3 * metre, z - fond)), ep = Math.max(.1 * metre, Math.min(.35 * metre, (y1 - y0) / 1000 * H * Math.hypot(x, z) / focale));
    // Là où l'auvent touche le mur, son bord haut et son bord bas se lisent dans le plan du mur : plus sûr que la tête du poteau, souvent cachée par une poutre.
    const L = x1 - x0, l = (toit.contour ?? []).filter(q => s > 0 ? q[0] < x0 + .12 * L : q[0] > x1 - .12 * L).map(q => percerMur(vue, U(q[0]), V(q[1]), p.valeur)?.[1]).filter(Number.isFinite), sous = Math.min(...l), sur = Math.max(...l), lu = l.length > 1 && (sur - sous) * m > .1 && (sur - sous) * m < .6 && Math.abs(sous - haut) * m < .5;
    if (lu) return { x: [p.valeur, bout], z: [z - prof, z + .12 * metre], bas: Math.max(.12 * metre, bas), haut: sous, epaisseur: sur - sous, poteau: [x, z], ecart: Math.abs(saillie * m - 1.4) };
    return { x: [p.valeur, bout], z: [z - prof, z + .12 * metre], bas: Math.max(.12 * metre, bas), haut, epaisseur: Number.isFinite(ep) ? ep : .2 * metre, poteau: [x, z], ecart: Math.abs(saillie * m - 1.4) };
  }).filter(Boolean);
  return essais.sort((p, q) => p.ecart - q.ecart)[0] ?? null;
}

// Auvent de porche : un pan bas, large et mince dont le bord bas touche la tête d'au moins deux poteaux alignés. Il va du mur, derrière eux,
// jusqu'à leur ligne : laissé sur son plan lu au relief, il rentre dans la maison et le mur le cache. poteaux : [{ boite, x, z }] ; murs : panneaux.
// Rend les quatre points du pan (bord avant puis bord au mur), ou null.
export function auventPorche({ toit, poteaux, murs, vue, W, H, metre }) {
  const [x0, y0, x1, y1] = toit.boite, U = v => v / 1000 * W, V = v => v / 1000 * H; if (x1 - x0 < 2.5 * (y1 - y0)) return null;
  const sous = poteaux.filter(p => (p.boite[0] + p.boite[2]) / 2 > x0 - 8 && (p.boite[0] + p.boite[2]) / 2 < x1 + 8 && p.boite[1] > y1 - 25 && p.boite[1] < y1 + 25 && p.boite[3] > y1 + 30); if (sous.length < 2) return null;
  const essai = [0, 2].flatMap(axe => {
    const c = sous.map(p => axe === 0 ? p.x : p.z).sort((a, b) => a - b), ligne = c[c.length >> 1], alignes = sous.filter(p => Math.abs((axe === 0 ? p.x : p.z) - ligne) < .45 * metre), le = alignes.map(p => axe === 0 ? p.z : p.x);
    if (alignes.length < 2 || Math.max(...le) - Math.min(...le) < 1.2 * metre) return [];
    // Le mur qui le porte est derrière la ligne des poteaux, vu de la caméra, à une profondeur de porche.
    const mur = murs.filter(m => m.axe === axe && Math.sign(m.valeur) === Math.sign(ligne) && Math.abs(m.valeur) - Math.abs(ligne) > .5 * metre && Math.abs(m.valeur) - Math.abs(ligne) < 4 * metre).sort((a, b) => Math.abs(a.valeur) - Math.abs(b.valeur))[0];
    return mur ? [{ axe, ligne, mur: mur.valeur, n: alignes.length }] : [];
  }).sort((a, b) => b.n - a.n)[0]; if (!essai) return null;
  const { axe, ligne, mur } = essai, k = 2 - axe, avant = ligne - Math.sign(mur - ligne) * .15 * metre, perce = (u, v, valeur) => { const r = vue.rayon(U(u), V(v)), t = valeur / r[axe]; return t > 0 ? [r[0] * t, 1 + r[1] * t, r[2] * t] : null; };
  const a = perce(x0, y1, avant), b = perce(x1, y1, avant), h = perce((x0 + x1) / 2, y1, avant), d = perce((x0 + x1) / 2, y0, mur); if (!a || !b || !h || !d) return null;
  const bas = h[1], haut = Math.max(bas + .15 * metre, Math.min(bas + .45 * Math.abs(mur - avant), d[1])), large = Math.abs(b[k] - a[k]); if (large < 1.2 * metre || large > 14 * metre || bas < 1.6 * metre || bas > 4.5 * metre) return null;
  const q = (v, y, long) => axe === 0 ? [v, y, long] : [long, y, v];
  return [q(avant, bas, a[k]), q(avant, bas, b[k]), q(mur, haut, b[k]), q(mur, haut, a[k])];
}

// Une porte est un rectangle debout : un contour de travers vient de ce qui la cache ou d'un mur vu presque par la tranche.
export function redresserPorte(f) {
  if (!f.pente) return f; const haut = (f.haut + (f.contour[2][1] + f.contour[3][1]) / 2) / 2, h = haut - f.bas, l = Math.min(f.b - f.a, h * .5), c = (f.a + f.b) / 2, a = c - l / 2, b = c + l / 2;
  return { ...f, a, b, haut, pente: 0, contour: [[a, f.bas], [b, f.bas], [b, haut], [a, haut]] };
}

// Marches posées contre le mur, devant le plancher du porche : leur bord contre le mur donne leur distance et leur hauteur, leur face avant donne leur longueur.
// a : porche rendu par auvent. Rend { points: [bas, haut], cotes, largeur, marches } (elles descendent en s'éloignant du mur), ou null si elles ne touchent pas le mur devant le plancher.
export function marchesAuMur(e, a, { vue, W, H, metre }) {
  if (!e.contour?.length || e.hors_champ?.length) return null; const mur = a.x[0], s = Math.sign(a.x[1] - mur), px = ([u, v]) => [u / 1000 * W, v / 1000 * H], [x0, , x1] = e.boite, L = x1 - x0;
  const bord = e.contour.filter(p => s > 0 ? p[0] < x0 + .06 * L : p[0] > x1 - .06 * L).sort((p, q) => p[1] - q[1]), h = bord.length > 1 && percerMur(vue, ...px(bord[0]), mur), b = h && percerMur(vue, ...px(bord.at(-1)), mur); if (!b) return null;
  const z = Math.max(h[2], b[2]), haut = h[1]; if (z < a.z[1] + .3 * metre || z > a.z[1] + 3 * metre || haut < .15 * metre || haut > a.bas + .1 * metre || haut - b[1] < .08 * metre) return null;
  const face = e.contour.map(p => { const r = vue.rayon(...px(p)), t = z / r[2]; return t > 0 ? [r[0] * t, 1 + r[1] * t] : null; }).filter(Boolean), long = Math.max(...face.map(p => s * (p[0] - mur))), bas = Math.max(0, Math.min(...face.map(p => p[1])));
  if (long < .3 * metre || long > 3 * metre || haut - bas < .12 * metre) return null; const fond = Math.max(a.z[1], z - 2.2 * metre), n = Math.max(1, Math.round((haut - bas) / metre / .17)), zm = (z + fond) / 2, B = [mur + s * long, bas, zm], T = [mur, haut, zm];
  return { points: [B, T], largeur: z - fond, marches: n, cotes: [fond, z].map(v => ({ axe: 2, bas: [B[0], bas, v], haut: [mur, haut, v] })) };
}

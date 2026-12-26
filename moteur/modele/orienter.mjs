// Le sens d'un meuble (dossier devant ou derrière) : on rend chaque sens possible et on garde celui dont la forme
// et le relief ressemblent le plus à la photo. Module pur.
import { decompresser } from '../inventaire/masques.mjs';
import { mediane } from './nuage.mjs';
import { poser } from './formes.mjs';
import { aplatir, identifier, rendre } from '../rendu/triangles.mjs';

export const ORIENTES = new Set(['canapé', 'fauteuil', 'fauteuil de jardin', 'chaise', 'réfrigérateur', 'four', 'meuble de cuisine', 'buffet', 'bibliothèque', 'îlot de cuisine']);

// 1 si l'avant de l'objet (son +z) est tourné vers le point, −1 s'il lui tourne le dos.
export function regarde(lacet, v, [x, z]) { const a = lacet * Math.PI / 180, d = Math.hypot(x - v.x, z - v.z) || 1; return (Math.sin(a) * (x - v.x) + Math.cos(a) * (z - v.z)) / d; }
// Ce que regarde un siège : la table, le feu ou le foyer le plus proche. La silhouette seule confond souvent l'avant et l'arrière.
const CENTRES = { chaise: ['table à manger', 'îlot de cuisine', 'bureau', 'table', 'brasero', 'feu de camp', 'table basse'], defaut: ['table basse', 'brasero', 'feu de camp', 'cheminée', 'poêle'] };
export function centre({ type, v, elements, position, portee }) {
  const l = CENTRES[type === 'chaise' ? 'chaise' : 'defaut'], c = elements.filter(e => l.includes(e.type) && !e.vu_par_vitre).map(e => { const p = position(e.id); return p && { p, d: Math.hypot(p[0] - v.x, p[1] - v.z), rang: l.indexOf(e.type) }; }).filter(q => q && q.d < portee && q.d > 1e-6);
  return c.sort((a, b) => a.d - b.d || a.rang - b.rang)[0]?.p ?? null;
}

// Un coussin vu au milieu d'un fauteuil est posé sur son assise : on la voit, le fauteuil ne tourne donc pas le dos à l'appareil.
export function assiseVue(e, elements) {
  const [x0, y0, x1, y1] = e.boite; return elements.some(c => { if (c.type !== 'coussin') return false; const x = (c.boite[0] + c.boite[2]) / 2, y = (c.boite[1] + c.boite[3]) / 2; return x > x0 && x < x1 && y > y0 + .2 * (y1 - y0) && y < y1; });
}
export function orienter({ fabrique, dims, v, metre, camera, W, H, masque, cache, nuage, id, vers = null, supportes = 0 }) {
  const w = 336, h = Math.round(336 * H / W), bits = decompresser(masque), cel = nuage.dans(id), reel = cel.map(i => nuage.distance(i)); let mieux = null;
  for (const [tour, inverse] of [[0, false], [180, false], [90, true], [-90, true]]) {
    // Un quart de tour échange largeur et profondeur : la boîte ne change pas, seul l'objet tourne dedans.
    const d = inverse ? { ...dims, l: dims.p, p: dims.l } : dims, lacet = v.lacet + tour, pieces = fabrique(d);
    const tris = pieces.flatMap(q => poser(q.triangles, { position: [v.x, v.y - 1, v.z], lacet, echelle: [metre, metre, metre] })).map(p => ({ p, couleur: [0, 0, 0], id: 0 })), r = rendre(tris, camera, w, h);
    let n = 0, u = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = Math.floor((y + .5) / h * H) * W + Math.floor((x + .5) / w * W), a = bits[i], b = r.ids[y * w + x] >= 0; if (!a && (!b || cache[i])) continue; u++; if (a && b) n++; }
    const e = []; cel.forEach((c, k) => { const x = Math.floor(((c % nuage.w) + .5) / nuage.w * w), y = Math.floor((Math.floor(c / nuage.w) + .5) / nuage.h * h), z = r.profondeur[y * w + x]; if (z < 1e3) e.push(Math.log(z / reel[k])); });
    const m = mediane(e), relief = e.length > 15 ? mediane(e.map(x => Math.abs(x - m))) : .05;
    // Un canapé est large, une chaise est haute et presque carrée : l'habitude départage deux sens équivalents.
    const usage = ['canapé', 'meuble de cuisine', 'buffet', 'bibliothèque', 'îlot de cuisine'].includes(id.type ?? dims.type) && d.l < d.p ? .25 : 0, face = vers ? regarde(lacet, v, vers) : 0, note = (u ? n / u : 0) - 3 * relief - usage + .22 * face;
    if (!mieux || note > mieux.note) mieux = { note, iou: u ? n / u : 0, relief, lacet, l: d.l, p: d.p, pieces };
  }
  return mieux;
}

// La boîte pleine trompe pour un siège : haut derrière, bas devant, il ne la remplit pas. Sa place, sa taille et son angle sont affinés avec sa vraie
// forme. masque : le sien ; poses : ceux des coussins et plaids posés dessus, qui le cachent ou
// dépassent de son dossier ; cache : ce qui passe devant. Ni les uns ni l'autre ne comptent ; attendu : { l, h, p } habituels.
// second : { fabrique, masque }, une deuxième partie notée à part (les dossiers d'un canapé) : la limite entre les deux donne l'angle, même quand l'image coupe le meuble.
// Tout est en mètres ; oeil : hauteur de la caméra.
// Allongé d'un seul côté : l'autre bout (ou l'autre face) ne bouge pas.
const bouts = (b, d, g) => { const a = b.lacet * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), u = b.l * d / 2 * g, w = b.p * d / 2 * g; return [{ l: b.l * (1 + d), x: b.x + u * c, z: b.z - u * s }, { p: b.p * (1 + d), x: b.x + w * s, z: b.z + w * c }]; };
export function affiner({ fabrique, dims, v, camera, W, H, masque, poses = [], cache = null, attendu, oeil = 1, cote = 240, tours = [0, 25, -25], second = null }) {
  const w = cote, h = Math.round(w * H / W), vu = new Uint8Array(w * h), neutre = new Uint8Array(w * h), bits = decompresser(masque), bits2 = second && decompresser(second.masque), sur = poses.map(decompresser);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = Math.floor((y + .5) / h * H) * W + Math.floor((x + .5) / w * W), k = y * w + x; if (bits2?.[i]) vu[k] = 2; else if (bits[i]) vu[k] = 1; else if (cache?.[i] || sur.some(b => b[i])) neutre[k] = 1; }
  const base = fabrique(dims).flatMap(q => q.triangles), n1 = base.length; if (second) base.push(...second.fabrique(dims).flatMap(q => q.triangles)); const D0 = Math.hypot(v.x, v.z), plat = aplatir(base), lots = [{ c: new Float64Array(n1 * 9), id: 0 }, { c: new Float64Array(plat.length - n1 * 9), id: 1 }];
  // La forme est étirée, tournée et posée sur place : cet essai est refait des milliers de fois.
  const forme = b => { const a = b.lacet * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), kx = b.l / dims.l, ky = b.h / dims.h, kz = b.p / dims.p; let i = 0; for (const { c: r } of lots) for (let j = 0; j < r.length; i += 3) { const u = plat[i] * kx, q = plat[i + 2] * kz; r[j++] = b.x + u * c + q * s; r[j++] = b.y - oeil + plat[i + 1] * ky; r[j++] = b.z - u * s + q * c; } return lots; };
  const noter = b => { const ids = identifier(forme(b), camera, w, h), N = [0, 0, 0], U = [0, 0, 0]; for (let k = 0; k < ids.length; k++) { const a = vu[k], r = ids[k] + 1; if (a) U[a]++; if (r && r === a) N[r]++; else if (r && !neutre[k]) U[r]++; } const part = k => U[k] ? N[k] / U[k] : 0; let note = second ? .6 * part(1) + .4 * part(2) : part(1); for (const k of ['l', 'h', 'p']) note -= .15 * Math.log(b[k] / attendu[k]) ** 2; return note - .5 * Math.log(Math.hypot(b.x, b.z) / D0) ** 2; };
  const depart = { x: v.x, y: v.y, z: v.z, l: v.l, h: v.h, p: v.p, lacet: v.lacet }, n0 = noter(depart); let mieux = { b: depart, n: n0 };
  for (const tour of tours) {
    let b = { ...depart, lacet: depart.lacet + tour }, n = noter(b);
    for (let pas = .16; pas > .015; pas /= 2) for (let essai = 0, bouge = true; bouge && essai < 4; essai++) { bouge = false; const D = Math.hypot(b.x, b.z), r = [b.x / D, b.z / D];
      const pistes = [1, -1].flatMap(s => { const f = 1 + s * pas * .6, c = s * pas * D * .4; return [{ x: b.x * f, z: b.z * f }, { x: b.x - r[1] * c, z: b.z + r[0] * c }, { lacet: b.lacet + s * pas * 90 }, { l: b.l * (1 + s * pas) }, { p: b.p * (1 + s * pas) }, { h: b.h * (1 + s * pas) }, { x: b.x * f, z: b.z * f, l: b.l * f, p: b.p * f, h: b.h * f }, ...(second ? [1, -1].flatMap(g => bouts(b, s * pas, g)) : [])]; });
      for (const q of pistes) { const c = { ...b, ...q }, m = noter(c); if (m > n + 1e-4) { b = c; n = m; bouge = true; } } }
    if (n > mieux.n + .005) mieux = { b, n };
  }
  return { ...mieux.b, gain: mieux.n - n0, note: mieux.n };
}

// Écart entre la profondeur d'une forme posée et celle lue sur la photo : { relief, decalage } en logarithme. Un siège trop près de l'œil peut remplir
// la bonne silhouette ; sa profondeur, elle, ne trompe pas. b : { x, y, z, l, h, p, lacet } en mètres.
export function profondeurDe({ fabrique, dims, b, camera, W, H, nuage, id, oeil }) {
  const w = 336, h = Math.round(336 * H / W), cel = nuage.dans(id), k = 1 / oeil, tris = fabrique({ ...dims, l: b.l, h: b.h, p: b.p }).flatMap(q => poser(q.triangles, { position: [b.x * k, b.y * k - 1, b.z * k], lacet: b.lacet, echelle: [k, k, k] })).map(p => ({ p, couleur: [0, 0, 0], id: 0 })), r = rendre(tris, camera, w, h), e = [];
  for (const c of cel) { const x = Math.floor(((c % nuage.w) + .5) / nuage.w * w), y = Math.floor((Math.floor(c / nuage.w) + .5) / nuage.h * h), z = r.profondeur[y * w + x]; if (z < 1e3) e.push(Math.log(z / nuage.distance(c))); }
  if (e.length < 40) return { relief: .3, decalage: .3 }; const m = mediane(e); return { relief: mediane(e.map(x => Math.abs(x - m))), decalage: Math.abs(m) };
}
// Un canapé qui s'étend de plus de 1,5 m dans les deux sens de la pièce n'est pas droit. points : [x, y, z] du nuage ; metre : unités par mètre.
export function deuxAiles(points, metre) { if (points.length < 200) return false; return [0, 2].every(k => { const l = points.map(p => p[k]).sort((a, b) => a - b); return l[Math.floor(l.length * .95)] - l[Math.floor(l.length * .05)] > 1.5 * metre; }); }
// Meilleur canapé d'angle pour ce masque, ou null. Son milieu est au-dessus du sol, là où le regard traverse le milieu du masque : il n'est pas au plus près de l'œil comme celui d'un canapé droit.
export function angleDe({ fabriques, dims, V, masque, poses, cache, camera, W, H, vue, oeil, juger = b => b.note, rapide = false }) {
  const { w, plages } = masque; let n = 0, sx = 0, sy = 0; for (let k = 0; k < plages.length; k += 2) { const y = Math.floor(plages[k] / w), x = plages[k] % w; n += plages[k + 1]; sy += y * plages[k + 1]; sx += (x + plages[k + 1] / 2) * plages[k + 1]; } if (!n) return null;
  const r = vue.rayon(sx / n, sy / n), h = .85, attendu = { l: 2.8, h, p: 2.4 }; if (r[1] > -.02) return null; const t = (oeil - h * .55) / -r[1], centre = { x: r[0] * t, z: r[2] * t }; let mieux = null;
  const essai = (modele, lacet, v, cote, tours) => { const b = affiner({ fabrique: fabriques[modele], dims: { ...dims, ...attendu }, v: { ...attendu, ...v, y: V.y, lacet }, camera, W, H, masque, poses, cache, attendu, oeil, cote, tours }); return { ...b, modele }; };
  const l = ['canapé d’angle à droite', 'canapé d’angle à gauche'].flatMap(m => [0, 90, 180, 270].map(a => essai(m, a, centre, 120, [0]))).map(b => ({ ...b, juge: juger(b) })).sort((a, b) => b.juge - a.juge).slice(0, rapide ? 1 : 3);
  for (const c of l) { const b = essai(c.modele, c.lacet, { x: c.x, z: c.z, l: c.l, h: c.h, p: c.p }, 240, [0, 12, -12]); b.juge = juger(b); if (!mieux || b.juge > mieux.juge) mieux = b; } return mieux;
}

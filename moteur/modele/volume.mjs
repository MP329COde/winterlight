// Le volume (une boîte orientée) dont la silhouette recouvre le mieux un élément détouré. Module pur.
//
// La taille et la distance se confondent sur une photo. Ce qui les sépare ici : la base posée sur un support de
// hauteur connue, puis la distance du nuage de points, puis des proportions habituelles, dans cet ordre de poids.
import { cadre, decompresser } from '../inventaire/masques.mjs';

// Grille de travail autour d'un masque : sommes par ligne, pour mesurer une silhouette convexe en quelques µs.
// cache : Uint8Array facultatif, 1 là où un autre élément passe devant (ni bon ni mauvais point).
export function grille(masque, cache = null, cote = 110) {
  const { w: W, h: H } = masque, bits = decompresser(masque), [x0, y0, x1, y1] = cadre(masque), m = Math.max(6, (x1 - x0) * .35, (y1 - y0) * .35);
  const X0 = Math.max(0, Math.floor(x0 - m)), Y0 = Math.max(0, Math.floor(y0 - m)), X1 = Math.min(W, Math.ceil(x1 + m)), Y1 = Math.min(H, Math.ceil(y1 + m)), pas = Math.max(.5, Math.max(X1 - X0, Y1 - Y0) / cote);
  const w = Math.max(1, Math.floor((X1 - X0) / pas)), h = Math.max(1, Math.floor((Y1 - Y0) / pas)), M = new Int32Array((w + 1) * h), V = new Int32Array((w + 1) * h); let total = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const p = Math.min(H - 1, Math.floor(Y0 + (j + .5) * pas)) * W + Math.min(W - 1, Math.floor(X0 + (i + .5) * pas)), a = bits[p] ? 1 : 0, v = a || !cache?.[p] ? 1 : 0, k = j * (w + 1) + i;
    M[k + 1] = M[k] + a; V[k + 1] = V[k] + v; total += a;
  }
  return { X0, Y0, pas, w, h, M, V, total };
}

export function enveloppe(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), demi = l => { const r = []; for (const q of l) { while (r.length > 1 && c(r.at(-2), r.at(-1), q) <= 0) r.pop(); r.push(q); } r.pop(); return r; };
  return [...demi(p), ...demi(p.reverse())];
}

// Part commune entre une silhouette convexe (en pixels) et le masque.
export function recouvrement(g, contour) {
  let commun = 0, aire = 0; const n = contour.length;
  const p = contour.map(([x, y]) => [(x - g.X0) / g.pas, (y - g.Y0) / g.pas]); let bas = Infinity, haut = -Infinity; for (const q of p) { if (q[1] < bas) bas = q[1]; if (q[1] > haut) haut = q[1]; }
  for (let j = Math.max(0, Math.floor(bas)); j < Math.min(g.h, Math.ceil(haut)); j++) {
    const y = j + .5; let a = Infinity, b = -Infinity;
    for (let i = 0; i < n; i++) { const [px, py] = p[i], [qx, qy] = p[(i + 1) % n]; if (py <= y !== qy <= y) { const x = px + (y - py) / (qy - py) * (qx - px); if (x < a) a = x; if (x > b) b = x; } }
    if (b < a) continue; const i0 = Math.max(0, Math.min(g.w, Math.round(a))), i1 = Math.max(i0, Math.min(g.w, Math.round(b))), k = j * (g.w + 1);
    commun += g.M[k + i1] - g.M[k + i0]; aire += g.V[k + i1] - g.V[k + i0];
  }
  return commun / (g.total + aire - commun || 1);
}

// rond : la base est un cercle ; effile : largeur du haut par rapport au bas (sapin, poêle).
export function coins({ x, y, z, l, h, p, lacet, rond = false, effile = 1 }) {
  if (rond) { const r = []; for (let i = 0; i < 12; i++) { const a = Math.PI * i / 6, c = Math.cos(a) * l / 2, s = Math.sin(a) * l / 2; r.push([x + c, y, z + s], [x + c * effile, y + h, z + s * effile]); } return r; }
  const c = Math.cos(lacet * Math.PI / 180), s = Math.sin(lacet * Math.PI / 180), r = [];
  for (const a of [-.5, .5]) for (const b of [0, 1]) for (const d of [-.5, .5]) r.push([x + c * a * l + s * d * p, y + b * h, z - s * a * l + c * d * p]);
  return r;
}
// Boîte (sol à 0, caméra à y = 1) → silhouette en pixels, ou null si un coin passe derrière la caméra.
export function silhouette(vue, b) { const l = []; for (const [X, Y, Z] of coins(b)) { const q = vue.pixel([X, Y - 1, Z]); if (!q) return null; l.push(q); } return enveloppe(l); }

// depart : { x, y, z, l, h, p, lacet } ; attendu : { l, h, p } habituels, dans la même unité ; fixes : clés à ne pas changer ;
// distance : distance horizontale du nuage ; lacets : angles à essayer.
export function ajusterVolume({ vue, g, depart, attendu = {}, fixes = [], distance = null, poidsDistance = .35, poidsTaille = .05, lacets = [0], vise = null, poidsVise = .3, W = 1, H = 1 }) {
  const cles = ['x', 'z', 'l', 'h', 'p', 'y', 'lacet'].filter(k => !fixes.includes(k) && !(depart.rond && (k === 'p' || k === 'lacet')));
  const noter = b => {
    if (b.l < 1e-3 || b.h < 1e-3 || b.p < 1e-3) return -9;
    const s = silhouette(vue, b); if (!s) return -9; let n = recouvrement(g, s);
    // Un élément coupé par le bord de l'image : ses côtés visibles (boîte du détecteur, en millièmes) fixent sa place et sa taille, pas son côté coupé.
    if (vise) { const X = s.map(p => p[0] / W * 1000), Y = s.map(p => p[1] / H * 1000), cote = vise.coupe ?? []; let err = 0; if (!cote.includes('droite')) err += Math.abs(Math.max(...X) - vise.x1); if (!cote.includes('gauche')) err += Math.abs(Math.min(...X) - vise.x0); if (!cote.includes('haut')) err += Math.abs(Math.min(...Y) - vise.y0); if (!cote.includes('bas')) err += Math.abs(Math.max(...Y) - vise.y1); n -= poidsVise * Math.min(3, err / 100); }
    if (distance) n -= poidsDistance * Math.min(1, Math.log(Math.hypot(b.x, b.z) / distance) ** 2 * 6);
    for (const k of ['l', 'h', 'p']) if (attendu[k]) n -= poidsTaille * Math.min(4, Math.log(b[k] / attendu[k]) ** 2);
    return n;
  };
  let mieux = null;
  for (const lacet of lacets) {
    let b = { ...depart, lacet }, n = noter(b), pas = .3;
    while (pas > .004) {
      let bouge = false; const D = Math.hypot(b.x, b.z);
      for (const k of cles) for (const s of [1, -1]) {
        const c = { ...b }; if (k === 'x' || k === 'z') c[k] += s * pas * D * .3; else if (k === 'y') c.y += s * pas * D * .2; else if (k === 'lacet') c.lacet += s * pas * 60; else c[k] *= 1 + s * pas;
        const m = noter(c); if (m > n + 1e-6) { b = c; n = m; bouge = true; }
      }
      // Avancer ou reculer en gardant la même taille apparente : la direction où une descente simple reste coincée.
      for (const s of [1, -1]) { const f = 1 + s * pas * .5, c = { ...b, x: b.x * f, z: b.z * f, l: b.l * f, h: b.h * f, p: b.p * f }; if (cles.includes('y')) c.y = 1 + (b.y - 1) * f; if (fixes.some(k => 'xzlhp'.includes(k))) break; const m = noter(c); if (m > n + 1e-6) { b = c; n = m; bouge = true; } }
      if (!bouge) pas /= 2;
    }
    if (!mieux || n > mieux.note) mieux = { boite: b, note: n };
  }
  const s = silhouette(vue, mieux.boite); mieux.boite.lacet = ((mieux.boite.lacet + 90) % 180 + 180) % 180 - 90;
  if (depart.rond) mieux.boite.p = mieux.boite.l;
  return { ...mieux.boite, recouvrement: s ? recouvrement(g, s) : 0, note: mieux.note };
}

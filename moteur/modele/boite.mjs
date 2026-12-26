// Première enveloppe d'un bâtiment : une boîte parallèle aux murs trouvés, ajustée pour recouvrir son masque.
// La distance est fixée par convention (une photo ne donne pas l'échelle) : seules les proportions comptent.
// Module pur, déterministe.
import { projeter } from '../mesures/camera.mjs';
import { cadre, decompresser } from '../inventaire/masques.mjs';

export const DISTANCE = 15;
const RAD = Math.PI / 180;

// v : { azimut, l, p, bas, haut } ; l et p : longueurs des deux façades visibles depuis l'angle le plus proche.
export function sommets(v, camera) {
  const t = (camera.cap + v.azimut) * RAD, x = DISTANCE * Math.sin(t), z = -DISTANCE * Math.cos(t), sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1;
  return [v.bas, v.haut].flatMap(y => [[x, y, z], [x + sx * v.l, y, z], [x + sx * v.l, y, z + sz * v.p], [x, y, z + sz * v.p]]);
}

function enveloppe(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), croix = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const moitie = l => { const h = []; for (const q of l) { while (h.length > 1 && croix(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...moitie(p), ...moitie(p.reverse())];
}

export function ajusterBoite(masque, camera) {
  const W = 224, k = W / masque.w, H = Math.round(masque.h * k), bits = decompresser(masque), but = new Uint8Array(W * H), cumul = new Uint32Array((W + 1) * H);
  let plein = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    but[y * W + x] = bits[Math.min(masque.h - 1, Math.floor((y + .5) / k)) * masque.w + Math.min(masque.w - 1, Math.floor((x + .5) / k))];
    plein += but[y * W + x]; cumul[y * (W + 1) + x + 1] = cumul[y * (W + 1) + x] + but[y * W + x];
  }
  if (!plein) return null;
  const note = v => {
    const pts = sommets(v, camera).map(p => projeter(camera, p, W, H));
    if (pts.some(p => !p)) return 0;
    const poly = enveloppe(pts); let commun = 0, dessin = 0;
    const y0 = Math.max(0, Math.floor(Math.min(...poly.map(p => p[1])))), y1 = Math.min(H, Math.ceil(Math.max(...poly.map(p => p[1]))));
    for (let y = y0; y < y1; y++) {
      let a = Infinity, b = -Infinity; const c = y + .5;
      for (let i = 0; i < poly.length; i++) { const [xa, ya] = poly[i], [xb, yb] = poly[(i + 1) % poly.length]; if ((ya - c) * (yb - c) > 0 || ya === yb) continue; const x = xa + (xb - xa) * (c - ya) / (yb - ya); if (x < a) a = x; if (x > b) b = x; }
      const i0 = Math.min(W, Math.max(0, Math.round(a))), i1 = Math.min(W, Math.max(0, Math.round(b)));
      if (i1 > i0) { dessin += i1 - i0; commun += cumul[y * (W + 1) + i1] - cumul[y * (W + 1) + i0]; }
    }
    return commun / (plein + dessin - commun || 1);
  };
  const [cx0, , cx1] = cadre(masque), f = masque.h / 2 / Math.tan(camera.champ * RAD / 2), angle = x => Math.atan((x - masque.w / 2) / f) / RAD;
  const BORNES = { azimut: [-80, 80], l: [.5, 60], p: [.5, 60], bas: [-20, 10], haut: [-10, 40] };
  let meilleur = null;
  for (const t of [.1, .25, .4, .5, .6, .75, .9]) for (const l of [4, 10]) for (const p of [4, 10]) {
    let v = { azimut: angle(cx0 + (cx1 - cx0) * t), l, p, bas: -1.6, haut: 4 }, n = note(v); const pas = { azimut: 4, l: 3, p: 3, bas: 1, haut: 2 };
    for (let tour = 0; tour < 120 && pas.l > .03; tour++) {
      let bouge = false;
      for (const c in pas) for (const s of [1, -1]) {
        const w = { ...v, [c]: Math.min(BORNES[c][1], Math.max(BORNES[c][0], v[c] + s * pas[c])) }, m = w.haut > w.bas + .3 ? note(w) : 0;
        if (m > n + 1e-6) { v = w; n = m; bouge = true; break; }
      }
      if (!bouge) for (const c in pas) pas[c] /= 2;
    }
    if (!meilleur || n > meilleur.recouvrement + 1e-6) meilleur = { ...v, recouvrement: n };
  }
  return { ...meilleur, distance: DISTANCE, sommets: sommets(meilleur, camera) };
}

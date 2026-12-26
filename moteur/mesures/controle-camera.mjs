// Vues de contrôle de la caméra : un sol quadrillé et une boîte dans l'axe des murs. Module pur.
import { axes, focale } from './camera.mjs';
import { copier, creerImage, trait } from '../io/dessin.mjs';

export const COULEURS = { x: [255, 96, 84], y: [96, 226, 128], z: [92, 172, 255], pente: [240, 130, 255], reste: [150, 150, 150], sol: [150, 160, 176], horizon: [255, 214, 90] };
const PRES = .2;

function ligne3d(image, camera, p, q, couleur, options) {
  const { width, height } = image, A = axes(camera), f = focale(camera.champ, height);
  const voir = v => [0, 1, 2].map(i => A[0][i] * v[0] + A[1][i] * v[1] + A[2][i] * v[2]);
  let a = voir(p), b = voir(q);
  if (a[2] > -PRES && b[2] > -PRES) return;
  const couper = (dedans, dehors) => { const t = (-PRES - dedans[2]) / (dehors[2] - dedans[2]); return dedans.map((v, i) => v + (dehors[i] - v) * t); };
  if (a[2] > -PRES) a = couper(b, a); else if (b[2] > -PRES) b = couper(a, b);
  const pixel = v => [width / 2 + f * v[0] / -v[2], height / 2 - f * v[1] / -v[2]];
  trait(image, pixel(a), pixel(b), couleur, options);
}

// Sommets : quatre au sol puis quatre en haut, à partir de l'angle le plus proche.
export function dessinerBoite(image, camera, S, opacite = 1) {
  const gras = { epaisseur: 3, opacite };
  for (const k of [0, 4]) { ligne3d(image, camera, S[k], S[k + 1], COULEURS.x, gras); ligne3d(image, camera, S[k + 3], S[k + 2], COULEURS.x, gras); ligne3d(image, camera, S[k + 1], S[k + 2], COULEURS.z, gras); ligne3d(image, camera, S[k], S[k + 3], COULEURS.z, gras); }
  for (let k = 0; k < 4; k++) ligne3d(image, camera, S[k], S[k + 4], COULEURS.y, gras);
}

// œil : hauteur supposée de la caméra au-dessus du sol (une photo seule ne donne pas l'échelle).
export function dessinerRepere(image, camera, { oeil = 1.6, opacite = 1, boite = null } = {}) {
  const PORTEE = 60;
  for (let k = -PORTEE; k <= PORTEE; k += 2) {
    ligne3d(image, camera, [k, -oeil, -PORTEE], [k, -oeil, PORTEE], COULEURS.sol, { epaisseur: 1, opacite: opacite * .5 });
    ligne3d(image, camera, [-PORTEE, -oeil, k], [PORTEE, -oeil, k], COULEURS.sol, { epaisseur: 1, opacite: opacite * .5 });
  }
  const loin = 1e5, bord = t => [loin * Math.sin(t), 0, -loin * Math.cos(t)], face = camera.cap * Math.PI / 180;
  ligne3d(image, camera, bord(face - 1.2), bord(face + 1.2), COULEURS.horizon, { epaisseur: 1.5, opacite });
  if (boite) { dessinerBoite(image, camera, boite.sommets, opacite); return image; }
  // Boîte de 4 × 3 × 4 m, 12 m devant l'objectif, parallèle aux murs trouvés.
  const c = Math.cos(camera.cap * Math.PI / 180), s = Math.sin(camera.cap * Math.PI / 180), cx = 12 * s, cz = -12 * c;
  const coin = (i, j, k) => [cx + 2 * i, -oeil + 3 * j, cz + 2 * k], gras = { epaisseur: 3, opacite };
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    ligne3d(image, camera, coin(-1, (a + 1) / 2, b), coin(1, (a + 1) / 2, b), COULEURS.x, gras);
    ligne3d(image, camera, coin(a, 0, b), coin(a, 1, b), COULEURS.y, gras);
    ligne3d(image, camera, coin(a, (b + 1) / 2, -1), coin(a, (b + 1) / 2, 1), COULEURS.z, gras);
  }
  return image;
}

export const vueRepere = (camera, width, height, boite = null) => dessinerRepere(creerImage(width, height, [34, 40, 54], [58, 64, 78]), camera, { boite });

export function vueAretes(photo, segments, familles) {
  const image = copier(photo, { clarte: .45 }), noms = ['x', 'y', 'z', 'pente'], de = new Array(segments.length).fill(null);
  familles.forEach((liste, a) => liste.forEach(i => { de[i] = noms[a]; }));
  segments.forEach(({ a, b }, i) => trait(image, a, b, COULEURS[de[i] ?? 'reste'], { epaisseur: de[i] ? 2.2 : 1 }));
  return image;
}

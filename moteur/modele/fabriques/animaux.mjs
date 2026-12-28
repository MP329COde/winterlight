// Animaux : { l, h, p, couleur } en mètres → pelage, oreilles et truffe. Couché quand la boîte est longue et basse, debout sinon.
// La tête est vers +x (la droite de la photo) : le contour seul ne dit pas de quel côté elle est.
import { boiteDe, cylindre, poser, sphere } from '../formes.mjs';
const animal = chat => ({ l, h, p = l * .35, couleur: c }) => {
  const boule = (x, y, z, rx, ry, rz, n = 12) => poser(sphere(rx * l, ry * h, rz * p, n), { position: [x * l, (y - ry) * h, z * p] });
  const couche = h < .65 * l, tete = couche ? [.29, .5, .14] : [.33, .76, 0];
  const corps = couche
    ? [...boule(-.07, .38, 0, .35, .38, .46), ...boule(-.27, .36, .06, .18, .36, .44), ...[-1, 1].flatMap(z => boule(.34, .08, .1 + z * .18, .13, .08, .11, 8)),
      ...Array.from({ length: 7 }, (_, i) => boule(-.43 + .07 * i, .16 - .012 * i, .12 + .055 * i, .055, .08, .09, 8)).flat()]
    : [...boule(-.04, .55, 0, .31, .17, .4), ...[-.27, .18].flatMap(x => [-1, 1].flatMap(z => poser(cylindre(Math.min(.045 * l, .2 * p), .5 * h, 8), { position: [x * l, 0, z * .24 * p] }))),
      ...boule(.22, .66, 0, .12, .15, .27), ...Array.from({ length: 5 }, (_, i) => boule(-.34 - .033 * i, .62 + .05 * i, 0, .035, .05, .09, 8)).flat()];
  const [x, y, z] = tete, crane = [...boule(x, y, z, .14, .23, .32), ...boule(x + .11, y - .08, z + .04, .085, .11, .18)];
  const oreilles = [-1, 1].flatMap(s => chat ? poser(cylindre(.045 * l, .2 * h, 6, .004), { position: [(x - .02) * l, (y + .15) * h, (z + s * .19) * p] }) : boule(x - .04, y + .06, z + s * .31, .045, .19, .09, 8));
  const pieces = [[[...corps, ...crane], c], [oreilles, c.map(v => v * .72)], [boule(x + .19, y - .06, z + .07, .022, .035, .05, 6), c.map(v => v * .25)]];
  // La boîte mesurée est respectée exactement.
  const { min, max } = boiteDe(pieces.flatMap(q => q[0])), d = max.map((v, k) => v - min[k] || 1), caler = ([a, b, e]) => [((a - min[0]) / d[0] - .5) * l, (b - min[1]) / d[1] * h, ((e - min[2]) / d[2] - .5) * p];
  return pieces.map(([t, couleur]) => ({ triangles: t.map(q => q.map(caler)), couleur, rugosite: 1 }));
};
export const ANIMAUX = { chien: animal(false), chat: animal(true) };

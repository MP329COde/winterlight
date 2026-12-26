// Objets de cuisine : boîtes et formes simples, posées en y = 0, façade vers +z.
import { pave, poser } from '../formes.mjs';

const piece = (triangles, couleur, rugosite = .6, metal = false) => ({ triangles, couleur, rugosite, metal });
const bo = (w, hh, d, x, y, z, couleur, rug = .6, metal = false) => piece(poser(pave(w, hh, d), { position: [x, y, z] }), couleur, rug, metal);
const clair = (c, k = 1.15) => c.map(v => Math.min(255, v * k));
const SOMBRE = [31, 31, 31], METAL = [184, 186, 191];

// Portes en léger relief sur la face zf (une par 0.45 m environ), avec poignées.
function portes(l, y0, h, zf, couleur, metal = false, n = Math.max(1, Math.round(l / .45))) {
  const dw = l / n, out = [];
  for (let i = 0; i < n; i++) {
    const x = -l / 2 + dw * (i + .5);
    out.push(bo(dw - .03, h - .04, .02, x, y0 + .02, zf + .01, couleur, .5, metal));
    out.push(bo(.02, .14, .025, x + dw * .35, y0 + h * .6, zf + .035, METAL, .3, true));
  }
  return out;
}

const caisson = (l, h, p, couleur, battants) => [
  bo(l, .08, p * .9, 0, 0, 0, SOMBRE, .9),
  bo(l, h - .08, p, 0, .08, 0, couleur),
  ...portes(l, .08, h - .08, p / 2, clair(couleur), false, battants),
];

export const CUISINE = {
  'îlot de cuisine': ({ l, h, p, couleur }) => [
    bo(l * .9, .1, p * .78, 0, 0, 0, SOMBRE, .9),
    bo(l * .94, h - .14, p * .8, 0, .1, 0, couleur),
    ...portes(l * .94, .1, h - .14, p * .4, clair(couleur)),
    bo(l, .04, p, 0, h - .04, 0, [237, 235, 224], .3),
  ],
  'meuble de cuisine': ({ l, h, p, couleur, battants }) => caisson(l, h, p, couleur, battants),
  'réfrigérateur': ({ l, h, p, couleur }) => [
    bo(l, h, p, 0, 0, 0, couleur, .3, true),
    ...portes(l, 0, h, p / 2, couleur, true, 2),
  ],
  // Inox teinté par la lumière de la pièce, bandeau de commande noir et grande vitre sombre.
  'four': ({ l, h, p, couleur }) => { const inox = METAL.map((v, k) => v * .5 + couleur[k] * .5), f = p / 2 + .01; return [
    bo(l, h, p, 0, 0, 0, inox, .4, true),
    bo(l * .94, h * .15, .02, 0, h * .82, f, [16, 16, 18], .25),
    bo(l * .86, h * .5, .02, 0, h * .14, f, [10, 10, 13], .2),
    bo(l * .84, .025, .05, 0, h * .72, p / 2 + .035, METAL, .35, true),
  ]; },
  'hotte': ({ l, h, p, couleur }) => [
    bo(l, h * .35, p, 0, 0, 0, couleur, .4),
    bo(l * .4, h * .65, p * .5, 0, h * .35, -p * .1, METAL, .3, true),
  ],
  'plan de travail': ({ l, h, p, couleur }) => [bo(l, h, p, 0, 0, 0, couleur, .25)],
  'buffet': ({ l, h, p, couleur }) => {
    const pied = .12;
    return [
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => bo(.06, pied, .06, sx * (l / 2 - .05), 0, sz * (p / 2 - .05), [64, 38, 20], .7)),
      bo(l, h - pied, p, 0, pied, 0, couleur),
      ...portes(l, pied, h - pied, p / 2, clair(couleur)),
    ];
  },
};

// Ampoules réglées d'après la photo : on compte les pixels chauds et brillants dans la zone de chaque guirlande et sapin,
// et on les compare à ce que l'application dessine avec ses réglages par défaut. Module pur.
import { decompresser } from '../inventaire/masques.mjs';

// Surfaces allumées mesurées sur des captures de l'application (constantes du rendu, jamais d'une photo), en m² par ampoule :
// fil nu, sous des rameaux, et sur un sapin décoré sans ou avec boules (à multiplier par sa hauteur au carré).
export const SURFACE = { fil: 7.5e-3, rameaux: 2.8e-3, sapin: 2e-5, boules: 5.4e-5 };
const DENSITE = 9, borne = (v, a, b) => Math.max(a, Math.min(b, v)), pas = (v, p) => Math.round(v / p) * p;

// Carte des pixels « allumés » : clairs, chauds, et nettement plus clairs que leur entourage (un mur éclairé ne compte pas).
const cartes = new WeakMap();
export function allumes(photo) {
  if (cartes.has(photo)) return cartes.get(photo);
  const { width: w, height: h, data } = photo, r = Math.max(2, Math.round(w / 256)), W = w + 1, L = new Float32Array(w * h), S = new Float64Array(W * (h + 1)), lit = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { let rang = 0; for (let x = 0; x < w; x++) { const i = y * w + x, v = .3 * data[3 * i] + .59 * data[3 * i + 1] + .11 * data[3 * i + 2]; L[i] = v; rang += v; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + rang; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (L[i] <= 140 || data[3 * i] - data[3 * i + 2] <= 30) continue; const a = Math.max(0, x - r), b = Math.min(w, x + r + 1), c = Math.max(0, y - r), d = Math.min(h, y + r + 1); if (L[i] - (S[d * W + b] - S[c * W + b] - S[d * W + a] + S[c * W + a]) / ((b - a) * (d - c)) > 25) lit[i] = 1; }
  cartes.set(photo, lit); return lit;
}
// Pixels allumés dans la zone d'un masque, élargie : les ampoules débordent souvent du contour de la guirlande.
export function compter(photo, masque) {
  if (!photo || !masque || masque.w !== photo.width) return null; const { width: w, height: h, data } = photo, lit = allumes(photo), bits = decompresser(masque), e = Math.max(1, Math.round(w / 640)), vu = new Uint8Array(w * h), clarte = j => .3 * data[3 * j] + .59 * data[3 * j + 1] + .11 * data[3 * j + 2]; let n = 0, aire = 0, points = 0;
  for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) { if (!bits[i]) continue; const x = i % w, y = Math.floor(i / w); for (let Y = Math.max(0, y - e); Y <= Math.min(h - 1, y + e); Y++) for (let X = Math.max(0, x - e); X <= Math.min(w - 1, x + e); X++) { const j = Y * w + X; if (vu[j]) continue; vu[j] = 1; aire++; if (!lit[j]) continue; n++;
    const v = clarte(j); let sommet = true; for (let b = Math.max(0, Y - e); sommet && b <= Math.min(h - 1, Y + e); b++) for (let a = Math.max(0, X - e); a <= Math.min(w - 1, X + e); a++) { const o = b * w + a, u = clarte(o); if (u > v || u === v && o < j) { sommet = false; break; } } if (sommet) points++; } }
  return { allumes: n, aire, points };
}
// Réglages d'une guirlande : longueur en mètres, parPixel = pixels de la photo par mètre à sa distance.
// La surface allumée voulue se partage entre le nombre d'ampoules et leur grosseur.
export function reglerFil({ allumes: n, longueur, parPixel, rameaux = false, surface = SURFACE }) {
  const a = rameaux ? surface.rameaux : surface.fil; if (!(longueur > 0 && parPixel > 0 && a > 0)) return {};
  // Un fil nu ne descend jamais sous les réglages de l'application : sur un fil court, la mesure sous-estime ses points.
  // Sous des rameaux, une photo presque sans point allumé demande moins d'ampoules.
  const k = Math.max(rameaux ? 0 : 1, n / (DENSITE * longueur * a * parPixel ** 2)), density = pas(borne(DENSITE * Math.sqrt(k), 6, 16), .5), bulbSize = pas(borne(Math.sqrt(k * DENSITE / density), .8, 2), .05);
  // Sur un fil nu, des ampoules plus grosses que celles de l'application se touchent et font un tube blanc : la lumière
  // qui manque vient alors de leur nombre seul.
  return { density, bulbSize: r2(rameaux ? bulbSize : Math.min(bulbSize, 1.1)), halo: r2(pas(borne(Math.sqrt(k), .8, rameaux ? 1.8 : 1), .05)) };
}
const r2 = v => Math.round(v * 100) / 100;
// Des ampoules vues une à une sur la photo : autant par mètre qu'on en compte (l'application en accepte 2 à 20), à leur grosseur habituelle.
export const reglerChapelet = (nombre, longueur) => ({ density: pas(borne(nombre / longueur, 2, 12), .5), bulbSize: 1.1, halo: .8 });
// Un sapin de l'application porte au plus 400 ampoules minuscules. La lumière qui manque est semée sur la face vue, au bout
// d'un fil invisible : autant de points que la photo en montre, et une grosseur telle que la surface allumée soit la même.
// Rend le nombre d'ampoules du sapin et, s'il en manque, les tracés (au plus 64 points chacun) et leur réglage. y compté depuis le pied.
export function semerSapin({ allumes: n, points: vus = 0, hauteur, largeur, ampoules, boules = true, parPixel, vers = 0, graine = 0, surface = SURFACE }) {
  const a = (boules ? surface.boules : surface.sapin) * hauteur ** 2; if (!(a > 0 && parPixel > 0 && surface.fil > 0)) return { ampoules, traces: [] };
  // La spirale de l'application fait le tour : un peu plus de la moitié de ses ampoules se voit.
  const plus = Math.round(borne(vus * 1.6, ampoules, 400)), manque = n / parPixel ** 2 - plus * a;
  if (!(manque > .35 * n / parPixel ** 2 && vus >= 20)) return { ampoules: plus, traces: [] };
  const voulu = Math.min(500, vus), taille = pas(borne(Math.sqrt(manque / (.7 * surface.fil * voulu)), .4, 1.4), .05); // le feuillage en cache une part
  let g = graine % 997 / 997; const alea = () => (g = (g * 997 + .1234567) % 1);
  const point = (i, total) => { const t = .12 + .78 * (1 - Math.sqrt(1 - (i + alea() * .8) / total * .96)), angle = vers + (((i * .618034 + alea() * .2) % 1) - .5) * 2.6, R = largeur / 2 * Math.max(.08, 1 - t) * (.92 + .16 * alea()); return [r3(Math.sin(angle) * R), r3(t * hauteur), r3(Math.cos(angle) * R)]; };
  const total = Math.round(borne(voulu / 2.5, 24, 192)), semes = Array.from({ length: total }, (_, i) => point(i, total)), traces = [];
  for (let i = 0; i < total; i += 63) if (total - i > 1) traces.push(semes.slice(i, i + 64));
  const longueur = traces.reduce((s, t) => s + t.slice(1).reduce((l, p, i) => l + Math.hypot(p[0] - t[i][0], p[1] - t[i][1], p[2] - t[i][2]), 0), 0);
  return { ampoules: plus, traces, params: { density: pas(borne(voulu / longueur, 2, 20), .5), bulbSize: r2(taille), halo: 1, sag: 0, wire: 'none', sockets: false, greenery: false, colors: 'warm' } };
}
const r3 = v => Math.round(v * 1000) / 1000;

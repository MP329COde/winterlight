// Retrait de l'éclairage d'une surface redressée : les variations lentes (lampes, ombres douces) sont divisées,
// les pixels étrangers à la matière (objets devant, reflets) écartés. Calcul en linéaire. Module pur.

export const versLineaire = v => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
export const versSrgb = c => Math.round(255 * Math.min(1, Math.max(0, c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055)));
const LINEAIRE = Float32Array.from({ length: 256 }, (_, v) => versLineaire(v));

export const mediane = liste => { if (!liste.length) return 0; const t = Float32Array.from(liste).sort(); return t[t.length >> 1]; };

// Moyenne glissante d'un tableau, bords répétés.
function boite(source, w, h, r, horizontal) {
  const out = new Float32Array(source.length), long = horizontal ? w : h, lignes = horizontal ? h : w;
  const pas = horizontal ? 1 : w, saut = horizontal ? w : 1;
  for (let l = 0; l < lignes; l++) {
    const debut = l * saut, lire = i => source[debut + Math.min(long - 1, Math.max(0, i)) * pas];
    let somme = 0;
    for (let i = -r; i <= r; i++) somme += lire(i);
    for (let i = 0; i < long; i++) { out[debut + i * pas] = somme / (2 * r + 1); somme += lire(i + r + 1) - lire(i - r); }
  }
  return out;
}
const flou = (source, w, h, r) => { let t = source; for (let i = 0; i < 3; i++) t = boite(boite(t, w, h, r, true), w, h, r, false); return t; };

// Flou qui ignore les pixels non retenus (convolution normalisée).
function flouMasque(valeurs, poids, w, h, r) {
  const a = flou(valeurs.map((v, i) => v * poids[i]), w, h, r), b = flou(poids, w, h, r);
  return a.map((v, i) => b[i] > 1e-4 ? v / b[i] : NaN);
}

// image { data RVB, w, h } ; valide : 1 où la photo montre la surface. → { rvb : Float32Array linéaire, valide, moyenne }
export function retirerEclairage(image, valide, { rayon, teinte: garde = 1, clarte = Infinity } = {}) {
  const { data, w, h } = image, n = w * h, retenu = Float32Array.from({ length: n }, (_, i) => valide?.[i] === 0 ? 0 : 1);
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = Math.log(.2126 * LINEAIRE[data[i * 3]] + .7152 * LINEAIRE[data[i * 3 + 1]] + .0722 * LINEAIRE[data[i * 3 + 2]] + .004);

  // Étrangers à la matière : teinte ou clarté très loin du reste (seuils robustes, médiane des écarts).
  const vus = [];
  for (let i = 0; i < n; i++) if (retenu[i]) vus.push(i);
  if (vus.length < 64) return { rvb: new Float32Array(n * 3), valide: new Uint8Array(n), moyenne: [0, 0, 0] };
  const teinte = k => Float32Array.from({ length: n }, (_, i) => Math.log(LINEAIRE[data[i * 3 + k]] + .01) - lum[i]);
  for (const [carte, seuil, plancher] of [[teinte(0), 4.5, .12], [teinte(2), 4.5, .12], [lum, 5, .5]]) {
    const centre = mediane(vus.map(i => carte[i])), ecart = Math.max(plancher / seuil, mediane(vus.map(i => Math.abs(carte[i] - centre))));
    for (const i of vus) if (Math.abs(carte[i] - centre) > seuil * ecart) retenu[i] = 0;
  }

  const r = rayon ?? Math.max(4, Math.round(Math.max(w, h) / 6));
  const eclairage = flouMasque(lum, retenu, w, h, r);
  const reste = vus.filter(i => retenu[i]);
  const niveau = mediane(reste.map(i => lum[i]));
  const rvb = new Float32Array(n * 3), moyenne = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const gain = Number.isNaN(eclairage[i]) ? 1 : Math.exp(niveau - eclairage[i]);
    for (let k = 0; k < 3; k++) rvb[i * 3 + k] = Math.min(1, LINEAIRE[data[i * 3 + k]] * gain);
  }
  // Lumière colorée restée dans la couleur (lampes, ciel) : chaque pixel est ramené vers la teinte médiane, et sa
  // clarté bornée autour de la médiane. garde : part de l'écart de teinte conservée ; clarte : écart maximal (rapport).
  if (garde < 1 || Number.isFinite(clarte)) {
    const clair = i => .2126 * rvb[i * 3] + .7152 * rvb[i * 3 + 1] + .0722 * rvb[i * 3 + 2];
    const niveaux = mediane(reste.map(clair)) || 1e-3, teintes = [0, 1, 2].map(k => mediane(reste.map(i => rvb[i * 3 + k] / (clair(i) + 1e-4))));
    for (let i = 0; i < n; i++) {
      const l = clair(i) + 1e-4, borne = Math.min(clarte, Math.max(1 / clarte, l / niveaux)) * niveaux;
      for (let k = 0; k < 3; k++) rvb[i * 3 + k] = Math.min(1, borne * (teintes[k] + garde * (rvb[i * 3 + k] / l - teintes[k])));
    }
  }
  for (const i of reste) for (let k = 0; k < 3; k++) moyenne[k] += rvb[i * 3 + k] / reste.length;
  return { rvb, valide: Uint8Array.from(retenu), moyenne };
}

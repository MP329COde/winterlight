// Neige posée sur la glace. Dans l'étendue d'eau lue, un pixel est de la neige s'il est clair, froid, et plus clair que son point miroir
// au-dessus de l'horizon : un reflet n'est jamais plus clair que ce qu'il reflète. La glace ne renvoie fortement le ciel qu'en vue rasante :
// ce test ne vaut qu'au loin. Les îlots et les trous minuscules sont effacés, le bord
// est fondu. La hauteur rendue passe juste au-dessus de l'eau sur la neige, et dessous ailleurs. Module pur.
import { decompresser } from '../inventaire/masques.mjs';

const clarte = (r, g, b) => .3 * r + .59 * g + .11 * b;

// Efface les morceaux d'une valeur plus petits que mini pixels.
function effacer(bits, W, H, valeur, mini) {
  const vu = new Uint8Array(W * H), pile = new Int32Array(W * H);
  for (let debut = 0; debut < W * H; debut++) {
    if (vu[debut] || bits[debut] !== valeur) continue; let fin = 0; pile[fin++] = debut; vu[debut] = 1;
    for (let k = 0; k < fin; k++) { const i = pile[k], x = i % W; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !vu[j] && bits[j] === valeur) { vu[j] = 1; pile[fin++] = j; } }
    if (fin < mini) for (let k = 0; k < fin; k++) bits[pile[k]] = 1 - valeur;
  }
}

// Ne garde que les morceaux qui contiennent assez de neige franche : elle sert d'amorce aux pixels voisins un peu plus sombres.
function amorcer(bits, franc, W, H, mini) {
  const vu = new Uint8Array(W * H), pile = new Int32Array(W * H);
  for (let debut = 0; debut < W * H; debut++) {
    if (vu[debut] || !bits[debut]) continue; let fin = 0, amorces = 0; pile[fin++] = debut; vu[debut] = 1;
    for (let k = 0; k < fin; k++) { const i = pile[k], x = i % W; amorces += franc[i]; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !vu[j] && bits[j]) { vu[j] = 1; pile[fin++] = j; } }
    if (amorces < mini) for (let k = 0; k < fin; k++) bits[pile[k]] = 0;
  }
}

// Les pixels de neige sur l'eau : 1 par pixel, ou null s'il n'y a rien à dessiner.
// La glace claire et réfléchissante est presque aussi claire que la neige : seule la neige aussi claire que la neige de rive (faible .9, amorce .95) compte.
// Le repère est la neige de la rive, prise à son quart le plus clair : sa teinte moyenne, ombres comprises, serait trop basse.
function repere(photo, rive, neige, lum) {
  const bits = rive && rive.w === photo.width && rive.h === photo.height ? decompresser(rive) : null, l = []; if (bits) for (let i = 0; i < bits.length; i += 7) if (bits[i]) l.push(lum(i));
  return l.length < 50 ? clarte(...neige) : l.sort((a, b) => a - b)[Math.floor(.75 * l.length)];
}

export function lireNeige({ photo, masque, neige, rive = null, vue, seuil = null, faible = null, marge = 6, rasant = 12 }) {
  const W = photo.width, H = photo.height; if (masque.w !== W || masque.h !== H) return null;
  const eau = decompresser(masque), pas = photo.data.length / (W * H), bits = new Uint8Array(W * H), franc = new Uint8Array(W * H), lum = i => clarte(photo.data[i * pas], photo.data[i * pas + 1], photo.data[i * pas + 2]), L = repere(photo, rive, neige, lum);
  // Glace sombre (plus d'un quart de l'eau sous 65 % de la neige de rive) : la neige y tranche, et la plus terne compte. Sur une
  // glace claire ou réfléchissante, seule une blancheur proche de celle de la rive est de la neige.
  if (seuil === null || faible === null) {
    let n = 0, sombres = 0; for (let i = 0; i < W * H; i += 3) if (eau[i]) { n++; if (lum(i) < .65 * L) sombres++; }
    const sombre = n > 0 && sombres > .25 * n; seuil ??= sombre ? .86 : .95; faible ??= sombre ? .76 : .9;
  }
  // La ligne d'horizon, colonne par colonne.
  const horizon = Array.from({ length: W }, (_, u) => { const r = vue.rayon(u, H / 2), p = vue.pixel([r[0] * 1e5, 0, r[2] * 1e5]); return p ? p[1] : H / 2; });
  const source = (x, y) => lum(Math.max(0, Math.min(y, Math.round(2 * horizon[x] - y))) * W + x);
  let total = 0; const pente = Math.tan(rasant * Math.PI / 180), loin = (x, y) => { const r = vue.rayon(x, y); return -r[1] / Math.hypot(r[0], r[2]) < pente; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!eau[i]) continue; total++; const o = i * pas, c = lum(i); if (!(c > faible * L && photo.data[o] < photo.data[o + 2] * 1.15)) continue;
    if (!loin(x, y) || c > source(x, y) + marge) { bits[i] = 1; franc[i] = c > seuil * L ? 1 : 0; }
  }
  const mini = Math.max(4, Math.round(W * H * .0015)); amorcer(bits, franc, W, H, mini);
  // Les trous : seulement dans l'eau, le bord du lac n'en est pas un.
  const creux = Uint8Array.from(bits, (v, i) => v || !eau[i] ? 1 : 0); effacer(creux, W, H, 0, mini);
  let blancs = 0; for (let i = 0; i < W * H; i++) { if (eau[i] && creux[i]) bits[i] = 1; blancs += bits[i]; }
  return blancs < total * .03 || blancs > total * .97 ? null : bits;
}

// Flou en boîte, deux sens, répété : une enveloppe douce, sans marche ni coin carré.
function flouBande(B, W, H, r, pas, n, lignes, depart) {
  const C = new Float32Array(W * H);
  for (let l = 0; l < lignes; l++) {
    const o = depart(l); let s = 0;
    for (let k = 0; k <= r && k < n; k++) s += B[o + k * pas];
    for (let k = 0; k < n; k++) {
      C[o + k * pas] = s / (2 * r + 1);
      if (k + r + 1 < n) s += B[o + (k + r + 1) * pas];
      if (k - r >= 0) s -= B[o + (k - r) * pas];
    }
  }
  return C;
}
function flou(A, W, H, r, passes = 3) {
  let B = A;
  for (let p = 0; p < passes; p++) {
    B = flouBande(B, W, H, r, 1, W, H, l => l * W);
    B = flouBande(B, W, H, r, W, H, W, l => l);
  }
  return B;
}

// La neige que le détecteur a lui-même détourée sur le lac. Sa forme fait foi quand elle en couvre une vraie part, sans le couvrir
// tout entier, et qu'elle est nettement plus claire que la glace laissée nue ; sinon null : la neige se lit à la clarté.
export function neigeDetouree({ photo, masque, sol }) {
  const W = photo.width, H = photo.height; if (!sol || masque.w !== W || masque.h !== H || sol.w !== W || sol.h !== H) return null;
  const eau = decompresser(masque), vue = decompresser(sol), bits = new Uint8Array(W * H), pas = photo.data.length / (W * H), sur = [], nue = [];
  let total = 0, n = 0; for (let i = 0; i < W * H; i++) { if (!eau[i]) continue; total++; bits[i] = vue[i] ? 1 : 0; n += bits[i]; if (i % 7 === 0) (bits[i] ? sur : nue).push(clarte(photo.data[i * pas], photo.data[i * pas + 1], photo.data[i * pas + 2])); }
  if (n < total * .1 || n > total * .9 || !sur.length || !nue.length) return null;
  const milieu = l => l.sort((a, b) => a - b)[l.length >> 1]; if (milieu(sur) < 1.15 * milieu(nue)) return null;
  effacer(bits, W, H, 1, Math.max(4, Math.round(W * H * .0002))); return bits;
}

// Épaisseur de la neige sur la glace, en unités de mètre : elle ne dépasse pas 2 à 3 cm au-dessus de l'eau, et son bord est fondu
// sur plusieurs centimètres (pas de paroi). Le masque est adouci puis lu en interpolation : aucune marche de pixel.
export function neigeSurGlace({ photo, masque, neige, rive = null, sol = null, vue, eau, metre }) {
  const bits = neigeDetouree({ photo, masque, sol }) ?? lireNeige({ photo, masque, neige, rive, vue }); if (!bits) return null;
  const W = photo.width, H = photo.height, dans = decompresser(masque), rayon = Math.max(3, Math.round(H / 40));
  const Fn = flou(Float32Array.from(bits), W, H, rayon), Fd = flou(Float32Array.from(dans), W, H, rayon), f = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) f[i] = Fd[i] > .02 ? Math.min(1, Fn[i] / Fd[i]) : 0;
  const lue = (px, py) => {
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0, g = (x, y) => f[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
  };
  // Hors de la photo : la glace reste nue, un peu sous le niveau de l'eau.
  const dessous = eau - .004 * metre;
  // Le bord : la neige s'amincit sur un large fondu, et son épaisseur ondule (relief irrégulier, sans motif répété).
  const creux = (x, y) => { const X = x / metre, Y = y / metre; return .5 + .25 * Math.sin(2.3 * X + 1.7 * Math.sin(3.1 * Y)) + .25 * Math.sin(4.1 * Y + .9 * Math.sin(2.7 * X)); };
  // Au-delà du cadre de la photo, la neige qui touche le bord continue puis s'éteint sur un tiers de la hauteur : pas de coupure nette.
  const etat = (x, y) => {
    const p = vue.pixel([x, eau - 1, -y]); if (!p) return null;
    const hors = Math.hypot(Math.max(0, -p[0], p[0] - (W - 1)), Math.max(0, -p[1], p[1] - (H - 1))), k = Math.min(1, hors / (H / 3)), fondu = 1 - k * k * (3 - 2 * k);
    if (fondu <= 0) return null;
    const t = Math.min(1, Math.max(0, (lue(Math.min(W - 1, Math.max(0, p[0])), Math.min(H - 1, Math.max(0, p[1]))) - .05) / .75)), s = t * t * (3 - 2 * t) * fondu, n = creux(x, y);
    return { s, n, e: s * s * (.85 + .3 * n) };
  };
  const hauteur = (x, y) => { const q = etat(x, y); return q ? dessous + metre * (.003 * Math.min(1, 10 * q.s) + .019 * q.e + .002 * (q.n - .5) * q.s) : dessous; };
  // La couche est fine et ne couvre pas tout le bord : la glace y transparaît. La neige est opaque, alors ce fondu est un assombrissement progressif.
  // Le ton s'éteint vers la glace, plus franchement que la hauteur : le bord paraît fondu, pas découpé.
  const tint = teinte(photo, Float32Array.from(dans), rive, neige, W, H);
  hauteur.ton = (x, y) => { const q = etat(x, y), p = vue.pixel([x, eau - 1, -y]); return [...p ? tint(p[0], p[1]) : [1, 1, 1], opacite(q?.s ?? 0)]; };
  return hauteur;
}

// La neige posée sur la glace prend, sommet par sommet, la teinte que la photo montre là, rapportée à la teinte du sol enneigé :
// elle garde son grain et ses ombres, et son bord se perd dans la glace au lieu de finir en aplat net. Trois facteurs (linéaires).
// Seuls les pixels de la surface comptent (jamais un ponton ou une barque) ; au-delà du cadre, la teinte revient à la neige.
const lineaire = v => ((v / 255 + .055) / 1.055) ** 2.4;
// Le bord de la nappe devient transparent : la glace et ses reflets reparaissent sans ligne.
const opacite = s => { const t = Math.min(1, Math.max(0, (s - .2) / .6)); return t * t * (3 - 2 * t); };

// La référence est la neige claire de la rive (son quart le plus clair) : la nappe garde, face à elle, l'écart que montre la photo.
function blanc(photo, rive, neige, pas) {
  const bits = rive && rive.w === photo.width && rive.h === photo.height ? decompresser(rive) : null, l = []; if (bits) for (let i = 0; i < bits.length; i += 7) if (bits[i]) l.push(i);
  if (l.length < 50) return neige; const c = i => clarte(photo.data[i * pas], photo.data[i * pas + 1], photo.data[i * pas + 2]); l.sort((a, b) => c(a) - c(b));
  const t = l.slice(Math.floor(.65 * l.length), Math.ceil(.85 * l.length)); return [0, 1, 2].map(k => t.reduce((s, i) => s + photo.data[i * pas + k], 0) / t.length);
}
function teinte(photo, vus, rive, neige, W, H) {
  const pas = photo.data.length / (W * H), r = Math.max(1, Math.round(H / 360)), Z = flou(vus, W, H, r, 2), base = blanc(photo, rive, neige, pas).map(lineaire);
  const C = [0, 1, 2].map(k => flou(Float32Array.from(vus, (v, i) => v ? photo.data[i * pas + k] : 0), W, H, r, 2));
  return (px, py) => {
    const hors = Math.hypot(Math.max(0, -px, px - (W - 1)), Math.max(0, -py, py - (H - 1))), k = Math.min(1, hors / (H / 8));
    const i = Math.min(H - 1, Math.max(0, Math.round(py))) * W + Math.min(W - 1, Math.max(0, Math.round(px)));
    return C.map((c, j) => Z[i] > 1e-3 ? 1 + (Math.min(1.1, Math.max(.15, lineaire(c[i] / Z[i]) / base[j])) - 1) * (1 - k) : 1);
  };
}

// Neige au sol posée sur le plan de l'eau, hors de la rive : un pixel de neige dont le point au niveau de l'eau n'est pas sur la terre
// ferme (surRive dit non) est sur la glace ou au bord de l'image. Ces pixels deviennent une nappe basse, fondue sur son bord, sans paroi.
// surRive(u, v) : vrai si le pixel tombe sur la terre ferme ou trop loin pour être posé sur le lac.
export function neigeSurPlan({ photo, masque, neige, lac = null, surRive, vue, eau, metre }) {
  const W = photo.width, H = photo.height; if (masque.w !== W || masque.h !== H) return null;
  const dans = decompresser(masque), glace = lac?.w === W && lac.h === H ? decompresser(lac) : null, sur = new Float32Array(W * H); let n = 0;
  for (let i = 0; i < W * H; i++) { if (!dans[i]) continue; const u = i % W, v = (i - u) / W; if (surRive(u, v)) continue; sur[i] = 1; n++; }
  if (n < W * H * .0005) return null;
  // Flou normalisé : au bord de l'image, la neige qui touche le cadre ne doit pas s'éteindre (le flou seul compte les bords comme vides).
  const r = Math.max(4, Math.round(H / 28)), Fb = flou(sur, W, H, r), Fo = flou(new Float32Array(W * H).fill(1), W, H, r), Fs = Fb.map((v, i) => Fo[i] > 1e-6 ? v / Fo[i] : 0), lue = (px, py) => {
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0, g = (x, y) => Fs[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
  };
  const dessous = eau - .004 * metre, tint = teinte(photo, Float32Array.from(dans, (v, i) => v || glace?.[i] ? 1 : 0), masque, neige, W, H);
  // Au-delà du cadre, la neige qui touche le bord s'éteint sur un tiers de la hauteur, comme sur la glace : pas de coupure au bord de l'image.
  const etat = (x, y) => {
    const p = vue.pixel([x, eau - 1, -y]); if (!p) return null;
    const hors = Math.hypot(Math.max(0, -p[0], p[0] - (W - 1)), Math.max(0, -p[1], p[1] - (H - 1))), k = Math.min(1, hors / (H / 3)), fondu = 1 - k * k * (3 - 2 * k);
    if (fondu <= 0) return null;
    const t = Math.min(1, Math.max(0, (lue(Math.min(W - 1, Math.max(0, p[0])), Math.min(H - 1, Math.max(0, p[1]))) - .02) / .8)), s = t * t * (3 - 2 * t) * fondu;
    return { s, p };
  };
  // L'épaisseur et le ton tombent vers le bord : la nappe se fond dans la glace au lieu de finir en paroi.
  const hauteur = (x, y) => { const q = etat(x, y); return q ? dessous + metre * (.003 * Math.min(1, 10 * q.s) + .027 * q.s) : dessous; };
  hauteur.ton = (x, y) => { const q = etat(x, y); return q ? [...tint(q.p[0], q.p[1]), opacite(q.s)] : [1, 1, 1, 0]; };
  return hauteur;
}

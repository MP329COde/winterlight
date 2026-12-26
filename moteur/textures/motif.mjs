// Motif raccordable par assemblage de pièces prises dans la surface (Efros et Freeman), sur un tore : la
// dernière pièce de chaque rangée recouvre la première, la couture est donc invisible. Avec un pas connu
// (lames, briques), les pièces ne sont prises qu'en phase avec lui. Module pur, déterministe.

export function hasard(graine = 1) {
  let a = graine >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Image intégrale des pixels refusés : une pièce est utilisable si elle n'en contient aucun.
function refus(valide, w, h) {
  const s = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s[(y + 1) * (w + 1) + x + 1] = (valide[y * w + x] ? 0 : 1) + s[y * (w + 1) + x + 1] + s[(y + 1) * (w + 1) + x] - s[y * (w + 1) + x];
  return (x, y, pw, ph) => s[(y + ph) * (w + 1) + x + pw] - s[y * (w + 1) + x + pw] - s[(y + ph) * (w + 1) + x] + s[y * (w + 1) + x];
}

// Coins de toutes les pièces pw×ph entièrement montrées.
function positions(valide, w, h, pw, ph) {
  const compte = refus(valide, w, h), out = [];
  for (let y = 0; y + ph <= h; y++) for (let x = 0; x + pw <= w; x++) if (!compte(x, y, pw, ph)) out.push([x, y]);
  return out;
}

// La plus grande pièce disponible en assez d'exemplaires.
export function choisirPiece(valide, w, h, { maxi = 64, mini = 8, choix = 24 } = {}) {
  for (let cote = Math.min(maxi, w, h); cote >= mini; cote = Math.floor(cote * .85)) {
    const places = positions(valide, w, h, cote, cote);
    if (places.length >= choix) return { cote, places };
  }
  return null;
}

// Chemin de moindre erreur à travers une bande de recouvrement : position de coupe pour chaque ligne.
function coupe(erreur, long, large) {
  const cumul = Float32Array.from(erreur);
  for (let l = 1; l < long; l++) for (let c = 0; c < large; c++) {
    let m = cumul[(l - 1) * large + c];
    if (c > 0) m = Math.min(m, cumul[(l - 1) * large + c - 1]);
    if (c < large - 1) m = Math.min(m, cumul[(l - 1) * large + c + 1]);
    cumul[l * large + c] += m;
  }
  const chemin = new Int32Array(long);
  for (let l = long - 1; l >= 0; l--) {
    const depuis = l === long - 1 ? 0 : Math.max(0, chemin[l + 1] - 1), jusque = l === long - 1 ? large - 1 : Math.min(large - 1, chemin[l + 1] + 1);
    let meilleur = depuis;
    for (let c = depuis + 1; c <= jusque; c++) if (cumul[l * large + c] < cumul[l * large + meilleur]) meilleur = c;
    chemin[l] = meilleur;
  }
  return chemin;
}

// source { rvb, valide, w, h } ; sortie W×H raccordable. pas = [px, py] : période à respecter (0 : libre).
export function assembler(source, { W, H, piece, places, pas = [0, 0], graine = 1, essais = 160 }) {
  const { rvb, w } = source, alea = hasard(graine);
  const bord = Math.max(2, Math.round(piece / 4)), nx = Math.max(2, Math.ceil(W / (piece - bord))), ny = Math.max(2, Math.ceil(H / (piece - bord)));
  const sortie = new Float32Array(W * H * 3), pose = new Uint8Array(W * H);
  const enPhase = (x, cible, p) => !p || Math.abs((((x - cible) % p) + p + p / 2) % p - p / 2) <= .75;
  const parPhase = new Map(), prises = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const ox = Math.round(i * W / nx), oy = Math.round(j * H / ny);
    const cle = `${pas[0] ? Math.round(ox % pas[0]) : 0}:${pas[1] ? Math.round(oy % pas[1]) : 0}`;
    if (!parPhase.has(cle)) { const bons = places.filter(([x, y]) => enPhase(x, ox, pas[0]) && enPhase(y, oy, pas[1])); parPhase.set(cle, bons.length ? bons : places); }
    const liste = parPhase.get(cle);
    // Recouvrement avec ce qui est déjà posé : erreur quadratique sur un échantillon de pixels.
    let meilleurs = [];
    for (let e = 0; e < Math.min(essais, liste.length * 2); e++) {
      const [sx, sy] = liste[Math.floor(alea() * liste.length)];
      let somme = 0, vus = 0;
      for (let y = 0; y < piece; y += 2) for (let x = 0; x < piece; x += 2) {
        const d = ((oy + y) % H) * W + (ox + x) % W;
        if (!pose[d]) continue;
        const s = ((sy + y) * w + sx + x) * 3;
        somme += (sortie[d * 3] - rvb[s]) ** 2 + (sortie[d * 3 + 1] - rvb[s + 1]) ** 2 + (sortie[d * 3 + 2] - rvb[s + 2]) ** 2;
        vus++;
      }
      const redites = prises.reduce((c, [px, py]) => c + (Math.abs(px - sx) < piece / 2 && Math.abs(py - sy) < piece / 2), 0);
      meilleurs.push([(vus ? somme / vus : alea() * 1e-3) * (1 + .6 * redites) + redites * 1e-4, sx, sy]);
    }
    meilleurs.sort((a, b) => a[0] - b[0]);
    const [, sx, sy] = meilleurs[Math.floor(alea() * Math.min(4, meilleurs.length))];

    prises.push([sx, sy]);

    // Couture : sur chaque côté déjà rempli, la pièce ne commence qu'après le chemin de moindre erreur.
    const garde = new Uint8Array(piece * piece).fill(1);
    for (const [horizontal, fin] of [[true, false], [true, true], [false, false], [false, true]]) {
      const local = (l, c) => { const k = fin ? piece - 1 - c : c; return horizontal ? [k, l] : [l, k]; };
      const erreur = new Float32Array(piece * bord);
      let remplis = 0;
      for (let l = 0; l < piece; l++) for (let c = 0; c < bord; c++) {
        const [x, y] = local(l, c), d = ((oy + y) % H) * W + (ox + x) % W, s = ((sy + y) * w + sx + x) * 3;
        if (!pose[d]) continue;
        remplis++;
        erreur[l * bord + c] = (sortie[d * 3] - rvb[s]) ** 2 + (sortie[d * 3 + 1] - rvb[s + 1]) ** 2 + (sortie[d * 3 + 2] - rvb[s + 2]) ** 2;
      }
      if (remplis < piece * bord / 2) continue;
      const chemin = coupe(erreur, piece, bord);
      for (let l = 0; l < piece; l++) for (let c = 0; c < chemin[l]; c++) { const [x, y] = local(l, c); garde[y * piece + x] = 0; }
    }
    for (let y = 0; y < piece; y++) for (let x = 0; x < piece; x++) {
      const d = ((oy + y) % H) * W + (ox + x) % W;
      if (pose[d] && !garde[y * piece + x]) continue;
      const s = ((sy + y) * w + sx + x) * 3;
      for (let k = 0; k < 3; k++) sortie[d * 3 + k] = rvb[s + k];
      pose[d] = 1;
    }
  }
  return { rvb: sortie, w: W, h: H };
}

// Rééchantillonnage bilinéaire d'une surface { rvb, valide, w, h } ; raccord = true pour une texture périodique.
export function redimensionner(source, W, H, raccord = false) {
  const { rvb, valide, w, h } = source, out = new Float32Array(W * H * 3), v = new Uint8Array(W * H);
  const borne = (i, n) => raccord ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = (x + .5) * w / W - .5, fy = (y + .5) * h / H - .5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const coins = [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y0 + 1, (1 - tx) * ty], [x0 + 1, y0 + 1, tx * ty]];
    let ok = 1;
    for (const [cx, cy, p] of coins) {
      const i = borne(cy, h) * w + borne(cx, w);
      if (valide && !valide[i]) ok = 0;
      for (let k = 0; k < 3; k++) out[(y * W + x) * 3 + k] += rvb[i * 3 + k] * p;
    }
    v[y * W + x] = ok;
  }
  return { rvb: out, valide: v, w: W, h: H };
}

// Échange les axes d'une surface : des lames couchées se traitent comme des lames debout.
export function transposer(s) {
  const rvb = new Float32Array(s.rvb.length), valide = s.valide ? new Uint8Array(s.w * s.h) : null;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const de = y * s.w + x, vers = x * s.h + y;
    for (let k = 0; k < 3; k++) rvb[vers * 3 + k] = s.rvb[de * 3 + k];
    if (valide) valide[vers] = s.valide[de];
  }
  return { rvb, valide, w: s.h, h: s.w };
}

// Lames debout : chaque lame de la tuile vient d'une lame vraiment vue, prise à une hauteur au hasard, parfois
// retournée. Sa variation lente (lampe au-dessus) est retirée ; sa teinte propre reste. null si trop peu de lames.
export function lames(source, { W, H, periode, graine = 1 }) {
  const { rvb, valide, w, h } = source, p = periode, alea = hasard(graine);
  const lum = i => .2126 * rvb[i * 3] + .7152 * rvb[i * 3 + 1] + .0722 * rvb[i * 3 + 2];
  // Phase des joints : la colonne la plus sombre du profil moyen.
  const somme = new Float64Array(p), vus = new Int32Array(p);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (valide[y * w + x]) { somme[x % p] += lum(y * w + x); vus[x % p]++; }
  const profil = Array.from(somme, (v, i) => vus[i] ? v / vus[i] : Infinity), phase = profil.indexOf(Math.min(...profil));

  // Lames vues : pour chacune, sa plus longue suite de rangées entièrement visibles.
  const vues = [], court = Math.max(8, p * 3);
  for (let x0 = phase; x0 + p <= w; x0 += p) {
    let debut = 0, meilleur = [0, 0];
    for (let y = 0; y <= h; y++) {
      let plein = y < h;
      for (let x = x0; plein && x < x0 + p; x++) plein = !!valide[y * w + x];
      if (plein) continue;
      if (y - debut > meilleur[1]) meilleur = [debut, y - debut];
      debut = y + 1;
    }
    if (meilleur[1] >= court) vues.push({ x0, y0: meilleur[0], long: meilleur[1] });
  }
  if (vues.length < 3) return null;

  for (const lame of vues) {
    const rangees = Array.from({ length: lame.long }, (_, j) => { const m = [0, 0, 0]; for (let x = 0; x < p; x++) for (let k = 0; k < 3; k++) m[k] += rvb[((lame.y0 + j) * w + lame.x0 + x) * 3 + k] / p; return m; });
    const r = p * 3, teinte = [0, 1, 2].map(k => rangees.reduce((s, m) => s + m[k], 0) / lame.long);
    lame.teinte = teinte;
    lame.gain = rangees.map((_, j) => [0, 1, 2].map(k => {
      let s = 0, c = 0;
      for (let d = Math.max(0, j - r); d <= Math.min(lame.long - 1, j + r); d++) { s += rangees[d][k]; c++; }
      return s > 0 ? Math.min(2, teinte[k] * c / s) : 1;
    }));
  }
  const sortie = new Float32Array(W * H * 3);
  const moyenne = [0, 1, 2].map(k => vues.reduce((s, l) => s + l.teinte[k], 0) / vues.length);
  // Ordre battu : toutes les lames vues servent avant qu'une seule revienne.
  let tas = [];
  const tirer = () => { if (!tas.length) tas = vues.map(l => [alea(), l]).sort((a, b) => a[0] - b[0]).map(x => x[1]); return tas.pop(); };
  const fondu = Math.max(2, Math.min(p * 4, Math.floor(H / 4), court >> 1));
  for (let gauche = phase; gauche < phase + W; gauche += p) {
    // Une lame de la tuile : une seule teinte, faite de tronçons de plusieurs lames vues, fondus bout à bout.
    const vue = tirer().teinte, teinte = vue.map((v, k) => moyenne[k] + .35 * (v - moyenne[k])), colonne = new Float32Array((H + fondu) * p * 3);
    for (let haut = 0; haut < H + fondu;) {
      const lame = tirer(), depuis = Math.floor(alea() * Math.max(1, lame.long - court)), long = lame.long - depuis, retourne = alea() < .5;
      for (let j = 0; j < long && haut + j < H + fondu; j++) {
        const t = haut ? Math.min(1, (j + 1) / (fondu + 1)) : 1;
        for (let x = 0; x < p; x++) {
          const dx = retourne && x > 0 ? p - x : x;
          for (let k = 0; k < 3; k++) {
            const i = ((haut + j) * p + x) * 3 + k;
            const v = rvb[((lame.y0 + depuis + j) * w + lame.x0 + dx) * 3 + k] * lame.gain[depuis + j][k] * Math.min(1.5, teinte[k] / (lame.teinte[k] || 1));
            colonne[i] = colonne[i] * (1 - t) + v * t;
          }
        }
      }
      haut += Math.max(1, long - fondu);
    }
    // Le bas rejoint le haut : les premières rangées fondent avec ce qui dépasse.
    for (let y = 0; y < H; y++) for (let x = 0; x < p; x++) for (let k = 0; k < 3; k++) {
      const t = y < fondu ? y / fondu : 1;
      sortie[(y * W + (gauche + x) % W) * 3 + k] = colonne[(y * p + x) * 3 + k] * t + (t < 1 ? colonne[((y + H) * p + x) * 3 + k] * (1 - t) : 0);
    }
  }
  return { rvb: sortie, w: W, h: H };
}

// Trop peu de lames entières pour les recopier : chacune reçoit une teinte proche de la médiane vue, sans motif
// emprunté (le fil et les joints viennent des cartes).
export function lamesUnies(source, { W, H, periode, graine = 1 }) {
  const vus = [], alea = hasard(graine * 31 + 5);
  for (let i = 0; i < source.w * source.h; i++) if (source.valide[i]) vus.push([source.rvb[i * 3] + source.rvb[i * 3 + 1] + source.rvb[i * 3 + 2], i]);
  vus.sort((a, b) => a[0] - b[0]);
  const teinte = i => [0, 1, 2].map(k => source.rvb[i * 3 + k]), milieu = teinte(vus[vus.length >> 1][1]), sortie = new Float32Array(W * H * 3);
  for (let gauche = 0; gauche < W; gauche += periode) {
    const autre = teinte(vus[Math.floor(vus.length * (.3 + .4 * alea()))][1]);
    for (let y = 0; y < H; y++) for (let x = gauche; x < Math.min(W, gauche + periode); x++) for (let k = 0; k < 3; k++) sortie[(y * W + x) * 3 + k] = milieu[k] + .5 * (autre[k] - milieu[k]);
  }
  return { rvb: sortie, w: W, h: H };
}

// Étoffe à carreaux d'un meuble : la photo la montre en biais et plissée, rien ne se recopie. Trois couleurs y sont
// lues (avec leur part), rangées en bandes d'un rapport, et la trame croise la chaîne comme sur un métier.
export function carreau(source, { W, H, periode }) {
  const vus = [];
  for (let i = 0; i < source.w * source.h; i++) if (source.valide[i]) vus.push([0, 1, 2].map(k => Math.sqrt(source.rvb[i * 3 + k])));
  const clair = c => c[0] + c[1] + c[2];
  vus.sort((a, b) => clair(a) - clair(b));
  let centres = [1 / 6, 1 / 2, 5 / 6].map(q => vus[Math.floor(vus.length * q)]), parts = [1, 1, 1];
  for (let tour = 0; tour < 8; tour++) {
    const sommes = centres.map(() => [0, 0, 0, 0]);
    for (const c of vus) {
      let k = 0, mieux = Infinity;
      centres.forEach((m, j) => { const d = (c[0] - m[0]) ** 2 + (c[1] - m[1]) ** 2 + (c[2] - m[2]) ** 2; if (d < mieux) { mieux = d; k = j; } });
      sommes[k][0] += c[0]; sommes[k][1] += c[1]; sommes[k][2] += c[2]; sommes[k][3]++;
    }
    centres = centres.map((m, k) => sommes[k][3] ? sommes[k].slice(0, 3).map(v => v / sommes[k][3]) : m);
    parts = sommes.map(s => s[3] / vus.length);
  }
  const [a, b, c] = [0, 1, 2].sort((i, j) => parts[j] - parts[i]).map(k => centres[k].map(v => v * v));
  // Rapport classique : large fond, bande, filets fins de la troisième couleur.
  const bandes = [[a, .3], [c, .04], [a, .08], [b, .26], [a, .08], [c, .04], [a, .06], [b, .06], [a, .08]];
  const fil = [];
  let fin = 0;
  for (const [teinte, large] of bandes) { fin += large; fil.push([fin, teinte]); }
  const n = axe => Math.max(1, Math.round(axe / periode));
  const ligne = axe => { const rapports = n(axe); return Array.from({ length: axe }, (_, i) => { const t = (i * rapports / axe) % 1; return (fil.find(f => t < f[0]) ?? fil.at(-1))[1]; }); };
  const chaine = ligne(W), trame = ligne(H), sortie = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) sortie[(y * W + x) * 3 + k] = (chaine[x][k] + trame[y][k]) / 2;
  return { rvb: sortie, w: W, h: H };
}

// Pas d'un motif qui se répète le long des rangées : premier pic net de l'autocorrélation entre mini et maxi
// pixels ; 0 si aucun.
export function pasRepete({ rvb, valide }, w, h, mini, maxi) {
  const clarte = i => Math.sqrt(.2126 * rvb[i * 3] + .7152 * rvb[i * 3 + 1] + .0722 * rvb[i * 3 + 2]);
  let moyenne = 0, c = 0, variance = 0;
  for (let i = 0; i < w * h; i++) if (valide[i]) { moyenne += clarte(i); c++; }
  moyenne /= c;
  for (let i = 0; i < w * h; i++) if (valide[i]) variance += (clarte(i) - moyenne) ** 2 / c;
  const lien = d => {
    let s = 0, q = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x + d < w; x++) { const i = y * w + x; if (valide[i] && valide[i + d]) { s += (clarte(i) - moyenne) * (clarte(i + d) - moyenne); q++; } }
    return q > 100 ? s / q / (variance || 1) : -1;
  };
  const fin = Math.min(maxi, w >> 1), suite = [];
  for (let d = Math.max(3, Math.floor(mini)) - 2; d <= fin + 2; d++) suite.push([d, lien(d)]);
  const pic = suite.find((e, i) => i >= 2 && i < suite.length - 2 && e[1] > .15 && [-2, -1, 1, 2].every(j => e[1] >= suite[i + j][1]));
  return pic ? pic[0] : 0;
}

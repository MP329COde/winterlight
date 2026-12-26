// Les vitres d'une porte ou d'un garde-corps, lues dans la lumière de la photo quand le détoureur ne les a pas vues : vitres fixes de part et d'autre d'une porte
// pleine, ou porte elle-même vitrée. Une vitre est une bande claire et droite, bordée net par un montant sombre. Module pur.
import { aire, cadre, commun, compresser, decompresser } from './masques.mjs';
import { parType } from './vocabulaire.mjs';

const mediane = v => { const t = v.slice().sort((a, b) => a - b); return t.length ? t[t.length >> 1] : NaN; }, centile = (v, q) => { const t = v.slice().sort((a, b) => a - b); return t[Math.min(t.length - 1, Math.floor(q * t.length))]; };
const CACHENT = new Set(['poteau', 'poutre', 'plante en pot', 'sapin décoré', 'guirlande', 'guirlande lumineuse', 'couronne', 'lanterne', 'applique', 'conduit', 'cheminée']);

// Bandes d'un profil où la lumière dépasse le seuil : [[début, fin], …].
export function bandes(profil, seuil, mini) { const r = []; let d = -1; for (let i = 0; i <= profil.length; i++) { const clair = profil[i] > seuil; if (clair && d < 0) d = i; if (!clair && d >= 0) { if (i - d >= mini) r.push([d, i]); d = -1; } } return r; }
// Vitre fixe à côté d'une porte : profil depuis le bord de la porte vers l'extérieur, larg : largeur de la porte, sombre : lumière de la porte.
export function voisine(profil, larg, sombre) {
  const seuil = Math.max(70, 2.2 * sombre), d = profil.findIndex(v => v > seuil); if (d < 0 || d > .25 * larg) return null; const vus = []; let f = d;
  while (f < profil.length) { const v = profil[f]; if (Number.isNaN(v)) return null; if (vus.length > 3 && v < .62 * mediane(vus)) break; vus.push(v); f++; }
  if (f >= profil.length || f - d < .18 * larg || f - d > .75 * larg) return null;
  // Un halo monte et descend en douceur, une vitre commence et s'arrête d'un coup.
  const m = mediane(vus), bord = Math.max(3, Math.round(.05 * larg)), bas = (i, j) => Math.min(...profil.slice(Math.max(0, i), j).filter(v => !Number.isNaN(v))), haut = (i, j) => Math.max(...profil.slice(i, j).filter(v => !Number.isNaN(v)));
  if (!(bas(f, f + bord) < .6 * m && haut(f - bord, f) > .75 * m && haut(d, d + bord) > .75 * m)) return null;
  const dehors = profil.slice(f + bord).filter(v => !Number.isNaN(v)).slice(0, Math.round(.4 * larg)); return { d, f, sure: dehors.length > 2 && m > 2.2 * mediane(dehors) };
}

export function vitragesDePorte(liste, { width: W, height: H, data }) {
  const portes = liste.filter(e => e.type === 'porte'), neufs = [], retires = new Set(); if (!portes.length) return liste;
  const cache = new Uint8Array(W * H); for (const e of liste) if (CACHENT.has(e.type)) decompresser(e.masque).forEach((v, i) => { if (v) cache[i] = 1; });
  const colonne = (x, y0, y1) => { const l = []; for (let y = y0; y < y1; y++) { const i = y * W + x; if (!cache[i]) l.push(.299 * data[3 * i] + .587 * data[3 * i + 1] + .114 * data[3 * i + 2]); } return l.length > (y1 - y0) * .5 ? mediane(l) : NaN; };
  const vitre = (x0, x1, y0, y1, e, plus) => { const b = new Uint8Array(W * H); for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) b.fill(1, y * W + x0, y * W + x1); const masque = compresser(b, W, H); return { type: 'fenêtre', voc: parType('fenêtre'), masque, aire: aire(masque), score: e.score, outil: e.outil, ...plus }; };
  for (const e of portes.sort((a, b) => aire(b.masque) - aire(a.masque))) {
    if (retires.has(e)) continue; const [x0, y0, x1, y1] = cadre(e.masque), l = x1 - x0, h = y1 - y0; if (l < .02 * W || h < .8 * l) continue; // deux battants côte à côte font une porte presque carrée
    const a = Math.round(y0 + .12 * h), b = Math.round(y0 + .6 * h), profil = (u, v) => Array.from({ length: Math.max(0, v - u) }, (_, i) => colonne(u + i, a, b)), dans = profil(x0 + Math.round(.04 * l), x1 - Math.round(.04 * l)).filter(v => !Number.isNaN(v)); if (dans.length < l * .4) continue;
    const montant = centile(dans, .1), seuil = Math.max(60, 1.9 * montant);
    if (montant < 45 && dans.filter(v => v > seuil).length > .55 * dans.length) { // Porte vitrée : ses battants deviennent ses vitres.
      e.type = 'porte vitrée'; e.voc = parType(e.type); for (const p of portes) if (p !== e && commun(p.masque, e.masque) > .8 * aire(p.masque)) retires.add(p);
      const g = x0 + Math.round(.04 * l), v = bandes(profil(g, x1 - Math.round(.04 * l)), seuil, .2 * l); if (v.length > 1) neufs.push(...v.map(([d, f]) => vitre(g + d, g + f, Math.round(y0 + .04 * h), Math.round(y1 - .04 * h), e, { parent: e }))); continue;
    }
    const sombre = mediane(dans); if (sombre > 70 || h < 1.2 * l) continue; const large = Math.round(1.3 * l), marge = Math.round(.04 * l);
    const G = voisine(profil(Math.max(0, x0 - large), x0 + marge).reverse(), l, sombre), D = voisine(profil(x1 - marge, Math.min(W, x1 + large)), l, sombre);
    // Une vitre franche suffit ; une vitre douteuse n'est crue que si l'autre côté en montre une semblable.
    const ok = (v, autre) => v && (v.sure || autre?.sure && Math.abs(Math.log((v.f - v.d) / (autre.f - autre.d))) < .7), plus = { variante: 'latérale' };
    if (ok(G, D)) neufs.push(vitre(x0 + marge - G.f, x0 + marge - G.d, y0, y1, e, plus)); if (ok(D, G)) neufs.push(vitre(x1 - marge + D.d, x1 - marge + D.f, y0, y1, e, plus));
  }
  // La porte vitrée qui réunissait la porte et ses vitres a fait son temps. Une vitre déjà détourée n'est pas doublée ; une rampe vue tout entière dans une vitre fixe est dans la maison.
  const gardes = neufs.filter(n => !liste.some(o => (o.type === 'fenêtre' || o.type === 'porte vitrée' && !portes.some(p => commun(p.masque, o.masque) > .85 * aire(p.masque))) && o !== n.parent && commun(o.masque, n.masque) > .5 * n.aire));
  for (const e of liste) if (e.type === 'garde-corps' && gardes.some(n => n.variante && commun(n.masque, e.masque) > .7 * aire(e.masque))) e.travers = true;
  return [...liste.filter(e => !retires.has(e)), ...gardes];
}

// Part d'un profil de lumière passée en longues zones calmes (plus de .15 hauteur) : une vitre entre deux poteaux en laisse, des barreaux tous les
// dix centimètres non. profil : lumière colonne par colonne, NaN là où un objet passe devant ; haut : hauteur du garde-corps en pixels.
export function partCalme(profil, haut) {
  const vus = profil.map((v, i) => [v, i]).filter(([v]) => !Number.isNaN(v)); if (vus.length < 12) return null; const r = Math.max(1, Math.round(.12 * haut)), plein = profil.slice(); for (let i = 0, k = 0; i < plein.length; i++) if (Number.isNaN(plein[i])) { while (k < vus.length - 1 && vus[k][1] < i) k++; const b = vus[k], a = vus[Math.max(0, k - 1)], t = b[1] === a[1] ? 0 : Math.max(0, Math.min(1, (i - a[1]) / (b[1] - a[1]))); plein[i] = a[0] + (b[0] - a[0]) * t; }
  const ecart = vus.map(([, i]) => Math.abs(plein[i] - mediane(plein.slice(Math.max(0, i - r), i + r + 1)))), seuil = Math.max(3, .25 * centile(ecart, .97)); let calme = 0, suite = 0; for (const e of [...ecart, Infinity]) if (e <= seuil) suite++; else { if (suite >= .15 * haut) calme += suite; suite = 0; }
  return calme / vus.length;
}
// Le garde-corps e est-il en verre ? null s'il est trop petit, trop raide ou trop caché pour le dire.
export function enVerre(e, cache, { width: W, height: H, data }) {
  const bits = decompresser(e.masque), [x0, y0, x1, y1] = cadre(e.masque), r = Math.max(3, Math.round(.25 * (y1 - y0))), haut = [], bas = []; for (let x = x0; x < x1; x++) { let a = Infinity, b = -1; for (let y = y0; y < y1; y++) if (bits[y * W + x]) { if (a > y) a = y; b = y; } haut.push(a); bas.push(b); }
  // Entre deux barreaux, le masque ne garde souvent que la main courante : haut et bas se lisent sur les colonnes voisines.
  const pres = (l, i, s) => mediane(l.slice(Math.max(0, i - r), i + r + 1).sort((a, b) => s * (a - b)).slice(0, Math.max(1, r >> 1))), T = haut.map((_, i) => pres(haut, i, 1)), B = bas.map((_, i) => pres(bas, i, -1)), h = mediane(B.map((b, i) => b - T[i])); if (h < .04 * H || x1 - x0 < 1.3 * h) return null;
  const profil = T.map((t, i) => { if (haut[i] === Infinity) return NaN; const l = []; for (let k = 0; k < 24; k++) { const y = Math.min(H - 1, Math.round(t + (.5 + .35 * k / 23) * (B[i] - t))), j = y * W + x0 + i; if (!cache[j]) l.push(.299 * data[3 * j] + .587 * data[3 * j + 1] + .114 * data[3 * j + 2]); } return l.length >= 15 ? mediane(l) : NaN; });
  const c = partCalme(profil, h); return c === null ? null : c > .25;
}
const DEVANT = new Set([...CACHENT, 'poêle', 'fauteuil de jardin']);
export function gardeCorpsVitres(liste, photo) {
  const l = liste.filter(e => e.type === 'garde-corps' && !(e.variante ?? e.voc?.variante)); if (!l.length) return; const cache = new Uint8Array(photo.width * photo.height); for (const e of liste) if (DEVANT.has(e.type)) decompresser(e.masque).forEach((v, i) => { if (v) cache[i] = 1; });
  for (const e of l) if (enVerre(e, cache, photo)) e.variante = 'verre';
}
// Un garde-corps en verre détouré une seconde fois en partie : le morceau est déjà dans le grand.
export function morceauxDeVerre(liste) {
  const l = liste.filter(e => e.type === 'garde-corps' && (e.variante ?? e.voc?.variante) === 'verre'); return l.filter(e => l.some(o => o !== e && aire(o.masque) > aire(e.masque) && commun(o.masque, e.masque) > .85 * aire(e.masque)));
}

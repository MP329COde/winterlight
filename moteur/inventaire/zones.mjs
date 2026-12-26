// Détection dans une zone recadrée : les lignes du détecteur (coordonnées du recadrage) sont ramenées à la photo entière,
// puis seuls les éléments qui occupent la zone sont gardés. Module pur.
import { aire, commun, compresser, decompresser } from './masques.mjs';

// ligne et tete du détecteur sur le recadrage ; x0, y0 : coin du recadrage dans la photo ; W, H : taille de la photo.
export function ramenerLigne(ligne, tete, { x0, y0, W, H }) {
  const [cw, ch] = tete.taille, fullTete = { ...tete, taille: [W, H] };
  const vue = ligne.vue ? [ligne.vue[0] + x0, ligne.vue[1] + y0, ligne.vue[2] + x0, ligne.vue[3] + y0] : [x0, y0, x0 + cw, y0 + ch];
  const elements = ligne.elements.map(e => {
    const bits = decompresser({ w: cw, h: ch, plages: e.plages }), plein = new Uint8Array(W * H);
    for (let i = 0; i < bits.length; i++) if (bits[i]) { const x = i % cw + x0, y = (i - (i % cw)) / cw + y0; plein[y * W + x] = 1; }
    return { ...e, plages: compresser(plein, W, H).plages };
  });
  return { line: { ...ligne, vue, elements }, tete: fullTete };
}

// Garde les détections dont au moins la moitié de la surface tombe dans la boîte (millièmes).
export function dansBoite(detections, boite, W, H) {
  const [a, b, c, d] = boite.map((v, i) => v * (i % 2 ? H : W) / 1000), bits = new Uint8Array(W * H);
  for (let y = Math.floor(b); y < Math.min(H, Math.ceil(d)); y++) for (let x = Math.floor(a); x < Math.min(W, Math.ceil(c)); x++) bits[y * W + x] = 1;
  const zone = compresser(bits, W, H);
  return detections.filter(t => aire(t.masque) > 0 && commun(t.masque, zone) >= .5 * aire(t.masque));
}

// Une zone n'est examinée que parce que rien ne l'explique : on n'ajoute que ce qui est surtout hors des éléments déjà connus
// (sans quoi une grande fenêtre viendrait doubler celles qu'on a, ou un meuble être compté deux fois).
export function nouveaux(detections, masques) {
  const l = Object.values(masques); if (!l.length) return detections;
  const { w, h } = l[0], connu = new Uint8Array(w * h);
  for (const m of l) for (let i = 0; i < m.plages.length; i += 2) connu.fill(1, m.plages[i], m.plages[i] + m.plages[i + 1]);
  return detections.filter(t => { let n = 0, vu = 0; for (let i = 0; i < t.masque.plages.length; i += 2) for (let k = t.masque.plages[i], f = k + t.masque.plages[i + 1]; k < f; k++) { n++; vu += connu[k]; } return n > 0 && vu < .5 * n; });
}
// Rectangle recadré autour d'une boîte (millièmes), avec une marge.
export function cadreZone(photo, boite, marge = .15) {
  const { width: W, height: H } = photo, [a, b, c, d] = boite.map((v, i) => v * (i % 2 ? H : W) / 1000);
  const mx = (c - a) * marge + 8, my = (d - b) * marge + 8;
  return { x0: Math.max(0, Math.floor(a - mx)), y0: Math.max(0, Math.floor(b - my)), x1: Math.min(W, Math.ceil(c + mx)), y1: Math.min(H, Math.ceil(d + my)), a, b, c, d };
}
// Découpe d'une photo : même format { data, width, height }.
export function decouper(photo, { x0, y0, x1, y1 }) {
  const { data, width: W } = photo, w = x1 - x0, h = y1 - y0, r = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) r.set(data.subarray(3 * ((y + y0) * W + x0), 3 * ((y + y0) * W + x0 + w)), 3 * y * w);
  return { data: r, width: w, height: h };
}

// Zones à examiner : une zone de plus de 0,5 % est gardée telle quelle si elle fait moins d'un quart de l'image ; sinon elle est
// découpée en 3 × 3 cases, dont on garde celles où au moins un cinquième des pixels n'est expliqué et où le vide pèse au moins 0,5 % de l'image.
// Au plus 8 zones, les plus inexpliquées d'abord. Chaque case fait au plus 1/9 de l'image. Module pur.
export function zonesAExaminer(inexplique, masques, W, H, { max = 8 } = {}) {
  const explique = new Uint8Array(W * H);
  for (const m of Object.values(masques)) for (let i = 0; i < m.plages.length; i += 2) explique.fill(1, m.plages[i], m.plages[i] + m.plages[i + 1]);
  const compte = (x0, y0, x1, y1) => { let n = 0, vide = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { n++; if (!explique[y * W + x]) vide++; } return { n, vide }; };
  const milli = (x, y) => [Math.round(x * 1000 / W * 10) / 10, Math.round(y * 1000 / H * 10) / 10];
  const cases = [];
  for (const z of inexplique.filter(z => z.part > .5)) {
    const [a, b, c, d] = z.boite.map((v, i) => Math.round(v * (i % 2 ? H : W) / 1000)), x0 = Math.max(0, a), y0 = Math.max(0, b), x1 = Math.min(W, c), y1 = Math.min(H, d);
    if ((x1 - x0) * (y1 - y0) < .25 * W * H) { cases.push({ boite: z.boite, vide: compte(x0, y0, x1, y1).vide }); continue; }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const u0 = x0 + Math.round((x1 - x0) * i / 3), u1 = x0 + Math.round((x1 - x0) * (i + 1) / 3), v0 = y0 + Math.round((y1 - y0) * j / 3), v1 = y0 + Math.round((y1 - y0) * (j + 1) / 3);
      const { n, vide } = compte(u0, v0, u1, v1); if (n && vide >= .2 * n && vide >= .005 * W * H) cases.push({ boite: [...milli(u0, v0), ...milli(u1, v1)], vide });
    }
  }
  return cases.sort((p, q) => q.vide - p.vide).slice(0, max).map((c, i) => ({ id: `zone-${i + 1}`, boite: c.boite }));
}

// Ce que les fenêtres montrent du dehors, mesuré sur la photo : teintes du ciel, de la neige et des arbres, densité du bois et hauteur de ses cimes.
// La forêt est un seul modèle non éclairé, qui montre ces teintes telles quelles (comme la voûte du ciel). Module pur.
// Positions en unités de caméra, converties en mètres par m.
import { avantAffichage } from './ciel.mjs';

// Une vitre qui ne montre que le ciel est presque uniformément claire ; des arbres y laissent au moins un quart de tons plus sombres.
export function texturee(photo, masque) {
  const g = []; for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i += 3) g.push(.3 * photo.data[3 * i] + .59 * photo.data[3 * i + 1] + .11 * photo.data[3 * i + 2]);
  if (g.length < 50) return false; g.sort((a, b) => a - b); const clair = g[Math.floor(g.length * .9)]; return g.filter(v => v < .8 * clair).length > .25 * g.length;
}

const lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2];
const centile = (l, q) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))];
const teinte = l => [0, 1, 2].map(k => centile(l.map(c => c[k]), .5));
export const melange = (a, b, t) => a.map((v, k) => Math.round(v + (b[k] - v) * t));

// Le dehors vu par les vitres : ses pixels sont froids ou neutres (le bois des croisillons et la pièce sont chauds).
// null sans fenêtre, ou quand ce qu'elles montrent n'est pas un jour clair.
export function mesurerVitres(inventaire, photo) {
  if (!photo || !inventaire) return null; const W = photo.width, d = photo.data, vus = new Set(), vitres = [];
  for (const e of inventaire.elements) {
    const m = inventaire.masques[e.id]; if (e.type !== 'fenêtre' || e.vu_par_vitre || !m) continue;
    let x0 = W, x1 = 0; const y0 = Math.floor(m.plages[0] / W), y1 = Math.floor((m.plages.at(-2) + m.plages.at(-1) - 1) / W), pts = [];
    for (let k = 0; k < m.plages.length; k += 2) for (let i = m.plages[k]; i < m.plages[k] + m.plages[k + 1]; i++) {
      const x = i % W; x0 = Math.min(x0, x); x1 = Math.max(x1, x); if (i % 3 || vus.has(i)) continue; vus.add(i);
      const c = [d[3 * i], d[3 * i + 1], d[3 * i + 2]]; if (c[2] >= c[0] - 4) pts.push({ x, y: (i - x) / W, t: (((i - x) / W) - y0) / Math.max(1, y1 - y0), c, L: lum(c) });
    }
    if (pts.length > 50) vitres.push({ x0, x1, y0, y1, pts });
  }
  const tous = vitres.flatMap(v => v.pts); if (tous.length < 200) return null;
  const blanc = centile(tous.map(p => p.L), .92); if (blanc < 100) return null;
  const clairs = tous.filter(p => p.L >= .8 * blanc), sombres = tous.filter(p => p.L < .75 * blanc), bande = (a, b) => { const l = clairs.filter(p => p.t >= a && p.t <= b); return teinte((l.length > 20 ? l : clairs).map(p => p.c)); };
  const ciel = bande(0, .3), neige = bande(.7, 1), densite = sombres.length / tous.length;
  return { ciel, neige, arbre: sombres.length ? teinte(sombres.map(p => p.c)) : ciel, densite: Math.round(densite * 1000) / 1000, hiver: neige[2] >= neige[0] && lum(neige) >= 130, vitres };
}

// Rangées du bas et du haut du bois dans une vitre : une ligne est boisée quand au moins un sixième de ses pixels sont sombres.
export function lisieres(vitre, blanc) {
  const pas = Math.max(3, Math.round((vitre.y1 - vitre.y0) / 40)), l = new Map();
  for (const p of vitre.pts) { const k = Math.floor((p.y - vitre.y0) / pas), r = l.get(k) ?? [0, 0]; r[0] += p.L < .75 * blanc ? 1 : 0; r[1]++; l.set(k, r); }
  const boisees = [...l].filter(([, [n, t]]) => t > 3 && n / t > 1 / 6).map(([k]) => k);
  return boisees.length ? { haut: vitre.y0 + Math.min(...boisees) * pas, bas: vitre.y0 + (Math.max(...boisees) + 1) * pas } : null;
}

// Un sapin à étages, très léger (une centaine de triangles) : sombre : [triangles], neige : coiffe de chaque étage.
export function etages({ x, y, z, l, h, graine = 1 }, neige = true, n = 8) {
  const alea = v => Math.abs(Math.sin(graine * 12.9898 + v * 78.233) * 43758.5453) % 1, sombre = [], blanc = [];
  for (let i = 0; i < n; i++) {
    const t = i / n, bas = y + h * (.08 + .86 * t), haut = Math.min(y + h, bas + h * (.26 - .12 * t) * 8 / n), r = l / 2 * (1 - t) ** .8 + l * .04, P = 11;
    const rang = Array.from({ length: P }, (_, k) => { const a = (k + alea(i * 17)) * 2 * Math.PI / P, q = r * (k % 2 ? .5 + .2 * alea(i * 31 + k) : .85 + .3 * alea(i * 7 + k)); return [x + Math.cos(a) * q, bas - h * .03 * alea(k + i * 3), z + Math.sin(a) * q]; });
    for (let k = 0; k < P; k++) {
      const a = rang[k], b = rang[(k + 1) % P], s = [x, haut, z]; sombre.push([s, a, b]);
      // La neige coiffe le dessus de l'étage, à peine en avant de ses aiguilles.
      if (neige && alea(i * 13 + k * 5) > .35) { const vers = p => { const q = .55 + .4 * alea(i * 3 + k); return [x + (p[0] - x) * q, haut + (p[1] - haut) * q * .95 + h * .006, z + (p[2] - z) * q]; }; blanc.push([[x, haut + h * .008, z], vers(a), vers(b)]); }
    }
  }
  return { sombre, neige: blanc };
}

// La couleur à donner à une matière non éclairée pour que l'écran montre celle de la photo.
export function afficher(couleur, { pose = 1, contraste = .9, chaleur = 0 } = {}) {
  const srgb = v => 255 * (v <= .0031308 ? 12.92 * Math.max(0, v) : 1.055 * Math.min(1, v) ** (1 / 2.4) - .055);
  return avantAffichage(contraste, chaleur)(couleur).map(v => Math.round(srgb(v / pose)));
}

// Nuancier en une image : chaque groupe de triangles lit sa case. La teinte voulue à l'écran est corrigée de l'affichage et de l'exposition.
export function nuancier(groupes, { exposure: pose = 1, contrast: contraste = .9, colorTemperature: chaleur = 0 } = {}) {
  const C = 8, w = C * groupes.length, data = new Uint8Array(w * C * 3), triangles = [], uv = [];
  groupes.forEach(({ couleur, triangles: t }, k) => {
    const c = afficher(couleur, { pose, contraste, chaleur });
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) data.set(c, 3 * (y * w + k * C + x));
    const u = [(k + .5) / groupes.length, .5]; for (const tri of t) { triangles.push(tri); uv.push([u, u, u]); }
  });
  return { couleur: [255, 255, 255], triangles, uv, lueur: { data, w, h: C } };
}

// Les teintes d'un sapin givré à la distance donnée (rang 0 : devant, 2 : au fond, plus voilé par l'air).
const habits = (vu, voile) => ({ sombre: melange(melange(vu.arbre, [0, 0, 0], .15), vu.ciel, voile), clair: melange(vu.arbre, vu.ciel, voile), neige: melange(melange(vu.neige, vu.arbre, .2), vu.ciel, voile) });

// Le ciel vu par les vitres, pour celui de l'application : un peu plus soutenu en haut qu'à l'horizon.
export function cielVitres(vu, { exposure: pose = 1, contrast = .9, colorTemperature = 0 } = {}) {
  const t = c => '#' + afficher(c, { pose, contraste: contrast, chaleur: colorTemperature }).map(v => v.toString(16).padStart(2, '0')).join('');
  return { zenithColor: t(melange(vu.ciel, vu.arbre, .2)), horizonColor: t(vu.ciel), glowColor: '#000000' };
}

// Un arbre reconnu derrière une vitre, redessiné aux teintes mesurées (l'application n'a pas de sapin pâle).
export function arbreVitre(volume, vu, reglages, graine = 1) {
  // Des étages serrés : au travers d'une vitre, un sapin enneigé est finement moucheté, pas fait de grands aplats.
  const f = etages({ ...volume, graine }, vu.hiver, 14), c = habits(vu, .05);
  return nuancier([{ couleur: c.sombre, triangles: f.sombre }, ...(f.neige.length ? [{ couleur: c.neige, triangles: f.neige }] : [])], reglages);
}

// Le bois et la neige derrière les vitres : trois rangs de sapins dans les directions que les baies laissent voir, des pieds à la lisière mesurée.
// devant : [x, z] des arbres déjà posés un par un, que le bois ne doit pas cacher. terre : il manque un sol au-dehors.
export function foretDehors({ objets, inventaire, photo, vue, metre: m, vu, devant = [], terre = true, reglages }) {
  if (!vu || !vue) return null; const PI = Math.PI, baies = [], hauts = [], niveau = .03 / m; // juste au-dessus du sol opaque du studio, qui le cacherait
  for (const o of objets) {
    if (o.type !== 'fenêtre' || o.parent || !o.contour || !o.plan?.valeur || !inventaire.masques[o.id] || !texturee(photo, inventaire.masques[o.id])) continue;
    const { axe, valeur } = o.plan, u = o.contour.map(p => p[0]), angle = v => axe === 0 ? Math.atan2(valeur, -v) : Math.atan2(v, -valeur), a = angle(Math.min(...u)), b = angle(Math.max(...u));
    // Une baie dans le dos de la caméra ne se voit pas.
    if (Math.abs(a - b) < PI && Math.max(Math.abs(a), Math.abs(b)) < 1.45) baies.push({ a: Math.min(a, b) - .02, b: Math.max(a, b) + .02, axe, valeur });
  }
  if (!baies.length) return null;
  const blanc = lum(vu.neige), pente = (x, y) => { const r = vue.rayon(x, y); return r[1] / Math.hypot(r[0], r[2]); };
  for (const v of vu.vitres) { const l = lisieres(v, blanc); if (l) hauts.push(pente((v.x0 + v.x1) / 2, l.haut)); }
  const cime = hauts.length ? Math.max(.03, centile(hauts, .5)) : .15;
  const arcs = []; for (const q of [...baies].sort((p, r) => p.a - r.a)) { const d = arcs.at(-1); if (d && q.a <= d[1]) d[1] = Math.max(d[1], q.b); else arcs.push([q.a, q.b]); }
  // Distance horizontale du mur percé dans la direction t.
  const mur = t => Math.min(...baies.filter(q => t >= q.a - .05 && t <= q.b + .05).map(q => Math.abs(q.valeur / (q.axe === 0 ? Math.sin(t) : Math.cos(t)))), 60 / m);
  const groupes = [], span = arcs.reduce((s, [a, b]) => s + b - a, 0), alea = v => Math.abs(Math.sin(v * 12.9898) * 43758.5453) % 1; let n = 0;
  [[1, .7, 0], [1.3, .95, .2], [1.7, 1.2, .42]].forEach(([recul, part, voile], rang) => {
    const c = habits(vu, voile), sombre = [], clair = [], neige = [];
    for (const [a, b] of arcs) {
      for (let t = a; t < b && n < 40 + rang * 45;) {
        let d = Math.min(120 / m, (mur(t) + 9 / m) * recul), h = Math.max(1.6 / m, (1 + cime * d - niveau) * part * (.7 + .45 * alea(n + 7 * rang + 1))), l = h * (.42 + .14 * alea(n + 3));
        const pas = Math.max(span / 36, l / d * Math.max(.45, 1.15 - vu.densite)), q = t + pas * (.3 * alea(n + 5) + .2 * rang);
        // Devant un arbre reconnu, le sapin recule derrière lui en grandissant d'autant : il garde la même place sur l'image.
        const loin = Math.max(0, ...devant.filter(([x, z]) => Math.abs(Math.atan2(x, -z) - q) < .02 + l / d / 2).map(([x, z]) => Math.hypot(x, z) + l / 2 + (1 + 2 * rang) / m));
        if (loin > d) { const k = loin / d; d = loin; h *= k; l *= k; }
        const f = etages({ x: Math.sin(q) * d, y: niveau, z: -Math.cos(q) * d, l, h, graine: n + 2 }, vu.hiver);
        (n % 2 ? clair : sombre).push(...f.sombre); neige.push(...f.neige); n++; t += pas;
      }
    }
    for (const [couleur, triangles] of [[c.sombre, sombre], [c.clair, clair], [c.neige, neige]]) if (triangles.length) groupes.push({ couleur, triangles });
  });
  if (terre && vu.hiver) {
    // La neige au sol, du pied du mur jusqu'à l'horizon, plus pâle au loin.
    const bandes = [[melange(vu.neige, vu.arbre, .05), 0, 14 / m], [melange(vu.neige, vu.ciel, .3), 14 / m, 45 / m], [melange(vu.neige, vu.ciel, .65), 45 / m, 170 / m]];
    for (const [couleur, d0, d1] of bandes) {
      const triangles = [];
      for (const [a, b] of arcs) { const k = Math.max(1, Math.ceil((b - a) / .08)); for (let i = 0; i < k; i++) { const p = [a + (b - a) * i / k, a + (b - a) * (i + 1) / k].map(t => { const s = mur(t) * 1.03; return [s + d0, Math.max(s + d1, s + d0)].map(d => [Math.sin(t) * d, niveau, -Math.cos(t) * d]); }); triangles.push([p[0][0], p[1][0], p[0][1]], [p[0][1], p[1][0], p[1][1]]); } }
      groupes.push({ couleur, triangles });
    }
  }
  return { piece: nuancier(groupes, reglages), arbres: n };
}

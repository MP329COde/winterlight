// Ce que la photo ne montre qu'en partie dans une pièce : le plancher d'une mezzanine vue d'en bas, et un pan de pierre (manteau de cheminée).
import { prisme } from './contours.mjs';
import { couche, rgb, surMur } from './interieur.mjs';
import { mediane } from './nuage.mjs';
import { moellons } from './moellons.mjs';
import { pave, poser } from './formes.mjs';

// Les lames et rondins d'un mur dépassent son plan d'une dizaine de centimètres : un pan de pierre posé contre lui passe devant.
const RELIEF = .12;

const q = (l, t) => l[Math.min(l.length - 1, Math.floor(l.length * t))];

// Des garde-corps horizontaux bien au-dessus du sol, sans plancher sous eux : la mezzanine va de leur ligne jusqu'au mur du fond.
export function plancherDeMezzanine(objets, { etendue, metre }) {
  const lignes = objets.filter(o => o.type === 'garde-corps' && o.ligne?.plan?.axe === 2 && !o.ligne.rampe && o.ligne.points.every(p => Math.abs(p[1] - o.ligne.points[0][1]) < .08 * metre) && o.ligne.points[0][1] > 1.6 * metre);
  if (!lignes.length) return null; const y = mediane(lignes.map(o => o.ligne.points[0][1])), de = lignes.filter(o => Math.abs(o.ligne.points[0][1] - y) < .35 * metre), x = de.flatMap(o => o.ligne.points.map(p => p[0]));
  let a = Math.min(...x), b = Math.max(...x); if (b - a < 1.2 * metre) return null; if (a - etendue[0][0] < .9 * metre) a = etendue[0][0]; if (etendue[0][1] - b < .9 * metre) b = etendue[0][1];
  const avant = Math.max(...de.map(o => o.ligne.plan.valeur)), fond = etendue[2][0]; if (avant - fond < .4 * metre) return null;
  const couvre = o => o.dalle && ['plafond', 'mezzanine', 'balcon'].includes(o.type) && Math.abs(o.dalle.y - y) < .4 * metre && (c => Math.min(b, Math.max(...c.map(p => p[0]))) - Math.max(a, Math.min(...c.map(p => p[0]))) > (b - a) * .5 && Math.max(...c.map(p => p[1])) > -avant + .2 * metre && Math.min(...c.map(p => p[1])) < -avant + .5 * metre)(o.dalle.contour);
  if (objets.some(couvre)) return null;
  // Un sapin plus haut que le plancher ne le traverse pas : la rive s'échancre autour de sa ramure, sinon elle lui coupe la tête.
  const creux = objets.filter(o => o.type === 'sapin décoré' && o.volume && o.volume.y + o.volume.h > y).map(({ volume: v }) => { const r = Math.max(v.l, v.p) / 2 * Math.max(.2, 1 - (y - .2 * metre - v.y) / v.h) + .05 * metre; return { x0: Math.max(a + .05, v.x - r), x1: Math.min(b - .05, v.x + r), z: Math.max(fond + .2 * metre, v.z - r) }; }).filter(c => c.x1 > c.x0 && c.z < avant).sort((p, r) => p.x0 - r.x0).filter((c, i, l) => !i || c.x0 > l[i - 1].x1 + .02);
  const contour = [[a, -avant], ...creux.flatMap(c => [[c.x0, -avant], [c.x0, -c.z], [c.x1, -c.z], [c.x1, -avant]]), [b, -avant], [b, -fond], [a, -fond]], ep = .2 * metre;
  return { id: 'mezzanine-deduite', type: 'mezzanine', deduit: true, plan: { axe: 1, valeur: y }, dalle: { contour, y, epaisseur: ep }, pieces: [{ couleur: de[0].pieces[0].couleur, rugosite: .7, triangles: couche(contour, y - ep, ep) }] };
}

// Le recul du pan derrière un foyer s'arrête devant le premier mur, de même sens, qui couvre le foyer et se trouve sur son chemin (le pan reste à son épaisseur devant lui).
function limiteMur(objets, axe, c, sens, depart, metre) {
  let fin = Infinity;
  for (const o of objets) { const m = o.type === 'mur' && (o.paroi ?? o.panneau); if (!m || m.axe !== axe || Math.sign(m.valeur) !== sens) continue; const l = o.paroi ? o.paroi.long : o.panneau.contour.map(p => p[0]); if (c < Math.min(...l) || c > Math.max(...l)) continue; const v = Math.abs(m.valeur); if (v > depart && v - RELIEF * metre < fin) fin = v - RELIEF * metre; }
  return fin;
}

// Un « muret » vu dans la pièce est un parement de pierre : un pan plein qui passe derrière le foyer qu'il porte, et descend alors jusqu'au sol.
// Il passe devant les murs presque à la même profondeur ; les morceaux d'un même manteau (au-dessus d'une mezzanine) prennent son plan et le prolongent.
export function panDePierre(e, { nuage, objets, metre }) {
  const P = nuage.points(e.id); if (P.length < 20) return null;
  const tri = k => P.map(p => p[k]).sort((a, b) => a - b), x = tri(0), y = tri(1), z = tri(2), etale = l => q(l, .9) - q(l, .1), axe = etale(z) <= etale(x) * 1.2 ? 2 : 0, k = 2 - axe, n = axe === 2 ? z : x, u = axe === 2 ? x : z;
  let valeur = q(n, .5), bas = q(y, .03) < .7 * metre ? 0 : q(y, .03); const a = q(u, .03), b = q(u, .97), haut = q(y, .97), dessus = (c, d) => Math.min(b, d) - Math.max(a, c) > Math.min(b - a, d - c) * .5;
  for (const f of objets) { const v = f.volume; if (!v || !['cheminée', 'poêle'].includes(f.type)) continue; const c = axe === 2 ? v.x : v.z, d = axe === 2 ? v.z : v.x; if (c > a && c < b) { const arriere = d + Math.sign(d || -1) * v.p / 2, limite = limiteMur(objets, axe, c, Math.sign(d || -1), Math.abs(valeur), metre), cible = Math.min(Math.abs(arriere), limite); if (limite >= Math.abs(arriere)) bas = 0; if (cible > Math.abs(valeur)) valeur = Math.sign(d || -1) * cible; } }
  // Bas et au sol, avec de la profondeur : c'est une âtre ou un socle de pierre, un bloc maçonné dessus et devant.
  if (bas === 0 && haut > .12 * metre && haut < .8 * metre) return socle(e, { x: [q(x, .03), q(x, .97)], z: [q(z, .03), q(z, .97)], haut, metre });
  if (b - a < .5 * metre || haut - bas < .8 * metre) return null;
  const long = o => o.panneau ? o.panneau.contour.map(p => p[0]) : o.paroi.long, sous = objets.find(o => o.pierre && o.panneau.axe === axe && dessus(Math.min(...long(o)), Math.max(...long(o))));
  if (sous) { valeur = sous.panneau.valeur; const sommet = Math.max(...sous.panneau.contour.map(p => p[1])); if (bas > sommet) bas = sommet; }
  else for (const o of objets) { const m = o.type === 'mur' && (o.paroi ?? o.panneau); if (m && m.axe === axe && Math.abs(m.valeur - valeur) < .3 * metre && dessus(Math.min(...long(o)), Math.max(...long(o)))) valeur = Math.sign(valeur || -1) * Math.min(Math.abs(valeur), Math.abs(m.valeur) - RELIEF * metre); }
  const contour = [[a, bas], [b, bas], [b, haut], [a, haut]], ep = .08 * metre;
  return { id: e.id, type: 'mur', pierre: true, plan: { axe, valeur }, panneau: { axe, valeur, contour, epaisseur: ep }, pieces: [{ couleur: rgb(e.couleur).map(v => Math.round(v * .7)), rugosite: .95, triangles: surMur(prisme(contour, ep), axe, valeur + (axe === 2 ? -1 : Math.sign(valeur || 1)) * ep / 2) },
    ...moellons({ o: axe === 2 ? [a, bas, valeur] : [valeur, bas, a], u: axe === 2 ? [1, 0, 0] : [0, 0, 1], v: [0, 1, 0], n: axe === 2 ? [0, 0, -Math.sign(valeur || -1)] : [-Math.sign(valeur || -1), 0, 0], L: b - a, H: haut - bas, couleur: rgb(e.couleur), graine: Math.round((e.boite?.[0] ?? 0) + (e.boite?.[3] ?? 1)), unite: metre })] };
}

// Socle de pierre posé au sol : un noyau sombre, des moellons sur le dessus, la face avant et le côté qui regarde la pièce.
export function socle(e, { x: [a, b], z: [c, d], haut, metre }) {
  if (b - a < .4 * metre || d - c < .25 * metre) return null;
  const col = rgb(e.couleur), graine = Math.round(e.boite[0] + e.boite[3]), cote = a + b < 0 ? 1 : -1, commun = { couleur: col, unite: metre };
  return { id: e.id, type: 'muret', deduit: false, volume: { x: (a + b) / 2, y: 0, z: (c + d) / 2, l: b - a, h: haut, p: d - c, lacet: 0, fixe: true }, pieces: [
    { couleur: col.map(v => Math.round(v * .7)), rugosite: .95, triangles: poser(pave(b - a, haut, d - c), { position: [(a + b) / 2, 0, (c + d) / 2] }) },
    ...moellons({ ...commun, o: [a, haut, d], u: [1, 0, 0], v: [0, 0, -1], n: [0, 1, 0], L: b - a, H: d - c, graine }),
    ...moellons({ ...commun, o: [a, 0, d], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], L: b - a, H: haut, graine: graine + 1 }),
    ...moellons({ ...commun, o: [cote > 0 ? b : a, 0, c], u: [0, 0, 1], v: [0, 1, 0], n: [cote, 0, 0], L: d - c, H: haut, graine: graine + 2 })] };
}

// De la surface construite à sa matière : ce que la photo en montre, redressé, puis recréé (textures/), et posé sur l'objet en vraies lames ou en peau fine.
import { mesurerAssises } from './assises.mjs';
import { cadre, compresser, decompresser } from '../inventaire/masques.mjs';
import { extraireMatiere } from '../textures/index.mjs';
import { retirerEclairage } from '../textures/eclairage.mjs';
import { pasRepete } from '../textures/motif.mjs';
import { redresser } from '../textures/redresser.mjs';

const scal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unite = a => { const L = Math.hypot(...a) || 1; return a.map(v => v / L); };
// Une lame de bois mesure de 5 à 30 cm ; au-delà, ce sont des poteaux ou des ombres. Un toit garde ses nervures ou sa neige.
const PAS = [.05, .3], SANS = new Set(['verre', 'végétal', 'neige', 'glace']), PLATS = new Set(['mur', 'sol', 'plafond', 'tapis', 'terrasse', 'porche', 'balcon', 'mezzanine', 'ponton', 'toit']);

// Plan d'une surface dans le repère de la caméra : { origine, u, v }, et dedans(point) : le point est-il dans son contour ? null si elle n'est pas plane.
export function planDe(o) {
  const mur = o.panneau ?? o.paroi;
  if (mur) {
    const { axe, valeur } = mur, c = mur.contour ?? [[mur.long[0], mur.vert[0]], [mur.long[1], mur.vert[0]], [mur.long[1], mur.vert[1]], [mur.long[0], mur.vert[1]]], k = axe === 0 ? 2 : 0;
    return { origine: axe === 0 ? [valeur, -1, 0] : [0, -1, valeur], u: axe === 0 ? [0, 0, valeur < 0 ? -1 : 1] : [1, 0, 0], v: [0, 1, 0], dedans: p => dans(c, p[k], p[1] + 1) };
  }
  if (o.dalle) return { origine: [0, o.dalle.y - 1, 0], u: [1, 0, 0], v: [0, 0, -1], dedans: p => dans(o.dalle.contour, p[0], -p[2]) };
  if (o.pan) {
    const q = o.pan.points.map(([x, y, z]) => [x, y - 1, z]); let n = [0, 0, 0]; q.forEach((a, i) => { const b = q[(i + 1) % q.length]; n = n.map((v, k) => v + croix(a, b)[k]); }); n = unite(n); if (n[1] < 0) n = n.map(v => -v); if (n[1] > .995) return null;
    const v = unite([0, 1, 0].map((e, k) => e - n[k] * n[1])), u = croix(v, n), plat = p => [scal(p, u), scal(p, v)], c = q.map(plat); return { origine: q[0], u, v, dedans: p => dans(c, ...plat(p)) };
  }
  return null;
}
function dans(c, x, y) { let r = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if ((c[i][1] > y) !== (c[j][1] > y) && x < (c[j][0] - c[i][0]) * (y - c[i][1]) / (c[j][1] - c[i][1]) + c[i][0]) r = !r; return r; }

// Ce que la photo montre de chaque surface plane construite : les pixels de son élément (ou de la maison, pour une façade déduite) que rien ne cache.
// Rend [{ o, plan, masque, part }] : part de la photo, en %.
export function surfacesVues(objets, inventaire, vue) {
  const els = [...inventaire.elements].sort((a, b) => b.aire - a.aire), tete = inventaire.masques[els[0]?.id]; if (!tete) return []; const { w, h } = tete, carte = new Int16Array(w * h).fill(-1);
  els.forEach((e, k) => { const { plages } = inventaire.masques[e.id]; for (let i = 0; i < plages.length; i += 2) carte.fill(k, plages[i], plages[i] + plages[i + 1]); });
  const lots = objets.filter(o => PLATS.has(o.type)).map(o => ({ o, plan: planDe(o) })).filter(l => l.plan), murs = lots.filter(l => l.o.type === 'mur' && !l.o.pierre), propres = new Map(lots.filter(l => (l.o.type !== 'mur' || l.o.pierre) && inventaire.masques[l.o.id]).map(l => [l.o.id, l])), bits = new Map(lots.map(l => [l, new Uint8Array(w * h)])), n = new Map();
  const toucher = (l, r) => { const { origine, u, v, dedans } = l.plan, m = croix(u, v), t = scal(origine, m) / scal(r, m); return t > 0 && dedans(r.map(x => x * t)) ? t : Infinity; };
  for (let i = 0; i < carte.length; i++) {
    const e = els[carte[i]]; if (!e) continue; let l = propres.get(e.id);
    if (!l && (e.type === 'mur' || e.type === 'maison')) { const x = i % w, r = vue.rayon(x + .5, (i - x) / w + .5); let min = Infinity; for (const q of murs) { const t = toucher(q, r); if (t < min) { min = t; l = q; } } }
    if (l) { bits.get(l)[i] = 1; n.set(l, (n.get(l) ?? 0) + 1); }
  }
  return lots.filter(l => n.get(l) > 200).map(l => ({ ...l, masque: compresser(bits.get(l), w, h), part: n.get(l) / (w * h) * 100 })).sort((a, b) => b.part - a.part);
}

// Réponses de l'assistant → Map id → { matiere, sens, source }. Seule une réponse unanime compte ; un sens incertain suit la plus grande surface de même matière.
// calcul : ce que la couleur dit seule (avisCalcul). Un sol, un mur ou un plafond qu'elle lit en bois n'est pas une étoffe : l'assistant a vu le tapis ou le siège posé devant.
export function avisDe(objets, reponses = [], calcul = new Map()) {
  const type = new Map(objets.map(o => [o.id, o.type])), etoffe = r => r.sujet === 'matière' && SOUPLES.has(r.valeur) && type.get(r.id) !== 'tapis' && PLATS.has(type.get(r.id)) && calcul.get(r.id)?.matiere === 'bois';
  reponses = reponses.filter(r => !etoffe(r));
  // Un sol d'étoffe sous des murs et un plafond de bois est un plancher mal lu (un textile posé dessus est un « tapis », à part) : la réponse est écartée.
  const bati = [...calcul].filter(([id]) => ['mur', 'plafond'].includes(type.get(id))), boise = bati.length >= 3 && bati.filter(([, a]) => a.matiere === 'bois').length * 3 >= bati.length * 2;
  if (boise) reponses = reponses.filter(r => !(r.sujet === 'matière' && SOUPLES.has(r.valeur) && type.get(r.id) === 'sol'));
  // Entre étoffe et laine, l'assistant ne tranche pas sur un plaid : dit « tissu », il y ferait tisser des carreaux ; le plaid garde sa maille.
  reponses = reponses.filter(r => !(r.sujet === 'matière' && r.valeur === 'tissu' && type.get(r.id) === 'plaid'));
  const m = new Map(), sur = r => r.valeur && r.voix === r.essais; for (const r of reponses) if (r.sujet === 'matière' && sur(r)) m.set(r.id, { matiere: r.valeur, source: 'assistant' });
  if (boise) for (const o of objets) if (o.type === 'sol' && !m.has(o.id)) m.set(o.id, { matiere: 'bois', source: 'déduit du bâti' });
  // Une majorité ne suffit que si une surface voisine du même genre a donné la même réponse sans hésiter.
  const genre = new Map(objets.map(o => [o.id, o.type])); for (const r of reponses) if (r.sujet === 'matière' && r.valeur && !sur(r) && [...m].some(([id, a]) => a.matiere === r.valeur && genre.get(id) === genre.get(r.id) && a.source === 'assistant')) m.set(r.id, { matiere: r.valeur, source: 'assistant, par voisinage' });
  const murs = objets.filter(o => o.type === 'mur'), sens = new Map(reponses.filter(r => r.sujet === 'sens' && sur(r)).map(r => [r.id, r.valeur])), premier = sens.values().next().value;
  for (const [id, a] of m) if (a.matiere === 'bois' && murs.some(o => o.id === id)) { const s = sens.get(id) ?? premier; if (s) a.sens = s; }
  // Une maison en rondins l'est sur tous ses murs couchés : une seule réponse unanime suffit.
  // Des rondins épaississent le mur de dix centimètres : ce profil ne passe qu'aux murs que l'IA a vus eux-mêmes couchés, jamais à un mur qu'elle a vu debout.
  if (reponses.some(r => r.sujet === 'profil' && sur(r) && r.valeur === 'rondins')) for (const [id, a] of m) if (a.sens === 'horizontal' && sens.get(id) === 'horizontal') a.profil = 'rondins'; return m;
}

// Sans assistant, la couleur seule tranche, quand elle le peut : matiere() est la règle de sortie/scene.mjs.
export function avisCalcul(objets, matiere, dedans) {
  const m = new Map(); for (const o of objets) { if (o.pierre) { m.set(o.id, { matiere: 'pierre', source: 'inventaire' }); continue; } const c = o.pieces?.[0]?.couleur; if (!c || !PLATS.has(o.type)) continue; const t = o.type === 'tapis' ? 'laine' : matiere(o.type, c, dedans)[0] === 'planks' ? 'bois' : null; if (t) m.set(o.id, { matiere: t, source: 'calcul' }); } return m;
}

// avis : Map id → { matiere, sens }, réponses unanimes de l'assistant ou déduction du calcul. metre : mètres par unité. Pose o.carte sur les objets.
// Rend [{ id, matiere, raison, confiance }].
// Une façade reconstruite d'un seul tenant peut réunir deux bardages, l'un noir, l'autre clair : les mêler donnerait un damier.
// On garde la clarté la plus répandue, à un facteur deux près de part et d'autre ; un mur simplement éclairé d'un côté reste entier.
export function dominante(masque, photo, cote = 8) {
  const { w, h } = masque, bits = decompresser(masque), W = Math.ceil(w / cote), s = new Float64Array(W * Math.ceil(h / cote)), n = new Uint32Array(s.length), ou = i => Math.floor(Math.floor(i / w) / cote) * W + Math.floor(i % w / cote);
  for (let i = 0; i < bits.length; i++) if (bits[i]) { const c = ou(i); s[c] += .3 * photo.data[3 * i] + .59 * photo.data[3 * i + 1] + .11 * photo.data[3 * i + 2]; n[c]++; }
  const l = [...n.keys()].filter(c => n[c]).map(c => ({ c, n: n[c], v: Math.log2((s[c] / n[c] / 255) ** 2.2 + .004) })), tout = l.reduce((t, x) => t + x.n, 0); if (!tout) return { masque, part: 0 };
  let mieux = null; for (let v = -8; v <= 0; v += .25) { const t = l.reduce((a, x) => a + (Math.abs(x.v - v) <= 1 ? x.n : 0), 0); if (!mieux || t > mieux.t) mieux = { v, t }; }
  const part = l.reduce((a, x) => a + (Math.abs(x.v - mieux.v) <= 1.5 ? x.n : 0), 0) / tout; if (part > .8) return { masque, part: 1 }; const garde = new Set(l.filter(x => Math.abs(x.v - mieux.v) <= 1.5).map(x => x.c)); for (let i = 0; i < bits.length; i++) if (bits[i] && !garde.has(ou(i))) bits[i] = 0; return { masque: compresser(bits, w, h), part };
}
// Une maison en rondins l'est sur tous ses murs couchés : un seul mur reconnu sur la photo vaut pour les autres, à son pas.
// trouves : [{ o, pas }] ; pas : en mètres, ou null quand ce mur-là n'a pas été reconnu.
export function coucherRondins(murs) {
  const pas = murs.map(m => m.pas).filter(Boolean).sort((a, b) => a - b); if (!pas.length) return;
  for (const { o, pas: p } of murs) { o.avis = { ...o.avis, profil: 'rondins' }; o.carte.pas = p ?? pas[pas.length >> 1]; }
}
export function recreerMatieres(vues, { photo, vue, metre, avis, max = 14 }) {
  const bilan = [], couches = [];
  for (const { o, plan, masque: entier } of vues) {
    const a = avis.get(o.id); if (!a?.matiere || SANS.has(a.matiere) || o.type === 'toit' || bilan.filter(b => b.matiere).length >= max) continue;
    // Le relief de rondins, mesuré sur la photo, l'emporte sur le sens dit par l'assistant.
    const { masque, part } = dominante(entier, photo); if (part < .45) { bilan.push({ id: o.id, matiere: null, raison: 'plusieurs matières mêlées' }); continue; }
    const r = redresser({ photo, masque, plan, vue, metre: 1 / metre }), vu = r.profil === 'rondins' ? r.sens : a.sens, accord = !vu || !r.sens || vu === r.sens, sens = vu === 'aucun' ? null : vu ?? r.sens ?? null, redresse = { ...r, sens, pas_m: accord && r.pas_m >= PAS[0] && (a.matiere !== 'bois' || r.pas_m <= PAS[1]) ? r.pas_m : null };
    const m = extraireMatiere({ redresse, indice: { matiere: a.matiere, sens }, graine: 1 }); bilan.push({ id: o.id, matiere: m.matiere, raison: m.raison, confiance: m.confiance, mesure: m.mesure, invente: m.invente }); if (!m.matiere) continue;
    const pas = redresse.pas_m && ['bois', 'métal', 'pierre'].includes(m.matiere) ? Math.round(redresse.pas_m * r.px_par_m) / r.px_par_m : null; o.carte = { ...m, sens, pas, plan: { u: plan.u, v: plan.v } };
    if (o.type === 'mur' && m.matiere === 'bois' && sens === 'horizontal') couches.push({ o, pas: r.profil === 'rondins' ? r.pas_rondin_m : mesurerAssises(r) || null });
  }
  coucherRondins(couches); return bilan;
}

// Coordonnées de texture d'un triangle, dans le plan de la surface ; origine : le bord de la première lame.
export const uvPlan = (triangles, { u, v }, [L, H], [u0, v0] = [0, 0]) => triangles.map(t => t.map(p => [(scal(p, u) - u0) / L, -(scal(p, v) - v0) / H]));

// Objets sans face plane, dont la matière se voit : elle est lue sur un simple morceau de photo, à l'échelle de leur distance.
const HABITUEL = { canapé: 'tissu', fauteuil: 'tissu', coussin: 'tissu', plaid: 'laine', rideau: 'tissu', 'table basse': 'bois', 'table à manger': 'bois', 'table d’appoint': 'bois', chaise: 'bois', tabouret: 'bois', banc: 'bois', buffet: 'bois', bibliothèque: 'bois', souche: 'bois', porte: null, muret: null, 'plan de travail': null, 'îlot de cuisine': null, rocher: 'pierre' };
// Un siège bâti rembourré (un fauteuil vu comme une chaise, un canapé) est habillé comme ce qu'il est devenu : jamais du bois d'une chaise.
export const genreDe = o => /^fauteuil( rembourré)?$/.test(o.modele ?? '') ? 'fauteuil' : /^canapé/.test(o.modele ?? '') ? 'canapé' : o.type;
// Ramène la teinte moyenne (en lumière) d'une matière à la couleur c, sans toucher à son motif.
export function reteinter(m, c) {
  const lin = v => v / 255 <= .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4, rvb = v => Math.max(0, Math.min(255, Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)))), d = m.couleur.data, moy = [0, 0, 0];
  for (let i = 0; i < d.length; i++) moy[i % 3] += lin(d[i]) * 3 / d.length;
  const gain = moy.map((v, k) => v > 0 ? lin(c[k]) / v : 1), data = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) data[i] = rvb(lin(d[i]) * gain[i % 3]);
  return { ...m, couleur: { ...m.couleur, data } };
}
const SOUPLES = new Set(['tissu', 'laine', 'cuir']); // un plaid ou un canapé n'est jamais en bois, même si une réponse le dit
// La housse d'un siège ne se lit pas sur les coussins et plaids posés dessus.
const HOUSSES = new Set(['canapé', 'fauteuil']), DESSUS = new Set(['coussin', 'plaid', 'livre', 'tasse', 'cadeau']);
export function sansPoses(id, inventaire) {
  const m = inventaire.masques[id], { w, h } = m, bits = new Uint8Array(w * h), poser = (q, v) => { for (let k = 0; k < q.plages.length; k += 2) bits.fill(v, q.plages[k], q.plages[k] + q.plages[k + 1]); };
  poser(m, 1); for (const e of inventaire.elements) if (e.id !== id && DESSUS.has(e.type) && inventaire.masques[e.id]) poser(inventaire.masques[e.id], 0);
  const r = compresser(bits, w, h); return r.plages.reduce((t, v, k) => k % 2 ? t + v : t, 0) > 400 ? r : m;
}
// Ne garde que le grain fin d'une image : chaque pixel valide prend la teinte moyenne, plus son écart à la moyenne de son voisinage. Plis, ombres et taches disparaissent,
// leur forme est celle du modèle. data : rvb ; valide : 1 par pixel à lire ; rayon en pixels.
export function sansTaches(data, valide, w, h, rayon) {
  const n = new Float64Array((w + 1) * (h + 1)), S = [0, 1, 2].map(() => new Float64Array((w + 1) * (h + 1)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, j = (y + 1) * (w + 1) + x + 1, v = valide[i]; for (const [t, q] of [[n, v], ...S.map((t, c) => [t, v * data[3 * i + c]])]) t[j] = q + t[j - 1] + t[j - w - 1] - t[j - w - 2]; }
  const somme = (t, a, b, c, d) => t[d * (w + 1) + c] - t[b * (w + 1) + c] - t[d * (w + 1) + a] + t[b * (w + 1) + a], total = somme(n, 0, 0, w, h); if (!total) return data;
  const moyenne = S.map(t => somme(t, 0, 0, w, h) / total), out = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = Math.max(0, x - rayon), b = Math.max(0, y - rayon), c = Math.min(w, x + rayon + 1), d = Math.min(h, y + rayon + 1), k = somme(n, a, b, c, d); for (let q = 0; q < 3; q++) out[3 * i + q] = valide[i] ? Math.max(0, Math.min(255, Math.round(moyenne[q] + data[3 * i + q] - somme(S[q], a, b, c, d) / k))) : data[3 * i + q]; }
  return out;
}
export function objetsVus(objets, inventaire) {
  const par = new Map(inventaire.elements.map(e => [e.id, e])); return objets.filter(o => genreDe(o) in HABITUEL && o.volume && par.get(o.id) && inventaire.masques[o.id] && !par.get(o.id).vu_par_vitre).map(o => ({ o, plan: null, masque: HOUSSES.has(genreDe(o)) ? sansPoses(o.id, inventaire) : inventaire.masques[o.id], part: par.get(o.id).aire })).filter(v => v.part > .04).sort((a, b) => b.part - a.part);
}
export const avisHabituels = vus => new Map(vus.filter(v => HABITUEL[genreDe(v.o)]).map(v => [v.o.id, { matiere: HABITUEL[genreDe(v.o)], source: 'habitude' }]));
// Un plateau vu en biais renvoie les lampes et le jour en un voile pâle. Sa teinte, lue sur la photo, contient déjà ces reflets :
// le rendu ne les ajoute pas une seconde fois.
const TABLES = new Set(['table basse', 'table à manger', 'table d’appoint']);
// Deux objets du même genre et de la même matière partagent la matière du mieux vu ; chacun garde sa propre teinte.
export function matieresObjets(vus, { photo, vue, metre, avis, max = 8 }) {
  const faites = new Map(), bilan = [];
  for (const { o, masque } of vus) {
    const genre = genreDe(o), a = avis.get(o.id), voulu = a?.source === 'utilisateur'; if (!a?.matiere || SANS.has(a.matiere) || !voulu && SOUPLES.has(HABITUEL[genre]) && !SOUPLES.has(a.matiere)) continue; // Un coussin est petit et plein de plis : sa trame se lit mieux sur le siège qui le porte.
    const [x0, y0, x1, y1] = cadre(masque), w = x1 - x0, h = y1 - y0, data = new Uint8Array(w * h * 3), valide = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) data.set(photo.data.subarray(3 * ((y + y0) * photo.width + x0), 3 * ((y + y0) * photo.width + x1)), 3 * y * w); for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) { const x = i % masque.w; valide[((i - x) / masque.w - y0) * w + x - x0] = 1; }
    const v = o.volume, p = [v.x, v.y + v.h / 2 - 1, v.z], D = Math.hypot(v.x, v.z), q = vue.pixel(p), r = vue.pixel([p[0] - v.z / D * .1, p[1], p[2] + v.x / D * .1]), px_par_m = q && r ? Math.hypot(q[0] - r[0], q[1] - r[1]) / .1 / metre : 0;
    // Un siège, un coussin ou un plaid n'a un motif à carreaux que si la photo le répète sur lui ; sans répétition, c'est une étoffe unie (ou, pour un siège brun, du cuir).
    // Même image que celle qui sera lue (grain seul, sans plis ni ombres) : la répétition se juge sur elle.
    const garni = HOUSSES.has(genre) || genre === 'coussin' || genre === 'plaid', grain = garni ? sansTaches(data, valide, w, h, Math.max(3, Math.round(w / 40))) : data;
    let matiere = a.matiere, objet = genre;
    // Sur un coussin ou un plaid, petit et plissé, la répétition se lit mal : des fils de couleurs différentes, côte à côte, suffisent. Une ombre ne change pas la couleur.
    const uni = garni && matiere === 'tissu' && px_par_m > 8 && !repete(retirerEclairage({ data: grain, w, h }, valide, { teinte: .6, clarte: 2 }), valide, w, h, px_par_m) && (HOUSSES.has(genre) || couleurFine(data, valide, w, h, Math.max(2, Math.round(3 * masque.w / 1920))) < .027);
    if (uni) { matiere = HOUSSES.has(genre) && brun(data, valide) ? 'cuir' : 'tissu'; objet = 'housse'; }
    const siege = o.type === 'coussin' && matiere === 'tissu' && ['canapé|tissu', 'fauteuil|tissu'].find(k => faites.get(k)), cle = siege || `${genre}|${matiere}${uni && !HOUSSES.has(genre) ? '|uni' : ''}${genre === 'plaid' && o.pieces[0].couleur.reduce((t, v) => t + v, 0) > 330 ? '|clair' : ''}`; // une literie claire n'emprunte pas le motif d'un plaid sombre
    if (!faites.has(cle)) {
      if (faites.size >= max && !voulu) continue;
      const m = px_par_m > 8 ? extraireMatiere({ redresse: { image: { data: grain, w, h }, valide, px_par_m, sens: null, pas_m: null }, indice: { matiere, sens: null, objet }, graine: 1 }) : { matiere: null, raison: 'objet trop loin' };
      bilan.push({ id: o.id, matiere: m.matiere, raison: m.raison, confiance: m.confiance, mesure: m.mesure, invente: m.invente }); faites.set(cle, m.matiere ? HOUSSES.has(genre) && o.etoffe ? reteinter(m, o.etoffe) : m : null);
    }
    // Des coussins unis partagent leur trame, pas leur couleur : chacun reprend la sienne.
    const m = faites.get(cle); if (m) o.etoffee = TABLES.has(genre) ? { ...m, sansReflet: true } : uni && !HOUSSES.has(genre) && o.pieces?.[0] ? reteinter(m, o.pieces[0].couleur) : m;
  }
  return bilan;
}
// Un motif se lit sur une surface qui varie : sur un aplat, la corrélation ne fait que suivre le bruit de l’éclairage.
const repete = (net, valide, w, h, ppm) => { const cl = i => Math.sqrt(.2126 * net.rvb[3 * i] + .7152 * net.rvb[3 * i + 1] + .0722 * net.rvb[3 * i + 2]); let mu = 0, c = 0, vr = 0; for (let i = 0; i < w * h; i++) if (valide[i]) { mu += cl(i); c++; } if (!c) return false; mu /= c; for (let i = 0; i < w * h; i++) if (valide[i]) vr += (cl(i) - mu) ** 2 / c; return Math.sqrt(vr) >= .02 && pasRepete(net, w, h, .08 * ppm, .3 * ppm) > 0; };
// Écart type de la couleur (sans la clarté) d'un pixel à son voisinage de rayon r, là où tout le voisinage est dans le masque.
function couleurFine(data, valide, w, h, r) {
  const teinte = i => { const [R, G, B] = [data[3 * i], data[3 * i + 1], data[3 * i + 2]], L = R + G + B + 30; return [(R - G) / L, (G - B) / L]; };
  let somme = 0, n = 0;
  for (let y = r; y < h - r; y += 2) for (let x = r; x < w - r; x += 2) {
    const i = y * w + x; if (![i, i - r * w - r, i - r * w + r, i + r * w - r, i + r * w + r].every(j => valide[j])) continue;
    let a = 0, b = 0, q = 0; for (let dy = -r; dy <= r; dy += Math.max(1, r >> 1)) for (let dx = -r; dx <= r; dx += Math.max(1, r >> 1)) { const t = teinte(i + dy * w + dx); a += t[0]; b += t[1]; q++; }
    const t = teinte(i); somme += (t[0] - a / q) ** 2 + (t[1] - b / q) ** 2; n++;
  }
  return n ? Math.sqrt(somme / n) : 0;
}
// Cuir brun : en moyenne plus rouge que vert, et nettement plus que bleu.
const brun = (d, valide) => { let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < valide.length; i++) if (valide[i]) { r += d[3 * i]; g += d[3 * i + 1]; b += d[3 * i + 2]; n++; } return n > 0 && r > g && g > b && (r - b) / n >= 15; };
// Une cheminée adossée à un pan de pierre est bâtie de la même pierre. metre : mètres par unité.
export function habillerFoyers(objets, metre) {
  const pans = objets.filter(o => o.pierre && o.carte && (o.panneau?.axe === 0 || o.panneau?.axe === 2));
  for (const o of objets) { if (o.type !== 'cheminée' || !o.volume) continue; const v = o.volume, pan = pans.find(p => { const u = p.panneau.contour.map(c => c[0]), face = p.panneau.axe === 2, long = face ? v.x : v.z, ecart = (face ? v.z : v.x) - p.panneau.valeur; return long > Math.min(...u) - v.l / 2 && long < Math.max(...u) + v.l / 2 && Math.abs(ecart) * metre < 1.2; }); if (pan) o.etoffee = pan.carte; }
}
// Pose la matière sur les pièces principales d'un modèle : celles de la teinte de la plus grande, jamais les pieds, le verre ou les lampes.
export function etoffer(pieces, carte) {
  const aire = p => p.triangles.reduce((s, [a, b, c]) => s + Math.hypot(...croix(b.map((v, k) => v - a[k]), c.map((v, k) => v - a[k]))) / 2, 0), l = pieces.filter(p => !p.emission && !(p.opacite < 1) && !p.carte && p.triangles?.length).map(p => ({ p, s: aire(p) })).sort((a, b) => b.s - a.s); if (!l.length) return pieces;
  const c = l[0].p.couleur, siennes = new Set(l.filter(({ p, s }) => s > .03 * l[0].s && Math.hypot(...p.couleur.map((v, k) => v - c[k])) < 45).map(x => x.p));
  return pieces.map(p => siennes.has(p) ? { ...p, carte, cote: 512, uv: uvBoite(p.triangles, carte.taille_m) } : p);
}
// Projection par la face dominante de chaque triangle, en mètres : le grain garde sa taille sur une forme quelconque.
export const uvBoite = (triangles, [L, H]) => triangles.map(t => { const n = croix(t[1].map((v, k) => v - t[0][k]), t[2].map((v, k) => v - t[0][k])).map(Math.abs), [i, j] = n[1] >= n[0] && n[1] >= n[2] ? [0, 2] : n[0] >= n[2] ? [2, 1] : [0, 1]; return t.map(p => [p[i] / L, -p[j] / H]); });

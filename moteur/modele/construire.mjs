// De l'inventaire à la scène : l'enveloppe, puis chaque objet posé sur ce qui le porte, puis l'échelle en mètres.
import { charpenteOuverte } from './charpente.mjs';
import { formeLit, garnirLit, poserLit } from './lit.mjs';
import { aCoteDuSiege, dansPlateau, surComptoir, surMeuble, vuDenHaut } from './comptoir.mjs';
import { fermerCoins } from './coins.mjs';
import { trierLaBaie } from './baie-vue.mjs';
import { auvent, auventPorche, marchesAuMur } from './auvent.mjs';
import { dossiers, autresDossiers, estDossier, piecesDossier, garnir } from './garnir.mjs';
import { empiler } from './colonne.mjs';
import { accorderChaises, attabler, taillerChaise } from './attabler.mjs';
import { basDeRive, bordDevant, epaisseurVue, dansGardeCorps, jusquAuPoteau, rejoindre, repere, sousLePan, sousToit } from './poteaux.mjs';
import { abriter, conduitVu, couvrir, soubassements } from './toiture.mjs';
import { pignonsCroises } from './pignon.mjs';
import { entraverser } from './entraverser.mjs';
import { couper, prisme } from './contours.mjs';
import { adosser, dansLeFoyer, pendre, rosaceDe } from './accrocher.mjs';
import { couperMur, devantMurs } from './degager.mjs';
import { PETITS, affleurer, suivre, rapprocher } from './affleurer.mjs';
import { assainir, cadre, aire, commun, decompresser, union } from '../inventaire/masques.mjs';
import { pave, poser } from './formes.mjs';
import { graineDuLieu } from './fabriques/hasard.mjs';
import { centile, creerNuage, mediane } from './nuage.mjs';
import { construirePiece } from './piece.mjs';
import { enveloppe3d, murPerce, rgb, surMur, deprojeter } from './interieur.mjs';
import { percer } from './piece.mjs';
import { assiseVue, ORIENTES, affiner, angleDe, centre, deuxAiles, orienter, profondeurDe } from './orienter.mjs';
import { cacheDeduit } from './cache-deduit.mjs';
import { devantVus } from './devant-vus.mjs';
import { contreLeMur, devantLesCaches } from './contre-mur.mjs';
import { distanceSignee, hautButte, hauteurNeige, nappe, surSolPlat, butteHabitee } from './neige.mjs';
import { montagnes } from './montagnes.mjs';
import { alleeNeige, cheminDegage, reliefNeige } from './relief.mjs';
import { neigeSurGlace, neigeSurPlan } from './banquise.mjs';
import { ponton } from './fabriques/ponton.mjs';
import { collines, lacLointain, lointains, riveLointaine, teinteLointaine, teinteVue } from './collines.mjs';
import { derriereMarches, ligneDePierres, marcheDeRive, marcheVue, morceauxDeMuret, niveauEau, parement, prolonger } from './parement.mjs';
import { dresser } from './dresser.mjs';
import { flammesSur, pierreAuSol, paysage, polygoneAuSol, rivage, terreFerme, vasqueAuSol, arrierePlan } from './dehors.mjs';
import { couche } from './interieur.mjs';
import { poserSurPlancher, retenirAuGardeCorps } from './retenir.mjs';
import { joindrePlancher } from './joindre-plancher.mjs';
import { jointif, prolongerPorche, suiteDuGardeCorps } from './porche.mjs';
import { clotureSurPoteaux } from './cloture.mjs';
import { facadesEnPignon } from './pignon-facade.mjs';
import { cloturesSansGarde, montantDeBalcon, barre, borde, coupes, escalier, gardeCorps, guirlande, limonDe, perron, piedDeMur, planDe, rampeIntegree, surMarche } from './lineaires.mjs';
import { exterieur3d, pan, percerPlan } from './exterieur.mjs';
import { abriterDeLaNeige, batirVerriere } from './verriere.mjs';
import { derriereVitres } from './derriere.mjs';
import { panDePierre, plancherDeMezzanine } from './etage.mjs';
import { relierGardes, rangerSurMezzanine } from './mezzanine-meubles.mjs';
import { etoffeDe, eclat, nuances } from '../sortie/lumiere.mjs';
import { focale } from '../mesures/camera.mjs';
import { EFFILES, OEIL, REPERES, RONDS, TAILLES } from './tailles.mjs';
import { ajusterVolume, enveloppe, grille } from './volume.mjs';
import { mettreALaPhoto } from './echelle-objets.mjs';

const PLANTES = new Set(['conifère', 'arbre nu', 'bouleau', 'feuillu', 'buisson']);
// Objets vus à travers une vitre du dehors qu’on construit derrière elle : meubles et lampes (les parties de bâtiment restent hors champ).
const MOBILIER_VITRE = new Set(['mobilier', 'lumière']);
const SOLS = new Set(['sol', 'tapis', 'terrain', 'neige au sol', 'terrasse', 'herbe', 'chemin']), ASSISES = new Set(['canapé', 'fauteuil', 'chaise', 'banc', 'fauteuil de jardin', 'lit']);
const SURFACE = new Set(['zone', 'structure', 'ouverture']), PENDUS = new Set(['suspension', 'lustre', 'spot', 'conduit']);

// Taille la plus sûre d'après plusieurs repères { m, poids } : moyenne de la moitié centrale. Un repère de plus ou de moins la déplace un peu, sans saut.
// Dehors, ces formes-là n'épousent pas leur boîte vue (branches, coques, fils) : les forcer à la remplir les déplace.
const LIBRES = new Set(['conifère', 'bateau', 'fenêtre', 'guirlande', 'porte-bûches']);
export const echelleCentrale = l => { const t = l.filter(x => x.m > 0 && x.poids > 0).sort((a, b) => a.m - b.m), n = t.reduce((s, x) => s + x.poids, 0); let c = 0, s = 0, p = 0; for (const x of t) { const a = Math.max(c, n * .25), b = Math.min(c + x.poids, n * .75); if (b > a) { s += Math.log(x.m) * (b - a); p += b - a; } c += x.poids; } return p ? Math.exp(s / p) : NaN; };

// Pixels où un autre objet passe devant ou se mêle : ils ne comptent ni pour ni contre la silhouette.
export function occultations(inventaire, W, H) {
  const n = new Uint8Array(W * H), objets = inventaire.elements.filter(e => !SURFACE.has(e.famille) || e.type === 'poteau' || e.type === 'garde-corps'), set = new Set(objets.map(e => e.id));
  for (const e of objets) { const { plages } = inventaire.masques[e.id]; for (let k = 0; k < plages.length; k += 2) for (let i = plages[k]; i < plages[k] + plages[k + 1]; i++) n[i]++; }
  return id => { const r = new Uint8Array(W * H), b = decompresser(inventaire.masques[id]), moi = set.has(id) ? 1 : 0; for (let i = 0; i < r.length; i++) r[i] = n[i] > (b[i] ? moi : 0) ? 1 : 0; return r; };
}

const habiller = (v, pieces, metre) => pieces.map(q => ({ ...q, triangles: poser(q.triangles, { position: [v.x, v.y, v.z], lacet: v.lacet ?? 0, echelle: [metre, metre, metre] }) }));

// Objet posé au sol d'après sa seule boîte : distance par le pied, largeur et hauteur par la taille apparente.
// Retourne null si le pied est à l'horizon ou si la taille obtenue n'a rien à voir avec celle de l'objet.
export function poserParPied({ vue, boite: [x0, y0, x1, y1], W, H, D, attendu }) {
  const X = v => v / 1000 * W, Y = v => v / 1000 * H, p = percer(vue, [X((x0 + x1) / 2), Y(y1)], 1, 0); if (!p) return null; const d = Math.hypot(p[0], p[2]); if (D && Math.abs(Math.log(d / D)) > .9) return null;
  const g = percer(vue, [X(x0), Y(y1)], 1, 0), q = percer(vue, [X(x1), Y(y1)], 1, 0), r = vue.rayon(X((x0 + x1) / 2), Y(y0)); if (!g || !q) return null;
  const l = Math.hypot(q[0] - g[0], q[2] - g[2]), prof = Math.min(l, attendu.p * l / attendu.l), k = 1 + prof / 2 / d, haut = Math.max(l * .15, Math.min(l * 2.5, 1 + r[1] / Math.hypot(r[0], r[2]) * d * k)); if (l > attendu.l * 4 || l < attendu.l * .1) return null;
  return { x: p[0] * k, y: 0, z: p[2] * k, l, h: haut, p: prof, lacet: Math.atan2(-p[0], -p[2]) * 180 / Math.PI };
}

// Hauteur du plan où le pied du rayon donne la distance D : un pied posé plus haut que le sol est, au sol, plus loin que dans la réalité.
export function hauteurDuPied({ vue, boite: [x0, , x1, y1], W, H, D, metre }) {
  const u = (x0 + x1) / 2000 * W, v = y1 / 1000 * H, dist = y => { const p = percer(vue, [u, v], 1, y); return p ? Math.hypot(p[0], p[2]) : null };
  let lo = 0, hi = 1.5 * metre; const dl = dist(lo), dh = dist(hi); if (!dl || !dh || !D || dl <= D || dh >= D) return 0;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, d = dist(m); if (!d) break; if (d > D) lo = m; else hi = m; } return (lo + hi) / 2;
}
// Une applique lue derrière sa façade est fixée dessus : ramenée le long du regard jusque devant le mur, hauteur et taille comprises, elle reste au même endroit sur la photo.
export function surLaFacade(v, panneaux, marge) {
  const q = devantMurs(v, panneaux, marge); return q < 1 && q > .55 ? { x: v.x * q, y: 1 + (v.y - 1) * q, z: v.z * q, l: v.l * q, h: v.h * q, p: v.p * q } : null;
}
// Dehors, un petit objet (boîte de moins de 8 % de la hauteur de l'image et 4 % de sa largeur) vu en entier ne dépasse pas sa boîte : l'ajustement d'une silhouette de quelques pixels le grandit volontiers
// jusqu'au double. Il reprend alors la taille apparente de sa boîte à sa distance, son pied sur le rayon du bas. Rend les corrections, ou null s'il tient déjà dans sa boîte.
export function aSaBoite({ v, vue, boite: [x0, y0, x1, y1], W, H, marge = 1.4 }) {
  if (y1 - y0 > 80 || x1 - x0 > 40) return null;
  const d = Math.hypot(v.x, v.z), au = (u, w) => { const r = vue.rayon(u / 1000 * W, w / 1000 * H), k = d / Math.hypot(r[0], r[2]); return [r[0] * k, 1 + r[1] * k, r[2] * k]; }, um = (x0 + x1) / 2, haut = au(um, y0)[1], bas = au(um, y1)[1], a = au(x0, y1), b = au(x1, y1), large = Math.hypot(a[0] - b[0], a[2] - b[2]), hb = haut - bas;
  if (!(d > 0) || !(hb > 0) || !(v.h > hb * marge)) return null;
  // Un pied sous le sol : l'objet est plus près, là où le rayon du bas touche le sol.
  const k = bas < 0 && haut < 1 ? 1 / (1 - bas) : 1, l = Math.min(v.l, Math.max(large, hb * .15));
  return { x: v.x * k, z: v.z * k, y: Math.max(0, bas * k), h: (haut - bas) * k, l: l * k, p: Math.min(v.p, Math.max(l, hb)) * k };
}
// Le bâti sur lequel un objet peut s'appuyer : son pied est alors à sa base ou au-dessus.
const BATI = new Set(['maison', 'mur', 'porche', 'terrasse', 'balcon', 'muret']);

// Une fois les arbres à leur place (après le recalage) : le bois gagne sa profondeur, sans passer devant aucun d'eux. s : scène construite.
export function boisProfond(s, { inventaire, largeur: W, hauteur: H, fabriques = {} }) {
  const f = fabriques['conifère'], metre = 1 / s.metre; if (!f) return null;
  const fond = arrierePlan({ elements: inventaire.elements.filter(e => !e.vu_par_vitre), masques: inventaire.masques, objets: s.objets, vue: s.nuage.vue, W, H }), neige = inventaire.elements.some(e => e.type === 'neige au sol');
  if (!fond.length) return null;
  // Un seul objet, ses triangles réunis par teinte : un fond lointain ne coûte qu'un modèle et ne prend la place d'aucun vrai arbre.
  const teintes = new Map(); for (const [i, a] of fond.entries()) for (const q of habiller(a.volume, f({ l: a.volume.l / metre, h: a.volume.h / metre, couleur: a.couleur, graine: i + 101, neige }), metre)) { const cle = `${q.couleur}|${q.rugosite}`, t = teintes.get(cle) ?? teintes.set(cle, { ...q, triangles: [] }).get(cle); for (const x of q.triangles) t.triangles.push(x); }
  const bois = { id: `${fond[0].parent}-fond`, type: 'conifère', parent: fond[0].parent, deduit: true, dehors: true, arbres: fond.length, pieces: [...teintes.values()] }; s.objets.push(bois); return bois;
}

export function construire({ camera, largeur: W, hauteur: H, inventaire, profondeur, segments = [], lieu = 'dedans', photo = null, fabriques = {}, avance = () => {}, rapide = false }) {
  inventaire = assainir(inventaire);
  const nuage = creerNuage({ camera, largeur: W, hauteur: H, inventaire, profondeur, lieu }), { vue } = nuage, cache = occultations(inventaire, W, H);
  const interieur = lieu === 'dedans', piece = interieur ? construirePiece({ nuage, inventaire, largeur: W, hauteur: H }) : { plafonds: [], murs: [] };
  trierLaBaie({ inventaire, nuage, baie: piece.murs.find(m => m.baie) ?? null, photo }); // avant de bâtir : ce qui est dehors change de nom
  const env = interieur ? enveloppe3d({ piece, nuage, inventaire, largeur: W, hauteur: H, cache, segments, photo }) : exterieur3d({ nuage, inventaire, largeur: W, hauteur: H, segments, photo }), niveaux = env.niveaux ?? new Map(), objets = env.objets, faits = new Map(objets.map(o => [o.id, o]));
  // Une véranda n'a pas de façade : sa charpente vitrée se bâtit montant par montant.
  if (!interieur) for (const o of batirVerriere({ nuage, inventaire, objets, W, H })) { objets.push(o); faits.set(o.id, o); }
  const conduits = inventaire.elements.filter(e => e.type === 'conduit');
  for (const o of objets.filter(o => o.type === 'poteau')) if (conduits.some(c => commun(inventaire.masques[o.id], inventaire.masques[c.id]) > aire(inventaire.masques[o.id]) * .5)) { objets.splice(objets.indexOf(o), 1); faits.delete(o.id); }
  const par = new Map(inventaire.elements.map(e => [e.id, e])), aFaire = inventaire.elements.filter(e => !faits.has(e.id) && TAILLES[e.type] && (!e.vu_par_vitre || !interieur && MOBILIER_VITRE.has(e.famille)) && (interieur || !PLANTES.has(e.type)));
  const aCote = new Map(), ctxFocale = focale(camera.champ, H); let metre = 1 / 1.6; // une unité = la hauteur de la caméra ; 1,60 m au premier essai

  const surface = (id, vus = new Set()) => { // hauteur de ce qui porte l'élément
    const e = par.get(id); if (!e || vus.has(id)) return null; vus.add(id); if (niveaux.has(id)) return niveaux.get(id); if (SOLS.has(e.type)) return 0; const o = faits.get(id); if (!o?.volume) return e.pose_sur ? surface(e.pose_sur, vus) : null;
    return o.volume.y + o.volume.h * (ASSISES.has(e.type) ? .5 : e.type === 'panier' || e.type === 'poêle' ? .45 : 1);
  };
  const placer = brut => {
    let e = brut; let P = nuage.points(e.id); if (!P.length && e.aire < .01) { const q = nuage.au((e.boite[0] + e.boite[2]) / 2 / 1000 * W, (e.boite[1] + e.boite[3]) / 2 / 1000 * H); if (q) P = [q]; } if (!P.length) return null;
    // Vu à travers une vitre du dehors, un meuble ou une lampe est derrière elle : le réseau mesure la vitre, il faut la dépasser.
    if (!interieur && e.vu_par_vitre) P = P.map(p => { const d = Math.hypot(p[0], p[2]), k = d > 0 ? (d + .5 * metre) / d : 1; return [p[0] * k, p[1], p[2] * k]; });
    if (interieur && e.type === 'panier' && ASSISES.has(par.get(e.pose_sur)?.type) && faits.get(e.pose_sur)?.volume) { const s = faits.get(e.pose_sur).volume, sol = inventaire.elements.find(o => o.type === 'sol'); if (sol && aCoteDuSiege(e, s, s.y, (a, b, y) => percer(vue, [a / 1000 * W, b / 1000 * H], 1, y), mediane(P.map(p => Math.hypot(p[0], p[2]))), metre)) { e = { ...e, pose_sur: sol.id }; aCote.set(e.id, sol.id); } }
    const c = [0, 1, 2].map(k => mediane(P.map(p => p[k]))), D = Math.hypot(c[0], c[2]), rond = RONDS.has(e.type), [l, h, p] = TAILLES[e.type].map(v => v * metre), debout = interieur && e.type === 'réfrigérateur' && !SOLS.has(par.get(e.pose_sur)?.type), porteur = debout ? null : faits.get(e.pose_sur)?.volume; // un réfrigérateur est au sol : l'îlot devant lui en cache seulement le pied
    // Deux objets voisins sur l'image peuvent être à des mètres l'un de l'autre : un support trop loin n'en est pas un.
    // Un cadeau vu bien plus loin que ce qui le « porte » est derrière lui, au sol : le meuble lui cache seulement le pied.
    const derriere = !!porteur && e.type === 'cadeau' && !SOLS.has(par.get(e.pose_sur).type) && e.profondeur_relative > 1.25 * par.get(e.pose_sur).profondeur_relative;
    const loin = porteur && (derriere || Math.hypot(porteur.x - c[0], porteur.z - c[2]) > Math.hypot(porteur.l, porteur.p) / 2 + .5 * metre + .12 * D), // Ce qu'une cheminée porte est sur son manteau, pas sur son sommet : vu nettement plus bas que lui, l'objet garde sa hauteur.
      manteau = !!porteur && !loin && par.get(e.pose_sur)?.type === 'cheminée' && c[1] - h / 2 < porteur.y + porteur.h - .25 * metre, appui = PENDUS.has(e.type) || manteau ? null : debout || derriere ? 0 : loin ? (c[1] - h / 2 < .3 * metre ? 0 : null) : e.pose_sur ? surface(e.pose_sur) : interieur && e.famille === 'mobilier' && c[1] - h / 2 < .45 * metre ? 0 : null; // un meuble sans support reconnu, mais bas, est au sol
    const support = loin ? null : porteur, lacets = rond ? [0] : e.type === 'cadeau' || e.type === 'livre' ? [0, 30, 60] : [0, 90, 45, -45, 20, -20];
    // Dehors, un petit objet posé au sol contre la maison, un mur, un porche, a souvent son pied sur une marche, un muret ou la terrasse, plus haut que le sol : le rayon du pied, lui, le place trop loin. Sa hauteur d'appui est donc celle du plan qui donne à son pied la distance mesurée.
    const surBati = !interieur && appui === 0 && !manteau && !debout && !loin && !PENDUS.has(e.type) && !e.hors_champ?.length && inventaire.elements.some(o => BATI.has(o.type) && e.boite[0] + e.boite[2] >= 2 * o.boite[0] && e.boite[0] + e.boite[2] <= 2 * o.boite[2] && e.boite[3] <= o.boite[3] + 5), pied = surBati ? hauteurDuPied({ vue, boite: e.boite, W, H, D, metre }) : 0, surSol = pied > .05 * metre ? pied : appui;
    const depart = { x: c[0], z: c[2], y: surSol ?? c[1] - h / 2, l, h, p: rond ? l : p, rond, effile: EFFILES[e.type] ?? 1 };
    const masque = inventaire.masques[e.id], coupe = !!e.hors_champ?.length;
    const essai = ajusterVolume({ vue, g: grille(masque, cache(e.id)), depart, attendu: { l, h, p: rond ? undefined : p }, fixes: appui !== null ? ['y'] : [], lacets, vise: coupe && e.masque_par || !interieur && !e.masque_par && !LIBRES.has(e.type) ? { x0: e.boite[0], y0: e.boite[1], x1: e.boite[2], y1: e.boite[3], coupe: e.hors_champ ?? [] } : null, W, H, distance: support && !SOLS.has(par.get(e.pose_sur).type) ? Math.hypot(support.x, support.z) * .5 + D * .5 : D, poidsTaille: coupe ? .15 : e.masque_par || debout ? .1 : .05 });
    // L'ajustement a manqué l'objet : son pied vu sur la photo dit où il touche le sol, et sa boîte dit sa taille.
    const auSol = !coupe && !manteau && !enAir(e) && (essai.recouvrement ?? 1) < .5 && !PENDUS.has(e.type) && (!e.pose_sur || SOLS.has(par.get(e.pose_sur)?.type) || par.get(e.pose_sur)?.type === 'eau') ? poserParPied({ vue, boite: e.boite, W, H, D, attendu: { l, h, p } }) : null;
    const fin = { ...essai, ...(auSol ?? {}), appui: appui !== null || !!auSol, loin: !!loin };
    // Un cadeau ne dépasse pas ce que la photo en montre : plus grand, il mange ses voisins du tas. Son dessus est à la hauteur vue, vers son arête du fond.
    if (e.type === 'cadeau' && !coupe && fin.l > 0) { const d = Math.hypot(fin.x, fin.z), [x0, y0, x1, y1] = e.boite, rayon = (u, v) => { const r = vue.rayon(u / 1000 * W, v / 1000 * H), k = Math.hypot(r[0], r[2]); return [r[0] / k * d, r[1] / k * d, r[2] / k * d]; }, a = rayon(x0, y1), b = rayon(x1, y1), large = Math.max(1.1 * Math.hypot(a[0] - b[0], a[2] - b[2]), .14 * metre), biais = fin.lacet * Math.PI / 180 - Math.atan2(-fin.x, -fin.z), k = large / (Math.abs(fin.l * Math.cos(biais)) + Math.abs(fin.p * Math.sin(biais)));
      if (k < 1) { fin.l *= k; fin.p *= k; }
      fin.p = Math.min(fin.p, Math.max(.35 * metre, 1.5 * fin.h)); // sa profondeur ne se voit pas : jamais un grand plateau
      const dessus = 1 + rayon((x0 + x1) / 2, y0)[1] * (1 + fin.p / 2 / d) - fin.y; if (dessus > .08 * metre) fin.h = Math.min(fin.h, dessus); }
    // Un rocher ou une lanterne n'est pas plus grand que la boîte qu'on voit de lui à sa distance : mal mesuré, un petit objet lointain grossit.
    if ((e.type === 'rocher' || e.type === 'lanterne') && !coupe && fin.l > 0) { const d = Math.hypot(fin.x, fin.z), rayon = (u, v) => { const r = vue.rayon(u / 1000 * W, v / 1000 * H), k = Math.hypot(r[0], r[2]); return [r[0] / k * d, r[1] / k * d, r[2] / k * d]; }, [x0, y0, x1, y1] = e.boite, um = (x0 + x1) / 2, a = rayon(x0, y1), b = rayon(x1, y1), t = rayon(um, y0), f = rayon(um, y1), vu = Math.hypot(a[0] - b[0], a[2] - b[2]), haut = t[1] - f[1]; const large = Math.max(vu * 1.15, .22 * metre), hautMax = Math.max(haut * 1.15, .16 * metre); if (vu > 0 && fin.l > large) { const k = large / fin.l; fin.l *= k; fin.p *= k; } if (haut > 0 && fin.h > hautMax) fin.h = hautMax; }
    return fin;
  };
  // Dehors, un poteau se place par son pied : le rayon du bas rencontre la terrasse ou le sol, la hauteur vient du sommet.
  const garde = inventaire.elements.filter(e => e.type === 'garde-corps'), dansBoite = (a, b, m = 12) => a[0] > b[0] - m && a[2] < b[2] + m && a[1] > b[1] - 2.5 * m && a[3] < b[3] + 2.5 * m, doublons = new Set();
  if (!interieur) for (const e of aFaire.filter(e => e.type === 'poteau')) if (garde.some(g => dansBoite(e.boite, g.boite)) || inventaire.elements.some(o => o.type === 'souche' && commun(inventaire.masques[o.id], inventaire.masques[e.id]) > aire(inventaire.masques[o.id]) * .4)) doublons.add(e.id);
  if (interieur) for (const e of aFaire.filter(e => e.type === 'poteau')) if ([...garde, ...inventaire.elements.filter(o => o.type === 'fenêtre' && !o.vu_par_vitre)].some(g => dansBoite(e.boite, g.boite, 8))) doublons.add(e.id);
  // Un poteau vu sous le bord d'un plancher le porte : son sommet touche le dessous du plancher.
  const appuiPlancher = e => {
    const [x0, y0, x1, y1] = e.boite, u = (x0 + x1) / 2; for (const o of inventaire.elements) { if (!niveaux.has(o.id) || !['terrasse', 'porche', 'balcon'].includes(o.type) || u < o.boite[0] || u > o.boite[2]) continue;
      const bord = traverseesVerticales(o.contour, u); if (!bord.length || y0 < (Math.min(...bord) + Math.max(...bord)) / 2 - 4 || y1 < Math.max(...bord) - 14 || y1 - y0 > 60) continue;
      // Le bord du plancher sous ce rayon : presque à hauteur d'œil, percer un plan horizontal serait instable.
      const f = faits.get(o.id)?.dalle ?? objets.find(q => q.id === o.id)?.dalle; if (!f) continue; const r = vue.rayon(u / 1000 * W, y0 / 1000 * H), L = Math.hypot(r[0], r[2]), dx = r[0] / L, dz = -r[2] / L, avant = bordDevant(f.contour, r);
      if (avant !== null) { const d = avant + .12 * metre; return { x: dx * d, y: 0, z: -dz * d, l: .14 * metre, h: f.y - f.epaisseur, p: .14 * metre, lacet: 0, recouvrement: 1, porteur: true, plancher: o.id, tete: 1 + r[1] / L * avant, pied: (q => 1 + q[1] / Math.hypot(q[0], q[2]) * d)(vue.rayon(u / 1000 * W, y1 / 1000 * H)) }; } } return null;
  };
  // Dehors, un poteau dont le pied est plus haut que le plancher du porche ne touche pas le sol : c'est un élément du pignon (poinçon, jambe de force). Le poser par son pied le ferait tomber au sol, sur toute la hauteur de la photo.
  const enAir = e => !interieur && e.type === 'poteau' && inventaire.elements.some(o => o.type === 'porche' && e.boite[3] < o.boite[1]);
  const parPied = e => {
    if (enAir(e)) return null;
    const [x0, y0, x1, y1] = e.boite, u = (x0 + x1) / 2000 * W, P = nuage.points(e.id), D = P.length ? mediane(P.map(p => Math.hypot(p[0], p[2]))) : null, sols = [0, ...new Set(niveaux.values())];
    const essais = sols.map(y => ({ y, p: percer(vue, [u, y1 / 1000 * H], 1, y) })).filter(t => t.p).map(t => ({ ...t, d: Math.hypot(t.p[0], t.p[2]) })).filter(t => !D || Math.abs(Math.log(t.d / D)) < .45).sort((a, b) => D ? Math.abs(Math.log(a.d / D)) - Math.abs(Math.log(b.d / D)) : a.d - b.d); if (!essais[0]) return null;
    const { p, y, d } = essais[0], r = vue.rayon(u, y0 / 1000 * H), h = 1 + r[1] / Math.hypot(r[0], r[2]) * d - y, f = (x1 - x0) / 1000 * W / ctxFocale * Math.hypot(d, 1), c = Math.max(.05, Math.min(.16, f * .85)); return h > .15 ? { x: p[0], y, z: p[2], l: c, h, p: c, lacet: 0, recouvrement: 1 } : null;
  };
  // Un poteau dont le pied ne touche pas le sol (son bas est au-dessus de l'horizon ou caché) repose sur une terrasse, un porche ou un balcon déjà posé : la distance du bord de ce support à la colonne du pied, sa hauteur de plan, puis la silhouette du poteau projetée sur ce plan.
  const surUnSupport = e => {
    if (enAir(e)) return null;
    const [x0, y0, x1, y1] = e.boite, uq = (x0 + x1) / 2, ub = uq / 1000 * W, vb = y1 / 1000 * H, vt = y0 / 1000 * H;
    for (const o of inventaire.elements) { if (!niveaux.has(o.id) || !['terrasse', 'porche', 'balcon'].includes(o.type) || uq < o.boite[0] || uq > o.boite[2]) continue;
      const f = faits.get(o.id)?.dalle ?? objets.find(q => q.id === o.id)?.dalle; if (!f) continue; const y = niveaux.get(o.id), r = vue.rayon(ub, vb), avant = bordDevant(f.contour, r); if (avant === null) continue;
      const L = Math.hypot(r[0], r[2]), d = avant + .12 * metre, rt = vue.rayon(ub, vt), h = 1 + rt[1] / Math.hypot(rt[0], rt[2]) * d - y;
      if (h > .15 * metre) return { x: r[0] / L * d, y, z: r[2] / L * d, l: .1 * metre, h, p: .1 * metre, lacet: 0, recouvrement: 1, support: o.id }; }
    return null;
  };
  // Un feu vu à l'intérieur de sa cheminée brûle dans le foyer, pas sur le dessus : juste devant sa face, à la hauteur vue.
  const foyer = e => {
    const o = par.get(e.pose_sur), v = faits.get(e.pose_sur)?.volume; if (!o || !v || o.type !== 'cheminée' || e.boite[1] < o.boite[1] || e.boite[3] > o.boite[3] + 4) return null;
    const d = Math.hypot(v.x, v.z), k = 1 - Math.min(v.l, v.p) / 2 / d, q = o.boite, t = i => (e.boite[i] - q[1]) / (q[3] - q[1]), h = v.h * (t(3) - t(1)), dx = ((e.boite[0] + e.boite[2]) - (q[0] + q[2])) / 2 / (q[2] - q[0]) * v.l, l = Math.min(v.l * .8, v.l * (e.boite[2] - e.boite[0]) / (q[2] - q[0]));
    const f = v.adosse ? dansLeFoyer(v, vue.rayon((e.boite[0] + e.boite[2]) / 2000 * W, (e.boite[1] + e.boite[3]) / 2000 * H)) : null;
    return { x: v.x * k + dx * -v.z / d, y: v.y + v.h * (1 - t(3)), z: v.z * k + dx * v.x / d, ...f, l, h, p: l * .6, lacet: 0, recouvrement: 1 };
  };
  // Un spot est encastré : il se trouve là où son rayon touche le plafond qui l'entoure sur la photo.
  const auPlafond = e => {
    const u = (e.boite[0] + e.boite[2]) / 2000 * W, v = (e.boite[1] + e.boite[3]) / 2000 * H, P = nuage.points(e.id), D = P.length ? mediane(P.map(p => Math.hypot(p[0], p[2]))) : null, b = e.boite, l = [];
    for (const p of piece.plafonds) { const q = percer(vue, [u, v], 1, p.valeur); if (!q) continue; const d = Math.hypot(q[0], q[2]), c = p.e.boite, dedans = b[0] >= c[0] - 5 && b[2] <= c[2] + 5 && b[1] >= c[1] - 5 && b[3] <= c[3] + 5; l.push({ q, y: p.valeur, note: (D ? Math.abs(Math.log(d / D)) : 0) + (dedans ? 0 : .5) }); }
    for (const t of interieur ? [] : objets.filter(o => o.type === 'toit' && o.pan)) { const { n, centre } = repere(t.pan.points), q = percerPlan(vue, [u, v], n, centre); if (!q || sousToit(repere(t.pan.points), 0, [q[0], q[2]]) === null) continue; const f = t.pan.epaisseur + .12 * metre; l.push({ q: q.map((c, i) => c - n[i] * f * Math.sign(n[1])), y: q[1] - n[1] * Math.sign(n[1]) * f + .035 * metre, note: D ? Math.abs(Math.log(Math.hypot(q[0], q[2]) / D)) : 0 }); }
    const m = l.sort((a, b) => a.note - b.note)[0]; return m && m.note < .8 ? { x: m.q[0], y: m.y - .035 * metre, z: m.q[2], l: .1 * metre, h: .02 * metre, p: .1 * metre, rond: true, lacet: 0, recouvrement: 1 } : null;
  };
  const suspendue = e => { const P = nuage.points(e.id); if (!P.length) return null; const v = pendre({ boite: e.boite, plafonds: piece.plafonds.map(p => ({ valeur: p.valeur, boite: p.e.boite })), rayon: (a, b) => vue.rayon(a / 1000 * W, b / 1000 * H), D: mediane(P.map(p => Math.hypot(p[0], p[2]))), ouverture: (e.boite[2] - e.boite[0]) / 1000 * W / ctxFocale }); return v && { ...v, rond: true, lacet: 0, recouvrement: 1 }; };
  const ordre = e => SOLS.has(par.get(e.pose_sur)?.type) ? 0 : e.pose_sur ? 1 + (par.get(e.pose_sur)?.pose_sur ? .5 : 0) : 2;

  // Échelle : la hauteur de la caméra telle que les meubles de taille connue aient leur taille.
  const mesures = [];
  for (let t = 0; t < 2; t++) {
    mesures.length = 0;
    for (const e of aFaire.filter(e => REPERES[e.type] && SOLS.has(par.get(e.pose_sur)?.type) && !e.hors_champ?.includes('haut'))) { const v = placer(e); if (v && v.recouvrement > .45) mesures.push({ id: e.id, m: REPERES[e.type] / v.h, poids: Math.sqrt(e.aire) * v.recouvrement * Math.min(1, (v.recouvrement - .45) / .3) * (e.hors_champ ? .5 : 1) }); }
    for (const e of inventaire.elements.filter(e => e.type === 'porte' && !e.vu_par_vitre)) { const o = faits.get(e.id); if (o?.contour) { const y = o.contour.map(p => p[1]); const pied = Math.min(...y), hp = Math.max(...y) - pied; if (hp > .3 && (!interieur || pied === 0)) mesures.push({ id: e.id, m: 2.08 / hp, poids: Math.sqrt(e.aire) }); } }
    const m = echelleCentrale([...mesures, { ...OEIL, poids: OEIL.poids * (mesures.length < 3 ? 1.5 : 1) }]); if (m > .5 && m < 6) metre = 1 / m;
  }
  // Un meuble abrité par une véranda, et ce qu'il porte.
  const abri = e => !!(e.abrite || par.get(e.pose_sur)?.abrite);
  let k = 0; const places = interieur ? attabler({ elements: inventaire.elements, vue, W, H, metre }) : new Map();
  for (const e of aFaire.sort((a, b) => ordre(a) - ordre(b) || b.aire - a.aire)) {
    if (doublons.has(e.id) || env.ecartees?.includes(e.id) || !interieur && montantDeBalcon(e, inventaire.elements) || e.type === 'porte-bûches') continue; const v = (!interieur && e.type === 'poteau' ? appuiPlancher(e) ?? parPied(e) ?? surUnSupport(e) : null) ?? (e.type === 'flammes' ? foyer(e) : e.type === 'spot' ? auPlafond(e) : e.type === 'suspension' && interieur && !e.hors_champ?.length ? suspendue(e) : null) ?? placer(e); avance(++k / aFaire.length, e); if (!v) continue;
    // Posé au ras de son meuble sur l'image, un plan de travail est sur lui, même si le relief le lit plus loin ; bouteilles et bocaux le suivent.
    if (interieur && e.type === 'plan de travail') Object.assign(v, surMeuble(e, ['meuble de cuisine', 'îlot de cuisine'].includes(par.get(e.pose_sur)?.type) ? par.get(e.pose_sur) : null, faits.get(e.pose_sur)?.volume, metre));
    else if (interieur && v.loin && e.pose_sur) Object.assign(v, surComptoir(e, v, objets.filter(o => ['plan de travail', 'table à manger'].includes(o.type) && o.volume && !o.volume.loin).map(o => { const [a, b, c, d] = par.get(o.id).boite; return { boite: [a, b, c, o.type === 'plan de travail' ? d : b + (d - b) * .2], v: o.volume }; }), ([u, b], y) => percer(vue, [u / 1000 * W, b / 1000 * H], 1, y), metre));
    if (interieur && e.type === 'livre') { const max = .42 * metre, k = Math.max(v.l, v.p); if (k > max) { v.l = Math.min(v.l, max); v.p = Math.min(v.p, max); } }
    // Livre et assiette : la silhouette prend la taille de la photo, la place ne bouge pas.
    if (interieur) mettreALaPhoto(v, e, { W, H, f: ctxFocale, metre, vue });
    if ((interieur || abri(e)) && !v.loin && ['table basse', 'table à manger', 'bureau', 'table', 'table de chevet'].includes(par.get(e.pose_sur)?.type) && faits.get(e.pose_sur)?.volume) { const t = faits.get(e.pose_sur).volume; Object.assign(v, vuDenHaut(e, v, t.y + t.h, (a, b, y) => percer(vue, [a / 1000 * W, b / 1000 * H], 1, y), metre)); Object.assign(v, dansPlateau(v, t)); }
    // Les bougies d'un plateau tressé restent dedans.
    if (interieur && !v.loin && e.type === 'bougie' && par.get(e.pose_sur)?.type === 'panier' && faits.get(e.pose_sur)?.volume) Object.assign(v, dansPlateau(v, faits.get(e.pose_sur).volume));
    const place = places.get(e.id); if (place) Object.assign(v, place, { h: Math.max(.7 * metre, Math.min(v.h, (e.type === 'chaise' ? .95 : .78) * metre)), ...(e.type === 'chaise' ? { l: .48 * metre, p: .5 * metre } : {}) });
    // Des cadeaux cachent le pied du sapin : il est au sol, son tronc derrière les cadeaux qu'on voit (sa ramure ne les avale pas), et sa cime reste où la photo la montre.
    if (e.type === 'sapin décoré' && !e.pose_sur && v.y < 1.5 * metre) { const l = inventaire.elements.filter(c => c.type === 'cadeau' && c.boite[0] < e.boite[2] && c.boite[2] > e.boite[0] && c.boite[1] > e.boite[3] - 60).map(c => faits.get(c.id)?.volume).filter(Boolean); const loins = l.map(p => Math.hypot(p.x, p.z)), D = l.length > 1 ? Math.min(Math.max(...loins) + .15 * metre, 1.12 * centile([...loins], .8)) : 0; if (D && (v.y > .1 * metre || D > 1.02 * Math.hypot(v.x, v.z))) { const k = D / Math.hypot(v.x, v.z), r = vue.rayon((e.boite[0] + e.boite[2]) / 2000 * W, e.boite[1] / 1000 * H); v.x *= k; v.z *= k; v.l *= k; v.p *= k; v.y = mediane(l.map(p => p.y)); v.h = 1 + r[1] / Math.hypot(r[0], r[2]) * D - v.y; } }
    if (!interieur && !['poteau', 'flammes', 'applique'].includes(e.type)) { const q = devantMurs(v, objets.filter(o => o.panneau).map(o => o.panneau), .04 * metre); if (q < 1 && q > .55) for (const c of ['x', 'z', 'l', 'h', 'p']) v[c] *= q; }
    if (!interieur && e.type === 'applique') Object.assign(v, surLaFacade(v, objets.filter(o => o.panneau).map(o => o.panneau), .04 * metre));
    if (!interieur && !v.porteur && !v.support && !PENDUS.has(e.type) && !LIBRES.has(e.type) && !['rocher', 'lanterne', 'flammes', 'spot'].includes(e.type) && !e.masque_par && !e.hors_champ?.length) Object.assign(v, aSaBoite({ v, vue, boite: e.boite, W, H }));
    if (!interieur && e.type === 'brasero' && inventaire.masques[e.id] && !e.masque_par && !(v.y > .15 * metre)) { const q = vasqueAuSol({ masque: inventaire.masques[e.id], vue, niveau: v.y }); if (q) Object.assign(v, q, { fixe: true }); }
    if (e.type === 'flammes' && par.get(e.pose_sur)?.type === 'brasero' && faits.get(e.pose_sur)?.volume) { const q = flammesSur(faits.get(e.pose_sur).volume, e.boite.map((k, i) => k / 1000 * (i % 2 ? H : W)), vue); if (q) Object.assign(v, q, { fixe: true }); }
    if (!interieur && e.type === 'cheminée') Object.assign(v, adosser(v, objets.filter(o => o.panneau).map(o => o.panneau), metre));
    // Des chaises cachent les pieds de la table : son bas vu est trompeur, elle est à la profondeur lue sur son plateau.
    if (interieur && !place && e.type === 'table à manger') { const b = e.boite, devant = inventaire.elements.filter(c => c.type === 'chaise' && c.boite[0] < b[2] && c.boite[2] > b[0] && c.boite[3] > b[3] - 15), P = nuage.points(e.id); if (devant.length >= 2 && P.length >= 12) { const k = mediane(P.map(p => Math.hypot(p[0], p[2]))) / Math.hypot(v.x, v.z); if (k > 1.04 && k < 1.5) { v.x *= k; v.z *= k; v.l *= k; v.p = Math.min(v.p, 1.1 * metre); v.h = Math.min(v.h, .78 * metre); } } }
    const m = 1 / metre; let dims = { type: e.type, l: v.l * m, h: v.h * m, p: v.p * m, couleur: rgb(e.couleur), graine: graineDuLieu(e.type, e.boite), ...(e.battants ? { battants: e.battants } : {}), ...(e.type === 'cheminée' && inventaire.elements.some(q => q.type === 'pan de pierre' && q.boite[0] < e.boite[2] && q.boite[2] > e.boite[0] && q.boite[1] < e.boite[3] && q.boite[3] > e.boite[1]) ? { pierre: true } : {}) }; const detente = e.type === 'chaise' && !place && !inventaire.elements.some(t => ['table à manger', 'îlot de cuisine', 'bureau', 'table'].includes(t.type) && (() => { const P = nuage.points(t.id); return P.length && Math.hypot(mediane(P.map(p => p[0])) - v.x, mediane(P.map(p => p[2])) - v.z) * m < 3.4; })()), type3d = detente ? (v.l = Math.max(v.l, .68 * metre), v.p = Math.max(v.p, .68 * metre), v.h = Math.max(v.h, .72 * metre), 'fauteuil') : e.type, f = fabriques[type3d]; if (detente) dims = { ...dims, l: v.l * m, h: v.h * m, p: v.p * m };
    // Un tissu se lit entre l'ombre de ses plis et la lumière ; un siège de détente vu comme une chaise montre sa structure de bois.
    const vif = (detente || ['canapé', 'fauteuil'].includes(e.type)) && photo ? eclat(photo, inventaire.masques[e.id])?.couleur : null, etoffe = vif && etoffeDe(dims.couleur, vif);
    if (detente && etoffe) { const n = nuances(photo, inventaire.masques[e.id]); dims = { ...dims, couleur: etoffe, toison: .3 * etoffe[0] + .59 * etoffe[1] + .11 * etoffe[2] > 140, ...(n ? { bois: n.sombre.map(v => Math.min(255, v * 1.25)) } : {}) }; }
    let brut = null; if (f && ORIENTES.has(e.type) && !place) { const s = orienter({ fabrique: f, dims, v, metre, camera, W, H, masque: inventaire.masques[e.id], cache: cache(e.id), nuage, id: e.id, vers: (detente || e.type === 'fauteuil') && assiseVue(e, inventaire.elements) ? [0, 0] : ['chaise', 'fauteuil', 'canapé'].includes(e.type) ? centre({ type: detente ? 'fauteuil' : e.type, v, elements: inventaire.elements, portee: 3.6 * metre, position: id => { const o = faits.get(id)?.volume, P = o ? null : nuage.points(id); return o ? [o.x, o.z] : P.length > 8 ? [0, 2].map(k => mediane(P.map(p => p[k]))) : null; } }) : null }); if (s) { brut = s.pieces; v.lacet = s.lacet; v.l = s.l * metre; v.p = s.p * metre; } }
    if (e.type === 'chaise' && !detente && !e.vu_par_vitre) { taillerChaise(v, { metre, plancher: interieur }); dims = { ...dims, l: v.l * m, h: v.h * m, p: v.p * m }; brut = null; }
    if (interieur && e.type === 'lit' && !e.vu_par_vitre) {
      const dessus = inventaire.elements.filter(o => o.pose_sur === e.id && o.type === 'plaid'), oreillers = inventaire.elements.filter(o => o.type === 'coussin' && (o.pose_sur === e.id || (o.boite[0] + o.boite[2]) / 2 > e.boite[0] && (o.boite[0] + o.boite[2]) / 2 < e.boite[2] && (o.boite[1] + o.boite[3]) / 2 > e.boite[1] - .5 * (e.boite[3] - e.boite[1]) && (o.boite[1] + o.boite[3]) / 2 < e.boite[3])).map(o => nuage.points(o.id)).filter(P => P.length > 3).map(P => [0, 1, 2].map(k => mediane(P.map(p => p[k]))));
      const lit = poserLit({ lit: [e, ...dessus].flatMap(o => nuage.points(o.id)), oreillers, bornes: env.etendue, metre });
      // Le meuble prend le blanc de sa literie, pas la moyenne du bois, du drap et du plaid.
      if (lit) { Object.assign(v, lit, { fixe: true }); const n = photo ? nuances(photo, inventaire.masques[e.id]) : null; dims = { ...dims, l: v.l / metre, h: v.h / metre, p: v.p / metre, ...(n ? { couleur: n.clair } : {}) }; brut = null; }
    }
    let modele = null; if (f && !place && ['canapé', 'fauteuil'].includes(type3d) && !e.vu_par_vitre) {
      // Un plaid est jeté sur le siège : là où on le voit, le siège est dessous.
      const couvert = [inventaire.masques[e.id], ...inventaire.elements.filter(o => o.pose_sur === e.id && o.type === 'plaid').map(o => inventaire.masques[o.id])].filter(Boolean).reduce(union);
      const t = TAILLES[type3d], V = { ...v, l: v.l * m, h: v.h * m, p: v.p * m, x: v.x * m, y: v.y * m, z: v.z * m }, poses = inventaire.elements.filter(o => o.pose_sur === e.id && ['coussin', 'plaid'].includes(o.type)), essayer = (g, r = 1, siens = []) => affiner({ fabrique: g, dims: { ...dims, l: V.l, h: V.h * r, p: V.p }, v: { ...V, h: V.h * r }, camera, W, H, masque: couvert, second: siens.length ? { masque: siens.map(o => inventaire.masques[o.id]).filter(Boolean).reduce(union), fabrique: d => dossiers({ ...d, x: 0, y: 0, z: 0, lacet: 0, bas: true }, 1).places.flatMap(v => piecesDossier(v, d.couleur)) } : null, poses: poses.filter(o => o.type !== 'plaid' && !siens.includes(o)).map(o => inventaire.masques[o.id]).filter(Boolean), cache: cache(e.id), attendu: { l: t[0], h: t[1] * r, p: t[2] }, oeil: m, ...(rapide ? { tours: siens.length ? [0, 25, -25] : [0] } : siens.length ? { tours: [0, 20, -20, 40, -40] } : {}) });
      // De gros coussins de la même étoffe que lui sont ses dossiers : la structure basse est prise, sauf si sa silhouette va nettement moins bien.
      // Habillé jusqu'au sol ou sur pieds de bois : des deux formes de fauteuil, la silhouette de la photo dit laquelle.
      const plein = type3d === 'fauteuil' && fabriques['fauteuil rembourré'], q0 = essayer(f), gros = e.type === 'canapé' ? poses.filter(o => estDossier(o, e)) : [], bas = plein || (gros.length ? fabriques['canapé à dossiers'] : null), qp = plein ? essayer(plein) : null, un = !plein && bas && essayer(bas, .84, gros), q1 = (gros.length === 1 ? autresDossiers(poses, e, gros) : []).map(c => essayer(bas, .84, [...gros, c])).reduce((a, b) => b.note > a.note ? b : a, un), q = qp && qp.note > q0.note + .02 ? qp : q1 && q1.note > .6 ? q1 : q0; if (q === qp) modele = 'fauteuil rembourré'; else if (q === q1) { modele = 'canapé à dossiers'; v.bas = true; }
      // Une silhouette qu'aucun canapé droit n'explique : un canapé d'angle est essayé des deux côtés et dans les quatre sens de la pièce.
      let coin = null; if (e.type === 'canapé' && interieur && e.aire > 2 && deuxAiles(nuage.points(e.id), metre)) {
        const juger = b => { const d = profondeurDe({ fabrique: fabriques[b.modele ?? modele ?? e.type], dims, b, camera, W, H, nuage, id: e.id, oeil: m }); return b.note - 3 * d.relief - d.decalage; };
        const c = angleDe({ fabriques, dims, V, masque: couvert, poses: poses.filter(o => o.type !== 'plaid').map(o => inventaire.masques[o.id]).filter(Boolean), cache: cache(e.id), camera, W, H, vue, oeil: m, juger, rapide }); if (c && c.juge > juger(q) + .03) coin = c; }
      if (coin) { modele = coin.modele; v.angle = true; for (const c of ['x', 'z', 'l', 'h', 'p']) v[c] = coin[c] * metre; v.lacet = coin.lacet; brut = fabriques[modele]({ ...dims, ...(etoffe ? { couleur: etoffe } : {}), l: coin.l, h: coin.h, p: coin.p }); }
      else if (q.gain > .01 || modele) { for (const c of ['x', 'z', 'l', 'h', 'p']) v[c] = q[c] * metre; v.lacet = q.lacet; brut = (modele ? bas : f)({ ...dims, ...(modele && etoffe ? { couleur: etoffe } : {}), l: v.l * m, h: v.h * m, p: v.p * m }); } }
    const rosace = e.type === 'conduit' && inventaire.masques[e.id] ? rosaceDe(inventaire.masques[e.id]) : null; if (rosace) brut = fabriques.conduit({ ...dims, rosace });
    if (e.type === 'bateau' && inventaire.masques[e.id] && entraverser(v, { boite: cadre(inventaire.masques[e.id]), vue, metre })) { v.fixe = true; dims = { ...dims, l: v.l / metre, h: v.h / metre, p: v.p / metre }; brut = null; }
    // Une luge est basse : plus haut, on a mesuré avec elle ce qui est dressé derrière.
    if (e.type === 'luge' && v.h > .45 * metre) { v.h = .45 * metre; v.fixe = true; dims = { ...dims, h: .45 }; brut = null; }
    const pieces = habiller(v, brut ?? (v.tete ? formeLit(dims) : f?.(dims)) ?? [{ triangles: pave(dims.l, dims.h, dims.p), couleur: dims.couleur, rugosite: .7 }], metre);
    const o = { id: e.id, type: e.type, ...(rosace ? { rosace } : {}), ...(modele ? { modele } : type3d !== e.type ? { modele: type3d } : {}), ...(etoffe ? { etoffe } : {}), volume: v, pieces, simple: !f, ...(aCote.has(e.id) ? { support: aCote.get(e.id) } : e.pose_sur && !v.loin ? { support: e.pose_sur } : {}) }; objets.push(o); faits.set(e.id, o);
  }
  // Un porte-bûches a un arceau à chaque bout du tas ; celui que la photo ne montre pas est déduit de l'autre.
  for (const e of inventaire.elements.filter(e => e.type === 'porte-bûches')) {
    const u = (e.boite[0] + e.boite[2]) / 2, dx = b => Math.max(b[0] - u, u - b[2], 0), tas = inventaire.elements.filter(o => o.type === 'bûches' && faits.get(o.id)?.volume).sort((a, b) => dx(a.boite) - dx(b.boite))[0]; if (!tas) continue;
    const b = faits.get(tas.id).volume, a = b.lacet * Math.PI / 180, l = .03 * metre, bouts = [-1, 1].map(s => ({ x: b.x + s * Math.cos(a) * (b.l + l) / 2, z: b.z - s * Math.sin(a) * (b.l + l) / 2 })), px = q => vue.pixel([q.x, b.y + b.h / 2 - 1, q.z])?.[0] ?? Infinity; bouts.sort((p, q) => Math.abs(px(p) - u / 1000 * W) - Math.abs(px(q) - u / 1000 * W));
    const vu = inventaire.elements.filter(o => o.type === 'porte-bûches').length > 1, h = b.h * 1.04;
    bouts.slice(0, vu ? 1 : 2).forEach((q, i) => { const v = { ...b, x: q.x, z: q.z, l, h, p: b.p * .9, fixe: true }, o = { id: i ? `arceau-oppose-${e.id.match(/\d+$/)?.[0] ?? 1}` : e.id, type: e.type, ...(i ? { deduit: true } : {}), volume: v, pieces: habiller(v, fabriques[e.type]({ l: v.l / metre, h: v.h / metre, p: v.p / metre, couleur: rgb(e.couleur) }), metre) }; objets.push(o); faits.set(o.id, o); });
  }
  // Fours, tiroirs et placards empilés partagent une façade : leurs pièces sont refaites à leur nouvelle place.
  if (interieur) contreLeMur(objets, { elements: inventaire.elements, faits, objets });
  // Un petit objet vu ne reste pas derrière le mur ou la cheminée contre lesquels il est posé.
  if (interieur) devantLesCaches(objets, { elements: inventaire.elements, vue, W, H, metre });
  if (interieur) for (const id of empiler(objets, { inventaire, vue, W, H })) { const o = faits.get(id), v = o.volume, f = fabriques[o.type]; if (f) o.pieces = habiller(v, f({ type: o.type, l: v.l / metre, h: v.h / metre, p: v.p / metre, couleur: rgb(par.get(id).couleur), graine: 1 }), metre); }
  if (interieur) garnir(objets, { inventaire, vue, W, H, metre });
  // Dans une véranda, coussins et plaids habillent leurs sièges comme dans une pièce.
  else if (inventaire.elements.some(abri)) garnir(objets, { inventaire: { ...inventaire, elements: inventaire.elements.filter(abri) }, vue, W, H, metre });
  if (interieur) garnirLit(objets, { inventaire, vue, W, H, metre, blanc: id => photo && inventaire.masques[id] ? nuances(photo, inventaire.masques[id])?.clair ?? null : null });
  if (interieur) cacheDeduit(objets, { elements: inventaire.elements, vue, W, H });
  if (interieur) devantVus(objets, { inventaire, vue, W, H });
  if (!interieur) for (const o of objets.filter(o => o.volumeDe && o.dalle && ['terrasse', 'porche'].includes(o.type))) {
    const c = prolongerPorche(o.dalle.contour, o.dalle.y, objets.filter(p => p.type === 'poteau' && p.volume).map(p => p.volume), objets.filter(p => p.panneau).map(p => ({ axe: p.panneau.axe, valeur: p.panneau.valeur, long: (u => [Math.min(...u), Math.max(...u)])(p.panneau.contour.map(q => q[0])) })), metre);
    if (c !== o.dalle.contour) { o.dalle.contour = c; o.pieces = [{ ...o.pieces[0], triangles: couche(c, o.dalle.y - o.dalle.epaisseur, o.dalle.epaisseur) }]; }
  }
  // Garde-corps, escaliers, guirlandes : après les volumes, car ils s'y accrochent.
  const ctx = { niveaux, cadrer: !interieur, baie: piece.murs.find(m => m.baie) ?? null, metre, inventaire, nuage, faits, planchers: () => objets.filter(o => o.dalle && niveaux.has(o.id)).map(o => ({ ...o.dalle, boite: par.get(o.id)?.boite })), W, H, focale: focale(camera.champ, H), etendue: env.etendue }, dedans3d = inventaire.elements.filter(e => !e.vu_par_vitre), etage = piece.plafonds.length > 1 ? Math.min(...piece.plafonds.map(p => p.valeur)) + .12 : undefined;
  const limons = new Map(interieur ? dedans3d.filter(e => e.type === 'escalier').map(e => [limonDe(e, inventaire.elements), e.id]).filter(([l]) => l).map(([l, id]) => [l.id, id]) : []); ctx.limons = limons;
  // L'escalier arrive à l'étage dont le plafond est au-dessus de lui sur la photo, pas au plus bas de la pièce.
  const etageDe = e => { const l = piece.plafonds.filter(p => { const b = p.e.boite; return Math.min(b[2], e.boite[2]) - Math.max(b[0], e.boite[0]) > .5 * (e.boite[2] - e.boite[0]) && b[1] < e.boite[1] && b[3] > e.boite[1] - 40; }).map(p => p.valeur); return l.length && piece.plafonds.length > 1 ? Math.min(...l) + .12 : etage; };
  const volee = (e, c) => { const r = escalier(e, c, etageDe(e)), l = r && [...limons].find(([, id]) => id === e.id); return l ? { ...r, limon: rgb(par.get(l[0]).couleur), limonId: l[0] } : r; };
  for (const [type, f] of [...(interieur ? [['escalier', volee], ['garde-corps', (e, c) => { if (limons.has(e.id)) return null; const v = [...new Set(limons.values())].map(id => [par.get(id), faits.get(id)?.ligne]).find(([s, l]) => l?.cotes && borde(e, s)); return (v && rampeIntegree(e, v[1], c, etageDe(v[0]) - .12)) ?? gardeCorps(e, c); }]] : [['escalier', perron], ['garde-corps', (e, c) => gardeCorps(e, c) ?? clotureSurPoteaux(e, c)]])]) for (const e of dedans3d.filter(e => e.type === type)) { const r = f(e, ctx); if (!r) continue; const o = { id: e.id, type, ligne: r, plan: type === 'garde-corps' ? r.plan ?? planDe(e, ctx) : undefined, pieces: r.pieces }; objets.push(o); faits.set(e.id, o); }
  // Une clôture sans garde-corps construit à sa place est une rambarde à lisses avec poteaux : construite comme un garde-corps sans verre.
  for (const e of cloturesSansGarde(dedans3d.filter(e => e.type === 'clôture' && !faits.has(e.id)), dedans3d.filter(e => e.type === 'garde-corps' && faits.has(e.id)))) { const r = gardeCorps({ ...e, type: 'garde-corps' }, ctx); if (!r) continue; const o = { id: e.id, type: 'garde-corps', ligne: r, plan: r.plan, pieces: r.pieces }; objets.push(o); faits.set(e.id, o); }
  if (!interieur) for (const g of objets.filter(o => o.type === 'garde-corps' && o.ligne?.plan?.axe === 2 && !o.ligne.rampe)) for (const o of objets.filter(o => o.volumeDe && o.dalle && ['terrasse', 'porche'].includes(o.type))) {
    const x = g.ligne.points.map(p => p[0]), c = retenirAuGardeCorps(o.dalle.contour, o.dalle.y, { x: [Math.min(...x), Math.max(...x)], profondeur: -g.ligne.plan.valeur, y: g.ligne.points[0][1] }, metre);
    if (c !== o.dalle.contour) { o.dalle.contour = c; o.pieces = [{ ...o.pieces[0], triangles: couche(c, o.dalle.y - o.dalle.epaisseur, o.dalle.epaisseur) }]; poserSurPlancher(g.ligne, o.dalle.y, metre); }
  }
  if (!interieur) for (const o of objets.filter(o => o.volumeDe && o.dalle && ['terrasse', 'porche'].includes(o.type))) {
    const etendue = u => [Math.min(...u), Math.max(...u)], cotes = objets.filter(p => p.panneau?.axe === 0).map(p => ({ valeur: p.panneau.valeur, long: etendue(p.panneau.contour.map(q => q[0])) })), fonds = objets.filter(g => g.type === 'garde-corps' && g.ligne?.plan?.axe === 2 && !g.ligne.rampe).map(g => ({ valeur: g.ligne.plan.valeur, long: etendue(g.ligne.points.map(p => p[0])), ...(g.ligne.plan.ancre ? { portee: 2, ligne: g.ligne } : {}) }));
    for (const f of fonds) if (f.ligne) poserSurPlancher(f.ligne, o.dalle.y, metre);
    const c = joindrePlancher(o.dalle.contour, cotes, fonds, metre); if (c !== o.dalle.contour) { o.dalle.contour = c; o.pieces = [{ ...o.pieces[0], triangles: couche(c, o.dalle.y - o.dalle.epaisseur, o.dalle.epaisseur) }]; }
  }
  if (interieur) {
    relierGardes(objets, { metre });
    const m = plancherDeMezzanine(objets, { etendue: env.etendue, metre }); if (m) objets.push(m);
    rangerSurMezzanine(objets, { mezzanine: m, etendue: env.etendue, metre, refaire: (o, v) => { const f = fabriques[o.type]; return f ? habiller(v, f({ type: o.type, l: v.l / metre, h: v.h / metre, p: v.p / metre, couleur: rgb(par.get(o.id).couleur), graine: 1 }), metre) : o.pieces; } });
    for (const e of inventaire.elements.filter(e => e.type === 'pan de pierre' && !e.vu_par_vitre).sort((a, b) => b.aire - a.aire)) { const o = panDePierre(e, { nuage, objets, metre }); if (o) { objets.push(o); faits.set(e.id, o); } }
  }
  if (!interieur) for (const o of objets.filter(o => o.type === 'garde-corps' && o.ligne?.plan && !o.ligne.rampe)) {
    const g = o.ligne, { axe, valeur } = g.plan, k = 2 - axe, t = g.points.map(p => p[k]), y = g.points[0][1]; if (g.points.some(p => Math.abs(p[1] - y) > .02)) continue; const P = (t, h) => axe === 0 ? [valeur, y + h, t] : [t, y + h, valeur];
    const s = suiteDuGardeCorps({ a: Math.min(...t), b: Math.max(...t), valeur }, objets.filter(p => p.type === 'poteau' && p.volume && par.get(p.id)).map(p => ({ t: k ? p.volume.z : p.volume.x, valeur: axe ? p.volume.z : p.volume.x, l: Math.max(p.volume.l, p.volume.p), bas: par.get(p.id).boite[3] })), objets.filter(e => e.type === 'escalier' && e.ligne?.cotes?.[0].axe === k).map(e => e.ligne.cotes.map(c => c.haut[k])), t => { const p = P(t, g.hauteur); p[1] -= 1; return vue.pixel(p)?.[1] / H * 1000; }, metre, objets.filter(q => q !== o && q.type === 'garde-corps' && q.ligne?.plan?.axe === axe && !q.ligne.rampe && Math.abs(q.ligne.plan.valeur - valeur) < 1.3 * metre && Math.abs(q.ligne.points[0][1] - y) < .6 * metre).map(q => q.ligne.points.map(p => p[k]))); if (!s) continue;
    // Planches jointives : la photo ne montre rien au travers. Ses planches sont celles du garde-corps qu'il prolonge.
    const lire = (h0, h1) => { const l = []; if (photo) for (let i = 1; i < 24; i++) for (let j = 0; j < 6; j++) { const p = P(s[0] + (s[1] - s[0]) * i / 24, g.hauteur * (h0 + (h1 - h0) * j / 5)); p[1] -= 1; const q = vue.pixel(p); if (q && q[0] >= 0 && q[1] >= 0 && q[0] < W && q[1] < H) { const n = 3 * (Math.floor(q[1] * photo.height / H) * photo.width + Math.floor(q[0] * photo.width / W)); l.push([photo.data[n], photo.data[n + 1], photo.data[n + 2]]); } } return l; };
    if (!g.verre && jointif(lire(1.12, 1.6), lire(.15, .7))) g.espacement = .05 * metre;
    const points = [0, .5, 1].map(i => P(s[0] + (s[1] - s[0]) * i, 0)), up = (p, d) => [p[0], p[1] + d, p[2]], n = Math.round((s[1] - s[0]) / g.espacement), tiges = Array.from({ length: n + 1 }, (_, i) => P(s[0] + (s[1] - s[0]) * i / n, 0));
    const r = { id: `suite-${o.id}`, type: 'garde-corps', deduit: true, plan: g.plan, ligne: { points, hauteur: g.hauteur, plan: g.plan, espacement: g.espacement, verre: false }, pieces: [{ couleur: g.pieces[0].couleur, rugosite: .5, triangles: [...points.flatMap(p => barre(p, up(p, g.hauteur), .014, 4)), ...barre(up(points[0], g.hauteur), up(points[2], g.hauteur), .014, 6), ...tiges.flatMap(p => barre(p, up(p, g.hauteur), .005, 4))] }] }; objets.push(r); faits.set(r.id, r);
  }
  // Ce qui est posé sur un escalier tient sur une seule marche : celle où tombe le rayon de son pied, à la distance et à la taille que cela donne.
  if (!interieur) for (const o of objets.filter(o => o.volume && par.get(o.id)?.pose_sur && faits.get(par.get(o.id).pose_sur)?.ligne?.marches)) {
    const e = par.get(o.id), l = faits.get(e.pose_sur).ligne, pose = surMarche(l, y => percer(vue, [(e.boite[0] + e.boite[2]) / 2000 * W, e.boite[3] / 1000 * H], 1, y)); if (!pose || e.hors_champ?.length || Math.abs(pose[1] - o.volume.y) < .02 * metre && Math.hypot(pose[0], pose[2]) > Math.hypot(o.volume.x, o.volume.z)) continue; // déjà sur sa marche, et pas enfoncé dans la suivante
    const v = o.volume, D = Math.hypot(pose[0], pose[2]), r = vue.rayon((e.boite[0] + e.boite[2]) / 2000 * W, e.boite[1] / 1000 * H), h = 1 + r[1] / Math.hypot(r[0], r[2]) * D - pose[1], large = (e.boite[2] - e.boite[0]) / 1000 * W / ctxFocale * Math.hypot(D, 1); if (!(h > .3 * v.h && h < 3 * v.h)) continue;
    Object.assign(v, { x: pose[0], y: pose[1], z: pose[2], h, l: Math.min(large, h), p: Math.min(large, h) }); const f = fabriques[o.modele ?? o.type]; if (f) o.pieces = habiller(v, f({ type: o.type, l: v.l / metre, h: v.h / metre, p: v.p / metre, couleur: rgb(e.couleur), graine: 1 }), metre);
  }
  // Porche de service : un petit auvent non construit, son poteau, son plancher et ses marches.
  if (!interieur) for (const t of dedans3d.filter(e => e.type === 'toit' && !objets.some(o => o.id === e.id))) {
    const murs = objets.filter(o => o.panneau).map(o => o.panneau), [a, p] = dedans3d.filter(e => e.type === 'poteau' && faits.get(e.id)?.volume).map(e => [auvent({ toit: t, poteau: e, murs, vue, W, H, metre, focale: ctxFocale }), e]).find(([a]) => a) ?? []; if (!a) continue;
    const { x, z, bas, haut, epaisseur } = a, tour = [[x[0], z[0]], [x[1], z[0]], [x[1], z[1]], [x[0], z[1]]], points = tour.map(([x, z]) => [x, haut + epaisseur, z]), contour = tour.map(([x, z]) => [x, -z]), couleur = rgb(par.get(p.id).couleur), v = Object.assign(faits.get(p.id).volume, { x: a.poteau[0], z: a.poteau[1], y: bas, h: haut - bas, l: .15 * metre, p: .15 * metre, lacet: 0 });
    objets.push({ id: t.id, type: 'toit', pan: { points, epaisseur }, pieces: [{ couleur: rgb(t.couleur), rugosite: .5, triangles: pan(points, epaisseur) }] }); env.porteurs?.set(p.id, t.id);
    faits.get(p.id).pieces = habiller(v, fabriques.poteau?.({ type: 'poteau', l: .15, h: v.h / metre, p: .15, couleur, graine: 1 }) ?? [{ triangles: pave(.15, v.h / metre, .15), couleur, rugosite: .7 }], metre);
    const plancher = { id: `plancher-${t.id}`, type: 'porche', deduit: true, volumeDe: true, dalle: { contour, y: bas, epaisseur: Math.min(bas, .14 * metre) }, pieces: [{ couleur, rugosite: .75, triangles: couche(contour, bas - Math.min(bas, .14 * metre), Math.min(bas, .14 * metre)) }] }; objets.push(plancher); faits.set(plancher.id, plancher);
    for (const e of dedans3d.filter(e => e.type === 'escalier' && !faits.has(e.id) && e.boite[0] < p.boite[2] + 60 && e.boite[2] > t.boite[0] - 60 && Math.abs(e.boite[1] - p.boite[3]) < 60)) { const c = marchesAuMur(e, a, { vue, W, H, metre }), r = c ? { ...c, pieces: [{ couleur: rgb(e.couleur), rugosite: .7, triangles: Array.from({ length: c.marches }, (_, i) => { const [B, T] = c.points, l = Math.abs(T[0] - B[0]) / c.marches, h = (T[1] - B[1]) * (i + 1) / c.marches; return poser(pave(l, h, c.largeur), { position: [B[0] + (T[0] - B[0]) * (i + .5) / c.marches, B[1], B[2]] }); }).flat() }] } : perron(e, { ...ctx, faits: new Map([[plancher.id, plancher]]), etroit: true }); if (!r) continue; const o = { id: e.id, type: 'escalier', ligne: r, pieces: r.pieces }; objets.push(o); faits.set(e.id, o); }
  }
  // Un mur sans pignon s'arrête sous le plus haut toit qui le couvre.
  if (!interieur) { const pans = objets.filter(o => o.type === 'toit' && o.pan); for (const mur of objets.filter(o => o.panneau && !o.pignon)) {
    const { axe, valeur, epaisseur, contour } = mur.panneau, u = contour.map(p => p[0]), a = Math.min(...u), b = Math.max(...u), bas = Math.min(...contour.map(p => p[1])), haut = Math.max(...contour.map(p => p[1])), l = [];
    for (let i = 0; i <= 8; i++) { const s = a + (b - a) * (.04 + .92 * i / 8), y = pans.map(t => sousToit(repere(t.pan.points), 0, axe === 0 ? [valeur, s] : [s, valeur])).filter(y => y !== null); if (y.length) l.push(Math.max(...y)); }
    const max = l.length >= 3 ? Math.min(...l) : Infinity; if (max > haut - .02 || max < bas + 1.7 * metre) continue; const c = couper(contour, 1, -99, max); if (c.length < 3) continue;
    mur.panneau.contour = c; mur.pieces[0].triangles = surMur(prisme(c, epaisseur), axe, valeur + (axe === 2 ? -1 : Math.sign(valeur)) * epaisseur / 2);
  } }
  // Une façade arrêtée avant le coin rejoint le mur de côté, si la photo montre bien la maison à cet endroit.
  if (!interieur) {
    const FOND = new Set(['ciel', 'forêt', 'conifère', 'arbre nu', 'buisson', 'relief', 'colline', 'montagne', 'neige au sol', 'terrain', 'herbe', 'chemin', 'eau', 'rocher']), corps = inventaire.elements.filter(e => !e.vu_par_vitre && !FOND.has(e.type) && inventaire.masques[e.id]).map(e => inventaire.masques[e.id]), bits = corps.length ? decompresser(corps.reduce(union)) : null, murs = objets.filter(o => o.panneau);
    const estMur = ([x, y, z]) => { const p = vue.pixel([x, y - 1, z]); return !!p && p[0] >= 0 && p[1] >= 0 && p[0] < W && p[1] < H && !!bits[Math.floor(p[1]) * W + Math.floor(p[0])]; };
    if (bits) for (const { i, contour } of fermerCoins(murs.map(o => ({ ...o.panneau, pignon: o.pignon })), estMur, metre)) { const o = murs[i], { axe, valeur, epaisseur } = o.panneau; o.panneau.contour = contour; o.pieces[0].triangles = surMur(prisme(contour, epaisseur), axe, valeur - epaisseur / 2); }
  }
  if (interieur) { const gardes = objets.filter(o => o.type === 'garde-corps' && par.get(o.id) && o.ligne?.points && !o.ligne.rampe).map(o => ({ boite: par.get(o.id).boite, ligne: o.ligne, plan: o.plan }));
    for (const o of objets.filter(o => o.type === 'mur' && o.paroi && par.get(o.id))) { const { axe, valeur, long, vert, epaisseur: E } = o.paroi, y = piedDeMur(o.paroi, par.get(o.id).boite, gardes); if (y === null) continue; o.pieces[0].triangles.push(...surMur(murPerce(long, [y, vert[0]], [], E), axe, valeur - Math.sign(-valeur || 1) * E * .5)); o.paroi.vert = [y, vert[1]]; } }
  // Les poteaux vus sous un plancher donnent son épaisseur, et la hauteur de la neige à leur pied.
  const reperes = []; if (!interieur) for (const [id, l] of Map.groupBy(objets.filter(o => o.type === 'poteau' && o.volume?.plancher), o => o.volume.plancher)) {
    const f = objets.find(o => o.id === id && o.dalle); if (!f) continue; const Me = inventaire.masques[id], basses = new Map(); if (Me) for (let i = 0; i < Me.plages.length; i += 2) { const r = Math.floor(Me.plages[i] / Me.w), a = Me.plages[i] - r * Me.w, b = a + Me.plages[i + 1]; for (let k = Math.ceil(a / Me.w * 40 - .5); (k + .5) / 40 * Me.w < b; k++) basses.set(k, r + 1); }
    const rives = [...basses].flatMap(([k, r]) => { const q = vue.rayon((k + .5) / 40 * W, r / Me.h * H), d = bordDevant(f.dalle.contour, q); return d === null ? [] : [1 + q[1] / Math.hypot(q[0], q[2]) * d]; }), rive = basDeRive(rives, f.dalle.y, metre), ep = rive !== null ? f.dalle.y - rive : epaisseurVue(f.dalle.y, l.map(o => o.volume.tete), metre); if (ep) { f.dalle.epaisseur = Math.min(ep, f.dalle.y); f.pieces[0].triangles = couche(f.dalle.contour, f.dalle.y - f.dalle.epaisseur, f.dalle.epaisseur); }
    for (const o of l) { const v = o.volume, haut = f.dalle.y - f.dalle.epaisseur, pied = Math.max(-.4 * metre, Math.min(haut - .08 * metre, v.pied)); if (!par.get(o.id).hors_champ?.length) reperes.push({ x: v.x, z: v.z, y: pied }); v.y = Math.min(0, pied) - .05 * metre; v.h = haut - v.y; o.pieces = [{ ...o.pieces[0], triangles: poser(pave(v.l, v.h, v.p), { position: [v.x, v.y, v.z] }) }]; }
  }
  // Les façades ont leur forme finale : on peut les percer là où la photo montre un escalier derrière une vitre.
  if (!interieur) derriereVitres(objets, { inventaire, vue, W, H, metre });
  // Un poteau au pied caché descend au plancher, dans le plan du garde-corps, et s'arrête sous le toit qui le couvre.
  if (!interieur && niveaux.size) {
    // Un garde-corps déduit n'a pas de boîte sur la photo : la sienne se projette.
    const cadreDe = l => { const q = [l.points[0], l.points.at(-1)].flatMap(p => [0, l.hauteur].map(h => vue.pixel([p[0], p[1] + h - 1, p[2]]))).filter(Boolean), x = q.map(p => p[0] / W * 1000), y = q.map(p => p[1] / H * 1000); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
    const gardes = objets.filter(o => o.type === 'garde-corps' && o.plan && !o.ligne?.rampe).map(o => ({ boite: par.get(o.id)?.boite ?? cadreDe(o.ligne), plan: o.plan })), toits = objets.filter(o => o.type === 'toit' && o.pan);
    for (const o of objets.filter(o => o.type === 'poteau' && o.volume && o.volume.y > .02)) {
      const v = o.volume, sols = [...new Set(niveaux.values())].filter(y => y < v.y + .1), plancher = sols.length ? Math.max(...sols) : 0, r = dansGardeCorps({ boite: par.get(o.id).boite, gardes, pos: [v.x, v.z], plancher, vue, W, H, recul: Math.max(v.l, v.p) / 2 + .05 * metre }), p = r ? { ...v, ...r, lacet: 0 } : { ...v };
      const c = toits.map(t => sousToit(repere(t.pan.points), t.pan.epaisseur, [p.x, p.z])).filter(y => y !== null && y > p.y + 1.7 * metre).sort((a, b) => a - b)[0]; if (c !== undefined && p.y + p.h > c) p.h = c - p.y;
      if (!r && p.h === v.h) continue; o.volume = p; o.pieces = [{ ...o.pieces[0], triangles: poser(pave(p.l, p.h, p.p), { lacet: p.lacet, position: [p.x, p.y, p.z] }) }];
    }
  }
  // Le versant caché, déduit par symétrie, va en réalité jusqu'au poteau qui le porte : sa pente, prolongée, en touche le sommet.
  if (!interieur) for (const t of objets.filter(o => o.type === 'toit' && o.symetrique && o.pan)) { const pts = jusquAuPoteau(t.pan.points, objets.filter(o => o.type === 'poteau' && o.volume).map(o => o.volume), metre); if (pts) { t.pan.points = pts; t.pieces[0].triangles = pan(pts, t.pan.epaisseur); } }
  // Le toit plat d'une maison qui n'en a qu'un, coupé par l'arbre qui le cache, couvre pourtant tous ses murs.
  if (!interieur) for (const t of objets.filter(o => o.type === 'toit' && o.pan && !o.deduit)) { const seul = objets.filter(o => o.type === 'toit' && o.pan).length === 1 ? abriter(t.pan.points, objets.filter(o => o.type === 'mur' && o.panneau).map(o => o.panneau), .15 * metre, metre) : null; if (seul) { t.pan.points = seul; t.pieces[0].triangles = pan(seul, t.pan.epaisseur); continue; } const pts = couvrir(t.pan.points, objets.filter(o => o.type === 'mur' && o.panneau).map(o => o.panneau), metre, { autres: objets.filter(o => o !== t && o.type === 'toit' && o.pan).map(o => o.pan.points) }); if (pts) { t.pan.points = pts; t.pieces[0].triangles = pan(pts, t.pan.epaisseur); } }
  // Un foyer dehors, sous un toit : son conduit se lit au-dessus de lui.
  if (!interieur && photo && !conduits.length) for (const o of objets.filter(o => o.type === 'cheminée' && o.volume)) { const c = conduitVu(o.volume, objets.filter(t => t.type === 'toit' && t.pan).map(t => t.pan), { vue, photo, metre }); if (c) objets.push({ id: `conduit-de-${o.id}`, type: 'conduit', deduit: true, volume: c, pieces: habiller(c, fabriques.conduit({ l: c.l / metre, h: c.h / metre }), metre) }); }
  // Un poteau debout sous le bord d'un toit monte jusqu'à lui si la photo le montre continuer, même teinte, au-dessus de son masque.
  // Celui qui porte un plancher s'arrête dessous.
  if (!interieur && photo) for (const o of objets.filter(o => o.type === 'poteau' && o.volume && !o.volume.porteur)) { const p = o.volume, porte = env.porteurs?.get(o.id), pans = objets.filter(t => t.type === 'toit' && t.pan && (!porte || t.id === porte || t.symetrique === porte)).map(t => t.pan), y = porte ? sousLePan(p, pans, metre) : rejoindre(p, pans, { vue, photo, metre, couleur: o.pieces[0].couleur }); if (y) { p.h = y - p.y; o.pieces = [{ ...o.pieces[0], triangles: poser(pave(p.l, p.h, p.p), { lacet: p.lacet ?? 0, position: [p.x, p.y, p.z] }) }]; } }
  // Après les poteaux : le toit avancé jusqu'au pignon ne doit pas en étirer un jusqu'à lui.
  if (!interieur) facadesEnPignon(objets, { inventaire, vue, W, H, metre });
  // L'auvent d'un porche couvre l'espace entre le mur et ses poteaux.
  if (!interieur) for (const t of objets.filter(o => o.type === 'toit' && o.pan && !o.deduit && par.get(o.id))) {
    const pts = auventPorche({ toit: par.get(t.id), poteaux: objets.filter(o => o.type === 'poteau' && o.volume && par.get(o.id)).map(o => ({ boite: par.get(o.id).boite, x: o.volume.x, z: o.volume.z })), murs: objets.filter(o => o.panneau && o.type === 'mur').map(o => o.panneau), vue, W, H, metre });
    if (pts) { t.pan.points = pts; t.auvent = true; t.pieces = [{ ...t.pieces[0], triangles: pan(pts, t.pan.epaisseur) }]; }
  }
  if (!interieur) for (const o of charpenteOuverte({ inventaire, nuage, panneaux: objets.filter(o => o.panneau).map(o => o.panneau), metre })) if (!faits.has(o.id)) { objets.push(o); faits.set(o.id, o); }
  // Les guirlandes viennent en dernier : elles s'accrochent aux garde-corps, poutres, poteaux et portes déjà en place.
  for (const e of dedans3d.filter(e => e.type.startsWith('guirlande'))) for (const [i, r] of (guirlande(e, ctx) ?? []).entries()) { const o = { id: i ? `${e.id}-fil-${i + 1}` : e.id, type: e.type, ligne: r, pieces: r.pieces }; objets.push(o); if (!i) faits.set(e.id, o); }
  // Dehors, le pan de mur qui cache un garde-corps vu sur la photo est coupé.
  if (!interieur) for (const mur of objets.filter(o => o.panneau && !o.pignon)) for (const g of objets.filter(o => o.type === 'garde-corps' && o.ligne?.points)) {
    const { axe, valeur, epaisseur } = mur.panneau, baies = objets.filter(o => o.baie && o.baie.axe === axe && Math.abs(o.baie.valeur - valeur) < .1).map(o => { const u = o.baie.contour.map(p => p[0]); return [Math.min(...u), Math.max(...u)]; }).filter(([a, b]) => { const u = mur.panneau.contour.map(p => p[0]); return b > Math.min(...u) && a < Math.max(...u); });
    const c = couperMur(mur.panneau, baies, g.ligne); if (!c) continue; if (!c.length) { objets.splice(objets.indexOf(mur), 1); break; }
    mur.panneau.contour = c; mur.pieces[0].triangles = surMur(prisme(c, epaisseur), axe, valeur + (axe === 2 ? -1 : Math.sign(valeur)) * epaisseur / 2);
  }
  // Ce qu'on voit par les vitres : sol enneigé, eau, arbres, posés dehors à leur distance.
  if (!interieur) {
    const sols = ['neige au sol', 'terrain', 'herbe', 'chemin'].map(t => inventaire.elements.find(e => e.type === t && !e.vu_par_vitre)).filter(Boolean).sort((a, b) => b.aire - a.aire), etang = inventaire.elements.filter(e => e.type === 'eau' && !e.vu_par_vitre && inventaire.masques[e.id]).sort((a, b) => b.aire - a.aire)[0];
    // La rive se lit d'abord : un muret donne le niveau de l'eau, dont dépend tout le paysage.
    // Sans muret pour le dire, la glace affleure presque : une dizaine de centimètres sous la neige de la rive.
    let eau = -.07, terre = null, eauVue = null, ligne = null;
    if (etang && sols[0]) {
      const dessus = inventaire.elements.filter(e => !e.vu_par_vitre && sols.some(s => s.id === e.pose_sur) && inventaire.masques[e.id]); terre = decompresser([...sols, ...dessus].map(e => inventaire.masques[e.id]).reduce(union)); eauVue = decompresser(inventaire.masques[etang.id]);
      // Un objet posé au sol n'est pas de l'eau, même si le masque du lac déborde sur lui.
      for (const e of dessus) { const { plages } = inventaire.masques[e.id]; for (let k = 0; k < plages.length; k += 2) eauVue.fill(0, plages[k], plages[k] + plages[k + 1]); }
      // La berge ne garde que ce qui tient à la rive : voir rivage().
      const debout = inventaire.elements.filter(e => !e.vu_par_vitre && ['forêt', 'conifère', 'feuillu', 'arbre nu', 'buisson', 'maison', 'mur', 'toit', 'terrasse', 'porche'].includes(e.type) && inventaire.masques[e.id]);
      if (debout.length) { const racines = decompresser(debout.map(e => inventaire.masques[e.id]).reduce(union)), rive = rivage({ terre, eau: eauVue, racines, W, H }); if (rive.some(v => v)) terre = rive; }
      // Plusieurs pierres au ras de l'eau : c'est un muret. Il passe par les pierres vues sur la photo ; sous lui, tout est glace, même enneigée.
      const auBord = o => { const b = par.get(o.id)?.boite; if (!b) return false; const u = Math.round((b[0] + b[2]) / 2000 * W), v = Math.round(b[3] / 1000 * H); for (let d = 1; d < H * .035; d++) if (eauVue[Math.min(H - 1, v + d) * W + u]) return true; return false; };
      ligne = derriereMarches(ligneDePierres(objets.filter(o => o.type === 'rocher' && o.volume && par.get(o.id)).map(o => ({ id: o.id, boite: par.get(o.id).boite, bord: auBord(o) })), (u, v) => percer(vue, [u / 1000 * W, v / 1000 * H], 1, 0)), dedans3d.filter(e => e.type === 'escalier' && !faits.has(e.id) && e.contour?.length > 3).map(e => e.contour), (u, v) => percer(vue, [u / 1000 * W, v / 1000 * H], 1, 0));
      if (ligne) { ligne.pixels = prolonger(ligne.pixels, { terre, eau: eauVue, W, H, haut: mediane(ligne.pierres.map(p => p.h)) }); ligne.points = ligne.pixels.map(([u, v]) => percer(vue, [u / 1000 * W, v / 1000 * H], 1, 0)).filter(Boolean).map(p => [p[0], p[2]]); }
      if (ligne) eau = niveauEau(vue, ligne.pierres.map(p => [p.u, p.v - p.h * .7, p.v].map((x, k) => x / 1000 * (k ? H : W))), metre) ?? eau;
      if (ligne) for (let i = 0; i + 1 < ligne.pixels.length; i++) { const [a, b] = [ligne.pixels[i], ligne.pixels[i + 1]]; for (let u = Math.floor(a[0] / 1000 * W); u <= b[0] / 1000 * W && u < W; u++) { const t = (u / W * 1000 - a[0]) / (b[0] - a[0] || 1), v = Math.round((a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, t))) / 1000 * H); for (let y = Math.max(0, v - 1); y < H; y++) { eauVue[y * W + u] = 1; terre[y * W + u] = 0; } } }
    }
    const d = paysage({ inventaire, nuage, largeur: W, hauteur: H, metre, niveau: 0, eau, dehors: e => !e.vu_par_vitre && e.type !== 'sapin décoré', cache });
    for (const [i, a] of d.objets.entries()) objets.push({ ...a, pieces: habiller(a.volume, fabriques[a.type]({ l: a.volume.l / metre, h: a.volume.h / metre, couleur: a.couleur, graine: par.get(a.id) ? graineDuLieu(a.type, par.get(a.id).boite) : i + 1, neige: !!d.neige && inventaire.elements.some(e => e.type === 'neige au sol') }), metre) });
    if (d.berge?.length) objets.push({ id: 'berge-lointaine', type: 'berge', deduit: true, dehors: true, pieces: [{ ...(c => c ? { couleur: c, emission: .8 } : { couleur: d.neige?.couleur ?? [170, 182, 205] })(teinteVue(d.berge, vue, photo, W, H)), rugosite: 1, triangles: d.berge }] });
    objets.push(...pignonsCroises({ inventaire, objets, vue, W, H, metre }));
    // Souche de cheminée : elle sort du toit, à la distance du toit juste sous elle.
    for (const e of inventaire.elements.filter(e => e.type === 'cheminée de toit' && !e.vu_par_vitre)) { const v = soucheToit({ e, toits: inventaire.elements.filter(t => t.type === 'toit'), nuage, vue, W, H }); if (v) objets.push({ id: e.id, type: e.type, dehors: true, volume: v, pieces: [{ couleur: rgb(e.couleur), rugosite: .9, triangles: poser(pave(v.l, v.h, v.p), { position: [v.x, v.y, v.z] }) }, { couleur: rgb(e.couleur).map(c => c * .7), rugosite: .8, triangles: poser(pave(v.l * 1.18, v.l * .14, v.p * 1.18), { position: [v.x, v.y + v.h, v.z] }) }] }); }
    // Deux poteaux voisins de même hauteur, debout sur un plancher, portent une poutre, même si la photo la cache sous une guirlande.
    { const p = objets.filter(o => o.type === 'poteau' && o.volume && o.volume.y > .3 * metre && o.volume.h > 1.7 * metre && o.volume.h < 3.6 * metre), haut = o => o.volume.y + o.volume.h; let n = 0;
      for (const [i, a] of p.entries()) for (const b of p.slice(i + 1)) { const dx = Math.abs(a.volume.x - b.volume.x), dz = Math.abs(a.volume.z - b.volume.z), d = Math.hypot(dx, dz); if (d < 1.2 * metre || d > 5 * metre || Math.min(dx, dz) > .25 * Math.max(dx, dz) || Math.abs(haut(a) - haut(b)) > .35 * metre || p.some(c => c !== a && c !== b && Math.hypot(c.volume.x - a.volume.x, c.volume.z - a.volume.z) + Math.hypot(c.volume.x - b.volume.x, c.volume.z - b.volume.z) < d * 1.08)) continue;
        const e = .18 * metre, y = Math.max(haut(a), haut(b)) - e * .3, t = barre([a.volume.x, y, a.volume.z], [b.volume.x, y, b.volume.z], e / 2, 4); objets.push({ id: `poutre-porche-${++n}`, type: 'poutre', deduit: true, pieces: [{ couleur: a.pieces[0].couleur, rugosite: .7, triangles: t }] }); } }
    // Collines à l'horizon, derrière les arbres.
    { let distLoin = 0; const cielE = inventaire.elements.filter(e => e.type === 'ciel'), pres = inventaire.elements.filter(e => !['ciel', 'forêt', 'eau', 'neige au sol', 'terrain', 'relief', 'colline', 'montagne'].includes(e.type)).map(e => inventaire.masques[e.id]).filter(Boolean);
      const loin = cielE.length ? lointains({ vue, ciel: decompresser(cielE.map(e => inventaire.masques[e.id]).reduce(union)), proche: pres.length ? decompresser(pres.reduce(union)) : new Uint8Array(W * H), photo, W, H, distance: distLoin = Math.min(150 * metre, Math.max(72 * metre, 1.15 * Math.max(0, ...objets.filter(o => o.volume && o.dehors).map(o => Math.hypot(o.volume.x, o.volume.z))))) }) : null;
      // La teinte lue sous la crête peut être celle du ciel : un relief reconnu donne la sienne, et une colline n'est jamais plus claire que le ciel.
      if (loin) { const r = inventaire.elements.filter(e => ['relief', 'colline', 'montagne'].includes(e.type)).sort((a, b) => b.aire - a.aire)[0], ciel0 = cielE.sort((a, b) => b.aire - a.aire)[0]; loin.couleur = teinteLointaine(r ? rgb(r.couleur) : loin.couleur, rgb(ciel0.couleur)); }
      // Le pied des collines se pose là où finit le lac sur la photo : plus bas, il en cacherait le fond.
      const lacE = d.lac?.e && inventaire.masques[d.lac.e.id], bout = loin && lacE ? riveLointaine({ vue, eau: decompresser(lacE), proche: pres.length ? decompresser(pres.reduce(union)) : new Uint8Array(W * H), photo, W, H }) : null, pied = distLoin * .94, haut = bout ? 1 + bout.t * pied : 0, bord = Math.min(pied * .95, 66 * metre);
      if (bout && haut > eau) { const triangles = lacLointain(loin.crete, { de: bord, y: eau, a: pied, haut }); objets.push({ id: 'lac-lointain', type: 'lac lointain', dehors: true, pieces: [{ couleur: bout.couleur ?? d.lac.couleur, rugosite: 1, emission: .8, triangles }] }); }
      if (loin) objets.push({ id: 'collines', type: 'colline', dehors: true, pieces: [{ couleur: loin.couleur, rugosite: 1, emission: .8, ...collines(loin.crete, bout && haut > eau ? { bas: haut, profondeur: .06 } : { bas: -.5 }) }] }); }
    if (photo) for (const o of montagnes({ elements: inventaire.elements, masques: inventaire.masques, vue, photo, W, H, distance: Math.min(140 * metre, Math.max(75 * metre, 1.2 * Math.max(0, ...objets.filter(o => o.volume && o.dehors).map(o => Math.hypot(o.volume.x, o.volume.z))))) })) objets.push({ ...o, dehors: true });
    // Un plancher bien au-dessus du sol : la maison est sur une butte. Elle monte jusque sous le plancher et s'évase vers le bas.
    // Un escalier qui en descend jusqu'au sol plat prouve le contraire.
    const auSol = objets.some(o => o.type === 'escalier' && o.ligne?.points && surSolPlat(o.ligne.points)), assise = objets.filter(o => o.panneau && o.type === 'mur').map(o => ({ bas: Math.min(...o.panneau.contour.map(c => c[1])), p: o.panneau })),
      // Un mur voisin qui descend jusqu'au sol le prouve aussi : ce plancher est celui d'un balcon ou d'un auvent, pas d'une maison perchée.
      surMurAuSol = o => { const x = o.dalle.contour.map(q => q[0]), z = o.dalle.contour.map(q => -q[1]), b = [[Math.min(...x), Math.max(...x)], [Math.min(...z), Math.max(...z)]]; return assise.some(({ bas, p }) => { if (bas > .15 * metre) return false; const u = p.contour.map(c => c[0]), [a, l] = p.axe === 0 ? [b[0], b[1]] : [b[1], b[0]]; return p.valeur > a[0] - metre && p.valeur < a[1] + metre && Math.min(...u) < l[1] && Math.max(...u) > l[0]; }); };
    const hauts = auSol ? [] : objets.filter(o => o.volumeDe && ['terrasse', 'porche'].includes(o.type) && o.dalle.y > .5 && !surMurAuSol(o));
    const sous = hauts.length ? Math.min(...hauts.map(o => o.dalle.y - o.dalle.epaisseur)) : 0, pieds = objets.filter(o => o.type === 'poteau' && o.volume && par.get(o.id) && o.volume.y + o.volume.h < sous + .2 * metre).map(o => { const b = par.get(o.id).boite; return { vu: (b[3] - b[1]) / 1000 * H / ctxFocale, distance: Math.hypot(o.volume.x, o.volume.z) }; });
    const buttes = [], debout = objets.filter(o => o.volume && ['personne', 'banc', 'luge', 'animal'].includes(o.type) && sols.some(z => z.id === par.get(o.id)?.pose_sur)).map(o => o.volume); if (hauts.length) { const pts = [...hauts.flatMap(o => o.dalle.contour), ...objets.filter(o => o.panneau).flatMap(o => o.panneau.contour.map(([u]) => o.panneau.axe === 0 ? [o.panneau.valeur, -u] : [u, -o.panneau.valeur]))]; const contour = enveloppe(pts); if (!butteHabitee(contour, debout)) buttes.push({ contour, y: Math.min(sous - .06, hautButte(sous, pieds)) }); 
      const murs = objets.filter(o => o.panneau && o.type === 'mur'); for (const [i, p] of soubassements(murs.map(o => o.panneau), buttes.length ? hauts.map(o => o.dalle.y) : [], buttes[0]?.y, metre).entries()) objets.push({ id: `soubassement-${i + 1}`, type: 'soubassement', deduit: true, dehors: true, panneau: p, pieces: [{ couleur: [44, 38, 35], rugosite: .95, triangles: surMur(prisme(p.contour, p.epaisseur), p.axe, p.valeur) }] }); }
    const blancs = inventaire.elements.filter(e => e.type === 'neige au sol' && !e.vu_par_vitre && inventaire.masques[e.id]).map(e => inventaire.masques[e.id]), relief = photo && blancs.length ? reliefNeige({ photo, masques: blancs, vue, metre }) : null;
    // Le chemin vu sur la photo se creuse entre deux bourrelets et garde sa couleur, à demi recouvert de neige.
    const chemins = inventaire.elements.filter(e => e.type === 'chemin' && !e.vu_par_vitre && inventaire.masques[e.id]), voie = [...chemins].sort((a, b) => b.aire - a.aire)[0], allee = voie ? alleeNeige({ masques: chemins.map(e => inventaire.masques[e.id]), vue, metre, degage: sols[0] ? cheminDegage(rgb(voie.couleur), rgb(sols[0].couleur)) : 0 }) : null;
    const teinteAllee = z => { if (!allee) return null; const lin = v => ((v / 255 + .055) / 1.055) ** 2.4, a = rgb(voie.couleur), b = rgb(z.couleur), k = a.map((v, i) => Math.max(.45, Math.min(1.2, lin(v) / Math.max(.02, lin(b[i]))))); return (x, y) => { const s = Math.min(1, allee.sur(x, y) * (.9 + .25 * allee.motte(x * 1.9, y * 1.9))); return s > .001 ? k.map(v => 1 + (v - 1) * s) : null; }; };
    const bosses = allee ? (x, y) => (relief?.(x, y) ?? 0) * (1 - .6 * allee.sur(x, y)) + allee.hauteur(x, y) : relief;
    // Les plantes et pierres vues sous le plancher ont leur pied sur la neige : la butte ne doit pas les enfouir.
    let surface = null;
    const neige = (z, terres, muret = null) => objets.push({ id: z.id, type: z.type, dehors: true, nappe: true, pieces: [{ couleur: rgb(z.couleur), rugosite: .95, ...nappe({ hauteur: surface = hauteurNeige({ terres, eau, buttes, metre, muret, relief: bosses, reperes }), sous: eau - .2 * metre, metre, ...(bosses ? { fin: 34, anneaux: 230, pas: .65, ton: relief?.ton ?? (() => 1), froid: relief?.froid, sol: teinteAllee(z) } : {}) }) }] });
    // Le sol : une dalle épaisse. S'il y a de l'eau, elle est plus basse et le sol s'arrête à la rive vue sur la photo.
    const M = 70, tout = [[-M, -6], [M, -6], [M, M], [-M, M]];
    const lac = d.lac?.e;
    if (lac) { objets.push({ id: lac.id, type: 'eau', dehors: true, dalle: { contour: tout, y: eau, epaisseur: .05 }, pieces: [{ couleur: d.lac.couleur, rugosite: .12, triangles: couche(tout, eau - .05, .05) }] });
      const surGlace = photo && sols[0] && inventaire.masques[lac.id] ? neigeSurGlace({ photo, masque: inventaire.masques[lac.id], neige: rgb(sols[0].couleur), rive: inventaire.masques[sols[0].id], sol: inventaire.elements.filter(e => e.type === 'neige au sol' && !e.vu_par_vitre && inventaire.masques[e.id]).map(e => inventaire.masques[e.id]).reduce((a, b) => a ? union(a, b) : b, null), vue, eau, metre }) : null;
      if (surGlace) objets.push({ id: 'neige-sur-glace', type: 'neige au sol', deduit: true, dehors: true, nappe: true, pieces: [{ couleur: rgb(sols[0].couleur), rugosite: .95, ...nappe({ hauteur: surGlace, sous: eau, metre, fin: 34, anneaux: 190, ton: surGlace.ton }) }] });
      const terres = sols[0] && terre ? terreFerme({ vue, eau: eauVue, terre, W, H, gue: Math.max(4, Math.round(H * .035)) }) : [];
      // La neige au sol qui ne tient pas à la rive est posée sur la glace : une nappe basse, au ras de l'eau.
      // Jamais là où la photo montre de l’eau : un « terrain » qui déborde sur le lac ne l’enneige pas.
      const eauLue = lac && inventaire.masques[lac.id] ? decompresser(inventaire.masques[lac.id]) : null;
      const surPlan = photo && sols[0] && inventaire.masques[sols[0].id] && terres.length ? neigeSurPlan({ photo, masque: inventaire.masques[sols[0].id], neige: rgb(sols[0].couleur), lac: inventaire.masques[lac.id], surRive: (u, v) => { if (eauLue?.[v * W + u]) return true; const q = percer(vue, [u, v], 1, eau); return !q || Math.hypot(q[0], q[2]) > 40 * metre || terres.some(c => distanceSignee(c, q[0], -q[2]) > 0); }, vue, eau, metre }) : null;
      if (surPlan) objets.push({ id: 'neige-posee-lac', type: 'neige au sol', deduit: true, dehors: true, nappe: true, pieces: [{ couleur: rgb(sols[0].couleur), rugosite: .95, ...nappe({ hauteur: surPlan, sous: eau, metre, fin: 34, anneaux: 190, ton: surPlan.ton }) }] });
      if (terres.length) neige(sols[0], terres, ligne?.points);
      if (ligne) { const pierres = inventaire.elements.filter(e => e.type === 'rocher').map(e => rgb(e.couleur)), brute = [0, 1, 2].map(k => mediane(pierres.map(c => c[k])));
        const gris = (brute[0] + brute[1] + brute[2]) / 3, pierre = brute.map(v => v * .4 + gris * .6), haut = .1 * metre - eau, o = { long: .7 * metre, haut, prof: .45 * metre, y: eau - .06 * metre, joint: -.14 * metre, relief: .2 }, marches = dedans3d.filter(e => e.type === 'escalier' && !faits.has(e.id) && e.contour?.length > 3), rangs = morceauxDeMuret(ligne, marches.map(e => [e.boite[0], e.boite[2]])), pose = q => rangs.flatMap((l, i) => parement(l, { ...q, graine: i + 1 })), t = pose(o), n = pose({ ...o, haut: haut * .45, prof: o.prof * .96, y: o.y + haut * .7, relief: .34 }), parPierre = 48, tons = [1, .8, 1.22].map((k, j) => ({ couleur: pierre.map(v => Math.min(255, v * k)), rugosite: .95, triangles: t.filter((_, i) => Math.floor(i / parPierre) * 7 % 3 === j) })).filter(p => p.triangles.length);
          if (t.length) { for (const id of ligne.ids) objets.splice(objets.findIndex(q => q.id === id), 1); objets.push({ id: 'muret-rive', type: 'muret', dehors: true, pierres: ligne.ids, pieces: [...tons, { couleur: [232, 238, 248], rugosite: .95, triangles: n }] }); }
          // Un escalier vu dans le muret descend vers la glace : une marche de pierre à mi-hauteur, devant lui.
          for (const e of dedans3d.filter(e => e.type === 'escalier' && !faits.has(e.id))) { const b = e.boite, milieu = (b[0] + b[2]) / 2, hautBas = coupes(e.contour, 0, milieu), fond = percer(vue, [milieu / 1000 * W, Math.min(...hautBas) / 1000 * H], 1, 0), devant = percer(vue, [milieu / 1000 * W, Math.max(...hautBas) / 1000 * H], 1, eau), prof = fond && devant ? Math.max(.4 * metre, Math.min(1.6 * metre, Math.hypot(fond[0] - devant[0], fond[2] - devant[2]))) : .5 * metre, c = marcheVue(e.contour, (u, v) => { const q = percer(vue, [u / 1000 * W, v / 1000 * H], 1, eau); return q && [q[0], q[2]]; }, prof) ?? marcheDeRive(ligne, e.boite[0], e.boite[2], .5 * metre); if (!c) continue; const y = eau * .5, ep = y - eau + .1 * metre; const h = marcheVue(e.contour, (u, v) => { const q = percer(vue, [u / 1000 * W, v / 1000 * H], 1, 0); return q && [q[0], q[2]]; }, .16 * metre, Math.min), haute = h ?? [c[3], c[2], c[2], c[3]].map((p, i) => i < 2 ? p : p.map((v, k) => v + (c[3][k] - c[0][k]) * .3)), basse = h ? [c[0], c[1], h[1], h[0]] : c, blanc = [232, 238, 248], bloc = (d, y, e) => [{ couleur: pierre, rugosite: .95, triangles: couche(d, y - e, e) }, { couleur: blanc, rugosite: .95, triangles: couche(d, y, .035 * metre) }];
            // La marche du haut est une dalle au ras du sol, à la place des pierres du muret.
            objets.push({ id: e.id, type: 'escalier', dehors: true, pieces: [...bloc(basse, y, ep), ...bloc(haute, 0, .1 * metre - y)] }); } }
    } else if (sols[0]) neige(sols[0], null);
    // Pierres et broussailles vues sur la photo : aucune ne reste enfouie sous la neige ou sous l'eau.
    const voit = (x, y) => Math.max(surface(x, y), lac ? eau : -Infinity);
    if (surface) for (const o of objets.filter(o => o.volume && PETITS.has(o.type))) {
      const e = par.get(o.id); if (!e || e.vu_par_vitre || e.hors_champ?.length) continue;
      const r = affleurer({ vue, v: o.volume, boite: e.boite.map((k, i) => k / 1000 * (i % 2 ? H : W)), sol: voit }); if (!r) continue;
      o.pieces = o.pieces.map(q => ({ ...q, triangles: suivre(q.triangles, o.volume, r.volume, r.k) })); o.volume = r.volume;
    }
  }
  if (interieur && inventaire.elements.some(e => e.vu_par_vitre)) {
    // Un poteau de terrasse ou d'auvent vu par la baie : son pied est sur le terrain, sa tête où la photo la montre.
    for (const e of inventaire.elements.filter(e => e.type === 'poteau' && e.vu_par_vitre)) { const u = (e.boite[0] + e.boite[2]) / 2000 * W, q = percer(vue, [u, e.boite[3] / 1000 * H], 1, -.25 * metre); if (!q) continue; const D = Math.hypot(q[0], q[2]), r = vue.rayon(u, e.boite[1] / 1000 * H), h = 1 + r[1] / Math.hypot(r[0], r[2]) * D + .25 * metre, l = Math.max(.05 * metre, Math.min(.3 * metre, (e.boite[2] - e.boite[0]) / 1000 * W / ctxFocale * D)); if (!(h > .3 * metre) || h > 8 * metre) continue; objets.push({ id: e.id, type: 'poteau', dehors: true, volume: { x: q[0], y: -.25 * metre, z: q[2], l, h, p: l, lacet: 0, recouvrement: 1, fixe: true }, pieces: [{ couleur: rgb(e.couleur), rugosite: .7, triangles: poser(pave(l, h, l), { position: [q[0], -.25 * metre, q[2]] }) }] }); }
    const niveau = -.25 * metre, eau = -.8 * metre, d = paysage({ inventaire, nuage, largeur: W, hauteur: H, metre, niveau, eau, dehors: e => e.vu_par_vitre, cache, vitre: true, mini: Math.abs(env.etendue[0][0]) + 2.5 * metre });
    for (const [i, a] of d.objets.entries()) { const f = fabriques[a.type]; objets.push({ ...a, pieces: habiller(a.volume, f({ l: a.volume.l / metre, h: a.volume.h / metre, couleur: a.couleur, graine: par.get(a.id) ? graineDuLieu(a.type, par.get(a.id).boite) : i + 1, neige: true }), metre) }); }
    const M = 90, x0 = env.etendue[0][0], bord = [[x0, -8], [x0, M], [-M, M], [-M, -8]], blanc = d.neige?.couleur ?? [214, 224, 238];
    if (d.neige) objets.push({ id: d.neige.id, type: d.neige.type, dehors: true, dalle: { contour: bord.map(([x, z]) => [x, z]), y: niveau, epaisseur: .3 * metre }, pieces: [{ couleur: blanc, rugosite: .95, triangles: couche(bord, niveau - .3 * metre, .3 * metre) }] });
    // Rochers vus par la vitre : posés sur le terrain, là où la photo montre leur pied.
    for (const e of inventaire.elements.filter(e => e.type === 'rocher' && e.vu_par_vitre)) { const v = pierreAuSol({ boite: e.boite.map((k, i) => k / 1000 * (i % 2 ? H : W)), vue, niveau, dehors: x => x < x0 - .1 * metre, max: 40 * metre }); if (v) objets.push({ id: e.id, type: 'rocher', dehors: true, volume: v, pieces: habiller(v, fabriques.rocher({ l: v.l / metre, h: v.h / metre, p: v.p / metre, couleur: rgb(e.couleur), graine: graineDuLieu(e.type, e.boite) }), metre) }); }
    // Ponton et terrasse vus par la vitre : une plateforme basse. Le ponton marque aussi le bord du lac.
    const quais = inventaire.elements.filter(e => e.vu_par_vitre && ['ponton', 'terrasse'].includes(e.type)).sort((a, b) => (b.type === 'ponton') - (a.type === 'ponton')), poses = []; let bordLac = null;
    for (const e of quais) { if (poses.some(o => commun(inventaire.masques[o.id], inventaire.masques[e.id]) > aire(inventaire.masques[e.id]) * .6)) continue; const y = niveau + .25 * metre, q = enveloppe(polygoneAuSol(vue, e.contour, y, W, H, 40)); if (q.length < 3) continue; poses.push(e); if (e.type === 'ponton') bordLac = Math.min(...q.map(p => Math.hypot(...p))); objets.push(e.type === 'ponton' ? { id: e.id, type: e.type, dehors: true, plateau: true, dalle: { contour: q, y, epaisseur: .12 * metre }, pieces: ponton({ contour: q, y, eau, metre }) } : { id: e.id, type: e.type, dehors: true, dalle: { contour: q, y, epaisseur: .12 * metre }, pieces: [{ couleur: rgb(e.couleur), rugosite: .8, triangles: couche(q, y - .12 * metre, .12 * metre) }] }); }
    // Neige et glace ont parfois le même contour sur la photo : seul un ponton permet alors de dire où l'eau commence.
    if (d.lac) { const e = d.lac.e, n = d.neige?.e, meme = n && commun(inventaire.masques[e.id], inventaire.masques[n.id]) > .8 * Math.max(aire(inventaire.masques[e.id]), aire(inventaire.masques[n.id])); let q = polygoneAuSol(vue, e.contour, niveau, W, H, 45); if (meme) q = bordLac === null ? [] : q.map(p => { const r = Math.hypot(...p), k = Math.max(1, bordLac * .85 / r); return p.map(v => v * k); }); q = enveloppe(q);
      if (q.length > 2) objets.push({ id: d.lac.id, type: 'eau', dehors: true, rive: true, dalle: { contour: q, y: niveau + .004, epaisseur: .003 }, pieces: [{ couleur: d.lac.couleur.map(v => v * .85), rugosite: .15, triangles: couche(q, niveau + .002, .003) }] }); }
  }
  // Dehors, une applique restée derrière son mur passe devant lui.
  if (!interieur) for (const o of objets.filter(o => o.type === 'applique' && o.volume)) {
    const q = devantMurs(o.volume, objets.filter(m => m.panneau).map(m => m.panneau), .07 * metre); if (!(q < 1 && q > .8)) continue;
    const v = rapprocher(o.volume, q); o.pieces = o.pieces.map(p => ({ ...p, triangles: suivre(p.triangles, o.volume, v, q) })); o.volume = v;
  }
  if (interieur) dresser(objets, { metre, elements: inventaire.elements, aspect: W / H, surPlan: (e, y) => deprojeter(vue, e.contour, 1, y, W, H) }); // en dernier : les guirlandes, tracées plus haut, sont aussi à coucher
  if (interieur) accorderChaises(objets, { metre }); // la table a maintenant toute sa longueur
  abriterDeLaNeige(objets);
  return { objets, piece, plans: env.plans, nuage, metre: 1 / metre, mesures, etendue: env.etendue, haut: env.haut };
}

// Volume d'une cheminée de toit d'après sa boîte ; son pied descend un peu dans le toit pour ne pas flotter.
export function soucheToit({ e, toits, nuage, vue, W, H }) {
  const [x0, y0, x1, y1] = e.boite, dist = i => { const px = [((i % nuage.w) + .5) / nuage.w * W, (Math.floor(i / nuage.w) + .5) / nuage.h * H], r = vue.rayon(...px); return { u: px[0] / W * 1000, v: px[1] / H * 1000, d: nuage.distance(i) * Math.hypot(r[0], r[2]) }; };
  const pres = toits.flatMap(t => nuage.dans(t.id)).map(dist).filter(q => q.u > x0 - 12 && q.u < x1 + 12 && q.v > y1 - 8 && q.v < y1 + 45), propres = nuage.dans(e.id).map(dist), l = (pres.length >= 4 ? pres : propres).map(q => q.d).filter(d => d > 0); if (!l.length) return null;
  const D = mediane(l), au = (u, v) => { const r = vue.rayon(u / 1000 * W, v / 1000 * H), k = D / Math.hypot(r[0], r[2]); return [r[0] * k, 1 + r[1] * k, r[2] * k]; }, u = (x0 + x1) / 2, bas = au(u, y1), haut = au(u, y0), a = au(x0, y1), b = au(x1, y1), large = Math.hypot(a[0] - b[0], a[2] - b[2]) * .8, h = haut[1] - bas[1]; if (!(h > .05) || !(large > .02)) return null;
  return { x: bas[0], y: bas[1] - h * .25, z: bas[2], l: large, h: h * 1.25 - large * .14, p: large, lacet: 0, recouvrement: 1 };
}

// Hauteurs où une verticale coupe un contour : son haut et son bas à cet endroit, même si aucun sommet n'y tombe.
export function traverseesVerticales(contour, u) {
  return contour.flatMap((p, i) => { const q = contour[(i + 1) % contour.length], d = q[0] - p[0]; return (p[0] - u) * (q[0] - u) <= 0 && Math.abs(d) > 1e-9 ? [p[1] + (q[1] - p[1]) * (u - p[0]) / d] : []; });
}

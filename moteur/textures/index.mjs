// Matière d'une surface redressée (voir CONTRAT.md) : retrait de l'éclairage, motif raccordable, cartes.
// Une surface qui ne montre pas assez de détail rend une raison, jamais une matière inventée.
import { retirerEclairage, versSrgb, versLineaire } from './eclairage.mjs';
import { assembler, carreau, choisirPiece, pasRepete, lames, lamesUnies, redimensionner, transposer } from './motif.mjs';
import { MATIERES, fabriquerCartes, moucheter, uneSeuleTeinte, unir } from './cartes.mjs';

const MAXI = 1024;
const refus = raison => ({ matiere: null, raison });

// Somme des écarts de clarté entre voisins, dans la direction (dx, dy).
function variation({ rvb, valide }, w, h, dx, dy) {
  let s = 0, c = 0;
  for (let y = 0; y + dy < h; y++) for (let x = 0; x + dx < w; x++) {
    const a = y * w + x, b = (y + dy) * w + x + dx;
    if (valide[a] && valide[b]) { s += Math.abs(rvb[a * 3 + 1] - rvb[b * 3 + 1]); c++; }
  }
  return c ? s / c : 0;
}

// Redresseur sans métrique : une surface d'un mètre de large est supposée, et dite.
export function extraireMatiere({ redresse, indice = null, graine = 1 } = {}) {
  if (!redresse?.image) return refus(redresse?.raison ?? 'surface non redressée');
  const matiere = Object.hasOwn(MATIERES, indice?.matiere) ? indice.matiere : 'autre';
  if (indice?.matiere === 'verre') return refus('le verre montre ce qui est derrière lui : pas de texture à extraire');
  const { image, valide } = redresse;
  // Un pas répété n'a de sens que sur des lames ou des rangs : ailleurs, ce sont des ombres et des bords.
  const pas_m = ['bois', 'métal', 'pierre'].includes(matiere) ? redresse.pas_m ?? 0 : 0;
  const { w, h } = image;
  if (!(w >= 12 && h >= 12)) return refus('surface trop petite sur la photo');
  const canaux = image.data.length / (w * h);
  const data = canaux === 3 ? image.data : Uint8Array.from({ length: w * h * 3 }, (_, i) => image.data[Math.floor(i / 3) * canaux + i % 3]);
  // Une matière d'un seul tenant (bois, enduit…) change peu de teinte : ce qui varie vient surtout de l'éclairage.
  const [garde, clarte] = { bois: [.25, 1.7], métal: [.2, 1.5], enduit: [.3, 1.4], béton: [.3, 1.5], neige: [.4, 1.3], pierre: [.5, 2], tissu: [.6, 2], cuir: [.6, 2], laine: [.6, 2] }[matiere] ?? [.85, 2.5];
  const net = retirerEclairage({ data, w, h }, valide, { teinte: garde, clarte });
  const montre = net.valide.reduce((s, v) => s + v, 0);
  if (montre < 144) return refus('trop peu de la surface est visible');

  const metrique = redresse.px_par_m > 0;
  let ppm = metrique ? redresse.px_par_m : w;
  let sens = redresse.sens ?? indice?.sens ?? null;
  // Bois sans sens connu : les lames courent là où la clarté change le moins.
  if (!sens && matiere === 'bois') sens = variation(net, w, h, 1, 0) >= variation(net, w, h, 0, 1) ? 'vertical' : 'horizontal';
  const debout = sens !== 'horizontal';

  // Pas ramené à un nombre entier de pixels, pour que les pièces se répondent en phase.
  // Une lame mesure de 5 à 30 cm : hors de là, ou sans mesure, 12 cm sont supposés, et dits.
  const suppose = matiere === 'bois' && !(pas_m >= .05 && pas_m <= .3);
  let surface = { ...net, w, h }, periode = (suppose ? .12 : pas_m) * ppm;
  // Surface lointaine : une lame y tient en moins de six pixels ; la source est agrandie pour que les lames existent.
  if (matiere === 'bois' && periode > 0 && periode < 6) {
    const grandit = 6 / periode;
    surface = redimensionner(surface, Math.round(w * grandit), Math.round(h * grandit));
    ppm *= grandit; periode = 6;
  }
  if (periode >= 4) {
    const p = Math.round(periode), facteur = p / periode;
    surface = redimensionner(surface, Math.max(12, Math.round(surface.w * (debout ? facteur : 1))), Math.max(12, Math.round(surface.h * (debout ? 1 : facteur))));
    periode = p;
  } else periode = 0;

  const m = MATIERES[matiere], unie = ['béton', 'enduit', 'neige', 'métal', 'glace'].includes(matiere) && !periode;
  const piece = choisirPiece(surface.valide, surface.w, surface.h);
  // Teinte jugée sur la photo telle quelle : le retrait d'éclairage rapproche déjà les couleurs.
  const brut = { rvb: Float32Array.from(data, v => versLineaire(v)), valide: valide ?? new Uint8Array(w * h).fill(1), w, h };
  const etoffe = ['laine', 'tissu', 'cuir'].includes(matiere) && uneSeuleTeinte(matiere === 'tissu' ? brut : retirerEclairage({ data, w, h }, valide), matiere === 'laine' ? .2 : .09, matiere === 'laine' ? .2 : .1);
  // Morceau de photo pris sur un meuble (ni plan, ni sens, ni pas) : vu en biais et plissé, rien à recopier.
  const morceau = redresse.net === undefined && !redresse.sens && !redresse.pas_m && !indice?.sens;
  // Sur un rideau ou une nappe, les plis passent pour des teintes : seul ce qui porte souvent un carreau en reçoit un.
  const porte = !indice?.objet || ['fauteuil', 'canapé', 'chaise', 'coussin', 'plaid', 'banc', 'tabouret'].includes(indice.objet);
  const carreaux = morceau && matiere === 'tissu' && !etoffe && porte;
  // Le cuir n'a pas de motif : sur un meuble, ses écarts de couleur sont des reflets et des coutures.
  const uni = etoffe || (morceau && matiere === 'cuir') || (morceau && matiere === 'tissu' && !porte);
  if (!piece && !unie && !uni && !carreaux && !(periode && matiere === 'bois')) return refus('aucun morceau de la surface assez grand n’est entièrement visible');
  // Tuile à l'échelle de ce qui a été vu (plus grande, les mêmes accidents reviendraient à vue d'œil) et assez
  // petite en mètres pour que le détail de la matière tienne dans 1024 px.
  // Des lames demandent au moins deux mètres, sans quoi les mêmes reviennent trop vite.
  const metres = Math.min(4, Math.max(periode ? 2 : .8, MAXI * m.maille / 5));
  const visee = Math.round(Math.max(48, Math.min(384, Math.max(96, 1.5 * Math.max(surface.w, surface.h)), metres * ppm)));
  const enPas = v => periode ? Math.max(2, Math.round(v / periode)) * periode : v;
  const L = debout ? enPas(visee) : visee, H = debout ? visee : enPas(visee);
  const zoom = Math.max(1, Math.min(Math.ceil(5 / (m.maille * ppm)), Math.floor(MAXI / Math.max(L, H))));

  let grand, lamesInventees = false, rapport = 0, rapportLu = false;
  if (carreaux) {
    const lu = pasRepete(net, w, h, .08 * ppm, .3 * ppm);
    rapportLu = lu > 0; rapport = (lu || .14 * ppm);
    grand = carreau(brut, { W: L * zoom, H: H * zoom, periode: rapport * zoom });
  } else if (uni) grand = unir(surface, L * zoom, H * zoom);
  else if (unie) grand = moucheter(surface, L * zoom, H * zoom, ppm * zoom, graine);
  else {
    // Bois : composé lame par lame ; s'il montre trop peu de lames, elles sont unies aux couleurs vues.
    let motif = null;
    if (periode && matiere === 'bois') {
      const parLames = lames(debout ? surface : transposer(surface), { W: debout ? L : H, H: debout ? H : L, periode, graine });
      // Sur un meuble, des objets posés seraient recopiés avec le bois.
      lamesInventees = !parLames || morceau;
      const faites = (morceau ? null : parLames) ?? lamesUnies(surface, { W: debout ? L : H, H: debout ? H : L, periode, graine });
      motif = debout ? faites : transposer(faites);
    }
    motif ??= assembler(surface, { W: L, H, piece: piece.cote, places: piece.places, pas: [debout ? periode : 0, debout ? 0 : periode], graine });
    grand = zoom > 1 ? redimensionner(motif, L * zoom, H * zoom, true) : motif;
  }
  const couleur = grand.rvb;
  const cartes = fabriquerCartes(couleur, grand.w, grand.h, { matiere, ppm: ppm * zoom, sens, periode: periode * zoom, graine });

  // La teinte moyenne reste celle mesurée sur la photo, quels que soient grain et pièces retenues.
  const moyenne = [0, 0, 0], n = grand.w * grand.h;
  for (let i = 0; i < n * 3; i++) moyenne[i % 3] += couleur[i] / n;
  const srgb = new Uint8Array(n * 3);
  for (let i = 0; i < n * 3; i++) srgb[i] = versSrgb(couleur[i] * (moyenne[i % 3] > 0 ? net.moyenne[i % 3] / moyenne[i % 3] : 1));

  const fin = m.maille * ppm < 3;
  return {
    matiere, taille_m: [L / ppm, H / ppm], amplitude_m: cartes.amplitude_m,
    couleur: { data: srgb, w: grand.w, h: grand.h },
    normale: cartes.normale, rugosite: cartes.rugosite, occlusion: cartes.occlusion, hauteur: cartes.hauteur,
    confiance: +Math.min(1, .25 + .35 * Math.min(1, montre / 4000) + .2 * Math.min(1, (lamesInventees ? 0 : (piece?.cote ?? 8) / 32)) + (fin ? 0 : .1) + (matiere === 'autre' ? 0 : .1)).toFixed(2),
    mesure: {
      couleur: unie ? 'couleurs lues sur la photo, éclairage lent retiré' : 'teinte moyenne et motif lus sur la photo, éclairage lent retiré',
      ...(rapportLu ? { pas: `rapport du carreau de ${(rapport / ppm * 100).toFixed(1)} cm` } : {}),
      ...(periode && !suppose ? { pas: `pas de ${(periode / ppm * 100).toFixed(1)} cm` } : {}),
      ...(metrique ? {} : { taille: 'aucune : échelle supposée' })
    },
    invente: {
      relief: fin ? `grain plus fin que le pixel : synthétisé d’après la matière (${matiere})` : 'relief déduit de la clarté et complété d’après la matière',
      rugosite: 'valeur habituelle de la matière',
      ...(matiere === 'bois' ? { veinage: 'fil du bois synthétisé' } : {}),
      ...(uni ? { motif: matiere === 'cuir' ? 'cuir d’une seule teinte : grain synthétisé' : 'étoffe d’une seule teinte : mèches ou tissage synthétisés' } : {}),
      ...(carreaux ? { motif: `carreau régulier recréé avec les couleurs vues${rapportLu ? '' : ' ; pas de 14 cm supposé'}` } : {}),
      ...(lamesInventees ? { motif: 'lames non recopiables (trop peu, ou vues de biais) : unies aux couleurs vues' } : {}),
      ...(periode && suppose ? { pas: 'largeur de lame non mesurée : 12 cm supposés' } : {}),
      ...(unie ? { motif: 'taches recréées avec les couleurs vues' } : {}),
      ...(matiere === 'autre' ? { matiere: 'inconnue : réglages neutres' } : {})
    }
  };
}

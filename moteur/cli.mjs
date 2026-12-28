#!/usr/bin/env node
// Commande d'essai : node moteur/cli.mjs <photo> --ia oui|non --mode rapide|approfondi --sortie <dossier>
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { ecrireJpeg, ecrirePng, gris, lireImage, encoderJpeg } from './io/image.mjs';
import { construire, boisProfond } from './modele/construire.mjs';
import { FABRIQUES } from './modele/fabriques/index.mjs';
import { rendre } from './rendu/triangles.mjs';
import { mesurer } from './rendu/mesure.mjs';
import { recalerScene } from './rendu/recaler.mjs';
import { avisCalcul, avisDe, avisHabituels, habillerFoyers, matieresObjets, objetsVus, recreerMatieres, surfacesVues } from './sortie/matieres.mjs';
import { matiere, versScene } from './sortie/scene.mjs';
import { assistant, fournisseurChoisi } from './ia/connexion.mjs';
import { MATIERES, aDemander, appliquer, interroger, interrogerLieu, trancherLieu, interrogerSurfaces, interrogerZones } from './ia/assister.mjs';
import { preparerCartes } from './io/textures.mjs';
import { compterObjets, signaler } from './io/signalement.mjs';
import { relireSapins } from './inventaire/sapins.mjs';
import { reprendreStructure } from './modele/silhouette.mjs';
import { elementsDeZone, masquePolygone } from './correction/zone.mjs';
import { aVerifier, demanderAvis, planches, preuve, relire, verdicts } from './ia/verifier.mjs';
import { versGlb } from './io/glb.mjs';
import { creerSuivi, ecrireJson, etapeReprise } from './io/suivi.mjs';
import { detecterSegments } from './mesures/segments.mjs';
import { crediter } from './mesures/credit.mjs';
import { detoureurs, detourer } from './inventaire/detourer.mjs';
import { cadreZone, dansBoite, decouper, nouveaux, ramenerLigne, zonesAExaminer } from './inventaire/zones.mjs';
import { assainir, cadre, iou } from './inventaire/masques.mjs';
import { abrite, carteBatie, interieurOuvert, inventorier, lireLieu, lireLigne, vuParLaBaie } from './inventaire/fusion.mjs';
import { INDICES_LIEU, VOCABULAIRE, motsPour, parMot, parType } from './inventaire/vocabulaire.mjs';
import { encadrer, vueInventaire } from './inventaire/vues.mjs';
import { ajusterBoite } from './modele/boite.mjs';
import { auChamp, chercherCamera, preparer, soutiens } from './mesures/camera.mjs';
import { mesurerReseaux } from './mesures/reseaux.mjs';
import { creerJournal, enMillieme } from './io/journal.mjs';
import { dessinerRepere, vueAretes, vueRepere } from './mesures/controle-camera.mjs';
import { champAProposer } from './mesures/doute-champ.mjs';

const VERSION = 'inventaire-5';
const AIDE = `Usage : node moteur/cli.mjs <photo> --ia oui|non --mode rapide|approfondi --sortie <dossier> [--neuf]
  --mode  « approfondi » (par défaut) : le plus précis ; « rapide » : moins de vérifications, petits objets parfois absents.
          Un gros problème est signalé à la fin et dans signalement.json.
  --ia    « non » (par défaut) : calcul seul ; « oui » : l'assistant choisi dans Winterlight reconnaît les matières et les objets douteux.
          La photo est alors envoyée à cet assistant : sur votre machine s'il est local, sinon à son service en ligne.
  --valider « oui » (par défaut) : rien n'est retiré sans votre accord ; « non » : les erreurs certaines (assistant et détecteur
          d'accord) sont retirées d'office, les doutes restent posés à l'import.
  --neuf  recalcule tout, sans reprendre les étapes enregistrées`;

function options() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    ia: { type: 'string', default: 'non' }, mode: { type: 'string', default: 'approfondi' }, sortie: { type: 'string' }, valider: { type: 'string', default: 'oui' }, champ: { type: 'string' },
    neuf: { type: 'boolean', default: false }, aide: { type: 'boolean', short: 'h', default: false } } });
  if (values.aide) { console.log(AIDE); process.exit(0); }
  if (positionals.length !== 1 || !values.sortie) throw new Error(AIDE);
  if (!['oui', 'non'].includes(values.ia)) throw new Error('--ia attend « oui » ou « non ».');
  if (!['rapide', 'approfondi'].includes(values.mode)) throw new Error('--mode attend « rapide » ou « approfondi ».');
  if (!['oui', 'non'].includes(values.valider)) throw new Error('--valider attend « oui » ou « non ».');
  if (values.champ !== undefined && !(Number(values.champ) >= 12 && Number(values.champ) <= 110)) throw new Error('--champ attend un angle entre 12 et 110 degrés.');
  return { ...values, photo: positionals[0] };
}

let choix;
try { choix = options(); } catch (erreur) { console.error(erreur.message); process.exit(2); }
const { photo, sortie: dossier, mode, ia, neuf, valider } = choix, champ = choix.champ === undefined ? undefined : Number(choix.champ);

let arret = false;
const coupure = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { arret = true; coupure.abort(); });
class Annule extends Error {}
const respirer = async () => { await new Promise(setImmediate); if (arret) throw new Annule(); };

// Mieux vaut un refus clair qu'une scène inventée.
function verifierPhoto({ data, width, height }) {
  if (Math.min(width, height) < 160) throw new Error(`Photo trop petite (${width} × ${height}) : il faut au moins 160 pixels de côté.`);
  let n = 0, somme = 0, carre = 0;
  for (let i = 0; i < data.length; i += 3 * 17) { const v = .299 * data[i] + .587 * data[i + 1] + .114 * data[i + 2]; n++; somme += v; carre += v * v; }
  if (Math.sqrt(Math.max(0, carre / n - (somme / n) ** 2)) < 4) throw new Error('Photo illisible : l’image est presque unie.');
}

await mkdir(dossier, { recursive: true });
if (neuf) await rm(join(dossier, 'reprise'), { recursive: true, force: true });
const [choisi] = detoureurs();
const journal = await creerJournal({ dossier });
const suivi = creerSuivi({ dossier, materiel: choisi ? `${choisi.materiel} (${choisi.nom})` : `CPU ${process.arch}`, etapes: [
  { id: 'lecture', nom: 'Lecture de la photo', poids: 1 },
  { id: 'aretes', nom: 'Recherche des arêtes', poids: 2 },
  { id: 'reseaux', nom: 'Instruments : GeoCalib et profondeur', poids: 12 },
  { id: 'camera', nom: 'Caméra : comparaison des hypothèses', poids: 15 },
  { id: 'lieu', nom: 'Dedans ou dehors', poids: 10 },
  { id: 'inventaire', nom: 'Inventaire : détourage de chaque élément', poids: 100 },
  { id: 'camera2', nom: 'Caméra confirmée sur le bâti', poids: 10 },
  { id: 'construction', nom: 'Construction de la scène', poids: mode === 'rapide' ? 12 : 35 },
  { id: 'matieres', nom: ia === 'oui' ? 'Matières, avec l’assistant' : 'Matières', poids: ia === 'oui' ? 30 : 8 },
  { id: 'controle', nom: 'Images de contrôle', poids: 2 }
] });

try {
  await suivi.debut('lecture');
  let panneIa = null;
  const cle = `${VERSION}:${mode}:${createHash('sha256').update(await readFile(photo).catch(() => { throw new Error(`Photo introuvable : ${photo}`); })).digest('hex')}`;
  const image = await lireImage(photo, { largeurMax: 2000 }), { width, height } = image;
  verifierPhoto(image);
  const copie = join(dossier, 'reprise', 'photo.png'); await mkdir(join(dossier, 'reprise'), { recursive: true }); await ecrirePng(copie, image);
  const m1000 = p => enMillieme(p, width, height), trait1000 = ({ a, b }) => [...m1000(a), ...m1000(b)], d1 = v => v.toFixed(1);
  await journal.action('caméra', 'Lecture de la photo', { detail: `${width} × ${height} pixels` });
  await suivi.fin('lecture'); await respirer();

  await suivi.debut('aretes');
  const { valeur: segments } = await etapeReprise(dossier, 'aretes', cle, () => detecterSegments(gris(image)));
  const longues = [...segments].sort((p, q) => q.longueur - p.longueur);
  for (let i = 0; i < longues.length; i += 60) await journal.action('caméra', `Arêtes ${i + 1} à ${Math.min(i + 60, longues.length)} sur ${longues.length}`, { traits: longues.slice(i, i + 60).map(trait1000) });
  await suivi.fin('aretes'); await respirer();

  await suivi.debut('reseaux');
  await journal.action('caméra', 'Mesure par GeoCalib et Depth Anything 3');
  const { valeur: mesures } = await etapeReprise(dossier, 'reseaux', cle, () => mesurerReseaux(copie, { signal: coupure.signal, format: width / height }));
  for (const i of mesures.indices) await journal.action('caméra', `${i.source} propose un champ de ${d1(i.champ)}°`, { detail: i.inclinaison === undefined ? undefined : `inclinaison ${d1(i.inclinaison)}°, roulis ${d1(i.roulis)}°` });
  for (const absent of mesures.absents) await journal.action('caméra', `Instrument ignoré, ${absent}`);
  if (segments.length < 8 && !mesures.indices.length) throw new Error('Caméra introuvable : aucune ligne droite lisible sur cette photo.');
  await suivi.fin('reseaux'); await respirer();

  await suivi.debut('camera');
  const arete = preparer(segments, width, height);
  const vueHypothese = (c, familles) => dessinerRepere(vueAretes(image, segments, familles), c, { opacite: .55 });
  const { valeur: trouve, repris } = await etapeReprise(dossier, 'camera', cle + (champ ?? ''), () => chercherCamera(segments, width, height, {
    nombre: mode === 'approfondi' ? 16 : 12, tirages: mode === 'approfondi' ? 60 : 20, indices: mesures.indices, impose: champ,
    avance: async (part, info) => {
      if (info?.type === 'champ') {
        const { familles, part: explique } = soutiens(arete, info.camera);
        await journal.action('caméra', `Essai ${info.numero}/${info.total} : champ ${d1(info.camera.champ)}°`, { detail: `inclinaison ${d1(info.camera.inclinaison)}°, roulis ${d1(info.camera.roulis)}°, murs à ${d1(info.camera.cap)}°`, note: explique * 100, image: vueHypothese(info.camera, familles) });
      }
      await suivi.avance('camera', part); await respirer();
    }
  }));
  // Les hypothèses affinées, de la moins bonne à la retenue.
  for (const [i, h] of [...trouve.hypotheses.entries()].reverse()) {
    const { familles } = soutiens(arete, h);
    await journal.action('caméra', i ? `Hypothèse ${i + 1} écartée : champ ${d1(h.champ)}°` : `Caméra retenue : champ ${d1(h.champ)}°`, {
      detail: `inclinaison ${d1(h.inclinaison)}°, murs à ${d1(h.cap)}°, erreur ${d1(h.erreur)}°, ${Math.round(h.part * 100)} % des arêtes expliquées`, note: h.part * 100, image: vueHypothese(h, familles) });
    await respirer();
  }
  await suivi.fin('camera');

  // Inventaire : le lieu d'abord, puis tout le vocabulaire utile, mot par mot.
  const signal = coupure.signal; let inventaire = null, lieu = null;
  if (choisi) {
    const versBoite = ([x0, y0, x1, y1]) => [...m1000([x0, y0]), ...m1000([x1, y1])];
    const chercher = async (id, demande) => {
      const total = demande.mots.length + (demande.zoom?.length ?? 0) * (choisi.id === 'sam3' ? 6 : 0); let fait = 0;
      const lignes = [];
      const tete = await detourer(choisi, copie, demande, { signal, surLigne: async (ligne, entete) => {
        lignes.push(ligne);
        const trouves = lireLigne(ligne, entete), type = parMot.get(ligne.mot)?.type, pres = ligne.vue[2] - ligne.vue[0] < width || ligne.vue[3] - ligne.vue[1] < height;
        if (trouves.length) {
          const vue = { elements: trouves.map((t, i) => ({ id: String(i), famille: t.voc.famille })), masques: Object.fromEntries(trouves.map((t, i) => [i, t.masque])) };
          const cadres = ligne.elements.filter(e => trouves.some(t => t.masque.plages === e.plages)).map(e => versBoite(e.boite));
          await journal.action('inventaire', `${type} : ${trouves.length} ${pres ? 'vu' : 'trouvé'}${trouves.length > 1 ? 's' : ''}${pres ? ' de près' : ''}`, {
            detail: `confiance ${trouves.map(t => Math.round(t.score * 100)).slice(0, 12).join(', ')} %`, boite: cadres.length === 1 ? cadres[0] : undefined,
            traits: cadres.length > 1 ? cadres.flatMap(([a, b, c, d]) => [[a, b, c, b], [c, b, c, d], [c, d, a, d], [a, d, a, b]]) : undefined, image: vueInventaire(image, vue, { clarte: .45 }) });
        }
        await suivi.avance(id, Math.min(.98, ++fait / total)); await respirer();
      } });
      return { tete, lignes };
    };
    await suivi.debut('lieu');
    const premiers = [...INDICES_LIEU.dedans, ...INDICES_LIEU.dehors];
    const { valeur: vuLieu } = await etapeReprise(dossier, 'lieu', cle + choisi.id, () => chercher('lieu', { mots: premiers }));
    lieu = lireLieu(vuLieu.lignes.flatMap(l => lireLigne(l, vuLieu.tete)), width, height);
    if (ia === 'oui') {
      const f = await fournisseurChoisi();
      if (f.erreur) panneIa = f.erreur; else try {
        const { valeur } = await etapeReprise(dossier, 'lieu-ia', `${cle}${f.nom}${f.modele}`, async () => interrogerLieu(assistant(f, { signal: coupure.signal }), (await encoderJpeg(image, { coteMin: 768, coteMax: 768 })).toString('base64')));
        lieu = trancherLieu(lieu, valeur);
        if (lieu.corrige) await journal.action('contrôle', `Assistant ${f.modele} : la photo est prise ${lieu.lieu === 'dedans' ? 'à l’intérieur' : 'à l’extérieur'}`, { detail: 'réponse unanime, elle remplace la lecture du détecteur' });
      } catch (e) { if (arret) throw new Annule(); panneIa = e.message; }
    }
    let doute, detections;
    const inventorierLeLieu = async () => {
      doute = lieu.confiance < .25;
      await journal.action('inventaire', doute ? 'Lieu incertain : les deux vocabulaires sont essayés' : `Photo prise ${lieu.lieu === 'dedans' ? 'à l’intérieur' : 'à l’extérieur'}`, { detail: `confiance ${Math.round(lieu.confiance * 100)} %` });
      await suivi.fin('lieu');

      await suivi.debut('inventaire');
      const utiles = [...new Set([...motsPour(lieu.lieu), ...(doute ? motsPour(lieu.lieu === 'dedans' ? 'dehors' : 'dedans') : [])])], deja = new Set(premiers);
      const { valeur: vus } = await etapeReprise(dossier, lieu.baie ? 'detections-baie' : 'detections', cle + choisi.id + (lieu.corrige ? lieu.lieu : ''), () => chercher('inventaire', { mots: utiles.map(v => v.mot).filter(m => !deja.has(m)), zoom: mode === 'approfondi' ? utiles.filter(v => v.zoom && (v.ou === 'tous' || doute || v.ou === lieu.lieu)).map(v => v.mot) : [] }));
      const gardes = new Set(utiles.map(v => v.mot));
      detections = [...vuLieu.lignes, ...vus.lignes].filter(l => gardes.has(l.mot)).flatMap(l => lireLigne(l, vus.tete));
      // Intérieur ouvert vu de dehors : le mobilier d'intérieur qui n'avait pas été demandé est cherché à son tour.
      if (!doute && lieu.lieu === 'dehors' && interieurOuvert(detections, image)) {
        const reste = VOCABULAIRE.filter(v => abrite(v) && !gardes.has(v.mot) && !deja.has(v.mot));
        const { valeur: dedans } = await etapeReprise(dossier, 'detections-abri', cle + choisi.id, () => chercher('inventaire', { mots: reste.map(v => v.mot), zoom: mode === 'approfondi' ? reste.filter(v => v.zoom).map(v => v.mot) : [] }));
        detections = [...detections, ...dedans.lignes.flatMap(l => lireLigne(l, dedans.tete))];
        await journal.action('contrôle', 'Un intérieur est ouvert sur le dehors : ses meubles sont cherchés aussi');
      }
      inventaire = inventorier(detections, image, { profondeur: mesures.profondeur, lieu: doute ? null : lieu.lieu });
    };
    await inventorierLeLieu();
    if (lieu.lieu === 'dehors' && vuParLaBaie(inventaire)) {
      lieu = { ...lieu, lieu: 'dedans', confiance: 1, corrige: true, baie: true };
      await journal.action('contrôle', 'Le paysage n’est vu que par les fenêtres : la photo est prise à l’intérieur');
      await inventorierLeLieu();
    }
    await journal.action('inventaire', `Inventaire réuni : ${inventaire.elements.length} éléments, ${Math.round(inventaire.couverture * 100)} % de la photo expliqués`, { image: vueInventaire(image, inventaire), note: inventaire.couverture * 100 });
    if (inventaire.inexplique.length) await journal.action('contrôle', `${inventaire.inexplique.length} zones encore inexpliquées`, { detail: inventaire.inexplique.map(z => `${z.part} %`).join(', '), image: encadrer(vueInventaire(image, inventaire), inventaire.inexplique) });
    // En approfondi avec l'assistant : chaque zone que rien n'explique (plus de 0,5 % de la photo, 8 au plus) est recadrée et nommée
    // à trois reprises ; seul un nom unanime relance le détecteur sur cette zone, et seuls les éléments posés dans la zone sont ajoutés.
    if (ia === 'oui' && mode === 'approfondi' && inventaire.inexplique.some(z => z.part > .5)) {
      const g = await fournisseurChoisi();
      if (g.erreur) panneIa = g.erreur; else try {
        const zones = zonesAExaminer(inventaire.inexplique, inventaire.masques, width, height);
        const { valeur: zr } = await etapeReprise(dossier, 'zones', `${cle}${choisi.id}${g.nom}${g.modele}${zones.map(z => z.boite.join('/')).join(';')}`, async () => {
          const reponses = await interrogerZones({ photo: image, zones, lieu: lieu.lieu, demander: assistant(g, { signal: coupure.signal }) });
          const ajouts = [];
          for (const r of reponses) {
            if (!r.valeur || r.valeur === 'rien') continue;
            const mots = VOCABULAIRE.filter(v => v.type === r.valeur).map(v => v.mot), zone = cadreZone(image, r.boite), chemin = join(dossier, 'reprise', `${r.id}.png`);
            await ecrirePng(chemin, decouper(image, zone)); const lignes = [];
            await detourer(choisi, chemin, { mots, zoom: mots }, { signal, surLigne: async (ligne, entete) => { lignes.push(ramenerLigne(ligne, entete, { x0: zone.x0, y0: zone.y0, W: width, H: height })); await respirer(); } });
            r.trouves = nouveaux(dansBoite(lignes.flatMap(({ line, tete }) => lireLigne(line, tete)), r.boite, width, height), inventaire.masques);
            ajouts.push(...r.trouves);
          }
          return { reponses, ajouts };
        });
        for (const r of zr.reponses) await journal.action('contrôle', `Zone ${r.id} : ${r.valeur ? `« ${parType(r.valeur)?.mot ?? r.valeur} » unanime` : r.famille ? `famille « ${r.famille} » unanime, type non tranché` : 'réponse non unanime, ignorée'}`, { detail: `${r.famille ? `famille ${r.famille}, ` : ''}${r.voix} réponses sur ${r.essais}`, boite: r.boite });
        if (zr.ajouts.length) { detections = [...detections, ...zr.ajouts]; inventaire = inventorier(detections, image, { profondeur: mesures.profondeur, lieu: doute ? null : lieu.lieu }); }
        await journal.action('inventaire', `Zones relancées : ${zr.ajouts.length} éléments ajoutés`, { detail: `inventaire recalculé, ${inventaire.elements.length} éléments` });
      } catch (e) { if (arret) throw new Annule(); panneIa = e.message; await journal.action('contrôle', `Assistant indisponible : ${panneIa}`, { detail: 'le calcul continue seul' }); }
    }
    // En approfondi, l'assistant départage les objets dont la reconnaissance doute ; seule une réponse unanime renomme.
    if (ia === 'oui' && mode === 'approfondi') {
      const f = await fournisseurChoisi();
      if (f.erreur) panneIa = f.erreur; else try {
        const { valeur } = await etapeReprise(dossier, 'doutes', `${cle}${choisi.id}${f.nom}${f.modele}${aDemander(inventaire, { matieres: 0 }).doutes.map(e => e.id)}${inventaire.elements.map(e => e.id + e.type).join()}`, () => interroger({ photo: image, inventaire, lieu: lieu.lieu, demander: assistant(f, { signal: coupure.signal }), limites: { matieres: 0 } }));
        const noms = appliquer(inventaire, valeur.reponses).elements.filter(e => e.corrige).map(e => `${e.id} : ${e.type}`);
        await journal.action('contrôle', `Assistant ${f.modele} : ${valeur.reponses.length} objets douteux regardés, ${noms.length} renommés`, { detail: noms.join(', ') });
      } catch (e) { if (arret) throw new Annule(); panneIa = e.message; await journal.action('contrôle', `Assistant indisponible : ${panneIa}`, { detail: 'le calcul continue seul' }); }
    }
    // Défauts signalés par l'utilisateur (corrections.json) : chaque zone est relue ou vidée.
    const corrections = JSON.parse(await readFile(join(dossier, 'corrections.json'), 'utf8').catch(() => '{"zones":[]}')).zones;
    for (const [n, c] of corrections.entries()) {
      const zone = () => masquePolygone(c.points, width, height), vises = () => new Set(elementsDeZone(inventaire.elements, inventaire.masques, zone()).map(e => e.id));
      if (c.actions.includes('rechercher')) {
        const xs = c.points.map(p => p[0] * 1000), ys = c.points.map(p => p[1] * 1000), boite = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], cadree = cadreZone(image, boite), chemin = join(dossier, 'reprise', `correction-${n}.png`);
        const mots = motsPour(lieu.lieu).map(v => v.mot), { valeur } = await etapeReprise(dossier, `correction-${n}`, `${cle}${choisi.id}${boite.map(Math.round).join('/')}`, async () => {
          await ecrirePng(chemin, decouper(image, cadree)); const lignes = [];
          await detourer(choisi, chemin, { mots, zoom: mots }, { signal, surLigne: async (ligne, entete) => { lignes.push(ramenerLigne(ligne, entete, { x0: cadree.x0, y0: cadree.y0, W: width, H: height })); await respirer(); } });
          return { lignes };
        });
        const trouves = dansBoite(valeur.lignes.flatMap(({ line, tete }) => lireLigne(line, tete)), boite, width, height);
        if (trouves.length) { const anciens = inventaire.elements.filter(e => vises().has(e.id)).map(e => inventaire.masques[e.id]); detections = [...detections.filter(d => !anciens.some(m => iou(m, d.masque) > .5)), ...trouves]; inventaire = inventorier(detections, image, { profondeur: mesures.profondeur, lieu: doute ? null : lieu.lieu }); }
        await journal.action('contrôle', `Défaut signalé : zone relue, ${trouves.length} objets trouvés`);
      }
      if (c.actions.includes('retirer')) { const ids = vises(); inventaire = { ...inventaire, elements: inventaire.elements.filter(e => !ids.has(e.id)) }; await journal.action('contrôle', `Défaut signalé : ${ids.size} objets retirés`); }
    }
    await suivi.fin('inventaire'); await respirer();
  } else await journal.action('inventaire', 'Aucun détoureur installé : inventaire impossible sur cette machine');

  inventaire = relireSapins(assainir(inventaire), image);
  // Deuxième lecture de la caméra, sur les seules arêtes du bâti et des meubles.
  await suivi.debut('camera2');
  let final = trouve, lues = segments;
  if (inventaire) {
    lues = crediter(segments, carteBatie(inventaire, width, height));
    const utiles = lues.filter(s => s.credit === 1).length;
    if (utiles >= 25) {
      ({ valeur: final } = await etapeReprise(dossier, 'camera2', cle + choisi.id + (champ ?? ''), () => chercherCamera(lues, width, height, { nombre: mode === 'approfondi' ? 16 : 12, tirages: mode === 'approfondi' ? 60 : 20, indices: mesures.indices, impose: champ, avance: async part => { await suivi.avance('camera2', part); await respirer(); } })));
      await journal.action('caméra', `Caméra confirmée sur ${utiles} arêtes du bâti : champ ${d1(final.camera.champ)}°`, { detail: `premier calcul ${d1(trouve.camera.champ)}° ; eau, sol, arbres et toits écartés`, note: final.camera.part * 100, image: vueAretes(image, lues, final.familles) });
    } else await journal.action('caméra', `Trop peu d’arêtes sur le bâti (${utiles}) : premier calcul conservé`);
  }
  await suivi.fin('camera2');

  const rapide = mode === 'rapide'; await suivi.debut('construction');
  const { camera, hypotheses, incertitude, familles } = final, [bas, haut] = incertitude.champ;
  const fragile = camera.confiance < .8 || (haut - bas) / camera.champ > .2;
  const maison = lieu?.lieu === 'dehors' && inventaire?.elements.filter(e => e.type === 'maison').sort((a, b) => b.aire - a.aire)[0], boite = maison ? ajusterBoite(inventaire.masques[maison.id], camera) : null;
  const vueCamera = vueAretes(image, lues, familles); if (boite) dessinerRepere(vueCamera, camera, { boite, opacite: .8 });
  if (boite) await journal.action('structure', `Boîte posée sur ${maison.id}, parallèle aux murs`, { detail: `recouvre ${Math.round(boite.recouvrement * 100)} % du bâtiment ; ce n’est qu’une enveloppe`, element: maison.id, boite: maison.boite, note: boite.recouvrement * 100, image: vueCamera });
  await ecrireJson(join(dossier, 'camera.json'), { largeur: width, hauteur: height, camera, premier_calcul: trouve.camera, instruments: mesures.indices, instruments_absents: mesures.absents, incertitude, fragile, boite, hypotheses,
    supposes: { hauteur_oeil_m: 1.6 }, notes: ['La plage dit si le résultat tient quand des arêtes manquent ; ce n’est pas une erreur garantie.', 'Une photo seule ne donne pas l’échelle : la hauteur de la caméra et la distance de la boîte sont supposées.'] });
  await ecrireJson(join(dossier, 'inventaire.json'), { version: 1, lieu: lieu?.lieu ?? null, lieu_confiance: lieu?.confiance ?? null, detoureur: choisi?.nom ?? null, couverture: inventaire?.couverture ?? null, elements: inventaire?.elements ?? [], ...(inventaire ? {} : { note: 'Aucun détoureur installé.' }) });
  if (inventaire) await ecrireJson(join(dossier, 'masques.json'), inventaire.masques);
  // Construction 3D : une pièce, ou un bâtiment et son terrain.
  let scene3d = null, notes3d = null;
  if (inventaire && lieu?.lieu && mesures.profondeur) {
    await journal.action('structure', lieu.lieu === 'dedans' ? 'Construction de la pièce en 3D' : 'Construction du bâtiment et du terrain en 3D');
    const s = construire({ camera, largeur: width, hauteur: height, inventaire, profondeur: mesures.profondeur, segments, lieu: lieu.lieu, photo: image, fabriques: FABRIQUES, rapide }), fond = inventaire.elements.find(e => e.type === 'ciel')?.couleur ?? '#d6e0ee';
    await journal.action('objets', 'Recalage de chaque objet sur la photo'); const recale = recalerScene(s, { inventaire, camera, largeur: width, hauteur: height, vue: s.nuage.vue, rapide }); await journal.action('objets', `${recale.corriges.length} objets replacés`, { detail: `${recale.essais} essais` });
    const repris = reprendreStructure(s, { inventaire, camera, largeur: width, hauteur: height });
    if (repris.length) await journal.action('objets', `${repris.length} éléments de la pièce refaits d’après leur silhouette`, { detail: repris.join(', ') }); await respirer(); await suivi.fin('construction');
    // Une fois les arbres à leur place : le bois gagne sa profondeur, sans passer devant aucun d'eux.
    if (lieu.lieu !== 'dedans') boisProfond(s, { inventaire, largeur: width, hauteur: height, fabriques: FABRIQUES });
    // Matières : l'assistant regarde les surfaces construites ; sans lui, ou s'il se tait, la couleur tranche quand elle le peut.
    await suivi.debut('matieres'); const vues = surfacesVues(s.objets, inventaire, s.nuage.vue), meubles = objetsVus(s.objets, inventaire), avis = new Map([...avisHabituels(meubles), ...avisCalcul(s.objets, matiere, lieu.lieu === 'dedans')]), questions = [...vues, ...meubles].sort((a, b) => b.part - a.part);
    if (ia === 'oui') {
      const f = await fournisseurChoisi();
      if (f.erreur) panneIa = f.erreur; else try {
        await journal.action('matières', `Assistant ${f.modele} : ${f.local ? 'sur cette machine' : 'service en ligne, la photo lui est envoyée'}`);
        const { valeur } = await etapeReprise(dossier, 'assistant', `${cle}profil${MATIERES.map(m => m.id)}${choisi.id}${f.nom}${f.modele}${questions.map(v => v.o.id).join()}`, () => interrogerSurfaces({ photo: image, surfaces: questions.map(v => ({ id: v.o.id, type: v.o.type, masque: v.masque, part: v.part })), max: rapide ? 8 : 20, dedans: lieu.lieu === 'dedans', demander: assistant(f, { signal: coupure.signal }), avance: async (part, r) => { await suivi.avance('matieres', part * .8); await journal.action('matières', r.valeur && r.voix === r.essais ? `${r.id} : ${r.valeur}` : `${r.id} : réponse incertaine, ignorée`, { element: r.id }); await respirer(); } }));
        for (const [id, a] of avisDe(s.objets, valeur.reponses, avis)) avis.set(id, a);
      } catch (e) { if (arret) throw new Annule(); panneIa = e.message; }
      if (panneIa) await journal.action('matières', `Assistant indisponible : ${panneIa}`, { detail: 'le calcul continue seul' });
    }
    const corriges = JSON.parse(await readFile(join(dossier, 'corrections.json'), 'utf8').catch(() => '{"zones":[]}')).zones;
    for (const c of corriges.filter(c => c.actions.includes('matiere'))) for (const e of elementsDeZone(inventaire.elements, inventaire.masques, masquePolygone(c.points, width, height))) avis.set(e.id, { matiere: c.matiere, source: 'utilisateur' });
    for (const o of s.objets) if (avis.has(o.id)) o.avis = avis.get(o.id);
    const donnees = { photo: image, vue: s.nuage.vue, metre: s.metre, avis }, bilan = [...recreerMatieres(vues, { ...donnees, max: rapide ? 6 : 14 }), ...matieresObjets(meubles, { ...donnees, max: rapide ? 3 : 8 })]; habillerFoyers(s.objets, s.metre); await ecrireJson(join(dossier, 'matieres.json'), { matieres: bilan.map(b => ({ ...b, source: avis.get(b.id)?.source })) });
    await journal.action('matières', `${bilan.filter(b => b.matiere).length} matières recréées d’après la photo`, { detail: bilan.filter(b => b.matiere).map(b => `${b.id} : ${b.matiere}`).join(', ') }); await suivi.fin('matieres'); await respirer();
    const tris = s.objets.flatMap((o, id) => o.pieces.filter(p => !(p.opacite < .5)).flatMap(p => p.triangles.map(q => ({ p: q.map(v => [v[0], v[1] - 1, v[2]]), couleur: p.couleur, id, emission: p.emission }))));
    const image3d = rendre(tris, camera, width, height, { fond: [1, 3, 5].map(i => parseInt(fond.slice(i, i + 2), 16)) }); await respirer();
    notes3d = mesurer({ objets: s.objets, masques: inventaire.masques, camera, largeur: width, hauteur: height, triangles: tris, image: image3d });
    const nom = `photo3d-${basename(photo).replace(/\.[^.]+$/, '').normalize('NFD').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase().replace(/^-+|-+$/g, '').slice(0, 30) || 'scene'}`, sortie3d = versScene(s, { id: nom, titre: `Photo ${basename(photo)}`, camera, lieu: lieu.lieu, inventaire, photo: image });
    await ecrireJson(join(dossier, 'scene.json'), sortie3d.scene);
    await ecrireJpeg(join(dossier, 'rendu.jpg'), image3d.image);
    await preparerCartes(sortie3d.modeles); for (const m of sortie3d.modeles) await writeFile(join(dossier, basename(m.chemin)), versGlb([m]));
    scene3d = { ...s, image: image3d.image, elements: sortie3d.scene.elements.length, ecrits: sortie3d.scene.elements, modeles: sortie3d.modeles.length };
    await journal.action('structure', `Scène 3D : ${scene3d.elements} éléments séparés, recouvrement moyen ${Math.round(notes3d.moyenne * 100)} %`, { detail: `caméra à ${s.metre.toFixed(2)} m, d’après ${s.mesures.length} objets de taille connue`, note: notes3d.moyenne * 100, image: scene3d.image });
  }
  await ecrireJson(join(dossier, 'ecarts.json'), { note: scene3d ? `Scène 3D construite. Recouvrement moyen avec la photo : ${Math.round(notes3d.moyenne * 100)} %.` : 'Mesures et inventaire seulement : la scène n’est pas encore construite, aucun rendu n’est comparé.', elements: [
    ...(notes3d ? inventaire.elements.map(e => { const c = notes3d.elements[e.id], absent = notes3d.absents.includes(e.id); return { id: e.id, type: e.type, note: Math.round(c.iou * 100), ecart_bord_px: c.ecart_bord === null ? null : Math.round(c.ecart_bord * 10) / 10, boite: e.boite, ecart: absent ? 'Absent du rendu : pas encore construit, ou caché par un autre objet.' : c.iou < .6 ? 'Forme ou place à corriger.' : null }; }).filter(e => e.ecart).sort((a, b) => a.note - b.note) : []),
    { id: 'camera', type: 'camera', note: null, erreur_deg: camera.erreur, part_expliquee: camera.part, fragile, ecart: fragile ? `Champ incertain : entre ${bas.toFixed(0)}° et ${haut.toFixed(0)}°, retenu ${camera.champ.toFixed(0)}°.` : null },
    ...(inventaire?.inexplique ?? []).map((z, i) => ({ id: `inexplique-${i + 1}`, type: 'zone inexpliquée', note: null, boite: z.boite, ecart: `${z.part} % de la photo sans élément reconnu.` })),
    ...(inventaire?.elements ?? []).filter(e => e.confiance < .6).map(e => ({ id: e.id, type: e.type, note: null, boite: e.boite, ecart: `Identification peu sûre (${Math.round(e.confiance * 100)} %)${e.autres ? `, peut-être ${e.autres[0].type}` : ''}.` })) ] });
  if (!scene3d) { await suivi.fin('construction'); await suivi.debut('matieres'); await suivi.fin('matieres'); } await suivi.debut('controle');
  // Le moteur dit lui-même ce qui n'a pas bien marché, et quoi faire.
  const signal3d = signaler({ mode, detoureur: choisi?.nom ?? null, lieu, camera: { fragile, champ: camera.champ, bas, haut }, couverture: inventaire?.couverture ?? null, absents: mesures.absents, scene: !!scene3d, assistant: panneIa,
    objets: notes3d ? compterObjets(inventaire.elements, scene3d.ecrits, notes3d) : null });
  // Vérification : objets fragiles d'après les mesures, second avis de l'assistant, puis relecture de leur zone par le détecteur.
  if (notes3d && choisi) {
    const candidats = aVerifier({ elements: inventaire.elements, scene: scene3d.ecrits, mesure: notes3d }); let avis = new Map(), relectures = [];
    if (ia === 'oui' && !panneIa) {
      const f = await fournisseurChoisi();
      if (!f.erreur) try { avis = await demanderAvis({ candidats, photo: image, masques: inventaire.masques, demander: assistant(f, { signal: coupure.signal }) }); }
      catch (e) { if (arret) throw new Annule(); panneIa = e.message; }
    }
    try {
      for (const [i, p] of planches(image, candidats, inventaire.masques).entries()) {
        const chemin = join(dossier, 'reprise', `relecture-${i + 1}.png`); await ecrirePng(chemin, p.image); const lues = [];
        await detourer(choisi, chemin, { mots: [...new Set(candidats.map(c => parType(c.type).mot))], zoom: [] }, { signal, surLigne: async (ligne, entete) => { lues.push(...lireLigne(ligne, entete)); await respirer(); } });
        relectures.push(...relire(p.cases, lues.map(d => ({ type: d.type, boite: cadre(d.masque) }))));
      }
    } catch (e) { if (arret) throw new Annule(); await journal.action('contrôle', `Relecture des zones impossible : ${e.message}`); relectures = []; }
    const douteux = verdicts({ candidats, avis, relectures });
    for (const v of douteux) { v.preuve = `preuve-${v.id}.jpg`; await ecrireJpeg(join(dossier, v.preuve), preuve(image, inventaire.masques[v.id], scene3d.image)); }
    // Sans validation demandée, les seules erreurs certaines sont retirées ; les doutes restent à l'utilisateur.
    const retires = valider === 'non' ? douteux.filter(v => v.verdict === 'erreur') : [];
    if (retires.length) {
      const ids = new Set(retires.flatMap(v => v.ids)), fichier = join(dossier, 'scene.json'), ecrite = JSON.parse(await readFile(fichier, 'utf8'));
      await ecrireJson(fichier, { ...ecrite, elements: ecrite.elements.filter(e => !ids.has(e.id)) });
      for (const v of retires) v.retire = true;
    }
    // Question de caméra, posée à la fin avec les deux cadrages dessinés sur la photo.
    const propose = valider === 'oui' && champ === undefined ? champAProposer(camera, mesures.indices) : null; let question = null;
    if (propose) {
      const autre = auChamp(lues, width, height, camera, propose, mesures.indices), dessin = (c, f) => dessinerRepere(vueAretes(image, lues, f), c, { opacite: .7 });
      question = { retenu: Math.round(camera.champ * 10) / 10, propose, preuves: ['preuve-champ-retenu.jpg', 'preuve-champ-propose.jpg'] };
      await ecrireJpeg(join(dossier, question.preuves[0]), dessin(camera, familles)); await ecrireJpeg(join(dossier, question.preuves[1]), dessin(autre.camera, autre.familles));
      await journal.action('contrôle', `Champ de la caméra à confirmer : ${d1(camera.champ)}° retenu, ${d1(propose)}° proposé par les réseaux`);
    }
    await ecrireJson(join(dossier, 'verification.json'), { version: 2, assistant: avis.size > 0, validation: valider === 'oui', elements: douteux, ...(question ? { camera: question } : {}) });
    if (douteux.length) await journal.action('contrôle', `${douteux.length} objets à vérifier${retires.length ? `, ${retires.length} retirés d’office` : ''}`, { detail: douteux.map(d => `${d.nom} (${d.verdict}) : ${d.raisons.join(', ')}`).join(' ; ') });
  }
  await ecrireJson(join(dossier, 'signalement.json'), signal3d); for (const p of signal3d.problemes) await journal.action('contrôle', `${p.gravite === 'grave' ? 'GROS PROBLÈME' : 'À savoir'}, ${p.sujet} : ${p.message}`);
  await ecrireJpeg(join(dossier, 'controle-camera.jpg'), vueCamera);
  if (inventaire) await ecrireJpeg(join(dossier, 'controle-inventaire.jpg'), vueInventaire(image, inventaire));
  await ecrireJpeg(join(dossier, 'rendu.jpg'), scene3d?.image ?? vueRepere(camera, width, height, boite));
  await journal.action('contrôle', scene3d ? 'Scène 3D écrite, prête à importer dans Winterlight' : 'Mesures et inventaire terminés ; la scène n’est pas encore construite', { detail: fragile ? 'caméra fragile, à confirmer par la structure' : undefined });
  await suivi.fin('controle');
  await suivi.termine();
  console.log(`Caméra : champ ${camera.champ.toFixed(1)}° [${bas.toFixed(0)} à ${haut.toFixed(0)}], inclinaison ${camera.inclinaison.toFixed(1)}°, roulis ${camera.roulis.toFixed(1)}°, cap ${camera.cap.toFixed(1)}°${fragile ? ' ; FRAGILE' : ''}.`);
  if (inventaire) console.log(`Inventaire (${lieu.lieu}, ${choisi.nom}) : ${inventaire.elements.length} éléments, ${Math.round(inventaire.couverture * 100)} % de la photo expliqués.`);
  if (scene3d) console.log(`Scène 3D : ${scene3d.elements} éléments, ${scene3d.modeles} modèles, recouvrement moyen ${Math.round(notes3d.moyenne * 100)} % ; scene.json à importer dans Winterlight.`);
  for (const p of signal3d.problemes) console.log(`${p.gravite === 'grave' ? 'GROS PROBLÈME' : 'À savoir'} (${p.sujet}) : ${p.message}`);
  if (signal3d.conseil) console.log(signal3d.conseil);
} catch (erreur) {
  if (erreur instanceof Annule || arret) { await suivi.annule(); console.error('Calcul annulé.'); process.exitCode = 130; }
  else { await suivi.echec(erreur.message); console.error(erreur.message); process.exitCode = 1; }
}

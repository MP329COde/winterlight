# Plan : moteur de textures (validé le 27/12/2026, essai cuir fait, non commité)

## Avancement au 28/12/2026

- Étape 0 : `tools/mesure-textures.mjs` (temps et empreinte des 60 matières). Mémoire et images par seconde par scène : non mesurées.
- Étape 1 : bruits communs (`src/texture-noise.js`), noms en double refusés, 59 matières identiques au pixel près.
  La réunion de `finishes.js`, `props-kit` et `pbr-assets` sous un même registre reste à faire (seul le cuir est partagé).
- Étape 1 bis : recette cuir (`src/material-recipes.js`), occlusion, fauteuils et pièces exportées ; vue dans « Salon de lecture »
  en profils élevé et économie. **En attente de validation.** Non vérifié : télé, sélecteur de la page Décor, export relu dans Blender.
- Après un premier retour (« pas assez, la forme aussi ») : assises refaites (`src/props-upholstery.js`, `props-seats.js`) avec
  dossier capitonné, oreilles galbées, accoudoirs enroulés, passepoils, clous, et un coussin qui bombe réellement.
  Touche toutes les scènes avec sièges ou lits : leurs boucles sont à recalculer. Canapé du chalet (`cabin-scene.js`) non refait.
- Fauteuil en cuir **validé** par l'utilisateur le 28/12.
- Suite faite, **à valider** : mobilier (menuiserie dans `src/props-joinery.js`, placage à fil fin, chaises, tables, rondin, lit, pouf,
  malle), recettes laine bouclée et givre (givre : environ 350 ms à 512 px). Restent : tabouret, banc, fauteuil à bascule, lampes, poêle.
- Validé le 28/12 : mobilier, laine bouclée, givre ; l'utilisateur demande de continuer sans attendre.
- Fait ensuite, non encore vu par lui : pluie par matière (`wetness.js`, réglages `wetAmount`/`wetSpots`), sept sièges et formes
  réglables (`src/props-sofa.js`, hauteurs égales au dernier commit), tabouret, repose-pieds, banc, bascule, et cinq pierres
  (détail minéral commun dans `material-recipes.js`). Reste : brique, galets, crépi, bois, marbre, papiers peints, lampes, poêle.
- Validé ensuite par l'utilisateur (sièges, pluie, pierres). Puis fait, à voir : bois (détail commun `timber`), bois brûlé, marbre,
  damas, papier à médaillons, enduit, brique, poêle, échelle, paravent, miroir, suspension (`src/props-hearth.js`).
  Les boucles vidéo ne sont pas recalculées (consigne du 28/12).
- Puis, à voir : objets de table (`src/props-tableware.js`, bougies à cire fondue dans `props-build.js`). Ensuite : autres familles
  d'objets, nouvelles matières, réglages de finition.
- Fait, à voir : six matières (`src/new-textures.js`) dans les choix de sol et de mur, réglage d'usure (`src/wear.js`).
  Reste : jardin, jouets, cadeaux, luminaires, portes, poutres ; usure sur les meubles.
  Défaut déjà présent au dernier commit, non traité : ombres noires en escalier sur la cheminée de pierre.
- Calcul du cuir : 42 ms à 256 px, 155 ms à 512 px (avant : 5 et 24 ms).
- À la publication : les boucles vidéo de « Salon de lecture » sont à recalculer.

Rédigé le 27/12/2026. Sources : lecture du code, planche des 60 générateurs de `src/textures.js`, réponses des sessions
« Analyse des bugs du moteur photo réaliste », « Moteur de personnalisation et rendu » (cloud), « Agent de correction et création » et « Planification des versions ».

## État actuel

- Plusieurs systèmes qui se recoupent : générateurs procéduraux (`textures.js`, `floor-textures-*`, `wall-textures.js`,
  `season-textures.js`, `textile-textures.js`), 11 matières d'objets (`finishes.js`, 256 px), photos CC0 (`pbr-assets.js`),
  extraction depuis photo (`moteur/textures/`), tricot et toile de `props-kit`.
- Cartes produites par `buildPbr` : couleur, normales, rugosité (métal possible). Pas d'occlusion ni de hauteur conservée.
- La fonction de hachage est recopiée dans au moins 4 fichiers.
- 60 générateurs : environ 1 s au total à 256 px sur cette machine ; les plus lents 25 à 47 ms chacun.

Défauts visibles sur la planche (rendu hors application, sans le détail ajouté par le shader) :
- cuir, laine bouclée, givre : même motif en labyrinthe, matière non reconnaissable ;
- marbre : veines semblables à des traits de crayon ; papier peint à sapins mal raccordé ;
- rondins, bardage, lambris : presque pas de fibre ; pierres et mosaïque trop lisses et régulières ;
- parquets à motif : répétition très visible.

Défauts signalés dans les scènes et l'application (session « Agent de correction et création ») :
- plaids et fourrures en gros pavés flous (échelle trop grande) ;
- cuir et bois des meubles en aplats sombres sans grain ;
- meubles natifs de l'application (table, chaise) d'une seule couleur, sans matière ;
- petits objets (moins de 8 px par mètre utiles) sans aucune texture.

## Principe proposé

Un moteur de **recettes** : une matière est une description (motif, bruits, usure, couleurs, taille réelle en mètres, graine),
calculée par un module pur et déterministe. Le même résultat sert l'application (workers), l'éditeur, les `.glb`, Blender et les tests.

Il sort couleur, normales, rugosité, métal et **occlusion**. L'occlusion se range dans le canal rouge, libre, de la carte de
rugosité : pas de texture supplémentaire en mémoire.

Calcul sur processeur d'abord (identique sur toutes les machines, testable sous Node). Le calcul sur carte graphique ne serait
étudié que si les mesures montrent qu'il est nécessaire.

## Intégration au moteur graphique et au rendu (`src/`)

Le moteur de recettes n'est utile que branché à l'écran. Chaque famille est donc intégrée et regardée dans l'application
avant de passer à la suivante, et non à la fin.

| Point de branchement | Travail prévu |
|---|---|
| `TextureLibrary.pbr` (`textures.js`) | garder la même signature : les 17 fichiers qui l'appellent profitent des recettes sans être réécrits |
| Occlusion | `aoMap` = la carte de rugosité (canal rouge), recopiée par les `{ ...set }` existants ; vérifier le cumul avec l'occlusion d'écran des profils élevés |
| Aplats sans texture | objets créés en couleur unie (meubles, accessoires) : leur donner une recette, avec des coordonnées en mètres (`worldUv`) |
| Photos CC0 (`pbr-assets.js`) | les garder, sous le même registre ; remplacement seulement si la recette est jugée meilleure à l'écran |
| Détail de surface (`surface-detail.js`) | profils par nouvelle matière ; anti-répétition et reflets sans scintillement |
| Pluie et neige (`wetness.js`, neige) | vérifier chaque matière sèche, mouillée et enneigée ; garder les `onBeforeCompile` au clonage |
| Chargement (`engine.js`, worker, `startup-textures.json`) | manifeste de démarrage régénéré ; aucune nouvelle saccade ; nettoyage au changement de scène et reprise après perte de contexte |
| Profils (`settings.js`) | bas, économie et télé : taille réduite, pas d'occlusion ni d'anti-répétition |
| Personnalisation (page Décor, éditeur, `scene-overlay.js`) | choix de la recette et de ses réglages, enregistrés dans la scène |
| Exports (`model-glb.js`, Blender) | mêmes cartes que dans l'application |
| Boucles vidéo (`photo-bake.js`) | la clé doit changer quand le rendu par défaut change ; recalcul unique à la fin, avec accord |

Contrôle de chaque famille dans l'application : captures de jour, le soir et la nuit, profil élevé et profil bas, sec, pluie
et neige, comparées aux captures de référence ; images par seconde, mémoire et temps de chargement relevés.

Les fichiers de `src/` sont partagés avec d'autres sessions : vérifier l'état de git et les prévenir avant chaque famille.

## Étapes

| Étape | Contenu | Changement visible |
|---|---|---|
| 0. Mesures | temps et mémoire par scène, captures de référence, empreinte des pixels de chaque matière actuelle | aucun |
| 1. Socle | registre unique des matières, bruits communs, branchement dans `TextureLibrary` ; pixels identiques, vérifiés par les empreintes | aucun |
| 1 bis. Essai à l'écran | une seule matière (le cuir) de bout en bout : recette, occlusion, profils, pluie, export ; à valider avant de généraliser | oui (une matière) |
| 2. Moteur | bruits de gradient, déformation, cellules, tissages, fibres, appareillages ; occlusion, usure des arêtes ; détails en millimètres, limités selon la résolution (moiré) | aucun |
| 3. Anciennes | famille par famille : textiles et cuir, bois, pierres et marbre, carrelages, papiers peints, neige et enduits ; intégrée au rendu, avant/après dans l'application à valider pour chacune | oui |
| 3 bis. Objets | matière pour les meubles natifs ; échelle tirée d'une taille réelle (maille, largeur de lame) ; matière procédurale teintée quand la photo est trop petite ou floue ; contrôle sur le banc de 20 photos | oui |
| 4. Nouvelles | torsades et côtes, jacquard de Noël, sherpa, fourrure, lin, jute, velours côtelé, bois de bout, écorces par essence, cuivre et laiton patinés, fer forgé, verre givré, neige poudreuse / tassée / croûtée, glace craquelée, papiers cadeaux, céramique craquelée | oui (au choix) |
| 5. Réglages | 2 à 4 couleurs, échelle, rotation, relief, brillance, usure, givre, graine, préréglages ; éditeur, page Décor, IA ; 7 langues | oui (au choix) |
| 6. Finitions | anti-répétition par tuiles hexagonales, reflets sans scintillement ; lien avec l'extraction depuis photo | oui |

## Contraintes à tenir

- Aucune image ajoutée au paquet (`content/textures` pèse déjà environ 22 Mo).
- Démarrage et mémoire pas pires qu'aujourd'hui, mesurés aussi sur profil télé ; cache de 96 Mio conservé ; profil bas allégé.
- Un réglage nouveau reste hors de la clé des boucles tant qu'il vaut sa valeur par défaut.
- Changer une matière par défaut périme les boucles des fonds concernés (74 fonds d'après la session des versions) :
  un seul recalcul, à la fin, avec accord.
- Textures libérées au changement de scène, reconstructibles après une perte de contexte WebGL.
- Noms uniques dans `generators` : un doublon écrase l'autre sans erreur.
- Palette et style actuels conservés. Licence connue pour toute source (dépôt public).

## À décider

1. Anciennes matières : les remplacer (recommandé, famille par famille après validation) ou garder l'ancienne et proposer la nouvelle en option.
2. Tout procédural (recommandé) ou aussi de nouvelles photos CC0.
3. Version : 1.0.0 (avis de la session des versions). Les étapes 0 et 1, invisibles, peuvent commencer avant.

## Points ouverts

- Pas encore de réponse de la session « Amélioration de l'éditeur IA » : la partie IA de l'étape 5 pourra être ajustée.
- `moteur/textures/` appartient à la session « Atelier des modèles 3D photoréalistes » (non consultée, absente de la liste) ; `moteur/sortie/matieres.mjs` et `scene.mjs` ont des modifications non commitées en cours.
- `floor-textures-*`, `wall-textures`, `finishes`, `pbr-assets` n'ont pas été audités ligne à ligne par une autre session.
- Sélecteur de matière de la page Décor jamais vérifié à l'écran (signalé par la session cloud).

## Suite du 28/12 : ombres, bois, papier

- Ombres des lumières ponctuelles (`src/shadow-filter.js`) : neuf prises en disque au lieu de cinq en diagonale,
  les losanges au bord des grandes ombres ont disparu (au prix de 36 lectures par pixel et par lumière au lieu de 20).
- Bois `timber` et `pine` (portes, charpente, mobilier) : `src/texture-repeat.js` casse la grille de nœuds.
- Papier cadeau : relief froissé partagé, plus marqué sur le kraft et le métallisé.
- Luminaires : photographiés, rien à reprendre.
- À décider : les ombres des chaussettes sur la cheminée sont presque noires. Elles viennent de la lampe
  « Lumière 1 » de la scène du salon (intensité 200), réglage de scène laissé tel quel.

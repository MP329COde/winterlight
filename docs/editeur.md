# Éditeur visuel des scènes

L'éditeur permet de composer les fonds d'écran sans toucher au code : déplacer et régler les sapins, cadeaux, bougies et lumières ; masquer ou repositionner les objets des scènes existantes ; importer des modèles 3D ; créer de nouveaux fonds ; définir la caméra du précalcul. Il est intégré à l'application de bureau (depuis la 0.9) et s'ouvre aussi en développement, depuis un clone du dépôt (`npm run editor`).

## Lancer l'éditeur

```sh
npm install
npm run editor            # ouvre http://127.0.0.1:5174/editor.html
npm run editor -- --port 5180 --no-open
```

La vue 3D utilise le moteur de l'application : ce que vous voyez est ce que l'application affichera (« Aperçu final » donne la qualité du précalcul).

## Se repérer

À gauche, une bande verticale ouvre une rubrique à la fois (**Ajouter**, **Guirlandes**, **Météo**, **Lumière**, **Objets**, **Ateliers**) ; un second clic la referme. **Ajouter** montre les modèles en images, avec une seule recherche : un clic pose l'objet, un glisser-déposer le place à l'endroit voulu. À droite, les onglets **Réglages** et **Assistant** (fermé au démarrage). La barre du haut garde le nom de la scène, annuler, rétablir, « Essayer », « Enregistrer » et « ⋯ » (nouvelle scène, photo, import, export, précalcul, historique, outils, aide). Le placement de l'objet choisi (hauteur, orientation, taille, poser, dupliquer) est en tête de l'onglet Réglages ; aucune barre ne flotte sur la vue. L'atelier des **Modèles** (sapins et décors) s'ouvre depuis Ateliers. Au premier lancement, une **visite guidée** de six étapes présente la bibliothèque, la vue, l'inspecteur, l'onglet Modèles, « Précalculer » et « Enregistrer » ; elle est mémorisée dans le navigateur (`localStorage`, clé `winterlight.editor.tour`) et se relance depuis l'aide. Le bouton **?** de la barre (ou F1) ouvre l'aide intégrée ([`src/editor/help.js`](../src/editor/help.js), à tenir à jour avec ce document) ; la touche **?** affiche tous les raccourcis.

Les colonnes s'adaptent à la fenêtre (de 1024 à 2560 px de large) et se redimensionnent en glissant leur bord : double-clic pour revenir à la largeur par défaut, flèches au clavier. Les largeurs sont mémorisées (`winterlight.editor.layout`). Sous 1480 px, la barre d'outils passe aux libellés courts ; plus étroite, elle passe sur deux lignes.

| Action | Commande |
|---|---|
| Sélectionner un objet | clic dans la vue ou dans la hiérarchie |
| Sélection multiple, pièce exacte | Maj+clic, Alt+clic |
| Tout sélectionner (éléments ajoutés) | Ctrl+A |
| Tourner / déplacer / zoomer la vue | glisser / clic droit / molette |
| Choisir la fonction : déplacer, tourner, taille | G, R, S ou les boutons sous la vue |
| Manier à la souris ou au trackpad | tirer une flèche, un anneau ou un cube (cube central : tout agrandir) ; glisser ailleurs tourne la vue |
| Ajuster pas à pas | flèches du clavier, selon la fonction (Maj : grand pas, Alt : petit pas) |
| Monter, descendre | Ctrl+↑ ↓ |
| Dupliquer | Maj+D ou Ctrl+D |
| Reposer, rotation nulle, échelle 1 | Alt+G, Alt+R, Alt+S |
| Aimantation (5 cm, 15°) | bouton « Aimanter » |
| Cadrer la sélection | F (ou double-clic dans la hiérarchie) |
| Masquer ou afficher | H |
| Dupliquer, supprimer | Ctrl+D, Suppr |
| Désélectionner | Échap |
| Annuler, rétablir | Ctrl+Z, Ctrl+Maj+Z (ou Ctrl+Y) |
| Enregistrer | Ctrl+S (la scène, ou le modèle dans l'onglet Modèles) |
| Voir depuis la caméra du précalcul | P |
| Raccourcis, aide | ?, F1 |

L'inspecteur, à droite, affiche les champs de l'élément sélectionné : position, rotation en degrés et échelle, puis ses paramètres (silhouette et hauteur du sapin, décorations, guirlande, forme et papier d'un cadeau, cire et flamme d'une bougie, couleur, intensité et portée d'une lumière, matériau d'une forme ou d'un modèle). Un ↺ ramène un champ à sa valeur par défaut ; un double-clic sur un curseur fait de même. Avec plusieurs objets sélectionnés, la poignée agit sur le groupe autour de son centre. Sans sélection, l'inspecteur affiche les propriétés de la scène : nom, caméra du précalcul (« Utiliser la vue actuelle ») et ambiance (ciel, étalonnage, neige, brume, guirlandes, feu…). Une ambiance propre à la scène est marquée ↺.

## Guirlandes

- **Dessiner** : « Dessiner une guirlande… », choisissez un préréglage dans la barre, cliquez les points d’accroche, puis Entrée.
- **Poser automatiquement** : sélectionnez un objet, choisissez « Sur le dessus », « Encadrement », « En spirale autour » ou « Le long d’une pente » ; « Tour du plafond » n’a besoin d’aucune sélection.
- **Ajuster** : les points d’une guirlande sélectionnée se déplacent à la souris.
- **Préréglages** (18) : changent l’apparence, gardent le tracé.
- **Réglages** : essence (sapin, épicéa, pin, cèdre, houx, lierre, gui, eucalyptus, olivier, laurier, magnolia, buis, mélange), épaisseur, taille et teinte des rameaux, givre, quatorze décors et leurs couleurs, douze formes d’ampoules, suite de couleurs libre, taille, éclat, halo, pendants, douilles et fil. La plupart se règlent aussi segment par segment.
- Les couronnes partagent les essences et les décors.

## Rendu de l'aperçu et personnalisation

La barre posée sur la vue 3D ne change que **l'aperçu** : ni la scène enregistrée, ni le précalcul, ni l'application. Les choix sont mémorisés sur l'ordinateur (`winterlight.editor.render`, `winterlight.editor.prefs`).

- **Rendu** : préréglages *Économe*, *Équilibré* (défaut), *Aperçu final*, *Maximal* ; réglages détaillés (résolution, images par seconde, ombres, anticrénelage, occlusion ambiante, halo, textures, détail des sapins et du feu, flocons). Une retouche passe en « Personnalisé ». La cadence peut suivre l'écran (**Maximum de l'écran**, utilisé par *Maximal*) ; si la machine ne tient pas, elle descend par divisions régulières. Ni la cadence ni la définition ne dépassent ce que l'écran peut afficher, et les valeurs sont recalculées quand la fenêtre change d'écran. **Ralentir au repos** descend à 12 i/s après 20 s sans interaction ou quand la fenêtre perd le focus. **Statistiques** affiche i/s, temps processeur par image, définition, appels de dessin, triangles, géométries et textures.
- **Mode d'affichage** : rendu, argile, fil de fer, normales. **Vue** : face, gauche, droite, dessus, trois quarts.
- <img src="icons/pause.svg" alt="pause" width="16" height="16"> fige l'animation (l'image n'est redessinée que lorsqu'elle change), <img src="icons/download.svg" alt="capture" width="16" height="16"> enregistre l'image de la vue, **<img src="icons/panelleft.svg" alt="panneau gauche" width="16" height="16"> <img src="icons/panelright.svg" alt="panneau droit" width="16" height="16">** (touches `[` et `]`) masquent les panneaux.
- **<img src="icons/gear.svg" alt="engrenage" width="16" height="16"> Paramètres** : cinq catégories et une recherche. Le volet ne voile pas l’éditeur : chaque choix se voit aussitôt.
  - **Général** : niveau, scène, rubrique et poignée au démarrage, aimantation et assistant au démarrage, demande avant suppression, animation de pose.
  - **Apparence** : thème (nuit, neige, givre, braise, contraste élevé), couleur d’accent ou couleur libre, angles, police, densité, taille du texte, animations.
  - **Disposition** : taille des menus, place des panneaux, de la barre et de l’assistant, noms sous les icônes, rubriques de la bande (retirées ou réordonnées), largeur des colonnes.
  - **Bibliothèque** : taille des images, pastilles, grand aperçu et son délai, favoris (étoile des cartes, rayon **Favoris**, partagés avec le catalogue).
  - **Vue 3D** : pointeur, vitesses de navigation, amorti, zoom vers le pointeur, grille, poignée, contour, guides, cadre de diffusion, champ de vision, aimantation.
  - **Raccourcis** : les touches à une lettre se changent (une touche déjà prise est échangée).
  - **Exporter / Importer** : les réglages et les favoris passent d’un ordinateur à l’autre.
- **Ctrl+K** ouvre la palette de commandes (actions, ajout d'éléments, sélection par nom, ouverture d'une scène). Le champ de la rubrique Objets filtre la liste ; le décor de la scène y est replié.

Code : [`studio.js`](../src/editor/studio.js) (interface), [`studio-render.js`](../src/editor/studio-render.js) (vue 3D), [`render-options.js`](../src/editor/render-options.js) et [`prefs.js`](../src/editor/prefs.js) (logique pure, testée par `test/editor-studio.test.js`).

## Modifier une scène existante

Choisissez la scène dans la liste en haut à gauche : les cinq ambiances et les seize décors 3D sont modifiables. Les modifications sont enregistrées dans `content/scenes/<id>.json` (par exemple `content/scenes/tree.json` ou `content/scenes/photo-3.json`) ; la scène procédurale d'origine reste intacte et le fichier ne contient que les différences :

- les éléments ajoutés : sapin décoré, cadeau, bougie, lumière, forme simple, modèle 3D et, pour l'extérieur, traces dans la neige, congère, bonhomme de neige, lanterne, tas de bûches, luge. « Disperser… » en place d'un coup de nombreux, tous différents (graine par élément), dans une zone rectangulaire ou circulaire avec un espacement minimal ;
- décorations extérieures : arche lumineuse, sucre d’orge géant, étoile lumineuse, porte d’entrée, boîte aux lettres, banc, braséro, stalactites, étal de marché. Pour composer une place ou un parc : traîneau du Père Noël, manège, kiosque, pont de bois, étang gelé, allée pavée (elle épouse le relief), muret, sculptures de glace, fontaine gelée, feu de camp. « Aligner des copies… » répète l’élément choisi en rangée, en allée (deux rangées face à face) ou en cercle, l’original restant le premier point ; un seul Ctrl+Z annule le lot ;
- le **catalogue de modèles** (bouton « Catalogue de modèles… » de la bibliothèque) : plus de 1 800 modèles prêts à poser, en 18 catégories (sapins, arbres d’hiver, luminaires, jouets et instruments, mobilier, charpente, portes, fenêtres, maisons, jardin…), avec vignette et recherche. Ce sont des formes déclinées en finitions (bois, couleurs, métaux) ; une fois posé, un modèle se règle comme n'importe quel élément. Après l'ajout d'un objet à une collection, relancer `node tools/model_effects.mjs` ;
- les objets d'origine masqués (`remove`) : œil dans la hiérarchie, H ou Suppr ;
- les objets d'origine déplacés (`overrides`) : sélectionnez-les puis utilisez la poignée ; « Rétablir la position d'origine » annule le déplacement. La section « Apparence » change leur couleur et leur matière ; « Rétablir l’apparence d’origine » l’annule.

Les objets nommés `famille:variante` (conifères de la fenêtre, variantes de décor…) sont regroupés et repliés dans la hiérarchie ; <img src="icons/chevronright.svg" alt="déplier" width="16" height="16"> déplie les sous-objets.

## Ateliers de modèles (onglet « Modèles »)

Deux ateliers créent des modèles réutilisables ; un modèle enregistré est aussitôt proposé dans les scènes.

- **Sapins** (`content/trees/<id>.json`) : essence, pied, étages, retombée, volume, aiguilles, teinte, graine. La **silhouette** (rayon de la couronne, du pied à la pointe) se dessine point par point : glisser un point, double-clic pour en ajouter, clic droit pour en retirer ; ↑↓ choisissent un point et ←→ l'ajustent (Maj : ×5) ; le panneau du point donne son rayon exact. Formes prédéfinies (Cône, Colonne, Étages, Ogive), « Adoucir », « Symétrie » (deux moitiés, ou demi-silhouette agrandie) et « Grille ». L'aperçu montre le sapin « Nu » ou « Décoré ».
- **Décors** (`content/components/<famille>/<id>.json`) : cheminée, feu, neige, nuages, aurore, bougies, guirlande, bûches, réserve de bois, cadeaux, tapis, assise, suspension, rochers, montagnes. Choisissez la famille et un modèle de base intégré, puis ajustez ses paramètres ; « Tout à neutre » revient au modèle de base. L'aperçu affiche le décor dans une scène qui l'utilise (« Vue de la scène » revient à son cadrage).

Dans les deux ateliers : « Avant / après » affiche la version de référence (enregistrée, ou modèle de départ) pour comparer ; « Varier » tire une variante plausible ; « Recadrer » (ou double-clic dans l'aperçu) recentre ; annuler et rétablir (Ctrl+Z, Ctrl+Maj+Z) sont propres à l'atelier ; « Tout annuler » abandonne les modifications. La liste propose Nouveau, Dupliquer, Renommer et, pour un modèle intégré remplacé, « Rétablir l'original » ; un point • signale un modèle non enregistré.

## Assistant IA

Le bouton **Assistant** (Ctrl+J) ouvre une discussion avec une IA (locale ou par API) qui travaille dans la scène : voir [assistant-ia.md](assistant-ia.md), qui couvre aussi le serveur MCP et Blender.

## Importer une photo (développement)

Le bouton **Importer une photo** reconstruit une scène 3D à partir d'une image JPEG ou PNG de 40 Mo au plus. Le calcul est fait par le [moteur](../moteur/README.md). Il peut durer plusieurs minutes et faire chauffer la machine. Fermer la boîte l'annule. Il n'existe que dans l'éditeur lancé par `npm run editor` : le bouton est absent de l'application de bureau.

| Réglage | Effet |
|---|---|
| Sans IA | Tout est calculé sur la machine. |
| Avec l'assistant IA | La photo est envoyée au fournisseur réglé dans l'assistant ; un modèle local la garde sur la machine. |
| Me demander avant de corriger une erreur | Coché d'office. L'assistant vérifie le résultat, le moteur recalcule la zone signalée, et les cas douteux sont posés en questions à la fin, preuve à l'appui. |

### Signaler un défaut

Sur une scène importée depuis cet appareil, **Signaler un défaut** ouvre la photo et la reconstruction côte à côte. Entourez le défaut sur l'une des deux : la sélection s'accroche aux objets visés. **Analyser** donne l'avis de l'assistant, s'il est demandé, puis propose trois corrections :

- chercher de nouveau un objet manquant dans la zone ;
- retirer les objets sélectionnés ;
- changer leur matière.

Rien ne change avant **Corriger**, et « Annuler » rétablit la scène. Retirer est immédiat ; chercher et changer de matière relancent le moteur, ce qui prend quelques minutes. Une recherche peut ne pas retrouver l'objet.

## Créer une nouvelle scène

Bouton « + Nouveau fond » : une galerie propose quatre points de départ.

- **Ambiances de base** : cheminée, forêt, salon avec sapin, nuit d'hiver, chalet, studio vide.
- **Décors 3D** : les scènes 3D de l'application (refuge, village, terrasse…), à compléter.
- **Fonds existants sur cet ordinateur** : copie des éléments, de la caméra et de l'ambiance. Décochez « Reprendre aussi les éléments ajoutés » pour ne garder que la base.
- **Fonds en ligne** : « Voir les fonds en ligne » interroge la bibliothèque ; le fond choisi est installé puis copié. L'installation demande `gh` connecté.

En ligne de commande, seules les ambiances de base sont proposées :

```sh
npm run new-scene -- veillee-au-studio --base empty --label "Veillée au studio"
```

Le fond apparaît dans la galerie de l'application (« Fonds personnalisés ») et il est ajouté au catalogue de précalcul `content/bake-catalog.json`.

## Atelier Maison

Rubrique Ateliers, carte « Maison » ; sur une maison posée, « Modifier la maison… » dans l'inspecteur.

- **Modèles** : quinze maisons de départ (dont « Partir de zéro ») et vos modèles, enregistrés dans `content/houses/`.
- **Volumes, Matières, Décor** : dimensions, forme du toit, ailes, murs, couvertures, couleurs, guirlandes, neige.
- **Façade** (au centre) : choisissez un outil (fenêtre, baie, porte, garage, guirlande, cheminée, auvent, balcon, lucarne), cliquez, puis glissez pour placer et redimensionner. L'aperçu 3D suit.
- **Photos et IA** : photo en calque (redressée par ses quatre coins), pipette de couleurs, description appliquée sans IA, proposition par l'IA réglée dans l'Assistant, ou relevé par le moteur de reconstruction. Le relevé du moteur donne un seul volume, à retoucher.

L'assistant intégré et une IA reliée par le serveur MCP composent aussi des maisons avec l'outil `design_house` (format : `get_catalog`, section `house`). Dans l'éditeur intégré à l'application, l'IA et le moteur ne sont pas disponibles.

## Modèles existants et création

La fenêtre du catalogue est la même pour tous les éléments. « Modèles existants » : un clic pose, « Personnaliser » règle avant de poser, « Appliquer à la sélection » change l’élément choisi. « Créer de zéro » : on choisit une sorte d’objet puis on la règle ; on peut aussi assembler des pièces, la décrire à l’assistant ou partir d’une photo. La carte « Meubles et objets » de la rubrique Ateliers l’ouvre.

## Personnaliser un élément

« Personnaliser… » ouvre le même atelier pour tous les éléments : modèles prêts, réglages, taille, aperçu tournant (six vues, dessous compris), annuler et rétablir, variante au hasard, « Appliquer » ou « Poser une copie ». Le champ « Modèle » change de forme sans quitter l’atelier. Les canapés et fauteuils y ont en plus les réglages de forme (places, dossier, accoudoirs, pieds, coussins).

## Personnaliser le décor

Cliquez la cheminée, le sapin, le sol ou un autre élément du décor, puis « Personnaliser… ». Sans rien de choisi, la section « Décor » de l’inspecteur liste tout ce qui se règle dans la scène (feu, neige, ciel compris). Grand aperçu, modèles, réglages, annuler et rétablir ; « Appliquer » enregistre dans la scène (`settings.<famille>` et `settings.decorOverrides`), sans créer de modèle. Chaque modèle est montré en image, prise dans la scène à la première ouverture. « Dessiner un sapin… » ouvre l’éditeur de sapins depuis la même section. « Garder comme modèle… » enregistre le réglage sous un nom (`content/components/<famille>/`) ; un modèle à soi se renomme, se met à jour ou se supprime au même endroit.

## Ajouter un modèle 3D

Déposez un fichier `.glb` (recommandé : un seul fichier, textures incluses) ou `.gltf` dans la vue, ou utilisez « Importer des modèles… » (plusieurs fichiers à la fois ; ils sont posés côte à côte et sélectionnés ensemble). Chaque fichier est copié dans `content/models/` sous un nom assaini, puis placé au sol au centre de la vue. Les ombres sont activées. La section « Teinte » recolore chaque partie du modèle (une par matière du fichier) en gardant sa texture ; la scène la range dans `tints`. L'option « Remplacer le matériau », qui part de la couleur affichée, applique une couleur, une rugosité, une émission ou une texture procédurale de l'application. Un `.gltf` qui référence des fichiers externes (`.bin`, images) ne fonctionne qu'en développement : convertissez-le en `.glb` pour le livrer. Taille maximale : 64 Mio.

Les modèles de `content/models/` sont inclus au build de l'application.

**Licences des modèles.** L'assistant IA ne propose que les licences compatibles avec le projet : domaine public (CC0) et licences avec attribution (CC-BY, MIT, Apache, BSD). Les licences non commerciales, sans dérivés, à partage identique, « libres de droits » ou inconnues sont écartées (`src/asset-licenses.js`).

## Laboratoire de test (développement)

- `node tools/lab/run.mjs --category deciduous --light jour --out dossier` : planches de vignettes rendues par le moteur dans Chrome (lumières `jour`, `soir`, `nuit`) ;
- `node tools/lab/run.mjs --audit --unique --out dossier` : mesures de chaque modèle (temps de construction, triangles, appels de dessin, lumières, objets flottants, erreurs) dans `audit.json` ;
- `node tools/lab/bench.mjs --profile balanced --profile high --out dossier` : temps par image et capture de chaque scène.

## Précalculer

« Précalculer » enregistre la scène puis lance `node tools/bake.mjs --variants <id> --gpu` en priorité basse ; la progression s'affiche dans la vue. La **file planifiée** ([`tools/bake-queue.mjs`](../tools/bake-queue.mjs)) précalcule plus tard, dans une plage horaire choisie (par exemple la nuit), avec pause sur batterie ou quand la machine est utilisée ; le précalcul est incrémental : un élément arrêté reprend là où il en était. Le build local précalcule de toute façon les variantes manquantes du catalogue. Pour une publication, lancez ensuite le workflow « Précalcul » sur GitHub : le build de la CI ne précalcule jamais et échoue si une boucle manque (voir la section précalcul du README).

**Mise à jour automatique** : `npm run bake:auto` surveille `src/` et `content/` et recalcule sur le GPU les seules boucles périmées (ajouter `--publish` pour les publier). En développement, une boucle calculée par un ancien moteur n'est plus diffusée (rendu en temps réel en attendant). Dans l'application, une boucle rendue sur la machine est écartée dès que le moteur ou la scène change ; il suffit de relancer « Rendre sur cette machine ».

## Partager une création

Dans l’application, **Exporter** enregistre la scène, ses modèles, ses sapins et sa boucle dans un fichier que l’on transmet soi-même. Voir [bibliotheque.md](bibliotheque.md).

## Publication

Les fichiers de `content/` sont versionnés : commitez-les pour les livrer. Avant une version, si le rendu ou le contenu a changé, lancez le workflow « Précalcul », puis `npm run release -- <version>` (voir le README, « Installateurs et mises à jour »).

## Format des fichiers

```json
{
  "format": 1,
  "id": "veillee-au-studio",
  "base": "empty",
  "label": { "fr": "Veillée au studio", "en": "Studio vigil" },
  "camera": { "position": [5, 2.6, 6], "target": [0, 1, 0], "fov": 38 },
  "settings": { "skyMood": "blueHour", "snowSpeed": 0.6 },
  "elements": [
    { "id": "sapin", "type": "tree", "position": [-1.6, 0, -0.8], "rotation": [0, 0, 0], "scale": [1, 1, 1],
      "params": { "model": "nordmann", "height": 2.8, "snow": true } },
    { "id": "lanterne", "type": "model", "model": "content/models/lanterne.glb", "position": [0, 0, 0] }
  ],
  "remove": ["tree-gifts"],
  "overrides": [{ "target": "rug", "position": [1, 0, 1] }]
}
```

Types d'éléments : `tree`, `gift`, `candle`, `light`, `primitive`, `model`, et pour l'extérieur `tracks`, `snowdrift`, `snowman`, `lantern`, `logpile`, `sled`. Les paramètres, leurs bornes et leurs valeurs par défaut sont définis dans [`src/scene-data.js`](../src/scene-data.js) ; un fichier invalide est refusé à l'enregistrement avec la liste complète des erreurs, et ignoré par l'application avec un message dans la console. Les rotations sont en degrés ; l'origine des éléments est à leur pied.

## Sécurité

Le serveur de l'éditeur écoute sur 127.0.0.1. Ses écritures exigent un en-tête propre à l'éditeur et une origine locale, et restent confinées au dossier `content/` : identifiants limités à `[a-z0-9-]`, noms de modèles assainis, extensions `.glb` et `.gltf` uniquement, contenu glTF vérifié. La variable `WINTERLIGHT_CONTENT_DIR` redirige ce dossier (utilisée par les tests).

## Éditeur complet dans l'application

L'application de bureau ouvre le même éditeur dans sa propre fenêtre (Bibliothèque ou page Créer → « Ouvrir l'éditeur complet »). Il travaille sur **l'atelier**, un dossier des données de l'application (`studio/content/…`), sans serveur de développement ni dépôt : [`src/studio/editor-api.js`](../src/studio/editor-api.js) remplace les appels HTTP, avec les mêmes validations ([`src/studio/content-store.js`](../src/studio/content-store.js)) et des accès fichiers limités côté natif ([`src-tauri/src/studio.rs`](../src-tauri/src/studio.rs)).

| Dans l'application | Au lieu de |
|---|---|
| **Rendre** : boucle vidéo calculée sur la machine (WebCodecs), enregistrée dans `studio/baked/<id>/` | Précalculer (`tools/bake.mjs`) |
| **Exporter** : fichier `.winterlight.tar.gz` à partager | export JSON |
| Assistant IA, Blender et bibliothèques `.wlpack` indisponibles | — |

Les fonds livrés ou importés s'ouvrent aussi : les enregistrer en crée une version personnelle. Les créations de la page Créer vivent dans le même atelier.

## Page « Décor » de l'application

Sans ouvrir l'éditeur : tracer une guirlande dans l'aperçu ou faire le tour du plafond, ajouter n'importe quel type d'élément, régler chaque élément de la scène (affichage, place, taille, orientation, tous ses paramètres), retoucher un objet du décor choisi d'un clic (couleur, couleur unie sans texture, rugosité, aspect métal, place, taille, orientation, masquage). La guirlande de cheminée figure dans la liste des éléments : un clic la remplace par une guirlande entièrement réglable. Le sapin décoré peut recevoir une guirlande en spirale du même moteur, et ses ampoules d'origine s'éteignent à part (réglage `treeLights`). Les changements sont rangés dans le réglage `sceneCustom`, scène par scène ; les fichiers de scène ne sont pas modifiés. Un décor personnalisé ne correspond plus à la boucle vidéo livrée : la scène s'affiche alors en temps réel.

## Page « Créer » de l'application

L'application de bureau contient une version simplifiée de l'éditeur (page **Créer**, [`src/creator-panel.js`](../src/creator-panel.js), styles dans [`src/creator-panel.css`](../src/creator-panel.css), logique pure dans [`src/creator-logic.js`](../src/creator-logic.js)) pour les personnes qui ne veulent pas du code. On choisit un décor, on ajoute des éléments (cadeau, bougie, lumière, sapin, bonhomme de neige, lanterne, bûches, luge, congère, traces), on les place avec des curseurs et on les règle ; l'aperçu se met à jour en direct. « Enregistrer » appelle la commande native `creation_save` ([`src-tauri/src/library.rs`](../src-tauri/src/library.rs)) : la création est écrite dans le dossier des créations installées, comme une création importée, rechargée au démarrage et supprimable. L'éditeur complet (`npm run editor`) reste l'outil des modèles 3D importés, des matériaux et du précalcul.

La page a trois onglets (flèches gauche/droite, Début et Fin pour passer de l'un à l'autre).

- **Éléments** : palette d'ajout et « Mes modèles » (voir plus bas) ; liste des éléments de la scène (clic ou flèches haut/bas pour choisir, Suppr pour retirer, boutons Dupliquer et Retirer) ; réglages de l'élément choisi : nom, cinq curseurs de position (gauche/droite, avant/arrière, hauteur, orientation, taille), puis **un champ par paramètre du type**, généré à partir de `ELEMENT_TYPES[type].params`, `labels`, `valueLabels` et `help` de [`src/scene-data.js`](../src/scene-data.js) : curseur borné pour un nombre, case pour un booléen, liste pour un choix (dont les silhouettes de sapin), sélecteur pour une couleur, avec le libellé français et une courte aide. « Réinitialiser » remet les paramètres par défaut du type. « Disperser des copies » ajoute *n* copies de l'élément dans un rectangle centré sur lui (graine fixe : même graine, même résultat ; orientation, taille et variante légèrement variées ; au plus 100 copies à la fois).
- **Modèles** : atelier d'une variante réutilisable (un sapin avec son modèle, sa palette et ses guirlandes, un style de cadeau…). L'aperçu montre l'élément au centre du décor. « Enregistrer le modèle » l'écrit dans le `localStorage` sous la clé `winterlight.creator.presets.v1` (*local à cet ordinateur*, 60 modèles au plus, valeurs rebornées à la lecture) ; un modèle se charge dans l'atelier, se renomme, se supprime et s'insère dans n'importe quelle scène (boutons « + nom » de l'onglet Éléments, ou « Insérer »). « Enregistrer comme modèle » existe aussi sur un élément déjà réglé.
- **Scène** : angle de caméra parmi six choix (angle de la scène de base, de face, trois quarts gauche ou droit, plongée, gros plan, écrits dans `camera`) avec champ de vision, et réglages d'ambiance écrits dans `settings` (ciel, chute de neige, vitesse de la neige, vent, brume, étalonnage, luminosité) ; « Réinitialiser les réglages » les efface.

Annuler et rétablir : boutons, Ctrl+Z, Ctrl+Y (ou Ctrl+Maj+Z) ; l'historique est borné à 60 pas et un geste de curseur ou une saisie de texte ne compte que pour un pas (dans un champ de texte, Ctrl+Z garde son sens habituel). Les erreurs de `validateSceneData` (`SceneDataError.errors`) sont traduites en phrases simples (« L'élément « Ma bougie » a une valeur incorrecte pour « height » ») dans un bandeau d'alerte, à l'aperçu comme à l'enregistrement. Le focus clavier est conservé quand la page se reconstruit (il suit l'élément ajouté ou le voisin de l'élément retiré), les messages d'état sont annoncés (`role="status"`), les champs sont liés à leur aide (`aria-describedby`) et les onglets suivent le motif ARIA.

Tests : la logique pure (historique, modèles, description des champs, erreurs, dispersion, réglages) est couverte par `test/creator-logic.test.js` ; le parcours complet par `e2e/creator.spec.js`.

Limites actuelles : pas de glisser-déposer dans l'aperçu, pas de modèles 3D importés, pas de matériaux ni de hiérarchie, pas de précalcul depuis l'application (le fond se rend en temps réel).

## L’eau : lac, étang, rivière

Sélectionner une eau affiche **Allure de l’eau** (Miroir, Brise, Grand vent, Clair de lune, Eau claire, Lueurs sous l’eau), puis trois groupes de réglages : **mouvement** (rides, taille, vitesse, vent, houle, ronds), **lumière** (scintillement, traînée de lune, lumière sur le fond, limpidité, lueur sous l’eau) et **reflets** (netteté, étirement, déformation, flou, éclat des lumières, teinte). Ils s’appliquent aussitôt, sans reconstruire l’élément. L’étang propose aussi **Glace** ou **Eau**.

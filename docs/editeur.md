# Éditeur visuel des scènes

L'éditeur permet de composer les fonds d'écran sans toucher au code : déplacer et régler les sapins, cadeaux, bougies et lumières ; masquer ou repositionner les objets des scènes existantes ; importer des modèles 3D ; créer de nouveaux fonds ; définir la caméra du précalcul. Il fonctionne uniquement en développement, depuis un clone du dépôt, et n'est jamais inclus dans l'application livrée.

## Lancer l'éditeur

```sh
npm install
npm run editor            # ouvre http://127.0.0.1:5174/editor.html
npm run editor -- --port 5180 --no-open
```

La vue 3D utilise le moteur de l'application : ce que vous voyez est ce que l'application affichera (« Aperçu final » donne la qualité du précalcul).

## Se repérer

L'éditeur a deux onglets : **Scène** (bibliothèque et hiérarchie à gauche, vue 3D au centre, inspecteur à droite) et **Modèles** (ateliers Sapins et Décors). Au premier lancement, une **visite guidée** de six étapes présente la bibliothèque, la vue, l'inspecteur, l'onglet Modèles, « Précalculer » et « Enregistrer » ; elle est mémorisée dans le navigateur (`localStorage`, clé `winterlight.editor.tour`) et se relance depuis l'aide. Le bouton **?** de la barre (ou F1) ouvre l'aide intégrée ([`src/editor/help.js`](../src/editor/help.js), à tenir à jour avec ce document) ; la touche **?** affiche tous les raccourcis.

Les colonnes s'adaptent à la fenêtre (de 1024 à 2560 px de large) et se redimensionnent en glissant leur bord : double-clic pour revenir à la largeur par défaut, flèches au clavier. Les largeurs sont mémorisées (`winterlight.editor.layout`). Sous 1480 px, la barre d'outils passe aux libellés courts ; plus étroite, elle passe sur deux lignes.

| Action | Commande |
|---|---|
| Sélectionner un objet | clic dans la vue ou dans la hiérarchie |
| Sélection multiple, pièce exacte | Maj+clic, Alt+clic |
| Tout sélectionner (éléments ajoutés) | Ctrl+A |
| Tourner / déplacer / zoomer la vue | glisser / clic droit / molette |
| Déplacer, tourner, mettre à l'échelle | G, R, S (W et E restent valables) ou les boutons de la barre |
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

## Modifier une scène existante

Choisissez la scène dans la liste en haut à gauche : les cinq ambiances et les seize décors 3D sont modifiables. Les modifications sont enregistrées dans `content/scenes/<id>.json` (par exemple `content/scenes/tree.json` ou `content/scenes/photo-3.json`) ; la scène procédurale d'origine reste intacte et le fichier ne contient que les différences :

- les éléments ajoutés : sapin décoré, cadeau, bougie, lumière, forme simple, modèle 3D et, pour l'extérieur, traces dans la neige, congère, bonhomme de neige, lanterne, tas de bûches, luge. « Disperser… » en place d'un coup de nombreux, tous différents (graine par élément), dans une zone rectangulaire ou circulaire avec un espacement minimal ;
- les objets d'origine masqués (`remove`) : œil dans la hiérarchie, H ou Suppr ;
- les objets d'origine déplacés (`overrides`) : sélectionnez-les puis utilisez la poignée ; « Rétablir la position d'origine » annule le déplacement.

Les objets nommés `famille:variante` (conifères de la fenêtre, variantes de décor…) sont regroupés et repliés dans la hiérarchie ; ▸ déplie les sous-objets.

## Ateliers de modèles (onglet « Modèles »)

Deux ateliers créent des modèles réutilisables ; un modèle enregistré est aussitôt proposé dans les scènes.

- **Sapins** (`content/trees/<id>.json`) : essence, pied, étages, retombée, volume, aiguilles, teinte, graine. La **silhouette** (rayon de la couronne, du pied à la pointe) se dessine point par point : glisser un point, double-clic pour en ajouter, clic droit pour en retirer ; ↑↓ choisissent un point et ←→ l'ajustent (Maj : ×5) ; le panneau du point donne son rayon exact. Formes prédéfinies (Cône, Colonne, Étages, Ogive), « Adoucir », « Symétrie » (deux moitiés, ou demi-silhouette agrandie) et « Grille ». L'aperçu montre le sapin « Nu » ou « Décoré ».
- **Décors** (`content/components/<famille>/<id>.json`) : cheminée, feu, neige, nuages, aurore, bougies, guirlande, bûches, réserve de bois, cadeaux, tapis, assise, suspension, rochers, montagnes. Choisissez la famille et un modèle de base intégré, puis ajustez ses paramètres ; « Tout à neutre » revient au modèle de base. L'aperçu affiche le décor dans une scène qui l'utilise (« Vue de la scène » revient à son cadrage).

Dans les deux ateliers : « Avant / après » affiche la version de référence (enregistrée, ou modèle de départ) pour comparer ; « Varier » tire une variante plausible ; « Recadrer » (ou double-clic dans l'aperçu) recentre ; annuler et rétablir (Ctrl+Z, Ctrl+Maj+Z) sont propres à l'atelier ; « Tout annuler » abandonne les modifications. La liste propose Nouveau, Dupliquer, Renommer et, pour un modèle intégré remplacé, « Rétablir l'original » ; un point • signale un modèle non enregistré.

## Créer un nouveau fond

Bouton « + Nouveau fond », ou en ligne de commande :

```sh
npm run new-scene -- veillee-au-studio --base empty --label "Veillée au studio"
```

Points de départ : `fireplace` (intérieur avec cheminée), `forest` (forêt enneigée), `tree` (salon avec sapin), `night` (nuit d'hiver en extérieur), `cabin` (chalet), `empty` (studio vide : sol enneigé, ciel nocturne, lumière principale). Le fond apparaît dans la galerie de l'application (« Fonds personnalisés ») et il est ajouté au catalogue de précalcul `content/bake-catalog.json`.

## Ajouter un modèle 3D

Déposez un fichier `.glb` (recommandé : un seul fichier, textures incluses) ou `.gltf` dans la vue, ou utilisez « Importer un modèle… ». Le fichier est copié dans `content/models/` sous un nom assaini, puis placé au sol au centre de la vue. Les ombres sont activées ; l'option « Remplacer le matériau » applique une couleur, une rugosité, une émission ou une texture procédurale de l'application. Un `.gltf` qui référence des fichiers externes (`.bin`, images) ne fonctionne qu'en développement : convertissez-le en `.glb` pour le livrer. Taille maximale : 64 Mio.

Les modèles de `content/models/` sont inclus au build de l'application.

## Précalculer

« Précalculer » enregistre la scène puis lance `node tools/bake.mjs --variants <id> --gpu` en priorité basse ; la progression s'affiche dans la vue. La **file planifiée** ([`tools/bake-queue.mjs`](../tools/bake-queue.mjs)) précalcule plus tard, dans une plage horaire choisie (par exemple la nuit), avec pause sur batterie ou quand la machine est utilisée ; le précalcul est incrémental : un élément arrêté reprend là où il en était. Le build local précalcule de toute façon les variantes manquantes du catalogue. Pour une publication, lancez ensuite le workflow « Précalcul » sur GitHub : le build de la CI ne précalcule jamais et échoue si une boucle manque (voir la section précalcul du README).

## Partager une création

La bibliothèque GitHub (à ne pas confondre avec la colonne « Bibliothèque » de l'éditeur) publie une scène terminée, avec ses modèles, ses sapins et sa boucle précalculée, comme *release* d'un dépôt dédié : `node tools/library.mjs publish <scène>`, puis `list` et `install <étiquette>` chez les autres. Voir [bibliotheque.md](bibliotheque.md).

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

## Page « Créer » de l'application

L'application de bureau contient une version simplifiée de l'éditeur (page **Créer**, [`src/creator-panel.js`](../src/creator-panel.js), styles dans [`src/creator-panel.css`](../src/creator-panel.css), logique pure dans [`src/creator-logic.js`](../src/creator-logic.js)) pour les personnes qui ne veulent pas du code. On choisit un décor, on ajoute des éléments (cadeau, bougie, lumière, sapin, bonhomme de neige, lanterne, bûches, luge, congère, traces), on les place avec des curseurs et on les règle ; l'aperçu se met à jour en direct. « Enregistrer » appelle la commande native `creation_save` ([`src-tauri/src/library.rs`](../src-tauri/src/library.rs)) : la création est écrite dans le dossier des créations installées, comme une création de la bibliothèque, rechargée au démarrage et supprimable. L'éditeur complet (`npm run editor`) reste l'outil des modèles 3D importés, des matériaux et du précalcul.

La page a trois onglets (flèches gauche/droite, Début et Fin pour passer de l'un à l'autre).

- **Éléments** : palette d'ajout et « Mes modèles » (voir plus bas) ; liste des éléments de la scène (clic ou flèches haut/bas pour choisir, Suppr pour retirer, boutons Dupliquer et Retirer) ; réglages de l'élément choisi : nom, cinq curseurs de position (gauche/droite, avant/arrière, hauteur, orientation, taille), puis **un champ par paramètre du type**, généré à partir de `ELEMENT_TYPES[type].params`, `labels`, `valueLabels` et `help` de [`src/scene-data.js`](../src/scene-data.js) : curseur borné pour un nombre, case pour un booléen, liste pour un choix (dont les silhouettes de sapin), sélecteur pour une couleur, avec le libellé français et une courte aide. « Réinitialiser » remet les paramètres par défaut du type. « Disperser des copies » ajoute *n* copies de l'élément dans un rectangle centré sur lui (graine fixe : même graine, même résultat ; orientation, taille et variante légèrement variées ; au plus 100 copies à la fois).
- **Modèles** : atelier d'une variante réutilisable (un sapin avec son modèle, sa palette et ses guirlandes, un style de cadeau…). L'aperçu montre l'élément au centre du décor. « Enregistrer le modèle » l'écrit dans le `localStorage` sous la clé `winterlight.creator.presets.v1` (*local à cet ordinateur*, 60 modèles au plus, valeurs rebornées à la lecture) ; un modèle se charge dans l'atelier, se renomme, se supprime et s'insère dans n'importe quelle scène (boutons « + nom » de l'onglet Éléments, ou « Insérer »). « Enregistrer comme modèle » existe aussi sur un élément déjà réglé.
- **Scène** : angle de caméra parmi six choix (angle de la scène de base, de face, trois quarts gauche ou droit, plongée, gros plan, écrits dans `camera`) avec champ de vision, et réglages d'ambiance écrits dans `settings` (ciel, chute de neige, vitesse de la neige, vent, brume, étalonnage, luminosité) ; « Réinitialiser les réglages » les efface.

Annuler et rétablir : boutons, Ctrl+Z, Ctrl+Y (ou Ctrl+Maj+Z) ; l'historique est borné à 60 pas et un geste de curseur ou une saisie de texte ne compte que pour un pas (dans un champ de texte, Ctrl+Z garde son sens habituel). Les erreurs de `validateSceneData` (`SceneDataError.errors`) sont traduites en phrases simples (« L'élément « Ma bougie » a une valeur incorrecte pour « height » ») dans un bandeau d'alerte, à l'aperçu comme à l'enregistrement. Le focus clavier est conservé quand la page se reconstruit (il suit l'élément ajouté ou le voisin de l'élément retiré), les messages d'état sont annoncés (`role="status"`), les champs sont liés à leur aide (`aria-describedby`) et les onglets suivent le motif ARIA.

Tests : la logique pure (historique, modèles, description des champs, erreurs, dispersion, réglages) est couverte par `test/creator-logic.test.js` ; le parcours complet par `e2e/creator.spec.js`.

Limites actuelles : pas de glisser-déposer dans l'aperçu, pas de modèles 3D importés, pas de matériaux ni de hiérarchie, pas de précalcul depuis l'application (le fond se rend en temps réel).

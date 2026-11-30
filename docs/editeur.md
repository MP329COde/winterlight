# Éditeur visuel des scènes

L'éditeur permet de composer les fonds d'écran sans toucher au code : déplacer et régler les sapins, cadeaux, bougies et lumières ; masquer ou repositionner les objets des scènes existantes ; importer des modèles 3D ; créer de nouveaux fonds ; définir la caméra du précalcul. Il fonctionne uniquement en développement, depuis un clone du dépôt, et n'est jamais inclus dans l'application livrée.

## Lancer l'éditeur

```sh
npm install
npm run editor            # ouvre http://127.0.0.1:5174/editor.html
npm run editor -- --port 5180 --no-open
```

La vue 3D utilise le moteur de l'application : ce que vous voyez est ce que l'application affichera.

| Action | Commande |
|---|---|
| Sélectionner un objet | clic dans la vue ou dans la hiérarchie |
| Tourner / déplacer / zoomer la vue | glisser / clic droit / molette |
| Déplacer, tourner, mettre à l'échelle | W, E, R (ou les boutons de la barre) |
| Aimantation (5 cm, 15°) | bouton « Aimanter » |
| Cadrer la sélection | F |
| Dupliquer, supprimer | Ctrl+D, Suppr |
| Annuler, rétablir | Ctrl+Z, Ctrl+Maj+Z |
| Enregistrer | Ctrl+S |
| Voir depuis la caméra du précalcul | P |

L'inspecteur, à droite, affiche les champs de l'élément sélectionné : position, rotation en degrés et échelle, puis ses paramètres (silhouette et hauteur du sapin, décorations, guirlande, forme et papier d'un cadeau, cire et flamme d'une bougie, couleur, intensité et portée d'une lumière, matériau d'une forme ou d'un modèle). Sans sélection, il affiche les propriétés de la scène : nom, caméra du précalcul et ambiance (ciel, étalonnage, neige, brume, guirlandes, feu…). Une ambiance modifiée est marquée ↺ ; ce bouton rétablit la valeur par défaut.

## Modifier une scène existante

Choisissez la scène dans la liste en haut à gauche : les cinq ambiances et les seize décors 3D sont modifiables. Les modifications sont enregistrées dans `content/scenes/<id>.json` (par exemple `content/scenes/tree.json` ou `content/scenes/photo-3.json`) ; la scène procédurale d'origine reste intacte et le fichier ne contient que les différences :

- les éléments ajoutés ;
- les objets d'origine masqués (`remove`) : œil dans la hiérarchie ;
- les objets d'origine déplacés (`overrides`) : sélectionnez-les puis utilisez la poignée ; « Rétablir la position d'origine » annule le déplacement.

Les objets nommés `famille:variante` (conifères de la fenêtre, variantes de décor…) sont regroupés et repliés dans la hiérarchie.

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

« Précalculer » enregistre la scène puis lance `node tools/bake.mjs --variants <id> --gpu` en priorité basse ; la progression s'affiche en bas à droite. Le build local précalcule de toute façon les variantes manquantes du catalogue. Pour une publication, lancez ensuite le workflow « Précalcul » sur GitHub : le build de la CI ne précalcule jamais et échoue si une boucle manque (voir la section précalcul du README).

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

Types d'éléments : `tree`, `gift`, `candle`, `light`, `primitive`, `model`. Les paramètres, leurs bornes et leurs valeurs par défaut sont définis dans [`src/scene-data.js`](../src/scene-data.js) ; un fichier invalide est refusé à l'enregistrement avec la liste complète des erreurs, et ignoré par l'application avec un message dans la console. Les rotations sont en degrés ; l'origine des éléments est à leur pied.

## Sécurité

Le serveur de l'éditeur écoute sur 127.0.0.1. Ses écritures exigent un en-tête propre à l'éditeur et une origine locale, et restent confinées au dossier `content/` : identifiants limités à `[a-z0-9-]`, noms de modèles assainis, extensions `.glb` et `.gltf` uniquement, contenu glTF vérifié. La variable `WINTERLIGHT_CONTENT_DIR` redirige ce dossier (utilisée par les tests).

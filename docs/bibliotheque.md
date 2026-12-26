# Bibliothèque de créations (GitHub)

La bibliothèque permet de partager une scène créée dans l’éditeur avec d’autres personnes.
Chaque création est publiée comme une *release* GitHub d’un dépôt dédié : une archive
`<scène>.winterlight.tar.gz` qui contient

- la scène (`content/scenes/<id>.json`) ;
- les modèles 3D qu’elle utilise (`content/models/*.glb`) ;
- les modèles de sapins personnalisés qu’elle utilise (`content/trees/<id>.json`) ;
- sa boucle précalculée (`baked/<variante>/` : manifeste, vidéo, affiche) ;
- un inventaire `winterlight-item.json` (nom, auteur, date, empreinte de rendu, liste des
  fichiers avec leur empreinte sha256, vérifiée à l’installation).

Tout passe par l’outil officiel GitHub CLI (`gh`) : aucun mot de passe n’est stocké par Winterlight.

## 1. Se connecter

1. Installez GitHub CLI : <https://cli.github.com> (macOS : `brew install gh`, Windows : `winget install GitHub.cli`).
2. Connectez-vous une fois pour toutes :

   ```sh
   gh auth login
   ```

   Choisissez « GitHub.com », puis « Login with a web browser » et suivez les indications.
3. Vérifiez :

   ```sh
   node tools/library.mjs auth
   ```

   Réponse attendue : « Connecté à GitHub en tant que <votre-nom>. »

## 2. Créer le dépôt bibliothèque

Par défaut, la bibliothèque est le dépôt `<votre-nom>/winterlight-library`. Il n’est jamais
créé automatiquement ; créez-le une fois :

```sh
gh repo create <votre-nom>/winterlight-library --public --description "Bibliothèque de créations Winterlight"
```

(`--private` fonctionne aussi : seules les personnes invitées sur le dépôt pourront alors installer.)

Pour utiliser un autre dépôt (bibliothèque familiale, d’un club…), au choix, par ordre de priorité :

- option `--repo propriétaire/dépôt` de la commande ;
- variable d’environnement `WINTERLIGHT_LIBRARY_REPO=propriétaire/dépôt` ;
- fichier `.winterlight/library.json` à la racine du projet : `{ "repo": "propriétaire/dépôt" }`.

Si le dépôt n’existe pas, Winterlight s’arrête et affiche la commande `gh repo create` à lancer.

## 3. Publier une création

La boucle doit d’abord être précalculée **sur votre ordinateur**, avec le code de rendu actuel :

```sh
npm run bake -- --variants <scène>      # ou le bouton « Précalculer » de l’éditeur
node tools/library.mjs publish <scène> --notes "Quelques mots sur la création"
```

Si la boucle est absente, ou périmée (son empreinte de rendu ne correspond plus à celle donnée
par `npm run bake -- --hash`), la publication est refusée avec le message
« Précalculez d’abord sur votre ordinateur ».

La release reçoit l’étiquette `<scène>-<AAAAMMJJ-HHMM>` ; l’auteur est votre nom GitHub
(modifiable avec `--author`).

## 4. Voir et installer des créations

```sh
node tools/library.mjs list
node tools/library.mjs install <étiquette>
```

L’installation télécharge l’archive, vérifie chaque fichier (sha256), puis copie la scène, les
modèles et les sapins dans `content/`, la boucle dans `baked/`, ajoute la variante au catalogue
`content/bake-catalog.json` et reconstruit `baked/index.json`.

Une scène locale du même identifiant (ou une boucle déjà présente, ou un modèle du même nom mais
différent) n’est **jamais écrasée** sans `--overwrite` :

```sh
node tools/library.mjs install <étiquette> --overwrite
```

## 5. Proposer à la bibliothèque partagée

Pour que tout le monde voie une création, proposez-la à la bibliothèque partagée : elle y est
publiée seulement après contrôle et examen. Règles, licences et commandes :
[regles-bibliotheque.md](regles-bibliotheque.md).

## Depuis l’éditeur

Avec `npm run editor`, les mêmes opérations sont disponibles :

| Requête | Effet |
| --- | --- |
| `GET /__editor/library` | créations publiées |
| `GET /__editor/library/auth` | état de la connexion GitHub |
| `POST /__editor/library/publish/<scène>` | publie (corps JSON facultatif : `notes`, `author`, `repo`) |
| `POST /__editor/library/install/<étiquette>` | installe (corps JSON facultatif : `overwrite`, `repo`) |
| `GET /__editor/library/rules` | règles, licences et dépôt partagé |
| `POST /__editor/library/propose/<scène>` | propose à la bibliothèque partagée (`accept`, `license`, `notes`) |

Les requêtes POST exigent l’en-tête `X-Winterlight-Editor: 1` et une origine locale, comme le
reste de l’API de l’éditeur.

## Depuis l'application

La page **Bibliothèque** liste « Mes créations » (modifier, rendre, exporter, proposer, supprimer) puis le catalogue partagé : recherche, filtres par type (scène, modèle de sapin, décor) et origine (officielle, communauté, installées), installation, **remix** (copie dans l'atelier, auteur d'origine conservé) et **signalement**. « Importer un fichier » installe une archive reçue directement, avec la même vérification des chemins et des empreintes (mais sans examen humain : n'importez que des fichiers de confiance).

## Validation d'une proposition

Workflow à installer dans le dépôt de la bibliothèque : [`tools/library-ci/valider.yml`](../tools/library-ci/valider.yml) (examen : [`tools/library-review.mjs`](../tools/library-review.mjs)). Il exige que ce code soit publié sur la branche `main` du dépôt de Winterlight.

1. La personne envoie le ticket « [Proposition] … » avec son archive : contrôles automatiques, résultat et empreinte en commentaire.
2. La personne qui gère la bibliothèque commente `/approuver <empreinte>` : la boucle est rendue sur une machine sans droit d'écriture, puis un **brouillon** de publication est créé.
3. Elle regarde la vidéo et publie le brouillon. Rien n'apparaît dans l'application avant ce clic.

Un ticket « [Signalement] … » reçoit l'étiquette `signalement` ; pour retirer une création : `node tools/library.mjs remove <étiquette>`. L'application indique « Retirée » chez les personnes qui l'avaient installée, sans la supprimer.


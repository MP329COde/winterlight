# Assistant IA, serveur MCP et Blender

L'éditeur (`npm run editor`) embarque un assistant qui construit des fonds, par exemple à partir d'une photo, et les mêmes outils sont offerts aux clients MCP. Réservé au développement : rien de tout cela n'est inclus dans l'application livrée.

## Panneau « Assistant »

Bouton **Assistant** de la barre (Ctrl+J), bouton « Demander à l’assistant » de l’inspecteur, ou palette de commandes. Décrivez le fond voulu, ou joignez une photo (bouton, coller, glisser-déposer). Le panneau propose aussi quelques demandes toutes prêtes.

Vous voyez le travail en direct : les éléments apparaissent et glissent à leur place, chaque outil est listé dans la discussion avec ses paramètres, les derniers changements s’affichent dans la vue et l’image que l’IA regarde pour se corriger est montrée. La photo reste superposée à la vue (curseur d’opacité). **Arrêter** interrompt à tout moment.

À la fin d’une demande, **Annuler ces changements** revient à l’état d’avant (Ctrl+Z les retrouve). Les modifications de scène ne sont écrites qu’à l’enregistrement (sauf si l’option « Enregistrer à la fin de chaque demande » est active) ; les nouveaux fonds et les modèles créés ou importés sont écrits tout de suite dans `content/`.

Le panneau se place par-dessus la colonne de droite, dans sa propre colonne ou en fenêtre flottante (Préférences > Menus) ; son bord gauche règle sa largeur.

### Ce que l’IA sait

La pastille **Scène jointe** ajoute à chaque demande la scène ouverte, la caméra, les éléments et la sélection : « agrandis ceci » désigne l’objet sélectionné. Les **consignes permanentes** (onglet Contexte) s’ajoutent à chaque conversation.

### Onglet « Contexte »

- Occupation détaillée (consignes, outils, discussion, résultats, images) et seuil de compression.
- Taille de la fenêtre (préréglages de 4 k à 128 k ou valeur exacte).
- Compression automatique : seuil, nombre de messages récents gardés entiers, rendus gardés, longueur des anciens résultats, longueur maximale d’une réponse ; bouton **Compresser maintenant**.

### Onglet « Réglages »

Style des réponses, confirmation avant modification (jamais, avant de supprimer, toujours), vérification du rendu, enregistrement automatique, température, nombre d’étapes, connexion, modèles, Blender et clients MCP.

## Travail autonome

- **Chercher avant de créer.** `find_asset` fouille le projet, la bibliothèque partagée, Poly Haven, Open Source 3D Assets (CC0) et vos catalogues ; `use_asset` télécharge, adapte (couleur, teinte, dimensions) et place. `build_model` montre d'abord les modèles existants ; le même appel répété construit.
- **Photoréalisme par défaut** (réglage « Style 3D ») : matières texturées (`finish` : bois, tissu, bouclette, cuir, pierre, métal, céramique, plâtre), arêtes adoucies, modèles photoréalistes classés avant les stylisés.
- **Placement** : `place_element` (sur, à côté, tourné vers), `arrange_copies` (ligne, grille, cercle, pile), `check_scene` (flotte, chevauche, hors champ), `screenshot` avec plan de dessus et identifiants.
- **Vérification** : après des modifications, le rendu (comparé à la photo jointe) est montré d'office avant la conclusion.
- **Scène ouverte** : l'assistant y travaille ; il n'en crée une nouvelle que sur demande.
- **Animations** : `motion` (rotation, flottement, balancement, pulsation, pendule, rebond, va-et-vient, orbite), `motionSpeed`, `motionAmount`.
- **Langues** : la demande et la réponse sont dans la langue de l'utilisateur.

## Agir avec précision

- **Ordres simples** (« inverse l’escalier », « recule la caméra », « supprime les sapins ») : exécutés directement par le code, sans modèle, quand la cible est sans ambiguïté.
- **Retouche ciblée** : si la demande vise des objets précis, les autres sont verrouillés.
- `edit_element` : déplacer (ce qui est posé dessus suit), tourner, inverser, redimensionner, recolorer, changer la matière, animer, remplacer, aligner, masquer, dupliquer, supprimer.
- **Caméra** : `adjust_camera` (mouvement net), `frame_view` (cadrage calculé), `match_camera` (calage sur les coins du mur d’une photo, avec superposition). Un changement imperceptible est refusé.
- **Guirlandes** (`garland`) : un fil continu — tour du plafond, dessus, encadrement, spirale, rampe ou points choisis ; couleur libre ; clignotement (tout, une sur deux, chenillard, vague) et vitesse.
- **Création** : `create_object` (meubles et accessoires courants), `sculpt` (tout objet, pièces posées les unes par rapport aux autres, gros plan renvoyé).
- **Ménage** : `optimize_scene` masque ce qui est hors champ, hors de la pièce, en double ou devant l’objectif ; `cut_zone` vide une zone de l’image (réversible).
- **Contrôle** : `compare_elements` (chaque objet face à son détail sur la photo) et `zoom`.
- **Photo** : `place_from_photo` crée un élément par objet à partir de son cadre, puis recale sur le rendu.

## Relevé guidé d’une photo

L’outil `survey` pose au modèle de petites questions (corps, vitres, toits, terrasses, arbres…), puis
le code construit la scène. Le même chemin sert à l’onglet « Tracé photo », où l’on corrige les
éléments à la souris. Détails : `docs/reconstruction.md`.

## Modèles en ligne

Bouton **Modèles en ligne** de la barre : recherche, vignettes, licence, « Ajouter à la scène ». Catalogues personnels : adresse https d'un fichier `{"name", "assets": [{"name", "url", "tags", "license", "thumbnail"}]}`, modèles `.glb` sur le même hôte. L'origine et la licence des fichiers récupérés sont notées dans `content/asset-index.json`.

## Fournisseurs et modèles (<img src="icons/gear.svg" alt="engrenage" width="16" height="16">)

| Fournisseur | Préparation |
|---|---|
| Ollama | `ollama pull <modèle>` ou le champ « Télécharger » du panneau |
| LM Studio | bouton « Démarrer le serveur LM Studio » (`lms server start`) |
| API Anthropic, OpenAI | clé dans les réglages, ou `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` |
| Autre API compatible OpenAI | adresse (`…/v1`) et clé |

- Le modèle doit savoir **appeler des outils** et **lire les images** : seuls les modèles avec vision sont proposés.
- Liste, chargement, déchargement et téléchargement des modèles locaux depuis le panneau ; suppression avec Ollama.
- **Contexte** : à l’approche du seuil, les anciennes images sont retirées, les vieux résultats tronqués, puis le début de la conversation est résumé.
- Les réglages et clés sont dans `~/.winterlight/ai.json` (lisible par vous seul). Une clé n'est envoyée qu'à l'adresse pour laquelle elle a été saisie.

Les petits modèles (moins de ~7 milliards de paramètres) savent ajouter et régler des éléments, mais reproduisent mal une photo.

## Serveur MCP

```sh
claude mcp add winterlight -- node "$PWD/tools/mcp-server.mjs"
```

Autres clients (Claude Desktop, Cursor, LM Studio), fichier de configuration :

```json
{ "mcpServers": { "winterlight": { "command": "node", "args": ["/chemin/vers/le/projet/tools/mcp-server.mjs"] } } }
```

Éditeur ouvert sur le port 5174 (sinon `WINTERLIGHT_EDITOR_URL`) : les appels s'y exécutent en direct et apparaissent dans le panneau. Éditeur fermé : écriture directe dans `content/` ; la capture du rendu et la liste des objets de base ne sont alors pas disponibles.

Outils : `get_catalog`, `get_scene`, `create_scene`, `open_scene`, `add_elements`, `update_elements`, `remove_elements`, `set_camera`, `set_scene_settings`, `list_base_objects`, `set_base_objects`, `screenshot`, `save_scene`, `load_reference_photo`, `build_model`, `blender_python`, `import_model`, `save_tree_model`, `save_component`.

## Blender

- **Sans rien installer** : si Blender est présent, `build_model` le lance sans interface, construit le modèle à partir de pièces (boîtes, sphères, profils tournés, tubes, répétitions) et importe le `.glb`.
- **Blender ouvert** : installez `tools/blender/winterlight_bridge.py` (Préférences > Extensions > Installer depuis le disque) et activez-le. Les modèles se construisent alors dans votre fichier ; le panneau « Winterlight » (touche N) renvoie la sélection vers l'éditeur.
- « Voir Blender travailler » (activé) : Blender s'ouvre et l'objet se monte pièce par pièce.
- `blender_python` est désactivé par défaut. Autorisé, chaque script est confirmé et s'exécute **avec tous vos droits**. « Scripts sans confirmation » les filtre à la place (ni fichiers, ni réseau, ni système) : ce n'est pas une isolation étanche.

## Code

`src/ai/` (outils, opérations de scène, compression : modules purs), `tools/ai/` (agent, fournisseurs, modèles, routes, Blender), `tools/mcp-server.mjs`, `src/editor/ai-*.js`. Tests : `test/ai.test.js`.

## Intérieurs d’après photo

`build_room` construit la pièce en un appel, un élément par objet (parquet, murs, baies vitrées transparentes,
plafond, poutres, mezzanine, escalier), avec le paysage enneigé derrière les baies ; la neige ne tombe pas à
l’intérieur. Règles imposées par le code : un objet par élément (les noms réunissant plusieurs objets sont
refusés), modèles existants avant toute modélisation, sièges retournés vers la table proche, et comparaison
avec la photo avant de conclure.

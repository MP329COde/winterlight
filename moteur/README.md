# Moteur photo → scène 3D

Une photo entre ; la même scène doit sortir en vraie 3D, faite d'éléments séparés et modifiables. Jamais de
photo plaquée. Le module est autonome : il n'importe rien du reste de Winterlight.

**État : la scène est construite et s'importe dans Winterlight (`scene.json` et ses `.glb`), dedans comme dehors. La ressemblance reste partielle : `ecarts.json` liste les écarts, du pire au meilleur.**

```sh
node moteur/cli.mjs photo.jpg --sortie dossier          # approfondi, sans assistant
node moteur/cli.mjs photo.jpg --sortie dossier --mode rapide   # moins de vérifications
node moteur/cli.mjs photo.jpg --sortie dossier --ia oui # avec l'assistant choisi dans Winterlight
node moteur/cli.mjs photo.jpg --sortie dossier --neuf   # sans reprendre les étapes enregistrées
```

| Fichier produit | Contenu |
|---|---|
| `etat.json` | étape, pourcentage, temps restant, erreur |
| `actions.jsonl`, `etapes/` | chaque action, au fil du calcul |
| `camera.json` | caméra retenue, hypothèses, plage de stabilité, boîte du bâtiment |
| `inventaire.json`, `masques.json` | éléments : type, place, contour, couleur, support, confiance ; masques en plages |
| `ecarts.json` | ce qui reste incertain ou inexpliqué |
| `signalement.json` | problèmes rencontrés, du plus grave au plus léger, et s'il faut relancer en approfondi |
| `matieres.json` | matière de chaque surface, d'où elle vient, ce qui est mesuré et ce qui est inventé |
| `controle-*.jpg`, `rendu.jpg` | vues de contrôle (rendu.jpg est un repère, pas une scène) |

## Étapes

1. `mesures/segments.mjs` : arêtes droites. `mesures/camera.mjs` : toutes les caméras plausibles sont essayées,
   sans tirage au sort, puis notées sur les arêtes et les angles droits.
2. `inventaire/` : dedans ou dehors, puis un détourage par mot du vocabulaire, entier et de près ; doublons
   réunis, supports trouvés, zones inexpliquées listées.
3. La caméra est relue sur les seules arêtes du bâti (`mesures/credit.mjs`), pentes de toit comprises.
4. `modele/boite.mjs` : enveloppe du bâtiment, parallèle aux murs.

5. `modele/construire.mjs` : un objet par élément vu. Il s'appuie sur `interieur.mjs`, `exterieur.mjs` (façades, toits, grille des grandes baies), `poteaux.mjs`, `garnir.mjs` (coussins et plaids des canapés), `neige.mjs` et `relief.mjs` (sol enneigé, traces et neige tassée).
6. `sortie/scene.mjs` : la scène de l'application, en types natifs d'abord, avec un modèle GLB par objet sinon. `lumiere.mjs` place les sources d'après la photo, `natifs.mjs` choisit meubles et arbres, `poli.mjs` fait les sols lisses, `plaques.mjs` la neige des toits.

7. `sortie/matieres.mjs` et `textures/` : ce que la photo montre de chaque surface est redressé, débarrassé de son éclairage, puis recréé en
   matière raccordable (couleur, relief, rugosité, occlusion), posée en vraies lames ou en peau fine. Voir `textures/CONTRAT.md`.

## Mode rapide et signalement

Approfondi est le mode par défaut. Le rapide coupe les vues rapprochées et une partie des essais de caméra, de meubles et de recalage. Dans les
deux modes, `signalement.json` dit ce qui n'a pas marché : `graves`, `relancer_en_approfondi`, `conseil`, `problemes`.

## L'assistant (`ia/`)

`connexion.mjs` lit le fournisseur choisi dans Winterlight (`~/.winterlight/ai.json`) : local ou en ligne. La clé n'est ni passée en argument, ni
écrite dans un journal. La photo ne part que vers ce fournisseur. `questions.mjs` pose des questions fermées, dans plusieurs ordres ;
seule une réponse unanime est crue. L'assistant dit ce qu'est une chose ; places, tailles et couleurs restent mesurées par le moteur.
S'il est absent ou en panne, le calcul continue seul et le signalement le dit.

Règle : aucune scène n'est retouchée à la main et aucun réglage n'est propre à une photo ; un défaut se corrige dans le moteur.

## Outils facultatifs, installés à part

| Outil | Rôle | Licence | Variable |
|---|---|---|---|
| GeoCalib | caméra | code Apache 2.0, poids CC BY 4.0 (auteurs à citer) | `MOTEUR_GEOCALIB_PYTHON` |
| Depth Anything 3 Small | profondeur, caméra | Apache 2.0 | `MOTEUR_PROFONDEUR` |
| SAM 3 (Mac Apple Silicon) | détourage | licence SAM de Meta | `MOTEUR_SAM3` |
| Grounding DINO tiny + SAM 2.1 | détourage, partout | Apache 2.0 | `MOTEUR_DETOUREUR` |
| ffmpeg | lecture et écriture d'images | LGPL ou GPL selon la version | `MOTEUR_FFMPEG` |

`MOTEUR_DETOUREUR_ID=sam3` ou `portable` impose un détoureur. Sans détoureur, seule la caméra est mesurée.

Tests : `node --test moteur/test/*.test.mjs`

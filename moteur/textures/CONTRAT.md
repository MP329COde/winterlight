# Matières recréées d'après la photo : contrat et répartition

Demande de l'utilisateur (25/12/2026) : recréer la texture de chaque objet à partir de la photo, avec une vraie profondeur
(du grain est du grain, de la laine ressemble à de la laine), et que cela fonctionne pour chaque photo.
La photo n'est jamais projetée telle quelle : on fabrique une matière par surface, posée sur le vrai objet 3D.

## Ce qui existe (pages lues le 25/12/2026)

| Outil | Ce qu'il apporte | Pourquoi il ne suffit pas |
|---|---|---|
| MatE (CVPR 2026) | la méthode : redresser par la profondeur, puis couleur, normales, hauteur, rugosité | ni code ni poids trouvés ; coutures possibles |
| Material Palette | photo + masques → couleur, normales, rugosité ; code MIT | un apprentissage par matière, modèle de base retiré, licence des poids à vérifier |
| Comfy Tatami | cinq cartes depuis une texture ; Apache 2.0 | attend une texture déjà à plat ; modèle de base de 20 milliards de paramètres ; Mac non indiqué |
| Marigold IID | couleur sans ombres, rugosité, métal ; option Apple Silicon | poids RAIL++-M, conditions à lire ; ni normales ni hauteur |
| CHORD ; Intrinsic | cartes complètes ; couleur sans ombres | recherche seulement ; usage universitaire seulement |
| texture-synthesis (Embark) | raccord par l'exemple ; MIT ou Apache 2.0 | archivé, en Rust, faible sur les motifs réguliers |
| Heitz et Neyret 2018 | pavage sans répétition pour mousse, granit, sable, écorce | fait pour l'aléatoire, pas pour des planches |
| DeepBump | normales et hauteur | GPL |

Choix : notre propre calcul, en Node et sans dépendance, qui marche sur toute machine. Un modèle pourra l'améliorer plus tard, en option :
aucun poids n'est téléchargé sans l'accord de l'utilisateur.

## Répartition (un fichier, un seul auteur)

| Session | Travail | Fichiers |
|---|---|---|
| Moteur photo → 3D | IA connectée ; textures, uv et velouté dans les GLB ; branchement ; mode rapide | `ia/`, `io/`, `sortie/`, `cli.mjs`, tout le reste de `moteur/` |
| Atelier des modèles 3D | retrait de l'éclairage, motif raccordable, cartes couleur, normale, hauteur, rugosité, occlusion | `textures/index.mjs`, `eclairage.mjs`, `motif.mjs`, `cartes.mjs` |
| Reconstruction 3D fidèle | redressement d'une surface plane ou courbe, mesure du pas et du sens ; relief en géométrie | `textures/redresser.mjs`, `textures/relief.mjs` |
| Moteur graphique | contrôle dans l'application : cartes et velouté bien affichés, coût de rendu ; aucun changement de `src/` sans accord de l'utilisateur | aucun |
| Amélioration de l'éditeur IA | mesure indépendante, photos jamais vues | son banc |

## Interfaces

`redresser({ photo, masque, plan, vue, metre }) → { image: { data, w, h }, valide, px_par_m, pas_m, sens } | { matiere: null, raison }`
- `photo` { data RVB, width, height } ; `masque` { w, h, plages } ; `plan` { origine, u, v } en mètres, ou null pour un objet courbe ; `valide` : 1 où la photo montre vraiment la surface.

`extraireMatiere({ redresse, indice, graine }) → { matiere, taille_m, amplitude_m, couleur, normale, rugosite, occlusion, hauteur, confiance, mesure, invente } | { matiere: null, raison }`
- cartes { data, w, h }, raccordables, 1024 px au plus ; couleur en sRGB ; normales OpenGL (+Y) ;
- `mesure` et `invente` : pour chaque carte, ce qui vient de la photo et ce qui est synthétisé. Un grain plus fin que le pixel est inventé d'après la matière, et c'est dit ;
- `indice` { matiere, sens, objet? } vient de l'IA, vérifié, ou null (objet : type de l'objet, pour réserver le carreau aux sièges et coussins) : tout doit marcher sans lui.
- matières : bois, métal, pierre, enduit, béton, tissu, laine, cuir, neige, glace, verre, autre.

`relief({ triangles, matiere, plafond }) → { triangles, normales }` en mètres : mèches, joints, pierres.

## Règles

- Aucune valeur propre à une photo. Une matière inconnue ou trop petite donne une raison, jamais une invention cachée.
- Un même calcul donne toujours le même résultat (graine fixe). Moins de 2 s par surface.
- Tests dans `test/textures-*.test.mjs`, avec des textures fabriquées dont la réponse est connue, en plus des photos.
- Pas d'import de `src/`, ni de code repris d'un projet dont la licence n'est pas compatible. Ni commit, ni publication, ni build.
- Premier jalon commun : `mur-1` de p3 (bois, lames verticales). Puis tapis, canapé et béton de p4, puis des photos jamais vues.

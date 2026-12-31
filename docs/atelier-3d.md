# Atelier 3D, bibliothèques de modèles et Blender

Dans `npm run editor` : rubrique « Ateliers », cartes « Objet à assembler » et « Bibliothèques ».

## Atelier 3D
Objets en pièces (boîte, sphère, cylindre, cône, anneau, plan, profil tourné, tube, étoile, contour extrudé),
avec répétition en ligne ou en cercle, modèles de départ et variantes de couleurs. Raccourcis : G, R, S, F, Suppr, Ctrl+D, Ctrl+Z.
Un enregistrement écrit la recette `content/recipes/<id>.json` et `content/models/<id>.glb` (Blender non requis).

## Blender
Ouvrir un modèle dans Blender, construire avec Blender, récupérer la sélection, installer l'extension
« Winterlight Bridge ». Après une mise à jour, réinstallez l'extension puis relancez Blender.

## IA (assistant et MCP)
`build_model` (avec `id` pour retoucher), `get_model`, `preview_model`, `save_library`, `export_library`, `import_library`.
La publication sur GitHub reste un geste manuel.

## Bibliothèques
Fichier `.wlpack` vérifié (sha256, chemins, contenu) ; un fichier différent déjà présent est conservé.

    npm run packs -- list | export <id> | import <fichier> | publish <id> | remote | install <tag>

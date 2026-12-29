# Audit d’ergonomie de l’éditeur (29/12/2026)

Aucun code modifié. Essai fait sur une copie de `content/`, avec une scène « Audit veillée au chalet » (base Chalet), dans une fenêtre d’environ 1440 × 830 px, puis en grand écran.

Repères : 🔴 bloquant · 🟠 gênant · 🟢 finition.

## 1. Bugs reproduits

**Corrigés le 29/12 (non commités) : G1 à G4 et G6 à G11.** G5 (modèles en ligne) reste dans le lot 4.

| # | | Problème | Cause ou piste |
|---|---|---|---|
| G1 | 🔴 | « Dessiner une guirlande » plante sur « Terminer ». La guirlande est enregistrée dans le fichier mais n’apparaît pas. | `src/editor/main.js:504` utilise `type`, qui n’existe pas (il faut `element.type`). Ligne non commitée. |
| G2 | 🔴 | Les objets ajoutés se posent dans la cheminée ou derrière le mur : sapin dans le foyer, canapé dans la cheminée, guirlande invisible. | `viewport.js`, `dropPoint` : le rayon part au centre de la vue et s’arrête au fond du foyer. |
| G3 | 🔴 | Chercher « piano » dans la colonne de gauche, puis cliquer, pose un ours en peluche. | La recherche trouve la famille « Jouet ou instrument », pas la variante. |
| G4 | 🔴 | L’assistant, ouvert au démarrage, remplace l’inspecteur : aucun réglage visible. | Deux panneaux pour une seule colonne. |
| G5 | 🟠 | « Modèles en ligne » : vignettes en blocs gris, textures magenta manquantes, noms en anglais. | 1 199 modèles de qualité très inégale. |
| G6 | 🟠 | Lumière : une seule source listée (« Sapin 1 »), pas la suspension, le feu ni les bougies du décor. | Seuls les éléments ajoutés sont listés. |
| G7 | 🟠 | « Nouvelle scène » : la case « Reprendre les éléments » apparaît et déplace le bouton « Créer le fond » à la ligne. | Pied de fenêtre qui change de hauteur. |
| G8 | 🟠 | La sélection de l’ancienne scène reste sur la nouvelle (poignées sur le sapin). | Sélection non vidée. |
| G9 | 🟠 | « Déplacez-le sur la neige » affiché à l’intérieur. | Message lié à la catégorie de l’objet, pas à la scène. |
| G10 | 🟠 | Le texte du bouton « Chercher aussi dans les modèles prêts à poser » déborde. Onglet « Guirla… » coupé. | Colonne trop étroite. |
| G11 | 🟢 | « Ctrl+S », « Ctrl+D » affichés sur Mac. | |

## 2. Ergonomie

| # | | Constat |
|---|---|---|
| H1 | 🔴 | La colonne de gauche empile recherche, onglets, outils et hiérarchie : il reste environ 250 px pour le contenu d’un onglet. Météo et Lumière se règlent par une petite fenêtre qui défile. |
| H2 | 🟠 | Trois recherches différentes (colonne, catalogue, palette) avec des résultats différents. |
| H3 | 🟠 | La hiérarchie montre 140 pièces du décor (« Menuiserie baie droite 7 », « Stove part ») mêlées aux quelques objets ajoutés. |
| H4 | 🟠 | Noms génériques : « Meuble 1 » pour un canapé, « Jouet ou instrument 1 » pour un ours. |
| H5 | 🟠 | « Plus » : 9 actions en vrac. « Historique » et « Labo » y sont cachés. |
| H6 | 🟠 | « Créer » mélange nouvelle scène (6 entrées) et nouvel objet (4 entrées). |
| H7 | 🟠 | Le mode Simple ne l’est pas : mêmes menus, « Tracé photo », IA, noms techniques. |
| H8 | 🟠 | Inspecteur : X/Y/Z partout, identifiant interne, JSON brut en mode Expert ; Dupliquer et Supprimer tout en bas. |
| H9 | 🟠 | « Disperser » : Centre X, Centre Z, Graine, sans aperçu de la zone. |
| H10 | 🟠 | Atelier des modèles : cinq colonnes serrées, environ 30 rubriques dans une liste. |
| H11 | 🟠 | Guirlandes : « Créer une maison… » en tête de l’onglet ; préréglages sans image (trois points de couleur). |
| H12 | 🟢 | La carte « Premiers pas » et la barre flottante couvrent la vue. |
| H13 | 🟢 | « Nouveau fond » et « Nouvelle scène » désignent la même chose. |
| H14 | 🟢 | L’aide parle de `npm run editor` et de « trois onglets ». |

## 3. Contenu et aspect

Les 237 modèles intégrés ont été affichés en planches (vignettes), tous sans erreur.

| # | | Constat |
|---|---|---|
| I1 | 🔴 | Introuvables dans le catalogue : tapis, plante, tableau, étagère, escalier, voiture, personnage. Le tapis n’existe que dans l’atelier des modèles, l’escalier que comme élément de construction. |
| I2 | 🟠 | 14 portes presque identiques (mêmes planches jaunes, même couronne). |
| I3 | 🟠 | Poutres et fermes en bois jaune brut. |
| I4 | 🟠 | Baignoire, toilettes, réfrigérateur, cuisinière, évier : blocs blancs très simples. |
| I5 | 🟠 | Lampes champignon, sel, papier, banquier : blanc « brûlé », sans volume. |
| I6 | 🟠 | Bougie de base : cylindre sans flamme dans la vignette. Lampadaire et banc d’intérieur peu lisibles. |
| I7 | 🟠 | Canapés et fauteuils : même rouge et même coussin, difficiles à distinguer. |
| I8 | 🟠 | « Mes scènes » et « Nouvelle scène » : la plupart des vignettes sont le même dégradé vide. |
| I9 | 🟠 | Objets 3D de l’Atelier 3D (canapés, tables) faits de boîtes, bien en dessous du catalogue. |

## 4. Personnalisation et animations

| # | | Constat |
|---|---|---|
| J1 | 🟠 | L’atelier canapé (forme, tissu, bois, dessous visible) est le seul complet. Tables, lits, luminaires, portes n’ont que couleur et taille. |
| J2 | 🟠 | « Personnaliser » : deux curseurs de taille ; impossible de changer de modèle. |
| J3 | 🟠 | Aucun moyen d’enregistrer un canapé réglé comme « mon modèle » depuis son atelier. |
| J4 | 🟢 | Pas d’animation à la pose : rien ne montre où l’objet est arrivé (surbrillance, chute au sol). |
| J5 | 🟢 | Pas de réglage d’animation par objet visible (balancement, clignotement, fumée, vapeur), hors météo. |

## 5. Ce qui marche bien

Catalogue (477 formes, pastilles de couleur), atelier canapé, atelier maison (plan + 3D), « Personnaliser » avec vue tournante, clic droit, météo (effet immédiat), dessin de guirlande jusqu’à « Terminer », enregistrement.

## 6. Proposition d’interface

```
┌──────────────────────────────────────────────────────────────────────┐
│ Winterlight   Nom de la scène ▾    ↶ ↷      Essayer  [Enregistrer] ⋯ │
├────┬───────────────┬──────────────────────────────┬──────────────────┤
│ ＋ │  Panneau de   │                              │ Réglages │ IA    │
│Ajou│  la rubrique  │          Vue 3D              │                  │
│ 〰 │  choisie,     │   outils flottants :         │ objet choisi :   │
│Guir│  sur toute    │   déplacer · tourner · taille│ actions en haut, │
│ ❄  │  la hauteur   │                              │ puis réglages    │
│Ciel│               │                              │                  │
│ 💡 │  (se ferme    │                              │                  │
│Lum.│   d’un clic)  │                              │                  │
│ ☰  │               │                              │                  │
│Obj.│               │                              │                  │
│ 🔨 │               │                              │                  │
│Atel│               │                              │                  │
└────┴───────────────┴──────────────────────────────┴──────────────────┘
```

- **Bande verticale** : Ajouter, Guirlandes, Ciel (météo), Lumière, Objets (hiérarchie), Ateliers.
- **Une seule rubrique ouverte à la fois**, sur toute la hauteur.
- **Une seule bibliothèque** dans « Ajouter » : la recherche trouve les variantes (« piano » montre le piano), avec images, et on fait glisser l’objet à l’endroit voulu.
- **À droite**, onglets « Réglages » et « Assistant » ; l’assistant est fermé au démarrage.
- **Objets** : mes objets d’abord, le décor replié.
- **Ateliers** : une grille de cartes illustrées au lieu de la liste de 30 rubriques.
- **Barre du haut** : cinq éléments. Le reste dans « ⋯ », classé par groupes.

## 7. Plan de corrections

| Lot | Contenu | Numéros | Temps pour moi (estimation) |
|---|---|---|---|
| 1. Réparer | plantage, placement, recherche, assistant qui cache l’inspecteur, petits défauts | G1–G4, G6–G11 | environ 30 min |
| 2. Nouvelle interface | bande verticale, bibliothèque unique avec glisser-déposer, hiérarchie, « Créer », « ⋯ », mode Simple | H1–H8, H11–H14, J4 | 1 h 30 à 2 h 30 |
| 3. Ateliers et personnalisation | grille d’ateliers, modèle d’atelier canapé étendu, « Disperser » avec aperçu | H9, H10, J1–J3, J5 | 1 à 2 h |
| 4. Contenu | objets manquants, portes, bois, salle de bain et cuisine, lampes, vignettes, modèles en ligne filtrés | I1–I9, G5 | 2 à 3 h |

Ordre conseillé : 1, puis 2 (après validation d’une maquette), 3, 4.

## 8. Non testé

Import d’une photo (« Scène d’après une photo » n’a rien affiché dans mes captures, à vérifier à la main), assistant IA (LM Studio non joignable), précalcul, Blender, publication, bibliothèques, import `.glb` ou `scene.json`, Labo, Historique, comparaisons, déplacement à la poignée, trackpad et tactile. Les 237 modèles ont été vus en vignettes, mais seuls quelques-uns ont été posés dans la scène.

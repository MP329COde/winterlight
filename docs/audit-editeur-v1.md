# Audit de l'éditeur avant la V1 (28/12/2026)

**Corrigés le 28/12 : A1, A2, A3, A4, F1, F2, puis les lots 1 à 4** (non commités). Les lots 5 à 7 attendent ton choix.

## Lots

| Lot | Contenu | Numéros | Nombre | Temps estimé |
|---|---|---|---|---|
| ~~1. Réparer~~ (fait) | bugs restants | A5 à A13, F3, F6, F8 | 12 | fait |
| ~~2. Ne rien perdre~~ (fait) | versions, labo | C1, C2, C6, D4 | 4 | fait |
| ~~3. Interface~~ (fait) | menus, écrans, trackpad | B1 à B10, C5, C8, C14, F5 | 14 | fait |
| ~~4. Créer et personnaliser~~ (fait) | objets | C3, C4, C7 | 3 | fait |
| ~~5. Ambiance et performance~~ (fait) | météo, lumière, photo | C9 à C12 | 4 | fait |
| ~~6. IA~~ (fait) | connexion, outils | C13, D1, D2, D3, D5 | 5 | fait |
| ~~7. Moteur~~ (fait, sauf vérification sur un vrai import) | photo → 3D | E2 à E5 | 4 | fait |
| ~~Hors lots~~ (fait) | versions | F4, F7 | 2 | fait |

Total des points ouverts : 0. E1 est un constat positif, rien à corriger.

Méthode : éditeur `npm run editor` piloté dans Chrome, sur une copie de `content/`. Scène créée « Audit test », une photo importée par le moteur (sans IA), une demande à l'assistant local (Qwen 35B), serveur MCP interrogé.

Repères : 🔴 bloquant · 🟠 gênant · 🟢 finition. « (code) » : lu dans le code, pas reproduit à l'écran.

## Ce qui marche déjà

Annuler et rétablir (Cmd+Z, boutons), sauvegarde de secours après fermeture, catalogue de 1 915 modèles avec vignettes et recherche, atelier sièges et atelier maison avec aperçu, tracé d'une guirlande, palette de commandes, import de photo avec preuves à l'appui, assistant qui agit dans la scène et permet d'annuler ses changements.

## A. Bugs

| # | | Problème |
|---|---|---|
| A1 | 🔴 | Après un choix dans une liste déroulante, Cmd+Z ne répond plus tant qu'on n'a pas cliqué ailleurs. Le code bloque tous les raccourcis dès qu'un champ ou une liste a le focus. C'est sans doute pourquoi « annuler » semble manquer. |
| A2 | 🔴 | En mode **Simple** (le mode par défaut), pas de bouton « Nouveau fond » : un débutant ne voit pas comment créer une scène. Tourner et mettre à l'échelle disparaissent aussi (un bouton vide grisé reste). |
| A3 | 🔴 | Après un import de photo, la vue se retrouve collée contre un mur. La scène n'apparaît qu'avec la touche P. |
| A4 | 🔴 | Un élément ajouté dans un nouveau fond est posé loin du cadrage enregistré, et au même endroit que le précédent : le cadeau est caché dans le pied du sapin. |
| A5 | 🟠 | Un clic sur le sol sélectionne le sol, avec poignée de déplacement et bouton Supprimer : déplacement ou suppression par accident. |
| A6 | 🟠 | L'assistant enregistre la scène tout seul. Sans historique de versions, l'ancien état est perdu après fermeture. |
| A7 | 🟠 | L'assistant annonce des cadeaux rouge, vert et bleu ; le rendu montre autre chose. Le cadeau n'a que 4 papiers, pas de couleur. |
| A8 | 🟠 | Galerie « Nouveau fond » : les vignettes des décors 3D sont presque toutes le même dégradé vide. |
| A9 | 🟠 | « Modèles en ligne » : montre d'abord les fichiers du projet, sans vignette (« 3D »), avec leur chemin de fichier. |
| A10 | 🟠 | Gros flocons flous devant la caméra dans un fond « Studio vide ». |
| A11 | 🟠 | La barre d'état ne dit pas ce qui vient d'être annulé (elle garde « Cadeau ajouté »). |
| A12 | 🟢 | Échap ne ferme pas l'atelier Maison quand le champ du nom a le focus. |
| A13 | 🟢 | L'aide parle de `npm install` et de « deux onglets » alors qu'il y en a trois. |

## B. Ergonomie, menus et tailles d'écran

| # | | Problème | Solution proposée |
|---|---|---|---|
| B1 | 🔴 | Trackpad : glisser à deux doigts ne fait que zoomer ; déplacer la vue demande un clic droit maintenu (code). | Deux doigts : tourner ; Maj+deux doigts : déplacer ; pincer : zoomer ; réglage souris ou trackpad. |
| B2 | 🔴 | Petites fenêtres : à environ 600 px, la barre prend 4 lignes et la vue 3D n'a plus qu'une centaine de pixels ; à 850 px, l'aide couvre la scène. | Panneaux en tiroirs sous 1100 px, barre sur une ligne avec menu « Plus ». |
| B3 | 🔴 | Sur un écran d'environ 1500 px, barre sur 2 lignes ; guirlandes, « Disperser » et « Aligner des copies » sont tout en bas d'une colonne qui défile. | Barre latérale à catégories (Ajouter, Guirlandes, Météo, Lumière, Scène) avec recherche unique. |
| B4 | 🟠 | Trop de portes d'entrée : Nouveau fond, Importer une scène, Importer une photo, Tracé photo, Atelier Maison « Photos et IA ». | Un seul bouton « Créer » : vide, modèle, photo, avec l'IA. |
| B5 | 🟠 | Trois bibliothèques (catalogue, modèles en ligne, sièges) plus la liste de tous les `.glb` à gauche. | Une bibliothèque unique avec onglets, favoris et récents. |
| B6 | 🟠 | Fenêtres toutes différentes (taille, bouton fermer, titres) ; Tracé photo a un autre thème et garde les outils de la scène. | Un gabarit commun aux ateliers, couleurs et icônes de l'application. |
| B7 | 🟠 | L'icône « horloge » est « Avant / après » : on croit à un historique. Deux appareils photo pour deux fonctions. | Icônes distinctes, libellés toujours lisibles. |
| B8 | 🟠 | Inspecteur chargé : 18 boutons ±, identifiant interne, « paramètres bruts » en JSON. | Sections repliables ; brut réservé au développeur. |
| B9 | 🟢 | Longue phrase de raccourcis en permanence sur la vue. | Aide contextuelle courte, refermable. |
| B10 | 🟢 | Catalogue et sièges répètent chaque forme en 5 couleurs. | Une carte par forme, pastilles de couleur. |

## C. Fonctions manquantes

| # | | Fonction |
|---|---|---|
| C1 | 🔴 | Historique de versions par scène : vignettes, date, auteur (moi ou IA), restaurer, dupliquer. |
| C2 | 🔴 | **Labo** : copie jetable d'une scène pour essayer rendus, météo et IA, avec comparaison, puis « garder » ou « jeter ». Aujourd'hui chaque essai s'ajoute aussi au catalogue de précalcul. |
| C3 | 🔴 | « Personnaliser » sur n'importe quel objet (formes, couleurs, matières, dimensions), comme pour les sièges. |
| C4 | 🟠 | « Créer un objet » visible depuis la scène. L'Atelier 3D existe mais il est caché et limité à des formes simples. |
| C5 | 🟠 | Gérer les scènes : liste en vignettes (93 entrées dans une liste déroulante aujourd'hui), dupliquer, renommer, supprimer, favoris, corbeille. |
| C6 | 🟠 | Historique d'annulation visible, conservé quand on change de scène. |
| C7 | 🟠 | Copier-coller (entre scènes aussi), grouper, verrouiller, aligner et répartir la sélection, « poser au sol / sur cet objet ». |
| C8 | 🟠 | Clic droit sur un objet : menu d'actions. |
| C9 | 🟠 | Comparaison avec une photo : superposition avec opacité, curseur, pipette, réglage automatique de la lumière. |
| C10 | 🟠 | Météo : préréglages en vignettes, heure du jour continue, direction du vent, intensités liées (tempête, redoux). |
| C11 | 🟠 | Lumière : panneau dédié listant chaque source (allumer, isoler, couleur, ombre). |
| C12 | 🟠 | Performance : détection de la machine, préréglage conseillé, budget visible (i/s, mémoire), bouton « soulager ». Les préréglages existent mais sont discrets. |
| C13 | 🟠 | Bouton « Connecter mon IA » : clé ou modèle local, et commande MCP à copier. |
| C14 | 🟢 | Parcours débutant : modèles de départ guidés et visite rejouable par atelier. |

## D. IA et nouveaux outils

L'essai a réussi en environ 1 min 30. Le serveur MCP répond avec 66 outils (environ 60 000 caractères de description, lourd pour un petit modèle).

| # | Proposition |
|---|---|
| D1 | Outils par paquets selon la tâche, pour alléger les petits modèles. |
| D2 | Nouveaux outils : versions (créer, restaurer), labo, couleur libre des objets, placement sans chevauchement, personnaliser ou créer un objet, préréglages météo, comparaison à une photo, budget de performance. |
| D3 | Contrôle après action : couleurs réellement rendues, objets cachés, flottants ou hors cadre. |
| D4 | Proposer avant d'enregistrer : aperçu avant/après, puis « garder » ou « annuler ». |
| D5 | Suivi clair : étapes en français, durée, arrêt. |

## E. Moteur photo → 3D

Une seule photo testée (chambre sous les toits), environ 3 à 4 min, 76 éléments.

| # | Constat |
|---|---|
| E1 | Bonne disposition générale (fenêtres, poutres, lit, sapin, lanterne, guirlandes). |
| E2 | Écarts nets : plafond absent (ciel visible), lit et plaid en blocs, écossais et montagnes perdus, lumière froide et plate. |
| E3 | « 13 éléments vus sur 67 n'apparaissent pas » : le signaler par une liste à cocher « ajouter », pas seulement « retirer ». |
| E4 | Nom de scène brut (« Photo gemini-generated-image-….jpg ») : demander un nom. |
| E5 | « Signaler un défaut » : ajouter la superposition et le curseur (voir C9). |

## F. Revue du code, fichier par fichier

Lu : les fichiers JavaScript de `src/editor/` (64 fichiers, environ 12 700 lignes ; icônes et textes d'aide survolés, CSS non lu). Le serveur, l'IA (`tools/ai/`), `src/studio/` et `src/house/` n'ont été que **parcourus** pour repérer ce qui est désactivé. Tests unitaires : 638 réussis, 1 ignoré, aucun échec.

### Ce qui est activé, masqué ou désactivé

| Fonction | Éditeur de développement | Application installée (code, non testée) |
|---|---|---|
| Scène, inspecteur, guirlandes, disperser, aligner, catalogue, sièges, maison, ateliers sapins / décor / objets | active | active |
| Assistant IA | actif | **absent** |
| Modèles en ligne | actif | **absent** |
| Import de photo et « Signaler un défaut » | actifs | **absents** |
| Tracé photo | actif, affiché « expérimental, non stable » | **absent** |
| Maison : « Proposer avec mon IA » et moteur | actifs | **absents** |
| Blender | actif si installé | **absent** |
| Bibliothèques : créer, importer, exporter, publier | actif | **absent** |
| Précalcul et file planifiée | actifs | remplacés par « Rendre » |

Réglages de l'assistant : téléchargements en ligne **activés** par défaut, confirmation avant modification **désactivée**, scripts Blender libres désactivés, enregistrement automatique désactivé (le modèle enregistre quand même de lui-même, voir A6).

Verrous de version (`src/release-gate.js`) : en développement, tout est visible. Seul le verrou `editeur` est lu par le code.

### Nouveaux problèmes trouvés (tous « (code) », non reproduits à l'écran)

| # | | Problème |
|---|---|---|
| F1 | 🔴 | Atelier Maison : « Fermer » abandonne le travail **sans rien demander**, et la fermeture de l'onglet n'alerte pas non plus. |
| F2 | 🔴 | « Nouveau fond » et « Importer une scène » quittent la scène modifiée sans demander (l'import de photo, lui, prévient). Le brouillon n'est proposé que si on rouvre l'ancienne scène. |
| F3 | 🟠 | Atelier Maison : le « × » supprime un modèle enregistré en un clic, sans confirmation. |
| F4 | 🟠 | Les verrous `eclairage`, `decor`, `assistant` et `trace` sont déclarés mais jamais lus : une version composée depuis le code actuel les montrerait trop tôt. |
| F5 | 🟠 | Textes en français seulement, alors que l'application a 7 langues : assistant, « Disperser », précalcul, partage, Tracé photo, une partie des ateliers et de l'inspecteur. |
| F6 | 🟠 | Deux jeux de raccourcis (W/E/R et G/R/S). Le R de W/E/R (échelle) ne marche jamais, car R sert déjà à tourner. |
| F7 | 🟠 | Cinq systèmes « annuler » différents (scène, objets, maison, sapins, décor), aucun conservé. Sièges et bibliothèques n'en ont pas. |
| F8 | 🟢 | Code mort : l'avertissement « paramètre pas encore appliqué au rendu » (les 97 paramètres sont lus) et l'ancienne liste « qualité ». |

## À faire, à ne pas faire (mon avis)

**À faire** : ne plus perdre de travail (F1, F2, F3, C1), réparer les bugs, puis réorganiser l'interface.

**À ne pas faire** :

- Ne pas réécrire l'éditeur : la base tient (même moteur que l'application, tests verts). La refonte porte sur l'interface.
- Ne pas investir dans Tracé photo : il s'annonce lui-même remplacé en V1. Le masquer plutôt que le corriger.
- Ne pas porter l'assistant dans l'application avant la 1.0.
- Ne pas ajouter de nouveaux éléments de décor pendant ces lots.
- Ne pas mélanger la ressemblance photo (chantier `moteur/`) avec les travaux de l'éditeur.

## Plan de modifications et temps

Temps de travail estimés pour moi, tests dans Chrome compris. Ordres de grandeur, hors validations et longs calculs.

| Lot | Contenu | Fichiers principaux | Temps |
|---|---|---|---|
| 1. Réparer | A1–A13, F1–F3, F6, F8 | `main.js`, `shell.js`, `viewport.js`, `house-builder.js`, `house-tabs.js`, `new-scene.js`, `asset-browser.js`, `help.js` | 3 à 4 h |
| 2. Ne rien perdre | C1, C2, C6, D4 | `state.js`, `tools/editor-server.mjs`, `src/studio/content-store.js`, nouveaux panneaux Versions et Labo | 3 à 4 h |
| 3. Interface | B1–B10, C5, C8, C14, F5 | `shell.js`, `panels.js`, `studio.js`, `viewport.js`, CSS, `src/locales/` | 8 à 12 h |
| 4. Créer et personnaliser | C3, C4, C7 | `panels.js`, `furniture-builder.js` (généralisé), `model-editor.js` | 4 à 6 h |
| 5. Ambiance et performance | C9–C12 | `panels.js`, `studio-render.js`, `render-options.js` | 4 à 5 h |
| 6. IA | C13, D1–D5 | `tools/ai/`, `ai-panel.js`, `ai-live.js` | 3 à 4 h |
| 7. Moteur | E2–E5 | `moteur/`, `photo-import.js`, `defect-report.js` | 3 à 6 h pour E3–E5 et le plafond ; la ressemblance n'est pas estimable |

Total : environ 28 à 41 h.

## À décider

1. Les numéros à corriger.
2. Le rattachement aux versions (`docs/proposition-versions.md`) : je propose F4 avant la 0.7, les lots 1 et 2 avant la 0.9, les lots 3 à 6 pour la 1.0.
3. Tracé photo masqué, oui ou non.
4. Porter l'assistant dans l'application : « tout le monde peut connecter son IA » le suppose, et ce n'est **pas** compté ci-dessus.

## Lot 3 : ce qui reste à vérifier

Essayé dans Chrome sur une copie de `content/` : barre, tiroirs à 900 et 600 px, « Mes scènes » (favori, copie, renommage, corbeille), recherche, inspecteur, visites guidées, anglais. Pas essayé : vrais gestes au trackpad (molette simulée seulement), application installée. F5 : les textes des ateliers et de Tracé photo n'ont pas tous été relus dans les 7 langues.

Versions (lot 2) : enregistrées sur le disque dans `.winterlight/versions/`, hors git ; l'application installée garde le stockage du navigateur.

## Lot 4

- « Personnaliser… » sur tout élément ajouté (aperçu tournant, réglages, modèles, variante, copie). Les objets du décor de base gardent leurs seuls réglages d'apparence.
- « Créer un objet » depuis la bibliothèque et « Créer » ; « En faire un objet » à partir de formes simples.
- Copier-coller (entre scènes), groupes, verrou, aligner et répartir, poser au sol ou sur un objet.

Essayé dans Chrome : personnaliser, coller, grouper, verrou, poser au sol, créer un objet, en faire un objet. Vérifié par les tests seulement : aligner et répartir (calculs). Pas essayé : l'aperçu d'un modèle `.glb` importé.

## Pas encore testé

Précalcul complet, Blender, publication à la bibliothèque, construction depuis Tracé photo, « Poser dans la scène » (maison et siège), ateliers de sapins en modification, « Disperser » et « Aligner », import d'un `.glb`, « Importer une scène », éditeur intégré à l'application, vrais gestes au trackpad et écran tactile.


## Lots 5 à 7 : faits, et ce qui reste à vérifier

- Vérifié dans Chrome : cartes météo, sources de lumière, comparaison photo, réglage de la lumière, outils de l’assistant avec l’éditeur ouvert, « Connecter mon IA », champ du nom à l’import.
- Testé sans écran : liste des éléments manquants, plafond proposé (`test/editor-lot7.test.js`).
- Pas essayé : un vrai import de photo (liste « ajouter », plafond, superposition depuis « Signaler un défaut »), une vraie IA avec les nouveaux outils, les tests de bout en bout.
- Le contrôle après action ne juge le cadrage que si la scène a sa propre caméra.

## F4, F7 et essais réels du 28/12

- F4 : les verrous `eclairage`, `decor`, `assistant` et `trace` sont lus (test ajouté).
- F7 : un seul historique (`History`) pour la scène, les objets, la maison, les sapins, les décors, les sièges et les bibliothèques, conservé après fermeture (`history-keep.js`).
- Import réel d’une photo de salon avec `lfm3-omni-2b` : 148 modèles, 228 éléments, aucune erreur ; 2 poteaux signalés manquants.
- Assistant avec `lfm3-omni-2b` (contexte 8 192) : corrigés le dépassement de contexte, les réglages inventés qui faisaient tout refuser, la capture de contrôle trop lourde, et les sièges existants tournés vers la table à chaque ajout.
- Pas essayé : recherche des éléments manquants (calcul de plusieurs minutes), bouton « Ajouter un plafond » sur un import qui en manque, tests de bout en bout.

Winterlight est une application de bureau qui compose une ambiance de Noël vivante : neige, sapins, guirlandes, cheminée, givre. L'interface est un outil de création de scènes ; la prévisualisation domine toujours, les commandes restent lisibles et calmes. Ce design système sert à construire cette interface, sur macOS, Windows et Linux.

## Esprit et voix

Premium, chaleureux, cinématique, naturel. Éviter le style jouet, les cliparts, les néons et tout effet génératif chargé.

- **Casse** : phrase normale, pas de Title Case, pas de majuscules criées.
- **Boutons** : verbe à l'infinitif, court. « Enregistrer le profil », « Mettre en pause », « Parcourir les scènes ».
- **Messages** : une phrase, concrète, sans exclamation ni emoji. « Profil enregistré. » ; « Le moteur de rendu ne répond plus. Vos réglages sont conservés. »
- **États vides** : dire ce que l'on peut faire. « Choisissez une scène de la bibliothèque pour commencer à décorer votre bureau. »
- **Erreurs** : nommer le problème, rassurer sur ce qui est conservé, proposer une reprise. Ne jamais promettre une capacité système non vérifiée.
- **Noms** : l'application s'écrit « Winterlight ». Les thèmes : « Midnight Pine », « Snowlight », « Système ».

## Fondations visuelles

### Thèmes
Deux thèmes complets, réglés séparément, plus l'option **Système** qui suit l'OS (avec choix manuel possible). **Midnight Pine** (`midnight`, sombre) est le thème par défaut ; **Snowlight** (`snowlight`, clair) est ivoire chaud avec des accents sapin. Appliquer le thème par `data-theme` sur la racine. Ne jamais déduire un thème de l'autre en inversant des valeurs.

### Couleur
- Poser les surfaces dans l'ordre d'élévation : `bg-canvas` → `bg-window` → `surface-1` (panneaux) → `surface-2` (cartes) → `surface-3` (survol) → `surface-selected` (sélection).
- Texte : `text-primary` pour l'essentiel, `text-secondary` pour les descriptions, `text-muted` pour les métadonnées (voir les limites de fond dans Palette), `text-disabled` uniquement avec l'attribut `disabled`.
- L'**or** (`accent-primary`, survol `accent-hover`, pressé `accent-pressed`) signe la marque : un seul bouton principal par vue, valeur d'un curseur, sélection, liens. Le texte posé sur un fond or est `text-on-accent`.
- Les contours de contrôle (champs, cases, pistes) prennent `border-control` ; `border-subtle` et `border-strong` sont décoratifs.
- Les états ont toujours une icône et un mot : `success`, `warning`, `danger`, `info`, avec leurs fonds `*-subtle`.
- Rouge festif : `festive-red` en remplissage, `festive-red-fg` pour du texte ou une icône.
- Les couleurs de scène (`glow-*`, `snow-*`, `fire-*`, `aurora-*`) ne servent qu'à la scène et ne remplacent jamais un token d'interface.
- Le détail des rampes, proportions et contrastes est dans la section Palette.

### Typographie
- **Interface** : `Inter` (`--font-sans`), styles `title-lg`, `title-md`, `title-sm`, `body` (16/24), `ui` (14/20, interface dense), `ui-strong`, `label` (13), `caption` (12).
- **Éditorial** : `Cormorant Garamond` (`--font-display`), styles `display-lg`, `display-md`, `display-sm`. Parcimonieux : un titre éditorial par écran, jamais dans une liste, un champ ou un bouton.
- **Données** : `JetBrains Mono` (`--font-mono`), styles `data` et `data-sm` pour la RAM, les résolutions, les valeurs hexadécimales et les détails d'erreur.
- Hauteur de ligne de 1,4 à 1,55 pour le corps. Les polices sont fournies en fichiers `woff2` (sous-ensemble latin) dans `fonts/`.
- Les fichiers Cormorant Garamond sont légèrement modifiés (licence SIL OFL) : les accents des minuscules, très hauts dans le dessin d'origine, sont rapprochés de leur lettre pour que « forêt » ou « fête » ne paraissent pas détachés en titre. Script reproductible : `tools/fonts/lower-accents.py`.

### Espacement et géométrie
- Base de 4 px : `space-1` (4) à `space-16` (64), avec 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Rayons : `radius-control` 6 (cases, jauges), `radius-field` 10 (champs, boutons, menus), `radius-card` 14 (cartes, Toast), `radius-panel` 18 (panneaux, Sheet), `radius-dialog` 24 (Dialog), `radius-pill` (interrupteur, pastilles).
- Bordures fines d'1 px, ombres diffuses et courtes (`shadow-sm` à `shadow-lg`) ; pas de glassmorphism partout. En Midnight Pine, la scène active peut recevoir `shadow-glow`, un halo or très doux.
- Cibles cliquables denses : 32 px minimum (`target-min`).

### Mise en page
Navigation latérale : Vue d'ensemble, Scènes, Éditeur, Décorations, Effets, Écrans, Performances, Démarrage, Veille, Paramètres. Barre latérale `sidebar-width` (224–248 px), inspecteur `inspector-width` (280–340 px), zone de travail flexible. L'éditeur place le canvas de scène au centre, la liste des couches (`LayerRow`) à gauche et l'inspecteur (`PropertyInspector`) à droite. Le tableau de bord montre la scène active, les commandes de lecture, le profil (`ProfileSwitcher`) et les jauges (`PerformanceMeter`).

### Mouvement
Contrôles : `duration-control` (120–180 ms) ; panneaux, menus, dialogues : `duration-panel` (180–240 ms) ; courbe `ease-standard`. Aucune animation décorative obligatoire. Respecter « réduire les animations » de l'OS : durées à 0 ms et animations d'ambiance suspendues. Pas de clignotement rapide ; les effets lumineux restent doux, configurables et désactivables. Les animations d'ambiance de la scène ne déclenchent jamais d'animation des commandes.

### États des composants
Chaque composant définit au besoin : repos, survol, pressé, focus clavier, désactivé, chargement, destructif. Le **focus clavier** est un anneau plein de 2 px, décalé de 2 px, couleur `focus` : au moins 3:1 sur toutes les surfaces des deux thèmes. Ne jamais le retirer.

## Iconographie
Pictogrammes au trait : grille 24 px, trait de 1,5 px, extrémités et jointures arrondies, couleur `currentColor`, affichés à 16 ou 18 px. Les composants embarquent leur propre jeu minimal (lecture, pause, œil, verrou, flocon, sapin, flamme, étoile, écran, etc.), à remplacer par un jeu complet de même style quand il existera. Pas d'emoji comme icône. Une icône seule porte toujours un nom accessible (`IconButton` exige `label`).

## Logo
Symbole : un sapin vert profond à étagères courbes, un filet or, une étoile à quatre branches et une ligne de neige. Fichiers dans `assets/Logos/` : `winterlight-tree.png` (visuel de référence fourni) et `winterlight-mark.svg` (symbole vectoriel simplifié, base éditable, lisible de 16 à 512 px). Le master d'un logo final reste vectoriel.

- Sur fond sombre comme sur fond clair, placer le symbole sur une surface qui garde son contraste : `bg-canvas`, `bg-window` ou `snow-white`.
- Réserver autour du symbole un vide au moins égal à la largeur de l'étoile.
- Ne pas étirer, recolorer hors des tokens `logo-*`, ajouter d'effet ou placer le symbole sur une photo sans voile.
- L'icône d'application (macOS, Windows, Linux) se décline du SVG, jamais du PNG.

## Composants
Chaque composant a un aperçu actif et ses règles d'usage. Familles : actions (`Button`, `IconButton`), formulaires (`Toggle`, `Checkbox`, `Radio`, `Select`, `Slider`, `NumberField`, `ColorPicker`), navigation (`Tabs`, `Menu`, `ContextMenu`, `ProfileSwitcher`), superpositions (`Tooltip`, `Dialog`, `Sheet`, `Toast`), états (`EmptyState`, `ErrorState`, `Progress`), scène (`SceneCard`, `LayerRow`, `PropertyInspector`, `PerformanceMeter`, `DisplayCard`). Les composants lisent uniquement les tokens ; aucune couleur en dur.

## Accessibilité
- Clavier complet, focus visible, libellé accessible sur chaque contrôle, cibles confortables.
- Contraste : 4,5:1 pour le texte, 3:1 pour contours de contrôle, focus et icônes porteuses de sens, dans les deux thèmes.
- Aucune information transmise par la seule couleur : icône et mot, état coché ou sélectionné en plus de la teinte.
- Réduction des animations respectée ; aucun effet clignotant rapide.
- L'interface ne vole jamais le focus et reste utilisable sans la scène.

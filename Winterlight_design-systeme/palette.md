# Palette

Winterlight n'a que quelques teintes, tenues sombres et chaudes : le **pin** (structure), l'**or** (signature), le **givre** (froid), la **baie** et la **braise** (fête et chaleur), la **sauge** (neutres). Les surfaces et les textes viennent du pin et de la sauge ; les autres teintes sont des accents rares.

## Proportions

- Surfaces et texte : environ 90 % de l'écran, uniquement `bg-*`, `surface-*`, `text-*` et `border-*`.
- Or (`accent-primary`) : au plus 10 %. Un seul bouton `primary` par vue, la valeur des curseurs, la sélection, les liens.
- Givre (`accent-cool`) : informations et états actifs discrets.
- Baie (`festive-red`) et braise (`ember`) : moins de 2 %. Pastille « Favori », ruban, charge élevée.
- Les lumières de scène (`glow-*`, `fire-*`, `aurora-*`, `snow-*`) ne se voient que dans la zone de scène et ses vignettes.

## Rampes

Chaque rampe va de l'échelon 50 (le plus clair) au 950 (le plus sombre). Les valeurs des tokens sémantiques ci-dessous en sont tirées : ne pas inventer d'échelon intermédiaire.

| Rampe | 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `pine` | `#F1F6F2` | `#DCE8DF` | `#B9CFC3` | `#8FAE9F` | `#66877A` | `#45675A` | `#244F40` | `#1D4438` | `#16372E` | `#0B211C` | `#071713` |
| `gold` | `#FBF6E8` | `#F5EBCF` | `#EEDCAB` | `#E8CA8A` | `#D9B66E` | `#B28A45` | `#87652C` | `#6F5124` | `#573F1C` | `#3B2A12` | `#231809` |
| `frost` | `#EEF6F8` | `#D8EAEE` | `#B5D7DE` | `#8DBCC5` | `#6AA3AF` | `#4C8996` | `#39727D` | `#2A5A64` | `#1D434B` | `#112C32` | `#0A1B1F` |
| `berry` | `#FBEEEE` | `#F5D8DA` | `#EBB5B8` | `#E8959A` | `#C96870` | `#A84B50` | `#963C43` | `#7C2F36` | `#5E242A` | `#3F171C` | `#260C10` |
| `ember` | `#FCEFE3` | `#F8DCC3` | `#F3C49C` | `#EEA574` | `#E88B4D` | `#CC6E31` | `#A94E20` | `#863B18` | `#632B12` | `#411C0C` | `#281008` |
| `sage` | `#FAFAF6` | `#F3F4EF` | `#E6EAE2` | `#D8DED6` | `#C2CEC5` | `#AEBBB0` | `#91A49A` | `#66776C` | `#43564B` | `#17251F` | `#0E1612` |

Repères : `pine-950` = `bg-canvas`, `pine-900` = `bg-window`, `pine-800` = `surface-2`, `pine-700` = `surface-3`, `pine-600` = `surface-selected` en Midnight Pine ; `gold-400` = `accent-primary`, `gold-300` = `accent-hover`, `gold-500` = `accent-pressed` en Midnight Pine ; `gold-600`, `gold-700`, `gold-800` jouent ces rôles en Snowlight.

## Thèmes

**Midnight Pine** (sombre, par défaut) : verts profonds superposés, de `bg-canvas` (le plus bas) à `surface-selected` (le plus haut) ; l'élévation se lit par un fond plus clair, pas par une ombre. **Snowlight** (clair) : ivoire chaud, `surface-1` blanc, gris-verts froids et accents sapin ; l'or y est assombri (`#87652C`) pour rester lisible. Snowlight n'est pas l'inversion de Midnight Pine : les deux jeux sont réglés séparément.

## Paires validées

Rapports de contraste WCAG 2 mesurés sur les valeurs des tokens. Texte : 4,5:1 minimum ; contour de contrôle, focus et icône porteuse de sens : 3:1.

| Premier plan | Fond | Midnight Pine | Snowlight | Seuil |
|---|---|---|---|---|
| `text-primary` | `bg-canvas` | 16,5:1 ✓ | 14,4:1 ✓ | 4,5:1 |
| `text-primary` | `surface-1` | 13,5:1 ✓ | 15,9:1 ✓ | 4,5:1 |
| `text-primary` | `surface-selected` | 8,3:1 ✓ | 12,6:1 ✓ | 4,5:1 |
| `text-secondary` | `surface-2` | 8,0:1 ✓ | 7,0:1 ✓ | 4,5:1 |
| `text-secondary` | `surface-selected` | 5,7:1 ✓ | 6,2:1 ✓ | 4,5:1 |
| `text-muted` | `bg-window` | 7,8:1 ✓ | 5,5:1 ✓ | 4,5:1 |
| `text-muted` | `surface-3` | 5,0:1 ✓ | 4,7:1 ✓ | 4,5:1 |
| `accent-primary` | `bg-window` | 8,7:1 ✓ | 5,1:1 ✓ | 4,5:1 |
| `accent-primary` | `surface-2` | 6,7:1 ✓ | 4,7:1 ✓ | 4,5:1 |
| `text-on-accent` | `accent-primary` | 9,5:1 ✓ | 5,1:1 ✓ | 4,5:1 |
| `text-on-accent` | `accent-hover` | 11,6:1 ✓ | 7,0:1 ✓ | 4,5:1 |
| `accent-cool` | `surface-1` | 7,3:1 ✓ | 5,4:1 ✓ | 4,5:1 |
| `ember` | `surface-2` | 5,1:1 ✓ | 4,9:1 ✓ | 4,5:1 |
| `festive-red-fg` | `surface-2` | 5,7:1 ✓ | 6,2:1 ✓ | 4,5:1 |
| `success` | `surface-2` | 6,4:1 ✓ | 4,9:1 ✓ | 4,5:1 |
| `warning` | `surface-2` | 7,9:1 ✓ | 5,3:1 ✓ | 4,5:1 |
| `danger` | `surface-2` | 5,4:1 ✓ | 6,1:1 ✓ | 4,5:1 |
| `info` | `surface-2` | 7,0:1 ✓ | 5,4:1 ✓ | 4,5:1 |
| `text-on-danger` | `danger` | 7,6:1 ✓ | 6,9:1 ✓ | 4,5:1 |
| `success` | `success-subtle` | 5,2:1 ✓ | 4,7:1 ✓ | 4,5:1 |
| `warning` | `warning-subtle` | 6,7:1 ✓ | 5,1:1 ✓ | 4,5:1 |
| `danger` | `danger-subtle` | 5,3:1 ✓ | 5,7:1 ✓ | 4,5:1 |
| `info` | `info-subtle` | 5,7:1 ✓ | 5,2:1 ✓ | 4,5:1 |
| `border-control` | `surface-1` | 5,3:1 ✓ | 4,2:1 ✓ | 3:1 |
| `border-control` | `surface-3` | 3,8:1 ✓ | 3,5:1 ✓ | 3:1 |
| `focus` | `bg-canvas` | 12,6:1 ✓ | 6,2:1 ✓ | 3:1 |
| `focus` | `surface-selected` | 6,3:1 ✓ | 5,4:1 ✓ | 3:1 |
| `festive-red` | `surface-1` | 2,7:1 ✗ | 6,9:1 ✓ | 3:1 |

`festive-red` en Midnight Pine manque 3:1 sur `surface-1` : c'est un remplissage, jamais un texte ni une icône seule. Pour du texte ou une icône rouge festif, `festive-red-fg`.

## Limites de fond

- `text-muted` en Midnight Pine : de `bg-canvas` à `surface-3`. Sur `surface-selected`, `text-secondary`.
- `accent-primary`, `accent-cool` et `ember` en texte : de `bg-canvas` à `surface-2`. Sur `surface-3` ou `surface-selected`, passer en `text-primary` et garder la couleur pour un filet ou un remplissage.
- Les fonds `*-subtle` se posent sur `surface-1` ou `bg-window` ; le texte dessus prend la couleur d'état.

## États

| État | Texte et icône | Fond doux | Mot associé |
|---|---|---|---|
| success | `success` | `success-subtle` | Réussi |
| warning | `warning` | `warning-subtle` | Attention |
| danger | `danger` | `danger-subtle` | Erreur |
| info | `info` | `info-subtle` | Information |

Un état ne se lit jamais par la couleur seule : toujours une icône **et** un mot (« Normal », « Élevé », « Critique » sur `PerformanceMeter`). Ce jeu n'est pas une variante pour daltonisme : succès et erreur y ont une luminosité voisine, d'où l'obligation de l'icône et du mot.

## Lumières de scène

| Token | Valeur | Rôle |
|---|---|---|
| `glow-warm` | `#FFD9A0` | Blanc chaud des guirlandes fixes. |
| `glow-amber` | `#F5A94A` | Ambre des guirlandes et bougies. |
| `glow-gold` | `#F0C06C` | Or lumineux de l'étoile et des reflets. |
| `glow-ice` | `#BFE6F2` | Blanc glacé des guirlandes froides. |
| `glow-ruby` | `#D9575F` | Rouge rubis des guirlandes. |
| `glow-emerald` | `#4FBF8A` | Vert émeraude des guirlandes. |
| `snow-white` | `#F4F8FB` | Flocons et neige accumulée. |
| `snow-shade` | `#B9C9D6` | Ombre bleutée de la neige. |
| `fire-core` | `#FFC857` | Cœur de flamme. |
| `fire-mid` | `#F28A3B` | Corps de flamme. |
| `fire-edge` | `#C2442B` | Bord de flamme et braises. |
| `aurora-green` | `#5ED6A0` | Aurore boréale, bande verte. |
| `aurora-teal` | `#4FB5C2` | Aurore boréale, bande turquoise. |

Ces couleurs appartiennent au rendu de scène et au `ColorPicker`. Elles ne remplacent jamais un token d'interface et ne baissent jamais le contraste des commandes posées sur la scène.

## Couleurs du logo

Les tokens `logo-*` reprennent les dégradés du symbole vectoriel (`pine` et `gold`, ligne de neige `logo-snow`). Ils servent à redessiner ou exporter le symbole, pas à colorer l'interface.

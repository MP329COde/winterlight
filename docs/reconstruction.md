# Reconstruire un bâtiment d'après une photo

État au 23 décembre 2026. Contraintes : seul un modèle avec vision est exigé de l'utilisateur, et tout doit
fonctionner sur Windows, macOS et Linux.

## Ce qui est en place

| Étape | Code | Ce qui a été vérifié |
|---|---|---|
| Détection des bords | `src/ai/segments.js` | tests unitaires ; photos 1, 2 et 3 |
| Perspective (focale, angle, horizon) | `src/ai/perspective.js` | test unitaire ; photos 1, 2 et 3, en moins de 0,4 s |
| Deux plans de façade orientés | `src/ai/scene-frame.js` | photo 1 |
| Murs, toits, balcons, escaliers | `src/ai/reconstruct.js` | photo 1 |
| Textures dessinées de zéro | `src/ai/texture-forge.js` | photo 1 |
| Export 3D sans Blender | `src/ai/mesh-glb.js` | chargé par l'éditeur (essai 107) |
| Décomposition sans modèle (outil `decompose`) | `src/ai/decompose.js` | test unitaire ; photos 1, 2 et 3 hors éditeur |

`decompose` n'a pas encore été appelé par un modèle dans l'éditeur.

## Défauts constatés sur la photo 1

- Les réponses du modèle varient d'un essai à l'autre : le bardage noir de gauche est parfois rendu en bois.
- Certaines guirlandes tracées par le modèle forment des traits ou des boucles qui n'existent pas.
- Le bas des terrasses et des escaliers est partiellement noyé dans la neige.
- Les murs sont deux plans : les décrochés (porche, avancées) ne sont pas en volume.
- L'arrière et les côtés invisibles ne sont pas reconstruits.
- Les textures n'ont pas été comparées à la photo de façon chiffrée.

Les photos 2 et 3 n'ont pas été reconstruites : seuls la perspective et les indices y ont été testés.

## Piste A : avec le modèle de vision

Le modèle nomme et délimite ; le code mesure et construit.

- **Fiable** dans nos essais : contours des toits, des vitres, des poutres, des terrasses, liste des objets.
- **Peu fiable** : liste complète des corps de bâtiment, lignes parallèles (inventées), retouches libres
  après coup (il déplaçait la maison ; la scène est maintenant verrouillée).

## Piste B : sans aucune IA

| Élément | Le code seul y arrive-t-il ? |
|---|---|
| Caméra, angle, horizon | oui, sur les trois photos |
| Grandes vitres éclairées | en partie : reflets et lampes pris pour des vitres |
| Guirlandes et ampoules | oui sur la photo 1, à relier en tracés |
| Neige | zones claires seulement, sans distinguer toit et sol |
| Nommer toit, porte, escalier, objets | non |
| Photo de jour | non testé ; la détection des vitres repose sur leur lumière chaude |

Sans IA, la voie réaliste est un **atelier de tracé** dans l'éditeur : l'utilisateur clique les coins d'un
toit ou d'une vitre sur la photo, et le code fait le reste avec la perspective déjà calculée. C'est la
méthode de [Façade (Debevec, 1996)](https://people.eecs.berkeley.edu/~malik/papers/debevecTM96.pdf) et de
SketchUp Match Photo.

## Technologies examinées

| Technologie | Rôle | Licence | Verdict |
|---|---|---|---|
| [manifold-3d](https://npmjs.com/package/manifold-3d) | découpes dans les murs (WASM) | Apache-2.0 | à intégrer pour les ouvertures en creux |
| [earcut](https://github.com/mapbox/earcut) | triangulation | ISC | inutile : three.js la fournit |
| [COLMAP](https://colmap.org/) | reconstruction depuis plusieurs photos, sans IA | BSD | à envisager si l'utilisateur fournit beaucoup de photos ; logiciel à part |
| [Meshroom](https://www.3dmag.com/3d-scanners/free-photogrammetry-software-worth-using-2026/) | idem | MPL-2.0 | écarté : carte NVIDIA, pas de macOS |
| OpenMVS, OpenDroneMap | idem | AGPL | écartés : licence |
| [fSpy](https://github.com/stuffmatic/fSpy) | calage de caméra à la main | GPL-3 | ne pas intégrer ; la méthode est réécrite chez nous |
| [Squelette droit CGAL](https://www.cgal.org/license.html) | toits depuis un plan au sol | GPL | écarté : licence |
| [line-segment-detector](https://npmjs.com/package/line-segment-detector) | détection de bords | AGPL | écarté ; détection réécrite |
| MoGe, SAM 3, image vers 3D | profondeur, masques, maillages | variables | écartés : un modèle en plus |

Les licences sont tirées de recherches en ligne : à relire dans chaque dépôt avant d'ajouter une dépendance.

## Proposition, par ordre

1. **Atelier de tracé** : retoucher à la souris ce que le modèle a mal vu, et tout tracer sans modèle.
2. **Contrôle chiffré** : comparer les bords du rendu à ceux de la photo, pièce par pièce, et corriger.
3. **Volumes en relief** : porches et avancées sur leurs propres plans, avec manifold-3d pour les creux.
4. **Guirlandes d'après les ampoules détectées** plutôt que d'après le tracé du modèle.
5. **Plusieurs photos** d'un même bâtiment, pour l'arrière et les côtés.

## Atelier de tracé (onglet « Tracé photo »)

On ouvre une photo, on trace ou on fait proposer les éléments, on corrige à la souris, puis
**Construire** bâtit la scène `atelier-trace` et affiche la comparaison (côte à côte, curseur,
superposition). La scène ouverte auparavant n'est pas modifiée.

- **Repères sans IA** : lignes de fuite et zones chaudes (vitres probables).
- **Détecter / Toit (modèle)** : questions posées au modèle à vision configuré.
- **Détourer (SAM 3)** : bouton présent seulement si l'outil est installé.

### SAM 3, facultatif (Mac Apple Silicon)

Installé hors du dépôt, sous la licence SAM de Meta. `WINTERLIGHT_SAM3` désigne le dossier
(par défaut `~/dev/winterlight-labs/sam3`) :

```sh
uv venv -p 3.13 .venv
uv pip install -p .venv/bin/python sam3-mlx mlx-vlm huggingface_hub pillow
.venv/bin/python -c "from huggingface_hub import snapshot_download as d; d('mlx-community/sam3-8bit', local_dir='weights')"
```

### Ce que la reconstruction sait faire

- **Extérieur** : perspective lue sur la photo ; terrasses et escaliers avancés à la distance donnée
  par leur pied sur la neige ; pignons et verrières en pointe ; pièces derrière les vitres
  (`src/props-room.js`) ; lac au contour exact ; neige sur les toits ; couronnes ; lumière chaude
  répandue devant les baies ; ciel d'heure bleue.
- **Intérieur** (détecté quand des meubles occupent l'image, `src/ai/interior.js`) : angle de la
  caméra par rapport aux murs lu sur les points de fuite, mur vitré, plancher, plafond, poutres,
  paysage derrière les vitres, mezzanine, escalier, cuisine avec îlot, suspensions, meubles.

### Sans IA ou avec IA

**Sans IA, le résultat est moins bon et moins approfondi.** La « Baguette » (`src/ai/wand.js`), le
tracé, les repères et la construction n'utilisent aucun modèle ; la case « Je n'utilise pas l'IA »
masque les boutons qui en appellent un et affiche cet avertissement. Seuls les éléments tracés à la
main sont construits : couleurs, matières et formes fines sont moins fidèles.

Avec l'IA, « Détourer (SAM 3) » et « Détecter (modèle) » produisent les mêmes formes, qu'on peut
corriger et mélanger. « Tout avec l'IA » enchaîne les deux : les contours de SAM priment, le modèle à
vision ajoute ce qui manque.

### Matières, comparaison et lumière

- Les murs, planchers, pierres et neige reconstruits reçoivent des photos libres (CC0, Poly Haven et
  ambientCG, `src/assets/pbr/`), teintées à la couleur relevée (`namedMaterial`, `src/pbr-assets.js`).
- La vue « Écarts » superpose au cliché une carte des différences (rouge : rendu plus clair, bleu :
  plus sombre) et donne une note de ressemblance (`src/ai/compare.js`). La note est un repère pour
  comparer deux essais, pas une mesure de beauté.
- Quand la luminosité du rendu s'écarte de plus de 12 % de la photo, l'exposition est réajustée.

### Composants tiers

| Composant | Rôle | Licence |
|---|---|---|
| `@dgreenheck/ez-tree` | bouleaux, pins, arbres nus (`src/editor/trace-trees.js`) | MIT |
| `three-fenestra` | vitres « photo » en option (`src/props-fenestra.js`), atlas tiré de son jeu de départ | MIT |
| Material Maker 1.8 | motifs de parquet et de pierre (`src/ai/texture-skins.js`) | MIT |

L'origine des images d'intérieur de `three-fenestra` n'est pas documentée ; elles ne sont pas la vue
par défaut.

Limites connues : garde-corps, terrasses et entrées simplifiés ; sapins extérieurs trop uniformes ;
cuisine peu lisible ; ailes d'un bâtiment rendues presque plates ; bardage noir réchauffé par l'éclairage ;
la Baguette demande souvent des retouches ; un intérieur à baies à droite n'est pas pivoté.

## Tracé automatique et profondeur

À l'ouverture d'une photo sans tracé enregistré, `src/ai/auto-trace.js` trace seul, sans aucun modèle (bouton « Tracé auto » pour le relancer). Dehors : corps de bâtiment, toit lu sur les arêtes, baies, terrasse, guirlandes, sapins, lac. Dedans : baies et sapin seulement ; les meubles restent à poser à la main, ou avec l'IA. Sur les quatre photos d'essai, le résultat reste nettement en dessous de la détection par SAM 3 : ailes et volumes secondaires absents, lac parfois manqué.

`tools/ai/depth.mjs` est facultatif : si `~/dev/winterlight-labs/depth/depth.mjs` existe (ou `WINTERLIGHT_DEPTH`), Depth Anything 3 Small (Apache-2.0, sur processeur, environ 1 s) mesure la distance des meubles d'un intérieur. Sans lui, la distance vient du sol.

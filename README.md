<p align="center"><img src="site/media/mark.svg" width="72" alt=""></p>

<h1 align="center">Winterlight</h1>

<p align="center"><strong>Fonds d’écran animés d’hiver, photoréalistes et personnalisables, pour macOS, Windows et Linux.</strong><br>
Le feu crépite, la neige tombe, le sapin scintille : derrière vos icônes, en économiseur d’écran ou sur la télévision du salon.</p>

<p align="center">
  <a href="https://mp329code.github.io/winterlight-releases/">Site</a> ·
  <a href="https://github.com/MP329COde/winterlight-releases/releases/latest">Télécharger</a> ·
  <a href="https://mp329code.github.io/winterlight-releases/demo/">Essayer en ligne</a> ·
  <a href="https://mp329code.github.io/winterlight-releases/developpeurs.html">Développeurs</a> ·
  <a href="LICENSE">Licence</a>
</p>

![Cheminée d’hiver, rendue par Winterlight](site/media/hero.webp)

## Sommaire

1. [En bref](#en-bref)
2. [Aperçu](#aperçu)
3. [Fonctionnalités](#fonctionnalités)
4. [Scènes](#scènes)
5. [Installer l’application](#installer-lapplication)
6. [Démarrer en développement](#démarrer-en-développement)
7. [Architecture](#architecture)
8. [Rendu](#rendu)
9. [Précalcul des boucles](#précalcul-des-boucles)
10. [Créer des scènes](#créer-des-scènes)
11. [Partage par fichier](#partage-par-fichier)
12. [Intégration au système](#intégration-au-système)
13. [Performances et ressources](#performances-et-ressources)
14. [Langues et accessibilité](#langues-et-accessibilité)
15. [Tests](#tests)
16. [Publier une version](#publier-une-version)
17. [Site web](#site-web)
18. [Dépannage](#dépannage)
19. [Limites connues](#limites-connues)
20. [Licence](#licence)

## En bref

| | |
| --- | --- |
| **Ce que c’est** | Une application de bureau qui affiche des scènes d’hiver animées en fond d’écran, en économiseur ou en plein écran. |
| **Scènes** | 5 ambiances (cheminée, forêt, sapin, nuit, chalet), 16 décors reconstruits en 3D et 64 fonds composés, soit 85 fonds au catalogue. |
| **Rendu** | Boucles photographiques précalculées en 2560 × 1440, ou rendu temps réel Three.js dès qu’on personnalise. |
| **Systèmes** | macOS 11+ (universel), Windows 10 / 11, Linux (X11, Wayland avec `wlr-layer-shell`). |
| **Technologies** | [Tauri 2](https://tauri.app) (Rust) pour l’intégration au bureau, [three.js](https://threejs.org) et [Vite](https://vite.dev) pour le moteur et l’interface. |
| **Confidentialité** | Ni compte, ni publicité, ni mesure d’audience. Seuls la recherche de mise à jour et le téléchargement des fonds contactent GitHub. |
| **Licence** | PolyForm Noncommercial 1.0.0 : utilisable, modifiable et réutilisable sans but lucratif ; vente et usage commercial interdits ([LICENSE](LICENSE)). |

## Aperçu

Captures de l’application réelle, sans retouche (`site/media/app/`).

| Vue d’ensemble | Scènes |
| --- | --- |
| ![Vue d’ensemble](site/media/app/accueil.webp) | ![Scènes et rotation des favoris](site/media/app/scenes.webp) |
| **Personnalisation** | **Éditeur de scènes** |
| ![Personnalisation](site/media/app/personnalisation.webp) | ![Éditeur](site/media/app/editor-scene.webp) |

Variantes rendues par le moteur avec des réglages différents (`site/media/perso/`) :

| Guirlandes et décorations | Ciel | Étalonnage |
| --- | --- | --- |
| ![Sapin classique](site/media/perso/tree-warm.webp) | ![Forêt de nuit](site/media/perso/forest-night.webp) | ![Cheminée naturelle](site/media/perso/fire-natural.webp) |
| ![Sapin multicolore](site/media/perso/tree-multi.webp) | ![Forêt sous l’aurore](site/media/perso/forest-aurora.webp) | ![Cheminée givrée](site/media/perso/fire-frost.webp) |

## Fonctionnalités

### Pour tout le monde

- **Réglages faciles** : aperçu épinglé, annuler/rétablir et retour à la valeur d’origine, recherche, clic sur un objet de la scène, raccourcis clavier (globaux en option sur le bureau).
- **Ambiance vivante** (facultative, désactivée par défaut) : heure réelle, fondu entre scènes, traîneau, renne, étoile filante, horloge, enregistrements et musiques.
- **Fond animé sous les icônes**, sur un ou plusieurs écrans, y compris ceux branchés plus tard, avec une scène différente par écran si on le souhaite (`wallpaperScenes`).
- **Économiseur d’écran** après une inactivité choisie, avec un travelling lent et une horloge discrète qui se déplace pour ménager l’écran.
- **Démo web et télé** : les scènes précalculées se téléchargent à l’avance, puis se lancent d’un appui, même sans connexion (bouton « Scènes à télécharger », `src/loop-downloads.js`).
- **Mode présentation** : plein écran sans interface, pour une télévision ou un écran secondaire.
- **Image fixe** : une image de la scène devient le fond du système, et le fond d’origine revient à la désactivation. Sous Windows, l’image de l’écran verrouillé est distincte et n’est pas modifiée.
- **Rotation des favoris** : un fond différent chaque heure ou chaque jour, de façon déterministe (même heure, même fond).
- **Personnalisation** : prénom écrit à la main sur l’étiquette d’un cadeau, photo dans le tableau au mur ou dans un cadre posé sur la cheminée. La photo est réduite à 1 280 px, se recadre (zoom et position : `framePhotoZoom`, `framePhotoX`, `framePhotoY`) et reste sur l’appareil.
- **Studio de lumière** (page Éclairage) : dix ambiances en un clic, puis puissance, température, couleur et animation de chaque famille de lumières (ambiante, lune, feu, bougies, lampes, guirlandes, fenêtres), direction et hauteur de la lune, douceur et profondeur des ombres, halo. Jusqu’à six lampes personnelles par scène, posées d’un clic dans l’aperçu (`lightRig`, `src/light-rig.js`). Un éclairage modifié passe la scène en temps réel.
- **Réglages fins** : chaque modèle du décor expose ses paramètres (couleur et joint des murs, taille des motifs, brillance, nombre, teintes) dans la page Personnalisation, en mode Avancé (`decorOverrides`).
- **Éditeur en trois modes** : Simple (placer, déplacer, supprimer), Avancé (rotation précise, ambiance, caméra du précalcul) et Expert (paramètres bruts, export JSON). Chaque sapin de base de la forêt se sélectionne seul.
- **Recommandations** : après une mise à jour, les modèles nouveaux proches de ceux que vous utilisez le plus sont proposés (`src/recommend.js`, données locales uniquement).
- **Page « Créer »** (0.5.0) : composer une scène directement dans l’application, sans outil de développement. Palette de dix éléments, réglages générés pour chaque élément, ateliers de modèles enregistrés localement, annuler/rétablir, dispersion, réglages de scène (caméra, ciel, neige, vent, brume), aperçu en direct sur le fond et enregistrement dans la bibliothèque locale (application de bureau).
- **Personnaliser chaque page** (0.5.0) : afficher ou masquer les blocs, les réordonner, densité, couleur d’accent, page de départ, réinitialisation, export et import JSON. Tout reste sur l’appareil (`winterlight.layout.v1`).
- **Un profil par moniteur** (0.5.0) : ambiance, qualité, luminosité, images par seconde, résolution, particules, pause et rotation propres à chaque écran, copiables vers les autres. Les limites batterie et mémoire s’appliquent toujours par-dessus. Stockage local (`winterlight.screens.v1`), transmis aux fonds par la synchronisation native.
- **Plusieurs écrans** : dupliquer la scène, l'étendre en panorama sur tous les écrans choisis, ou une scène par écran (`wallpaperLayout`).
- **Catalogue de modèles** dans l'éditeur : plus de 1 800 modèles prêts à poser (formes déclinées en finitions), en 18 catégories, dont des arbres d’hiver (chêne, bouleau, saule, pommier, sorbier, houx, pin…), avec vignettes et recherche.
- **Avant / après** dans l'éditeur : maintenir la touche B pour voir l'état enregistré.
- **Faune** : chat, chien ou lapin près du feu, hibou ou rouge-gorge à la fenêtre, renard en forêt (`pet`, `windowBird`, `wildlife`).
- **Neige** : accumulation progressive (`snowAccumulation`, `snowDepthMax`) et styles de flocons (`snowStyle`). Paillettes, lumière diffusée sous la surface et voile rasant sont calculés pour chaque lumière, ombres comprises ; les flocons se posent sur les toits et les objets ajoutés.
- **Préréglages** : une ambiance enregistrée sous un nom, réappliquée d’un clic, exportée ou importée en fichier JSON (`src/presets.js`). Ni la scène, ni les écrans, ni le prénom ou la photo ne voyagent avec elle.
- **Chocolat chaud** : la tasse fume puis refroidit comme une vraie (une tasse fraîche toutes les 45 minutes), reste toujours fumante, ou n’a pas de vapeur.
- **Sol et murs** : 17 sols (parquet à lames, à chevrons, Versailles ou à damier, damier de marbre, tomettes, ardoise, dallage, marbre, béton ciré, moquette, carreaux de ciment) et 22 revêtements muraux (badigeon, rayures, toile de Jouy, tartan, flocons, sapins, brique, brique peinte, rondins, lambris, pierre sèche, velours, enduit ciré, béton), avec teinte, taille du motif et brillance (`floorModel`, `wallModel`).
- **Bougies qui se consument** au fil de la journée (option `candleBurn`) : pleines à 6 h, au quart de leur hauteur à minuit.
- **Mode Simple / Avancé** (`uiMode`) : le mode Simple masque l’étalonnage, les performances et les limites du bureau.
- **Page Décor** : guirlandes tracées dans l’aperçu, 18 préréglages, treize essences végétales, quatorze décors, douze formes d’ampoules ; chaque élément d’une scène se règle, s’ajoute, se masque, se déplace ou se recolore (avec ou sans texture) sans éditeur ; guirlandes sur le sapin et la cheminée.
- **Guirlandes** : 10 palettes (dont sucre d’orge, glace, rétro) ou jusqu’à six couleurs personnelles réparties ampoule par ampoule (`lightColor: 'custom'`, `lightCustomColors`).
- **Cadeaux** : jusqu’à 40 paquets (`giftModel.count`), motif de papier (`paperStyle`) et nœuds bouffants (`bows`).
- **Avertissement de surconsommation** : si la cadence reste sous 60 % de la cible plus de 8 s, ou si la mémoire mesurée dépasse la limite, une bannière nomme le réglage le plus coûteux et propose de le baisser d’un cran.
- **Lumière de la pièce** : intensité (`roomLight`) et teinte froide à chaude (`roomLightTint`), sans toucher au feu, aux bougies ni aux guirlandes.
- **Économiseur d’écran** : horloge (`screensaverClock`), mouvement lent (`screensaverDrift`, partagé avec le mode Présentation), scène actuelle, favorite ou au hasard (`screensaverScene`).
- **Mises à jour** : fréquence (`updateFrequency` : démarrage, quotidienne, deux fois par jour, horaire, jamais), installation automatique (`updateAutoInstall`) et canal bêta (`updateChannel`). Une étiquette `vX.Y.Z-beta.N` publie une préversion ; le job `beta-feed` recopie chaque `latest.json` dans la Release `beta` du dépôt du code.
- **Éditeur** : noms automatiques en français (« Sapin 3 »), libellés traduits pour chaque valeur, caméra du précalcul en 3D (cadre 16:9) déplaçable à la main.
- **Réglages de scène** : modèle de sapin (72 silhouettes), suspensions, guirlande et cimier du sapin, guirlande de cheminée, couleur et animation des guirlandes, palette des décorations, ciel (nuit, heure bleue, crépuscule), aurore, nuages, brume, neige, vent, feu, cheminée et accessoires.
- **Décors vivants** (rendu temps réel) : ampoules et halos, flammes et étincelles, fumée et vapeur, givre scintillant, neige soufflée, gouttes de glace, étoiles filantes, poussière dorée ; animaux qui clignent des yeux, s’étirent ou picorent ; objets qui se balancent au vent, tambour qui roule, oiseau au nichoir, puits dont le seau oscille, train fumant, boule à neige et cheval à bascule. Dans l’éditeur, les formes simples et les modèles 3D peuvent recevoir un mouvement (rotation, flottement, balancement, pulsation), les lumières un vacillement ou une pulsation ; les animations contenues dans un fichier glTF sont jouées.
- **Réglages d’image** : ambiances prédéfinies (naturelle, cinéma, chaleureuse, givrée, pellicule ancienne), exposition, température de couleur, contraste, saturation, vignettage, grain, profondeur de champ.
- **Pauses automatiques** : sur batterie, en plein écran, en cas de chaleur ou de forte charge du processeur, avec un budget mémoire.
- **Ambiance sonore** facultative : feu, vent, forêt (sons synthétiques, jamais lancés sans action de votre part).
- **Partage par fichier** : exporter une création et importer celles qu’on reçoit, sans compte.
- **Mises à jour signées**, vérifiées au plus une fois par jour.

### Pour les créateurs et développeurs

- **Scènes en données** : un fichier JSON validé décrit une scène (sapins, cadeaux, bougies, lumières, formes, modèles glTF, traces dans la neige…).
- **Éditeur visuel** sur le moteur de l’application, avec ateliers de sapins et de décors.
- **Précalcul** reproductible des boucles vidéo, incrémental, en local ou en CI.
- **Outils en ligne de commande** pour créer, précalculer, publier et installer des créations.

## Scènes

| Ambiances | Décors d’hiver (compositions 3D) |
| --- | --- |
| Cheminée d’hiver · Forêt enchantée · Au pied du sapin · Nuit d’hiver · Chalet | Refuge dans la forêt · Balcon au crépuscule · Jardin d’hiver vitré · Grand salon alpin · Chalet illuminé · Sentier des lanternes · Village de Noël · Salon au coin du feu · Terrasse panoramique · Refuge au bord du lac · Table de fête · Chambre sous les combles · Salon face aux sapins · Balcon des sommets · Porche des guirlandes · Chalet sous les étoiles |

Les seize décors sont des **interprétations procédurales en 3D** de seize images de référence (`fond_image/`) : bâtiments, toitures enneigées, fenêtres, garde-corps, mobilier, vaisselle, textiles et éclairages sont modélisés en volume. Aucune image n’est plaquée en fond, et aucune n’est incluse dans l’application.

### Fonds de Noël composés en données

64 fonds supplémentaires (`content/scenes/`), rendus en temps réel tant qu’aucune boucle n’est précalculée pour eux : L’allée des sculptures de glace · L’allée des sucres d’orge · Cheminée : l’atelier des jouets · Le départ du Père Noël · Forêt : l’attelage de rennes · Veillée à la cabane · Forêt : le camp des lutins · Chalet : bûcher et traîneau · Chalet Noël - salon panoramique · Chalet à la verrière sur le lac · Chalet · La chapelle de minuit · Chalet de Noël en rondins · Clairière et bonhomme de neige · Forêt : colline et luge · Le concert au kiosque · Cottage enduit · L’atelier d’emballage · L’étang des patineurs · Nuit : la façade aux fenêtres · La crèche de la ferme · Forêt : la ferme sous la neige · La fête foraine d’hiver · La clairière des rennes lumineux · Forêt : traces dans la neige · Grand chalet de Noël · Le jardin de cristal · Forêt : le jardin illuminé · Lac gelé — chalet en extérieur · Le chalet du lac gelé, réveillon · Le chalet sous les aurores · Les lettres au Père Noël · Manoir de brique · Le manoir illuminé · Le marché aux chocolats chauds · Forêt : le marché de Noël · Le matin de Noël · Le récital de Noël · La nuit du réveillon · Nuit : sentier aux lanternes · Le parc des bonshommes de neige · La place du manège · Le pont aux lanternes · Le campement des lutins · Le goûter au pain d’épices · La rivière aux lanternes · La rue des boutiques de Noël · Forêt : la rue aux neuf maisons · Salon : veillée aux bougies · Salon : chaussettes et casse-noisettes · Cheminée : le salon de lecture · Salon : la soirée musicale · La nuit des jouets · Salon panoramique de Noël · Sapin et cadeaux · Sapin : tous les cadeaux · Salon : la table du réveillon · Forêt : la terrasse du chalet · La veillée blanche · La verrière, le grand sapin · La verrière, la grande tablée · Villa moderne · Forêt : le village de Noël · Le village des igloos.

## Installer l’application

Les installateurs sont publiés dans [winterlight-releases](https://github.com/MP329COde/winterlight-releases/releases/latest) : `.dmg` (macOS universel), `-setup.exe` (Windows), `.AppImage`, `.deb` ou `.rpm` (Linux). La version légère télécharge les fonds à la demande ; les fichiers `-complet` embarquent tous les fonds de base et fonctionnent sans connexion.

Winterlight n’a pas de certificat de signature payant (Apple, Microsoft). Le système demande donc une confirmation au premier lancement :

| Système | Premier lancement |
| --- | --- |
| macOS | Réglages Système › Confidentialité et sécurité › **Ouvrir quand même** (ou clic droit sur l’app › Ouvrir). Si l’app est dite « endommagée » : `xattr -dr com.apple.quarantine /Applications/Winterlight.app` |
| Windows | SmartScreen › **Informations complémentaires** › **Exécuter quand même** |
| Linux | `chmod +x Winterlight*.AppImage` puis lancer ; ou installer le `.deb` / `.rpm` |

Les **mises à jour**, elles, sont signées par la clé du projet et vérifiées avant installation. Le guide illustré est sur la [page Installer](https://mp329code.github.io/winterlight-releases/installer.html).

## Démarrer en développement

### Prérequis

- **Node.js** 20.19+ ou 22.12+.
- Pour l’application de bureau : **Rust** stable et les [prérequis Tauri](https://tauri.app/start/prerequisites/) de votre système. Sous Debian/Ubuntu : `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libgtk-layer-shell-dev libxdo-dev libssl-dev patchelf`.
- Pour les tests navigateur : `npx playwright install chromium`.

### Premiers pas

```sh
git clone https://github.com/MP329COde/winterlight.git
cd winterlight
npm install
npm run dev            # application web sur http://127.0.0.1:5173
npm run bake:pull      # facultatif : récupère les boucles publiées par la CI (gh connecté)
npm run desktop        # application de bureau (Tauri)
```

Sans boucles précalculées, l’application reste en rendu temps réel : tout fonctionne, seule l’image photographique manque.

### Commandes

| Commande | Rôle |
| --- | --- |
| `npm run dev` / `build` / `preview` | Application web : serveur de développement, build dans `dist/`, prévisualisation |
| `npm run desktop` / `desktop:build` | Application de bureau : lancement, installateurs (`-- --bundles app` pour un simple `.app`) |
| `npm run editor` | Éditeur visuel des scènes sur http://127.0.0.1:5174/editor.html |
| `npm run new-scene -- <id> --base <base> --label "Nom"` | Crée un nouveau fond (`fireplace`, `forest`, `tree`, `night`, `cabin`, `empty`) |
| `npm run bake` / `bake:check` | Précalcule les boucles / vérifie qu’elles sont à jour |
| `npm run bake:pull` / `bake:push` / `bake:status` | Récupère, publie ou compare les boucles de la Release `baked-loops` |
| `npm test` | Tests unitaires (`node --test`) |
| `npm run test:e2e` | Tests Playwright dans Chromium |
| `npm run test:native` | Test de fumée de l’application native (macOS) |
| `npm run release -- 0.4.0` | Publie une version (voir [Publier une version](#publier-une-version)) |
| `node tools/build-site.mjs` / `deploy-site.mjs` | Construit / publie le site web |

## Architecture

Un même moteur sert l’application, l’éditeur, le précalcul, la démo en ligne et les tests : ce que l’on compose est exactement ce qui s’affiche.

```mermaid
flowchart LR
  C["content/<br>scènes, sapins, décors (JSON)<br>modèles glTF"] --> E["src/engine.js<br>moteur three.js"]
  E --> RT["Rendu temps réel<br>(aperçu, fond animé)"]
  E --> B["tools/bake.mjs<br>précalcul hors ligne"]
  B --> L["baked/<br>boucles 2560×1440 + manifestes"]
  L --> P["src/photo-player.js<br>lecture vidéo"]
  RT --> T["src-tauri/<br>fenêtres de bureau, écrans,<br>veille, mises à jour"]
  P --> T
```

### Arborescence

| Dossier | Contenu |
| --- | --- |
| `src/` | Interface (`app.js`), moteur (`engine.js`), scènes (`fireplace-scene.js`, `forest-scene.js`, `christmas-tree-scene.js`, `winter-night-scene.js`, `cabin-scene.js`, `reference-scenes.js`), feu (`fire-simulation.js`, `fire-shader.js`), neige, ciel, matériaux, post-traitement, réglages (`settings.js`), personnalisation, rotation, lecture des boucles |
| `src/editor/` | Éditeur visuel (vue 3D, inspecteur, ateliers de sapins et de décors, précalcul, partage) |
| `src/locales/` | Dictionnaires des langues, générés depuis `tools/i18n/*.psv` |
| `src-tauri/src/` | Application native : `desktop/` (fond animé par système), `host.rs` (mesures système), `sync.rs` (diffusion des réglages), `screensaver.rs`, `still.rs` (fond fixe), `tray.rs`, `updates.rs`, `library.rs` |
| `content/` | Scènes (`scenes/`), sapins (`trees/`), décors (`components/`), modèles (`models/`), catalogue de précalcul (`bake-catalog.json`) |
| `tools/` | Précalcul, éditeur, bibliothèque, publication, site, traductions, visuels des installateurs |
| `test/`, `e2e/` | Tests unitaires et Playwright |
| `site/` | Site web (pages, styles, médias) |
| `docs/` | Guides : [éditeur](docs/editeur.md), [partage par fichier](docs/bibliotheque.md), [distribution](docs/distribution.md) |
| `Winterlight_design-systeme/` | Design system : tokens, polices, logo, composants de référence |

### Dépôts

| Dépôt | Rôle |
| --- | --- |
| [`MP329COde/winterlight`](https://github.com/MP329COde/winterlight) | Code, CI, Release `baked-loops` (boucles précalculées) |
| [`MP329COde/winterlight-releases`](https://github.com/MP329COde/winterlight-releases) | Installateurs, `latest.json` des mises à jour, site (branche `gh-pages`) |

## Rendu

### Chaîne physique

Toutes les scènes utilisent une chaîne de rendu physique : matériaux PBR (albédo, relief, rugosité) générés sur l’appareil, éclairage par image (IBL) pré-filtré, ombres douces, puis un post-traitement HDR de type caméra (`src/post-processing.js`) : occlusion ambiante GTAO, profondeur de champ, halo, mappage tonal AgX, ACES, neutre ou pellicule, étalonnage, et anticrénelage FXAA, SMAA ou MSAA ×4.

- **Feu** : champ 2D de vitesse et de chaleur advecté sur le GPU, langues de flammes procédurales parcourues par lancer de rayons, couleur tirée du spectre thermique de Planck ; le vent déforme flammes et fumée. Les bûches ont une écorce irrégulière et des fissures incandescentes.
- **Sapins** : 32 profils, chacun avec son architecture (10 à 30 étages, branches retombantes ou ascendantes) et une famille d’aiguilles (sapin, épicéa, pin, cèdre). Le sapin intérieur compte 480, 960 ou 1 600 rameaux en temps réel (environ 140 000 à 1,3 million de triangles de feuillage) ; le niveau ultra (2 400 rameaux, environ 2 millions de triangles) est réservé au précalcul.
- **Décorations** : 60 ornements (boules laquées, satinées, gouttes de verre), rubans en tissu, pommes de pin, étoile à facettes, LED avec filament et culot ; pieds en bois, céramique, vannerie ou métal.
- **Ciel** (`src/sky.js`) : dôme HDR selon l’heure, champ stellaire, voie lactée, lune texturée, aurore ; le brouillard prend la couleur de l’horizon.
- **Neige** : paillettes en micro-facettes, enneigement selon la pente, flocons de tailles et profondeurs variables poussés individuellement par le vent, interceptés par le sol, les sapins et les toitures.
- **Cheminées et décors** : treize cheminées en géométrie (sans photo plaquée : granit, brique, chalet, manteau blanc, poêle en fonte, four à pain, béton…), bougies, guirlandes, réserves de bois, tapis, assises, suspensions, chacun en trois variantes.

### Temps réel et photographique

| | Photographique (par défaut) | Temps réel |
| --- | --- | --- |
| Source | Boucle vidéo précalculée, livrée avec l’installateur | Moteur three.js à chaque image |
| Qualité | 16 sous-images par image, obturateur à 180°, sapins ultra | Selon le profil (minimal à ultra) |
| Coût | Décodage vidéo matériel, aucune géométrie évaluée | GPU sollicité selon les réglages |
| Réglages | Ceux du catalogue ; sinon la boucle la plus proche de la même scène | Tous, appliqués immédiatement |

Le lecteur (`src/photo-player.js`) dessine la vidéo à la définition native de l’écran, cadencé par la vidéo elle-même (`requestVideoFrameCallback`). Deux éléments vidéo se relaient pour une boucle sans saut, et le grain photographique est ajouté à l’affichage. Une clé calculée sur les seuls réglages visuels (`src/photo-store.js`) choisit la boucle.

## Précalcul des boucles

Chaque variante du [catalogue](content/bake-catalog.json) (60 au total) est rendue image par image avec la caméra fixe de la scène, puis encodée en vidéo. La machine de l’utilisateur ne précalcule jamais rien.

- **Image** ([`src/photo-bake.js`](src/photo-bake.js), [`src/photo-baker.js`](src/photo-baker.js)) : 4, 8 ou 16 sous-images (brouillon, standard, finale), décalées d’une fraction de pixel (suite de Halton) et réparties sur l’obturateur, moyennées en lumière linéaire.
- **Boucle sans saut** : quelques images de plus, puis la fin est fondue dans le début.
- **Vidéo** : PNG sans perte, puis H.264 High (ffmpeg), yuv420p BT.709, CRF 10, `faststart`, une seule image clé par boucle (sinon les détails « pompent » une fois par seconde), et une affiche WebP.
- **Incrémental** : une variante n’est recalculée que si ses réglages, le préréglage, la définition, l’empreinte du code de rendu (`npm run bake -- --hash`) ou le contenu dont elle dépend (scène, sapins, décors, modèles) ont changé.
- **Mesures** : sur un Mac Apple Silicon, une boucle `final` (240 images 2560 × 1440) demande environ 3 minutes ; une relance sans changement prend moins d’une seconde.

```sh
npm run bake                              # tout le catalogue, sur le GPU local
npm run bake -- --variants tree,photo-03  # quelques variantes
npm run bake -- --stale                   # ce qui est à recalculer
npm run bake:check                        # échoue si une boucle manque ou est périmée
npm run bake:push                         # publie dans la Release baked-loops
```

Options : `--preset draft|standard|final`, `--size 1920x1080`, `--seconds`, `--settings fichier.json`, `--crf`, `--gpu`, `--force`, `--shard 2/7`, `--out`, `--list`, `--reindex`, `--hash`.

**Build** : `npm run build:baked`, lancé par `tauri build`, embarque `baked/` dans l’installateur. En CI, le build ne précalcule jamais : il vérifie les boucles et échoue si l’une manque. `WINTERLIGHT_SKIP_BAKE=1` saute précalcul et vérification. `baked/` n’est pas versionné.

## Créer des scènes

### Format

Une scène est un fichier `content/scenes/<id>.json` validé par [`src/scene-data.js`](src/scene-data.js), module pur utilisable par l’application, l’éditeur, les outils et les tests. Elle peut :

- **surcharger une scène existante** quand son `id` est celui d’une scène (`fireplace`, `tree`, `photo-3`…) : éléments ajoutés, objets d’origine masqués (`remove`) ou déplacés (`overrides`) ;
- **créer un nouveau fond** construit sur une base (`fireplace`, `forest`, `tree`, `night`, `cabin` ou `empty`).

```json
{
  "format": 1,
  "id": "mon-salon",
  "base": "tree",
  "label": { "fr": "Mon salon de Noël", "en": "My Christmas lounge" },
  "elements": [
    {
      "id": "grand-sapin", "type": "tree",
      "position": [0, 0, -1.2],
      "params": { "model": "nordmann", "height": 2.6, "palette": "royal", "lightColor": "multicolor" }
    },
    {
      "id": "bougie-rouge", "type": "candle",
      "position": [-1.4, 0.9, -2],
      "params": { "wax": "#b8352e", "flame": 1.2 }
    }
  ]
}
```

| Type | Élément | Paramètres |
| --- | --- | --- |
| `tree` | Sapin décoré | `model`, `height`, `palette`, `lightColor`, `bulbs`, `lights`, `ornaments`, `snow` |
| `gift` | Cadeau | `style`, `width`, `height`, `depth`, `paper` |
| `candle` | Bougie | `height`, `radius`, `wax`, `lit`, `flame` |
| `light` | Lumière | `kind`, `color`, `intensity`, `distance`, `angle`, `penumbra`, `castShadow` |
| `primitive` | Forme simple | `shape`, `color`, `roughness`, `metalness`, `emissive`, `texture`, `opacity`… |
| `model` | Modèle glTF/GLB | `overrideMaterial`, `color`, `roughness`, `metalness`, `texture`, `opacity`… |
| `tracks` | Traces dans la neige | `kind` (bottes, chevreuil, renard, lièvre, luge, ski), `length`, `curve`, `density`, `depth`, `seed` |
| `snowdrift`, `snowman` | Congère, bonhomme de neige | dimensions, écharpe, chapeau, bras, graine |
| `lantern`, `logpile`, `sled` | Lanterne, tas de bûches, luge | hauteur, métal, rangées, bois, patins, neige |
| `lightarch`, `candycane`, `lightstar`, `frontdoor` | Arche lumineuse, sucre d’orge géant, étoile lumineuse, porte d’entrée | dimensions, couleurs, ampoules, couronne, guirlande |
| `mailbox`, `bench`, `brazier`, `icicles`, `marketstall` | Boîte aux lettres, banc, braséro, stalactites, étal de marché | dimensions, couleurs, neige, feu, lumières |
| `santasleigh`, `carousel`, `bandstand`, `woodbridge`, `icepond` | Traîneau du Père Noël, manège, kiosque, pont de bois, étang gelé | dimensions, couleurs, lumières, neige, chevaux, traces de patins |
| `river`, `icelake` | Rivière (courant, rochers, cascade), lac gelé ou d’eau calme | tracé, largeur, courant, rochers, chute, glace de rive, neige à la dérive, reflet |
| `cobblepath`, `drystonewall`, `icesculpture`, `frozenfountain`, `campfire` | Allée pavée, muret, sculpture de glace, fontaine gelée, feu de camp | dimensions, courbure, forme sculptée, éclairage, neige |

Le validateur refuse les champs inconnus, borne chaque valeur et explique chaque erreur en français. Les modèles de sapins (`content/trees/`) et de décors (`content/components/<famille>/`) suivent le même principe.

### Éditeur visuel

L’éditeur s’ouvre depuis l’application de bureau, ou en développement avec `npm run editor` : bibliothèque d’éléments à gauche, vue 3D au centre, inspecteur à droite. G, R, S pour déplacer, tourner, mettre à l’échelle ; P pour voir depuis la caméra du précalcul ; Ctrl+Z, Ctrl+Maj+Z, Ctrl+S ; « Disperser… » pour placer de nombreux éléments. L’onglet **Modèles** contient l’atelier des sapins (silhouette dessinée point par point) et celui des décors. Guide complet : [docs/editeur.md](docs/editeur.md).

### Assistant IA, MCP et Blender

Dans la version développeur de l’éditeur (`npm run editor`), le bouton **<img src="docs/icons/sparkle.svg" alt="étincelle" width="16" height="16"> Assistant** ouvre une discussion avec un modèle local (Ollama, LM Studio) ou une API : joignez une photo, l’IA compose le fond sous vos yeux, modélise au besoin avec Blender, et compare son rendu à la photo. Les mêmes outils sont offerts à Claude, Cursor et aux autres clients MCP (`npm run mcp`). Détails : [docs/assistant-ia.md](docs/assistant-ia.md).

## Partage par fichier

Une création (scène, sapin ou décor) s’exporte dans un fichier `<nom>.winterlight.tar.gz` que l’on transmet comme on veut, et s’importe depuis la section **Bibliothèque** de l’application (empreintes sha256 vérifiées). Aucun compte, rien n’est mis en ligne. Voir [docs/bibliotheque.md](docs/bibliotheque.md).

## Intégration au système

### Fond animé

| Système | Mécanisme | Remarques |
| --- | --- | --- |
| macOS 11+ | Fenêtre AppKit juste sous les icônes du Finder, sur tous les Spaces, ignorée par Exposé et Cmd-Tab | Une fenêtre par écran, Retina et non Retina mélangés |
| Windows 10 / 11 | Fenêtre enfant du calque `WorkerW` d’Explorer (y compris Windows 11 24H2) | Fond système rétabli à la désactivation ; recréée si Explorer redémarre |
| Linux X11 | `_NET_WM_WINDOW_TYPE_DESKTOP`, sur tous les bureaux virtuels | GNOME, KDE, Xfce, Cinnamon, MATE |
| Linux Wayland | `wlr-layer-shell`, calque *background* par écran | KDE Plasma, Sway, Hyprland, COSMIC. GNOME Wayland n’a pas ce protocole : ouvrir une session X11 |

Les écrans sont surveillés toutes les deux secondes : branchement, débranchement, changement de résolution ou redémarrage d’Explorer entraînent une réconciliation. Chaque fenêtre a son propre contexte WebGL ; « Images par seconde du bureau » et « Résolution du bureau » allègent la charge avec plusieurs écrans.

### Fenêtre, démarrage, veille

- Fermer la fenêtre la **masque** ; « Quitter Winterlight » arrête l’application et rétablit le fond système. Une seule instance à la fois.
- **Lancement à l’ouverture de session** : agent de lancement macOS, clé `Run` de Windows ou fichier `.desktop` XDG ; démarrage sans fenêtre (`--background`).
- **Zone de notification** : activer le fond, le mettre en pause, gérer le lancement automatique.
- **Écran de veille** : fenêtre plein écran par moniteur après le délai choisi ; l’inactivité est lue par `CGEventSource` (macOS), `GetLastInputInfo` (Windows), Mutter, `org.freedesktop.ScreenSaver` ou `xprintidle` (Linux). Sous Windows, Winterlight peut aussi être déclaré comme économiseur système (`.scr`).

## Performances et ressources

### Adapter à la machine

À la première installation, puis à la demande (**Bureau et écrans → Adapter à cette machine**), Winterlight détecte le matériel, chronomètre quelques images et règle qualité, cadence, batterie et limites de chaleur selon la priorité choisie (`src/machine-plan.js`) :

| Priorité | Charge GPU visée | Cadence | Sur batterie | Limites GPU / CPU |
| --- | --- | --- | --- | --- |
| Le plus beau rendu | 80 % | 60 i/s | Économie | 85 / 90 °C |
| Équilibre | 55 % | 60 i/s | Économie | 85 / 90 °C |
| Silence | 30 % | 30 i/s | Économie | 75 / 80 °C, pause au-delà de 70 % de CPU |
| Autonomie | 20 % | 30 i/s | Pause | 80 / 85 °C, pause au-delà de 80 % de CPU |

La charge est une estimation : le bruit des ventilateurs n'est pas mesurable, il est limité en limitant cette charge. Silence et Autonomie reviennent aux boucles précalculées, le rendu le moins coûteux. En mode Avancé, on choisit ce que l'adaptation a le droit de réduire (occlusion ambiante, résolution, flocons, cadence) et la résolution minimale.

Le processus natif mesure toutes les 3 à 6 secondes, sans rien envoyer hors de l’appareil : alimentation, application plein écran, charge et températures du CPU et du GPU, état thermique de macOS, mémoire de Winterlight. Les règles se règlent dans **Bureau et écrans** :

| Règle | Effet |
| --- | --- |
| Sur batterie | Profil Économie, pause ou aucun changement |
| Application en plein écran | Pause pendant un jeu, une vidéo ou une présentation |
| Température élevée | Pause au-delà de la limite GPU (85 °C) ou CPU (90 °C), reprise 5 °C plus bas après 30 s |
| Processeur très sollicité | Pause au-delà du seuil choisi |
| Budget mémoire (1 Gio) | Baisse de qualité par paliers, puis remontée sous 75 % du budget |

Les profils vont de **Minimal** (10 i/s, 35 % de résolution, sans effets) à **Ultra** (120 i/s, 8,3 Mpx). Le **plafond de pixels** borne la mémoire graphique même sur un écran 4K ou 5K. L’adaptation automatique (activée par la première configuration, désactivable) coupe d’abord l’occlusion ambiante, puis réduit la résolution et les flocons quand la cadence chute. Résolution et flocons remontent quand elle revient ; l’occlusion, au prochain changement de qualité. Le rendu s’arrête quand la fenêtre est masquée, et démarre en pause si le système demande moins d’animations.

## Langues et accessibilité

- Interface en **français, anglais, espagnol, allemand, italien, portugais, chinois simplifié et japonais**, choisie selon le système. Les dictionnaires (`src/locales/`) sont générés depuis `tools/i18n/*.psv` par `node tools/build_locales.mjs`.
- **Premier lancement** : un assistant en quatre écrans règle la langue, le thème (Midnight Pine ou Snowlight), la scène, la qualité recommandée selon le matériel et, sur le bureau, le fond animé, le lancement automatique et les pauses. Il peut être relancé depuis **Apparence**.
- **Une page par section** dans le menu latéral (Vue d’ensemble, Scènes, Personnalisation, Performances…) ; la sauvegarde des réglages est dans **Apparence**, l’assistance dans **À propos**.
- Navigation complète au clavier, focus visible, libellés accessibles, contrastes vérifiés (design system), respect de la réduction des animations.

## Tests

```sh
npm test                                   # tests unitaires : réglages, scènes, précalcul, bibliothèque, éditeur…
npx playwright install chromium && npm run test:e2e
npm run test:native                        # application native macOS (ouvre brièvement une fenêtre de bureau)
```

La CI ([Vérification](.github/workflows/ci.yml)) lance les tests unitaires, le build, les tests Playwright (SwiftShader), une boucle de fumée encodée puis relue par ffmpeg, et un build natif sans précalcul sur les trois systèmes. En CI, les dépendances s’installent par [`tools/ci-install.mjs`](tools/ci-install.mjs) : `npm ci` sans scripts, puis le binaire ffmpeg, avec plusieurs tentatives.

## Publier une version

### Mise en place (une fois)

1. Dépôt public de distribution : `gh repo create MP329COde/winterlight-releases --public`.
2. Jeton *fine-grained* limité à ce dépôt, **Contents : Read and write**, enregistré avec `gh secret set RELEASES_TOKEN --repo MP329COde/winterlight`.
3. Clé de signature des mises à jour : `gh secret set TAURI_SIGNING_PRIVATE_KEY --repo MP329COde/winterlight < ~/.tauri/winterlight.key`. **Ne jamais versionner la clé privée** : la perdre empêche toute mise à jour des installations existantes.

### À chaque version

1. Si le rendu a changé : `npm run bake` puis `npm run bake:push` (ou le workflow « Précalcul » dans Actions).
2. Sur `main` : `npm run release -- 0.4.0`. La commande aligne la version dans `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml` et `Cargo.lock`, lance les tests, commite, étiquette `v0.4.0` et pousse.
3. Le workflow [Publication](.github/workflows/release.yml) vérifie la version et les boucles, construit les installateurs des trois systèmes et publie la Release, avec `latest.json`, dans `winterlight-releases`.
4. Mettre à jour le site : `node tools/site-media.mjs` (si les boucles ont changé) puis `node tools/deploy-site.mjs`.

L’application vérifie les mises à jour au plus une fois par jour ; « Rechercher une mise à jour » force la vérification. Sous Linux, seule l’AppImage se met à jour seule. Détails : [docs/distribution.md](docs/distribution.md).

## Site web

**Démo en ligne, mobile et télé.** La démo (`demo/`) est construite avec `VITE_DEMO=1` : profil économie par défaut, densité de pixels plafonnée, textures préchargées. Sur téléphone en paysage, la scène prend tout l’écran (réglages dans un tiroir) ; `demo/#tv` ouvre le mode télé (plein écran, interface masquée, flèches pour changer de scène, Entrée pour la pause, Échap pour quitter). Les modules sont `src/mobile.js`, `src/tv-mode.js` et `src/compat.js` (Safari).

Le site ([mp329code.github.io/winterlight-releases](https://mp329code.github.io/winterlight-releases/)) est dans `site/` : accueil, scènes, personnalisation pas à pas, développeurs, installation et règles de la bibliothèque. Il reprend le design system, et ses captures et extraits viennent de l’application réelle.

| Commande | Rôle |
| --- | --- |
| `node tools/site-media.mjs` | Affiches et extraits vidéo des scènes, tirés de `baked/` |
| `node tools/build-site.mjs [dossier]` | Assemble les pages (en-tête, pied de page, galerie) et construit la **démo** : l’application web elle-même, sous `demo/` |
| `node tools/deploy-site.mjs` | Construit puis publie sur la branche `gh-pages` de `winterlight-releases` |

## Dépannage

| Problème | Solution |
| --- | --- |
| macOS : « impossible de vérifier » ou « endommagée » | Voir [Installer l’application](#installer-lapplication) |
| Linux GNOME Wayland : pas de fond animé | GNOME ne fournit pas `wlr-layer-shell` : ouvrir une session X11 |
| Linux NVIDIA : fenêtres vides | `WEBKIT_DISABLE_DMABUF_RENDERER=1` (appliqué automatiquement) |
| Linux : pas d’icône dans la zone de notification | Dépend du bureau et de sa prise en charge des indicateurs ; la fenêtre reste utilisable |
| Linux : vidéo noire en mode photographique | Installer `gstreamer1.0-libav` et `gstreamer1.0-plugins-good` |
| Windows : le fond se relance toutes les 15 s avec un message de surconsommation | Corrigé en 0.4.5 : le budget mémoire (2 Gio par défaut, l’ancien réglage de 1 Gio est migré) ne déclenche plus de paliers qu’après un dépassement soutenu, et un palier ne redescend plus en boucle |
| Développement : scène en temps réel au lieu de la boucle | Aucune boucle locale : `npm run bake:pull` ou `npm run bake` |
| Publication : avertissement « boucles périmées » | Le rendu a changé depuis le précalcul : la version embarque les anciennes boucles ; `npm run bake:local` les met à jour pour la suivante |
| CI : `Failed to download ffmpeg` (statut 618) | Géré par `tools/ci-install.mjs` (nouvelles tentatives) ; la publication n’installe pas ffmpeg |
| Publication : `Resource not accessible by personal access token` | Le jeton `RELEASES_TOKEN` doit avoir **Contents : Read and write** sur `winterlight-releases` |

Pour signaler un problème : dans l’application, **À propos › Assistance et journal technique › Signaler un problème** enregistre le journal (100 événements au plus, sans données personnelles, jamais envoyé automatiquement) et ouvre la page de signalement pré-remplie. Sinon, [ouvrir un ticket](https://github.com/MP329COde/winterlight-releases/issues).

## Limites connues

- Le moteur est un rendu temps réel suréchantillonné, pas un lancer de rayons : réflexions et éclairage indirect restent ceux de la chaîne PBR.
- Le feu et la fumée sont une simulation simplifiée, pas une combustion physique complète ; l’accumulation de neige et ses collisions sont approximatives.
- Arbres et paysages sont procéduraux, pas des scans photogrammétriques.
- La mémoire totale du processus et du GPU n’est pas mesurée sur macOS (processus WebKit non rattachés) ; les températures n’apparaissent que si le système les expose.
- Le fond animé sous Windows et Linux doit encore être validé sur davantage de machines réelles.
- L’audio est synthétique, pas enregistré.
- Les profils par écran n’ont pas de volume : les fenêtres de fond n’ont pas de moteur audio. Leur effet sur un vrai poste multi-écrans reste à valider.
- Les installateurs ne sont pas signés par un certificat Apple ou Microsoft.

## Licence

Copyright © 2026 MP329COde. Winterlight est publié sous la licence **[PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0)** ([LICENSE](LICENSE)) :

- <img src="docs/icons/oui.svg" alt="Autorisé :" width="16" height="16"> utiliser l’application gratuitement ;
- <img src="docs/icons/oui.svg" alt="Autorisé :" width="16" height="16"> lire, modifier, copier et partager le code, et s’en servir comme base de développement, **sans but lucratif** ;
- <img src="docs/icons/oui.svg" alt="Autorisé :" width="16" height="16"> proposer des contributions au dépôt officiel ;
- <img src="docs/icons/non.svg" alt="Interdit :" width="16" height="16"> le vendre, le louer ou l’intégrer à un produit, un service ou une offre payants (abonnement, publicité, dons conditionnant l’accès) ;
- <img src="docs/icons/non.svg" alt="Interdit :" width="16" height="16"> retirer la mention de droits d’auteur et la licence.

Il s’agit d’une licence « source disponible » et non d’une licence open source au sens de l’OSI, puisqu’elle exclut l’usage commercial. Pour toute autorisation commerciale : [ouvrir un ticket](https://github.com/MP329COde/winterlight-releases/issues).

Les composants tiers gardent leur licence : three.js, ez-tree et three-fenestra (MIT), Tauri (MIT / Apache-2.0), textures photo de [Poly Haven](https://polyhaven.com) (CC0), polices Inter, Cormorant Garamond et JetBrains Mono (SIL Open Font License ; Cormorant Garamond légèrement modifiée, voir `tools/fonts/`). Les créations de la bibliothèque partagée sont sous CC-BY-4.0 ou CC0-1.0, au choix de leur auteur.

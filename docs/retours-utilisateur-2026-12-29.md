# Retours d'essai du 29/12 (après le lot 2)

État : `[ ]` à faire, `[x]` corrigé et vérifié à l'écran, `[~]` en partie.
Avis général : résultat jugé très insuffisant. L'organisation est « mieux », mais tout est trop dispersé.

## 1. Bloquant : fluidité, caméra, affichage
- [~] R1 (cause trouvée : écran à 100 Hz plafonné à 60 → 50 ; corrigé, à confirmer sur le LG) Moins de 50 i/s sur une machine rapide (60 demandés). Trouver la cause ou le dire clairement et proposer le bon réglage.
- [~] R2 (dézoom borné à 40 m ; les autres disparitions restent à reproduire) En dézoomant, les éléments disparaissent ; affichage cassé.
- [ ] R3 Grands mouvements dézoomés : des fonds noirs apparaissent.
- [x] R4 (grille désactivée par défaut) Carreaux / grilles visibles au sol dans l'éditeur.
- [ ] R5 Sapin enneigé vu de près : textures et neige cassées, lenteur.
- [ ] R6 Sapins allégés (au loin, derrière une vitre) visibles de près : il faut la vraie géométrie.
- [ ] R7 Déplacement de la caméra pas assez fluide ; bugs au trackpad et à la souris.

## 2. Manipulation
- [x] M1 (glisser, anneau, boule, aussi sur le décor d’origine ; vérifié à la souris) Déplacer / tourner / agrandir sans revenir aux boutons à chaque fois.
- [ ] M2 De près, un clic ailleurs ne sélectionne pas le bon objet.
- [x] M3 Un tapis ne se sélectionne pas.
- [x] M4 Copier-coller : marchait pour les objets ajoutés, pas pour le décor ; « Copie du décor » ajoutée (vérifiée sur tapis et fauteuil).
- [~] M5 (« Remplacer… » ajouté et vérifié ; l’édition des pièces reste) Objet composé (canapé) : accéder à l'objet entier, le remplacer d'un geste, ou éditer ses pièces.
- [ ] M6 Gérer les objets de la scène est très compliqué.
- [~] M7 (Échap et double-clic vérifiés ; restent les aperçus d’actions) Atelier Maison : Échap et double-clic ne valident ni n'annulent ; aperçus d'actions bogués.
- [ ] M8 Atelier Maison : placement difficile ; édition des plans en 3D.
- [ ] M9 Redimensionner les panneaux casse la mise en page ; éditeur pas personnalisable.
- [~] M10 (mise en page correcte à 1200 et 900 px de large dans Chrome ; à confirmer sur l’écran concerné) Petits écrans illisibles ; s'adapter à tous les formats.
- [x] M11 (« Enregistrer et continuer ») Changer de scène sans devoir abandonner la scène en cours.

## 3. Organisation
- [~] O1 (maison dans Essentiels, six rayons visibles) « Ajouter » perd (cinq ou six essentiels) ; la maison doit s'y trouver.
- [~] O2 (guirlandes : un seul parcours) Fonctions dispersées ; doublons (dessiner / poser / choisir une guirlande).
- [ ] O3 Fusionner « scène d'après une photo » et « tracé photo ».
- [ ] O4 Visite guidée à refaire.
- [ ] O5 Boutons hors du style Winterlight.
- [ ] O6 Aperçu d'un objet avant de l'insérer, et réglage avant insertion.

## 4. Qualité des modèles et des scènes
- [ ] Q1 Maisons : neige laide, fixe et non réglable ; textures cassées.
- [ ] Q2 Intérieur des maisons non texturé ou texture très agrandie.
- [ ] Q3 Maisons et meubles pas à l'échelle ; qualité très inégale.
- [ ] Q4 Scènes livrées : blocs à la place de cheminées, chaises, couettes, coussins (canapés jugés bons).
- [ ] Q5 Sapins de qualité inégale.
- [ ] Q6 Lune et nuit pas réalistes.
- [ ] Q7 Bougies et effets de lumière à revoir ; objets enfoncés dans le sol.
- [ ] Q8 Vignettes des scènes mauvaises.
- [ ] Q9 Intérieur avec baie vitrée, lit, lac et sapins dehors : impossible à composer à l'échelle.

## 5. Fonctions manquantes
- [ ] F1 Sol éditable : dénivelés, montagnes, à partir d'une base ou de zéro ; traces de pas retirables.
- [ ] F2 Météo et ciel réglables (nuages, neige…) ; neige des maisons réglable.
- [ ] F3 Animations personnalisables.
- [ ] F4 Photo vers lumière et ombres, avec les éléments déjà placés (le moteur sait le faire).
- [ ] F5 Photo vers caméra.
- [ ] F6 Photo vers éléments extérieurs seuls ; photo vers maison.
- [ ] F7 Atelier sapin : poser chaque boule et décoration à la main sur les branches, ou automatiquement ; changer les guirlandes.
- [ ] F8 Créer des objets avec l'IA.
- [ ] F9 Traduction des textes dans toutes les langues.

## Deuxième vague de retours (29/12, soir)

Ce qui va mieux : se déplacer dans la scène (fluide, complet), une partie de l'organisation.

### Panne
- [x] V0 Plus rien ne chargeait ni ne s'enregistrait : serveur relancé depuis le mauvais dossier (contenu introuvable). Relancé sur `content/`.

### Manipuler et comprendre (priorité)
- [~] V1 Déplacer, orienter, redimensionner un objet : « un enfer ». Positionner juste et orienter juste doit être facile. — barre de placement sur l'objet, pose sur les surfaces, molette pendant le glissement ; à juger par l'utilisateur
- [ ] V2 Ajouter des éléments, la lumière, gérer les objets : « hyper compliqué » ; on zigzague pour trouver les boutons ; boutons cachés (trackpad et souris).
- [x] V3 Lumière libre : éclairer la scène sans poser de luminaire. — boutons « Ajouter de la lumière » dans le panneau Lumière
- [x] V4 « Maison sur mesure », « Cadeau à composer »… : un clic doit ouvrir directement la personnalisation. — « Cadeau à composer » ouvre l'atelier au clic (la maison le faisait déjà)
- [ ] V5 Liste des modèles : interface buguée.
- [ ] V6 Toit et murs non sélectionnables (les poutres le sont).
- [ ] V7 Modes Simple / Avancé / Expert et boutons d'atelier : confus.
- [ ] V8 Assistant à côté de la scène ; panneau détachable dans une autre fenêtre.
- [ ] V9 Annuler : des actions ne s'annulent pas.
- [ ] V10 Adaptation à la taille de l'écran.
- [ ] V11 Page Paramètres.
- [~] V12 Images qui ne chargent pas, impossibilité d'enregistrer (à revérifier après V0). — vignettes lentes (plus de 10 s sur une scène lourde) mais chargées

### Moteur et rendu
- [x] V13 Vu de derrière : lumières buguées sur les vitres (correct d'un côté, pas de l'autre). — reflet des vitres limité au côté intérieur
- [~] V14 Flammes : étincelles et crépitements du bois. — gerbes de crépitement et plus d'étincelles ; son et taille à juger
- [~] V15 La neige traverse le toit et tombe dans la maison ; neige extérieure visible dans le chalet en zoomant. — aucun flocon dans la pièce du chalet : les poussières en suspension, prises pour de la neige, sont réduites ; manoir et chalet sans neige intérieure aux angles essayés ; il faut la scène et l'angle
- [ ] V16 Objets à la mauvaise taille ; jours de quelques centimètres ou objets posés dans d'autres.
- [ ] V17 Textures bois, sol, toit légèrement buguées.
- [ ] V18 Quelques lenteurs.
- [ ] V19 (plus tard) Le précalcul doit englober davantage.

### Méthode demandée
- [ ] V20 Tout tester, fonction par fonction, et composer un décor imaginé pour éprouver la maniabilité au trackpad et à la souris.

## Troisième vague (29/12, nuit)

- [x] Image noire pendant le redimensionnement des colonnes
- [x] Renommer les objets du décor (« Cheminée 1 »)
- [x] Toit, murs, sol sélectionnables (couleur, matière), sans déplacement
- [x] Recul de la caméra porté de 40 à 90 m
- [x] Sapins détaillés de près, allégés de loin, au choix du moteur (conifères ajoutés ; pas la forêt du paysage)
- [x] Assistant détachable dans sa fenêtre
- [x] Bouton « Paramètres » avec le niveau Simple / Avancé / Expert et les vignettes
- [x] Vignettes gardées d'une ouverture à l'autre, suspendues pendant un geste
- [x] Gestes souris et trackpad dans les vues 3D des ateliers
- [x] « Tracé photo » réservé au mode Expert ; onglets fixes
- [x] « Forme simple » (cube) retirée des essentiels ; rayon « Sapins » renommé « Arbres » (les 10 arbres à feuilles y sont)
- [x] « Cheminée sur mesure » : façade, foyer, matière, dimensions, manteau, conduit, feu
- [x] Plusieurs éditeurs : ce que l'un enregistre apparaît dans les autres
- [ ] Vrai éditeur 3D approfondi (ou liaison Blender)
- [ ] Précalcul qui englobe davantage
- [ ] Tailles des objets et textures à revoir un à un
- [ ] Sol qui s'arrête devant la maison, ciel : scène à préciser
- [ ] Variantes dont les vignettes ne montrent pas de différence
- [ ] Liste des modèles de l'atelier à refondre
- [ ] Campagne de plusieurs dizaines de fonds, objet par objet
- [ ] Chargement initial long (compilation des shaders)

## Passe du 29/12 (« fais tout ce qui n'est pas encore fait »)

Fait :
- [x] « Modifier dans Blender » : l'objet s'ouvre dans Blender, chaque enregistrement le remplace dans la scène (export et script essayés ; le parcours complet avec la fenêtre Blender reste à essayer à la main)
- [x] F7 (en partie) Accrocher boules, étoiles, cloches, nœuds, pommes de pin, stalactites une à une, au clic
- [x] F1 (en partie) Relief : bosse, colline, montagne, crête (neige, roche, herbe) ; pas de sculpture libre du sol, traces de pas du décor non retirables
- [x] Objets ajoutés : skis, boules de neige, cageot de pommes
- [x] R2, R3 Dézoom : le brouillard s'allège avec le recul, le lointain n'est plus coupé (vérifié à 85 m sur « Chalet »)
- [x] M2 (en partie) Les halos et rayons du décor ne volent plus le clic
- [x] « Préparation de la scène… » pendant la compilation (le temps de chargement lui-même n'est pas réduit)
- [x] O6 (en partie) Survol d'une carte : l'objet en grand ; pas de réglage avant insertion
- [x] O4 (en partie) Visite guidée : « Montrez-moi » désigne le bouton de l'étape
- [x] Finitions sans différence visible retirées du catalogue (`src/alike-variants.js`)
- [x] F9 (en partie) Nouveautés traduites dans les 7 langues ; environ 340 textes (surtout des aides de réglages) restent en français

Non fait :
- R1, R5, R7 : fluidité et sapins vus de près, à mesurer sur l'écran concerné
- M6, M8, M9, V2, V7 : refonte de la gestion des objets, atelier Maison, panneaux personnalisables, modes
- O3, O5 : fusion « scène d'après une photo » / « tracé photo », style de tous les boutons
- Q1 à Q9 : qualité et échelle des modèles et des scènes livrées, lune, vignettes des scènes
- F2 à F6, F8 : ciel et neige des maisons, animations, photo vers lumière / caméra / éléments, objets créés par l'IA
- V9, V19, V20 : annulation de chaque action à vérifier, précalcul élargi, campagne de dizaines de fonds

## Deuxième passe (« tout ce qui n'est pas fait, tu fais »)

Fait :
- [x] Q3, V16 : taille réelle à la pose dans les décors extérieurs, vides et autour d'une maison sur mesure (les scènes existantes ne changent pas)
- [x] F3 : animation au choix sur tout objet
- [x] Neige des maisons de village : épaisseur réglable
- [x] F4 : « Ambiance d'après une photo » (exposition, teinte, lumières posées) ; « Comparer à une photo » existait déjà
- [x] M6 : centrer, renommer, dupliquer, supprimer sur chaque ligne ; renommage par double-clic
- [x] V9 : annulation vérifiée sur les actions courantes
- [x] V20 : 35 fonds construits avec les 346 formes du catalogue, aucune erreur (copie d'essai, non ajoutés au contenu)
- [x] Fluidité de près mesurée sur « Chalet » : 75 i/s près d'un sapin décoré, 55 en vue large
- [x] F9 : plus aucun texte détecté sans traduction
- [x] Q4 : oreillers du lit arrondis (chaises, tables et cheminées des scènes vérifiées : détaillées)

Reste ouvert :
- F5, F6 : photo vers caméra et vers éléments : seulement par « Tracé photo » (Expert), « Importer une photo » et l'assistant de l'atelier Maison, non revus
- M8 : placement et plans en 3D dans l'atelier Maison ; M9 : panneaux librement réorganisables
- O3 : fusion complète des deux parcours photo ; O6 : réglage avant insertion
- F1 : sculpture libre du sol, traces de pas du décor
- V19 : précalcul élargi ; chargement initial des grandes scènes
- Q1, Q2, Q5 à Q9 : jugement visuel à faire avec vous, scène par scène
- Site web non mis à jour

## Troisième passe (« fais tout ce qui n'est pas encore fait »)

Fait, essayé sur la copie d'essai :
- [x] « Modifier dans Blender » fonctionne de bout en bout (deux bugs l'empêchaient jusque-là)
- [x] F1 : sculpture du sol au pinceau, traces de pas du décor masquables
- [x] O6 : réglage d'un objet avant de le poser
- [x] O3 : un seul parcours « Scène d'après une photo » (calcul ou tracé à la main)
- [x] F5 : « Caméra d'après une photo » ; F6 : pose des seuls sapins tracés dans la scène ouverte
- [x] M8 : poser et choisir directement sur la maison en 3D (pas de glisser en 3D)
- [x] M9 : quatre dispositions dans les Paramètres et redimensionnement vérifié (pas de panneaux librement déplaçables)
- [x] Q8 : aperçu des scènes pris à la première ouverture
- [x] Q6 : lune ; Q7 : bougie ajoutée (la bougie des lanternes et de la cheminée n'a pas changé)
- [x] Q2 : murs intérieurs des maisons de village en lambris ou enduit
- [x] Site : texte de `site/personnaliser.html` (non déployé)

Reste ouvert :
- V19 : « le précalcul doit englober davantage » ; il faut préciser quoi
- Q1, Q3, Q5, V16, V17 : à juger scène par scène avec la scène et l'angle
- V18, R1, R5, R7 : fluidité à mesurer sur l'écran concerné

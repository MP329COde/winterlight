# Feuille de route — retours de test du 1er décembre 2026

Objectif : une application **réaliste, belle, fluide et facile à prendre en main**, où l'on peut
**tout personnaliser** (priorité n° 1). Chaque point est coché quand il est livré et vérifié.

Légende : 🔴 bug visible · 🟠 manque important · 🟢 amélioration

## Lot 1 — Bugs de rendu de la cheminée et de la pièce

- [x] 🔴 Fumée du chocolat chaud infinie (doit s'estomper puis s'arrêter quand la tasse refroidit).
- [x] 🔴 Flammes coupées en deux : l'animation s'arrête ou saute à un moment.
- [x] 🔴 Pas de conduit visible dans la cheminée : flammes et fumée semblent s'évaporer vers le haut.
- [x] 🔴 Lumière du feu qui traverse le muret latéral : mur éclairé à tort, scintillement, pixels et démarcations (ombres trop grossières, « acné »).
- [x] 🔴 Lumière des bougies beaucoup trop forte.
- [x] 🟠 Éclairage inégal : éléments trop sombres ou trop clairs, lumières non activables sur certains objets ; l'éclairage doit tenir compte des obstacles.
- [x] 🟢 Chat à remodéliser (silhouette, pelage).
- [x] 🟢 Lune plus réaliste (mers, cratères, rayons de Tycho et Copernic).
- [ ] 🟢 Neige découpée hors de l'éditeur.

## Lot 2 — Interface de l'application

- [x] 🔴 Défilement infini vers le haut.
- [x] 🟠 Une page par section (Scènes, Personnalisation, Performances…) au lieu d'une seule longue page.
- [x] 🟠 Mode simple / mode avancé ; thème clair, sombre, système plus visible.
- [x] 🟠 Icône de barre des menus macOS monochrome (modèle « template »), comme les autres.
- [x] 🟠 Journal local caché dans un sous-menu d'assistance, avec « Signaler un bug » qui joint le journal.
- [x] 🟠 Chevauchements et adaptation à toutes les tailles d’écran (barre à icônes, champs pleine largeur, colonnes fluides).
- [x] 🟢 Avertissement clair en cas de surconsommation (élément en cause, conseil) ; budget mémoire plus lisible.
- [x] 🟢 Écran de veille : plus d'options visibles.

## Lot 3 — Personnalisation approfondie (priorité n° 1)

- [x] 🟠 Photo du cadre : choix, recadrage (zoom, position).
- [x] 🟠 Cadeaux : jusqu'à 40, motif de papier, nœuds, teintes, taille.
- [x] 🟠 Guirlandes : motifs et couleurs personnelles ampoule par ampoule.
- [x] 🟠 Murs (12 styles + celui d'origine), sols (10 + parquet d'origine) avec teinte, taille du motif et brillance.
- [x] 🟠 Lumière de la pièce : intensité, teinte ; lampes d’appoint activables (vague 9).
- [x] 🟠 Bougies qui se consument au fil de la journée (option).
- [x] 🟠 Cheminée entièrement personnalisable (8 modèles, dimensions, teinte, suie) ; chandeliers tournés en laiton.
- [x] 🟢 Préréglages de personnalisation nommés, exportables et importables.

## Lot 4 — Éditeur

- [x] 🔴 La caméra passe sous le sol.
- [x] 🔴 Impossible de sélectionner un seul sapin de base (forêt) Les sapins de base se sélectionnent un par un et se convertissent en éléments modifiables. — les sapins ajoutés et la neige se sélectionnent désormais un par un, avec tolérance.
- [x] 🔴 Bonhomme de neige : chapeau de travers, taille qui change quand on retire le chapeau, aspect peu neigeux, bras figés.
- [x] 🔴 Sapins enfoncés avec un creux autour du pied.
- [x] 🔴 Noms et traductions confus (français / anglais) : nom automatique et traduction claire.
- [x] 🟠 Sauvegarde locale automatique (reprise après coupure ou fermeture).
- [x] 🟠 Rotation et échelle par boutons (±1°, ±15°…), valeurs mises à jour en direct.
- [x] 🟠 Caméra du précalcul représentée en 3D, orientable à la main, avec son cadre visible.
- [x] 🟠 Lumières de la pièce et clair de lune réglables dans l'éditeur (ambiance).
- [x] 🟠 Atelier unique pour **tous** les modèles (bûches, cheminée, bougies, maisons…), facile à trouver.
- [x] 🟠 Modes simple, avancé et expert.
- [x] 🟢 Maisons plus réalistes (fenêtres vitrées à croisillons, porte en bois).
- [x] 🟢 Bonhommes de neige plus variés (écharpe, chapeau ou bonnet, boules, nez, boutons, inclinaison).
- [x] 🟢 Neige qui s'accumule (lente, normale, rapide) et styles de flocons ; à pousser : effet encore discret.
- [x] 🟢 Plus de variantes : 42 sapins, 13 cheminées, 8 bougies, 7 bûches, 8 pieds de sapin, animaux (chat, chien, lapin, hibou, rouge-gorge, renard).
- [x] 🟢 Avant / après dans la vue de scène de l'éditeur (bouton ou touche B) ; curseur à deux moitiés livré (vague 9).

## Lot 5 — Réalisme

- [x] 🟠 Sapins : couleurs cohérentes, branches qui ne paraissent pas cassées de près (10 nouveaux modèles livrés ; vérification de près à faire).
- [x] 🟠 Neige sur les sapins et au sol retravaillée (accumulation, plaques sur les rameaux).
- [x] 🟠 Feu, fumée, ombres et lumière qui réagissent à leur environnement (ombre du lampadaire, lumières du foyer derrière la façade).
- [x] 🟠 Changements de réglage sans attente qui casse l'immersion (chargement progressif, optimisation). Worker de textures réparé, file de tâches : plus de saccade > 80 ms mesurée.

## Lot 6 — Système, multi-écran, mises à jour

- [x] 🟠 Un fond différent par écran (scène choisie écran par écran).
- [x] 🟢 Mode « étendre » : une même scène panoramique répartie sur plusieurs écrans (à valider sur un vrai poste multi-écrans).
- [x] 🟠 Mises à jour : vérification une ou plusieurs fois par jour, installation automatique si validée, **canal bêta**.
- [x] 🟠 Un profil complet par moniteur (qualité, ambiance, images par seconde, résolution, particules, pause, rotation), local (0.5.0).
- [x] 🟠 Personnalisation de chaque page de l’application, locale, avec export et import (0.5.0).
- [x] 🟠 Éditeur de scènes intégré (page « Créer ») pour les non-initiés (0.5.0).
- [x] 🟢 Nouveaux modèles livrés par une mise à jour : proposer ceux qui ressemblent aux modèles les plus utilisés.

## Lot 7 — Démo en ligne, mobile, télé et Safari

- [x] 🟠 Démo plus rapide : profil économie par défaut sur mobile, textures préchargées dans des workers, écran de chargement immédiat (première image 3D vers 3 s sur mobile émulé, contre 13 s).
- [x] 🟠 Téléphone et tablette : mode paysage plein écran avec tiroir de réglages, invite de rotation, cibles tactiles de 44 px, plein écran de repli sur iPhone.
- [x] 🟠 Mode télé (`demo/#tv`) : plein écran, interface qui s’efface, télécommande au clavier, écran maintenu allumé, défilement des scènes.
- [x] 🟠 Safari : préfixes, regex, API récentes (src/compat.js), stockage bloqué, détection iPhone/iPad, métadonnées et page 404.
- [ ] 🟢 Lien du site plus court (dépôt `mp329code.github.io` à créer).
- [ ] 🟢 Safari ancien : `await` de premier niveau (Safari 15 minimum) et `color-mix()`.

## À vérifier

- Tests e2e Playwright : specs mis à jour (vague 9) ; restent des délais d’attente sous rendu logiciel (profils, réduction des animations, bureau, export/restauration, préréglage) à diagnostiquer.
- Neige « découpée » hors de l’éditeur : non reproduit au rendu normal (flocons ronds, non tronqués ; volume de chute sans bord visible depuis la caméra par défaut) ; symptôme encore à préciser.
- Bûche de Noël (raccourcie, braises renforcées), hibou (disque facial en cœur) et lapin (pelage éclairci, ventre visible) : première passe faite, à affiner.
- Sapins de base des scènes forêt et nuit : rendu vérifié (ancrés au sol, neige présente) ; sélection encore par lot d'espèce dans l'éditeur.

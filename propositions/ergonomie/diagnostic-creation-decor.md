# Diagnostic : simplifier la création des décors

## Parcours vérifié

Essai dans l’éditeur Winterlight ouvert sur la scène « Intérieur avec cheminée ».

- **Maison** : `Ajouter → Maison sur mesure` ouvre l’Atelier Maison. Le panneau présente 7 onglets : Modèles, Forme, Ouvertures, Matières, Intérieur, Décor, Photos et IA. Dans Forme, on trouve déjà largeur, profondeur, étages, hauteur des murs, 13 formes de toit, l’orientation du faîte, la pente et le débord. C’est complet, mais l’utilisateur doit choisir parmi beaucoup de réglages avant d’avoir défini son intention.
- **Montagne** : `Ateliers → Montagnes` ouvre un aperçu 3D avec des silhouettes prédéfinies. L’onglet Relief expose plusieurs curseurs et choix, puis Sommets et pics, Neige et Roche et lumière ajoutent d’autres réglages.
- **Sapin** : l’ajout est proposé depuis la bibliothèque, tandis que les ateliers de sapins et de décor sont accessibles séparément. La distinction entre « poser un sapin » et « concevoir un modèle de sapin » n’est pas évidente au premier abord.

## Diagnostic

La difficulté vient surtout du point d’entrée : on demande de comprendre les commandes de fabrication avant d’avoir obtenu une création satisfaisante. Les curseurs encouragent des ajustements répétitifs, leurs effets sont difficiles à prévoir sans expérience, et les paramètres de détail sont visibles au même niveau que les décisions simples (style, taille générale, ambiance).

Les modèles et silhouettes existants sont une bonne base. Le problème est qu’ils servent de choix dans un atelier technique, au lieu de porter le parcours principal.

## Proposition : un mode « Créer en quelques choix »

Ajouter un parcours court, commun aux maisons, sapins et montagnes. Il doit produire un objet dès les premiers choix et laisser les réglages détaillés disponibles ensuite.

1. **Choisir ce que l’on veut créer** : maison, sapin, montagne ou décor complet.
2. **Choisir une carte de style illustrée** : par exemple chalet, maison nordique, maison de ville ; sapin élancé, large, enneigé ; pics alpins, collines, aiguilles. Les cartes montrent le résultat dans l’aperçu 3D.
3. **Régler seulement deux ou trois décisions simples** avec des choix nommés, pas des valeurs brutes : taille petite/moyenne/grande, ambiance claire/chaude/froide, neige légère/moyenne/abondante.
4. **Placer et terminer** : bouton principal « Ajouter à la scène » ou « Créer le fond ». Afficher ensuite trois réglages rapides adaptés à l’objet.
5. **Ouvrir « Ajustements avancés » à la demande** pour retrouver les curseurs, dimensions exactes, angles et options existantes.

## Changements concrets par type

| Création | Parcours rapide | Réglages techniques à ranger dans « Avancé » |
| --- | --- | --- |
| Maison | Modèle illustré → nombre d’étages → style de toit → ajouter | largeur/profondeur exactes, pente, débord, orientation, volumes annexes et détails de façade |
| Sapin | Silhouette → taille → décor/couleur → ajouter | densité, irrégularité, profil, longueur des aiguilles, paramètres fins des guirlandes |
| Montagne | Silhouette → hauteur visuelle → neige → ajouter | relief, variante, ravines, largeur des pics, ligne de neige et paramètres de roche |

## Réduire les erreurs et les manipulations

- Prévisualiser chaque choix immédiatement dans la vue 3D ; conserver un cadrage et une échelle cohérents entre les cartes.
- Remplacer les curseurs de premier niveau par des boutons segmentés (« Petit / Moyen / Grand ») et des choix de cartes. Garder la saisie numérique précise en avancé.
- Ajouter une action « Revenir au style choisi » visible, ainsi que Annuler/Rétablir à portée de main.
- Après placement, proposer des actions contextuelles : « Agrandir », « Ajouter de la neige », « Changer le toit », « Dupliquer ».
- Toujours garder un modèle de départ valide ; aucun réglage ne doit être obligatoire pour obtenir un résultat.

## Première version à réaliser

Commencer par un écran de création rapide partagé, sans refaire les ateliers existants : les cartes sélectionnent les modèles déjà disponibles, et le bouton « Ajustements avancés » ouvre l’atelier actuel avec la sélection préremplie. Cela réduit le nombre de curseurs rencontrés au premier essai tout en réutilisant les modèles et les fonctions existants.

### Critères de réussite

- Une personne qui découvre l’éditeur place une maison, un sapin ou une montagne sans ouvrir de panneau de paramètres.
- La création d’un objet simple demande au plus trois choix avant le placement.
- Les réglages avancés restent accessibles et l’objet créé peut être ajusté sans recommencer.
- Chaque étape peut être annulée, et l’aperçu montre le résultat avant l’ajout définitif.

## Périmètre du test

Le test a porté sur l’interface et la structure des commandes. Il n’a pas mesuré les temps de réalisation avec des utilisateurs, ni évalué toutes les options des 7 onglets Maison ou des 4 familles Montagnes. La proposition vise d’abord la découverte et les créations courantes ; un essai utilisateur court permettra ensuite de choisir les libellés et les cartes les plus compréhensibles.

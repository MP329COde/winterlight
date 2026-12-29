# Plan jusqu'à la 1.0.0, 28 décembre 2026, deuxième proposition (à valider)

Ta règle : **la 1.0.0 est la meilleure version**, la plus complète, finie, stable, vérifiée, sans bug connu.
Les 0.7 à 0.9 sont **petites** : des scènes et du contenu, pas de moteur ni de gros chantier.

## Tri

| Ce que c'est | Où |
|---|---|
| Gros et important : moteurs, grandes fonctions, grands éléments | 1.0 |
| Contenu secondaire, terminé, qui marche avec l'application actuelle | 0.7 à 0.9 |
| Pas assez bon | nulle part tant que ce n'est pas au niveau |

Les corrections de bugs vont dans chaque version.

## 0.7 « Intérieurs »

- Éléments : meubles, objets de table, paquets, jouets, luminaires.
- Fonds : salon-de-lecture, salon-de-musique, table-du-reveillon, grand-chalet-de-noel.
- Mise en page téléphone et télé.

## 0.8 « Cour de Noël »

- Éléments : décors de jardin et de cour, rennes, traîneau, étal de marché.
- Fonds : attelage-de-rennes, atelier-des-jouets, facade-aux-fenetres, camp-des-lutins, salon-des-jouets.

## 0.9 « Petits décors » (facultative)

- Éléments : arbres sans feuilles, stalactites, allée pavée, muret, décors lumineux. Aucun nouveau grand fond.

## 1.0.0, tout le reste

- **Moteurs** : rendu et textures, neige, météo et pluie, lac et glace, moteur photo → 3D (pas en « expérimental »).
- **Création** : éditeur refait, Atelier Maison, atelier canapés, Atelier 3D, import, assistant IA.
- **Grands éléments** : maisons, construction (murs, toits, portes, fenêtres), manège, kiosque, pont, horizon, 10 sapins.
- **Fonds** : village, rue des maisons, marché, ferme, jardin illuminé, terrasse, chalets, lac gelé, les autres
  nouveaux fonds et les propositions retenues. Toutes les boucles vidéo.

Condition de sortie : tout est fini et vérifié sur les trois systèmes et sur une télé. Pas de date fixée.
Le moteur photo est aujourd'hui le point le plus loin de ce niveau : c'est lui qui décidera du moment.

## Conséquence pour la composition

Puisque le moteur reste hors des 0.7 à 0.9, elles se composent à partir de `release/0.x` (la 0.6.1 publiée) en
y ajoutant le contenu, et non à partir du code actuel. Un élément qui ne tient que grâce aux nouveautés du
moteur passe en 1.0.

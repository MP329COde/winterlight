# Assistant IA : tâches

Objectif : un assistant bien intégré à l'éditeur, capable de reproduire une photo de façon crédible, et dont le travail se reprend facilement à la main.

**Critère de fin** : un résultat très convaincant sur au moins 2 modèles sur 3, validé par l’utilisateur.

## Mesure
Même photo, même demande, contenu neuf à chaque essai. On juge le rendu depuis la caméra, la visite en caméra libre, la durée et les erreurs d'outils. Modèles avec vision uniquement.

## Reprise par un humain (exigence)
- [x] Un élément par objet, nommé en français.
- [x] Hiérarchie rangée par zone au-delà de 12 éléments.
- [x] Chaque demande annulable d'un clic.
- [ ] Déplacer un groupe (table et ses chaises) d'un seul geste.
- [ ] Remplacer un meuble par un autre en gardant sa place.
- [ ] Réglages d'une pièce construite (dimensions, matières) modifiables après coup.

## Capacité de l'IA
- [x] Petites actions, architecture avant mobilier, aucune limite d'étapes, arrêt des boucles.
- [x] Comparaison à chaque étape et visite en caméra libre.
- [x] Textures photo ou fabriquées.
- [x] Textures jugées à l'écran.
- [x] Meubles sans aplats, au bon format et dans le bon sens (composés par `furnish`).
- [x] Cadrage proche de la photo (angle lu dans la fiche d’analyse).
- [ ] Bilan final honnête.

## Moteur
- [ ] Bugs graphiques relevés avec captures et transmis.
- [ ] Éléments absents des catalogues modélisés dans Blender pendant les essais (vérifier à chaque essai).
- [x] L’IA travaille aussi quand son onglet est en arrière-plan (correctif à vérifier en essai).

## Résultats
- Qwen4 35B : convaincant (22/12, 4 min), à valider par l’utilisateur.
- Inkling 2 mini : convaincant (22/12, 5 min), à valider.
- LFM3 Omni 2B : convaincant (22/12, 4 min) grâce au mobilier posé d’office, à valider.
- Gemma 4 : mis de côté temporairement.

## Restent
- [ ] Validation par l’utilisateur (Qwen4 et Inkling jugés convaincants).
- [ ] Toit en A à pignon vitré (la pièce n’a qu’un plafond plat).

## Essais du 22/12 (soir)

Scène de référence construite de zéro : `essais-ia/reference/` (non versionnée), script `construire.mjs`.

- [x] Toit à deux pentes et pignon vitré (`roof: gable`), sol mixte, ciel de jour, sous-face de mezzanine, escalier ajouré, feu du poêle.
- [x] Blender : repli en arrière-plan quand l’extension ouverte échoue.
- [x] Garde-fous : architecture verrouillée, pas de sapin ni de guirlande fabriqués en formes simples, vue ni trop basse ni trop large.
- [ ] Lumière de jour aussi claire que la photo, baies plus lumineuses.
- [ ] Meubles déplacés à tort par le modèle (canapé au milieu chez Qwen4).
- [ ] Détails de cuisine, plaids, paniers, paysage du lac visible.
- [ ] Gemma 4 à repasser ; une deuxième photo à essayer.

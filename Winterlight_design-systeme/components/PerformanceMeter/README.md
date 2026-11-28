Indicateur de ressource du tableau de bord Performances. Barre `success` / `ember` / `danger` selon les seuils, valeur en `data-sm`, et état écrit (« Normal », « Élevé », « Critique ») avec icône : jamais la couleur seule.

**Props** : `label`, `value`, `max`, `unit`, `warnAt` (0,7), `critAt` (0,9) en proportion de `max`. À réserver aux ressources où « plus haut = plus chargé » (mémoire, processeur, GPU). Exposé en `role="meter"`.

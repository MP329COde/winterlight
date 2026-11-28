Bouton carré portant une icône seule, avec `label` obligatoire (devient `aria-label` et infobulle native).

**Props** : `icon`, `label`, `variant` (`quiet` par défaut | `secondary` | `primary`), `size` (`md` 32 px | `sm` 28 px), `pressed` (bascule, expose `aria-pressed`), `disabled`, `onClick`.

**À faire** : l'accompagner d'un `Tooltip` quand l'action n'est pas évidente. **À éviter** : un état exprimé par la seule couleur : une bascule change aussi d'icône (œil / œil barré).

Bouton d'action textuel. Quatre variantes : `primary` (une seule par vue, fond `accent-primary`, texte `text-on-accent`), `secondary` (contour `border-control`), `quiet` (sans contour, actions tertiaires) et `destructive` (fond `danger`, texte `text-on-danger`, réservé aux suppressions).

**Props** : `variant`, `size` (`md` | `sm`), `icon` (nom d'icône), `loading`, `disabled`, `onClick`, `children` (libellé).

**À faire** : libellé court à l'infinitif (« Enregistrer le profil », « Mettre en pause »). Pendant `loading`, le libellé reste visible et le bouton ignore les clics.
**À éviter** : deux boutons `primary` côte à côte ; un `destructive` comme action par défaut d'un Dialog ; du texte `text-on-accent` sur `accent-pressed`.

import { ANIMAUX } from './animaux.mjs'; import { ARBRES } from './arbres.mjs'; import { CUISINE } from './cuisine.mjs'; import { FEUX } from './feux.mjs'; import { OBJETS } from './objets.mjs'; import { SIEGES } from './sieges.mjs'; import { TABLES } from './tables.mjs';
// Une fabrique par type d'objet : dimensions en mètres et couleur mesurée → pièces en triangles.
export const FABRIQUES = { ...ANIMAUX, ...ARBRES, ...CUISINE, ...FEUX, ...OBJETS, ...SIEGES, ...TABLES };

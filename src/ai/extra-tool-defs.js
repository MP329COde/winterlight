// Outils ajoutés à l'assistant : versions, couleur libre, météo, placement, objets, budget. Définitions seules.
import { WEATHER_PRESETS } from '../editor/weather-mix.js';

const scene = { type: 'string', description: 'Id de scène ; par défaut la scène ouverte.' };
const ids = { type: 'array', items: { type: 'string' } };
const object = (properties, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });

export const EXTRA_TOOLS = [
  { name: 'save_version', description: 'Garde une version de la scène, à restaurer si l’essai ne convient pas.', inputSchema: object({ scene }) },
  { name: 'list_versions', description: 'Versions gardées de la scène.', inputSchema: object({ scene }) },
  { name: 'restore_version', description: 'Revient à une version (key de list_versions ; sans key : la dernière).', inputSchema: object({ scene, key: { type: 'integer' } }) },
  { name: 'set_color', description: 'Couleur libre #rrggbb : ids = éléments ajoutés, targets = objets de la scène (list_base_objects).', inputSchema: object({ scene, ids, targets: ids, color: { type: 'string' } }, ['color']) },
  { name: 'set_weather', description: `Météo d’un geste. preset : ${Object.keys(WEATHER_PRESETS).join(', ')}. intensity : -1 redoux … 1 tempête. hour : dawn, day, dusk, blueHour, night. wind : -1 (gauche) … 1.`,
    inputSchema: object({ scene, preset: { type: 'string', enum: Object.keys(WEATHER_PRESETS) }, intensity: { type: 'number' }, hour: { type: 'string', enum: ['dawn', 'day', 'dusk', 'blueHour', 'night'] }, wind: { type: 'number' } }) },
  { name: 'place_free', description: 'Écarte des éléments qui se chevauchent au sol (ids), sans changer leur hauteur.', inputSchema: object({ scene, ids }, ['ids']) },
  { name: 'object_from_shapes', description: 'Réunit des formes simples (type primitive) en un objet 3D réutilisable, posé à leur place.', inputSchema: object({ scene, ids, name: { type: 'string' } }, ['ids', 'name']) },
  { name: 'scene_budget', description: 'Coût estimé de la scène (éléments, lumières, ombres) et quoi alléger.', inputSchema: object({ scene }) }
];

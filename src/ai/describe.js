// Dit en clair ce qu'une action de l'assistant va faire : affiché dans la vue et dans la discussion.
import { ELEMENT_TYPES } from '../scene-data.js';

const THEMES = { forest: 'forêt enneigée', chalet: 'chalet', village: 'village', market: 'marché de Noël' };
const RICHNESS = { low: 'sobre', medium: '', high: 'riche' };
const SETTINGS = { skyMood: 'ciel', look: 'rendu', exposure: 'exposition', snow: 'neige', snowSpeed: 'vitesse de la neige', wind: 'vent', fog: 'brume',
  fogDensity: 'densité de la brume', lights: 'guirlandes', lightColor: 'couleur des lumières', moonLight: 'clair de lune', roomLight: 'lumière de la pièce', fireStrength: 'feu' };
const number = value => typeof value === 'number' ? value.toLocaleString('fr-FR') : typeof value === 'boolean' ? (value ? 'oui' : 'non') : String(value);
const some = (list, max = 3) => `${list.slice(0, max).join(', ')}${list.length > max ? ` +${list.length - max}` : ''}`;
const counted = types => {
  const groups = new Map();
  for (const type of types) groups.set(type, (groups.get(type) ?? 0) + 1);
  return some([...groups].map(([type, count]) => `${count} × ${ELEMENT_TYPES[type]?.label ?? type}`), 4);
};
const list = value => Array.isArray(value) ? value : [];

export function describeCall(name, args = {}) {
  const a = args && typeof args === 'object' ? args : {};
  switch (name) {
    case 'place_from_photo': return `${list(a.items).length} objets : ${some(list(a.items).map(item => item?.name).filter(Boolean))}`;
    case 'create_object': return String(a.name ?? '');
    case 'garland': return String(a.around ?? (a.points ? 'le long du tracé' : ''));
    case 'edit_element': return `${{ move: 'déplace', turn: 'tourne', flip: 'inverse', face: 'oriente', scale: 'redimensionne', resize: 'met aux dimensions', animate: 'anime', replace: 'remplace', align: 'aligne', hide: 'masque', show: 'réaffiche', recolor: 'recolore', retexture: 'change la matière', duplicate: 'duplique', delete: 'supprime' }[a.action] ?? a.action} ${a.target ?? ''}`;
    case 'compare_elements': return Array.isArray(a.ids) && a.ids.length ? some(a.ids) : 'élément par élément';
    case 'zoom': return 'détail';
    case 'sculpt': return `${a.name ?? ''} · ${list(a.parts).length} pièces`;
    case 'adjust_camera': return String(a.move ?? '');
    case 'match_camera': return 'sur la photo';
    case 'optimize_scene': return 'ménage';
    case 'cut_zone': return a.restore ? 'réaffiche la zone' : 'masque la zone';
    case 'build_exterior': return `${list(a.blocks).length} volumes · ${list(a.decks).length} terrasses`;
    case 'measure': return a.overlay ? 'superposée' : 'quadrillage';
    case 'blueprint': return `${list(a.volumes).length} volumes · ${list(a.trees).length} arbres`;
    case 'review_stage': return list(a.differences).length ? `${list(a.differences).length} écart(s)` : 'conforme';
    case 'plant': return `${list(a.trees).length} arbres`;
    case 'set_mood': return String(a.mood ?? '');
    case 'frame_view': return String(a.angle ?? '');
    case 'compose_scene': return [THEMES[a.theme] ?? a.theme, RICHNESS[a.richness]].filter(Boolean).join(' · ');
    case 'scatter': return `${a.count} × ${ELEMENT_TYPES[a.type]?.label ?? a.type}`;
    case 'add_elements': return counted(list(a.elements).map(item => item?.type));
    case 'update_elements': return some(list(a.updates).map(item => item?.id).filter(Boolean));
    case 'remove_elements': return some(list(a.ids));
    case 'set_scene_settings': return some(Object.entries(a.settings ?? {}).map(([key, value]) => `${SETTINGS[key] ?? key} ${value === null ? 'par défaut' : number(value)}`));
    case 'set_camera': return a.fov ? `focale ${number(a.fov)}°` : 'nouveau point de vue';
    case 'use_asset': return String(a.name ?? a.id ?? '');
    case 'find_asset': case 'find_texture': return String(a.query ?? '');
    case 'build_model': case 'create_texture': case 'blender_python': return String(a.name ?? '');
    case 'place_element': case 'arrange_copies': case 'inspect_element': return String(a.id ?? '');
    case 'create_scene': return String(a.label ?? '');
    case 'screenshot': return a.view === 'top' ? 'vue de dessus' : 'depuis la caméra';
    case 'plan': return `${list(a.tasks).length} tâches`;
    default: return '';
  }
}

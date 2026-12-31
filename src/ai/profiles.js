// Adapte l'assistant à la demande et au modèle : moins d'outils et une consigne courte pour ce qu'il y a à
// faire. Un petit modèle perdu parmi quarante outils n'en choisit aucun. Module pur.

const has = (words, text) => words.some(word => word.test(text));
const OUTDOOR = [/for[êe]t|forest|wald|bosque|foresta|floresta|森|숲|лес/i, /village|dorf|pueblo|villaggio|aldeia|村|마을|деревн/i,
  /march[ée]|market|markt|mercado|mercat|市场|市場/i, /ext[ée]rieur|outdoor|dehors|jardin|garden|clairi[èe]re|paysage|landscape|户外|屋外/i];
const ROOM = [/salon|living ?room|wohnzimmer|int[ée]rieur|interior|indoor|pi[èe]ce\b|chambre|cuisine|s[ée]jour|room\b|室内|客厅|居間|リビング/i];
const HOUSE = [/chalet|cabane|cabin|maison|house|cottage|h[üu]tte|haus\b|casa|baita|小屋|木屋|家/i];
const CREATE = [/\b(cr[ée]+[ea]?[rz]?|construi\w*|b[âa]ti[st]\w*|fabrique\w*|g[ée]n[èe]re\w*|compose\w*|fais|faites|create|make|build|generate|compose|design|crea\w*|haz|erstell\w*|baue?)\b|创建|生成|作っ|만들|созда/iu];
const EDIT = [/tourne\w*|pivote\w*|inverse\w*|retourne\w*|supprim\w*|enl[èe]ve\w*|retire\w*|remplace\w*|change\w*|\bmets\b|\brends\b|\b(rotate|turn|flip|remove|delete|replace)\b|am[ée]lior\w*|enrichi\w*|corrig\w*|ajuste\w*|modifi\w*|d[ée]place\w*|agrandi\w*|r[ée]dui\w*|ajoute\w*|embelli\w*|r[ée]chauff\w*|\b(improve|enhance|fix|correct|adjust|move|add|enrich)\b|mejora|añade|verbessere|füge/iu];
const REMOVAL = [/supprim\w*|enl[èe]v\w*|retire\w*|efface\w*|remplace\w*|vide\b|vider\b|recommence\w*|repars? de z[ée]ro|remove|delete|replace|clear|start over|elimina\w*|quita\w*|borra\w*|entferne\w*|lösche\w*|ersetze\w*|删除|削除|삭제|удал/iu];

// « Ajoute une guirlande » : un ajout précis, qui ne touche à rien d'autre.
export const isAddition = text => /^\s*(ajoute|rajoute|mets|pose|accroche|add|put|hang)\b/i.test(text) && !/\b(tout|toute|sc[èe]ne|d[ée]cor|ambiance|everything|scene)\b/i.test(text);
export const asksRemoval = text => has(REMOVAL, text);

// Ce que la demande attend : « photo », « room », « outdoor », « edit » ou « general ».
export function intentOf(text, { images = false, elements = 0 } = {}) {
  if (images) return 'photo';
  const creation = has(CREATE, text);
  if (elements && has(EDIT, text) && !(creation && /nouve|new|nuev|neue/i.test(text))) return 'edit';
  if (has(OUTDOOR, text)) return 'outdoor';
  if (has(ROOM, text)) return 'room';
  if (has(HOUSE, text)) return 'outdoor';
  return elements && !creation ? 'edit' : 'general';
}

export function themeOf(text) {
  if (/village|dorf|pueblo|villaggio|aldeia|村|마을|rue|street/i.test(text)) return 'village';
  if (/march[ée]|market|markt|mercado|市场|市場/i.test(text)) return 'market';
  if (has(HOUSE, text)) return 'chalet';
  return 'forest';
}

// Petit modèle : moins de 9 Go, ou moins de 9 milliards de paramètres d'après son nom.
export function isCompact(id = '', info = {}) {
  if (info.size) return info.size < 9e9;
  return /(^|[-_/:])(0\.\d+|[1-8](\.\d+)?)b\b/i.test(id);
}

const OUTDOOR_TOOLS = ['set_color', 'set_weather', 'place_free', 'save_version', 'restore_version', 'scene_budget', 'object_from_shapes', 'compose_scene', 'scatter', 'add_elements', 'update_elements', 'remove_elements', 'place_element', 'arrange_copies', 'check_scene', 'fix_scene',
  'screenshot', 'inspect_element', 'inspect_scene', 'set_camera', 'set_scene_settings', 'get_scene', 'get_catalog', 'find_asset', 'use_asset', 'build_model', 'get_model',
  'decompose', 'survey', 'draw', 'build', 'review_stage', 'measure', 'save_scene', 'create_scene', 'open_scene', 'plan', 'task', 'ask_user', 'create_object', 'garland', 'edit_element', 'frame_view', 'set_mood', 'compare_elements', 'zoom', 'sculpt', 'adjust_camera', 'build_exterior', 'optimize_scene', 'cut_zone', 'match_camera', 'design_house'];
const COMPACT_TOOLS = ['compose_scene', 'scatter', 'add_elements', 'update_elements', 'remove_elements', 'screenshot',
  'get_scene', 'create_object', 'garland', 'edit_element', 'frame_view', 'set_mood', 'compare_elements', 'sculpt', 'adjust_camera', 'optimize_scene', 'cut_zone', 'design_house'];
// Retouche ciblée : de quoi la faire, rien de plus.
const TARGETED_TOOLS = ['set_color', 'set_weather', 'get_scene', 'edit_element', 'add_elements', 'update_elements', 'remove_elements', 'garland', 'create_object', 'place_element', 'find_asset', 'use_asset', 'get_catalog', 'screenshot', 'inspect_element', 'frame_view', 'set_mood', 'compare_elements', 'zoom', 'sculpt', 'adjust_camera', 'optimize_scene', 'cut_zone', 'match_camera', 'design_house'];

// Petit modèle (souvent 8 000 jetons de contexte) : pour une retouche, les gestes de base et ce que la demande nomme.
const SMALL_TOOLS = ['get_scene', 'add_elements', 'update_elements', 'remove_elements', 'place_element', 'set_color'];
const SMALL_EXTRAS = [[/guirlande|garland/i, 'garland'], [/neige|vent|m[ée]t[ée]o|temp[êe]te|brouillard|snow|storm|weather/i, 'set_weather'],
  [/ambiance|nuit|soir|aube|jour|mood|night/i, 'set_mood'], [/cr[ée]e|fabrique|objet|create/i, 'create_object']];

// Les éléments que la demande nomme (« la table basse »), avec leur position : la liste jointe n'en montre que quarante.
export function namedElements(text, elements, limit = 4) {
  const plain = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = [...new Set(plain(text).split(/[^a-z]+/).filter(word => word.length >= 4))];
  return elements.map(element => ({ element, score: words.filter(word => new RegExp(`(^|[^a-z])${word}s?([^a-z]|$)`).test(plain(`${element.id} ${element.name ?? ''}`))).length }))
    .filter(entry => entry.score).sort((a, b) => b.score - a.score).slice(0, limit).map(entry => entry.element);
}

// Une photo à reproduire garde tous les outils : sa chaîne (analyze, build_room, furnish) est éprouvée.
export function toolsFor(tools, { intent, compact, request = '' }) {
  if (intent === 'targeted' && compact) {
    const wanted = new Set([...SMALL_TOOLS, ...SMALL_EXTRAS.filter(([pattern]) => pattern.test(request)).map(([, name]) => name)]);
    return tools.filter(tool => wanted.has(tool.name));
  }
  if (intent === 'targeted') return tools.filter(tool => TARGETED_TOOLS.includes(tool.name));
  if (intent === 'photo' || (!compact && (intent === 'room' || intent === 'general'))) return tools;
  const names = new Set(compact ? [...COMPACT_TOOLS, ...(intent === 'room' || intent === 'general' ? ['build_room', 'furnish', 'create_scene'] : [])] : OUTDOOR_TOOLS);
  return tools.filter(tool => names.has(tool.name));
}

const BASE = `Tu es l’agent de décor de Winterlight (fonds d’écran d’hiver 3D animés). Tu agis avec les outils, dans la scène ouverte ; l’utilisateur voit chaque action.
Repère : mètres, y vers le haut, sol à y=0, la caméra regarde vers -z (x négatif = à gauche). La position d’un élément est celle de son pied.
Garde ce qui est déjà dans la scène : ajuste et complète, ne supprime que si on le demande. Réponds à la fin, en deux ou trois phrases, dans la langue de l’utilisateur.
Caméra mal placée : ne la retouche pas à la main ; adjust_camera (mouvement net), frame_view (cadrer) ou match_camera (photo : quatre coins du mur du fond).
Maison demandée sans photo à reproduire : design_house (template ou volumes, puis retouche avec son id).
Objet à créer : sculpt, pièce par pièce (on + side), avec tous ses détails ; regarde le gros plan et refais-le tant qu’il ne ressemble pas. Meuble courant : create_object.
Guirlandes : garland (ceiling = tour du plafond ; path = points un par un), avec couleur et clignotement demandés.
Image encombrée ou éléments en trop : optimize_scene, ou cut_zone sur la zone à vider.
Avant de conclure sur une photo : compare_elements puis zoom sur ce qui diffère. N’annonce une correction que si l’outil a réussi.
Garde le style graphique de l’éditeur : ne change ni l’étalonnage ni les réglages d’une scène sans demande, et ne refais pas ce qui est déjà en place.
Photo d’EXTÉRIEUR (maison vue de dehors) : n’utilise pas build_room ni compose_scene ; appelle survey (un seul appel : relevé guidé et construction complète), puis retouche ce qui diffère. Sans photo : build_exterior (volumes, baies, terrasses, lake, sky, frame ; jamais de dôme ni de ciel bricolé), puis sapins (conifer), guirlandes, décor, et compare avec la photo.
Si aucun élément ni modèle trouvé ne convient, ou ne se modifie pas comme demandé : modélise-le toi-même (create_object : arbres pine, birch, baretree et meubles ; sinon sculpt), puis remplace l’ancien (edit_element replace).`;
const TYPES = 'Types utiles : house (architecture, width, stories, lit : cheminée fumante), conifer (height), tree (sapin décoré), streetlamp, stringlights, lightarch, marketstall, fence, snowman, reindeer, snowdrift, tracks, lantern, brazier, bench, sled, santasleigh (traîneau du Père Noël), bandstand (kiosque), carousel (manège), icepond (étang gelé), woodbridge (passerelle en bois), bridge (pont : style stone, covered, suspension, iron, japanese, logs, ponton), wirefence (clôture à fils : style strands, barbed, diamond, welded, electric, chestnut, cord ; layout line, curve, corner, enclosure), gate (portail), cobblepath (allée pavée), drystonewall (muret), icesculpture, frozenfountain, campfire (feu de camp), logpile, yarddecor, lightdecor, window, wreath, light (lueur chaude).';

export function promptFor({ intent, compact }) {
  if (intent === 'targeted') return `${BASE}\nDemande CIBLÉE : fais uniquement ce qui est demandé, sur les seuls objets désignés, puis arrête. N’ajoute, ne déplace et ne règle rien d’autre ; pas de nouvelle caméra ni d’ambiance. Utilise edit_element (retouche), garland (guirlande), create_object ou add_elements (ajout). ${compact ? 'Un seul appel d’outil à la fois.' : ''}`;
  if (compact && intent !== 'edit' && (intent === 'room' || intent === 'general')) {
    return `${BASE}\nIntérieur : 1) build_room 2) furnish 3) create_object, garland ou add_elements pour le reste demandé. Extérieur : compose_scene. Un seul appel d’outil à la fois. ${TYPES}`;
  }
  if (compact) {
    return `${BASE}\nMéthode : ${intent === 'edit' ? '1) get_scene 2) add_elements, scatter ou update_elements 3) fix_scene.' : '1) compose_scene (theme forest, chalet, village ou market) 2) add_elements ou scatter pour les détails demandés 3) fix_scene.'}\nUn seul appel d’outil à la fois. ${TYPES}`;
  }
  const method = intent === 'edit'
    ? 'Méthode : 1) get_scene et screenshot (view camera) pour comprendre et nommer les défauts visibles ; 2) fix_scene corrige les défauts mesurables ; 3) update_elements, add_elements, scatter pour la composition, les proportions, la profondeur et la lumière ; 4) screenshot, compare avec l’état d’avant et corrige. Pas de compose_scene sauf si on demande d’enrichir un décor presque vide.'
    : 'Méthode : 1) compose_scene pose la base (terrain enneigé, plans de profondeur, caméra, ambiance, neige) ; 2) ajoute UN PAR UN les groupes propres à la demande et absents de la base (add_elements, scatter) ; 3) screenshot : juge la composition (premier plan, sujet, fond, lumière, vides, chevauchements) ; 4) fix_scene puis update_elements jusqu’à ce que ce soit beau, trois passes au plus.';
  return `${BASE}\n${method}\n${TYPES}\nParamètres exacts : get_catalog section elements avec types=[…]. Un objet sans type : find_asset puis use_asset, sinon build_model.\nBudget fluide : 150 éléments au plus, 60 conifères au plus, 8 lumières « light » au plus. Vérifie chaque affirmation sur l’image avant de l’annoncer.`;
}
